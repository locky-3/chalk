import type { MathPrimitive, MathVisual, Params, StaticEngine, ValidationIssue } from "@chalk/schema";
import { compileExpr, CONSTANTS, parseScopedExpr } from "../expr.js";
import type { CreateOptions, EvaluatedPrimitive, MathFrame, RuntimeEngine, SimulationInstance } from "../types.js";
import { checkControls, checkExpr, checkIds, issue } from "../validation.js";
import { integral, marchingSquares, range, riemannBands, RIEMANN_RULES, sampleCurve, slope, sumBands, type Point, type Rule } from "./math-geometry.js";

function variables(p: MathPrimitive): string[] {
  switch (p.type) {
    case "function": return ["x"];
    case "parametric": return ["t"];
    case "implicit":
    case "vectorField":
    case "surface3d": return ["x", "y"];
    default: return [];
  }
}

function entries(p: MathPrimitive): Array<[string, string]> {
  switch (p.type) {
    case "point":
    case "parametric": return [["x", p.x], ["y", p.y], ...(p.z ? [["z", p.z] as [string, string]] : [])];
    case "segment": return [["x1", p.x1], ["y1", p.y1], ["x2", p.x2], ["y2", p.y2]];
    case "vector": return [["x", p.x], ["y", p.y], ["dx", p.dx], ["dy", p.dy]];
    case "vectorField": return [["dx", p.dx], ["dy", p.dy]];
    case "function":
    case "implicit":
    case "surface3d": return [["expr", p.expr]];
    case "tangent": return [["at", p.at]];
    case "secant": return [["a", p.a], ["b", p.b]];
    case "riemann": return [["from", p.from], ["to", p.to], ["n", p.n]];
    case "areaUnder": return [["from", p.from], ["to", p.to]];
    case "label": return [["x", p.x], ["y", p.y], ...(p.value ? [["value", p.value] as [string, string]] : [])];
  }
}

function domains(p: MathPrimitive) {
  switch (p.type) {
    case "function": return p.domain ? [["domain", p.domain]] as const : [];
    case "parametric": return [["t", p.t]] as const;
    case "surface3d": return [["x", p.x], ["y", p.y]] as const;
    default: return [];
  }
}

type ScopedExpression = Extract<ReturnType<typeof parseScopedExpr>, { ok: true }>["expr"];

function planDerived(
  visual: MathVisual,
  functions: ReadonlyMap<string, { symbols: string[] }>,
  issues: ValidationIssue[],
) {
  const ids = new Set(functions.keys());
  const fn = new Map<number, ReadonlySet<string>>([[0, ids]]);
  const calls = new Map([
    ["slope", { arity: 2, literals: fn }],
    ["integral", { arity: 3, literals: fn }],
    ["riemann", { arity: 5, literals: new Map([...fn, [4, RIEMANN_RULES]]) }],
  ]);
  // Like ode: a derived entry may use params and derived entries declared before it.
  const scope = new Set(Object.keys(visual.params));
  const parsed = new Map<string, ScopedExpression>();
  for (const [name, source] of Object.entries(visual.derived ?? {})) {
    const result = parseScopedExpr(source, scope, calls);
    if (result.ok) parsed.set(name, result.expr);
    else issues.push(issue("expr", ["derived", name], result.error.message));
    scope.add(name);
  }
  const plan: Array<[string, ScopedExpression]> = [];
  const visited = new Map<string, "visiting" | "done">();
  const visit = (name: string) => {
    if (visited.get(name) === "visiting") {
      issues.push(issue("derived_cycle", ["derived", name], `Function helpers create a dependency cycle at "${name}"`));
    }
    const expr = parsed.get(name);
    if (!expr || visited.has(name)) return;
    visited.set(name, "visiting");
    for (const call of expr.calls) for (const symbol of functions.get(call.args.get(0)!)?.symbols ?? []) {
      if (symbol !== "x") visit(symbol);
    }
    visited.set(name, "done");
    plan.push([name, expr]);
  };
  for (const name of parsed.keys()) visit(name);
  return plan;
}

