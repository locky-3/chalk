import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Lesson, LessonSection } from "@chalk/schema";
import { LText, Latex } from "./Markdown";
import { BulbIcon, CheckIcon, ChevronLeft, ChevronRight, CrossIcon } from "./Icons";
import { useUi } from "../lib/ui";
import type { CheckOutcome } from "../lib/live";

export function Section({ id, title, children, className = "" }: { id: LessonSection; title: string; children: ReactNode; className?: string }) {
  const hid = useId();
  return (
    <section data-section={id} aria-labelledby={hid} className={`card section section-${id} ${className}`}>
      <h2 id={hid} className="section-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

/* --------------------------------------------------------------- hook */

export function HookSection({ lesson }: { lesson: Lesson }) {
  const ui = useUi();
  return (
    <section data-section="hook" aria-label={ui.tr("section.hook")} className="hook">
      <p className="eyebrow">{ui.tr("section.hook")}</p>
      <div className="hook-text">
        <LText text={lesson.hook} />
      </div>
    </section>
  );
}

/* --------------------------------------------------------- prediction */

export interface Guess {
  option?: number;
  text?: string;
}

export function PredictionSection({ prediction, committed, onCommit }: { prediction: NonNullable<Lesson["prediction"]>; committed: Guess | null; onCommit: (guess: Guess) => void }) {
  const ui = useUi();
  const [option, setOption] = useState<number | null>(null);
  const [text, setText] = useState("");
  const name = useId();
  const options = prediction.options;
  const canCommit = options ? option !== null : text.trim().length > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!canCommit) return;
    onCommit(options ? { option: option! } : { text: text.trim() });
  };

  const guessOption = committed?.option;
  const correct = prediction.correctOption !== undefined && guessOption !== undefined ? guessOption === prediction.correctOption : undefined;

  return (
    <Section id="prediction" title={ui.tr("section.prediction")}>
      <div className="prediction-q">
        <LText text={prediction.question} />
      </div>
      {!committed ? (
        <form onSubmit={submit} className="prediction-form">
          <p className="muted small">{ui.tr("prediction.prompt")}</p>
          {options ? (
            <div role="radiogroup" aria-label={ui.tr("section.prediction")} className="choice-list">
              {options.map((o, i) => (
                <label key={i} className={`choice${option === i ? " is-selected" : ""}`}>
                  <input type="radio" name={name} checked={option === i} onChange={() => setOption(i)} />
                  <span className="choice-dot" aria-hidden />
                  <span className="choice-text">
                    <LText text={o} inline />
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <textarea className="input" rows={2} value={text} placeholder={ui.tr("prediction.placeholder")} aria-label={ui.tr("prediction.placeholder")} onChange={(e) => setText(e.target.value)} />
          )}
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={!canCommit}>
              {ui.tr("prediction.commit")}
            </button>
          </div>
        </form>
      ) : (
        <div className="prediction-result" aria-live="polite">
          <p className="your-guess">
            <span className="muted">{ui.tr("prediction.yourGuess")}:</span>{" "}
            <strong>{options && guessOption !== undefined ? <LText text={options[guessOption]} inline /> : committed.text}</strong>
          </p>
          {correct !== undefined && (
            <div className={`callout ${correct ? "callout-good" : "callout-bad"}`} data-testid="prediction-feedback" data-correct={correct}>
              {correct ? <CheckIcon /> : <CrossIcon />}
              <span>{correct ? ui.tr("prediction.correct") : ui.tr("prediction.incorrect")}</span>
            </div>
          )}
          {prediction.reveal && (
            <div className="reveal">
              <LText text={prediction.reveal} />
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

/* -------------------------------------------------------------- steps */

export function StepsSection({ lesson, index, onGo }: { lesson: Lesson; index: number; onGo: (index: number) => void }) {
  const ui = useUi();
  const total = lesson.steps.length;
  const step = lesson.steps[index]!;
  return (
    <Section id="steps" title={ui.tr("section.steps")}>
      <div className="stepper" role="group" aria-label={ui.tr("steps.nav")}>
        <div className="stepper-bar">
          <span className="step-counter" aria-live="polite" data-testid="step-counter">
            {ui.tr("steps.counter", { current: index + 1, total })}
          </span>
          <div className="step-dots">
            {lesson.steps.map((_, i) => (
              <button key={i} type="button" className={`step-dot${i === index ? " is-current" : ""}${i < index ? " is-done" : ""}`} aria-label={ui.tr("steps.goTo", { n: i + 1 })} aria-current={i === index ? "step" : undefined} onClick={() => onGo(i)} />
            ))}
          </div>
        </div>
        <div className="step-body" key={index}>
          <LText text={step.text} />
          {step.latex && (
            <div className="step-latex">
              <Latex latex={step.latex} />
            </div>
          )}
        </div>
        <div className="stepper-nav">
          <button type="button" className="btn" onClick={() => onGo(index - 1)} disabled={index === 0}>
            <ChevronLeft /> {ui.tr("steps.prev")}
          </button>
          <span className="muted small kbd-hint">
            <kbd>←</kbd> <kbd>→</kbd>
          </span>
          <button type="button" className="btn btn-primary" onClick={() => onGo(index + 1)} disabled={index === total - 1}>
            {ui.tr("steps.next")} <ChevronRight />
          </button>
        </div>
        <p className="sr-only">{ui.tr("steps.keyboardHint")}</p>
      </div>
    </Section>
  );
}

/* ----------------------------------------------------- misconceptions */

export function MisconceptionsSection({ items }: { items: Lesson["misconceptions"] }) {
  const ui = useUi();
  if (items.length === 0) return null;
  return (
    <Section id="misconceptions" title={ui.tr("section.misconceptions")}>
      <ul className="misconceptions">
        {items.map((m, i) => (
          <li key={i}>
            <span className="miss-icon" aria-hidden>
              <CrossIcon />
            </span>
            <div>
              <LText text={m} />
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* -------------------------------------------------------------- check */

type CheckState = { status: "idle" } | { status: "checking" } | { status: "done"; outcome: CheckOutcome } | { status: "offline"; message: string };

const OFFLINE_ERRORS = new Set(["offline", "timeout", "connection closed"]);

export function CheckSection({ check, onSubmit }: { check: Lesson["check"]; onSubmit: (answer: string) => Promise<CheckOutcome> }) {
  const ui = useUi();
  const [answer, setAnswer] = useState("");
  const [choice, setChoice] = useState<number | null>(null);
  const [state, setState] = useState<CheckState>({ status: "idle" });
  const [hint, setHint] = useState(false);
  const name = useId();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const isChoice = check.answerType === "choice";
  const value = isChoice ? (choice === null ? "" : String(choice)) : answer.trim();
  const checking = state.status === "checking";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!value || checking) return;
    setState({ status: "checking" });
    const outcome = await onSubmit(value);
    if (!mounted.current) return;
    if (outcome.error) setState({ status: "offline", message: OFFLINE_ERRORS.has(outcome.error) ? ui.tr("check.offline") : outcome.error });
    else setState({ status: "done", outcome });
  };

  const done = state.status === "done" ? state.outcome : null;

  return (
    <Section id="check" title={ui.tr("section.check")}>
      <div className="check-q">
        <LText text={check.question} />
      </div>
      <form onSubmit={submit} className="check-form">
        {isChoice ? (
          <div role="radiogroup" aria-label={ui.tr("check.choose")} className="choice-list">
            {(check.options ?? []).map((o, i) => (
              <label key={i} className={`choice${choice === i ? " is-selected" : ""}`}>
                <input type="radio" name={name} checked={choice === i} onChange={() => setChoice(i)} />
                <span className="choice-dot" aria-hidden />
                <span className="choice-text">
                  <LText text={o} inline />
                </span>
              </label>
            ))}
          </div>
        ) : (
          <div className="answer-row">
            <input
              className={`input${check.answerType === "expression" ? " input-mono" : ""}`}
              type="text"
              inputMode={check.answerType === "number" ? "decimal" : "text"}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={answer}
              placeholder={ui.tr("check.placeholder")}
              aria-label={ui.tr("check.yourAnswer")}
              onChange={(e) => setAnswer(e.target.value)}
            />
            {check.unit && (
              <span className="unit-chip" title={ui.tr("check.unit", { unit: check.unit })}>
                {check.unit}
              </span>
            )}
          </div>
        )}
        <div className="row row-wrap">
          <button type="submit" className="btn btn-primary" disabled={!value || checking}>
            {checking ? ui.tr("check.checking") : ui.tr("check.submit")}
          </button>
          {check.hint && !hint && (
            <button type="button" className="btn btn-ghost" onClick={() => setHint(true)}>
              <BulbIcon /> {ui.tr("check.hint")}
            </button>
          )}
        </div>
      </form>

      {hint && check.hint && (
        <div className="callout callout-info" data-testid="check-hint">
          <BulbIcon />
          <div>
            <strong className="callout-title">{ui.tr("check.hintLabel")}</strong>
            <LText text={check.hint} />
          </div>
        </div>
      )}

      <div className="check-result" aria-live="polite" aria-atomic="true">
        {state.status === "offline" && (
          <div className="callout callout-warn" data-testid="check-error">
            <CrossIcon />
            <span>{ui.tr("check.error", { message: state.message })}</span>
          </div>
        )}
        {done && (
          <div className={`callout ${done.correct ? "callout-good" : "callout-bad"}`} data-testid="check-result" data-correct={done.correct}>
            {done.correct ? <CheckIcon /> : <CrossIcon />}
            <div className="callout-body">
              <strong className="callout-title">{done.correct ? ui.tr("check.correct") : ui.tr("check.incorrect")}</strong>
              {done.normalized && <p className="normalized">{ui.tr("check.normalized", { value: done.normalized })}</p>}
              {done.feedback && <LText text={done.feedback} />}
              {done.correct && check.explanation && (
                <div className="explanation">
                  <strong>{ui.tr("check.explanation")}</strong>
                  <LText text={check.explanation} />
                </div>
              )}
              {check.unit && done.correct && <p className="muted small">{ui.tr("check.unit", { unit: check.unit })}</p>}
              <p className="verified">
                <CheckIcon /> {ui.tr("check.verifiedBy")}
              </p>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------ summary */

export function SummarySection({ summary }: { summary: Lesson["summary"] }) {
  const ui = useUi();
  return (
    <Section id="summary" title={ui.tr("section.summary")} className="section-summary">
      <LText text={summary} />
    </Section>
  );
}
