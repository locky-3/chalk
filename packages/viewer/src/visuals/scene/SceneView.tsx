import { useMemo, useRef, type ReactNode } from "react";
import type { Scene, ScenePrimitive, WorldVisual } from "@chalk/schema";
import { compileExpr, evalNumOrExpr, type EvaluatedPrimitive, type Frame } from "@chalk/sims";
import { cssColor, cycleColor } from "../../lib/colors";
import { highlightClass, type HighlightState } from "../../lib/highlight";
import { useElementWidth } from "../../lib/useElementWidth";
import { arcPoints, arrowHead, makeTransform, niceTicks, pointsToString, rectCorners, sceneHeight, springPath, type SceneTransform } from "../../lib/scene-transform";
import { resolveShape, type BodyState, type NumericShape, type WorldFrame } from "../../adapters/world-types";
import { useUi, type Ui } from "../../lib/ui";

interface Props {
  scene: Scene;
  frame: Frame;
  /** Final frame of the run: draws the faint "ghost" of each trail. */
  ghost: Frame | null;
  hl: HighlightState;
  /** Present for `world` visuals (bodies are drawn automatically). */
  world?: WorldVisual;
  params: Record<string, number>;
}

const STROKE = 2;

export function SceneView({ scene, frame, ghost, hl, world, params }: Props) {
  const ui = useUi();
  const box = useRef<HTMLDivElement>(null);
  const width = useElementWidth(box, 640);
  const equal = scene.equalAspect !== false;
  const height = sceneHeight(scene.viewport, width, equal);
  const T = useMemo(() => makeTransform(scene.viewport, { width, height, padding: 16, equalAspect: equal }), [scene.viewport, width, height, equal]);
  const vp = scene.viewport;
  const showTicks = !!scene.grid || !!scene.axes;
  const xTicks = useMemo(() => niceTicks(vp.xMin, vp.xMax, Math.max(3, Math.round((T.x(vp.xMax) - T.x(vp.xMin)) / 90))), [vp, T]);
  const yTicks = useMemo(() => niceTicks(vp.yMin, vp.yMax, Math.max(3, Math.round((T.y(vp.yMin) - T.y(vp.yMax)) / 60))), [vp, T]);
  const left = T.x(vp.xMin);
  const right = T.x(vp.xMax);
  const top = T.y(vp.yMax);
  const bottom = T.y(vp.yMin);

  const bodies = (frame as WorldFrame).bodies;
  const evalDim = useMemo(() => (v: number | string) => evalNumOrExpr(v, params), [params]);

  return (
    <div className="scene" ref={box}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label={ui.tr("a11y.visual")} className="scene-svg">
        <rect x={left} y={top} width={right - left} height={bottom - top} rx={10} className="scene-bg" />
        <clipPath id="scene-clip">
          <rect x={left} y={top} width={right - left} height={bottom - top} rx={10} />
        </clipPath>
        {scene.grid && (
          <g className="scene-grid" clipPath="url(#scene-clip)">
            {xTicks.map((x) => (
              <line key={`gx${x}`} x1={T.x(x)} x2={T.x(x)} y1={top} y2={bottom} />
            ))}
            {yTicks.map((y) => (
              <line key={`gy${y}`} x1={left} x2={right} y1={T.y(y)} y2={T.y(y)} />
            ))}
          </g>
        )}
        {showTicks && (
          <g className="scene-ticks" aria-hidden>
            {xTicks.map((x) => (
              <text key={`tx${x}`} x={T.x(x)} y={bottom - 6} textAnchor="middle">
                {ui.num(x, { digits: 2 })}
              </text>
            ))}
            {yTicks.map((y) => (
              <text key={`ty${y}`} x={left + 6} y={T.y(y) - 4} textAnchor="start">
                {ui.num(y, { digits: 2 })}
              </text>
            ))}
          </g>
        )}
        {scene.axes?.x && (
          <text className="scene-axis-title" x={right - 8} y={bottom - 22} textAnchor="end">
            {axisTitle(ui, scene.axes.x)}
          </text>
        )}
        {scene.axes?.y && (
          <text className="scene-axis-title" x={left + 8} y={top + 16} textAnchor="start">
            {axisTitle(ui, scene.axes.y)}
          </text>
        )}

        <g clipPath="url(#scene-clip)">
          {world && bodies && <WorldLayer world={world} bodies={bodies} T={T} hl={hl} frame={frame} evalDim={evalDim} />}
          {frame.primitives.map((ep, i) => (
            <PrimitiveView key={ep.source.id} ep={ep} ghost={ghost?.primitives[i]} T={T} hl={hl} ui={ui} index={i} vp={scene.viewport} />
          ))}
        </g>
      </svg>
    </div>
  );
}

