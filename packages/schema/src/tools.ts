import { z } from "zod";
import { Locale } from "./common.js";

/**
 * verify_math input. Also the JSON accepted on stdin by /python/sympy_check.py.
 *  - equivalent: is `expr` symbolically equal to `expected`?
 *  - solve:      solve `expr` (an equation `lhs = rhs` or expression = 0) for `variable`.
 *  - simplify:   simplify `expr`.
 *  - numeric:    evaluate `expr` and compare to `expected` within `tolerance`.
 * Parsing accepts decimal commas (`9,81`) and Polish function names (`tg`, `ctg`, `arctg`).
 * Use `;` to separate list items when decimal commas are used.
 */
export const VerifyMathInput = z.strictObject({
  kind: z.enum(["equivalent", "solve", "simplify", "numeric"]),
  expr: z.string().min(1).max(2000),
  expected: z.string().max(2000).optional(),
  variable: z.string().max(32).optional(),
  tolerance: z.number().nonnegative().optional(),
  locale: Locale.optional(),
});
export type VerifyMathInput = z.infer<typeof VerifyMathInput>;

export const VerifyMathResult = z.strictObject({
  ok: z.boolean(),
  /** equivalent/numeric: whether expr matches expected. */
  equal: z.boolean().optional(),
  /** SymPy string form of the result (simplified expr, solutions, numeric value). */
  result: z.string().optional(),
  latex: z.string().optional(),
  /** Numeric value when available. */
  value: z.number().optional(),
  solutions: z.array(z.string()).optional(),
  error: z.string().optional(),
});
export type VerifyMathResult = z.infer<typeof VerifyMathResult>;

/** trace_code input. Also the JSON accepted on stdin by /python/tracer.py. */
export const TraceCodeInput = z.strictObject({
  code: z.string().min(1).max(20_000),
  /** Passed to the program as stdin. */
  input: z.string().max(20_000).optional(),
  language: z.literal("python").optional(),
  /** Defaults: 2000 steps, 3 s. Values above the defaults are clamped. */
  maxSteps: z.number().int().positive().optional(),
  timeoutMs: z.number().int().positive().optional(),
});
export type TraceCodeInput = z.infer<typeof TraceCodeInput>;

/** Issue reported by validate_lesson (Zod + semantic checks). */
export const ValidationIssue = z.strictObject({
  severity: z.enum(["error", "warning"]),
  /** Machine-readable code, e.g. "zod", "unknown_highlight", "expr_parse", "missing_locale". */
  code: z.string(),
  /** JSON path inside the lesson, e.g. ["steps", 2, "highlight", 0]. */
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
});
export type ValidationIssue = z.infer<typeof ValidationIssue>;

export const ValidationReport = z.strictObject({
  ok: z.boolean(),
  issues: z.array(ValidationIssue),
});
export type ValidationReport = z.infer<typeof ValidationReport>;
