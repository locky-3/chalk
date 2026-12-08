import type { Locale } from "@chalk/schema";

/** U+202F narrow no-break space: a thin space that never breaks a number across lines. */
export const THIN_SPACE = " ";
export const NBSP = " ";
export const MINUS = "−";

export interface FormatOptions {
  /** Maximum fraction digits (default 3). Trailing zeros are trimmed down to `minDigits`. */
  digits?: number;
  /** Minimum fraction digits (default 0). */
  minDigits?: number;
  /** "auto" (default): scientific for |x| >= 1e6 or 0 < |x| < 1e-3. */
  scientific?: "auto" | "never" | "always";
  /** Significant digits of the mantissa in scientific mode (default 3). */
  significant?: number;
  /** Always show the sign (+/−). */
  sign?: boolean;
}

interface Separators {
  decimal: string;
  group: string;
  /** Group only integers with at least this many digits. */
  groupFrom: number;
  times: string;
}

const SEP: Record<Locale, Separators> = {
  en: { decimal: ".", group: ",", groupFrom: 4, times: "×" },
  // Polish: decimal comma; thin-space grouping from 5 digits (1000, 12 345); "·" for products.
  pl: { decimal: ",", group: THIN_SPACE, groupFrom: 5, times: "·" },
};

const SUPERSCRIPT: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻",
};

function group(int: string, sep: Separators): string {
  if (int.length < sep.groupFrom) return int;
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, sep.group);
}

function fixed(abs: number, digits: number, minDigits: number): { int: string; frac: string } {
  const s = abs.toFixed(Math.max(0, Math.min(20, digits)));
  let [int = "0", frac = ""] = s.split(".");
  while (frac.length > minDigits && frac.endsWith("0")) frac = frac.slice(0, -1);
  return { int, frac };
}

function useScientific(abs: number, mode: FormatOptions["scientific"]): boolean {
  if (mode === "always") return abs !== 0;
  if (mode === "never") return false;
  return abs >= 1e6 || (abs > 0 && abs < 1e-3);
}

interface Parts {
  negative: boolean;
  int: string;
  frac: string;
  exponent?: number;
}

function toParts(value: number, opts: FormatOptions): Parts {
  const digits = opts.digits ?? 3;
  const minDigits = Math.min(opts.minDigits ?? 0, digits);
  const abs = Math.abs(value);
  if (useScientific(abs, opts.scientific)) {
    const sig = Math.max(1, opts.significant ?? 3);
    const [m = "0", e = "0"] = abs.toExponential(sig - 1).split("e");
    let [int = "0", frac = ""] = m.split(".");
    while (frac.length > minDigits && frac.endsWith("0")) frac = frac.slice(0, -1);
    return { negative: value < 0, int, frac, exponent: Number(e) };
  }
  const { int, frac } = fixed(abs, digits, minDigits);
  const isZero = /^0*$/.test(int + frac);
  return { negative: value < 0 && !isZero, int, frac };
}

/**
 * Locale-aware number formatting for display text.
 *  en: 9.81, 12,345.6, −3, 1.23 × 10⁻⁴
 *  pl: 9,81, 12 345,6, −3, 1,23 · 10⁻⁴   (thin space grouping)
 */
export function formatNumber(value: number, locale: Locale, opts: FormatOptions = {}): string {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "∞" : `${MINUS}∞`;
  const sep = SEP[locale];
  const p = toParts(value, opts);
  const sign = p.negative ? MINUS : opts.sign && value > 0 ? "+" : "";
  const body = group(p.int, sep) + (p.frac ? sep.decimal + p.frac : "");
  if (p.exponent === undefined) return sign + body;
  const exp = String(p.exponent).replace(/./g, (c) => SUPERSCRIPT[c] ?? c);
  return `${sign}${body} ${sep.times} 10${exp}`;
}

/** Same as formatNumber but returns LaTeX (`9{,}81`, `12\,345{,}6`, `1{,}23 \cdot 10^{-4}`). */
export function formatNumberLatex(value: number, locale: Locale, opts: FormatOptions = {}): string {
  if (Number.isNaN(value)) return "\\mathrm{NaN}";
  if (!Number.isFinite(value)) return value > 0 ? "\\infty" : "-\\infty";
  const sep = SEP[locale];
  const p = toParts(value, opts);
  const sign = p.negative ? "-" : opts.sign && value > 0 ? "+" : "";
  const int = group(p.int, { ...sep, group: locale === "pl" ? "\\," : "{,}" });
  const body = int + (p.frac ? (locale === "pl" ? "{,}" : ".") + p.frac : "");
  if (p.exponent === undefined) return sign + body;
  return `${sign}${body} ${locale === "pl" ? "\\cdot" : "\\times"} 10^{${p.exponent}}`;
}

/** Number + unit separated by a no-break space; no space before °, ′, ″, %. (pl uses "50 %"). */
export function formatQuantity(value: number, unit: string | undefined, locale: Locale, opts: FormatOptions = {}): string {
  const n = formatNumber(value, locale, opts);
  if (!unit) return n;
  if (/^[°′″]/.test(unit)) return n + unit;
  if (unit === "%" && locale === "en") return n + unit;
  return n + NBSP + unit;
}

/**
 * Parse a number typed by a student in either convention.
 * Accepts "9,81", "9.81", "12 345,6", "12,345.6", "−3", "1e-3", "1,5e3".
 * A single comma without a dot is a decimal comma. Returns NaN when not a number.
 */
export function parseLocaleNumber(input: string): number {
  let s = input.trim().replace(/[\s   ]/g, "").replace(/−/g, "-");
  if (s === "") return Number.NaN;
  const commas = (s.match(/,/g) ?? []).length;
  const dots = (s.match(/\./g) ?? []).length;
  if (commas && dots) {
    // The last separator is the decimal one.
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (commas === 1) {
    s = s.replace(",", ".");
  } else if (commas > 1) {
    s = s.replace(/,/g, "");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return Number.NaN;
  return Number(s);
}
