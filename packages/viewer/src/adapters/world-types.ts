import type { WorldShape } from "@chalk/schema";
import type { Frame } from "@chalk/sims";

export type NumericShape = { type: "ball"; r: number } | { type: "box"; width: number; height: number } | { type: "polygon"; points: Array<[number, number]> };

/** `bodies` extension of the world runtime's Frame (CONTRACTS: `{ id, shape, x, y, angle, vx, vy, omega }`). */
export interface BodyState {
  id: string;
  shape: WorldShape | NumericShape;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  omega: number;
}
export type WorldFrame = Frame & { bodies?: BodyState[] };

/** Shape dimensions may still be expressions over params; resolve them with `evaluate`. */
export function resolveShape(shape: WorldShape | NumericShape, evaluate: (v: number | string) => number): NumericShape {
  if (shape.type === "ball") return { type: "ball", r: evaluate(shape.r) };
  if (shape.type === "box") return { type: "box", width: evaluate(shape.width), height: evaluate(shape.height) };
  return { type: "polygon", points: shape.points.map(([x, y]) => [evaluate(x), evaluate(y)] as [number, number]) };
}
