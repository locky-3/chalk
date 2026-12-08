import { z } from "zod";
import { Id, Level, Locale, LocalizedText, Subject } from "./common.js";
import { Visual } from "./visual.js";

export const Prediction = z
  .strictObject({
    question: LocalizedText,
    /** Multiple choice; omit for a free-text guess. */
    options: z.array(LocalizedText).min(2).max(6).optional(),
    /** Index into options of the correct guess (enables targeted feedback). */
    correctOption: z.number().int().nonnegative().optional(),
    /** Shown after the student commits. */
    reveal: LocalizedText.optional(),
  })
  .meta({ id: "Prediction" });
export type Prediction = z.infer<typeof Prediction>;

/** Where the visual should be when this step is shown. */
export const VisualState = z
  .strictObject({
    /** Simulation time to seek to (ode/world/code) in seconds. */
    time: z.number().nonnegative().optional(),
    /** Param overrides (must be within the control's range). */
    params: z.record(Id, z.number()).optional(),
    /** Trace step index (algorithm). */
    traceStep: z.number().int().nonnegative().optional(),
    /** Start/stop playback when the step is shown. */
    playing: z.boolean().optional(),
  })
  .meta({ id: "VisualState" });
export type VisualState = z.infer<typeof VisualState>;

/**
 * Ids in `highlight`:
 *  - ode/world: scene primitive ids and world body/joint/force ids
 *  - math: primitive ids
 *  - code: ids listed in CodeVisual.elementIds
 *  - algorithm: `line:<n>`, `var:<name>`, `var:<name>[<index>]`, `frame:<frameId>`, `stdout`
 */
export const LessonStep = z
  .strictObject({
    text: LocalizedText,
    /** Canonical LaTeX (`\tan`, decimal point). The viewer localizes it (`\operatorname{tg}`, `9{,}81`). */
    latex: z.string().min(1).optional(),
    highlight: z.array(z.string().min(1)).optional(),
    visualState: VisualState.optional(),
  })
  .meta({ id: "LessonStep" });
export type LessonStep = z.infer<typeof LessonStep>;

/**
 * expected:
 *  - number:     a SymPy-evaluable expression, e.g. "400/9.81"; compared numerically with tolerance
 *                (absolute; default: relative 1e-6).
 *  - expression: a SymPy expression in canonical syntax, e.g. "sin(2*a)"; compared symbolically.
 *  - choice:     the 0-based index of the correct option, as a string, e.g. "2".
 */
export const Check = z
  .strictObject({
    question: LocalizedText,
    answerType: z.enum(["expression", "number", "choice"]),
    expected: z.string().min(1),
    tolerance: z.number().nonnegative().optional(),
    options: z.array(LocalizedText).min(2).max(8).optional(),
    /** Free symbols allowed in an expression answer, e.g. ["a", "v0", "g"]. */
    variables: z.array(z.string()).optional(),
    unit: z.string().max(32).optional(),
    hint: LocalizedText.optional(),
    /** Shown after the answer is verified. */
    explanation: LocalizedText.optional(),
  })
  .refine((c) => c.answerType !== "choice" || (c.options !== undefined && /^\d+$/.test(c.expected)), {
    message: "choice checks need `options` and `expected` = index of the correct option",
  })
  .meta({ id: "Check" });
export type Check = z.infer<typeof Check>;

export const Lesson = z
  .strictObject({
    /** Slug, unique per lesson, e.g. "projectile-range-45". */
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/, "id must be a lowercase slug"),
    schemaVersion: z.literal(1).optional(),
    /** Primary language: every LocalizedText must contain it. */
    locale: Locale,
    title: LocalizedText,
    subject: Subject,
    level: Level,
    /** Intuition first: a story or a question. Markdown + KaTeX, no formula up front. */
    hook: LocalizedText,
    /** Asked before the visual unlocks. */
    prediction: Prediction.optional(),
    visual: Visual,
    steps: z.array(LessonStep).min(1),
    misconceptions: z.array(LocalizedText),
    check: Check,
    summary: LocalizedText,
  })
  .meta({ id: "Lesson", title: "Chalk lesson", description: "A structured, interactive STEM lesson rendered by the Chalk viewer." });
export type Lesson = z.infer<typeof Lesson>;
/** Input type (before defaults). Identical today, kept for forward compatibility. */
export type LessonInput = z.input<typeof Lesson>;
