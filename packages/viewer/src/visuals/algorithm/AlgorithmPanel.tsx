import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { analyzeTrace, type StepView, type Structure } from "@chalk/algo";
import type { AlgorithmVisual } from "@chalk/schema";
import { PauseIcon, PlayIcon, StepBackIcon, StepForwardIcon } from "../../components/Icons";
import { LText } from "../../components/Markdown";
import { lineHighlights, resolveHighlights } from "../../lib/highlight";
import { prefersReducedMotion } from "../../lib/locale";
import { previewMarkReady } from "../../lib/preview";
import { useReporter } from "../../lib/reporter-context";
import { useUi } from "../../lib/ui";
import type { PanelProps } from "../types";
import { CallStack, hasRecursion, RecursionTree } from "./CallViews";
import { CodePane } from "./CodePane";
import { ScalarTable, StructureView } from "./Structures";

export type PlaybackMode = "all" | "lines" | "annotated";
const SPEEDS = [0.5, 1, 2, 4];

/** Which trace steps does stepping/playing visit in this mode? Always includes the first and last step. */
export function navigableSteps(views: Array<Pick<StepView, "index" | "event" | "annotation">>, mode: PlaybackMode): number[] {
  const n = views.length;
  if (n === 0) return [];
  const all = views.map((_, i) => i);
  if (mode === "all") return all;
  const keep = new Set<number>([0, n - 1]);
  views.forEach((v, i) => {
    if (mode === "lines" && v.event === "line") keep.add(i);
    if (mode === "annotated" && v.annotation) keep.add(i);
  });
  const out = [...keep].sort((a, b) => a - b);
  return out.length > 2 ? out : all;
}

export function nextIn(nav: number[], index: number, dir: 1 | -1): number | undefined {
  if (dir === 1) return nav.find((i) => i > index);
  for (let k = nav.length - 1; k >= 0; k--) if (nav[k]! < index) return nav[k];
  return undefined;
}

