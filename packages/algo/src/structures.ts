import type { StructureHint, TraceStep, TraceValue } from "@chalk/schema";
import { integerAt, type scanSource } from "./source.js";
import type { Structure, TreeNode } from "./types.js";

export function sameValue(a: TraceValue | undefined, b: TraceValue | undefined): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function seq(value: TraceValue | undefined): TraceValue[] | undefined {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && "$tuple" in value) return value.$tuple;
}

function entries(value: TraceValue | undefined): [TraceValue, TraceValue][] | undefined {
  if (value && typeof value === "object" && "$dict" in value) return value.$dict;
}

function fields(value: TraceValue | undefined): Record<string, TraceValue> | undefined {
  if (value && typeof value === "object" && "$obj" in value) return value.fields;
}

function rowsOf(value: TraceValue | undefined): TraceValue[][] | undefined {
  const items = seq(value);
  if (!items) return;
  const rows = items.map(seq);
  if (rows.every((row): row is TraceValue[] => row !== undefined)) return rows;
}

function text(value: TraceValue): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

function tree(value: TraceValue, id = "0"): TreeNode | null {
  if (value === null) return null;
  const items = seq(value);
  const attrs = fields(value);
  const childValues = attrs
    ? (seq(attrs.children) ?? [attrs.left, attrs.right])
    : (items?.slice(1) ?? []);
  const label = attrs
    ? (attrs.value ?? attrs.val ?? attrs.key ?? attrs.label ?? (value as { $obj: string }).$obj)
    : (items?.[0] ?? value);
  const children = childValues.flatMap((child, index) => {
    const node = child === undefined ? null : tree(child, id + "." + index);
    return node ? [node] : [];
  });
  return { id, label: text(label), children };
}

function linkedList(value: TraceValue): Extract<Structure, { kind: "linkedList" }>["nodes"] {
  const nodes = [];
  let current = value;
  for (let attrs = fields(current); attrs; attrs = fields(current)) {
    nodes.push({ id: String(nodes.length), value: attrs.value ?? attrs.val ?? attrs.data ?? current });
    current = attrs.next ?? null;
  }
  return nodes;
}

type NodeKey = string | number;
function isNodeKey(value: TraceValue): value is NodeKey {
  return typeof value === "string" || (typeof value === "number" && Number.isInteger(value));
}

function graph(variable: string, value: TraceValue, hinted: boolean): Structure | undefined {
  const rows = rowsOf(value);
  const adjacency = entries(value) ?? rows?.map((row, i): [TraceValue, TraceValue] => [i, row]);
  if (!adjacency?.length) {
    if (hinted && (adjacency || value === null)) return { kind: "graph", variable, nodes: [], edges: [], directed: false };
    return;
  }
  const neighbors = new Map<NodeKey, NodeKey[]>();
  let hasEdges = false;
  for (const [key, list] of adjacency) {
    const row = seq(list);
    if (!isNodeKey(key) || !row?.every(isNodeKey)) return;
    if (rows && !hinted && row.some((k) => typeof k !== "number" || k < 0 || k >= rows.length)) return;
    neighbors.set(key, row);
    hasEdges ||= row.length > 0;
  }
  if (!hasEdges && !hinted) return;
  const keys = new Set([...neighbors.keys(), ...[...neighbors.values()].flat()]);
  const labels = new Map<string, number>();
  for (const key of keys) labels.set(String(key), (labels.get(String(key)) ?? 0) + 1);
  // Preserve ordinary string ids and disambiguate graphs containing both 1 and "1".
  const collisions = labels.size !== keys.size;
  const id = (key: NodeKey) => collisions ? JSON.stringify(key) : String(key);
  const directed = [...neighbors].some(([key, row]) => row.some((to) => !neighbors.get(to)?.includes(key)));
  const seen = new Set<string>();
  const edges = [...neighbors].flatMap(([key, row]) => row.flatMap((to) => {
    const from = id(key);
    const target = id(to);
    const edgeKey = JSON.stringify(directed ? [from, target] : [from, target].sort());
    if (seen.has(edgeKey)) return [];
    seen.add(edgeKey);
    return [{ from, to: target }];
  }));
  return { kind: "graph", variable, nodes: [...keys].map((key) => ({ id: id(key), label: String(key) })), edges, directed };
}

