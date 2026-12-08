import { describe, expect, it } from "vitest";
import { AlgorithmVisual, Trace } from "@chalk/schema";
import { algorithmExamples, algorithmStaticEngine, analyzeTrace } from "./index.js";

const expectedOutput = {
  "bubble-sort": "[1, 2, 4, 5]\n",
  quicksort: "[1, 2, 3, 5, 8, 9]\n",
  "binary-search": "4\n",
  bfs: "[0, 1, 2, 3, 4]\n",
  fibonacci: "8\n8\n",
  "two-pointers": "(1, 4)\n",
};

function visual(name: keyof typeof expectedOutput) {
  return algorithmExamples[name]!;
}

describe("executed examples", () => {
  it.each(Object.keys(expectedOutput) as (keyof typeof expectedOutput)[])("validates %s", (name) => {
    const example = visual(name);
    expect(AlgorithmVisual.safeParse(example).success).toBe(true);
    expect(Trace.safeParse(example.trace).success).toBe(true);
    expect(algorithmStaticEngine.validate(example)).toEqual([]);
    expect(example.trace.error).toBeUndefined();
    expect(example.trace.truncated).toBe(false);
    expect(example.trace.stdout).toBe(expectedOutput[name]);
    expect(example.trace.steps.length).toBeLessThan(500);
    const notes = Object.values(example.annotations);
    expect(notes.length).toBeGreaterThanOrEqual(4);
    expect(notes.length).toBeLessThanOrEqual(8);
    expect(notes.every((note) => note.en && note.pl)).toBe(true);
  });

  it("finds bubble sort's adjacent index pointers, comparisons, and swaps", () => {
    const steps = analyzeTrace(visual("bubble-sort").trace);
    const arrays = steps.flatMap((step) => step.structures).filter((s) => s.kind === "array");
    expect(arrays.some((a) => a.pointers.map((p) => p.name).join(",") === "i,j")).toBe(true);
    expect(arrays.some((a) => a.compared.length === 2)).toBe(true);
    expect(arrays.some((a) => a.swapped.length === 2)).toBe(true);
  });

  it("records nested quicksort frames, partition results, and progressive stdout and annotations", () => {
    const example = visual("quicksort");
    const steps = analyzeTrace(example.trace, example.structures, example.annotations);
    expect(steps[0]?.callTree[0]?.children).toEqual([]);
    const sort = steps.at(-1)?.callTree[0]?.children.find((node) => node.func === "quicksort");
    expect(sort?.children.some((node) => node.func === "quicksort")).toBe(true);
    expect(sort?.children.find((node) => node.func === "partition")?.returnValue).toBe(2);
    expect(steps.filter((step) => step.annotation)).toHaveLength(Object.keys(example.annotations).length);
    expect(steps[0]?.stdout).toBe("");
    expect(steps.at(-1)?.stdout).toBe(example.trace.stdout);
  });

  it("recognizes BFS's undirected graph and queue without hints", () => {
    const structures = analyzeTrace(visual("bfs").trace).flatMap((step) => step.structures);
    expect(structures).toContainEqual(expect.objectContaining({ variable: "graph", kind: "graph", directed: false }));
    expect(structures).toContainEqual(expect.objectContaining({ variable: "queue", kind: "array", values: [1, 2] }));
  });

  it.each([
    ["binary-search", ["lo", "mid", "hi"]],
    ["two-pointers", ["left", "right"]],
  ] as const)("shows %s pointers", (name, pointers) => {
    const example = visual(name);
    const steps = analyzeTrace(example.trace, example.structures);
    const arrays = steps.flatMap((step) => step.structures).filter((s) => s.kind === "array");
    expect(arrays.some((a) => a.pointers.map((p) => p.name).join() === pointers.join())).toBe(true);
  });

  it("records fewer Fibonacci calls with memoization and shows the cache as a hashmap", () => {
    const trace = visual("fibonacci").trace;
    const steps = analyzeTrace(trace);
    const calls = steps.filter((step) => step.event === "call").map((step) => step.stack.at(-1)?.func);
    expect(calls.filter((func) => func === "fib_memo").length).toBeLessThan(calls.filter((func) => func === "fib").length);
    expect(steps.flatMap((step) => step.structures)).toContainEqual(expect.objectContaining({ variable: "memo", kind: "hashmap" }));
  });
});
