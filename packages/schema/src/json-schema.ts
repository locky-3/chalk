import { z } from "zod";
import { LocalizedText } from "./common.js";
import { Lesson } from "./lesson.js";
import { StudentEvent } from "./events.js";
import { Trace } from "./trace.js";
import { Template } from "./template.js";

type JsonSchema = Record<string, unknown>;

function toJson(schema: z.ZodType): JsonSchema {
  return z.toJSONSchema(schema, {
    target: "draft-2020-12",
    io: "input",
    unrepresentable: "any",
    override(ctx) {
      // Refinements are not representable; restate the LocalizedText rule.
      if (ctx.zodSchema === LocalizedText) {
        ctx.jsonSchema.minProperties = 1;
      }
    },
  }) as JsonSchema;
}

/** JSON Schema (draft 2020-12) of a Lesson. Served as the `chalk://schema` MCP resource. */
export function lessonJsonSchema(): JsonSchema {
  return { $id: "https://github.com/locky-3/chalk/schema/lesson.json", ...toJson(Lesson) };
}

export function allJsonSchemas(): Record<string, JsonSchema> {
  return {
    lesson: lessonJsonSchema(),
    trace: toJson(Trace),
    studentEvent: toJson(StudentEvent),
    template: toJson(Template),
  };
}
