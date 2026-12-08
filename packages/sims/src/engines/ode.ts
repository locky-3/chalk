import type { OdeVisual, Params, ScenePrimitive, StaticEngine, ValidationIssue } from "@chalk/schema";
import { CONSTANTS, compileScopedExpr as compileExpr } from "../expr.js";
import { CompiledScene, sceneElementIds, validateScene } from "../scene-eval.js";
import type { CreateOptions, Frame, RuntimeEngine, SimulationInstance } from "../types.js";

import { checkControls, checkExpr as check, checkIds, issue as err } from "../validation.js";
import { rk4, rk45, type State, type Step } from "./integrators.js";

const DEFAULT_DT = 0.01;
const MAX_STEPS = 200_000;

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
      if (!Object.hasOwn(v.derivatives, s)) issues.push(err("missing_derivative", ["derivatives"], `No derivative for state "${s}"`));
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
    checkControls(v.params, v.controls, issues);
    checkIds((v.events ?? []).map((e, i) => [e.id, ["events", i, "id"]]), issues);
    const metricNames = new Set(derivedScope);
    v.metrics?.forEach((m, i) => {
      for (const name of [m.name, `${m.name}_drift`]) {
        if (metricNames.has(name) || CONSTANTS.has(name)) {
          issues.push(err("name_collision", ["metrics", i, "name"], `Metric name "${name}" is already in scope`));
        }
        metricNames.add(name);
      }
    });
    issues.push(...validateScene(v.scene, metricScope, ["scene"]));
    return issues;
  },
  elementIds(v) {
    return sceneElementIds(v.scene);
  },
};

type CompiledExpr = ReturnType<typeof compileExpr>;

interface Compiled {
  names: string[];
  initial: CompiledExpr[];
  tMax: CompiledExpr;
  derived: Array<[string, CompiledExpr]>;
  derivs: CompiledExpr[];
  events: Array<{ id: string; when: CompiledExpr; action: "stop" | "set"; set: Array<[number, CompiledExpr]> }>;
  metrics: Array<[string, CompiledExpr]>;
}

