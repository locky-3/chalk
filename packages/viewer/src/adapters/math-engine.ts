import { compileExpr, evalNumOrExpr, type CompiledExpr, type CreateOptions, type Frame, type RuntimeEngine, type SimulationInstance } from "@chalk/sims";
import type { MathPrimitive, MathVisual, Params } from "@chalk/schema";
import type { MathFrame, MathPrimitiveFrame, Pt } from "./math-types";

/**
 * LOCAL ADAPTER for the `math` runtime until SIMS lands its engine (swap: delete this file and the
 * fallback branch in engines.ts; `getRuntimeEngine("math")` takes over).
 * Simple uniform sampling with the safe expression layer from @chalk/sims; no derived helpers
 * (`slope`, `integral`, `riemann` in `derived` evaluate to NaN here).
 */

type Scope = Record<string, number>;
const SAMPLES = 480;
/** Curves are sampled beyond the viewport on each side: a wide container shows more of the plane than `viewport`. */
const OVERSCAN = 1;
const FIELD_CELLS = 18;
const IMPLICIT_CELLS = 70;
const SURFACE_CELLS = 40;

function tryCompile(src: string | undefined): CompiledExpr | null {
  if (src === undefined) return null;
  try {
    return compileExpr(src);
  } catch {
    return null;
  }
}

const ev = (e: CompiledExpr | null, scope: Scope): number => (e ? e.evaluate(scope) : Number.NaN);

class MathSim implements SimulationInstance {
  readonly kind = "math" as const;
  private p: Params;
  private derived: Array<[string, CompiledExpr | null]>;
  private compiled = new Map<string, Record<string, CompiledExpr | null>>();

  constructor(private readonly v: MathVisual, opts: CreateOptions = {}) {
    this.p = { ...v.params, ...(opts.params as Params | undefined) };
    this.derived = Object.entries(v.derived ?? {}).map(([k, src]) => [k, tryCompile(src)]);
    for (const prim of v.primitives) this.compiled.set(prim.id, this.compilePrimitive(prim));
  }

  get duration() {
    return this.v.animate?.duration ?? 0;
  }
  get params() {
    return this.p;
  }
  setParams(params: Partial<Params>) {
    this.p = { ...this.p, ...(params as Params) };
  }
  metrics() {
    return {};
  }
  dispose() {}

  private compilePrimitive(p: MathPrimitive): Record<string, CompiledExpr | null> {
    const out: Record<string, CompiledExpr | null> = {};
    for (const [k, val] of Object.entries(p)) {
      if (["id", "type", "label", "color", "of", "rule", "dashed", "drag", "text", "unit", "digits", "step", "length"].includes(k)) continue;
      if (typeof val === "string") out[k] = tryCompile(val);
    }
    if (p.visibleWhen) out.visibleWhen = tryCompile(p.visibleWhen);
    return out;
  }

  private scope(): Scope {
    const s: Scope = { ...this.p };
    for (const [k, e] of this.derived) s[k] = ev(e, s);
    return s;
  }

  private fnOf(id: string, scope: Scope): ((x: number) => number) | null {
    const prim = this.v.primitives.find((q) => q.id === id);
    if (!prim || prim.type !== "function") return null;
    const e = this.compiled.get(id)?.expr ?? null;
    return (x) => ev(e, { ...scope, x });
  }

  private range(r: [number | string, number | string] | undefined, scope: Scope, fallback: [number, number]): [number, number] {
    if (!r) return fallback;
    const a = evalNumOrExpr(r[0], scope);
    const b = evalNumOrExpr(r[1], scope);
    return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : fallback;
  }

  sample(t: number): Frame {
    const scope = this.scope();
    const vp = this.v.viewport;
    const primitives = this.v.primitives.map((p) => this.evalPrimitive(p, scope, vp));
    const frame: MathFrame = { t, values: scope, primitives, halted: false };
    return frame as unknown as Frame;
  }

