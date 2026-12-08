import { describe, expect, it } from "vitest";
import { extraEn, extraPl } from "./extra-dict";
import { makeUi, stepDigits, translate } from "./ui";
import { parseQuery } from "./query";
import { resolveLocale, resolveTheme } from "./locale";

describe("numbers follow the locale", () => {
  it("uses a decimal comma and the narrow no-break space in Polish", () => {
    expect(makeUi("en").num(9.81)).toBe("9.81");
    expect(makeUi("pl").num(9.81)).toBe("9,81");
    expect(makeUi("pl").num(12345.6)).toBe("12 345,6");
    expect(makeUi("pl").qty(45, "°")).toBe("45°");
    expect(makeUi("pl").qty(9.81, "m/s²")).toBe("9,81 m/s²");
  });
  it("derives slider decimals from the step", () => {
    expect([1, 0.5, 0.05, 0.001, 10].map(stepDigits)).toEqual([0, 1, 2, 3, 0]);
  });
});

describe("translate", () => {
  it("prefers @chalk/i18n and falls back to the viewer dictionary", () => {
    expect(translate("pl", "steps.counter", { current: 2, total: 5 })).toContain("2");
    expect(translate("en", "check.offline")).toBe(extraEn["check.offline"]);
    expect(translate("pl", "check.offline")).toBe(extraPl["check.offline"]);
  });
  it("covers every local key in both languages with matching placeholders", () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const key of Object.keys(extraEn) as Array<keyof typeof extraEn>) {
      expect(extraPl[key], key).toBeTruthy();
      expect(ph(extraPl[key]), key).toBe(ph(extraEn[key]));
    }
  });
});

describe("query + locale resolution", () => {
  it("parses preview hooks", () => {
    expect(parseQuery("?preview=1&step=2&time=1.5&locale=pl&example=x")).toEqual({ preview: true, dev: false, step: 2, time: 1.5, locale: "pl", example: "x" });
    expect(parseQuery("?locale=de&step=-1&time=abc")).toEqual({ preview: false, dev: false });
  });
  it("lets ?locale win over a saved choice, which wins over the lesson", () => {
    expect(resolveLocale({ query: "pl", stored: "en", lesson: "en" })).toBe("pl");
    expect(resolveLocale({ stored: "en", lesson: "pl" })).toBe("en");
    expect(resolveLocale({ lesson: "pl" })).toBe("pl");
    expect(resolveLocale({})).toBe("en");
  });
  it("resolves the theme", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });
});
