import { CompiledScene, compileExpr, evalNumOrExpr, type CompiledExpr, type CreateOptions, type RuntimeEngine, type SimulationInstance } from "@chalk/sims";
import type { Params, WorldBody, WorldVisual } from "@chalk/schema";
import { resolveShape, type BodyState, type NumericShape, type WorldFrame } from "./world-types";

/**
 * LOCAL ADAPTER for the `world` runtime until SIMS lands the Rapier engine (swap: delete this file and
 * the fallback in engines.ts). A deliberately small particle world: gravity + `forces`, balls bouncing
 * off fixed axis-aligned boxes/balls with `restitution`. Joints are ignored. Deterministic (fixed dt).
 */

interface Sim {
  id: string;
  body: WorldBody;
  fixed: boolean;
  mass: number;
  restitution: number;
  state: number[]; // x y angle vx vy omega
}

const MAX_STEPS = 60_000;

class WorldSim implements SimulationInstance {
  readonly kind = "world" as const;
  private p: Params;
  private times: number[] = [];
  private snaps: number[][][] = []; // [step][body][6]
  private _duration = 0;
  private readonly scene: CompiledScene;
  private readonly forces: Array<{ body: number; fx: CompiledExpr; fy: CompiledExpr }>;
  private readonly derived: Array<[string, CompiledExpr]>;
  private shapes: NumericShape[] = [];

  constructor(private readonly v: WorldVisual, opts: CreateOptions = {}) {
    this.p = { ...v.params, ...(opts.params as Params | undefined) };
    this.scene = new CompiledScene(v.scene);
    this.derived = Object.entries(v.derived ?? {}).map(([k, s]) => [k, compileExpr(s)]);
    this.forces = (v.forces ?? []).map((f) => ({ body: v.bodies.findIndex((b) => b.id === f.body), fx: compileExpr(f.fx), fy: compileExpr(f.fy) }));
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

  private bodyScope(t: number, sims: Sim[]): Record<string, number> {
    const s: Record<string, number> = { ...this.p, t };
    for (const sim of sims) {
      const [x, y, a, vx, vy, w] = sim.state as [number, number, number, number, number, number];
      Object.assign(s, { [`${sim.id}_x`]: x, [`${sim.id}_y`]: y, [`${sim.id}_angle`]: a, [`${sim.id}_vx`]: vx, [`${sim.id}_vy`]: vy, [`${sim.id}_omega`]: w });
    }
    for (const [k, e] of this.derived) s[k] = e.evaluate(s);
    return s;
  }

  private run() {
    const n = (x: number | string | undefined, d = 0) => (x === undefined ? d : evalNumOrExpr(x, this.p));
    this.shapes = this.v.bodies.map((b) => resolveShape(b.shape, (x) => evalNumOrExpr(x, this.p)));
    const sims: Sim[] = this.v.bodies.map((b, i) => {
      const shape = this.shapes[i]!;
      const area = shape.type === "ball" ? Math.PI * shape.r ** 2 : shape.type === "box" ? shape.width * shape.height : 1;
      return {
        id: b.id,
        body: b,
        fixed: b.type !== "dynamic",
        mass: b.mass !== undefined ? n(b.mass, 1) : n(b.density, 1) * area || 1,
        restitution: n(b.restitution, 0.3),
        state: [n(b.x), n(b.y), n(b.angle), n(b.vx), n(b.vy), n(b.omega)],
      };
    });
    const dt = this.v.dt ?? 1 / 120;
    const tMax = evalNumOrExpr(this.v.tMax, this.p);
    const g = [n(this.v.gravity.x), n(this.v.gravity.y)] as const;
    this.times = [0];
    this.snaps = [sims.map((s) => [...s.state])];
    let t = 0;
    let steps = 0;
    while (t < tMax - 1e-12 && steps++ < MAX_STEPS) {
      const h = Math.min(dt, tMax - t);
      const scope = this.bodyScope(t, sims);
      sims.forEach((s, i) => {
        if (s.fixed) return;
        let ax = g[0];
        let ay = g[1];
        for (const f of this.forces) if (f.body === i) {
          ax += f.fx.evaluate(scope) / s.mass;
          ay += f.fy.evaluate(scope) / s.mass;
        }
        s.state[3]! += ax * h;
        s.state[4]! += ay * h;
        s.state[0]! += s.state[3]! * h;
        s.state[1]! += s.state[4]! * h;
        s.state[2]! += s.state[5]! * h;
      });
      sims.forEach((s, i) => {
        if (s.fixed) return;
        const shape = this.shapes[i]!;
        const r = shape.type === "ball" ? shape.r : 0;
        sims.forEach((o, j) => {
          if (!o.fixed || j === i) return;
          const os = this.shapes[j]!;
          if (os.type !== "box") return;
          const hw = os.width / 2 + r;
          const hh = os.height / 2 + r;
          const dx = s.state[0]! - o.state[0]!;
          const dy = s.state[1]! - o.state[1]!;
          if (Math.abs(dx) < hw && Math.abs(dy) < hh) {
            if (hw - Math.abs(dx) < hh - Math.abs(dy)) {
              s.state[0] = o.state[0]! + Math.sign(dx || 1) * hw;
              s.state[3] = -s.state[3]! * Math.min(s.restitution, o.restitution || 1);
            } else {
              s.state[1] = o.state[1]! + Math.sign(dy || 1) * hh;
              s.state[4] = -s.state[4]! * Math.min(s.restitution, o.restitution || 1);
              if (Math.abs(s.state[4]!) < 0.05) s.state[4] = 0;
            }
          }
        });
      });
      t += h;
      this.times.push(t);
      this.snaps.push(sims.map((s) => [...s.state]));
    }
    this._duration = this.times[this.times.length - 1] ?? 0;
  }

  private at(t: number): number[][] {
    const ts = this.times;
    if (t <= 0) return this.snaps[0]!;
    if (t >= this._duration) return this.snaps[this.snaps.length - 1]!;
    let lo = 0;
    let hi = ts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (ts[mid]! <= t) lo = mid;
      else hi = mid;
    }
    const w = (t - ts[lo]!) / (ts[hi]! - ts[lo]! || 1);
    return this.snaps[lo]!.map((a, k) => a.map((v, c) => v + w * (this.snaps[hi]![k]![c]! - v)));
  }