function compile(v: OdeVisual): Compiled {
  const names = v.state.map((s) => s.name);
  return {
    names,
    initial: v.state.map((s) => compileExpr(s.initial)),
    tMax: compileExpr(v.tMax),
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

interface HistoryPoint {
  t: number;
  values: Record<string, number>;
  next?: { step: Step; h: number };
}

class OdeSimulation implements SimulationInstance<Frame<ScenePrimitive>> {
  readonly kind = "ode" as const;
  private p: Params;
  private readonly c: Compiled;
  private readonly scene: CompiledScene;
  private history: HistoryPoint[] = [];
  private haltReason: string | undefined;

  constructor(private readonly v: OdeVisual, opts: CreateOptions = {}) {
    this.p = { ...v.params, ...(opts.params as Params | undefined) };
    this.c = compile(v);
    this.scene = new CompiledScene(v.scene);
    this.run();
  }

  get duration() { return this.history.at(-1)?.t ?? 0; }
  get params() { return this.p; }

  setParams(params: Partial<Params>) {
    const previous = this.p;
    this.p = { ...this.p, ...(params as Params) };
    try {
      this.run();
    } catch (error) {
      this.p = previous;
      throw error;
    }
  }

  private scope(t: number, y: State) {
    const s = new Map(Object.entries(this.p));
    s.set("t", t);
    this.c.names.forEach((name, i) => s.set(name, y[i]!));
    for (const [name, expr] of this.c.derived) s.set(name, expr.evaluate(s));
    return s;
  }

  private values(scope: ReadonlyMap<string, number>) {
    return Object.fromEntries([...scope, ...this.c.metrics.map(([name, expr]): [string, number] => [name, expr.evaluate(scope)])]);
  }

  private readonly f = (t: number, y: State): State => {
    const s = this.scope(t, y);
    return Float64Array.from(this.c.derivs, (d) => d.evaluate(s));
  };

  private run() {
    const tMax = this.c.tMax.evaluate(this.p);
    let y: State = Float64Array.from(this.c.initial, (e) => e.evaluate(this.p));
    if (!Number.isFinite(tMax) || tMax < 0 || !y.every(Number.isFinite)) {
      throw new Error("ODE requires finite initial conditions and a nonnegative finite tMax");
    }

    const { method, dt = DEFAULT_DT, rtol = 1e-6, atol = 1e-9 } = this.v.integrator ?? {};
    const adaptive = method === "rk45";
    let t = 0;
    let h = dt;
    let haltReason: string | undefined;
    let scope = this.scope(t, y);
    const history: HistoryPoint[] = [{ t, values: this.values(scope) }];
    const active = this.c.events.map((e) => Boolean(e.when.evaluate(scope)));

    for (let steps = 0; t < tMax && steps < MAX_STEPS; steps++) {
      h = Math.min(h, tMax - t);
      if (t + h === t) throw new Error("ODE integrator step underflow");
      const step = adaptive ? rk45(this.f, t, y, h, rtol, atol) : rk4(this.f, t, y, h);
      if (!Number.isFinite(step.error) || !step.end.every(Number.isFinite)) {
        if (!adaptive) throw new Error("ODE integration produced a non-finite state");
        h *= 0.2;
        continue;
      }

      const factor = Math.min(5, Math.max(0.2, 0.9 * step.error ** -0.2));
      if (adaptive && step.error > 1) {
        h *= factor;
        continue;
      }

      let nextT = t + h;
      let nextY = step.end;
      let nextScope = this.scope(nextT, nextY);
      const crossings: { index: number; fraction: number }[] = [];
      this.c.events.forEach((event, index) => {
        if (active[index] || !event.when.evaluate(nextScope)) return;
        let lo = 0;
        let hi = 1;
        for (let k = 0; k < 48 && (hi - lo) * h > 1e-12; k++) {
          const mid = (lo + hi) / 2;
          if (event.when.evaluate(this.scope(t + h * mid, step.at(mid)))) hi = mid;
          else lo = mid;
        }
        crossings.push({ index, fraction: hi });
      });
      crossings.sort((a, b) => a.fraction - b.fraction || a.index - b.index);

      const first = crossings[0];
      if (first) {
        nextT = t + h * first.fraction;
        nextY = step.at(first.fraction).slice();
        const before = this.scope(nextT, nextY);
        for (const crossing of crossings) {
          if ((crossing.fraction - first.fraction) * h > 1e-12) break;
          const event = this.c.events[crossing.index]!;
          if (event.action === "stop") {
            haltReason = event.id;
            break;
          }
          for (const [index, e] of event.set) if (index >= 0) nextY[index] = e.evaluate(before);
        }
        nextScope = this.scope(nextT, nextY);
      }

      history.at(-1)!.next = { step, h };
      t = nextT;
      y = nextY;
      scope = nextScope;
      history.push({ t, values: this.values(scope) });
      if (haltReason !== undefined) break;
      this.c.events.forEach((e, i) => { active[i] = Boolean(e.when.evaluate(scope)); });
      h = adaptive ? h * factor : dt;
    }
    if (!haltReason && t < tMax) throw new Error("ODE integration exceeded the step limit");
    this.history = history;
    this.haltReason = haltReason;
  }

  sample(tReq: number): Frame<ScenePrimitive> {
    const t = Math.max(0, Math.min(tReq, this.duration));
    const history = this.history;
    let lo = 0;
    let hi = history.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (history[mid]!.t <= t) lo = mid;
      else hi = mid;
    }
    const point = history[lo]!;
    const values = point.next && point.t !== t
      ? this.values(this.scope(t, point.next.step.at((t - point.t) / point.next.h)))
      : { ...point.values };
    const halted = this.haltReason !== undefined && t >= this.duration;
    const primitives = this.scene.evaluate(values, () => history.slice(0, lo + 1).map((p) => p.values));
    return { t, values, primitives, halted, ...(halted && { haltReason: this.haltReason }) };
  }

  metrics() {
    const start = this.history[0]?.values ?? {};
    const end = this.history.at(-1)?.values ?? {};
    return Object.fromEntries(this.c.metrics.flatMap(([k]) => [
      [k, end[k]!],
      [`${k}_drift`, Math.abs(end[k]! - start[k]!) / (Math.abs(start[k]!) || 1)],
    ]));
  }

  dispose() {
    this.history = [];
  }
}

export const odeRuntimeEngine: RuntimeEngine<"ode"> = {
  kind: "ode",
  create: (visual, options) => new OdeSimulation(visual, options),
};
