import { z } from "zod";
import { Color, Control, Expr, Id, LocalizedText, NumOrExpr, Params } from "./common.js";
import { Scene } from "./scene.js";
import { Trace } from "./trace.js";

/* ------------------------------------------------------------------ ode */

export const OdeStateVar = z.strictObject({
  name: Id,
  /** Initial value, evaluated over params. */
  initial: NumOrExpr,
  label: LocalizedText.optional(),
  unit: z.string().max(32).optional(),
});

/**
 * Discrete event. Fires when `when` goes from false (0) to true (non-zero) during integration.
 * The engine locates the crossing (bisection) before applying the action.
 *  - stop: freeze the simulation at the crossing.
 *  - set:  assign state variables (expressions over the pre-event state), e.g. a bounce:
 *          { when: "y < 0", action: "set", set: { y: "0", vy: "-e*vy" } }
 */
export const OdeEvent = z
  .strictObject({
    id: Id,
    when: Expr,
    action: z.enum(["stop", "set"]),
    set: z.record(Id, Expr).optional(),
    label: LocalizedText.optional(),
  })
  .refine((e) => e.action !== "set" || (e.set && Object.keys(e.set).length > 0), {
    message: "action 'set' requires a non-empty `set` map",
  });
export type OdeEvent = z.infer<typeof OdeEvent>;

/** A quantity the viewer can show and that the engine checks (e.g. total energy). */
export const SanityMetric = z.strictObject({
  name: Id,
  expr: Expr,
  label: LocalizedText.optional(),
  unit: z.string().max(32).optional(),
  /** If true the engine asserts relative drift <= tolerance (default 1e-3) when no events fired. */
  conserved: z.boolean().optional(),
  tolerance: z.number().positive().optional(),
});
export type SanityMetric = z.infer<typeof SanityMetric>;

export const OdeVisual = z
  .strictObject({
    kind: z.literal("ode"),
    /** Independent variable is always `t` (seconds unless stated otherwise). */
    state: z.array(OdeStateVar).min(1),
    /** d(state)/dt for every state variable, over scope: t, state, params, derived. */
    derivatives: z.record(Id, Expr),
    params: Params,
    controls: z.array(Control),
    /** Named helper quantities over t, state, params (may reference earlier derived entries). */
    derived: z.record(Id, Expr).optional(),
    events: z.array(OdeEvent).optional(),
    integrator: z
      .strictObject({
        method: z.enum(["rk4", "rk45"]).optional(),
        /** Fixed step for rk4 / initial step for rk45. */
        dt: z.number().positive().optional(),
        rtol: z.number().positive().optional(),
        atol: z.number().positive().optional(),
      })
      .optional(),
    /** Simulation end time, number or Expr over params. */
    tMax: NumOrExpr,
    /** Playback speed multiplier (simulated seconds per real second). Default 1. */
    playbackRate: z.number().positive().optional(),
    loop: z.boolean().optional(),
    metrics: z.array(SanityMetric).optional(),
    scene: Scene,
  })
  .meta({ id: "OdeVisual" });
export type OdeVisual = z.infer<typeof OdeVisual>;

/* ---------------------------------------------------------------- world */

const Vec = z.strictObject({ x: NumOrExpr, y: NumOrExpr });

export const WorldShape = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ball"), r: NumOrExpr }),
  z.strictObject({ type: z.literal("box"), width: NumOrExpr, height: NumOrExpr }),
  z.strictObject({ type: z.literal("polygon"), points: z.array(z.tuple([NumOrExpr, NumOrExpr])).min(3) }),
]);
export type WorldShape = z.infer<typeof WorldShape>;

/** Initial values are NumOrExpr evaluated over params at reset. */
export const WorldBody = z.strictObject({
  id: Id,
  type: z.enum(["dynamic", "fixed", "kinematic"]),
  shape: WorldShape,
  x: NumOrExpr,
  y: NumOrExpr,
  angle: NumOrExpr.optional(),
  vx: NumOrExpr.optional(),
  vy: NumOrExpr.optional(),
  omega: NumOrExpr.optional(),
  /** Mass in kg (overrides density). */
  mass: NumOrExpr.optional(),
  density: NumOrExpr.optional(),
  friction: NumOrExpr.optional(),
  restitution: NumOrExpr.optional(),
  label: LocalizedText.optional(),
  color: Color.optional(),
});
export type WorldBody = z.infer<typeof WorldBody>;

export const WorldJoint = z.strictObject({
  id: Id,
  type: z.enum(["revolute", "prismatic", "fixed", "spring", "rope"]),
  a: Id,
  /** null = attached to the world at anchorB (world coordinates). */
  b: Id.nullable(),
  anchorA: Vec.optional(),
  anchorB: Vec.optional(),
  /** prismatic axis */
  axis: Vec.optional(),
  /** spring / rope */
  restLength: NumOrExpr.optional(),
  stiffness: NumOrExpr.optional(),
  damping: NumOrExpr.optional(),
  label: LocalizedText.optional(),
});
export type WorldJoint = z.infer<typeof WorldJoint>;

