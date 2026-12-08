import type { NumOrExpr, Params, ScenePrimitive, StaticEngine, WorldVisual } from "@chalk/schema";
import { compileExpr, CONSTANTS, evalNumOrExpr, parseExpr } from "../expr.js";
import { CompiledScene, sceneElementIds, validateScene } from "../scene-eval.js";
import type { CreateOptions, RuntimeEngine, SimulationInstance, WorldFrame } from "../types.js";
import { checkControls, checkExpr, checkIds, issue, type Path } from "../validation.js";
import { cross, partition, resolveShape } from "./world-shapes.js";

type Rapier = typeof import("@dimforge/rapier2d-compat");
type Body = ReturnType<InstanceType<Rapier["World"]>["createRigidBody"]>;
type Vec = { x: number; y: number };
const ZERO = { x: 0, y: 0 };
const SUFFIXES = ["x", "y", "vx", "vy", "angle", "omega"] as const;
const BODY_FIELDS = [...SUFFIXES, "mass", "density", "friction", "restitution"] as const;
const entities = ["bodies", "joints", "forces"] as const;
let rapier: Rapier | undefined;
let loading: Promise<void> | undefined;

function init() {
  return loading ??= import("@dimforge/rapier2d-compat").then(async (module) => {
    await module.init();
    rapier = module;
  }).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
}

export const worldStaticEngine: StaticEngine<"world"> = {
  kind: "world",
  validate(v) {
    const issues: ReturnType<typeof validateScene> = [];
    const params = new Set(Object.keys(v.params));
    const base = new Set(["t", ...v.bodies.flatMap((b) => SUFFIXES.map((suffix) => `${b.id}_${suffix}`))]);
    const addName = (name: string, path: Path) => {
      if (base.has(name) || (CONSTANTS.has(name) && name !== "e")) {
        issues.push(issue("name_collision", path, `Name "${name}" is already in scope`));
      }
      base.add(name);
    };
    for (const name of params) addName(name, ["params", name]);

    const num = (src: NumOrExpr | undefined, path: Path, accepts: (value: number) => boolean = () => true) => {
      if (src === undefined) return;
      const parsed = parseExpr(src, params);
      if (!parsed.ok) {
        issues.push(issue("expr", path, parsed.error.message));
        return;
      }
      const value = parsed.expr.evaluate(v.params);
      if (!Number.isFinite(Math.fround(value)) || !accepts(value)) {
        issues.push(issue("invalid_value", path, "Expression evaluates to an invalid world value at default params"));
      }
    };
    const vec = (value: { x: NumOrExpr; y: NumOrExpr } | undefined, path: Path) => {
      if (!value) return;
      num(value.x, [...path, "x"]);
      num(value.y, [...path, "y"]);
    };
    num(v.tMax, ["tMax"], (x) => x >= 0);
    vec(v.gravity, ["gravity"]);

    const ids = new Set(v.bodies.map((b) => b.id));
    const bodyRef = (id: string, path: Path) => {
      if (!ids.has(id)) issues.push(issue("unknown_body", path, `Unknown body "${id}"`));
    };
    v.bodies.forEach((b, i) => {
      const path = ["bodies", i];
      for (const key of BODY_FIELDS) {
        num(b[key], [...path, key], (value) => {
          if (key === "mass" || key === "density") return value > 0;
          if (key === "friction") return value >= 0;
          if (key === "restitution") return value >= 0 && value <= 1;
          return true;
        });
      }
      const shapePath = [...path, "shape"];
      const before = issues.length;
      const shape = b.shape;
      if (shape.type === "ball") num(shape.r, [...shapePath, "r"], (x) => x > 0);
      if (shape.type === "box") {
        num(shape.width, [...shapePath, "width"], (x) => x > 0);
        num(shape.height, [...shapePath, "height"], (x) => x > 0);
      }
      if (shape.type === "polygon") shape.points.forEach(([x, y], j) => {
        num(x, [...shapePath, "points", j, 0]);
        num(y, [...shapePath, "points", j, 1]);
      });
      if (issues.length === before) {
        try {
          const resolved = resolveShape(shape, v.params);
          if (resolved.type === "polygon") partition(resolved.points);
        } catch (error) {
          issues.push(issue("invalid_shape", shapePath, (error as Error).message));
        }
      }
    });
    v.joints?.forEach((j, i) => {
      const path = ["joints", i];
      bodyRef(j.a, [...path, "a"]);
      if (j.b !== null) bodyRef(j.b, [...path, "b"]);
      if (j.a === j.b) issues.push(issue("invalid_joint", path, "Joint must connect different bodies"));
      vec(j.anchorA, [...path, "anchorA"]);
      vec(j.anchorB, [...path, "anchorB"]);
      const before = issues.length;
      vec(j.axis, [...path, "axis"]);
      if (issues.length === before && j.type === "prismatic" && j.axis && evalNumOrExpr(j.axis.x, v.params) === 0 && evalNumOrExpr(j.axis.y, v.params) === 0) {
        issues.push(issue("invalid_joint", [...path, "axis"], "Prismatic axis must be nonzero"));
      }
      for (const key of ["restLength", "stiffness", "damping"] as const) num(j[key], [...path, key], (x) => x >= 0);
    });
    const derived = Object.entries(v.derived ?? {});
    for (const [name, src] of derived) {
      checkExpr(src, base, ["derived", name], issues);
      addName(name, ["derived", name]);
    }
    v.forces?.forEach((f, i) => {
      const path = ["forces", i];
      bodyRef(f.body, [...path, "body"]);
      checkExpr(f.fx, base, [...path, "fx"], issues);
      checkExpr(f.fy, base, [...path, "fy"], issues);
      vec(f.at, [...path, "at"]);
    });
    v.metrics?.forEach((m, i) => checkExpr(m.expr, base, ["metrics", i, "expr"], issues));
    const metricNames = new Set(base);
    v.metrics?.forEach((m, i) => {
      for (const name of [m.name, `${m.name}_drift`]) {
        if (metricNames.has(name) || CONSTANTS.has(name)) {
          issues.push(issue("name_collision", ["metrics", i, "name"], `Metric name "${name}" is already in scope`));
        }
        metricNames.add(name);
      }
    });
    issues.push(...validateScene(v.scene, base, ["scene"]));
    checkControls(v.params, v.controls, issues);
    checkIds([
      ...entities.flatMap((key) => (v[key] ?? []).map(({ id }, i): [string, Path] => [id, [key, i, "id"]])),
      ...sceneElementIds(v.scene).map((id): [string, Path] => [id, ["scene", "primitives"]]),
    ], issues);
    return issues;
  },
  elementIds(v) {
    return [...entities.flatMap((key) => (v[key] ?? []).map((item) => item.id)), ...sceneElementIds(v.scene)];
  },
};

