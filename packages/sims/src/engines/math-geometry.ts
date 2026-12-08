export type Point = [number, number];
type CurvePoint = Point | [number, number, number];
type Viewport = { xMin: number; xMax: number; yMin: number; yMax: number };
export type Rule = "left" | "right" | "midpoint" | "trapezoid";
export const RIEMANN_RULES = new Set<Rule>(["left", "right", "midpoint", "trapezoid"]);

export function slope(f: (x: number) => number, x: number) {
  const h = Math.cbrt(Number.EPSILON) * Math.max(1, Math.abs(x));
  return (f(x + h) - f(x - h)) / (2 * h);
}

export function integral(f: (x: number) => number, a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  if (a === b) return 0;
  const sum = (width: number, l: number, m: number, r: number) => width * (l + 4 * m + r) / 6;
  function refine(lo: number, hi: number, l: number, m: number, r: number, full: number, tolerance: number, depth: number): number {
    const mid = (lo + hi) / 2;
    const lm = f((lo + mid) / 2);
    const rm = f((mid + hi) / 2);
    const left = sum(mid - lo, l, lm, m);
    const right = sum(hi - mid, m, rm, r);
    const delta = left + right - full;
    if (!Number.isFinite(delta)) return NaN;
    if (Math.abs(delta) <= 15 * tolerance || !depth) return left + right + delta / 15;
    return refine(lo, mid, l, lm, m, left, tolerance / 2, depth - 1)
      + refine(mid, hi, m, rm, r, right, tolerance / 2, depth - 1);
  }
  // Seed several intervals to avoid missing variation when the endpoints and midpoint agree.
  let previous = f(a);
  let result = 0;
  for (let i = 0; i < 16; i++) {
    const lo = a + (b - a) * (i / 16);
    const hi = a + (b - a) * ((i + 1) / 16);
    const mid = f((lo + hi) / 2);
    const end = f(hi);
    const full = sum(hi - lo, previous, mid, end);
    result += refine(lo, hi, previous, mid, end, full, 1e-9 * Math.max(1 / 16, Math.abs(full)), 12);
    previous = end;
  }
  return result;
}

export function riemannBands(f: (x: number) => number, a: number, b: number, n: number, rule: Rule) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isInteger(n) || n < 1 || n > 10_000) return [];
  const width = (b - a) / n;
  return Array.from({ length: n }, (_, i) => {
    const x = a + i * width;
    if (rule === "trapezoid") return { x, width, left: f(x), right: f(x + width) };
    const at = rule === "midpoint" ? x + width / 2 : rule === "right" ? x + width : x;
    const height = f(at);
    return { x, width, left: height, right: height };
  });
}

export function sumBands(bands: ReturnType<typeof riemannBands>) {
  return bands.length ? bands.reduce((sum, { width, left, right }) => sum + width * (left + right) / 2, 0) : NaN;
}

export const range = (a: number, b: number, cells: number) =>
  Array.from({ length: cells + 1 }, (_, i) => a + (b - a) * i / cells);

/** Sample to a viewport-relative tolerance, leaving gaps where a refinement cannot resolve a jump. */
export function sampleCurve<P extends CurvePoint>(
  f: (u: number) => P, a: number, b: number, scales: readonly number[],
): P[][] {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return [];
  const lines: P[][] = [];
  let line: P[] = [];
  const split = () => {
    if (line.length >= 2) lines.push(line);
    line = [];
  };
  function visit(u0: number, p0: P, u1: number, p1: P, depth: number) {
    const mid = (u0 + u1) / 2;
    const pm = f(mid);
    const valid = [p0, pm, p1].map((p) => p.every(Number.isFinite));
    const error = Math.max(...pm.map((n, i) => Math.abs(n - (p0[i]! + p1[i]!) / 2) / scales[i]!));
    if (valid.every(Boolean) && error <= 1 / 1500) {
      if (!line.length) line.push(p0);
      line.push(p1);
    } else if (depth && (valid.some(Boolean) || depth >= 7)) {
      visit(u0, p0, mid, pm, depth - 1);
      visit(mid, pm, u1, p1, depth - 1);
    } else {
      split();
    }
  }
  const seeds = range(a, b, 64);
  let previous = f(a);
  for (let i = 1; i < seeds.length; i++) {
    const end = f(seeds[i]!);
    visit(seeds[i - 1]!, previous, seeds[i]!, end, 8);
    previous = end;
  }
  split();
  return lines;
}

interface Vertex { point: Point; adjacent: number[] }

export function marchingSquares(f: (x: number, y: number) => number, viewport: Viewport): Point[][] {
  const xs = range(viewport.xMin, viewport.xMax, 80);
  const ys = range(viewport.yMin, viewport.yMax, 80);
  const field = ys.map((y) => xs.map((x) => f(x, y)));
  const vertices = new Map<string, number>();
  const graph: Vertex[] = [];
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < xs.length - 1; i++) {
      const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as Point[];
      const values = corners.map(([x, y]) => field[y]![x]!);
      if (!values.every(Number.isFinite)) continue;
      const edges: number[] = [];
      for (let edge = 0; edge < 4; edge++) {
        const next = (edge + 1) % 4;
        const a = values[edge]!, b = values[next]!;
        if ((a >= 0) === (b >= 0)) continue;
        const c = corners[edge]!, d = corners[next]!;
        const amount = a / (a - b);
        const key = amount === 0 ? c.join(",") : amount === 1 ? d.join(",") : [c.join(","), d.join(",")].sort().join(":");
        let index = vertices.get(key);
        if (index === undefined) {
          index = graph.length;
          vertices.set(key, index);
          const x = xs[c[0]]!, y = ys[c[1]]!;
          graph.push({ point: [x + amount * (xs[d[0]]! - x), y + amount * (ys[d[1]]! - y)], adjacent: [] });
        }
        edges.push(index);
      }
      const link = (a: number, b: number) => {
        if (a === b || graph[a]!.adjacent.includes(b)) return;
        graph[a]!.adjacent.push(b);
        graph[b]!.adjacent.push(a);
      };
      if (edges.length === 2) link(edges[0]!, edges[1]!);
      if (edges.length === 4) {
        const center = f((xs[i]! + xs[i + 1]!) / 2, (ys[j]! + ys[j + 1]!) / 2);
        const pair = (center >= 0) === (values[0]! >= 0) ? 1 : 3;
        link(edges[0]!, edges[pair]!);
        link(edges[2]!, edges[4 - pair]!);
      }
    }
  }

  const lines: Point[][] = [];
  const trace = (start: number) => {
    let index = start;
    const points = [graph[index]!.point];
    while (graph[index]!.adjacent.length) {
      const next = graph[index]!.adjacent.pop()!;
      const incoming = graph[next]!.adjacent;
      incoming.splice(incoming.indexOf(index), 1);
      points.push(graph[next]!.point);
      index = next;
      if (index === start) break;
    }
    if (points.length > 1) lines.push(points);
  };
  graph.forEach((v, i) => { if (v.adjacent.length === 1) trace(i); });
  graph.forEach((v, i) => { while (v.adjacent.length) trace(i); });
  return lines;
}
