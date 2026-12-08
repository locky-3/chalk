import type { Lesson, LocalizedText, Scene, Template } from "@chalk/schema";

export const text = (en: string, pl: string) => ({ en, pl });

export function template(
  id: string, title: LocalizedText, description: LocalizedText, tags: string[], keyParams: string[],
  lesson: Omit<Lesson, "id" | "title" | "locale" | "schemaVersion">,
): Template {
  return {
    id, kind: lesson.visual.kind, title, description, tags, keyParams,
    lesson: { id, title, locale: "en", schemaVersion: 1, ...lesson },
  };
}

export const predict = (question: LocalizedText, correct: LocalizedText, distractor: LocalizedText) =>
  ({ question, options: [distractor, correct], correctOption: 1 });

export const step = (text: LocalizedText, latex: string, highlight: string[], visualState?: Lesson["steps"][number]["visualState"]) =>
  ({ text, latex, highlight, visualState });

export const check = (question: LocalizedText, expected: string, unit?: string) =>
  ({ question, expected, unit, answerType: "number" as const });

export const viewport = (xMin: number, xMax: number, yMin: number, yMax: number): Scene["viewport"] =>
  ({ xMin, xMax, yMin, yMax });

export const control = (param: string, label: LocalizedText, min: number, max: number, step: number, unit?: string) =>
  ({ param, label, min, max, step, unit });
