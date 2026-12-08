import { useMemo } from "react";
import type { OdeVisual, WorldVisual } from "@chalk/schema";
import { resolveHighlights } from "../lib/highlight";
import { previewMarkReady } from "../lib/preview";
import { useUi } from "../lib/ui";
import { ParamSliders } from "./controls/ParamSliders";
import { Metrics } from "./controls/Metrics";
import { Transport } from "./controls/Transport";
import { PlotPanel } from "./scene/PlotPanel";
import { SceneView } from "./scene/SceneView";
import type { PanelProps } from "./types";
import { useSimulation } from "./useSimulation";
import type { Frame as SceneFrame } from "@chalk/sims";

/** `ode` and `world` visuals: an SVG scene, optional time-series plots, transport and sliders. */
export function SimPanel({ visual, locked, highlights, command, preview }: PanelProps<OdeVisual | WorldVisual>) {
  const ui = useUi();
  const ctl = useSimulation(visual, command, !locked, preview, previewMarkReady);
  const world = visual.kind === "world" ? visual : undefined;

  const known = useMemo(() => {
    const ids = new Set<string>();
    for (const p of visual.scene.primitives) {
      ids.add(p.id);
      if (p.type === "plotVsTime") for (const s of p.series) ids.add(s.id);
    }
    if (world) {
      for (const b of world.bodies) ids.add(b.id);
      for (const j of world.joints ?? []) ids.add(j.id);
      for (const f of world.forces ?? []) ids.add(f.id);
    }
    return ids;
  }, [visual, world]);
  const hl = useMemo(() => resolveHighlights(highlights, known), [highlights, known]);
  // Plot panels dim only when the step highlights something in a plot, not for scene highlights.
  const plotIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of visual.scene.primitives) if (p.type === "plotVsTime") [p.id, ...p.series.map((s) => s.id)].forEach((i) => ids.add(i));
    return ids;
  }, [visual]);
  const plotHl = useMemo(() => resolveHighlights(highlights, plotIds), [highlights, plotIds]);

  const metrics = useMemo(() => (ctl.sim ? ctl.sim.metrics() : {}), [ctl.sim, ctl.params]);

  if (ctl.status === "error") return <p className="viz-error" role="alert">{ui.tr("viz.failed", { message: ctl.error ?? "" })}</p>;
  if (ctl.status === "loading" || !ctl.frame) return <div className="visual-loading"><div className="spinner" />{ui.tr("viz.loading")}</div>;

  // ode/world visuals always produce scene frames.
  const frame = ctl.frame as SceneFrame;
  const endFrame = ctl.endFrame as SceneFrame | null;
  const plots = frame.primitives.map((p, i) => ({ p, i })).filter(({ p }) => p.source.type === "plotVsTime" && p.visible);

  return (
    <div className="sim-panel">
      <SceneView scene={visual.scene} frame={frame} ghost={endFrame} hl={hl} {...(world ? { world } : {})} params={ctl.params} />
      {ctl.halted && (
        <p className="halted" role="status">
          {ui.tr("sim.halted", { reason: haltLabel(visual, ctl.haltReason, ui.pick) })}
        </p>
      )}
      {plots.map(({ p, i }) => (
        <PlotPanel key={p.source.id} current={p} full={endFrame?.primitives[i]} t={ctl.t} duration={ctl.duration} hl={plotHl} />
      ))}
      <Transport playing={ctl.playing} t={ctl.t} duration={ctl.duration} rate={ctl.rate} onToggle={ctl.toggle} onRestart={ctl.restart} onSeek={ctl.seek} onRate={ctl.setRate} disabled={locked} />
      <ParamSliders controls={visual.controls} params={ctl.params} defaults={ctl.defaults} onChange={ctl.setParam} onReset={ctl.resetParams} disabled={locked} />
      {visual.controls.length > 0 && <p className="explore-hint">{ui.tr("explore.hint")}</p>}
      <Metrics declared={visual.metrics} values={metrics} />
    </div>
  );
}

function haltLabel(visual: OdeVisual | WorldVisual, reason: string | undefined, pick: (t: Parameters<ReturnType<typeof useUi>["pick"]>[0]) => { text: string }): string {
  if (!reason) return "";
  const ev = visual.kind === "ode" ? visual.events?.find((e) => e.id === reason) : undefined;
  return ev?.label ? pick(ev.label).text : reason;
}
