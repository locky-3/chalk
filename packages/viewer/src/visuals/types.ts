/**
 * What the lesson flow tells the visual panel to do. Every change gets a new `seq` so that re-applying
 * the same step (e.g. going back and forth) re-triggers the seek.
 */
export interface VisualCommand {
  seq: number;
  /** Seek to this simulation time (ode/world/math-animate). */
  time?: number;
  /** Param overrides. */
  params?: Record<string, number>;
  /** Seek to this trace step (algorithm). */
  traceStep?: number;
  /** Start (true) or stop (false) playback. */
  playing?: boolean;
}

export interface PanelProps<V> {
  visual: V;
  /** Prediction not committed yet: the visual is blurred and inert. */
  locked: boolean;
  /** `LessonStep.highlight` of the current step. */
  highlights: readonly string[];
  command: VisualCommand | null;
  preview: boolean;
}
