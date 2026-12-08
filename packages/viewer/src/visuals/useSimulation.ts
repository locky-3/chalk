import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MathVisual, OdeVisual, WorldVisual } from "@chalk/schema";
import type { AnyFrame as Frame, AnySimulation as SimulationInstance } from "../adapters/engines";
import { createSimulation, resolveEngine } from "../adapters/engines";
import { useReporter } from "../lib/reporter-context";
import type { VisualCommand } from "./types";

export type SimVisual = OdeVisual | WorldVisual | MathVisual;

export interface SimController {
  status: "loading" | "ready" | "error";
  error: string | null;
  sim: SimulationInstance | null;
  /** Current value of every param (the animated one follows the time for `math.animate`). */
  params: Record<string, number>;
  defaults: Record<string, number>;
  t: number;
  duration: number;
  playing: boolean;
  rate: number;
  frame: Frame | null;
  /** The frame at the end of the run: ghost trails and full plot curves. */
  endFrame: Frame | null;
  /** Student-driven slider change. */
  setParam: (name: string, value: number) => void;
  resetParams: () => void;
  seek: (t: number) => void;
  setPlaying: (playing: boolean) => void;
  toggle: () => void;
  restart: () => void;
  setRate: (rate: number) => void;
  halted: boolean;
  haltReason: string | undefined;
}

function playbackOf(v: SimVisual): { rate: number; loop: boolean } {
  if (v.kind === "math") return { rate: 1, loop: v.animate?.loop ?? true };
  return { rate: v.playbackRate ?? 1, loop: v.loop ?? false };
}