function rotate(point: Vec, angle: number, x: number, y: number): Vec {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: x + c * point.x - s * point.y, y: y + s * point.x + c * point.y };
}

function pose(body: Body) {
  const { x, y } = body.translation();
  const { x: vx, y: vy } = body.linvel();
  return { x, y, vx, vy, angle: body.rotation(), omega: body.angvel() };
}

function compileEntries(entries: Record<string, string> | undefined) {
  return Object.entries(entries ?? {}).map(([name, src]) => ({ name, expr: compileExpr(src) }));
}

class WorldSimulation implements SimulationInstance<WorldFrame> {
  readonly kind = "world" as const;
  private p: Params;
  private readonly scene: CompiledScene;
  private readonly derived;
  private readonly measures;
  private readonly forces;
  private readonly dt;
  private run;

  constructor(private readonly api: Rapier, private readonly v: WorldVisual, options: CreateOptions = {}) {
    this.p = { ...v.params, ...(options.params as Params) };
    this.scene = new CompiledScene(v.scene);
    this.derived = compileEntries(v.derived);
    this.measures = (v.metrics ?? []).map(({ name, expr }) => ({ name, expr: compileExpr(expr) }));
    this.forces = (v.forces ?? []).map((f) => ({
      f,
      fx: compileExpr(f.fx),
      fy: compileExpr(f.fy),
      source: { id: f.id, type: "vector", x: `${f.body}_x`, y: `${f.body}_y`, dx: f.fx, dy: f.fy,
        label: f.label, color: f.color } satisfies Extract<ScenePrimitive, { type: "vector" }>,
    }));
    this.dt = v.dt ?? 1 / 240;
    this.run = this.simulate(this.p);
  }

  get params() { return this.p; }
  get duration() { return this.run.duration; }

  setParams(params: Partial<Params>) {
    const next = { ...this.p, ...(params as Params) };
    const run = this.simulate(next);
    this.p = next;
    this.run = run;
  }

