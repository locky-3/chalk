import type { Template } from "@chalk/schema";
import { projectileTemplate } from "./projectile.js";
import { collisionTemplate, dampedSpringTemplate, inclineTemplate, pendulumTemplate, rcCircuitTemplate } from "./physics.js";
import { derivativeTemplate, riemannTemplate, unitCircleTemplate, waveTemplate } from "./math.js";
import { codeParticleTemplate } from "./particle.js";

/** Bilingual few-shot lessons exposed by the MCP list_templates tool. */
export const templates: Template[] = [
  projectileTemplate, pendulumTemplate, dampedSpringTemplate, inclineTemplate, collisionTemplate, rcCircuitTemplate,
  waveTemplate, derivativeTemplate, riemannTemplate, unitCircleTemplate, codeParticleTemplate,
];

export { projectileTemplate, pendulumTemplate, dampedSpringTemplate, inclineTemplate, collisionTemplate, rcCircuitTemplate,
  derivativeTemplate, riemannTemplate, unitCircleTemplate, waveTemplate, codeParticleTemplate };
