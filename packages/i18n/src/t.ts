import type { Locale } from "@chalk/schema";
import { en, type MessageKey } from "./dict/en.js";
import { pl } from "./dict/pl.js";

export const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, pl };

/** Translate a UI key, interpolating `{name}` placeholders. Unknown placeholders are left as-is. */
export function t(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const template = dictionaries[locale][key] ?? en[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

export type Translator = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function createTranslator(locale: Locale): Translator {
  return (key, vars) => t(locale, key, vars);
}

export type { MessageKey };
