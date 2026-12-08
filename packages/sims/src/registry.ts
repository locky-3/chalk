import { createEngineRegistry, type EngineRegistry, type StaticEngine, type VisualKind } from "@chalk/schema";
import { odeRuntimeEngine, odeStaticEngine } from "./engines/ode.js";
import { worldStaticEngine, worldRuntimeEngine } from "./engines/world.js";
import { mathStaticEngine, mathRuntimeEngine } from "./engines/math.js";
import { codeStaticEngine } from "./engines/code.js";
import type { RuntimeEngine } from "./types.js";

/** Static engines provided by @chalk/sims (ode, world, math, code).  */
export const simsStaticEngines: StaticEngine<VisualKind>[] = [odeStaticEngine, worldStaticEngine, mathStaticEngine, codeStaticEngine] as unknown as StaticEngine<VisualKind>[];

/** Runtime engines provided by @chalk/sims (used by the viewer and preview_visual). */
export const simsRuntimeEngines: RuntimeEngine<VisualKind>[] = [odeRuntimeEngine, worldRuntimeEngine, mathRuntimeEngine] as unknown as RuntimeEngine<VisualKind>[];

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
