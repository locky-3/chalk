import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CodeVisual } from "@chalk/schema";
import { buildSandboxHtml, CODE_SANDBOX_PROTOCOL as P } from "@chalk/sims";
import { wrapThreeCjs } from "./three-wrap";
import { LockIcon } from "../../components/Icons";
import { Latex, LText } from "../../components/Markdown";
import { previewMarkReady, previewSetMetrics } from "../../lib/preview";
import { useReporter } from "../../lib/reporter-context";
import { useUi } from "../../lib/ui";
import { ParamSliders } from "../controls/ParamSliders";
import type { PanelProps } from "../types";

/**
 * Lazy library source: p5 or three (CJS build, wrapped); the sandbox has no network.
 * Relative paths: three's `exports` map has no sub-path for `three.cjs`, and a bare `?raw` import would
 * be pulled into Vite's dev dependency optimizer.
 */
async function loadLibSource(lib: CodeVisual["library"]): Promise<string | undefined> {
  if (lib === "p5") return (await import("../../../node_modules/p5/lib/p5.min.js?raw")).default;
  if (lib === "three") return wrapThreeCjs((await import("../../../node_modules/three/build/three.cjs?raw")).default);
  return undefined;
}

/** `code` visuals: a sandboxed iframe (`allow-scripts` only) plus equations, sliders and reported metrics. */
export default function CodePanel({ visual, locked, highlights, command, preview }: PanelProps<CodeVisual>) {
  const ui = useUi();
  const reporter = useReporter();
  const frame = useRef<HTMLIFrameElement>(null);
  const [lib, setLib] = useState<{ ready: boolean; source?: string | undefined; error?: string }>({ ready: visual.library === "vanilla" });
  const [params, setParams] = useState<Record<string, number>>({ ...visual.params });
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [frameReady, setFrameReady] = useState(false);
  const [sandboxError, setSandboxError] = useState<string | null>(null);
  const live = useRef({ params, highlights, command });
  live.current = { params, highlights, command };
  const metricBuf = useRef<Record<string, number>>({});

  useEffect(() => {
    let alive = true;
    if (visual.library === "vanilla") {
      setLib({ ready: true });
      return;
    }
    setLib({ ready: false });
    loadLibSource(visual.library)
      .then((source) => alive && setLib({ ready: true, source }))
      .catch((e: unknown) => alive && setLib({ ready: true, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
  }, [visual.library]);

  // The document is rebuilt only when the code, library or locale change; params flow through postMessage.
  const srcDoc = useMemo(
    () => {
      if (!lib.ready) return "";
      try {
        return buildSandboxHtml(visual, { locale: ui.locale, params: live.current.params, ...(lib.source ? { libSource: lib.source } : {}) });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return `<!doctype html><meta charset="utf-8"><body style="font:14px system-ui;color:#b00">${message.replace(/[<&]/g, "")}</body>`;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visual, ui.locale, lib],
  );

  const send = useCallback((msg: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage({ source: P.source, ...msg }, "*");
  }, []);

  // Messages from the sandbox.
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow) return;
      const d = ev.data as { source?: string; type?: string; metric?: string; value?: number; message?: string } | null;
      if (!d || d.source !== P.source) return;
      if (d.type === P.ready) {
        setFrameReady(true);
        setSandboxError(null);
        send({ type: "params", params: live.current.params });
        send({ type: "highlight", ids: [...live.current.highlights] });
        const c = live.current.command;
        if (c) send({ type: "step", index: c.seq, visualState: { ...(c.time !== undefined ? { time: c.time } : {}), ...(c.params ? { params: c.params } : {}), ...(c.playing !== undefined ? { playing: c.playing } : {}) } });
        requestAnimationFrame(() => requestAnimationFrame(previewMarkReady));
      } else if (d.type === P.report && typeof d.metric === "string" && typeof d.value === "number") {
        metricBuf.current[d.metric] = d.value;
        reporter.metric(d.metric, d.value);
        previewSetMetrics({ [d.metric]: d.value });
      } else if (d.type === P.error && typeof d.message === "string") {
        setSandboxError(d.message);
        reporter.error(`sandbox: ${d.message}`);
        console.error(`Sandbox error: ${d.message}`);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [reporter, send]);

  // Throttled readout (sketches may report at 60 Hz).
  useEffect(() => {
    const id = setInterval(() => setMetrics((prev) => (shallowEqual(prev, metricBuf.current) ? prev : { ...metricBuf.current })), 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setFrameReady(false);
  }, [srcDoc]);

  useEffect(() => {
    if (frameReady) send({ type: "params", params });
  }, [params, frameReady, send]);
  useEffect(() => {
    if (frameReady) send({ type: "highlight", ids: [...highlights] });
  }, [highlights, frameReady, send]);

  // Lesson steps: apply param overrides, forward the step to the sketch.
  const applied = useRef(-1);
  useEffect(() => {
    if (!command || locked || applied.current === command.seq) return;
    applied.current = command.seq;
    if (command.params) setParams((p) => ({ ...p, ...command.params }));
    if (frameReady) send({ type: "step", index: command.seq, visualState: { ...(command.time !== undefined ? { time: command.time } : {}), ...(command.params ? { params: command.params } : {}), ...(command.playing !== undefined ? { playing: command.playing } : {}) } });
  }, [command, locked, frameReady, send]);

  const onParam = useCallback(
    (name: string, value: number) => {
      setParams((p) => ({ ...p, [name]: value }));
      reporter.paramChange(name, value);
    },
    [reporter],
  );
  const reset = useCallback(() => setParams({ ...visual.params }), [visual.params]);

  return (
    <div className="code-panel">
      <div className="sandbox-frame-wrap">
        {!lib.ready ? (
          <div className="visual-loading"><div className="spinner" />{ui.tr("viz.loadingLibrary")}</div>
        ) : (
          <iframe ref={frame} className="sandbox-frame" title={ui.tr("a11y.visual")} sandbox="allow-scripts" srcDoc={srcDoc} referrerPolicy="no-referrer" />
        )}
      </div>
      {lib.error && <p className="viz-error" role="alert">{ui.tr("viz.failed", { message: lib.error })}</p>}
      {sandboxError && <p className="viz-error" role="alert">{ui.tr("viz.failed", { message: sandboxError })}</p>}
      <p className="sandbox-notice">
        <LockIcon width={13} height={13} /> {ui.tr("sim.sandboxNotice")}
      </p>

      <ParamSliders controls={visual.controls} params={params} defaults={visual.params} onChange={onParam} onReset={reset} disabled={locked} />

      <div className="readout" aria-label={ui.tr("sim.metrics")}>
        {visual.sanityMetrics.map((m) => {
          const value = metrics[m.name];
          return (
            <span className="readout-item" key={m.name} data-metric={m.name}>
              <LText text={m.label} inline />
              <b>{value === undefined ? "–" : ui.qty(value, m.unit, { digits: 3 })}</b>
            </span>
          );
        })}
      </div>

      <section className="equations" aria-label={ui.tr("sim.equations")}>
        <h3 className="panel-title">{ui.tr("sim.equations")}</h3>
        <ul>
          {visual.equations.map((eq, i) => (
            <li key={i}>
              <Latex latex={eq.latex} />
              {eq.description && (
                <div className="eq-desc">
                  <LText text={eq.description} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      {void preview}
    </div>
  );
}

function shallowEqual(a: Record<string, number>, b: Record<string, number>): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => a[k] === b[k]);
}
