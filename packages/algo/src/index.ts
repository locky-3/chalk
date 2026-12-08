import type { AlgorithmVisual, StaticEngine, ValidationIssue } from "@chalk/schema";

export * from "./types.js";
export { analyzeTrace } from "./analyze.js";
export { algorithmExamples } from "./examples.js";

const HIGHLIGHT_RE = /^(line:\d+|var:[A-Za-z_][A-Za-z0-9_]*(\[\d+\])*|frame:\d+|stdout)$/;

/** Static engine for `algorithm` visuals (registered by the MCP server). */
export const algorithmStaticEngine: StaticEngine<"algorithm"> = {
  kind: "algorithm",
  validate(v) {
    const issues: ValidationIssue[] = [];
    if (v.code !== v.trace.code)
      issues.push({ severity: "error", code: "trace_mismatch", path: ["code"], message: "visual.code must equal trace.code (call trace_code, do not edit the trace)" });
    for (const key of Object.keys(v.annotations)) {
      if (Number(key) >= v.trace.steps.length)
        issues.push({ severity: "error", code: "annotation_out_of_range", path: ["annotations", key], message: `Trace has ${v.trace.steps.length} steps; no step ${key}` });
    }
    if (Object.keys(v.annotations).length === 0)
      issues.push({ severity: "warning", code: "no_annotations", path: ["annotations"], message: "Annotate the important steps with *why*, not *what*" });
    if (v.trace.error) issues.push({ severity: "warning", code: "trace_error", path: ["trace", "error"], message: `${v.trace.error.type}: ${v.trace.error.message}` });
    return issues;
  },
  elementIds() {
    return ["stdout"];
  },
  matchesElementId(v, id) {
    if (!HIGHLIGHT_RE.test(id)) return false;
    if (id.startsWith("line:")) return Number(id.slice(5)) <= v.code.split("\n").length;
    return true;
  },
};