  private scope(params: Params, t: number, bodies: Array<Pick<WorldFrame["bodies"][number], "id" | typeof SUFFIXES[number]>>) {
    const values: Params = Object.assign(Object.create(null), params, { t });
    for (const body of bodies) for (const key of SUFFIXES) values[`${body.id}_${key}`] = body[key];
    for (const { name, expr } of this.derived) values[name] = expr.evaluate(values);
    return values;
  }

  private metricValues(scope: Params) {
    return Object.fromEntries(this.measures.map(({ name, expr }) => [name, expr.evaluate(scope)]));
  }

  private simulate(params: Params) {
    const api = this.api;
    const value = (src: NumOrExpr | undefined, fallback = 0) => {
      const n = src === undefined ? fallback : evalNumOrExpr(src, params);
      if (!Number.isFinite(Math.fround(n))) throw new Error("World requires finite initial values");
      return n;
    };
    const vec = (v?: { x: NumOrExpr; y: NumOrExpr }): Vec => v ? { x: value(v.x), y: value(v.y) } : ZERO;
    const duration = value(this.v.tMax);
    const steps = Math.ceil(duration / this.dt);
    if (duration < 0 || !Number.isFinite(steps) || steps > 200_000) throw new Error("World duration is outside the supported step limit");
    const world = new api.World(vec(this.v.gravity));
    world.timestep = this.dt;
    try {
      const models = this.v.bodies.map((b) => {
        const desc = b.type === "dynamic" ? api.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true)
          : b.type === "fixed" ? api.RigidBodyDesc.fixed() : api.RigidBodyDesc.kinematicVelocityBased();
        const body = world.createRigidBody(desc.setTranslation(value(b.x), value(b.y)).setRotation(value(b.angle))
          .setLinvel(value(b.vx), value(b.vy)).setAngvel(value(b.omega)));
        const shape = resolveShape(b.shape, params);
        const attach = (collider: InstanceType<Rapier["ColliderDesc"]>, massFraction = 1) => {
          const friction = value(b.friction, 0.5);
          const restitution = value(b.restitution);
          const mass = value(b.mass, 1);
          const density = value(b.density, 1);
          if (friction < 0 || restitution < 0 || restitution > 1 || mass <= 0 || density <= 0) {
            throw new Error(`Invalid material properties for body "${b.id}"`);
          }
          collider.setFriction(friction).setRestitution(restitution);
          if (b.mass !== undefined) collider.setMass(mass * massFraction);
          else collider.setDensity(density);
          world.createCollider(collider, body);
        };
        if (shape.type === "ball") attach(api.ColliderDesc.ball(shape.r));
        else if (shape.type === "box") attach(api.ColliderDesc.cuboid(shape.width / 2, shape.height / 2));
        else {
          const triangles = partition(shape.points);
          if (triangles) {
            const total = triangles.reduce((sum, triangle) => sum + cross(...triangle), 0);
            for (const triangle of triangles) {
              const [a, b, c] = triangle.map(([x, y]) => ({ x, y })) as [Vec, Vec, Vec];
              attach(api.ColliderDesc.triangle(a, b, c), cross(...triangle) / total);
            }
          } else {
            const collider = api.ColliderDesc.convexHull(Float32Array.from(shape.points.flat()));
            if (!collider) throw new Error(`Degenerate polygon on body "${b.id}"`);
            attach(collider);
          }
        }
        body.recomputeMassPropertiesFromColliders();
        return { id: b.id, shape, body };
      });
      const byId = new Map(models.map((m) => [m.id, m.body]));
      const joints = api.JointData;
      let fixedAnchor: Body | undefined;
      for (const j of this.v.joints ?? []) {
        const a = byId.get(j.a)!;
        const b = j.b === null ? fixedAnchor ??= world.createRigidBody(api.RigidBodyDesc.fixed()) : byId.get(j.b)!;
        const pa = vec(j.anchorA);
        const pb = vec(j.anchorB);
        const axis = j.axis ? vec(j.axis) : { x: 1, y: 0 };
        const normalize = () => {
          const length = Math.hypot(axis.x, axis.y);
          if (length === 0) throw new Error(`Zero prismatic axis on "${j.id}"`);
          return { x: axis.x / length, y: axis.y / length };
        };
        const a0 = pose(a), b0 = pose(b);
        const from = rotate(pa, a0.angle, a0.x, a0.y);
        const to = rotate(pb, b0.angle, b0.x, b0.y);
        const rest = value(j.restLength, Math.hypot(to.x - from.x, to.y - from.y));
        const stiffness = value(j.stiffness, 20);
        const damping = value(j.damping, 1);
        if (rest < 0 || stiffness < 0 || damping < 0) throw new Error(`Invalid parameters for joint "${j.id}"`);
        const desc = {
          fixed: () => joints.fixed(pa, 0, pb, a0.angle - b0.angle),
          prismatic: () => joints.prismatic(pa, pb, normalize()),
          revolute: () => joints.revolute(pa, pb),
          rope: () => joints.rope(rest, pa, pb),
          spring: () => joints.spring(rest, stiffness, damping, pa, pb),
        }[j.type]();
        world.createImpulseJoint(desc, a, b, true).setContactsEnabled(false);
      }

      const forces = this.forces.map(({ f, fx, fy }) => ({
        body: byId.get(f.body)!, fx, fy, at: f.at ? vec(f.at) : byId.get(f.body)!.localCom(),
      }));
      const forcedBodies = new Set(forces.map((entry) => entry.body));
      const history = [];
      const poses = [];
      for (let i = 0; i <= steps; i++) {
        const bodies = models.map(({ id, shape, body }) => ({ id, shape, ...pose(body) }));
        const values = this.scope(params, i * this.dt, bodies);
        history.push(values);
        poses.push(bodies);
        if (i === steps) break;
        for (const body of forcedBodies) {
          body.resetForces(true);
          body.resetTorques(true);
        }
        for (const { body, fx, fy, at } of forces) {
          const force = { x: fx.evaluate(values), y: fy.evaluate(values) };
          if (!Number.isFinite(Math.fround(force.x)) || !Number.isFinite(Math.fround(force.y))) {
            throw new Error("World force evaluated to a non-finite value");
          }
          const { x, y } = body.translation();
          body.addForceAtPoint(force, rotate(at, body.rotation(), x, y), true);
        }
        world.step();
      }
      return { duration, history, poses, forcePoints: forces.map((f) => f.at) };
    } finally {
      world.free();
    }
  }

  private at(t: number) {
    const i = Math.floor(t / this.dt);
    const a = this.run.poses[i]!;
    const b = this.run.poses[i + 1];
    const f = b ? (t - i * this.dt) / this.dt : 0;
    const bodies = a.map((body, j) => {
      if (!b || !f) return { ...body, shape: structuredClone(body.shape) };
      const next = b[j]!;
      const angleDelta = next.angle - body.angle;
      const lerp = (key: typeof SUFFIXES[number]) => body[key] + f * (next[key] - body[key]);
      return { ...body, shape: structuredClone(body.shape), x: lerp("x"), y: lerp("y"), vx: lerp("vx"), vy: lerp("vy"),
        omega: lerp("omega"), angle: body.angle + f * Math.atan2(Math.sin(angleDelta), Math.cos(angleDelta)) };
    });
    const scope = f ? this.scope(this.p, t, bodies) : { ...this.run.history[i], t };
    return { bodies, scope, i };
  }

  sample(time: number): WorldFrame {
    const t = Math.max(0, Math.min(time, this.duration));
    const { bodies, scope, i } = this.at(t);
    const primitives = this.scene.evaluate(scope, () => this.run.history.slice(0, i + 1));
    const byId = new Map(bodies.map((body) => [body.id, body]));
    this.forces.forEach(({ f, source, fx, fy }, index) => {
      if (f.show === false) return;
      const { x, y, angle } = byId.get(f.body)!;
      const origin = rotate(this.run.forcePoints[index]!, angle, x, y);
      primitives.push({ source, visible: true, values: { ...origin, dx: fx.evaluate(scope), dy: fy.evaluate(scope) } });
    });
    return { t, bodies, values: { ...scope, ...this.metricValues(scope) }, primitives, halted: false };
  }

  metrics() {
    const start = this.metricValues(this.at(0).scope);
    const end = this.metricValues(this.at(this.duration).scope);
    return { ...end, ...Object.fromEntries(this.measures.map(({ name }) => [
      `${name}_drift`, Math.abs(end[name]! - start[name]!) / (Math.abs(start[name]!) || 1),
    ])) };
  }

  dispose() {
    this.run.history.length = 0;
    this.run.poses.length = 0;
  }
}

export const worldRuntimeEngine: RuntimeEngine<"world"> = {
  kind: "world",
  init,
  create(visual, options) {
    if (!rapier) throw new Error("Await worldRuntimeEngine.init() before creating a world");
    return new WorldSimulation(rapier, visual, options);
  },
};
