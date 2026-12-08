import type { Visual } from "@chalk/schema";
import type { RuntimeEngine, SimulationInstance } from "@chalk/sims";

/** A runtime engine that may need async setup first (Rapier WASM). */
export type InitEngine = RuntimeEngine & { init?: () => Promise<void> };

type SimKind = "ode" | "world" | "math";

/**
 * Resolve the runtime engine for a visual kind: SIMS' registry first, then the viewer's local adapter.
 * `@chalk/sims` (mathjs) is imported lazily so it stays out of the main bundle.
 * To swap in a real engine: remove the matching fallback import below. Nothing else changes.
 */
export async function resolveEngine(kind: SimKind): Promise<InitEngine | undefined> {
  const sims = await import("@chalk/sims");
  let engine = sims.getRuntimeEngine(kind) as InitEngine | undefined;
  if (!engine) {
    if (kind === "world") engine = (await import("./world-engine")).worldFallbackEngine as unknown as InitEngine;
    else if (kind === "math") engine = (await import("./math-engine")).mathFallbackEngine as unknown as InitEngine;
  }
  if (engine?.init) await engine.init();
  return engine;
}

export function createSimulation(engine: InitEngine, visual: Visual, params?: Record<string, number>): SimulationInstance {
  return (engine as RuntimeEngine).create(visual as never, params ? { params } : undefined);
}
