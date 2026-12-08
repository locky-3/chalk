import type { Locale, LessonSection, StudentEvent } from "@chalk/schema";

type Distribute<T> = T extends unknown ? Omit<T, "lessonId" | "at" | "sessionId"> : never;
export type EventBody = Distribute<StudentEvent>;

export interface ReporterOptions {
  lessonId: string;
  sessionId?: string;
  /** Delivers one event (WebSocket, falling back to HTTP). */
  send: (event: StudentEvent) => void;
  now?: () => number;
  /** Debounce for param_change and trace_step (ms). */
  debounceMs?: number;
  /** Minimum gap between two `metric` events with the same name (ms). */
  metricThrottleMs?: number;
}

/**
 * Turns UI interactions into StudentEvents. Slider drags are debounced (only the settled value is
 * reported), sandbox metrics are throttled, and every event is stamped with lessonId/at/sessionId.
 */
export class EventReporter {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly latest = new Map<string, EventBody>();
  private readonly lastMetric = new Map<string, { at: number; value: number; pending?: ReturnType<typeof setTimeout> }>();
  private readonly seenSections = new Set<LessonSection>();
  private readonly debounceMs: number;
  private readonly metricMs: number;
  private readonly now: () => number;

  constructor(private readonly opts: ReporterOptions) {
    this.debounceMs = opts.debounceMs ?? 400;
    this.metricMs = opts.metricThrottleMs ?? 1000;
    this.now = opts.now ?? Date.now;
  }

  private emit(body: EventBody): void {
    const event = { ...body, lessonId: this.opts.lessonId, at: this.now(), ...(this.opts.sessionId ? { sessionId: this.opts.sessionId } : {}) } as StudentEvent;
    this.opts.send(event);
  }

  private debounced(key: string, body: EventBody): void {
    this.latest.set(key, body);
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        const b = this.latest.get(key);
        this.latest.delete(key);
        if (b) this.emit(b);
      }, this.debounceMs),
    );
  }

  /** Send everything that is still waiting (page hide, lesson swap, unmount). */
  flush(): void {
    for (const [key, timer] of this.timers) {
      clearTimeout(timer);
      const b = this.latest.get(key);
      if (b) this.emit(b);
    }
    this.timers.clear();
    this.latest.clear();
    for (const [name, m] of this.lastMetric) {
      if (m.pending) {
        clearTimeout(m.pending);
        delete m.pending;
        this.emit({ type: "metric", name, value: m.value });
      }
    }
  }

  dispose(): void {
    this.flush();
  }

  lessonOpened(locale: Locale): void {
    this.emit({ type: "lesson_opened", locale });
  }
  /** Once per section per lesson. */
  sectionView(section: LessonSection): void {
    if (this.seenSections.has(section)) return;
    this.seenSections.add(section);
    this.emit({ type: "section_view", section });
  }
  prediction(guess: { option?: number; text?: string }): void {
    this.emit({ type: "prediction", ...(guess.option !== undefined ? { option: guess.option } : {}), ...(guess.text ? { text: guess.text.slice(0, 2000) } : {}) });
  }
  paramChange(param: string, value: number): void {
    this.debounced(`param:${param}`, { type: "param_change", param, value });
  }
  stepView(index: number): void {
    this.emit({ type: "step_view", index });
  }
  traceStep(index: number): void {
    this.debounced("trace", { type: "trace_step", index });
  }
  playback(playing: boolean, time?: number): void {
    this.emit({ type: "playback", playing, ...(time !== undefined ? { time } : {}) });
  }
  checkAnswer(answer: string, correct?: boolean): void {
    this.emit({ type: "check_answer", answer: answer.slice(0, 2000), ...(correct !== undefined ? { correct } : {}) });
  }
  localeChange(locale: Locale): void {
    this.emit({ type: "locale_change", locale });
  }
  /** Leading + trailing throttle per metric name; unchanged values are dropped. */
  metric(name: string, value: number): void {
    if (!Number.isFinite(value) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return;
    const t = this.now();
    const prev = this.lastMetric.get(name);
    if (!prev) {
      this.lastMetric.set(name, { at: t, value });
      this.emit({ type: "metric", name, value });
      return;
    }
    if (prev.value === value && !prev.pending) return;
    prev.value = value;
    if (t - prev.at >= this.metricMs) {
      if (prev.pending) clearTimeout(prev.pending);
      delete prev.pending;
      prev.at = t;
      this.emit({ type: "metric", name, value });
    } else if (!prev.pending) {
      prev.pending = setTimeout(() => {
        const cur = this.lastMetric.get(name);
        if (!cur) return;
        delete cur.pending;
        cur.at = this.now();
        this.emit({ type: "metric", name, value: cur.value });
      }, this.metricMs - (t - prev.at));
    }
  }
  error(message: string): void {
    this.emit({ type: "error", message: message.slice(0, 4000) });
  }
}

/** Reporter that drops everything (previews, examples without a server). */
export class NullReporter extends EventReporter {
  constructor() {
    super({ lessonId: "", send: () => undefined });
  }
}

export function newSessionId(): string {
  try {
    return globalThis.crypto?.randomUUID?.() ?? `s-${Math.random().toString(36).slice(2, 10)}`;
  } catch {
    return `s-${Math.random().toString(36).slice(2, 10)}`;
  }
}
