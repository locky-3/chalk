import type { Locale, LocalizedText } from "@chalk/schema";

export interface PickedText {
  text: string;
  /** Locale the text is actually in. */
  locale: Locale;
  /** True when the requested locale was missing and we fell back to the other one. */
  fallback: boolean;
}

export function otherLocale(locale: Locale): Locale {
  return locale === "en" ? "pl" : "en";
}

/** Choose the text for `locale`, falling back to the other language (viewer shows a badge). */
export function pickText(text: LocalizedText | undefined, locale: Locale): PickedText {
  if (!text) return { text: "", locale, fallback: false };
  const own = text[locale];
  if (own !== undefined) return { text: own, locale, fallback: false };
  const other = otherLocale(locale);
  return { text: text[other] ?? "", locale: other, fallback: true };
}

export function hasLocale(text: LocalizedText | undefined, locale: Locale): boolean {
  return text?.[locale] !== undefined;
}
