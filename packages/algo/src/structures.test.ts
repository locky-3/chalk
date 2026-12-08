import { describe, expect, it } from "vitest";
import type { Trace, TraceValue } from "@chalk/schema";
import { analyzeTrace } from "./index.js";

function sample(locals: Record<string, TraceValue>[], code = "pass"): Trace {
  return {
    version: 1, language: "python", code, stdout: "", truncated: false,
    steps: locals.map((values, i) => ({
      i, event: "line", line: 1, func: "<module>", frameId: 0, locals: values,
      stack: [{ frameId: 0, parentFrameId: null, func: "<module>", line: 1 }],
    })),
  };
}

describe("structure analysis", () => {
  it("uses explicit index expressions and tracks comparisons and exchanges", () => {
    const indices = { cursor: { $obj: "Cursor", fields: { pos: 0 } }, j: 1, unrelated: 0 };
    const trace = sample([{ a: [4, 8, 2], ...indices }, { a: [4, 2, 8], ...indices }],
      "if a[cursor.pos + 1] > a[j+1]: # a[unrelated]");
    const [before, after] = analyzeTrace(trace, [{ variable: "a", as: "array", label: { en: "Array" } }]);
    expect(before?.structures[0]).toMatchObject({
      kind: "array", compared: [1, 2], label: { en: "Array" },
      pointers: [{ name: "cursor.pos", index: 1 }, { name: "j", index: 2 }],
    });
    expect(after?.structures[0]).toMatchObject({ swapped: [1, 2], changed: [1, 2] });
    expect(after?.highlights).toEqual(expect.arrayContaining(["var:a[1]", "var:a[2]"]));
  });

  it("honors hidden, scalar, tree, graph and pointer overrides", () => {
    const trace = sample([{
      picked: 1, other: 0, hidden: 8, list: [0, 1], scalar: [1],
      tuple: { $tuple: ["root", { $tuple: ["leaf"] }] },
      adjacency: [[1], [0]],
    }]);
    const [view] = analyzeTrace(trace, [
      { variable: "hidden", as: "hidden" }, { variable: "scalar", as: "scalar" },
      { variable: "tuple", as: "tree" }, { variable: "adjacency", as: "graph" },
      { variable: "list", as: "array", pointers: ["picked"] },
    ]);
    expect(view?.structures).toEqual(expect.arrayContaining([
      expect.objectContaining({ variable: "list", pointers: [{ name: "picked", index: 1 }] }),
      expect.objectContaining({ variable: "scalar", kind: "scalar" }),
      expect.objectContaining({ variable: "tuple", kind: "tree", root: expect.objectContaining({
        label: "root", children: [expect.objectContaining({ label: "leaf" })],
      }) }),
      expect.objectContaining({ variable: "adjacency", kind: "graph", directed: false, edges: [{ from: "0", to: "1" }] }),
    ]));
    expect(view?.highlights).not.toContain("var:hidden");
  });

  it("detects matrices, int-key maps, binary nodes, linked nodes, and directed graphs", () => {
    const leaf = { $obj: "Node", fields: { value: 2, left: null, right: null } };
    const head = { $obj: "Link", fields: { value: 1, next: null } };
    const trace = sample([{
      matrix: [[0, 1]], map: { $dict: [[1, "one"]] },
      root: { $obj: "Node", fields: { value: 1, left: leaf, right: null } },
      head, edges: { $dict: [[1, [2]], [2, []]] },
    }, {
      matrix: [[0, 2]], map: { $dict: [[2, "two"]] },
    }]);
    const [before, after] = analyzeTrace(trace);
    expect(before?.structures.map((s) => s.kind)).toEqual(["matrix", "hashmap", "tree", "linkedList", "graph"]);
    expect(before?.structures[4]).toMatchObject({ directed: true, edges: [{ from: "1", to: "2" }] });
    expect(after?.structures[0]).toMatchObject({ changed: [[0, 1]] });
    expect(after?.structures[1]).toMatchObject({ changedKeys: [2, 1] });
  });
});