/** Continuous force; fx/fy are Exprs evaluated every step over t, params and body state. */
export const WorldForce = z.strictObject({
  id: Id,
  body: Id,
  fx: Expr,
  fy: Expr,
  /** Application point in body-local coordinates (default centre of mass). */
  at: Vec.optional(),
  /** Draw the force arrow (default true). */
  show: z.boolean().optional(),
  label: LocalizedText.optional(),
  color: Color.optional(),
});
export type WorldForce = z.infer<typeof WorldForce>;

export const WorldVisual = z
  .strictObject({
    kind: z.literal("world"),
    gravity: Vec,
    bodies: z.array(WorldBody).min(1),
    joints: z.array(WorldJoint).optional(),
    forces: z.array(WorldForce).optional(),
    params: Params,
    controls: z.array(Control),
    derived: z.record(Id, Expr).optional(),
    dt: z.number().positive().optional(),
    tMax: NumOrExpr,
    playbackRate: z.number().positive().optional(),
    loop: z.boolean().optional(),
    metrics: z.array(SanityMetric).optional(),
    /** Bodies are drawn automatically (their ids are highlightable). The scene adds overlays. */
    scene: Scene,
  })
  .meta({ id: "WorldVisual" });
export type WorldVisual = z.infer<typeof WorldVisual>;

/* ----------------------------------------------------------------- math */

const MBase = {
  id: Id,
  label: LocalizedText.optional(),
  color: Color.optional(),
  visibleWhen: Expr.optional(),
};

/** Scope for math primitives: params, derived, plus the primitive's own variables (x, y, t). */
export const MathPrimitive = z
  .discriminatedUnion("type", [
    /** y = f(x); `expr` over x and params. */
    z.strictObject({ ...MBase, type: z.literal("function"), expr: Expr, domain: z.tuple([NumOrExpr, NumOrExpr]).optional() }),
    z.strictObject({
      ...MBase,
      type: z.literal("parametric"),
      x: Expr,
      y: Expr,
      z: Expr.optional(),
      t: z.tuple([NumOrExpr, NumOrExpr]),
    }),
    /** Zero level set of expr(x, y). */
    z.strictObject({ ...MBase, type: z.literal("implicit"), expr: Expr }),
    z.strictObject({ ...MBase, type: z.literal("vectorField"), dx: Expr, dy: Expr, step: z.number().positive().optional() }),
    z.strictObject({
      ...MBase,
      type: z.literal("point"),
      x: Expr,
      y: Expr,
      z: Expr.optional(),
      /** Dragging the point writes these params. */
      drag: z.strictObject({ xParam: Id.optional(), yParam: Id.optional() }).optional(),
    }),
    z.strictObject({
      ...MBase,
      type: z.literal("segment"),
      x1: Expr,
      y1: Expr,
      x2: Expr,
      y2: Expr,
      dashed: z.boolean().optional(),
    }),
    z.strictObject({ ...MBase, type: z.literal("vector"), x: Expr, y: Expr, dx: Expr, dy: Expr }),
    /** Tangent line to the function primitive `of` at x = `at`. Slope computed numerically by the engine. */
    z.strictObject({ ...MBase, type: z.literal("tangent"), of: Id, at: Expr, length: z.number().positive().optional() }),
    /** Secant through x = a and x = b of function `of`. */
    z.strictObject({ ...MBase, type: z.literal("secant"), of: Id, a: Expr, b: Expr }),
    z.strictObject({ ...MBase, type: z.literal("areaUnder"), of: Id, from: Expr, to: Expr }),
    z.strictObject({
      ...MBase,
      type: z.literal("riemann"),
      of: Id,
      from: Expr,
      to: Expr,
      n: Expr,
      rule: z.enum(["left", "right", "midpoint", "trapezoid"]),
    }),
    z.strictObject({
      ...MBase,
      type: z.literal("surface3d"),
      expr: Expr,
      x: z.tuple([NumOrExpr, NumOrExpr]),
      y: z.tuple([NumOrExpr, NumOrExpr]),
    }),
    z.strictObject({
      ...MBase,
      type: z.literal("label"),
      x: Expr,
      y: Expr,
      text: LocalizedText.optional(),
      value: Expr.optional(),
      unit: z.string().max(32).optional(),
      digits: z.number().int().min(0).max(10).optional(),
    }),
  ])
  .meta({ id: "MathPrimitive" });
export type MathPrimitive = z.infer<typeof MathPrimitive>;

