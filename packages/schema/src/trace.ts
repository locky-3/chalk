import { z } from "zod";

/**
 * Execution trace produced by /python/tracer.py (owner: ALGO) and consumed by
 * /packages/algo and the viewer.
 *
 * Value encoding (JSON):
 *   int/float/str/bool/None -> JSON number/string/boolean/null
 *   list                     -> JSON array
 *   tuple                    -> { "$tuple": [...] }
 *   dict                     -> { "$dict": [[key, value], ...] }   (keeps non-string keys)
 *   set / frozenset          -> { "$set": [...] }  (sorted when possible)
 *   float inf / nan          -> { "$float": "inf" | "-inf" | "nan" }
 *   object instance          -> { "$obj": "ClassName", "fields": { attr: value } }
 *   depth/size limit hit     -> { "$trunc": "<repr prefix>" }
 *   function / other         -> { "$repr": "<repr>" }
 *   the same object seen again in one snapshot -> { "$ref": <objectId> }  (optional)
 * Objects that are containers may carry identity: { "$id": <int>, ... } is NOT used;
 * identity is reported via TraceStep.ids instead (var name -> id(obj) mod 2^31).
 */
export type TraceValue =
  | number
  | string
  | boolean
  | null
  | TraceValue[]
  | { $tuple: TraceValue[] }
  | { $dict: [TraceValue, TraceValue][] }
  | { $set: TraceValue[] }
  | { $float: "inf" | "-inf" | "nan" }
  | { $obj: string; fields: Record<string, TraceValue> }
  | { $trunc: string }
  | { $repr: string }
  | { $ref: number };

export const TraceValue: z.ZodType<TraceValue> = z
  .lazy(() =>
    z.union([
      z.number(),
      z.string(),
      z.boolean(),
      z.null(),
      z.array(TraceValue),
      z.strictObject({ $tuple: z.array(TraceValue) }),
      z.strictObject({ $dict: z.array(z.tuple([TraceValue, TraceValue])) }),
      z.strictObject({ $set: z.array(TraceValue) }),
      z.strictObject({ $float: z.enum(["inf", "-inf", "nan"]) }),
      z.strictObject({ $obj: z.string(), fields: z.record(z.string(), TraceValue) }),
      z.strictObject({ $trunc: z.string() }),
      z.strictObject({ $repr: z.string() }),
      z.strictObject({ $ref: z.number().int() }),
    ]),
  )
  .meta({ id: "TraceValue" });

export const TraceFrame = z
  .strictObject({
    /** Unique per call (monotonic). Used to build the recursion tree. */
    frameId: z.number().int().nonnegative(),
    parentFrameId: z.number().int().nonnegative().nullable(),
    func: z.string(),
    line: z.number().int().nonnegative(),
    /** Arguments the call was made with (only on the frame's first appearance is required). */
    args: z.record(z.string(), TraceValue).optional(),
  })
  .meta({ id: "TraceFrame" });
export type TraceFrame = z.infer<typeof TraceFrame>;

export const TraceStep = z
  .strictObject({
    /** 0-based index of the step. */
    i: z.number().int().nonnegative(),
    event: z.enum(["call", "line", "return", "exception"]),
    /** 1-based line number in the user's code that is ABOUT to run (sys.settrace semantics). */
    line: z.number().int().nonnegative(),
    /** Frame the event belongs to. */
    frameId: z.number().int().nonnegative(),
    func: z.string(),
    /** Locals of the current frame (depth-limited). */
    locals: z.record(z.string(), TraceValue),
    /** Optional object identity for container locals (var -> id), to detect aliasing. */
    ids: z.record(z.string(), z.number().int()).optional(),
    /** Call stack, outermost first; last item is the current frame. */
    stack: z.array(TraceFrame),
    /** stdout produced since the previous step. */
    stdout: z.string().optional(),
    /** Present on `return` events. */
    returnValue: TraceValue.optional(),
    /** Present on `exception` events. */
    exception: z.strictObject({ type: z.string(), message: z.string() }).optional(),
  })
  .meta({ id: "TraceStep" });
export type TraceStep = z.infer<typeof TraceStep>;

export const Trace = z
  .strictObject({
    version: z.literal(1),
    language: z.literal("python"),
    code: z.string(),
    input: z.string().optional(),
    steps: z.array(TraceStep),
    /** True when the step cap (2000) or the output cap was hit. */
    truncated: z.boolean(),
    /** Total stdout of the run (capped). */
    stdout: z.string(),
    /** Uncaught error, timeout or sandbox violation. */
    error: z
      .strictObject({
        type: z.string(),
        message: z.string(),
        line: z.number().int().optional(),
      })
      .optional(),
  })
  .meta({ id: "Trace" });
export type Trace = z.infer<typeof Trace>;
