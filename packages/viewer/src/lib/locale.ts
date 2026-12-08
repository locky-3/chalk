import type { Locale } from "@chalk/schema";
import { readStored, writeStored } from "./storage";

export const LOCALE_KEY = "chalk.locale";
export const THEME_KEY = "chalk.theme";

export function readStoredLocale(): Locale | undefined {
  const v = readStored(LOCALE_KEY);
  return v === "pl" || v === "en" ? v : undefined;
}

export function storeLocale(locale: Locale): void {
  writeStored(LOCALE_KEY, locale);
}

/**
 * The locale to show. Priority: `?locale=` > the student's stored choice > the lesson's own locale > English.
 * A hot-swapped lesson never changes the locale once one has been resolved (see App).
 */
export function resolveLocale(input: { query?: Locale | undefined; stored?: Locale | undefined; lesson?: Locale | undefined }): Locale {
  return input.query ?? input.stored ?? input.lesson ?? "en";
}

export type ThemePref = "light" | "dark" | "system";

export function readStoredTheme(): ThemePref {
  const v = readStored(THEME_KEY);
  return v === "light" || v === "dark" || v === "system" ? v : "system";
}

export function storeTheme(theme: ThemePref): void {
  writeStored(THEME_KEY, theme);
}

export function systemPrefersDark(): boolean {
  try {
    return globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  } catch {
    return false;
  }
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): "light" | "dark" {
  return pref === "system" ? (systemDark ? "dark" : "light") : pref;
}

export function prefersReducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
}