export const MathVisual = z
  .strictObject({
    kind: z.literal("math"),
    dimension: z.enum(["2d", "3d"]),
    viewport: z.strictObject({
      xMin: z.number(),
      xMax: z.number(),
      yMin: z.number(),
      yMax: z.number(),
      zMin: z.number().optional(),
      zMax: z.number().optional(),
    }),
    equalAspect: z.boolean().optional(),
    axes: z
      .strictObject({
        x: z.strictObject({ label: LocalizedText, unit: z.string().max(32).optional() }).optional(),
        y: z.strictObject({ label: LocalizedText, unit: z.string().max(32).optional() }).optional(),
      })
      .optional(),
    params: Params,
    controls: z.array(Control),
    /** Named quantities over params, e.g. the Riemann sum value. May use the engine helpers
     *  `riemann(of, a, b, n, rule)`, `integral(of, a, b)`, `slope(of, x)` (see CONTRACTS.md). */
    derived: z.record(Id, Expr).optional(),
    /** Optionally animate one param between bounds. */
    animate: z
      .strictObject({
        param: Id,
        from: z.number(),
        to: z.number(),
        duration: z.number().positive(),
        loop: z.boolean().optional(),
      })
      .optional(),
    primitives: z.array(MathPrimitive).min(1),
  })
  .meta({ id: "MathVisual" });
export type MathVisual = z.infer<typeof MathVisual>;

/* ------------------------------------------------------------ algorithm */

/** Optional hints that override structure auto-detection. */
export const StructureHint = z.strictObject({
  variable: z.string(),
  as: z.enum(["array", "matrix", "hashmap", "tree", "graph", "linkedList", "scalar", "hidden"]),
  /** For `array`: int variables used as indices into it (pointer arrows). */
  pointers: z.array(z.string()).optional(),
  label: LocalizedText.optional(),
});
export type StructureHint = z.infer<typeof StructureHint>;

export const AlgorithmVisual = z
  .strictObject({
    kind: z.literal("algorithm"),
    language: z.literal("python"),
    /** Must equal trace.code (the trace is produced by `trace_code`, never written by the model). */
    code: z.string().min(1),
    input: z.string().optional(),
    trace: Trace,
    /** Step index (as a string key) -> explanation of WHY this step matters. */
    annotations: z.record(z.string().regex(/^\d+$/), LocalizedText),
    structures: z.array(StructureHint).optional(),
    /** Steps to auto-skip during playback (e.g. only show annotated / line events). */
    playback: z.enum(["all", "lines", "annotated"]).optional(),
  })
  .meta({ id: "AlgorithmVisual" });
export type AlgorithmVisual = z.infer<typeof AlgorithmVisual>;

/* ----------------------------------------------------------------- code */

/**
 * Escape hatch. Runs in a CSP-locked, network-less sandboxed iframe with the `chalk` SDK:
 * chalk.slider(name, min, max) / chalk.param(name), chalk.highlight(id) listener via chalk.onHighlight,
 * chalk.onStep(fn), chalk.report(metric, value), chalk.t(key), chalk.locale, chalk.format(n, digits?).
 */
export const CodeVisual = z
  .strictObject({
    kind: z.literal("code"),
    library: z.enum(["p5", "three", "vanilla"]),
    source: z.string().min(1).max(100_000),
    /** Equations the code implements (shown to the student, checked for honesty). */
    equations: z
      .array(z.strictObject({ latex: z.string().min(1), description: LocalizedText.optional() }))
      .min(1),
    /** At least one metric the code reports via chalk.report (e.g. total energy). */
    sanityMetrics: z
      .array(
        z.strictObject({
          name: Id,
          label: LocalizedText,
          unit: z.string().max(32).optional(),
          conserved: z.boolean().optional(),
          tolerance: z.number().positive().optional(),
        }),
      )
      .min(1),
    params: Params,
    controls: z.array(Control),
    /** Localized strings for chalk.t(key). */
    strings: z.record(z.string(), LocalizedText).optional(),
    /** Element ids the code reacts to via chalk.onHighlight (makes step.highlight valid). */
    elementIds: z.array(Id),
  })
  .meta({ id: "CodeVisual" });
export type CodeVisual = z.infer<typeof CodeVisual>;

/* --------------------------------------------------------------- visual */

export const Visual = z
  .discriminatedUnion("kind", [OdeVisual, WorldVisual, MathVisual, AlgorithmVisual, CodeVisual])
  .meta({ id: "Visual" });
export type Visual = z.infer<typeof Visual>;
export type VisualKind = Visual["kind"];
export const VISUAL_KINDS = ["ode", "world", "math", "algorithm", "code"] as const satisfies readonly VisualKind[];
/** Preference order the skill enforces (most deterministic first). */
export const VISUAL_KIND_PREFERENCE = ["ode", "world", "math", "algorithm", "code"] as const;
