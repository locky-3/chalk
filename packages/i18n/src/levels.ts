import type { Level, Locale, Subject } from "@chalk/schema";
import { t } from "./t.js";

/** basic/extended/university -> "High school/Advanced/University" or "Podstawa/Rozszerzenie/Studia". */
export function levelLabel(level: Level, locale: Locale): string {
  return t(locale, `level.${level}`);
}

export function subjectLabel(subject: Subject, locale: Locale): string {
  return t(locale, `subject.${subject}`);
}

/** Default level for new lessons (matura rozszerzona for Polish users). */
export const DEFAULT_LEVEL: Level = "extended";
