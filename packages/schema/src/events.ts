import { z } from "zod";
import { Id, Locale, LocalizedText } from "./common.js";
import { Lesson } from "./lesson.js";

export const LessonSection = z.enum(["hook", "prediction", "explore", "steps", "misconceptions", "check", "summary"]);
export type LessonSection = z.infer<typeof LessonSection>;

const EventBase = {
  lessonId: z.string(),
  /** Epoch milliseconds (client clock). */
  at: z.number(),
  /** Random id per browser tab. */
  sessionId: z.string().optional(),
};

/** Every student interaction the viewer reports to the server. */
export const StudentEvent = z
  .discriminatedUnion("type", [
    z.strictObject({ ...EventBase, type: z.literal("lesson_opened"), locale: Locale }),
    z.strictObject({ ...EventBase, type: z.literal("section_view"), section: LessonSection }),
    z.strictObject({
      ...EventBase,
      type: z.literal("prediction"),
      option: z.number().int().nonnegative().optional(),
      text: z.string().max(2000).optional(),
    }),
    z.strictObject({ ...EventBase, type: z.literal("param_change"), param: Id, value: z.number() }),
    z.strictObject({ ...EventBase, type: z.literal("step_view"), index: z.number().int().nonnegative() }),
    z.strictObject({ ...EventBase, type: z.literal("trace_step"), index: z.number().int().nonnegative() }),
    z.strictObject({ ...EventBase, type: z.literal("playback"), playing: z.boolean(), time: z.number().optional() }),
    z.strictObject({
      ...EventBase,
      type: z.literal("check_answer"),
      answer: z.string().max(2000),
      /** Filled in by the server after SymPy verification. */
      correct: z.boolean().optional(),
    }),
    z.strictObject({ ...EventBase, type: z.literal("locale_change"), locale: Locale }),
    z.strictObject({ ...EventBase, type: z.literal("metric"), name: Id, value: z.number() }),
    z.strictObject({ ...EventBase, type: z.literal("error"), message: z.string().max(4000) }),
  ])
  .meta({ id: "StudentEvent" });
export type StudentEvent = z.infer<typeof StudentEvent>;
export type StudentEventType = StudentEvent["type"];

/* --------------------------------------------- viewer <-> server WebSocket protocol */

/** Messages sent by the server over `ws://127.0.0.1:<port>/ws`. */
export const ServerMessage = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("hello"), serverVersion: z.string(), lessonIds: z.array(z.string()) }),
  /** Hot-swap: show this lesson now. */
  z.strictObject({ type: z.literal("lesson"), lesson: Lesson }),
  z.strictObject({
    type: z.literal("check_result"),
    requestId: z.string(),
    correct: z.boolean(),
    /** Server-side normalized answer, e.g. "40.77". */
    normalized: z.string().optional(),
    feedback: LocalizedText.optional(),
    error: z.string().optional(),
  }),
]);
export type ServerMessage = z.infer<typeof ServerMessage>;

/** Messages sent by the viewer. */
export const ClientMessage = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("hello"), clientVersion: z.string(), lessonId: z.string().optional() }),
  z.strictObject({ type: z.literal("event"), event: StudentEvent }),
  /** Ask the server to verify a check answer with SymPy. */
  z.strictObject({
    type: z.literal("check"),
    requestId: z.string(),
    lessonId: z.string(),
    answer: z.string().max(2000),
    locale: Locale,
  }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

/** Summary returned by the `get_student_activity` tool. */
export const StudentActivity = z.strictObject({
  lessonId: z.string(),
  opened: z.boolean(),
  locale: Locale.optional(),
  prediction: z
    .strictObject({ option: z.number().optional(), text: z.string().optional(), correct: z.boolean().optional() })
    .optional(),
  stepsViewed: z.array(z.number().int()),
  paramChanges: z.record(z.string(), z.strictObject({ count: z.number().int(), last: z.number() })),
  answers: z.array(z.strictObject({ answer: z.string(), correct: z.boolean().optional(), at: z.number() })),
  sectionsViewed: z.array(LessonSection),
  errors: z.array(z.string()),
  events: z.array(StudentEvent),
});
export type StudentActivity = z.infer<typeof StudentActivity>;
