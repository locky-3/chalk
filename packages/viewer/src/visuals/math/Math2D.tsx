import type { ReactNode } from "react";
import { Coordinates, Line, Mafs, MovablePoint, Point, Polygon, Polyline, Text, Vector } from "mafs";
import "mafs/core.css";
import type { MathVisual } from "@chalk/schema";
import type { MathFrame, MathPrimitiveFrame } from "../../adapters/math-types";
import { cssColor } from "../../lib/colors";
import { highlightClass, type HighlightState } from "../../lib/highlight";
import { useUi, type Ui } from "../../lib/ui";

interface Props {
  visual: MathVisual;
  frame: MathFrame;
  hl: HighlightState;
  height: number;
  equal: boolean;
  stepX: number;
  stepY: number;
  params: Record<string, number>;
  onParam: (name: string, value: number) => void;
  locked: boolean;
}

const DEFAULTS: Record<string, string> = {
  function: "primary",
  parametric: "secondary",
  implicit: "info",
  vectorField: "muted",
  point: "accent",
  segment: "muted",
  vector: "accent",
  tangent: "accent",
  secant: "secondary",
  areaUnder: "primary",
  riemann: "info",
  label: "primary",
};

export function Math2D({ visual, frame, hl, height, equal, stepX, stepY, params, onParam, locked }: Props) {
  const ui = useUi();
  const vp = visual.viewport;

  return (
    <Mafs width="auto" height={height} pan={false} zoom={false} viewBox={{ x: [vp.xMin, vp.xMax], y: [vp.yMin, vp.yMax], padding: 0 }} preserveAspectRatio={equal ? "contain" : false}>
      <Coordinates.Cartesian
        subdivisions={false}
        xAxis={{ lines: stepX, labels: (n) => ui.num(n, { digits: 2 }) }}
        yAxis={{ lines: stepY, labels: (n) => ui.num(n, { digits: 2 }) }}
      />
      {visual.axes?.x && (
        <Text x={vp.xMax - (vp.xMax - vp.xMin) * 0.01} y={0} attach="ne" size={12} svgTextProps={{ className: "axis-title" }}>
          {axisTitle(ui, visual.axes.x)}
        </Text>
      )}
      {visual.axes?.y && (
        <Text x={0} y={vp.yMax - (vp.yMax - vp.yMin) * 0.01} attach="se" size={12} svgTextProps={{ className: "axis-title" }}>
          {axisTitle(ui, visual.axes.y)}
        </Text>
      )}
      {frame.primitives.map((fp, i) =>
        fp.visible ? (
          <g key={fp.source.id} className={`prim prim-${fp.source.type} ${highlightClass(hl, fp.source.id)}`} data-id={fp.source.id} data-type={fp.source.type}>
            <PrimitiveMath fp={fp} index={i} ui={ui} visual={visual} params={params} onParam={onParam} locked={locked} />
          </g>
        ) : null,
      )}
    </Mafs>
  );
}

function axisTitle(ui: Ui, a: { label: Parameters<Ui["pick"]>[0]; unit?: string | undefined }): string {
  const label = ui.pick(a.label).text;
  return a.unit ? `${label} (${a.unit})` : label;
}

const finite = (...n: number[]) => n.every(Number.isFinite);

