import type { AlgorithmVisual, StructureHint, Trace, TraceValue } from "@chalk/schema";
import { scanSource } from "./source.js";
import { detectStructure, sameValue } from "./structures.js";
import type { CallTreeNode, StepView } from "./types.js";

export function analyzeTrace(
  trace: Trace,
  hints: StructureHint[] = [],
  annotations: AlgorithmVisual["annotations"] = {},
): StepView[] {
  const roots: CallTreeNode[] = [];
  const nodes = new Map<number, CallTreeNode>();
  const previous = new Map<number, Record<string, TraceValue>>();
  const hintsByName = new Map(hints.map((hint) => [hint.variable, hint]));
  const source = scanSource(trace.code);
  let stdout = "";

  return trace.steps.map((step) => {
    for (const frame of step.stack) {
      if (nodes.has(frame.frameId)) continue;
      const node: CallTreeNode = {
        frameId: frame.frameId, func: frame.func, args: frame.args ?? {},
        firstStep: step.i, lastStep: step.i, children: [],
      };
      nodes.set(frame.frameId, node);
      const parent = frame.parentFrameId === null ? undefined : nodes.get(frame.parentFrameId);
      (parent ? parent.children : roots).push(node);
    }
    const current = nodes.get(step.frameId);
    if (current) {
      current.lastStep = step.i;
      if (step.event === "return" && step.returnValue !== undefined) current.returnValue = step.returnValue;
    }

    const prior = previous.get(step.frameId) ?? {};
    const locals = step.locals;
    const visible = (name: string) => hintsByName.get(name)?.as !== "hidden";
    const changed = [...new Set([...Object.keys(locals), ...Object.keys(prior)])]
      .filter((name) => visible(name) && !sameValue(locals[name], prior[name]));
    const fallbackNames = Object.entries(locals).filter(([name]) => visible(name)).flatMap(([name, value]) => {
      if (Number.isInteger(value)) return [name];
      if (value && typeof value === "object" && "$obj" in value) {
        return Object.keys(value.fields).filter((key) => Number.isInteger(value.fields[key])).map((key) => name + "." + key);
      }
      return [];
    });
    const structures = Object.entries(locals).filter(([name]) => visible(name)).map(([name, value]) => {
      const hint = hintsByName.get(name);
      const structure = detectStructure(name, value, prior[name], step, source, hint, fallbackNames);
      if (hint?.label) structure.label = hint.label;
      return structure;
    });

    const highlights = new Set([
      `line:${step.line}`, `frame:${step.frameId}`, ...changed.map((name) => `var:${name}`),
    ]);
    for (const structure of structures) {
      if (structure.kind !== "array") continue;
      for (const index of [...structure.compared, ...structure.swapped]) {
        highlights.add(`var:${structure.variable}[${index}]`);
      }
    }
    if (step.stdout) {
      stdout += step.stdout;
      highlights.add("stdout");
    }
    if (step.event === "return") previous.delete(step.frameId);
    else previous.set(step.frameId, locals);
    const annotation = annotations[String(step.i)];
    return {
      index: step.i, line: step.line, event: step.event, structures, stack: step.stack,
      callTree: structuredClone(roots), changed, highlights: [...highlights], stdout,
      ...(annotation ? { annotation } : {}),
    };
  });
}
