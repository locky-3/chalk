import { describe, expect, it } from "vitest";
import {
  en,
  pl,
  formatNumber,
  formatNumberLatex,
  formatQuantity,
  parseLocaleNumber,
  localizeLatex,
  localizeMarkdownMath,
  pickText,
  t,
  levelLabel,
  glossary,
  lookupTerm,
  KATEX_MACROS,
  THIN_SPACE,
  MINUS,
  NBSP,
} from "./index.js";

describe("dictionaries", () => {
  it("pl defines every en key with non-empty text", () => {
    for (const key of Object.keys(en)) expect(pl[key as keyof typeof en], key).toBeTruthy();
    expect(Object.keys(pl).sort()).toEqual(Object.keys(en).sort());
  });
  it("uses the same placeholders in both languages", () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const key of Object.keys(en) as Array<keyof typeof en>) expect(ph(pl[key]), key).toBe(ph(en[key]));
  });
  it("interpolates placeholders", () => {
    expect(t("en", "steps.counter", { current: 2, total: 5 })).toBe("Step 2 of 5");
    expect(t("pl", "steps.counter", { current: 2, total: 5 })).toBe("Krok 2 z 5");
  });
  it("maps levels to the Polish curriculum", () => {
    expect(levelLabel("extended", "pl")).toBe("Rozszerzenie");
    expect(levelLabel("basic", "en")).toBe("High school");
  });
});

describe("formatNumber", () => {
  it("uses decimal point / comma", () => {
    expect(formatNumber(9.81, "en")).toBe("9.81");
    expect(formatNumber(9.81, "pl")).toBe("9,81");
  });
  it("groups thousands", () => {
    expect(formatNumber(12345.6, "en")).toBe("12,345.6");
    expect(formatNumber(12345.6, "pl")).toBe(`12${THIN_SPACE}345,6`);
    expect(formatNumber(1000, "pl")).toBe("1000");
    expect(formatNumber(1000, "en")).toBe("1,000");
  });
  it("trims trailing zeros and respects digits", () => {
    expect(formatNumber(2.5, "en", { digits: 3 })).toBe("2.5");
    expect(formatNumber(2.5, "en", { digits: 3, minDigits: 2 })).toBe("2.50");
    expect(formatNumber(Math.PI, "pl", { digits: 2 })).toBe("3,14");
  });
  it("uses a real minus sign and no negative zero", () => {
    expect(formatNumber(-3, "en")).toBe(`${MINUS}3`);
    expect(formatNumber(-0.0001, "en", { scientific: "never" })).toBe("0");
  });
  it("switches to scientific notation", () => {
    expect(formatNumber(0.000123, "en")).toBe("1.23 × 10⁻⁴");
    expect(formatNumber(0.000123, "pl")).toBe("1,23 · 10⁻⁴");
    expect(formatNumberLatex(0.000123, "pl")).toBe("1{,}23 \\cdot 10^{-4}");
  });
  it("formats latex numbers", () => {
    expect(formatNumberLatex(9.81, "pl")).toBe("9{,}81");
    expect(formatNumberLatex(12345.6, "pl")).toBe("12\\,345{,}6");
    expect(formatNumberLatex(12345.6, "en")).toBe("12{,}345.6");
  });
  it("formats quantities", () => {
    expect(formatQuantity(9.81, "m/s²", "pl")).toBe(`9,81${NBSP}m/s²`);
    expect(formatQuantity(45, "°", "en")).toBe("45°");
  });
});

describe("parseLocaleNumber", () => {
  it.each([
    ["9,81", 9.81],
    ["9.81", 9.81],
    [" 12 345,6 ", 12345.6],
    ["12,345.6", 12345.6],
    ["12.345,6", 12345.6],
    ["−3", -3],
    ["1e-3", 0.001],
    ["1,5e3", 1500],
  ])("%s -> %d", (s, v) => expect(parseLocaleNumber(s)).toBeCloseTo(v, 10));
  it("rejects garbage", () => {
    expect(parseLocaleNumber("abc")).toBeNaN();
    expect(parseLocaleNumber("")).toBeNaN();
  });
});

describe("latex localization", () => {
  it("maps tan/cot to tg/ctg in pl only", () => {
    expect(KATEX_MACROS.pl["\\tan"]).toBe("\\operatorname{tg}");
    expect(KATEX_MACROS.en["\\tan"]).toBeUndefined();
  });
  it("uses decimal commas in pl, leaving \\text alone", () => {
    expect(localizeLatex("g = 9.81\\,\\text{v1.2}", "pl")).toBe("g = 9{,}81\\,\\text{v1.2}");
    expect(localizeLatex("g = 9.81", "en")).toBe("g = 9.81");
  });
  it("localizes only math in markdown", () => {
    expect(localizeMarkdownMath("Version 1.5: $g=9.81$", "pl")).toBe("Version 1.5: $g=9{,}81$");
  });
});

describe("text fallback", () => {
  it("falls back to the other locale with a flag", () => {
    expect(pickText({ en: "Hi" }, "pl")).toEqual({ text: "Hi", locale: "en", fallback: true });
    expect(pickText({ en: "Hi", pl: "Cześć" }, "pl").fallback).toBe(false);
  });
});

describe("glossary", () => {
  it("has ~50+ unique bilingual terms", () => {
    expect(glossary.terms.length).toBeGreaterThanOrEqual(50);
    const ids = new Set(glossary.terms.map((x) => x.id));
    expect(ids.size).toBe(glossary.terms.length);
  });
  it("looks up both languages, diacritic-insensitive", () => {
    expect(lookupTerm("równia")[0]?.en).toBe("inclined plane");
    expect(lookupTerm("rownia")[0]?.en).toBe("inclined plane");
    expect(lookupTerm("recursion")[0]?.pl).toBe("rekurencja");
  });
});