export const mathStaticEngine: StaticEngine<"math"> = {
  kind: "math",
  validate(v) {
    const issues: ValidationIssue[] = [];
    const params = new Set(Object.keys(v.params));
    const base = new Set(params);
    for (const name of Object.keys(v.derived ?? {})) {
      if (base.has(name) || CONSTANTS.has(name)) issues.push(issue("name_collision", ["derived", name], `Name "${name}" is already in scope`));
      base.add(name);
    }
    checkControls(v.params, v.controls, issues);
    checkIds(v.primitives.map(({ id }, i) => [id, ["primitives", i, "id"]]), issues);
    if (v.animate && !params.has(v.animate.param)) {
      issues.push(issue("unknown_param", ["animate", "param"], `Unknown animated param "${v.animate.param}"`));
    }
    const { xMin, xMax, yMin, yMax, zMin, zMax } = v.viewport;
    if (xMax <= xMin || yMax <= yMin || (zMin !== undefined && zMax !== undefined && zMax <= zMin)) {
      issues.push(issue("invalid_viewport", ["viewport"], "Viewport bounds must be increasing"));
    }
    const functions = new Map(v.primitives.filter((p) => p.type === "function").map((p) => [p.id, { symbols: [] as string[] }]));
    v.primitives.forEach((p, i) => {
      const path = ["primitives", i];
      const scoped = new Set([...base, ...variables(p)]);
      for (const [key, src] of entries(p)) {
        const parsed = parseScopedExpr(src, scoped);
        if (!parsed.ok) issues.push(issue("expr", [...path, key], parsed.error.message));
        else if (p.type === "function") functions.set(p.id, parsed.expr);
      }
      if (p.visibleWhen) checkExpr(p.visibleWhen, scoped, [...path, "visibleWhen"], issues);
      for (const [key, bounds] of domains(p)) {
        bounds.forEach((bound, j) => checkExpr(bound, params, [...path, key, j], issues));
      }
      if ("of" in p && !functions.has(p.of)) {
        issues.push(issue("unknown_function", [...path, "of"], `"${p.of}" must reference a function primitive`));
      }
      if (p.type === "point" && p.drag) {
        for (const key of ["xParam", "yParam"] as const) {
          const param = p.drag[key];
          if (param && !params.has(param)) issues.push(issue("unknown_param", [...path, "drag", key], `Unknown drag param "${param}"`));
        }
      }
    });
    planDerived(v, functions, issues);
    return issues;
  },
  elementIds: (visual) => visual.primitives.map(({ id }) => id),
};

function compilePrimitive(source: MathPrimitive) {
  const fields = new Map(entries(source).map(([key, src]) => [key, compileExpr(src)]));
  const bounds = new Map(domains(source).map(([key, [a, b]]) => [key, [compileExpr(a), compileExpr(b)] as const]));
  return { source, fields, bounds, visibleWhen: source.visibleWhen ? compileExpr(source.visibleWhen) : undefined };
}

class MathSimulation implements SimulationInstance<MathFrame> {
  readonly kind = "math" as const;
  private p: Params;
  private readonly primitives;
  private readonly functions;
  private readonly derived;

  constructor(private readonly visual: MathVisual, options: CreateOptions = {}) {
    this.p = { ...visual.params, ...(options.params as Params) };
    this.primitives = visual.primitives.map(compilePrimitive);
    this.functions = new Map(this.primitives.filter((p) => p.source.type === "function")
      .map((p) => [p.source.id, p.fields.get("expr")!]));
    const issues: ValidationIssue[] = [];
    this.derived = planDerived(visual, this.functions, issues);
    if (issues.length) throw new Error(issues[0]!.message);
  }

  get params() { return this.p; }
  get duration() { return this.visual.animate?.duration ?? 0; }

  setParams(params: Partial<Params>) {
    this.p = { ...this.p, ...(params as Params) };
  }

  private context(time: number) {
    const animate = this.visual.animate;
    const t = animate?.loop
      ? Math.max(0, time) % animate.duration
      : Math.max(0, Math.min(time, this.duration));
    const params = { ...this.p };
    if (animate) params[animate.param] = animate.from + (animate.to - animate.from) * (t / animate.duration);
    const scope: Params = Object.assign(Object.create(null), params);
    const curve = (id: string) => {
      const expr = this.functions.get(id)!;
      const local = { ...scope, x: 0 };
      return (x: number) => {
        local.x = x;
        return expr.evaluate(local);
      };
    };
    const helpers = {
      slope: (id: string, x: number) => slope(curve(id), x),
      integral: (id: string, a: number, b: number) => integral(curve(id), a, b),
      riemann: (id: string, a: number, b: number, n: number, rule: Rule) => sumBands(riemannBands(curve(id), a, b, n, rule)),
    };
    for (const [name, expr] of this.derived) scope[name] = expr.evaluate(scope, helpers);
    return { t, params, scope, curve };
  }