type Source = ReturnType<typeof scanSource>;

function arrayView(variable: string, values: TraceValue[], previous: TraceValue[] | undefined, step: TraceStep,
  source: Source, hint: StructureHint | undefined, fallbackNames: string[]): Structure {
  const resolve = ({ name, offset }: { name: string; offset: number }) => {
    const value = integerAt(step.locals, name);
    if (value === undefined) return;
    const raw = value + offset;
    const index = raw < 0 ? raw + values.length : raw;
    if (index >= 0 && index < values.length) return index;
  };
  const names = hint?.pointers;
  const indexed = source.pointers.get(variable);
  const expressions = names
    ? names.map((name) => ({ name, offset: 0 }))
    : (indexed ?? fallbackNames.map((name) => ({ name, offset: 0 })));
  const used = new Set<string>();
  const pointers = expressions.flatMap((expression) => {
    const index = resolve(expression);
    if (index === undefined) return [];
    const key = JSON.stringify([expression.name, index]);
    if (used.has(key)) return [];
    used.add(key);
    return [{ name: expression.name, index }];
  });
  const compared = new Set<number>();
  if (step.event === "line") {
    for (const pair of source.comparisons[step.line - 1] ?? []) {
      if (pair.variable !== variable) continue;
      const [a, b] = pair.indices.map(resolve);
      if (a !== undefined && b !== undefined) {
        compared.add(a);
        compared.add(b);
      }
    }
  }

  const changed = previous ? values.flatMap((value, i) => sameValue(value, previous[i]) ? [] : [i]) : [];
  const swapped = new Set<number>();
  if (previous) {
    for (const [index, a] of changed.entries()) {
      for (const b of changed.slice(index + 1)) {
        if (sameValue(previous[a], values[b]) && sameValue(previous[b], values[a])) {
          swapped.add(a);
          swapped.add(b);
        }
      }
    }
  }
  return { kind: "array", variable, values, pointers, compared: [...compared], swapped: [...swapped].sort((a, b) => a - b), changed };
}

export function detectStructure(variable: string, value: TraceValue, previous: TraceValue | undefined,
  step: TraceStep, source: Source, hint: StructureHint | undefined, fallbackNames: string[]): Structure {
  const as = hint?.as;
  const items = seq(value);
  const rows = rowsOf(value);
  const map = entries(value);
  const attrs = fields(value);
  const graphName = /^(graph|adj|adjacency|adjacency_list|edges|neighbors)$/i.test(variable);
  const rectangular = rows && rows.every((row) => row.length === rows[0]?.length);

  if (as === "tree" || (!as && attrs && ["left", "right", "children"].some((key) => Object.hasOwn(attrs, key)))) {
    return { kind: "tree", variable, root: tree(value) };
  }
  if (as === "linkedList" || (!as && attrs && Object.hasOwn(attrs, "next"))) {
    return { kind: "linkedList", variable, nodes: linkedList(value) };
  }
  if (as === "graph" || (!as && (map || (rows && (graphName || !rectangular))))) {
    const detected = graph(variable, value, as === "graph" || graphName);
    if (detected) return detected;
  }
  if (rows && (as === "matrix" || (!as && rectangular && rows.length))) {
    const old = rowsOf(previous);
    const changed: [number, number][] = old
      ? rows.flatMap((row, i) => row.flatMap((cell, j): [number, number][] => sameValue(cell, old[i]?.[j]) ? [] : [[i, j]]))
      : [];
    return { kind: "matrix", variable, rows, changed };
  }
  if (map && (!as || as === "hashmap")) {
    const old = entries(previous);
    const before = new Map(old?.map(([key, item]) => [JSON.stringify(key), item]));
    const after = new Set(map.map(([key]) => JSON.stringify(key)));
    const changedKeys = old ? [
      ...map.filter(([key, item]) => !sameValue(before.get(JSON.stringify(key)), item)).map(([key]) => key),
      ...old.filter(([key]) => !after.has(JSON.stringify(key))).map(([key]) => key),
    ] : [];
    return { kind: "hashmap", variable, entries: map, changedKeys };
  }
  if (items && (!as || as === "array")) return arrayView(variable, items, seq(previous), step, source, hint, fallbackNames);
  return { kind: "scalar", variable, value, changed: !sameValue(value, previous) };
}
