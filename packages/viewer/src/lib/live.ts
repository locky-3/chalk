import { ServerMessage, type ClientMessage, type Lesson, type Locale, type LocalizedText, type StudentEvent } from "@chalk/schema";

/** Parse one WebSocket frame. Returns null for anything that is not a valid ServerMessage. */
export function parseServerMessage(raw: unknown): ServerMessage | null {
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const parsed = ServerMessage.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** Reconnect delay: 0.5 s, 1 s, 2 s, ... capped at 10 s (jitter is added by the caller). */
export function backoffDelay(attempt: number): number {
  return Math.min(10_000, 500 * 2 ** Math.max(0, attempt));
}

export interface CheckOutcome {
  correct: boolean;
  normalized?: string;
  feedback?: LocalizedText;
  error?: string;
}

export interface LiveHandlers {
  onLesson?: (lesson: Lesson) => void;
  onStatus?: (connected: boolean) => void;
  onHello?: (info: { serverVersion: string; lessonIds: string[] }) => void;
}

export interface LiveOptions extends LiveHandlers {
  /** Defaults to `ws(s)://<host>/ws`. */
  url?: string;
  clientVersion?: string;
  WebSocketImpl?: typeof WebSocket;
  /** Random source for jitter (tests). */
  random?: () => number;
  /** Timeout for a pending `check` request. */
  checkTimeoutMs?: number;
}

export function defaultWsUrl(loc: Pick<Location, "protocol" | "host"> = location): string {
  return `${loc.protocol === "https:" ? "wss:" : "ws:"}//${loc.host}/ws`;
}

let counter = 0;
export function newRequestId(): string {
  counter += 1;
  return `chk-${Date.now().toString(36)}-${counter}`;
}

/**
 * WebSocket client for the Chalk server: hot-swapped lessons in, student events and check requests out.
 * Reconnects with exponential backoff until `close()`.
 */
export class LiveClient {
  private ws: WebSocket | null = null;
  private closed = false;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly pending = new Map<string, { resolve: (r: CheckOutcome) => void; timer: ReturnType<typeof setTimeout> }>();
  private lessonId: string | undefined;
  connected = false;

  constructor(private readonly opts: LiveOptions = {}) {}

  connect(): void {
    this.closed = false;
    this.open();
  }

  private open(): void {
    const Impl = this.opts.WebSocketImpl ?? (typeof WebSocket !== "undefined" ? WebSocket : undefined);
    if (!Impl) return;
    let ws: WebSocket;
    try {
      ws = new Impl(this.opts.url ?? defaultWsUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.connected = true;
      this.opts.onStatus?.(true);
      const hello: ClientMessage = { type: "hello", clientVersion: this.opts.clientVersion ?? "0.1.0", ...(this.lessonId ? { lessonId: this.lessonId } : {}) };
      ws.send(JSON.stringify(hello));
    };
    ws.onmessage = (ev) => this.handle(ev.data);
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      const was = this.connected;
      this.connected = false;
      if (was || this.attempt === 0) this.opts.onStatus?.(false);
      for (const [id, p] of this.pending) {
        clearTimeout(p.timer);
        p.resolve({ correct: false, error: "connection closed" });
        this.pending.delete(id);
      }
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      /* onclose follows */
    };
  }

  private scheduleReconnect(): void {
    if (this.closed) return;
    const jitter = 0.8 + (this.opts.random ?? Math.random)() * 0.4;
    const delay = Math.round(backoffDelay(this.attempt) * jitter);
    this.attempt += 1;
    this.timer = setTimeout(() => this.open(), delay);
  }

  /** Exposed for tests: feed a raw frame. */
  handle(raw: unknown): void {
    const msg = parseServerMessage(raw);
    if (!msg) return;
    switch (msg.type) {
      case "hello":
        this.opts.onHello?.({ serverVersion: msg.serverVersion, lessonIds: msg.lessonIds });
        break;
      case "lesson":
        this.opts.onLesson?.(msg.lesson);
        break;
      case "check_result": {
        const p = this.pending.get(msg.requestId);
        if (!p) break;
        clearTimeout(p.timer);
        this.pending.delete(msg.requestId);
        const out: CheckOutcome = { correct: msg.correct };
        if (msg.normalized !== undefined) out.normalized = msg.normalized;
        if (msg.feedback !== undefined) out.feedback = msg.feedback;
        if (msg.error !== undefined) out.error = msg.error;
        p.resolve(out);
        break;
      }
    }
  }

  setLessonId(id: string | undefined): void {
    this.lessonId = id;
  }

  get isOpen(): boolean {
    return this.ws?.readyState === 1;
  }

  send(msg: ClientMessage): boolean {
    if (!this.isOpen || !this.ws) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  sendEvent(event: StudentEvent): boolean {
    return this.send({ type: "event", event });
  }

  /** Ask the server (SymPy) to grade an answer. Resolves with an `error` when there is no connection. */
  check(lessonId: string, answer: string, locale: Locale): Promise<CheckOutcome> {
    if (!this.isOpen) return Promise.resolve({ correct: false, error: "offline" });
    const requestId = newRequestId();
    return new Promise<CheckOutcome>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        resolve({ correct: false, error: "timeout" });
      }, this.opts.checkTimeoutMs ?? 15_000);
      this.pending.set(requestId, { resolve, timer });
      this.send({ type: "check", requestId, lessonId, answer, locale });
    });
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    for (const p of this.pending.values()) clearTimeout(p.timer);
    this.pending.clear();
    this.ws?.close();
    this.ws = null;
  }
}
