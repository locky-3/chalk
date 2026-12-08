import type { NumOrExpr, Params, WorldShape } from "@chalk/schema";
import { evalNumOrExpr } from "../expr.js";

type Point = [number, number];
type Triangle = [Point, Point, Point];
export type Shape =
  | { type: "ball"; r: number }
  | { type: "box"; width: number; height: number }
  | { type: "polygon"; points: Point[] };

export function resolveShape(shape: WorldShape, params: Params): Shape {
  const numeric = (src: NumOrExpr) => {
    const value = evalNumOrExpr(src, params);
    if (!Number.isFinite(Math.fround(value))) throw new Error("Shape coordinates must be finite");
    return Math.fround(value);
  };
  const size = (src: NumOrExpr) => {
    const value = numeric(src);
    if (value <= 0) throw new Error("Shape dimensions must be positive");
    return value;
  };
  switch (shape.type) {
    case "ball": return { type: "ball", r: size(shape.r) };
    case "box": return { type: "box", width: size(shape.width), height: size(shape.height) };
    case "polygon": return { type: "polygon", points: shape.points.map(([x, y]) => [numeric(x), numeric(y)]) };
  }
}

export function cross(a: Point, b: Point, c: Point) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function intersects(a: Point, b: Point, c: Point, d: Point) {
  const overlaps = (axis: 0 | 1) => Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis]))
    <= Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis]));
  return overlaps(0) && overlaps(1) && cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0;
}

/** Returns null for a convex polygon, otherwise a partition into convex triangles. */
export function partition(points: Point[]): Triangle[] | null {
  const count = points.length;
  for (let i = 0; i < count; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % count]!;
    if (a[0] === b[0] && a[1] === b[1]) throw new Error("Polygon vertices must be distinct");
    for (let j = i + 2; j < count; j++) {
      if ((j + 1) % count === i) continue;
      if (intersects(a, b, points[j]!, points[(j + 1) % count]!)) throw new Error("Polygon edges must not intersect");
    }
  }
  const signedArea = points.reduce((sum, p, i) => sum + cross(points[0]!, p, points[(i + 1) % count]!), 0);
  if (!signedArea) throw new Error("Polygon area must be positive");
  const vertices = signedArea > 0 ? [...points] : [...points].reverse();
  const turn = (i: number) => {
    const n = vertices.length;
    return cross(vertices[(i + n - 1) % n]!, vertices[i]!, vertices[(i + 1) % n]!);
  };
  if (vertices.every((_, i) => turn(i) >= 0)) return null;
  const triangles: Triangle[] = [];
  while (vertices.length > 3) {
    const n = vertices.length;
    const ear = vertices.findIndex((b, i) => {
      if (turn(i) <= 0) return false;
      const a = vertices[(i + n - 1) % n]!;
      const c = vertices[(i + 1) % n]!;
      return !vertices.some((p) => p !== a && p !== b && p !== c
        && cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0);
    });
    if (ear < 0) throw new Error("Cannot partition polygon");
    triangles.push([vertices[(ear + n - 1) % n]!, vertices[ear]!, vertices[(ear + 1) % n]!]);
    vertices.splice(ear, 1);
  }
  const [a, b, c] = vertices as Triangle;
  if (cross(a, b, c) > 0) triangles.push([a, b, c]);
  return triangles;
}
