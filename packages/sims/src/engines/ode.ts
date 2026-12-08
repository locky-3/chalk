import type { OdeVisual, Params, StaticEngine, ValidationIssue } from "@chalk/schema";
import { CONSTANTS, compileExpr, evalNumOrExpr, parseExpr, type CompiledExpr } from "../expr.js";
import { CompiledScene, sceneElementIds, validateScene } from "../scene-eval.js";
import type { CreateOptions, Frame, RuntimeEngine, SimulationInstance } from "../types.js";

/**
 * MINIMAL Phase-0 ode engine (owner: SIMS will replace internals; keep the interfaces).
 * Fixed-step RK4 for both "rk4" and "rk45", events located by bisection, linear interpolation.
 */

const DEFAULT_DT = 0.01;
const MAX_STEPS = 200_000;

type Path = (string | number)[];
const err = (code: string, path: Path, message: string): ValidationIssue => ({ severity: "error", code, path, message });

function check(src: string | number, allowed: ReadonlySet<string>, path: Path, out: ValidationIssue[]): void {
  const r = parseExpr(src, allowed);
  if (!r.ok) out.push(err("expr", path, r.error.message));
}

export const odeStaticEngine: StaticEngine<"ode"> = {
  kind: "ode",
  validate(v) {
    const issues: ValidationIssue[] = [];
    const stateNames = v.state.map((s) => s.name);
    const params = Object.keys(v.params);
    const derivedNames = Object.keys(v.derived ?? {});
    // Name collisions.
    const all = [...stateNames, ...params, ...derivedNames, "t"];
    const dup = all.filter((n, i) => all.indexOf(n) !== i);
    for (const n of new Set(dup)) issues.push(err("name_collision", [], `"${n}" is defined more than once (state/params/derived/t)`));
    for (const n of all) if (CONSTANTS.has(n) && n !== "e") issues.push(err("reserved_name", [], `"${n}" is a reserved constant`));

    const paramScope = new Set(params);
    v.state.forEach((s, i) => check(s.initial, paramScope, ["state", i, "initial"], issues));
    check(v.tMax, paramScope, ["tMax"], issues);

    const base = new Set(["t", ...stateNames, ...params]);
    const derivedScope = new Set(base);
    for (const [name, src] of Object.entries(v.derived ?? {})) {
      check(src, derivedScope, ["derived", name], issues); // only earlier derived entries
      derivedScope.add(name);
    }
    for (const s of stateNames) {
      if (!(s in v.derivatives)) issues.push(err("missing_derivative", ["derivatives"], `No derivative for state "${s}"`));
    }
    for (const [name, src] of Object.entries(v.derivatives)) {
      if (!stateNames.includes(name)) issues.push(err("unknown_state", ["derivatives", name], `"${name}" is not a state variable`));
      check(src, derivedScope, ["derivatives", name], issues);
    }
    v.events?.forEach((e, i) => {
      check(e.when, derivedScope, ["events", i, "when"], issues);
      for (const [name, src] of Object.entries(e.set ?? {})) {
        if (!stateNames.includes(name)) issues.push(err("unknown_state", ["events", i, "set", name], `"${name}" is not a state variable`));
        check(src, derivedScope, ["events", i, "set", name], issues);
      }
    });
    const metricScope = new Set(derivedScope);
    v.metrics?.forEach((m, i) => {
      check(m.expr, derivedScope, ["metrics", i, "expr"], issues);
      metricScope.add(m.name);
    });
    v.controls.forEach((c, i) => {
      const value = v.params[c.param];
      if (value === undefined) issues.push(err("unknown_param", ["controls", i, "param"], `Control references unknown param "${c.param}"`));
      else if (value < c.min || value > c.max)
        issues.push(err("param_out_of_range", ["controls", i], `Param "${c.param}" = ${value} is outside [${c.min}, ${c.max}]`));
    });
    issues.push(...validateScene(v.scene, metricScope, ["scene"]));
    return issues;
  },
  elementIds(v) {
    return sceneElementIds(v.scene);
  },
};

interface Compiled {
  names: string[];
  derived: Array<[string, CompiledExpr]>;
  derivs: CompiledExpr[];
  events: Array<{ id: string; when: CompiledExpr; action: "stop" | "set"; set: Array<[number, CompiledExpr]> }>;
  metrics: Array<[string, CompiledExpr]>;
}

function compile(v: OdeVisual): Compiled {
  const names = v.state.map((s) => s.name);
  return {
    names,
    derived: Object.entries(v.derived ?? {}).map(([k, src]) => [k, compileExpr(src)]),
    derivs: names.map((n) => compileExpr(v.derivatives[n] ?? "0")),
    events: (v.events ?? []).map((e) => ({
      id: e.id,
      when: compileExpr(e.when),
      action: e.action,
      set: Object.entries(e.set ?? {}).map(([k, src]) => [names.indexOf(k), compileExpr(src)]),
    })),
    metrics: (v.metrics ?? []).map((m) => [m.name, compileExpr(m.expr)]),
  };
}

class OdeSimulation implements SimulationInstance {
  readonly kind = "ode" as const;
  private p: Params;
  private readonly c: Compiled;
  private readonly scene: CompiledScene;
  private times: number[] = [];
  private states: Float64Array[] = [];
  private haltReason: string | undefined;
  private _duration = 0;

