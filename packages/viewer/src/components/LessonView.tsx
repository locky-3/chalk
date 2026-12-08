import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Lesson, LessonSection, Locale } from "@chalk/schema";
import { CheckSection, HookSection, MisconceptionsSection, PredictionSection, StepsSection, SummarySection, type Guess } from "./LessonSections";
import { ErrorBoundary } from "./ErrorBoundary";
import { EventReporter, NullReporter, newSessionId } from "../lib/events";
import { clampStep, commandForStep, isTypingTarget } from "../lib/flow";
import type { LiveClient } from "../lib/live";
import { previewSetLesson } from "../lib/preview";
import { prefersReducedMotion } from "./../lib/locale";
import type { ViewerQuery } from "../lib/query";
import { ReporterContext } from "../lib/reporter-context";
import { makeEventSender } from "../lib/transport";
import { useUi } from "../lib/ui";
import type { VisualCommand } from "../visuals/types";

const VisualPanel = lazy(() => import("../visuals/VisualPanel"));

const sessionId = newSessionId();

export function LessonView({ lesson, locale, live, query }: { lesson: Lesson; locale: Locale; live: LiveClient | null; query: ViewerQuery }) {
  const ui = useUi();
  const preview = query.preview;

  const reporter = useMemo(
    () => (preview ? new NullReporter() : new EventReporter({ lessonId: lesson.id, sessionId, send: makeEventSender(live, { http: !query.example }) })),
    [lesson.id, live, preview, query.example],
  );
  useEffect(() => {
    const onHide = () => reporter.flush();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      reporter.dispose();
    };
  }, [reporter]);

  // lesson_opened + locale_change
  const prevLocale = useRef<Locale | null>(null);
  useEffect(() => {
    if (prevLocale.current === null) reporter.lessonOpened(locale);
    else if (prevLocale.current !== locale) reporter.localeChange(locale);
    prevLocale.current = locale;
  }, [locale, reporter]);

  useEffect(() => {
    if (preview) previewSetLesson(lesson.id);
    const onError = (e: ErrorEvent) => reporter.error(e.message || String(e.error));
    const onRejection = (e: PromiseRejectionEvent) => reporter.error(`Unhandled rejection: ${String((e.reason as Error | undefined)?.message ?? e.reason)}`);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [lesson.id, preview, reporter]);

  /* ------------------------------------------------------------- flow */
  const [guess, setGuess] = useState<Guess | null>(null);
  const unlocked = preview || !lesson.prediction || guess !== null;
  const [stepIndex, setStepIndex] = useState(0);
  const [command, setCommand] = useState<VisualCommand | null>(null);
  const seq = useRef(0);
  const started = useRef(false);
  const total = lesson.steps.length;

  const applyStep = useCallback(
    (index: number, report: boolean) => {
      const i = clampStep(index, total);
      setStepIndex(i);
      seq.current += 1;
      setCommand(commandForStep(lesson, i, seq.current, { preview, time: query.time, first: !started.current, reducedMotion: prefersReducedMotion() }));
      started.current = true;
      if (report) reporter.stepView(i);
    },
    [lesson, total, preview, query.time, reporter],
  );

  // Unlocking applies the first step (or `&step=` in a preview).
  useEffect(() => {
    if (unlocked && !started.current) applyStep(preview && query.step !== undefined ? query.step : 0, !preview);
  }, [unlocked, applyStep, preview, query.step]);

  const go = useCallback(
    (index: number) => {
      const i = clampStep(index, total);
      if (i !== stepIndex) applyStep(i, true);
    },
    [applyStep, stepIndex, total],
  );

  useEffect(() => {
    if (!unlocked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      go(stepIndex + (e.key === "ArrowRight" ? 1 : -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [unlocked, go, stepIndex]);

  const commit = useCallback(
    (g: Guess) => {
      setGuess(g);
      reporter.prediction(g);
    },
    [reporter],
  );

  const onCheck = useCallback(
    async (answer: string) => {
      reporter.checkAnswer(answer);
      if (!live) return { correct: false, error: "offline" };
      return live.check(lesson.id, answer, locale);
    },
    [live, lesson.id, locale, reporter],
  );

  // section_view
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) if (en.isIntersecting) reporter.sectionView((en.target as HTMLElement).dataset.section as LessonSection);
      },
      { threshold: 0.35 },
    );
    el.querySelectorAll("[data-section]").forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [reporter, unlocked]);

  const highlights = unlocked ? (lesson.steps[stepIndex]?.highlight ?? []) : [];

  return (
    <ReporterContext.Provider value={reporter}>
      <div className="layout" ref={root} data-unlocked={unlocked}>
        <main id="lesson" className="text-pane" aria-label={ui.tr("a11y.lesson")} tabIndex={-1}>
          <HookSection lesson={lesson} />
          {lesson.prediction && <PredictionSection prediction={lesson.prediction} committed={guess} onCommit={commit} />}
          {unlocked && (
            <>
              <StepsSection lesson={lesson} index={stepIndex} onGo={go} />
              <MisconceptionsSection items={lesson.misconceptions} />
              <CheckSection check={lesson.check} onSubmit={onCheck} />
              <SummarySection summary={lesson.summary} />
            </>
          )}
        </main>
        <aside className="visual-pane" data-section={unlocked ? "explore" : undefined} aria-label={ui.tr("a11y.visual")}>
          <ErrorBoundary
            resetKey={lesson.id}
            onError={(m) => reporter.error(m)}
            fallback={(message, reset) => (
              <div className="error-card" role="alert">
                <strong>{ui.tr("app.error")}</strong>
                <pre>{message}</pre>
                <button type="button" className="btn btn-sm" onClick={reset} style={{ marginTop: 10 }}>
                  {ui.tr("app.reload")}
                </button>
              </div>
            )}
          >
            <Suspense fallback={<div className="visual-loading"><div className="spinner" />{ui.tr("viz.loading")}</div>}>
              <VisualPanel visual={lesson.visual} locked={!unlocked} highlights={highlights} command={command} preview={preview} />
            </Suspense>
          </ErrorBoundary>
        </aside>
      </div>
    </ReporterContext.Provider>
  );
}
