import { lazy, Suspense, useMemo, useRef } from "react";
import type { MathVisual } from "@chalk/schema";
import { normalizeMathFrame, type MathFrame } from "../../adapters/math-types";
import { LText } from "../../components/Markdown";
import { cssColor, cycleColor } from "../../lib/colors";
import { highlightClass, resolveHighlights } from "../../lib/highlight";
import { previewMarkReady } from "../../lib/preview";
import { niceStep, sceneHeight } from "../../lib/scene-transform";
import { useElementWidth } from "../../lib/useElementWidth";
import { useUi } from "../../lib/ui";
import { ParamSliders } from "../controls/ParamSliders";
import { Transport } from "../controls/Transport";
import type { PanelProps } from "../types";
import { useSimulation } from "../useSimulation";
import { Math2D } from "./Math2D";

const Surface3D = lazy(() => import("./Surface3D"));

const noop = () => undefined;

export function mathEqualAspect(v: MathVisual): boolean {
  if (v.equalAspect !== undefined) return v.equalAspect;
  const r = (v.viewport.yMax - v.viewport.yMin) / (v.viewport.xMax - v.viewport.xMin || 1);
  return r >= 0.5 && r <= 2;
}

/** `math` visuals: Mafs for 2D, three.js (lazy) for 3D surfaces. */
export default function MathPanel({ visual, locked, highlights, command, preview }: PanelProps<MathVisual>) {
  const ui = useUi();
  const ctl = useSimulation(visual, command, !locked, preview, visual.dimension === "3d" ? noop : previewMarkReady);
  const box = useRef<HTMLDivElement>(null);
  const width = useElementWidth(box, 560);

  const frame: MathFrame | null = useMemo(() => (ctl.frame ? normalizeMathFrame(ctl.frame) : null), [ctl.frame]);
  const known = useMemo(() => new Set(visual.primitives.map((p) => p.id)), [visual]);
  const hl = useMemo(() => resolveHighlights(highlights, known), [highlights, known]);

  if (ctl.status === "error") return <p className="viz-error" role="alert">{ui.tr("viz.failed", { message: ctl.error ?? "" })}</p>;
  if (ctl.status === "loading" || !frame) return <div className="visual-loading"><div className="spinner" />{ui.tr("viz.loading")}</div>;

  const equal = mathEqualAspect(visual);
  const height = sceneHeight(visual.viewport, width, equal, { min: 260, max: 460 });
  const is3d = visual.dimension === "3d" || frame.primitives.some((p) => p.surface);
  const stepX = niceStep(visual.viewport.xMax - visual.viewport.xMin, 8);
  const stepY = niceStep(visual.viewport.yMax - visual.viewport.yMin, 6);
  const derived = Object.keys(visual.derived ?? {}).filter((k) => Number.isFinite(frame.values[k]));
  const legend = visual.primitives.map((p, i) => ({ p, i })).filter(({ p }) => p.label && p.type !== "label");

  return (
    <div className="math-panel">
      <div className="math-wrap" ref={box}>
        {is3d ? (
          <Suspense fallback={<div className="visual-loading"><div className="spinner" />{ui.tr("viz.loading")}</div>}>
            <Surface3D frame={frame} viewport={visual.viewport} onReady={previewMarkReady} />
          </Suspense>
        ) : (
          <Math2D visual={visual} frame={frame} hl={hl} height={height} equal={equal} stepX={stepX} stepY={stepY} params={ctl.params} onParam={ctl.setParam} locked={locked || preview} />
        )}
      </div>

      {legend.length > 0 && (
        <ul className="math-legend">
          {legend.map(({ p, i }) => (
            <li key={p.id} className={highlightClass(hl, p.id)}>
              <span className="legend-swatch" style={{ background: cssColor(p.color, cycleColor(i).replace("var(--c-", "").replace(")", "")) }} />
              <LText text={p.label} inline />
            </li>
          ))}
        </ul>
      )}

      {derived.length > 0 && (
        <div className="value-chips" aria-label={ui.tr("sim.metrics")}>
          {derived.map((k) => (
            <span key={k} className="value-chip" data-derived={k}>
              {k} = {ui.num(frame.values[k]!, { digits: 3 })}
            </span>
          ))}
        </div>
      )}

      {visual.animate && <Transport playing={ctl.playing} t={ctl.t} duration={ctl.duration} rate={ctl.rate} onToggle={ctl.toggle} onRestart={ctl.restart} onSeek={ctl.seek} onRate={ctl.setRate} disabled={locked} />}
      <ParamSliders controls={visual.controls} params={ctl.params} defaults={ctl.defaults} onChange={ctl.setParam} onReset={ctl.resetParams} disabled={locked} />
    </div>
  );
}