  private evalPrimitive(p: MathPrimitive, scope: Scope, vp: MathVisual["viewport"]): MathPrimitiveFrame {
    const c = this.compiled.get(p.id) ?? {};
    const visible = c.visibleWhen ? ev(c.visibleWhen, scope) !== 0 : true;
    const out: MathPrimitiveFrame = { source: p, visible, values: {} };
    if (!visible) return out;
    const ex = (k: string, extra: Scope = {}) => ev(c[k] ?? null, { ...scope, ...extra });
    const xSpan = vp.xMax - vp.xMin;
    const ySpan = vp.yMax - vp.yMin;

    switch (p.type) {
      case "function": {
        const [a, b] = this.range(p.domain, scope, [vp.xMin - OVERSCAN * xSpan, vp.xMax + OVERSCAN * xSpan]);
        const pts: Pt[] = [];
        const n = SAMPLES * (p.domain ? 1 : 2 * OVERSCAN + 1);
        for (let i = 0; i <= n; i++) {
          const x = a + ((b - a) * i) / n;
          pts.push([x, ex("expr", { x })]);
        }
        out.polylines = splitPolyline(pts, vp);
        break;
      }
      case "parametric": {
        const [a, b] = this.range(p.t, scope, [0, 1]);
        const pts: Pt[] = [];
        for (let i = 0; i <= SAMPLES; i++) {
          const tt = a + ((b - a) * i) / SAMPLES;
          pts.push([ex("x", { t: tt }), ex("y", { t: tt })]);
        }
        out.polylines = splitPolyline(pts, vp);
        break;
      }
      case "implicit":
        out.polylines = marchingSquares((x, y) => ex("expr", { x, y }), vp);
        break;
      case "vectorField": {
        const step = p.step ?? xSpan / FIELD_CELLS;
        const arrows: NonNullable<MathPrimitiveFrame["arrows"]> = [];
        for (let x = vp.xMin + step / 2; x < vp.xMax; x += step)
          for (let y = vp.yMin + step / 2; y < vp.yMax; y += step) {
            const dx = ex("dx", { x, y });
            const dy = ex("dy", { x, y });
            if (Number.isFinite(dx) && Number.isFinite(dy)) arrows.push({ x, y, dx, dy });
          }
        out.arrows = arrows;
        break;
      }
      case "point":
        out.values = { x: ex("x"), y: ex("y"), ...(p.z ? { z: ex("z") } : {}) };
        break;
      case "segment":
        out.values = { x1: ex("x1"), y1: ex("y1"), x2: ex("x2"), y2: ex("y2") };
        break;
      case "vector":
        out.values = { x: ex("x"), y: ex("y"), dx: ex("dx"), dy: ex("dy") };
        break;
      case "label":
        out.values = { x: ex("x"), y: ex("y"), ...(p.value ? { value: ex("value") } : {}) };
        break;
      case "tangent": {
        const f = this.fnOf(p.of, scope);
        const x0 = ex("at");
        if (!f) break;
        const y0 = f(x0);
        const h = 1e-5 * Math.max(1, Math.abs(x0));
        const slope = (f(x0 + h) - f(x0 - h)) / (2 * h);
        const half = (p.length ?? xSpan * 0.5) / 2;
        const dx = half / Math.sqrt(1 + slope * slope);
        out.values = { x0, y0, slope, x1: x0 - dx, y1: y0 - slope * dx, x2: x0 + dx, y2: y0 + slope * dx };
        break;
      }
      case "secant": {
        const f = this.fnOf(p.of, scope);
        const a = ex("a");
        const b = ex("b");
        if (!f) break;
        const y1 = f(a);
        const y2 = f(b);
        out.values = { x1: a, y1, x2: b, y2, slope: (y2 - y1) / (b - a) };
        break;
      }
      case "areaUnder": {
        const f = this.fnOf(p.of, scope);
        const a = ex("from");
        const b = ex("to");
        if (!f) break;
        const pts: Pt[] = [[a, 0]];
        let area = 0;
        let prev = f(a);
        for (let i = 0; i <= SAMPLES; i++) {
          const x = a + ((b - a) * i) / SAMPLES;
          const y = f(x);
          pts.push([x, y]);
          if (i > 0) area += ((prev + y) / 2) * ((b - a) / SAMPLES);
          prev = y;
        }
        pts.push([b, 0]);
        out.polygon = pts;
        out.values = { area };
        break;
      }
      case "riemann": {
        const f = this.fnOf(p.of, scope);
        const a = ex("from");
        const b = ex("to");
        const n = Math.max(1, Math.min(500, Math.round(ex("n"))));
        if (!f) break;
        const w = (b - a) / n;
        const rects: NonNullable<MathPrimitiveFrame["rects"]> = [];
        const polygons: Pt[][] = [];
        let sum = 0;
        for (let i = 0; i < n; i++) {
          const x0 = a + i * w;
          const x1 = x0 + w;
          if (p.rule === "trapezoid") {
            const y0 = f(x0);
            const y1 = f(x1);
            polygons.push([[x0, 0], [x0, y0], [x1, y1], [x1, 0]]);
            sum += ((y0 + y1) / 2) * w;
          } else {
            const xs = p.rule === "left" ? x0 : p.rule === "right" ? x1 : x0 + w / 2;
            const h = f(xs);
            rects.push({ x: x0, y: 0, width: w, height: h });
            sum += h * w;
          }
        }
        if (rects.length) out.rects = rects;
        if (polygons.length) out.polygons = polygons;
        out.values = { sum, n };
        break;
      }
      case "surface3d": {
        const [x0, x1] = this.range(p.x, scope, [vp.xMin, vp.xMax]);
        const [y0, y1] = this.range(p.y, scope, [vp.yMin, vp.yMax]);
        const xs = Array.from({ length: SURFACE_CELLS + 1 }, (_, i) => x0 + ((x1 - x0) * i) / SURFACE_CELLS);
        const ys = Array.from({ length: SURFACE_CELLS + 1 }, (_, i) => y0 + ((y1 - y0) * i) / SURFACE_CELLS);
        out.surface = { xs, ys, zs: ys.map((y) => xs.map((x) => ex("expr", { x, y }))) };
        break;
      }
    }
    void ySpan;
    return out;
  }
}