function axisTitle(ui: Ui, a: { label: Parameters<Ui["pick"]>[0]; unit?: string | undefined }): string {
  const label = ui.pick(a.label).text;
  return a.unit ? `${label} (${a.unit})` : label;
}

/* ------------------------------------------------------------ primitives */

function PrimitiveView({ ep, ghost, T, hl, ui, index, vp }: { ep: EvaluatedPrimitive; ghost: EvaluatedPrimitive | undefined; T: SceneTransform; hl: HighlightState; ui: Ui; index: number; vp: Scene["viewport"] }) {
  const p = ep.source;
  if (p.type === "plotVsTime") return null;
  if (!ep.visible) return null;
  const v = ep.values;
  const color = cssColor(p.color, defaultColor(p.type, index));
  const cls = `prim prim-${p.type} ${highlightClass(hl, p.id)}`;
  const caption = p.label ? ui.pick(p.label).text : "";
  let body: ReactNode = null;
  let anchor: [number, number] | null = null;

  switch (p.type) {
    case "circle": {
      const cx = T.x(v.x!);
      const cy = T.y(v.y!);
      const r = Math.max(1, T.len(v.r!));
      if (![cx, cy, r].every(Number.isFinite)) return null;
      body = <circle cx={cx} cy={cy} r={r} fill={color} fillOpacity={p.fill === false ? 0.1 : 0.92} stroke={color} strokeWidth={STROKE} />;
      anchor = [cx, cy - r - 6];
      break;
    }
    case "rect": {
      const pts = rectCorners(v.x!, v.y!, v.width!, v.height!, v.angle ?? 0).map(([x, y]) => [T.x(x), T.y(y)] as [number, number]);
      if (pts.some(([a, b]) => !Number.isFinite(a) || !Number.isFinite(b))) return null;
      body = <polygon points={pointsToString(pts)} fill={color} fillOpacity={p.fill === false ? 0.1 : 0.85} stroke={color} strokeWidth={STROKE} strokeLinejoin="round" />;
      anchor = [T.x(v.x!), T.y(v.y!) - T.len(v.height!) / 2 - 6];
      break;
    }
    case "line": {
      const [x1, y1, x2, y2] = [T.x(v.x1!), T.y(v.y1!), T.x(v.x2!), T.y(v.y2!)];
      if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
      body = <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={cssColor(p.color, "muted")} strokeWidth={p.width ?? STROKE} strokeDasharray={p.dashed ? "6 5" : undefined} strokeLinecap="round" />;
      anchor = [(x1 + x2) / 2, (y1 + y2) / 2 - 8];
      break;
    }
    case "polygon": {
      const pts = (ep.points ?? []).map(([x, y]) => [T.x(x), T.y(y)] as [number, number]);
      if (pts.length < 3 || pts.some(([a, b]) => !Number.isFinite(a) || !Number.isFinite(b))) return null;
      body = <polygon points={pointsToString(pts)} fill={cssColor(p.color, "muted")} fillOpacity={p.fill === false ? 0.08 : 0.35} stroke={cssColor(p.color, "muted")} strokeWidth={STROKE} strokeLinejoin="round" />;
      anchor = [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length];
      break;
    }
    case "vector": {
      const k = p.scale ?? 1;
      const x1 = T.x(v.x!);
      const y1 = T.y(v.y!);
      const x2 = T.x(v.x! + k * v.dx!);
      const y2 = T.y(v.y! + k * v.dy!);
      if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < 1) return null;
      const head = Math.min(11, len * 0.5);
      const bx = x2 - ((x2 - x1) / len) * head * 0.6;
      const by = y2 - ((y2 - y1) / len) * head * 0.6;
      body = (
        <>
          <line x1={x1} y1={y1} x2={bx} y2={by} stroke={cssColor(p.color, "accent")} strokeWidth={2.4} strokeLinecap="round" />
          <polygon points={arrowHead(x2, y2, x2 - x1, y2 - y1, head)} fill={cssColor(p.color, "accent")} />
        </>
      );
      anchor = [x2 + 6, y2 - 6];
      break;
    }
    case "trail": {
      const pts = (ep.points ?? []).map(([x, y]) => [T.x(x), T.y(y)] as [number, number]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
      const gh = (ghost?.points ?? []).map(([x, y]) => [T.x(x), T.y(y)] as [number, number]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
      body = (
        <>
          {gh.length > 1 && <polyline points={pointsToString(gh)} fill="none" stroke={color} strokeOpacity={0.22} strokeWidth={2} strokeDasharray="2 6" strokeLinecap="round" className="trail-ghost" />}
          {pts.length > 1 && <polyline points={pointsToString(pts)} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />}
        </>
      );
      break;
    }
    case "spring": {
      const [x1, y1, x2, y2] = [T.x(v.x1!), T.y(v.y1!), T.x(v.x2!), T.y(v.y2!)];
      if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
      const amp = Math.max(5, Math.min(12, Math.hypot(x2 - x1, y2 - y1) * 0.07));
      body = <path d={springPath(x1, y1, x2, y2, p.coils ?? 8, amp)} fill="none" stroke={cssColor(p.color, "muted")} strokeWidth={p.width ?? 2} strokeLinejoin="round" strokeLinecap="round" />;
      anchor = [(x1 + x2) / 2, (y1 + y2) / 2 - 12];
      break;
    }
    case "arc": {
      const pts = arcPoints(T, v.x!, v.y!, v.r!, v.from!, v.to!);
      if (pts.some(([a, b]) => !Number.isFinite(a) || !Number.isFinite(b))) return null;
      body = <polyline points={pointsToString(pts)} fill="none" stroke={cssColor(p.color, "info")} strokeWidth={2} strokeLinecap="round" />;
      const mid = (v.from! + v.to!) / 2;
      anchor = [T.x(v.x! + v.r! * 1.35 * Math.cos(mid)), T.y(v.y! + v.r! * 1.35 * Math.sin(mid))];
      break;
    }
    case "label": {
      const x = T.x(v.x!);
      const y = T.y(v.y!);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const text = labelString(ui, p, v.value);
      body = (
        <text x={x} y={y} className="scene-label" fill={cssColor(p.color, "primary")} textAnchor="middle">
          {text}
        </text>
      );
      break;
    }
    case "axis": {
      const at = p.at ?? 0;
      const horizontal = p.direction === "x";
      const [min, max] = horizontal ? [vp.xMin, vp.xMax] : [vp.yMin, vp.yMax];
      const ticks = p.ticks ? niceTicksStep(min, max, p.ticks) : niceTicks(min, max, 8);
      const axisColor = cssColor(p.color, "muted");
      body = horizontal ? (
        <>
          <line x1={T.x(vp.xMin)} x2={T.x(vp.xMax)} y1={T.y(at)} y2={T.y(at)} stroke={axisColor} strokeWidth={1.5} />
          {ticks.map((x) => (
            <g key={x}>
              <line x1={T.x(x)} x2={T.x(x)} y1={T.y(at) - 4} y2={T.y(at) + 4} stroke={axisColor} />
              <text x={T.x(x)} y={T.y(at) + 17} textAnchor="middle" className="scene-tick">
                {ui.num(x, { digits: 2 })}
              </text>
            </g>
          ))}
          {p.unit && (
            <text x={T.x(vp.xMax) - 6} y={T.y(at) - 8} textAnchor="end" className="scene-tick">
              {p.unit}
            </text>
          )}
        </>
      ) : (
        <>
          <line y1={T.y(vp.yMin)} y2={T.y(vp.yMax)} x1={T.x(at)} x2={T.x(at)} stroke={axisColor} strokeWidth={1.5} />
          {ticks.map((y) => (
            <g key={y}>
              <line y1={T.y(y)} y2={T.y(y)} x1={T.x(at) - 4} x2={T.x(at) + 4} stroke={axisColor} />
              <text y={T.y(y) + 4} x={T.x(at) + 8} className="scene-tick">
                {ui.num(y, { digits: 2 })}
              </text>
            </g>
          ))}
          {p.unit && (
            <text y={T.y(vp.yMax) + 14} x={T.x(at) + 8} className="scene-tick">
              {p.unit}
            </text>
          )}
        </>
      );
      break;
    }
  }

  return (
    <g className={cls} data-id={p.id} data-type={p.type}>
      {body}
      {caption && anchor && Number.isFinite(anchor[0]) && Number.isFinite(anchor[1]) && p.type !== "label" && (
        <text x={anchor[0]} y={anchor[1]} textAnchor="middle" className="scene-caption" fill={color}>
          {caption}
        </text>
      )}
    </g>
  );
}

function defaultColor(type: ScenePrimitive["type"], index: number): string {
  switch (type) {
    case "vector":
      return "accent";
    case "trail":
      return "secondary";
    case "arc":
      return "info";
    case "line":
    case "spring":
    case "polygon":
    case "axis":
      return "muted";
    default:
      return ["primary", "secondary", "accent", "info"][index % 4]!;
  }
}

function niceTicksStep(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/** `{value}` placeholders and the trailing value use the locale's number format. */
export function labelString(ui: Ui, p: Extract<ScenePrimitive, { type: "label" }>, value: number | undefined): string {
  const base = p.text ? ui.pick(p.text).text : "";
  const hasValue = p.value !== undefined && value !== undefined;
  const formatted = hasValue ? ui.qty(value!, p.unit, { digits: p.digits ?? 2 }) : "";
  if (!hasValue) return base;
  if (base.includes("{value}")) return base.replace("{value}", formatted);
  return base ? `${base} ${formatted}` : formatted;
}

/* ---------------------------------------------------------------- world */

function WorldLayer({ world, bodies, T, hl, frame, evalDim }: { world: WorldVisual; bodies: BodyState[]; T: SceneTransform; hl: HighlightState; frame: Frame; evalDim: (v: number | string) => number }) {
  const ui = useUi();
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const forces = useMemo(() => (world.forces ?? []).filter((f) => f.show !== false).map((f) => ({ f, fx: safeCompile(f.fx), fy: safeCompile(f.fy) })), [world.forces]);
  const forceScale = useRef<number | null>(null);

  return (
    <g className="world-layer">
      {world.joints?.map((j) => {
        const a = byId.get(j.a);
        const b = j.b ? byId.get(j.b) : undefined;
        if (!a) return null;
        const anchor = (body: BodyState | undefined, an: { x: number | string; y: number | string } | undefined): [number, number] => {
          const lx = an ? evalDim(an.x) : 0;
          const ly = an ? evalDim(an.y) : 0;
          if (!body) return [lx, ly];
          const c = Math.cos(body.angle);
          const s = Math.sin(body.angle);
          return [body.x + lx * c - ly * s, body.y + lx * s + ly * c];
        };
        const [ax, ay] = anchor(a, j.anchorA);
        const [bx, by] = anchor(b, j.anchorB);
        const [x1, y1, x2, y2] = [T.x(ax), T.y(ay), T.x(bx), T.y(by)];
        if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
        return (
          <g key={j.id} className={`prim prim-joint ${highlightClass(hl, j.id)}`} data-id={j.id}>
            {j.type === "spring" ? <path d={springPath(x1, y1, x2, y2, 8, 7)} fill="none" stroke="var(--c-muted)" strokeWidth={2} strokeLinejoin="round" /> : <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--c-muted)" strokeWidth={j.type === "rope" ? 1.6 : 2.4} strokeDasharray={j.type === "rope" ? "3 3" : undefined} />}
            <circle cx={x2} cy={y2} r={3.5} fill="var(--scene-bg)" stroke="var(--c-muted)" strokeWidth={1.6} />
          </g>
        );
      })}

      {world.bodies.map((def, i) => {
        const b = byId.get(def.id);
        if (!b) return null;
        const shape = resolveShape(b.shape, evalDim);
        const color = cssColor(def.color, def.type === "dynamic" ? cycleColor(i).replace("var(--c-", "").replace(")", "") : "muted");
        return (
          <g key={def.id} className={`prim prim-body ${highlightClass(hl, def.id)}`} data-id={def.id} data-type="body" data-body-type={def.type}>
            <BodyShape shape={shape} b={b} T={T} color={color} fixed={def.type !== "dynamic"} />
            {def.label && (
              <text x={T.x(b.x)} y={T.y(b.y) - bodyRadiusPx(shape, T) - 6} textAnchor="middle" className="scene-caption" fill={color}>
                {ui.pick(def.label).text}
              </text>
            )}
          </g>
        );
      })}

      {forces.map(({ f, fx, fy }, i) => {
        const b = byId.get(f.body);
        if (!b || !fx || !fy) return null;
        const Fx = fx.evaluate(frame.values);
        const Fy = fy.evaluate(frame.values);
        if (!Number.isFinite(Fx) || !Number.isFinite(Fy)) return null;
        const mag = Math.hypot(Fx, Fy);
        if (forceScale.current === null && mag > 1e-9) forceScale.current = (T.len(1) * 1.4) / mag;
        const k = (forceScale.current ?? 0) / T.len(1);
        const ox = b.x;
        const oy = b.y;
        const x1 = T.x(ox);
        const y1 = T.y(oy);
        const x2 = T.x(ox + Fx * k);
        const y2 = T.y(oy + Fy * k);
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (len < 2) return null;
        const col = cssColor(f.color, ["danger", "success", "warning", "info"][i % 4]!);
        return (
          <g key={f.id} className={`prim prim-force ${highlightClass(hl, f.id)}`} data-id={f.id}>
            <line x1={x1} y1={y1} x2={x2 - ((x2 - x1) / len) * 6} y2={y2 - ((y2 - y1) / len) * 6} stroke={col} strokeWidth={2.4} strokeLinecap="round" />
            <polygon points={arrowHead(x2, y2, x2 - x1, y2 - y1, 10)} fill={col} />
            {f.label && (
              <text x={x2 + 6} y={y2 - 6} className="scene-caption" fill={col}>
                {ui.pick(f.label).text}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

function safeCompile(src: string) {
  try {
    return compileExpr(src);
  } catch {
    return null;
  }
}

function bodyRadiusPx(shape: NumericShape, T: SceneTransform): number {
  if (shape.type === "ball") return T.len(shape.r);
  if (shape.type === "box") return T.len(shape.height) / 2;
  return 10;
}

function BodyShape({ shape, b, T, color, fixed }: { shape: NumericShape; b: BodyState; T: SceneTransform; color: string; fixed: boolean }) {
  const common = { fill: color, fillOpacity: fixed ? 0.35 : 0.9, stroke: color, strokeWidth: STROKE, strokeLinejoin: "round" as const };
  if (shape.type === "ball") {
    const cx = T.x(b.x);
    const cy = T.y(b.y);
    const r = Math.max(2, T.len(shape.r));
    // A spoke makes rotation visible.
    const sx = cx + Math.cos(-b.angle) * r;
    const sy = cy + Math.sin(-b.angle) * r;
    return (
      <>
        <circle cx={cx} cy={cy} r={r} {...common} />
        {!fixed && <line x1={cx} y1={cy} x2={sx} y2={sy} stroke="var(--scene-bg)" strokeWidth={1.6} strokeOpacity={0.7} />}
      </>
    );
  }
  const world =
    shape.type === "box"
      ? rectCorners(b.x, b.y, shape.width, shape.height, b.angle)
      : shape.points.map(([px, py]) => [b.x + px * Math.cos(b.angle) - py * Math.sin(b.angle), b.y + px * Math.sin(b.angle) + py * Math.cos(b.angle)] as [number, number]);
  return <polygon points={pointsToString(world.map(([x, y]) => [T.x(x), T.y(y)] as [number, number]))} {...common} />;
}
