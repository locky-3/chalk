import { z } from "zod";
import { Color, Expr, Id, LocalizedText } from "./common.js";

/**
 * Shared scene layer used by `ode` and `world` visuals (and as an overlay for `world`).
 * Every numeric field is an Expr evaluated each frame over the scope:
 *   t, every param, every state variable (ode), every derived quantity,
 *   and for `world`: `<bodyId>_x`, `_y`, `_vx`, `_vy`, `_angle`, `_omega`.
 * Coordinates are world units (y axis points up). Angles in radians.
 */
const Base = {
  id: Id,
  label: LocalizedText.optional(),
  color: Color.optional(),
  /** Hide the primitive while this expression evaluates to 0/false. */
  visibleWhen: Expr.optional(),
};

export const CirclePrimitive = z.strictObject({
  ...Base,
  type: z.literal("circle"),
  x: Expr,
  y: Expr,
  r: Expr,
  fill: z.boolean().optional(),
});

/** Rectangle centred at (x, y), rotated by `angle` (radians, CCW). */
export const RectPrimitive = z.strictObject({
  ...Base,
  type: z.literal("rect"),
  x: Expr,
  y: Expr,
  width: Expr,
  height: Expr,
  angle: Expr.optional(),
  fill: z.boolean().optional(),
});

export const LinePrimitive = z.strictObject({
  ...Base,
  type: z.literal("line"),
  x1: Expr,
  y1: Expr,
  x2: Expr,
  y2: Expr,
  dashed: z.boolean().optional(),
  width: z.number().positive().optional(),
});

/** Closed polygon, e.g. an inclined plane. */
export const PolygonPrimitive = z.strictObject({
  ...Base,
  type: z.literal("polygon"),
  points: z.array(z.tuple([Expr, Expr])).min(3),
  fill: z.boolean().optional(),
});

/** Arrow from (x, y) to (x + scale*dx, y + scale*dy). Used for forces and velocities. */
export const VectorPrimitive = z.strictObject({
  ...Base,
  type: z.literal("vector"),
  x: Expr,
  y: Expr,
  dx: Expr,
  dy: Expr,
  scale: z.number().optional(),
});

/** Path traced by (x, y) over time. */
export const TrailPrimitive = z.strictObject({
  ...Base,
  type: z.literal("trail"),
  x: Expr,
  y: Expr,
  maxPoints: z.number().int().positive().max(20000).optional(),
});

export const SpringPrimitive = z.strictObject({
  ...Base,
  type: z.literal("spring"),
  x1: Expr,
  y1: Expr,
  x2: Expr,
  y2: Expr,
  coils: z.number().int().positive().max(100).optional(),
  width: z.number().positive().optional(),
});

/** Circular arc centred at (x, y) from angle `from` to `to` (radians, CCW). Angle markers. */
export const ArcPrimitive = z.strictObject({
  ...Base,
  type: z.literal("arc"),
  x: Expr,
  y: Expr,
  r: Expr,
  from: Expr,
  to: Expr,
});

/**
 * Text placed at (x, y). If `value` is set, it is evaluated and formatted with
 * formatNumber(locale) and appended (with `unit`). `text` may contain `{value}` to position it.
 */
export const LabelPrimitive = z.strictObject({
  ...Base,
  type: z.literal("label"),
  x: Expr,
  y: Expr,
  text: LocalizedText.optional(),
  value: Expr.optional(),
  unit: z.string().max(32).optional(),
  digits: z.number().int().min(0).max(10).optional(),
});

/** An axis line with ticks along x or y, crossing the other axis at `at` (default 0). */
export const AxisPrimitive = z.strictObject({
  ...Base,
  type: z.literal("axis"),
  direction: z.enum(["x", "y"]),
  at: z.number().optional(),
  unit: z.string().max(32).optional(),
  ticks: z.number().positive().optional(),
});

/** A time-series chart shown in a side panel (not in world coordinates). */
export const PlotVsTimePrimitive = z.strictObject({
  ...Base,
  type: z.literal("plotVsTime"),
  series: z
    .array(
      z.strictObject({
        id: Id,
        expr: Expr,
        label: LocalizedText,
        color: Color.optional(),
      }),
    )
    .min(1),
  yLabel: LocalizedText.optional(),
  yUnit: z.string().max(32).optional(),
  /** Visible time window in seconds; default: whole simulation. */
  window: z.number().positive().optional(),
});

export const ScenePrimitive = z
  .discriminatedUnion("type", [
    CirclePrimitive,
    RectPrimitive,
    LinePrimitive,
    PolygonPrimitive,
    VectorPrimitive,
    TrailPrimitive,
    SpringPrimitive,
    ArcPrimitive,
    LabelPrimitive,
    AxisPrimitive,
    PlotVsTimePrimitive,
  ])
  .meta({ id: "ScenePrimitive" });
export type ScenePrimitive = z.infer<typeof ScenePrimitive>;
export type ScenePrimitiveType = ScenePrimitive["type"];

export const Viewport = z
  .strictObject({
    xMin: z.number(),
    xMax: z.number(),
    yMin: z.number(),
    yMax: z.number(),
  })
  .refine((v) => v.xMin < v.xMax && v.yMin < v.yMax, { message: "Viewport min must be < max" })
  .meta({ id: "Viewport" });
export type Viewport = z.infer<typeof Viewport>;

export const AxisTitles = z.strictObject({
  x: z.strictObject({ label: LocalizedText, unit: z.string().max(32).optional() }).optional(),
  y: z.strictObject({ label: LocalizedText, unit: z.string().max(32).optional() }).optional(),
});

export const Scene = z
  .strictObject({
    viewport: Viewport,
    /** Keep 1:1 aspect ratio between x and y units (default true). */
    equalAspect: z.boolean().optional(),
    grid: z.boolean().optional(),
    axes: AxisTitles.optional(),
    primitives: z.array(ScenePrimitive),
  })
  .meta({ id: "Scene" });
export type Scene = z.infer<typeof Scene>;