/** Owns the simulation instance, the clock (requestAnimationFrame) and the params of a time-based visual. */
export function useSimulation(visual: SimVisual, command: VisualCommand | null, active: boolean, preview: boolean, onFirstFrame: () => void): SimController {
  const reporter = useReporter();
  const [status, setStatus] = useState<SimController["status"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const [sim, setSim] = useState<SimulationInstance | null>(null);
  const [params, setParams] = useState<Record<string, number>>({ ...visual.params });
  const [version, setVersion] = useState(0);
  const [t, setT] = useState(0);
  const [playing, setPlayingState] = useState(false);
  const [rate, setRate] = useState(1);
  const tRef = useRef(0);
  const playingRef = useRef(false);
  const simRef = useRef<SimulationInstance | null>(null);
  const defaults = visual.params;
  const { rate: baseRate, loop } = playbackOf(visual);
  const animate = visual.kind === "math" ? visual.animate : undefined;

  /* ---- create the simulation (engine may need async init) */
  useEffect(() => {
    let cancelled = false;
    let created: SimulationInstance | null = null;
    setStatus("loading");
    setError(null);
    setT(0);
    tRef.current = 0;
    playingRef.current = false;
    setPlayingState(false);
    setParams({ ...visual.params });
    resolveEngine(visual.kind)
      .then((engine) => {
        if (cancelled) return;
        if (!engine) throw new Error(`No runtime engine for "${visual.kind}"`);
        created = createSimulation(engine, visual, visual.params);
        simRef.current = created;
        setSim(created);
        setParams({ ...created.params });
        setStatus("ready");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
        setStatus("error");
      });
    return () => {
      cancelled = true;
      created?.dispose();
      simRef.current = null;
      setSim(null);
    };
  }, [visual]);

  const duration = sim?.duration ?? 0;

  const animValue = useCallback(
    (time: number) => (animate ? animate.from + (animate.to - animate.from) * (animate.duration > 0 ? Math.min(1, time / animate.duration) : 0) : 0),
    [animate],
  );

  const frame = useMemo<Frame | null>(() => {
    if (!sim) return null;
    if (animate) sim.setParams({ [animate.param]: animValue(t) });
    return sim.sample(t);
    // `version` invalidates after param edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim, t, version, animate, animValue]);

  const endFrame = useMemo<Frame | null>(() => {
    if (!sim || visual.kind === "math") return null;
    return sim.sample(sim.duration);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim, version, visual.kind]);

  /* ---- first frame -> ready for previews */
  // Not cancelled when the frame changes (e.g. step 0 applying visualState params right after the first
  // frame): otherwise `ready` would never flip. Only a visual swap or unmount cancels it.
  const reported = useRef(false);
  const readyRaf = useRef(0);
  useEffect(() => {
    if (frame && !reported.current) {
      reported.current = true;
      readyRaf.current = requestAnimationFrame(() => {
        readyRaf.current = requestAnimationFrame(() => {
          readyRaf.current = 0;
          onFirstFrame();
        });
      });
    }
  }, [frame, onFirstFrame]);
  useEffect(() => {
    reported.current = false;
    return () => {
      if (readyRaf.current) cancelAnimationFrame(readyRaf.current);
      readyRaf.current = 0;
    };
  }, [visual]);

  /* ---- clock */
  useEffect(() => {
    if (!playing || !sim || preview) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const end = simRef.current?.duration ?? 0;
      let next = tRef.current + dt * rate * baseRate;
      if (next >= end) {
        if (loop && end > 0) next = next % end;
        else {
          next = end;
          playingRef.current = false;
          setPlayingState(false);
        }
      }
      tRef.current = next;
      setT(next);
      if (playingRef.current) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, sim, rate, baseRate, loop, preview]);

  const setPlaying = useCallback(
    (next: boolean) => {
      if (next && simRef.current && tRef.current >= simRef.current.duration - 1e-9 && !loop) {
        tRef.current = 0;
        setT(0);
      }
      playingRef.current = next;
      setPlayingState(next);
    },
    [loop],
  );

  const seek = useCallback((time: number) => {
    const end = simRef.current?.duration ?? 0;
    const clamped = Math.max(0, Math.min(time, end));
    tRef.current = clamped;
    setT(clamped);
  }, []);

  const setParam = useCallback(
    (name: string, value: number) => {
      if (animate && name === animate.param) {
        seek(((value - animate.from) / (animate.to - animate.from || 1)) * animate.duration);
      } else {
        setParams((p) => ({ ...p, [name]: value }));
        simRef.current?.setParams({ [name]: value });
        setVersion((v) => v + 1);
        const end = simRef.current?.duration ?? 0;
        if (tRef.current > end) seek(end);
      }
      reporter.paramChange(name, value);
    },
    [animate, reporter, seek],
  );

  const resetParams = useCallback(() => {
    setParams({ ...defaults });
    simRef.current?.setParams({ ...defaults });
    setVersion((v) => v + 1);
    for (const [k, v] of Object.entries(defaults)) reporter.paramChange(k, v);
  }, [defaults, reporter]);

  /* ---- lesson-driven commands (step visualState) */
  const applied = useRef(-1);
  useEffect(() => {
    if (!sim || !command || !active || applied.current === command.seq) return;
    applied.current = command.seq;
    if (command.params) {
      setParams((p) => ({ ...p, ...command.params }));
      sim.setParams(command.params);
      setVersion((v) => v + 1);
    }
    if (command.time !== undefined) {
      seek(command.time);
      if (command.playing === undefined) setPlaying(false);
    }
    if (command.playing !== undefined && !preview) setPlaying(command.playing);
  }, [sim, command, active, preview, seek, setPlaying]);

  const toggle = useCallback(() => {
    const next = !playingRef.current;
    setPlaying(next);
    reporter.playback(next, tRef.current);
  }, [reporter, setPlaying]);

  const restart = useCallback(() => {
    seek(0);
    setPlaying(true);
    reporter.playback(true, 0);
  }, [reporter, seek, setPlaying]);

  const effectiveParams = useMemo(() => (animate ? { ...params, [animate.param]: animValue(t) } : params), [params, animate, animValue, t]);

  return {
    status,
    error,
    sim,
    params: effectiveParams,
    defaults,
    t,
    duration,
    playing,
    rate,
    frame,
    endFrame,
    setParam,
    resetParams,
    seek,
    setPlaying,
    toggle,
    restart,
    setRate,
    halted: frame?.halted ?? false,
    haltReason: frame?.haltReason,
  };
}
