import { createEngineRegistry, type EngineRegistry, type StaticEngine, type VisualKind } from "@chalk/schema";
import { odeRuntimeEngine, odeStaticEngine } from "./engines/ode.js";
import type { RuntimeEngine } from "./types.js";

/** Static engines provided by @chalk/sims (ode, world, math, code). SIMS adds the rest here. */
export const simsStaticEngines: StaticEngine<VisualKind>[] = [odeStaticEngine as unknown as StaticEngine<VisualKind>];

/** Runtime engines provided by @chalk/sims (used by the viewer and preview_visual). */
export const simsRuntimeEngines: RuntimeEngine<VisualKind>[] = [odeRuntimeEngine as unknown as RuntimeEngine<VisualKind>];

export function registerSimsEngines(registry: EngineRegistry): EngineRegistry {
  for (const e of simsStaticEngines) registry.register(e);
  return registry;
}

/** Convenience: a registry pre-filled with the sims engines. */
export function createSimsRegistry(): EngineRegistry {
  return registerSimsEngines(createEngineRegistry());
}

export function getRuntimeEngine<K extends VisualKind>(kind: K): RuntimeEngine<K> | undefined {
  return simsRuntimeEngines.find((e) => e.kind === kind) as unknown as RuntimeEngine<K> | undefined;
}
