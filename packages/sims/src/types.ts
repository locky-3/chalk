import type { Params, ScenePrimitive, Visual, VisualKind } from "@chalk/schema";

/**
 * Runtime contract between @chalk/sims (producer) and @chalk/viewer (consumer).
 * Engines are DOM-free: they compute numbers; the viewer draws.
 */

/** A scene primitive with every Expr field evaluated to a number. */
export interface EvaluatedPrimitive {
  /** The source primitive (id, type, label, color, flags...). */
  source: ScenePrimitive;
  visible: boolean;
  /** Each Expr field of the source evaluated (x, y, r, x1, dx, from, value, ...). NaN on error. */
  values: Record<string, number>;
  /** polygon vertices, or trail history up to the current time. */
  points?: Array<[number, number]>;
  /** plotVsTime: one series of [t, value] per declared series, up to the current time. */
  series?: Array<{ id: string; points: Array<[number, number]> }>;
}

export interface Frame {
  t: number;
  /** Everything in scope at time t: params, state, derived, metrics. */
  values: Record<string, number>;
  primitives: EvaluatedPrimitive[];
  /** True once a `stop` event fired at or before t. */
  halted: boolean;
  haltReason?: string;
}

export interface SimulationInstance {
  readonly kind: VisualKind;
  /** End time in seconds (after a stop event: the stop time). */
  readonly duration: number;
  readonly params: Readonly<Params>;
  /** Change params and recompute (cheap enough to call on every slider move). */
  setParams(params: Partial<Params>): void;
  /** State at time t (clamped to [0, duration]). Deterministic. */
  sample(t: number): Frame;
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
  create(visual: Extract<Visual, { kind: K }>, options?: CreateOptions): SimulationInstance;
}
