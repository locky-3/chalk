/** Deterministic layouts for the algorithm structure views (tree, call tree, graph). */

export interface LayoutNode {
  id: string;
  label: string;
  /** Secondary line, e.g. the value a call returned. */
  sub?: string | undefined;
  children: LayoutNode[];
}

export interface PlacedNode {
  id: string;
  label: string;
  sub?: string | undefined;
  x: number;
  y: number;
  depth: number;
}

export interface TreeLayout {
  nodes: PlacedNode[];
  edges: Array<{ from: string; to: string }>;
  width: number;
  height: number;
}

/**
 * Tidy-ish tree layout: leaves get consecutive slots, parents sit above the mean of their children.
 * `gapX`/`gapY` are node spacing in px; the result is padded by `pad`.
 */
export function layoutTree(roots: LayoutNode[], opts: { gapX?: number; gapY?: number; pad?: number } = {}): TreeLayout {
  const gapX = opts.gapX ?? 46;
  const gapY = opts.gapY ?? 56;
  const pad = opts.pad ?? 26;
  const nodes: PlacedNode[] = [];
  const edges: TreeLayout["edges"] = [];
  let slot = 0;
  let maxDepth = 0;

  const place = (n: LayoutNode, depth: number): number => {
    maxDepth = Math.max(maxDepth, depth);
    let x: number;
    if (n.children.length === 0) x = slot++;
    else {
      const xs = n.children.map((c) => {
        const cx = place(c, depth + 1);
        edges.push({ from: n.id, to: c.id });
        return cx;
      });
      x = (xs[0]! + xs[xs.length - 1]!) / 2;
    }
    nodes.push({ id: n.id, label: n.label, sub: n.sub, x, y: depth, depth });
    return x;
  };
  for (const r of roots) place(r, 0);

  const placed = nodes.map((n) => ({ ...n, x: pad + n.x * gapX, y: pad + n.y * gapY }));
  return { nodes: placed, edges, width: pad * 2 + Math.max(0, slot - 1) * gapX, height: pad * 2 + maxDepth * gapY + (nodes.some((n) => n.sub) ? 12 : 0) };
}

export interface GraphLayout {
  nodes: Array<{ id: string; label: string; x: number; y: number }>;
  size: number;
}

/** Nodes on a circle, in input order (deterministic). */
export function layoutCircle(nodes: Array<{ id: string; label: string }>, size = 240): GraphLayout {
  const n = nodes.length;
  const c = size / 2;
  const r = n <= 1 ? 0 : size / 2 - 28;
  return {
    size,
    nodes: nodes.map((node, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n);
      return { ...node, x: c + r * Math.cos(a), y: c + r * Math.sin(a) };
    }),
  };
}

export function countNodes(roots: Array<{ children: unknown[] }>): number {
  let n = 0;
  const walk = (x: { children: unknown[] }) => {
    n++;
    (x.children as Array<{ children: unknown[] }>).forEach(walk);
  };
  roots.forEach(walk);
  return n;
}
