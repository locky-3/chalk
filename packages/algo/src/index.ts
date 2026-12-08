import type {
  AlgorithmVisual,
  StaticEngine,
  StructureHint,
  Trace,
  TraceValue,
  ValidationIssue,
} from "@chalk/schema";
import type { CallTreeNode, StepView, Structure } from "./types.js";

export * from "./types.js";

/**
 * PHASE-0 PLACEHOLDER (owner: ALGO replaces the internals, keeps the signature).
 * Lists become arrays (int locals that are valid indices become pointers), the rest scalars.
 */
export function analyzeTrace(trace: Trace, hints: StructureHint[] = [], annotations: AlgorithmVisual["annotations"] = {}): StepView[] {
  const roots: CallTreeNode[] = [];
  const nodes = new Map<number, CallTreeNode>();
  let stdout = "";
  let prev: Record<string, TraceValue> = {};
  return trace.steps.map((step) => {
    for (const fr of step.stack) {
      if (!nodes.has(fr.frameId)) {
        const n: CallTreeNode = { frameId: fr.frameId, func: fr.func, args: fr.args ?? {}, firstStep: step.i, lastStep: step.i, children: [] };
        nodes.set(fr.frameId, n);
        const parent = fr.parentFrameId === null ? undefined : nodes.get(fr.parentFrameId);
        (parent ? parent.children : roots).push(n);
      }
    }
    const cur = nodes.get(step.frameId);
    if (cur) {
      cur.lastStep = step.i;
      if (step.event === "return" && step.returnValue !== undefined) cur.returnValue = step.returnValue;
    }
    stdout += step.stdout ?? "";
    const changed = Object.keys(step.locals).filter((k) => JSON.stringify(step.locals[k]) !== JSON.stringify(prev[k]));
    const hidden = new Set(hints.filter((h) => h.as === "hidden").map((h) => h.variable));
    const ints = Object.entries(step.locals).filter((e): e is [string, number] => Number.isInteger(e[1]));
    const structures: Structure[] = Object.entries(step.locals)
      .filter(([k]) => !hidden.has(k))
      .map(([k, v]): Structure => {
        if (Array.isArray(v)) {
          const pointers = ints.filter(([, i]) => i >= 0 && i < v.length).map(([name, index]) => ({ name, index }));
          const old = prev[k];
          const changedIdx = Array.isArray(old) ? v.flatMap((x, i) => (JSON.stringify(x) !== JSON.stringify(old[i]) ? [i] : [])) : [];
          return { kind: "array", variable: k, values: v, pointers, compared: [], swapped: [], changed: changedIdx };
        }
        return { kind: "scalar", variable: k, value: v, changed: changed.includes(k) };
      });
    prev = step.locals;
    const view: StepView = {
      index: step.i,
      line: step.line,
      event: step.event,
      structures,
      stack: step.stack,
      callTree: structuredClone(roots),
      changed,
      highlights: [`line:${step.line}`, `frame:${step.frameId}`, ...changed.map((c) => `var:${c}`)],
      stdout,
    };
    const ann = annotations[String(step.i)];
    if (ann) view.annotation = ann;
    return view;
  });
}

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
