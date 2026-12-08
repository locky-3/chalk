import { describe, expect, it } from "vitest";
import type { AlgorithmVisual, Trace } from "@chalk/schema";
import { algorithmStaticEngine, analyzeTrace } from "./index.js";

const trace: Trace = {
  version: 1,
  language: "python",
  code: "a = [3, 1]\ni = 0\n",
  truncated: false,
  stdout: "",
  steps: [
    { i: 0, event: "line", line: 1, frameId: 0, func: "<module>", locals: {}, stack: [{ frameId: 0, parentFrameId: null, func: "<module>", line: 1 }] },
    { i: 1, event: "line", line: 2, frameId: 0, func: "<module>", locals: { a: [3, 1] }, stack: [{ frameId: 0, parentFrameId: null, func: "<module>", line: 2 }] },
    { i: 2, event: "return", line: 2, frameId: 0, func: "<module>", locals: { a: [3, 1], i: 0 }, stack: [{ frameId: 0, parentFrameId: null, func: "<module>", line: 2 }] },
  ],
};

describe("analyzeTrace (placeholder contract)", () => {
  it("produces one view per step with arrays and pointers", () => {
    const views = analyzeTrace(trace);
    expect(views).toHaveLength(3);
    const arr = views[2]!.structures.find((s) => s.kind === "array");
    expect(arr?.kind === "array" && arr.pointers).toEqual([{ name: "i", index: 0 }]);
    expect(views[1]!.highlights).toContain("var:a");
    expect(views[0]!.callTree[0]?.func).toBe("<module>");
  });
});

describe("algorithmStaticEngine", () => {
  const visual: AlgorithmVisual = { kind: "algorithm", language: "python", code: trace.code, trace, annotations: { "1": { en: "why" } } };
  it("accepts a consistent visual", () => {
    expect(algorithmStaticEngine.validate(visual).filter((i) => i.severity === "error")).toEqual([]);
  });
  it("flags annotations beyond the trace and mismatched code", () => {
    const codes = algorithmStaticEngine.validate({ ...visual, code: "x", annotations: { "9": { en: "?" } } }).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["trace_mismatch", "annotation_out_of_range"]));
  });
  it("matches dynamic highlight ids", () => {
    expect(algorithmStaticEngine.matchesElementId!(visual, "var:a[1]")).toBe(true);
    expect(algorithmStaticEngine.matchesElementId!(visual, "line:2")).toBe(true);
    expect(algorithmStaticEngine.matchesElementId!(visual, "line:99")).toBe(false);
    expect(algorithmStaticEngine.matchesElementId!(visual, "banana")).toBe(false);
  });
});
