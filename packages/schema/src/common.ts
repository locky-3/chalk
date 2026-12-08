import { z } from "zod";

/** Supported languages. Both are first-class. */
export const Locale = z.enum(["en", "pl"]).meta({ id: "Locale" });
export type Locale = z.infer<typeof Locale>;
export const LOCALES: readonly Locale[] = ["en", "pl"] as const;

/**
 * Every user-facing text. At least one language must be present.
 * Content may contain Markdown and inline KaTeX (`$...$`, `$$...$$`).
 */
export const LocalizedText = z
  .strictObject({
    en: z.string().min(1).optional(),
    pl: z.string().min(1).optional(),
  })
  .refine((v) => v.en !== undefined || v.pl !== undefined, {
    message: "LocalizedText needs at least one of `en` or `pl`",
  })
  .meta({
    id: "LocalizedText",
    description: "User-facing text in English and/or Polish. At least one key is required. Markdown + KaTeX allowed.",
  });
export type LocalizedText = z.infer<typeof LocalizedText>;

/** Identifier usable as a highlight target, a variable or a parameter name. */
export const Id = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Identifiers must match /^[A-Za-z_][A-Za-z0-9_]*$/")
  .max(64)
  .meta({ id: "Id", description: "Identifier: letters, digits, underscore; must not start with a digit." });
export type Id = z.infer<typeof Id>;

/**
 * A math expression in mathjs syntax, e.g. `v0*cos(angle*pi/180)`.
 * Parsed with mathjs and validated against a whitelist (never `eval`).
 * Allowed: numbers, + - * / ^ %, comparisons, `cond ? a : b`, whitelisted functions,
 * constants `pi`, `e`, `tau`, and the symbols in scope for that field.
 */
export const Expr = z
  .string()
  .min(1)
  .max(1000)
  .meta({ id: "Expr", description: "Math expression in mathjs syntax evaluated over the field's scope (never eval'd)." });
export type Expr = z.infer<typeof Expr>;

/** A literal number or an expression (evaluated once, over params). */
export const NumOrExpr = z.union([z.number(), Expr]).meta({ id: "NumOrExpr" });
export type NumOrExpr = z.infer<typeof NumOrExpr>;

/** Parameter defaults: name -> value. Parameters are the things sliders control. */
export const Params = z.record(Id, z.number()).meta({ id: "Params" });
export type Params = z.infer<typeof Params>;

/** A slider bound to a parameter. */
export const Control = z
  .strictObject({
    param: Id,
    label: LocalizedText,
    unit: z.string().max(32).optional(),
    min: z.number(),
    max: z.number(),
    step: z.number().positive(),
  })
  .refine((c) => c.min < c.max, { message: "Control.min must be < Control.max" })
  .meta({ id: "Control" });
export type Control = z.infer<typeof Control>;

/** Optional color: a theme token (preferred) or a CSS color. */
export const Color = z
  .string()
  .max(32)
  .meta({
    id: "Color",
    description:
      "Theme token (primary|secondary|accent|muted|danger|success|warning|info) or a CSS color (#rrggbb). Tokens adapt to dark mode.",
  });
export type Color = z.infer<typeof Color>;

export const COLOR_TOKENS = ["primary", "secondary", "accent", "muted", "danger", "success", "warning", "info"] as const;

export const Subject = z.enum(["physics", "math", "cs"]).meta({ id: "Subject" });
export type Subject = z.infer<typeof Subject>;

/** basic = podstawa / high school, extended = rozszerzenie / advanced, university = studia / university. */
export const Level = z.enum(["basic", "extended", "university"]).meta({ id: "Level" });
export type Level = z.infer<typeof Level>;
