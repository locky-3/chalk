import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Locale, LocalizedText } from "@chalk/schema";
import { formatNumber, formatQuantity, pickText, t as baseT, type FormatOptions, type MessageKey, type PickedText } from "@chalk/i18n";

export type UiKey = MessageKey;
export type Vars = Record<string, string | number>;

/** Translate a UI key via @chalk/i18n (every viewer string lives there). */
export function translate(locale: Locale, key: UiKey, vars?: Vars): string {
  return baseT(locale, key, vars);
}

export interface Ui {
  locale: Locale;
  tr: (key: UiKey, vars?: Vars) => string;
  /** Locale-aware number (decimal comma in Polish). Use for every number shown. */
  num: (value: number, opts?: FormatOptions) => string;
  /** Number + unit. */
  qty: (value: number, unit?: string, opts?: FormatOptions) => string;
  pick: (text: LocalizedText | undefined) => PickedText;
}

export function makeUi(locale: Locale): Ui {
  return {
    locale,
    tr: (key, vars) => translate(locale, key, vars),
    num: (value, opts) => formatNumber(value, locale, opts),
    qty: (value, unit, opts) => formatQuantity(value, unit, locale, opts),
    pick: (text) => pickText(text, locale),
  };
}

const UiContext = createContext<Ui>(makeUi("en"));

export function UiProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const ui = useMemo(() => makeUi(locale), [locale]);
  return <UiContext.Provider value={ui}>{children}</UiContext.Provider>;
}

export function useUi(): Ui {
  return useContext(UiContext);
}

/** Number of fraction digits that a slider step needs (0.05 -> 2, 1 -> 0). */
export function stepDigits(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 2;
  let d = 0;
  let s = step;
  while (d < 6 && Math.abs(s - Math.round(s)) > 1e-9) {
    s *= 10;
    d++;
  }
  return d;
}