/** Break a sampled curve where it is undefined or jumps far outside the viewport (asymptotes). */
export function splitPolyline(points: Pt[], vp: { yMin: number; yMax: number }): Pt[][] {
  const span = vp.yMax - vp.yMin;
  const lines: Pt[][] = [];
  let cur: Pt[] = [];
  let prev: Pt | null = null;
  for (const pt of points) {
    const ok = Number.isFinite(pt[0]) && Number.isFinite(pt[1]) && Math.abs(pt[1]) < 1e6;
    const jump = prev !== null && ok && Math.abs(pt[1] - prev[1]) > span * 3;
    if (!ok || jump) {
      if (cur.length > 1) lines.push(cur);
      cur = ok ? [pt] : [];
    } else cur.push(pt);
    prev = ok ? pt : null;
  }
  if (cur.length > 1) lines.push(cur);
  return lines;
}

/** Zero level set of f(x, y) as short segments. */
export function marchingSquares(f: (x: number, y: number) => number, vp: { xMin: number; xMax: number; yMin: number; yMax: number }): Pt[][] {
  const n = IMPLICIT_CELLS;
  const dx = (vp.xMax - vp.xMin) / n;
  const dy = (vp.yMax - vp.yMin) / n;
  const grid: number[][] = [];
  for (let j = 0; j <= n; j++) {
    const row: number[] = [];
    for (let i = 0; i <= n; i++) row.push(f(vp.xMin + i * dx, vp.yMin + j * dy));
    grid.push(row);
  }
  const segs: Pt[][] = [];
  const lerp = (a: number, b: number) => (a === b ? 0.5 : a / (a - b));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const v = [grid[j]![i]!, grid[j]![i + 1]!, grid[j + 1]![i + 1]!, grid[j + 1]![i]!];
      if (v.some((q) => !Number.isFinite(q))) continue;
      const x0 = vp.xMin + i * dx;
      const y0 = vp.yMin + j * dy;
      const pts: Pt[] = [];
      if (v[0]! * v[1]! < 0) pts.push([x0 + lerp(v[0]!, v[1]!) * dx, y0]);
      if (v[1]! * v[2]! < 0) pts.push([x0 + dx, y0 + lerp(v[1]!, v[2]!) * dy]);
      if (v[3]! * v[2]! < 0) pts.push([x0 + lerp(v[3]!, v[2]!) * dx, y0 + dy]);
      if (v[0]! * v[3]! < 0) pts.push([x0, y0 + lerp(v[0]!, v[3]!) * dy]);
      if (pts.length === 2) segs.push(pts);
      else if (pts.length === 4) segs.push([pts[0]!, pts[1]!], [pts[2]!, pts[3]!]);
    }
  return segs;
}

export const mathFallbackEngine: RuntimeEngine<"math"> = {
  kind: "math",
  create: (visual, options) => new MathSim(visual, options),
};
