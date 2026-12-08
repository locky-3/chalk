import type { Template } from "@chalk/schema";
import { projectileTemplate } from "./projectile.js";

/** All templates, exposed by the MCP `list_templates` tool. SIMS adds ~10 (one+ per kind). */
export const templates: Template[] = [projectileTemplate];

export { projectileTemplate };
