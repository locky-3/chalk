import type { Lesson, LocalizedText, Locale, VerifyMathInput, VerifyMathResult } from "@chalk/schema";
import { parseLocaleNumber, pickText } from "@chalk/i18n";

export type MathVerifier = (input: VerifyMathInput) => Promise<VerifyMathResult>;

export interface CheckOutcome {
  correct: boolean;
  normalized?: string;
  feedback?: LocalizedText;
  error?: string;
}

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Grade a student's answer to lesson.check. Math is always decided by SymPy, never here. */
export async function gradeAnswer(lesson: Lesson, answer: string, locale: Locale, verify: MathVerifier): Promise<CheckOutcome> {
  const check = lesson.check;
  const raw = answer.trim();
  if (!raw) return { correct: false, error: "empty answer" };

  if (check.answerType === "choice") {
    const options = check.options ?? [];
    let index = /^\d+$/.test(raw) ? Number(raw) : -1;
    if (index < 0) index = options.findIndex((o) => [o.en, o.pl].some((t) => t !== undefined && norm(t) === norm(raw)));
    if (index < 0 && /^[a-h]$/i.test(raw)) index = raw.toLowerCase().charCodeAt(0) - 97;
    const correct = index === Number(check.expected);
    const out: CheckOutcome = { correct };
    if (index >= 0 && options[index]) out.normalized = pickText(options[index], locale).text;
    if (check.explanation) out.feedback = check.explanation;
    return out;
  }

  if (check.answerType === "number") {
    const asNumber = parseLocaleNumber(raw.replace(new RegExp(`\\s*${escapeRe(check.unit ?? "")}\\s*$`), ""));
    const expr = Number.isFinite(asNumber) ? String(asNumber) : raw;
    const input: VerifyMathInput = { kind: "numeric", expr, expected: check.expected, locale };
    if (check.tolerance !== undefined) input.tolerance = check.tolerance;
    const r = await verify(input);
    if (!r.ok) return { correct: false, error: r.error ?? "could not evaluate the answer" };
    const out: CheckOutcome = { correct: r.equal === true };
    if (r.value !== undefined) out.normalized = String(r.value);
    if (check.explanation) out.feedback = check.explanation;
    return out;
  }

  const r = await verify({ kind: "equivalent", expr: raw, expected: check.expected, locale });
  if (!r.ok) return { correct: false, error: r.error ?? "could not parse the answer" };
  const out: CheckOutcome = { correct: r.equal === true };
  if (r.result !== undefined) out.normalized = r.result;
  if (check.explanation) out.feedback = check.explanation;
  return out;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