function PrimitiveMath({ fp, index, ui, visual, params, onParam, locked }: { fp: MathPrimitiveFrame; index: number; ui: Ui; visual: MathVisual; params: Record<string, number>; onParam: Props["onParam"]; locked: boolean }): ReactNode {
  const p = fp.source;
  const v = fp.values;
  const color = cssColor(p.color, DEFAULTS[p.type] ?? ["primary", "secondary", "accent"][index % 3]!);
  void params;

  switch (p.type) {
    case "function":
    case "parametric":
    case "implicit":
      return (
        <>
          {(fp.polylines ?? []).map((pts, k) => (
            <Polyline key={k} points={pts} color={color} weight={p.type === "implicit" ? 2 : 2.6} />
          ))}
        </>
      );
    case "vectorField": {
      const arrows = fp.arrows ?? [];
      const maxMag = arrows.reduce((m, a) => Math.max(m, Math.hypot(a.dx, a.dy)), 0) || 1;
      const cell = p.step ?? (visual.viewport.xMax - visual.viewport.xMin) / 18;
      return (
        <>
          {arrows.map((a, k) => {
            const mag = Math.hypot(a.dx, a.dy);
            if (!mag) return null;
            const len = cell * 0.8;
            const tail: [number, number] = [a.x - (a.dx / mag) * (len / 2), a.y - (a.dy / mag) * (len / 2)];
            const tip: [number, number] = [a.x + (a.dx / mag) * (len / 2), a.y + (a.dy / mag) * (len / 2)];
            return <Vector key={k} tail={tail} tip={tip} color={color} weight={1.4} opacity={0.35 + 0.65 * (mag / maxMag)} />;
          })}
        </>
      );
    }
    case "point": {
      if (!finite(v.x!, v.y!)) return null;
      const drag = p.drag;
      if (drag && !locked) {
        const xc = visual.controls.find((c) => c.param === drag.xParam);
        const yc = visual.controls.find((c) => c.param === drag.yParam);
        return (
          <MovablePoint
            point={[v.x!, v.y!]}
            color={color}
            onMove={([x, y]) => {
              if (drag.xParam) onParam(drag.xParam, clamp(x, xc?.min, xc?.max));
              if (drag.yParam) onParam(drag.yParam, clamp(y, yc?.min, yc?.max));
            }}
            {...(drag.xParam && !drag.yParam ? { constrain: ([x]: [number, number]): [number, number] => [x, v.y!] } : {})}
            {...(!drag.xParam && drag.yParam ? { constrain: (): [number, number] => [v.x!, v.y!] } : {})}
          />
        );
      }
      return <Point x={v.x!} y={v.y!} color={color} />;
    }
    case "segment":
      return finite(v.x1!, v.y1!, v.x2!, v.y2!) ? <Line.Segment point1={[v.x1!, v.y1!]} point2={[v.x2!, v.y2!]} color={color} weight={2.4} style={p.dashed ? "dashed" : "solid"} /> : null;
    case "vector":
      return finite(v.x!, v.y!, v.dx!, v.dy!) ? <Vector tail={[v.x!, v.y!]} tip={[v.x! + v.dx!, v.y! + v.dy!]} color={color} weight={2.6} /> : null;
    case "tangent":
      return finite(v.x1!, v.y1!, v.x2!, v.y2!) ? (
        <>
          <Line.Segment point1={[v.x1!, v.y1!]} point2={[v.x2!, v.y2!]} color={color} weight={2.4} />
          {finite(v.x0!, v.y0!) && <Point x={v.x0!} y={v.y0!} color={color} />}
        </>
      ) : null;
    case "secant":
      return finite(v.x1!, v.y1!, v.x2!, v.y2!) && (v.x1 !== v.x2 || v.y1 !== v.y2) ? (
        <>
          <Line.ThroughPoints point1={[v.x1!, v.y1!]} point2={[v.x2!, v.y2!]} color={color} weight={2.2} style="dashed" />
          <Point x={v.x1!} y={v.y1!} color={color} />
          <Point x={v.x2!} y={v.y2!} color={color} />
        </>
      ) : null;
    case "areaUnder":
      return fp.polygon && fp.polygon.length > 2 ? <Polygon points={fp.polygon} color={color} fillOpacity={0.28} weight={1} strokeOpacity={0.6} /> : null;
    case "riemann":
      return (
        <>
          {(fp.rects ?? []).map((r, k) => (
            <Polygon key={k} points={[[r.x, r.y], [r.x + r.width, r.y], [r.x + r.width, r.y + r.height], [r.x, r.y + r.height]]} color={color} fillOpacity={0.3} weight={1.2} strokeOpacity={0.8} />
          ))}
          {(fp.polygons ?? []).map((poly, k) => (
            <Polygon key={`t${k}`} points={poly} color={color} fillOpacity={0.3} weight={1.2} strokeOpacity={0.8} />
          ))}
        </>
      );
    case "label": {
      if (!finite(v.x!, v.y!)) return null;
      const base = p.text ? ui.pick(p.text).text : "";
      const hasValue = p.value !== undefined && v.value !== undefined && Number.isFinite(v.value);
      const formatted = hasValue ? ui.qty(v.value!, p.unit, { digits: p.digits ?? 2 }) : "";
      const text = base.includes("{value}") ? base.replace("{value}", formatted) : [base, formatted].filter(Boolean).join(" ");
      return (
        <Text x={v.x!} y={v.y!} size={13} color={color} attach="n" attachDistance={8} svgTextProps={{ className: "math-label" }}>
          {text}
        </Text>
      );
    }
    default:
      return null;
  }
}

function clamp(v: number, min?: number, max?: number): number {
  return Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
}

