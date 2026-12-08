import type { LocalizedText, TraceFrame, TraceValue } from "@chalk/schema";

/**
 * Contract between @chalk/algo (producer, owner: ALGO) and @chalk/viewer (consumer).
 * analyzeTrace turns a raw Trace into per-step views with detected data structures.
 */

export interface Pointer {
  /** Variable name, e.g. "i", "lo", "pivot_idx". */
  name: string;
  index: number;
}

export type Structure = (
  | {
      kind: "array";
      variable: string;
      values: TraceValue[];
      pointers: Pointer[];
      /** Indices compared in this step (read together in a comparison on the current line). */
      compared: number[];
      /** Indices whose values were exchanged since the previous step. */
      swapped: number[];
      /** Indices whose values changed since the previous step. */
      changed: number[];
    }
  | { kind: "matrix"; variable: string; rows: TraceValue[][]; changed: Array<[number, number]> }
  | { kind: "hashmap"; variable: string; entries: Array<[TraceValue, TraceValue]>; changedKeys: TraceValue[] }
  | { kind: "tree"; variable: string; root: TreeNode | null }
  | {
      kind: "graph";
      variable: string;
      nodes: Array<{ id: string; label: string }>;
      edges: Array<{ from: string; to: string; weight?: number }>;
      directed: boolean;
    }
  | { kind: "linkedList"; variable: string; nodes: Array<{ id: string; value: TraceValue }> }
  | { kind: "scalar"; variable: string; value: TraceValue; changed: boolean }
) & { label?: LocalizedText };

export interface TreeNode {
  id: string;
  label: string;
  children: TreeNode[];
}

export interface CallTreeNode {
  frameId: number;
  func: string;
  args: Record<string, TraceValue>;
  /** Set once the frame returned. */
  returnValue?: TraceValue;
  /** First and last trace step that belong to this frame. */
  firstStep: number;
  lastStep: number;
  children: CallTreeNode[];
}

export interface StepView {
  index: number;
  line: number;
  event: "call" | "line" | "return" | "exception";
  structures: Structure[];
  stack: TraceFrame[];
  /** Call tree containing every frame started up to and including this step. */
  callTree: CallTreeNode[];
  /** Variables whose value changed since this frame was last observed. */
  changed: string[];
  /** Highlight ids active in this step (`line:<n>`, `var:<name>`, `var:<name>[i]`, `frame:<id>`). */
  highlights: string[];
  /** Cumulative stdout up to this step. */
  stdout: string;
  annotation?: LocalizedText;
}