  sample(time: number): MathFrame {
    const { t, params, scope, curve } = this.context(time);
    const viewport = this.visual.viewport;
    const { xMin, xMax, yMin, yMax } = viewport;
    const scales = [xMax - xMin, yMax - yMin, (viewport.zMax ?? yMax) - (viewport.zMin ?? yMin)];
    const primitives = this.primitives.map(({ source: p, fields, bounds, visibleWhen }): EvaluatedPrimitive<MathPrimitive> => {
      const domain = (key: "x" | "y" | "domain" | "t", fallback: Point): Point => {
        const bound = bounds.get(key);
        return bound ? [bound[0].evaluate(params), bound[1].evaluate(params)] : fallback;
      };
      const xDomain = domain(p.type === "function" ? "domain" : "x", [xMin, xMax]);
      const yDomain = domain("y", [yMin, yMax]);
      const tDomain = domain("t", [0, 1]);
      const midpoint = ([a, b]: Point) => (a + b) / 2;
      const local = { ...scope };
      for (const variable of variables(p)) {
        local[variable] = midpoint(variable === "x" ? xDomain : variable === "y" ? yDomain : tDomain);
      }
      const out: EvaluatedPrimitive<MathPrimitive> = { source: p, visible: !visibleWhen || Boolean(visibleWhen.evaluate(local)), values: {} };
      if (!out.visible) return out;
      const evalField = (key: string) => fields.get(key)!.evaluate(local);
      const xy = (x: number, y: number) => { local.x = x; local.y = y; };
      switch (p.type) {
        case "function":
          out.polylines = sampleCurve((x): Point => {
            local.x = x;
            return [x, evalField("expr")];
          }, ...xDomain, scales);
          break;
        case "parametric": {
          if (p.z) {
            out.spatialPolylines = sampleCurve((u) => {
              local.t = u;
              return [evalField("x"), evalField("y"), evalField("z")];
            }, ...tDomain, scales);
            out.polylines = out.spatialPolylines.map((line) => line.map(([x, y]) => [x, y]));
          } else {
            out.polylines = sampleCurve((u) => {
              local.t = u;
              return [evalField("x"), evalField("y")];
            }, ...tDomain, scales);
          }
          break;
        }
        case "implicit":
          out.polylines = marchingSquares((x, y) => { xy(x, y); return evalField("expr"); }, viewport);
          break;
        case "vectorField": {
          const step = Math.max(p.step ?? Math.max(scales[0]!, scales[1]!) / 14, Math.max(scales[0]!, scales[1]!) / 64);
          const xs = Math.floor(scales[0]! / step + 1e-10);
          const ys = Math.floor(scales[1]! / step + 1e-10);
          out.arrows = [];
          for (let j = 0; j <= ys; j++) for (let i = 0; i <= xs; i++) {
            const x = xMin + i * step, y = yMin + j * step;
            xy(x, y);
            const dx = evalField("dx"), dy = evalField("dy");
            const magnitude = Math.hypot(dx, dy);
            if (Number.isFinite(magnitude)) {
              const factor = magnitude ? 0.7 * step / magnitude : 0;
              out.arrows.push({ x, y, dx: dx * factor, dy: dy * factor, magnitude });
            }
          }
          break;
        }
        case "surface3d": {
          const xs = range(...xDomain, 36), ys = range(...yDomain, 36);
          const zs = ys.map((y) => xs.map((x) => { xy(x, y); return evalField("expr"); }));
          out.surface = { xs, ys, zs };
          break;
        }
        case "tangent": {
          const f = curve(p.of);
          const x0 = evalField("at"), y0 = f(x0);
          const m = slope(f, x0);
          const dx = (p.length ?? scales[0]! / 3) / (2 * Math.hypot(1, m));
          out.values = { x0, y0, slope: m, x1: x0 - dx, y1: y0 - m * dx, x2: x0 + dx, y2: y0 + m * dx };
          break;
        }
        case "secant": {
          const f = curve(p.of);
          const x1 = evalField("a"), x2 = evalField("b");
          const y1 = f(x1), y2 = f(x2);
          out.values = { x1, y1, x2, y2, slope: x2 === x1 ? slope(f, x1) : (y2 - y1) / (x2 - x1) };
          break;
        }
        case "areaUnder": {
          const f = curve(p.of);
          const lines = sampleCurve((x): Point => [x, f(x)], evalField("from"), evalField("to"), scales);
          out.polygons = lines.map((line) => [[line[0]![0], 0], ...line, [line.at(-1)![0], 0]]);
          out.polygon = out.polygons[0] ?? [];
          break;
        }
        case "riemann": {
          const bands = riemannBands(curve(p.of), evalField("from"), evalField("to"), evalField("n"), p.rule);
          out.values.sum = sumBands(bands);
          const visible = bands.filter(({ left, right }) => Number.isFinite(left) && Number.isFinite(right));
          out.rects = visible.map(({ x, width, left, right }) => ({ x: Math.min(x, x + width), y: 0, width: Math.abs(width), height: (left + right) / 2 }));
          if (p.rule === "trapezoid") out.polygons = visible.map(({ x, width, left, right }) =>
            [[x, 0], [x, left], [x + width, right], [x + width, 0]]);
          break;
        }
        default:
          out.values = Object.fromEntries([...fields].map(([key, expr]) => [key, expr.evaluate(local)]));
      }
      return out;

    });
    return { t, values: { ...scope }, primitives, halted: false };
  }

  metrics() {
    const { scope } = this.context(this.visual.animate?.loop ? 0 : this.duration);
    return Object.fromEntries(this.derived.map(([name]) => [name, scope[name]!]));
  }

  dispose() { /* No external resources. */ }
}

export const mathRuntimeEngine: RuntimeEngine<"math"> = {
  kind: "math",
  create: (visual, options) => new MathSimulation(visual, options),
};