  constructor(private readonly v: OdeVisual, opts: CreateOptions = {}) {
    this.p = { ...v.params, ...(opts.params as Params | undefined) };
    this.c = compile(v);
    this.scene = new CompiledScene(v.scene);
    this.run();
  }

  get duration() {
    return this._duration;
  }
  get params() {
    return this.p;
  }

  setParams(params: Partial<Params>) {
    this.p = { ...this.p, ...(params as Params) };
    this.run();
  }

  private scope(t: number, y: ArrayLike<number>): Record<string, number> {
    const s: Record<string, number> = { ...this.p, t };
    this.c.names.forEach((n, i) => (s[n] = y[i]!));
    for (const [k, e] of this.c.derived) s[k] = e.evaluate(s);
    return s;
  }

  private f(t: number, y: Float64Array): Float64Array {
    const s = this.scope(t, y);
    return Float64Array.from(this.c.derivs, (d) => d.evaluate(s));
  }

  private rk4(t: number, y: Float64Array, h: number): Float64Array {
    const add = (a: Float64Array, b: Float64Array, k: number) => a.map((v, i) => v + k * b[i]!);
    const k1 = this.f(t, y);
    const k2 = this.f(t + h / 2, add(y, k1, h / 2));
    const k3 = this.f(t + h / 2, add(y, k2, h / 2));
    const k4 = this.f(t + h, add(y, k3, h));
    return y.map((v, i) => v + (h / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!));
  }

  private triggered(t: number, y: Float64Array): number[] {
    const s = this.scope(t, y);
    return this.c.events.map((e) => e.when.evaluate(s));
  }

  private run() {
    const pScope = { ...this.p };
    const tMax = evalNumOrExpr(this.v.tMax, pScope);
    const dt = this.v.integrator?.dt ?? DEFAULT_DT;
    let y: Float64Array = Float64Array.from(this.v.state, (s) => evalNumOrExpr(s.initial, pScope));
    let t = 0;
    this.times = [0];
    this.states = [y];
    this.haltReason = undefined;
    let prev = this.triggered(t, y);
    let steps = 0;
    while (t < tMax - 1e-12 && steps++ < MAX_STEPS) {
      const h = Math.min(dt, tMax - t);
      let yn = this.rk4(t, y, h);
      let tn = t + h;
      const now = this.triggered(tn, yn);
      const fired = this.c.events.findIndex((_, i) => !prev[i] && now[i]);
      if (fired >= 0) {
        // Bisect the step to locate the crossing.
        let lo = 0;
        let hi = h;
        for (let k = 0; k < 40; k++) {
          const mid = (lo + hi) / 2;
          if (this.triggered(t + mid, this.rk4(t, y, mid))[fired]) hi = mid;
          else lo = mid;
        }
        tn = t + hi;
        yn = this.rk4(t, y, hi);
        const ev = this.c.events[fired]!;
        if (ev.action === "stop") {
          this.times.push(tn);
          this.states.push(yn);
          this.haltReason = ev.id;
          break;
        }
        const s = this.scope(tn, yn);
        const next = Float64Array.from(yn);
        for (const [idx, e] of ev.set) if (idx >= 0) next[idx] = e.evaluate(s);
        yn = next;
      }
      t = tn;
      y = yn;
      this.times.push(t);
      this.states.push(y);
      prev = this.triggered(t, y);
    }
    this._duration = this.times[this.times.length - 1] ?? 0;
  }

  private stateAt(t: number): Float64Array {
    const ts = this.times;
    if (t <= 0) return this.states[0]!;
    if (t >= this._duration) return this.states[this.states.length - 1]!;
    let lo = 0;
    let hi = ts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (ts[mid]! <= t) lo = mid;
      else hi = mid;
    }
    const a = this.states[lo]!;
    const b = this.states[hi]!;
    const w = (t - ts[lo]!) / (ts[hi]! - ts[lo]! || 1);
    return a.map((v, i) => v + w * (b[i]! - v));
  }

  sample(tReq: number): Frame {
    const t = Math.max(0, Math.min(tReq, this._duration));
    const values = this.scope(t, this.stateAt(t));
    for (const [k, e] of this.c.metrics) values[k] = e.evaluate(values);
    const history = () => {
      const out: Array<Record<string, number>> = [];
      for (let i = 0; i < this.times.length && this.times[i]! <= t; i++) {
        const s = this.scope(this.times[i]!, this.states[i]!);
        for (const [k, e] of this.c.metrics) s[k] = e.evaluate(s);
        out.push(s);
      }
      return out;
    };
    const halted = this.haltReason !== undefined && t >= this._duration;
    const frame: Frame = { t, values, primitives: this.scene.evaluate(values, history), halted };
    if (halted && this.haltReason) frame.haltReason = this.haltReason;
    return frame;
  }

  metrics() {
    const end = this.sample(this._duration).values;
    const start = this.sample(0).values;
    const out: Record<string, number> = {};
    for (const [k] of this.c.metrics) {
      out[k] = end[k]!;
      const s = start[k]!;
      out[`${k}_drift`] = Math.abs(end[k]! - s) / (Math.abs(s) || 1);
    }
    return out;
  }

  dispose() {
    this.times = [];
    this.states = [];
  }
}

export const odeRuntimeEngine: RuntimeEngine<"ode"> = {
  kind: "ode",
  create: (visual, options) => new OdeSimulation(visual, options),
};
