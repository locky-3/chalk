export * from "./common.js";
export * from "./scene.js";
export * from "./trace.js";
export * from "./visual.js";
export * from "./lesson.js";
export * from "./events.js";
export * from "./tools.js";
export * from "./template.js";
export * from "./engine.js";
export { lessonJsonSchema, allJsonSchemas } from "./json-schema.js";

/** Bumped on breaking schema changes. */
export const SCHEMA_VERSION = 1 as const;