  private scopeFrom(t: number, snap: number[][]): Record<string, number> {
    const s: Record<string, number> = { ...this.p, t };
    this.v.bodies.forEach((b, i) => {
      const [x, y, a, vx, vy, w] = snap[i] as [number, number, number, number, number, number];
      Object.assign(s, { [`${b.id}_x`]: x, [`${b.id}_y`]: y, [`${b.id}_angle`]: a, [`${b.id}_vx`]: vx, [`${b.id}_vy`]: vy, [`${b.id}_omega`]: w });
    });
    for (const [k, e] of this.derived) s[k] = e.evaluate(s);
    return s;
  }

  sample(tReq: number): WorldFrame {
    const t = Math.max(0, Math.min(tReq, this._duration));
    const snap = this.at(t);
    const values = this.scopeFrom(t, snap);
    const history = () => {
      const out: Array<Record<string, number>> = [];
      const stride = Math.max(1, Math.floor(this.times.length / 600));
      for (let i = 0; i < this.times.length && this.times[i]! <= t; i += stride) out.push(this.scopeFrom(this.times[i]!, this.snaps[i]!));
      return out;
    };
    const bodies: BodyState[] = this.v.bodies.map((b, i) => {
      const [x, y, angle, vx, vy, omega] = snap[i] as [number, number, number, number, number, number];
      return { id: b.id, shape: this.shapes[i]!, x, y, angle, vx, vy, omega };
    });
    return { t, values, primitives: this.scene.evaluate(values, history), halted: false, bodies };
  }

  metrics() {
    return {};
  }
  dispose() {
    this.snaps = [];
    this.times = [];
  }
}

export const worldFallbackEngine: RuntimeEngine<"world"> = {
  kind: "world",
  create: (visual, options) => new WorldSim(visual, options),
};
