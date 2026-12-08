import { useMemo, useRef } from "react";
import type { EvaluatedPrimitive } from "@chalk/sims";
import { cssColor, cycleColor } from "../../lib/colors";
import { highlightClass, type HighlightState } from "../../lib/highlight";
import { makeTransform, niceTicks, pointsToString } from "../../lib/scene-transform";
import { useElementWidth } from "../../lib/useElementWidth";
import { useUi } from "../../lib/ui";

interface Props {
  current: EvaluatedPrimitive;
  /** Same primitive sampled at the end of the run: the full curves, drawn faintly ahead of the cursor. */
  full: EvaluatedPrimitive | undefined;
  t: number;
  duration: number;
  hl: HighlightState;
}

/** `plotVsTime`: a small time-series chart under the scene. */
export function PlotPanel({ current, full, t, duration, hl }: Props) {
  const ui = useUi();
  const box = useRef<HTMLDivElement>(null);
  const width = useElementWidth(box, 520);
  const p = current.source;
  const height = 168;
  const pad = { l: 44, r: 12, t: 22, b: 26 };

  const series = current.series ?? [];
  const fullSeries = full?.series ?? [];
  const win = p.type === "plotVsTime" ? p.window : undefined;
  const x1 = win ? Math.max(t, win) : Math.max(duration, 1e-9);
  const x0 = win ? x1 - win : 0;

  const [yMin, yMax] = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of fullSeries.length ? fullSeries : series) for (const [, v] of s.points) if (Number.isFinite(v)) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
    if (hi - lo < 1e-9) return [lo - 1, hi + 1];
    const m = (hi - lo) * 0.08;
    return [lo - m, hi + m];
  }, [series, fullSeries]);

  if (p.type !== "plotVsTime") return null;
  const T = makeTransform({ xMin: x0, xMax: x1, yMin, yMax }, { width, height, equalAspect: false, padding: 0 });
  const X = (x: number) => pad.l + ((x - x0) / (x1 - x0)) * (width - pad.l - pad.r);
  const Y = (y: number) => pad.t + (1 - (y - yMin) / (yMax - yMin)) * (height - pad.t - pad.b);
  void T;
  const xt = niceTicks(x0, x1, Math.max(3, Math.round(width / 90)));
  const yt = niceTicks(yMin, yMax, 4);
  const yTitle = [p.yLabel ? ui.pick(p.yLabel).text : "", p.yUnit ? `(${p.yUnit})` : ""].filter(Boolean).join(" ");

  return (
    <div className={`plot prim ${highlightClass(hl, p.id)}`} ref={box} data-id={p.id}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label={yTitle || p.id}>
        <g className="scene-grid">
          {yt.map((y) => (
            <line key={`y${y}`} x1={pad.l} x2={width - pad.r} y1={Y(y)} y2={Y(y)} />
          ))}
        </g>
        <g className="scene-ticks">
          {yt.map((y) => (
            <text key={`ty${y}`} x={pad.l - 6} y={Y(y) + 4} textAnchor="end">
              {ui.num(y, { digits: 2 })}
            </text>
          ))}
          {xt.map((x) => (
            <text key={`tx${x}`} x={X(x)} y={height - 8} textAnchor="middle">
              {ui.num(x, { digits: 2 })}
            </text>
          ))}
        </g>
        <line x1={pad.l} x2={width - pad.r} y1={height - pad.b} y2={height - pad.b} stroke="var(--scene-axis)" strokeWidth={1} />
        {yTitle && (
          <text x={pad.l} y={12} className="scene-axis-title">
            {yTitle}
          </text>
        )}
        <text x={width - pad.r} y={height - pad.b - 6} textAnchor="end" className="scene-axis-title">
          {ui.tr("sim.time")} (s)
        </text>
        {series.map((s, i) => {
          const def = p.series.find((d) => d.id === s.id);
          const color = cssColor(def?.color, cycleColor(i).replace("var(--c-", "").replace(")", ""));
          const ghost = fullSeries.find((f) => f.id === s.id);
          const upTo = s.points.filter(([tt, v]) => tt >= x0 - 1e-9 && Number.isFinite(v));
          const last = upTo[upTo.length - 1];
          return (
            <g key={s.id} className={`series ${highlightClass(hl, s.id)}`} data-id={s.id}>
              {ghost && <polyline points={pointsToString(ghost.points.filter(([, v]) => Number.isFinite(v)).map(([tt, v]) => [X(tt), Y(v)] as [number, number]))} fill="none" stroke={color} strokeOpacity={0.2} strokeWidth={2} />}
              <polyline points={pointsToString(upTo.map(([tt, v]) => [X(tt), Y(v)] as [number, number]))} fill="none" stroke={color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
              {last && <circle cx={X(last[0])} cy={Y(last[1])} r={4} fill={color} stroke="var(--surface)" strokeWidth={1.5} />}
            </g>
          );
        })}
        <line x1={X(Math.min(t, x1))} x2={X(Math.min(t, x1))} y1={pad.t} y2={height - pad.b} stroke="var(--scene-axis)" strokeDasharray="3 4" strokeOpacity={0.7} />
      </svg>
      <ul className="legend">
        {p.series.map((s, i) => (
          <li key={s.id} className={highlightClass(hl, s.id)}>
            <span className="legend-swatch" style={{ background: cssColor(s.color, cycleColor(i).replace("var(--c-", "").replace(")", "")) }} />
            {ui.pick(s.label).text}
          </li>
        ))}
      </ul>
    </div>
  );
}
