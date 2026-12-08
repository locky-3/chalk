import { describe, expect, it } from "vitest";
import { projectileTemplate } from "@chalk/sims";
import type { Lesson } from "@chalk/schema";
import { gradeAnswer, type MathVerifier } from "./check.js";

const lesson = projectileTemplate.lesson;
const calls: unknown[] = [];
const fakeVerify: MathVerifier = async (input) => {
  calls.push(input);
  return { ok: true, equal: input.expr === "40.77", value: Number(input.expr) };
};

describe("gradeAnswer", () => {
  it("parses locale numbers and strips the unit before asking SymPy", async () => {
    const r = await gradeAnswer(lesson, "40,77 m", "pl", fakeVerify);
    expect(r.correct).toBe(true);
    expect(calls.at(-1)).toMatchObject({ kind: "numeric", expr: "40.77", expected: "20**2/9.81", tolerance: 0.05 });
  });

  it("grades choice answers by index, letter or option text", async () => {
    const choice: Lesson = {
      ...lesson,
      check: { question: { en: "?" }, answerType: "choice", expected: "1", options: [{ en: "30°" }, { en: "45°", pl: "45°" }] },
    };
    expect((await gradeAnswer(choice, "1", "en", fakeVerify)).correct).toBe(true);
    expect((await gradeAnswer(choice, "b", "en", fakeVerify)).correct).toBe(true);
    expect((await gradeAnswer(choice, "45°", "en", fakeVerify)).correct).toBe(true);
    expect((await gradeAnswer(choice, "30°", "en", fakeVerify)).correct).toBe(false);
  });

  it("uses equivalence for expression answers", async () => {
    const expr: Lesson = { ...lesson, check: { question: { en: "?" }, answerType: "expression", expected: "sin(2*a)" } };
    await gradeAnswer(expr, "2 sin a cos a", "en", fakeVerify);
    expect(calls.at(-1)).toMatchObject({ kind: "equivalent", expr: "2 sin a cos a", expected: "sin(2*a)" });
  });
});
