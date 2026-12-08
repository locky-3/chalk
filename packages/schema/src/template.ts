import { z } from "zod";
import { Id, LocalizedText } from "./common.js";
import { Lesson } from "./lesson.js";
import { VISUAL_KINDS } from "./visual.js";

/** A few-shot example returned by `list_templates`. Templates are complete, valid lessons. */
export const Template = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    kind: z.enum(VISUAL_KINDS),
    title: LocalizedText,
    /** When to use this template / what it demonstrates. */
    description: LocalizedText,
    tags: z.array(z.string()),
    /** Params the agent typically changes. */
    keyParams: z.array(Id).optional(),
    lesson: Lesson,
  })
  .meta({ id: "Template" });
export type Template = z.infer<typeof Template>;
