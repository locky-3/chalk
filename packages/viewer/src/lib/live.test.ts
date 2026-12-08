import { describe, expect, it, vi } from "vitest";
import { Lesson } from "@chalk/schema";
import example from "../../../../examples/projectile-range-45.json";
import { LiveClient, backoffDelay, defaultWsUrl, parseServerMessage } from "./live";

class FakeSocket {
  static instances: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
}

describe("parseServerMessage", () => {
  const lesson = Lesson.parse(example);
  it("accepts hello, lesson and check_result", () => {
    expect(parseServerMessage(JSON.stringify({ type: "hello", serverVersion: "1", lessonIds: ["a"] }))?.type).toBe("hello");
    expect(parseServerMessage(JSON.stringify({ type: "lesson", lesson }))?.type).toBe("lesson");
    expect(parseServerMessage(JSON.stringify({ type: "check_result", requestId: "r", correct: true, normalized: "40.77" }))?.type).toBe("check_result");
  });
  it("rejects garbage, unknown types and invalid lessons", () => {
    expect(parseServerMessage("not json")).toBeNull();
    expect(parseServerMessage(JSON.stringify({ type: "nope" }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ type: "lesson", lesson: { id: "x" } }))).toBeNull();
    expect(parseServerMessage(42)).toBeNull();
  });
});

describe("backoff and url", () => {
  it("grows exponentially up to 10 s", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(backoffDelay)).toEqual([500, 1000, 2000, 4000, 8000, 10000, 10000]);
  });
  it("derives ws(s)://host/ws", () => {
    expect(defaultWsUrl({ protocol: "http:", host: "127.0.0.1:4747" })).toBe("ws://127.0.0.1:4747/ws");
    expect(defaultWsUrl({ protocol: "https:", host: "chalk.example" })).toBe("wss://chalk.example/ws");
  });
});

describe("LiveClient", () => {
  const make = (extra: Partial<ConstructorParameters<typeof LiveClient>[0]> = {}) => {
    FakeSocket.instances = [];
    const onLesson = vi.fn();
    const onStatus = vi.fn();
    const client = new LiveClient({ url: "ws://x/ws", WebSocketImpl: FakeSocket as unknown as typeof WebSocket, random: () => 0.5, onLesson, onStatus, ...extra });
    client.connect();
    return { client, onLesson, onStatus, socket: () => FakeSocket.instances[FakeSocket.instances.length - 1]! };
  };

  it("says hello on open and hot-swaps lessons", () => {
    const { client, onLesson, onStatus, socket } = make();
    socket().open();
    expect(onStatus).toHaveBeenCalledWith(true);
    expect(JSON.parse(socket().sent[0]!)).toMatchObject({ type: "hello" });
    socket().onmessage?.({ data: JSON.stringify({ type: "lesson", lesson: example }) });
    expect(onLesson).toHaveBeenCalledTimes(1);
    client.close();
  });

  it("sends events and resolves check requests by requestId", async () => {
    const { client, socket } = make();
    socket().open();
    const pending = client.check("demo", "40,77", "pl");
    const sent = JSON.parse(socket().sent[1]!);
    expect(sent).toMatchObject({ type: "check", lessonId: "demo", answer: "40,77", locale: "pl" });
    socket().onmessage?.({ data: JSON.stringify({ type: "check_result", requestId: sent.requestId, correct: true, normalized: "40.77" }) });
    await expect(pending).resolves.toEqual({ correct: true, normalized: "40.77" });
    expect(client.sendEvent({ type: "step_view", lessonId: "demo", at: 1, index: 0 })).toBe(true);
    client.close();
  });

  it("reports an error instead of grading when offline", async () => {
    const { client } = make();
    await expect(client.check("demo", "1", "en")).resolves.toMatchObject({ error: "offline" });
    expect(client.sendEvent({ type: "step_view", lessonId: "demo", at: 1, index: 0 })).toBe(false);
    client.close();
  });

  it("times out a check that never answers", async () => {
    vi.useFakeTimers();
    const { client, socket } = make({ checkTimeoutMs: 1000 });
    socket().open();
    const p = client.check("demo", "1", "en");
    vi.advanceTimersByTime(1100);
    await expect(p).resolves.toMatchObject({ error: "timeout" });
    client.close();
    vi.useRealTimers();
  });

  it("reconnects with backoff after a drop", () => {
    vi.useFakeTimers();
    const { client, onStatus, socket } = make();
    socket().open();
    socket().close();
    expect(onStatus).toHaveBeenLastCalledWith(false);
    expect(FakeSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(600);
    expect(FakeSocket.instances).toHaveLength(2);
    client.close();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.instances).toHaveLength(2);
    vi.useRealTimers();
  });
});
