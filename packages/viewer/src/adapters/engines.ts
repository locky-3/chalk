import type { MathPrimitive, ScenePrimitive, Visual } from "@chalk/schema";
import type { Frame, SimulationInstance } from "@chalk/sims";

type SimKind = "ode" | "world" | "math";

/** Any runtime frame: ode, world (with `bodies`) or math (with sampled geometry). */
export type AnyFrame = Frame<ScenePrimitive | MathPrimitive>;
export type AnySimulation = SimulationInstance<AnyFrame>;
export interface AnyEngine {
  readonly kind: string;
  init?(): Promise<void>;
  create(visual: never, options?: { params?: Record<string, number> }): AnySimulation;
}

/**
 * Resolve the runtime engine for a visual kind from @chalk/sims (ode, Rapier world, math).
 * `@chalk/sims` (mathjs, Rapier WASM) is imported lazily so it stays out of the main bundle.
 */
export async function resolveEngine(kind: SimKind): Promise<AnyEngine | undefined> {
  const sims = await import("@chalk/sims");
  const engine: AnyEngine | undefined = sims.getRuntimeEngine(kind);
  if (engine?.init) await engine.init();
  return engine;
}

export function createSimulation(engine: AnyEngine, visual: Visual, params?: Record<string, number>): AnySimulation {
  return engine.create(visual as never, params ? { params } : undefined);
}
