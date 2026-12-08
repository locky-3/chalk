import type { MathPrimitive, Params, ScenePrimitive, Visual, VisualKind, WorldShape } from "@chalk/schema";

/**
 * Runtime contract between @chalk/sims (producer) and @chalk/viewer (consumer).
 * Engines are DOM-free: they compute numbers; the viewer draws.
 */

type Primitive = ScenePrimitive | MathPrimitive;
type Point = [number, number];

/** A source primitive with numeric fields and optional sampled geometry. */
export interface EvaluatedPrimitive<P extends Primitive = ScenePrimitive> {
  /** The source primitive (id, type, label, color, flags...). */
  source: P;
  visible: boolean;
  /** Each Expr field of the source evaluated (x, y, r, x1, dx, from, value, ...). NaN on error. */
  values: Record<string, number>;
  /** polygon vertices, or trail history up to the current time. */
  points?: Array<[number, number]>;
  /** plotVsTime: one series of [t, value] per declared series, up to the current time. */
  series?: Array<{ id: string; points: Point[] }>;
  polylines?: Point[][];
  arrows?: Array<{ x: number; y: number; dx: number; dy: number; magnitude: number }>;
  rects?: Array<{ x: number; y: number; width: number; height: number }>;
  polygon?: Point[];
  surface?: { xs: number[]; ys: number[]; zs: number[][] };
  /** Optional 3D geometry for parametric curves. */
  spatialPolylines?: Array<Array<[number, number, number]>>;
  /** Filled bands for trapezoidal sums and for area fills with multiple runs. */
  polygons?: Point[][];
}

export interface Frame<P extends Primitive = ScenePrimitive> {
  t: number;
  /** Everything in scope at time t: params, state, derived, metrics. */
  values: Record<string, number>;
  primitives: EvaluatedPrimitive<P>[];
  /** True once a `stop` event fired at or before t. */
  halted: boolean;
  haltReason?: string;
}

export interface WorldFrame extends Frame<ScenePrimitive> {
  bodies: Array<{ id: string; shape: WorldShape; x: number; y: number; angle: number; vx: number; vy: number; omega: number }>;
}

export type MathFrame = Frame<MathPrimitive>;

type RuntimeFrame<K extends VisualKind> = K extends "world" ? WorldFrame
  : K extends "math" ? MathFrame : Frame<ScenePrimitive>;

export interface SimulationInstance<F extends Frame<Primitive> = Frame> {
  readonly kind: VisualKind;
  /** End time in seconds (after a stop event: the stop time). */
  readonly duration: number;
  readonly params: Readonly<Params>;
  /** Change params and recompute (cheap enough to call on every slider move). */
  setParams(params: Partial<Params>): void;
  /** State at time t (clamped to [0, duration]). Deterministic. */
  sample(t: number): F;
  /** Latest values of sanity metrics, e.g. { energy: 12.3, energy_drift: 1e-6 }. */
  metrics(): Record<string, number>;
  dispose(): void;
}

export interface CreateOptions {
  params?: Partial<Params>;
}

/** Runtime factory for one visual kind. */
export interface RuntimeEngine<K extends VisualKind = VisualKind> {
  readonly kind: K;
  init?(): Promise<void>;
  create(visual: Extract<Visual, { kind: K }>, options?: CreateOptions): SimulationInstance<RuntimeFrame<K>>;
}