export default function AlgorithmPanel({ visual, locked, highlights, command, preview }: PanelProps<AlgorithmVisual>) {
  const ui = useUi();
  const reporter = useReporter();
  const views = useMemo(() => analyzeTrace(visual.trace, visual.structures, visual.annotations), [visual]);
  const last = Math.max(0, views.length - 1);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [mode, setMode] = useState<PlaybackMode>(visual.playback ?? "all");
  const indexRef = useRef(0);
  const nav = useMemo(() => navigableSteps(views, mode), [views, mode]);

  const go = useCallback(
    (i: number, user: boolean) => {
      const c = Math.max(0, Math.min(last, Math.round(i)));
      indexRef.current = c;
      setIndex(c);
      if (user) reporter.traceStep(c);
    },
    [last, reporter],
  );

  // Lesson-step commands.
  const applied = useRef(-1);
  useEffect(() => {
    if (!command || locked || applied.current === command.seq) return;
    applied.current = command.seq;
    if (command.traceStep !== undefined) go(command.traceStep, false);
    if (command.playing !== undefined && !preview) setPlaying(command.playing);
  }, [command, locked, preview, go]);

  // Playback.
  useEffect(() => {
    if (!playing || preview) return;
    const timer = setInterval(() => {
      const n = nextIn(nav, indexRef.current, 1);
      if (n === undefined) setPlaying(false);
      else go(n, false);
    }, 1000 / speed);
    return () => clearInterval(timer);
  }, [playing, speed, nav, go, preview]);

  // First frame (previews).
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(previewMarkReady));
    return () => cancelAnimationFrame(id);
  }, []);

  const view = views[index];
  const resolved = useMemo(() => resolveHighlights(highlights), [highlights]);
  const lessonLines = useMemo(() => lineHighlights(resolved.active), [resolved]);
  const ctx = useMemo(() => ({ active: resolved.active, step: index }), [resolved, index]);

  if (!view) return <p className="viz-error">{ui.tr("viz.failed", { message: "empty trace" })}</p>;

  const scalars = view.structures.filter((s): s is Extract<Structure, { kind: "scalar" }> => s.kind === "scalar");
  const rich = view.structures.filter((s): s is Exclude<Structure, { kind: "scalar" }> => s.kind !== "scalar");
  const currentFrame = view.stack[view.stack.length - 1]?.frameId;
  const toggle = () => {
    const next = !playing;
    if (next && indexRef.current >= last) go(0, false);
    setPlaying(next);
    reporter.playback(next, indexRef.current);
  };
  const step = (dir: 1 | -1) => {
    const n = nextIn(nav, indexRef.current, dir);
    if (n !== undefined) go(n, true);
  };
  const errorAtEnd = index === last && visual.trace.error ? visual.trace.error : null;
  const pct = last > 0 ? (index / last) * 100 : 0;

  return (
    <div className="algo" data-step={index}>
      <div className={`algo-annotation${view.annotation ? "" : " is-empty"}${resolved.active.has("annotation") ? " is-hl" : ""}`} aria-live="polite" data-testid="algo-annotation">
        {view.annotation ? (
          <>
            <span className="annotation-title">{ui.tr("algo.annotation")}</span>
            <LText text={view.annotation} />
          </>
        ) : (
          <span className="muted small">{ui.tr("algo.step", { current: index + 1, total: views.length })}</span>
        )}
      </div>

      <div className="algo-controls" role="group" aria-label={ui.tr("algo.step", { current: index + 1, total: views.length })}>
        <div className="algo-controls-row">
          <button type="button" className="icon-btn" onClick={() => step(-1)} disabled={locked || nextIn(nav, index, -1) === undefined} aria-label={ui.tr("algo.stepBack")} title={ui.tr("algo.stepBack")}>
            <StepBackIcon />
          </button>
          <button type="button" className="icon-btn icon-btn-primary" onClick={toggle} disabled={locked} aria-label={playing ? ui.tr("controls.pause") : ui.tr("controls.play")} title={playing ? ui.tr("controls.pause") : ui.tr("controls.play")}>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button type="button" className="icon-btn" onClick={() => step(1)} disabled={locked || nextIn(nav, index, 1) === undefined} aria-label={ui.tr("algo.stepForward")} title={ui.tr("algo.stepForward")}>
            <StepForwardIcon />
          </button>
          <input
            className="slider scrubber"
            type="range"
            min={0}
            max={last}
            step={1}
            value={index}
            disabled={locked || last === 0}
            style={{ "--pct": `${pct}%` } as CSSProperties}
            aria-label={ui.tr("algo.step", { current: index + 1, total: views.length })}
            aria-valuetext={ui.tr("algo.step", { current: index + 1, total: views.length })}
            onChange={(e) => go(Number(e.target.value), true)}
          />
          <output className="algo-step-readout">{ui.tr("algo.step", { current: index + 1, total: views.length })}</output>
        </div>
        <div className="algo-controls-row">
          <span className="label">{ui.tr("controls.speed")}</span>
          <div className="mode-seg" role="group" aria-label={ui.tr("controls.speed")}>
            {SPEEDS.map((s) => (
              <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)}>
                {ui.num(s)}×
              </button>
            ))}
          </div>
          <span className="label" style={{ marginLeft: "auto" }}>
            {ui.tr("algo.playback")}
          </span>
          <div className="mode-seg" role="group" aria-label={ui.tr("algo.playback")}>
            {(["all", "lines", "annotated"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                {ui.tr(`algo.playback.${m}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {errorAtEnd && <p className="algo-error">{ui.tr("algo.error", { type: errorAtEnd.type, message: errorAtEnd.message })}</p>}
      {visual.trace.truncated && index === last && <p className="algo-error">{ui.tr("algo.truncated", { count: views.length })}</p>}

      <div className="algo-grid">
        <CodePane code={visual.code} currentLine={view.line} highlightLines={lessonLines} event={view.event} autoScroll={!preview && !prefersReducedMotion()} />
        <div className="algo-state">
          <section className="algo-pane" aria-label={ui.tr("algo.variables")}>
            <h3 className="panel-title">{ui.tr("algo.variables")}</h3>
            {rich.map((s) => (
              <StructureView key={`${s.kind}:${s.variable}`} s={s} ctx={ctx} />
            ))}
            {(scalars.length > 0 || rich.length === 0) && <ScalarTable scalars={scalars} ctx={ctx} />}
          </section>
          <section className="algo-pane" aria-label={ui.tr("algo.callStack")}>
            <h3 className="panel-title">{ui.tr("algo.callStack")}</h3>
            <CallStack stack={view.stack} active={resolved.active} />
          </section>
          {hasRecursion(view.callTree) && (
            <section className="algo-pane" aria-label={ui.tr("algo.recursionTree")}>
              <h3 className="panel-title">{ui.tr("algo.recursionTree")}</h3>
              <RecursionTree callTree={view.callTree} currentFrame={currentFrame} active={resolved.active} />
            </section>
          )}
          <section className={`algo-pane${resolved.active.has("stdout") ? " is-hl" : ""}`} aria-label={ui.tr("algo.stdout")}>
            <h3 className="panel-title">{ui.tr("algo.stdout")}</h3>
            <pre className={`stdout${view.stdout ? "" : " is-empty"}`}>{view.stdout || "–"}</pre>
          </section>
        </div>
      </div>
    </div>
  );
}
