import { describe, expect, it } from "vitest";
import { Lesson, LocalizedText, ServerMessage, Trace, VerifyMathInput, lessonJsonSchema } from "./index.js";

const minimal = {
  id: "free-fall",
  locale: "en",
  title: { en: "Free fall", pl: "Spadek swobodny" },
  subject: "physics",
  level: "extended",
  hook: { en: "Drop a ball." },
  visual: {
    kind: "ode",
    state: [
      { name: "y", initial: "h" },
      { name: "vy", initial: 0 },
    ],
    derivatives: { y: "vy", vy: "-g" },
    params: { g: 9.81, h: 10 },
    controls: [{ param: "h", label: { en: "Height", pl: "Wysokość" }, unit: "m", min: 1, max: 20, step: 1 }],
    events: [{ id: "ground", when: "y < 0", action: "stop" }],
    tMax: "sqrt(2*h/g)",
    scene: {
      viewport: { xMin: -5, xMax: 5, yMin: 0, yMax: 22 },
      primitives: [{ id: "ball", type: "circle", x: "0", y: "y", r: "0.3" }],
    },
  },
  steps: [{ text: { en: "Height decreases." }, latex: "y = h - \\tfrac12 g t^2", highlight: ["ball"] }],
  misconceptions: [{ en: "Heavier objects fall faster." }],
  check: { question: { en: "Time to fall 10 m?" }, answerType: "number", expected: "sqrt(20/9.81)", tolerance: 0.01 },
  summary: { en: "t = sqrt(2h/g)" },
};

describe("Lesson schema", () => {
  it("accepts a minimal ode lesson", () => {
    const r = Lesson.safeParse(minimal);
    expect(r.error?.issues).toBeUndefined();
  });

  it("rejects unknown keys (catches typos)", () => {
    const r = Lesson.safeParse({ ...minimal, hilight: [] });
    expect(r.success).toBe(false);
  });

  it("rejects empty LocalizedText", () => {
    expect(LocalizedText.safeParse({}).success).toBe(false);
    expect(LocalizedText.safeParse({ pl: "Cześć" }).success).toBe(true);
  });

  it("rejects choice check without options", () => {
    const r = Lesson.safeParse({ ...minimal, check: { question: { en: "?" }, answerType: "choice", expected: "1" } });
    expect(r.success).toBe(false);
  });

  it("rejects a control with min >= max", () => {
    const bad = structuredClone(minimal);
    bad.visual.controls[0]!.min = 30;
    expect(Lesson.safeParse(bad).success).toBe(false);
  });

  it("validates an algorithm trace value encoding", () => {
    const trace = {
      version: 1,
      language: "python",
      code: "a=[3,1]\n",
      steps: [
        {
          i: 0,
          event: "line",
          line: 1,
          frameId: 0,
          func: "<module>",
          locals: { a: [3, 1], d: { $dict: [[1, [2, 3]]] }, t: { $tuple: [1, 2] }, x: { $float: "inf" } },
          stack: [{ frameId: 0, parentFrameId: null, func: "<module>", line: 1 }],
        },
      ],
      truncated: false,
      stdout: "",
    };
    expect(Trace.safeParse(trace).error?.issues).toBeUndefined();
  });

  it("parses ws messages and tool inputs", () => {
    expect(ServerMessage.safeParse({ type: "lesson", lesson: minimal }).success).toBe(true);
    expect(VerifyMathInput.safeParse({ kind: "numeric", expr: "9,81", expected: "9.81", locale: "pl" }).success).toBe(true);
  });

  it("exports a JSON Schema with LocalizedText minProperties", () => {
    const js = lessonJsonSchema() as { $defs?: Record<string, { minProperties?: number }> };
    expect(js.$defs?.LocalizedText?.minProperties).toBe(1);
    expect(JSON.stringify(js)).toContain("OdeVisual");
  });
});
