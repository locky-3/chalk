import type { Frame } from "@chalk/sims";
import type { MathPrimitive } from "@chalk/schema";

/**
 * Frame shape of the `math` runtime as the viewer consumes it (CONTRACTS.md section 6: "the math runtime
 * Frame gives each primitive optional polylines / arrows / rects / polygon / values / surface").
 * The viewer's local adapter produces exactly this; `normalizeMathFrame` also tolerates tuple forms
 * so the real SIMS engine can slot in. Reconciliation is tracked in CONTRACT_REQUESTS.md (CR-2).
 */
export type Pt = [number, number];

export interface MathPrimitiveFrame {
  source: MathPrimitive;
  visible: boolean;
  /** point: x,y(,z). segment: x1,y1,x2,y2. vector: x,y,dx,dy. label: x,y,value.
   *  tangent: x0,y0,slope,x1,y1,x2,y2. secant: x1,y1,x2,y2,slope. areaUnder: area. riemann: sum. */
  values: Record<string, number>;
  /** function / parametric / implicit. */
  polylines?: Pt[][];
  /** vectorField: raw (unnormalized) field vectors at sample points. */
  arrows?: Array<{ x: number; y: number; dx: number; dy: number }>;
  /** riemann: x = left edge, y = base, width, height (signed). */
  rects?: Array<{ x: number; y: number; width: number; height: number }>;
  /** areaUnder (closed polygon), riemann trapezoids. */
  polygon?: Pt[];
  polygons?: Pt[][];
  /** surface3d: zs[j][i] at (xs[i], ys[j]); a flat row-major array (j * xs.length + i) is accepted too. */
  surface?: { xs: number[]; ys: number[]; zs: number[][] | number[] };
}

export interface MathFrame extends Omit<Frame, "primitives"> {
  primitives: MathPrimitiveFrame[];
}

type Loose = Record<string, unknown>;

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number => (typeof v === "number" ? v : Number.NaN);

/** Accept arrows as {x,y,dx,dy} or [x,y,dx,dy]; rects as {x,y,width,height} or [x,y,w,h]; points as [x,y] or {x,y}. */
export function normalizeMathFrame(frame: unknown): MathFrame {
  const f = frame as Loose;
  const prims = arr(f.primitives).map((raw): MathPrimitiveFrame => {
    const p = raw as Loose;
    const out: MathPrimitiveFrame = {
      source: p.source as MathPrimitive,
      visible: p.visible !== false,
      values: (p.values as Record<string, number>) ?? {},
    };
    const toPt = (q: unknown): Pt => (Array.isArray(q) ? [num(q[0]), num(q[1])] : [num((q as Loose)?.x), num((q as Loose)?.y)]);
    if (p.polylines) out.polylines = arr(p.polylines).map((line) => arr(line).map(toPt));
    if (p.arrows)
      out.arrows = arr(p.arrows).map((a) => (Array.isArray(a) ? { x: num(a[0]), y: num(a[1]), dx: num(a[2]), dy: num(a[3]) } : (a as { x: number; y: number; dx: number; dy: number })));
    if (p.rects)
      out.rects = arr(p.rects).map((r) => (Array.isArray(r) ? { x: num(r[0]), y: num(r[1]), width: num(r[2]), height: num(r[3]) } : (r as { x: number; y: number; width: number; height: number })));
    if (p.polygon) out.polygon = arr(p.polygon).map(toPt);
    if (p.polygons) out.polygons = arr(p.polygons).map((poly) => arr(poly).map(toPt));
    if (p.surface) out.surface = p.surface as MathPrimitiveFrame["surface"];
    return out;
  });
  return { t: num(f.t) || 0, values: (f.values as Record<string, number>) ?? {}, primitives: prims, halted: false };
}

/** Read zs as a [j][i] accessor regardless of layout. */
export function surfaceZ(surface: NonNullable<MathPrimitiveFrame["surface"]>): (i: number, j: number) => number {
  const { xs, zs } = surface;
  if (zs.length > 0 && Array.isArray(zs[0])) return (i, j) => (zs as number[][])[j]?.[i] ?? Number.NaN;
  return (i, j) => (zs as number[])[j * xs.length + i] ?? Number.NaN;
}
