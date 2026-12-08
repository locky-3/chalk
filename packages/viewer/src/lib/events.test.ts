import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StudentEvent } from "@chalk/schema";
import { StudentEvent as StudentEventSchema } from "@chalk/schema";
import { EventReporter } from "./events";

function setup(opts: { debounceMs?: number; metricThrottleMs?: number } = {}) {
  const sent: StudentEvent[] = [];
  const reporter = new EventReporter({ lessonId: "demo", sessionId: "s1", send: (e) => sent.push(e), now: () => Date.now(), ...opts });
  return { sent, reporter };
}

describe("EventReporter", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("stamps events and produces schema-valid payloads", () => {
    const { sent, reporter } = setup();
    reporter.lessonOpened("pl");
    reporter.prediction({ option: 1 });
    reporter.stepView(2);
    reporter.playback(true, 1.5);
    reporter.checkAnswer("40,77");
    reporter.error("boom");
    expect(sent.map((e) => e.type)).toEqual(["lesson_opened", "prediction", "step_view", "playback", "check_answer", "error"]);
    for (const e of sent) {
      expect(e.lessonId).toBe("demo");
      expect(e.sessionId).toBe("s1");
      expect(StudentEventSchema.safeParse(e).success).toBe(true);
    }
  });

  it("debounces param_change: only the settled value is sent (~400 ms)", () => {
    const { sent, reporter } = setup();
    reporter.paramChange("angle", 30);
    vi.advanceTimersByTime(300);
    reporter.paramChange("angle", 35);
    vi.advanceTimersByTime(300);
    reporter.paramChange("angle", 45);
    expect(sent).toHaveLength(0);
    vi.advanceTimersByTime(400);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: "param_change", param: "angle", value: 45 });
  });

  it("debounces each param independently and flushes on demand", () => {
    const { sent, reporter } = setup();
    reporter.paramChange("angle", 10);
    reporter.paramChange("speed", 5);
    reporter.flush();
    expect(sent.map((e) => (e as { param?: string }).param).sort()).toEqual(["angle", "speed"]);
    vi.advanceTimersByTime(1000);
    expect(sent).toHaveLength(2);
  });

  it("reports each section once", () => {
    const { sent, reporter } = setup();
    reporter.sectionView("hook");
    reporter.sectionView("hook");
    reporter.sectionView("steps");
    expect(sent).toHaveLength(2);
  });

  it("throttles metrics per name, keeps the latest value, drops unchanged ones", () => {
    const { sent, reporter } = setup({ metricThrottleMs: 1000 });
    reporter.metric("energy", 1);
    reporter.metric("energy", 2);
    reporter.metric("energy", 3);
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ type: "metric", name: "energy", value: 3 });
    reporter.metric("energy", 3);
    vi.advanceTimersByTime(5000);
    expect(sent).toHaveLength(2);
    reporter.metric("other", 7);
    expect(sent).toHaveLength(3);
  });

  it("ignores non-finite metrics and invalid names", () => {
    const { sent, reporter } = setup();
    reporter.metric("energy", Number.NaN);
    reporter.metric("not valid", 1);
    expect(sent).toHaveLength(0);
  });
});
