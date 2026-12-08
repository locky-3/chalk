import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { ClientMessage, StudentEvent, type Lesson, type ServerMessage } from "@chalk/schema";
import type { CheckOutcome } from "./check.js";
import type { EventStore, LessonStore } from "./store.js";

const here = dirname(fileURLToPath(import.meta.url));

/** Viewer build: <pkg>/viewer when published, packages/viewer/dist in the monorepo. */
export function findViewerDir(): string | undefined {
  for (const c of [process.env.CHALK_VIEWER_DIR, resolve(here, "../viewer"), resolve(here, "../../viewer/dist")]) {
    if (c && existsSync(join(c, "index.html"))) return c;
  }
  return undefined;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".map": "application/json",
  ".txt": "text/plain; charset=utf-8",
};

export interface ViewerServerOptions {
  lessons: LessonStore;
  events: EventStore;
  /** Grade a check answer (SymPy). */
  grade: (lesson: Lesson, answer: string, locale: "en" | "pl") => Promise<CheckOutcome>;
  port?: number;
  host?: string;
  version: string;
}

const MAX_BODY = 1_000_000;

/** Local HTTP + WebSocket server that serves the viewer and talks to it. Binds 127.0.0.1 only. */
export class ViewerServer {
  private server: Server | undefined;
  private wss: WebSocketServer | undefined;
  private readonly clients = new Set<WebSocket>();
  private _port = 0;
  private starting: Promise<void> | undefined;

  constructor(private readonly opts: ViewerServerOptions) {}

  get port(): number {
    return this._port;
  }

  get running(): boolean {
    return this.server !== undefined && this._port > 0;
  }

  get host(): string {
    return this.opts.host ?? "127.0.0.1";
  }

  url(lessonId?: string, query: Record<string, string> = {}): string {
    const q = new URLSearchParams({ ...(lessonId ? { lesson: lessonId } : {}), ...query }).toString();
    return `http://${this.host}:${this._port}/${q ? `?${q}` : ""}`;
  }

  connectedClients(): number {
    return this.clients.size;
  }

  start(): Promise<void> {
    this.starting ??= this.listen();
    return this.starting;
  }

  private async listen(): Promise<void> {
    const first = this.opts.port ?? Number(process.env.CHALK_PORT ?? 4747);
    const server = createServer((req, res) => {
      this.handle(req, res).catch((e: unknown) => send(res, 500, { error: String(e) }));
    });
    const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY });
    server.on("upgrade", (req, socket, head) => {
      const path = (req.url ?? "").split("?")[0];
      if (path !== "/ws" || !this.allowedHost(req)) return socket.destroy();
      wss.handleUpgrade(req, socket, head, (ws) => this.onSocket(ws));
    });
    for (let port = first, tries = 0; tries < 30; port = first === 0 ? 0 : port + 1, tries++) {
      const ok = await new Promise<boolean>((done) => {
        const onError = (e: NodeJS.ErrnoException) => {
          server.off("listening", onListening);
          if (e.code === "EADDRINUSE" || e.code === "EACCES") done(false);
          else done(false);
        };
        const onListening = () => {
          server.off("error", onError);
          done(true);
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(port, this.host);
      });
      if (ok) {
        this._port = (server.address() as AddressInfo).port;
        this.server = server;
        this.wss = wss;
        return;
      }
    }
    throw new Error(`Could not bind a port for the Chalk viewer starting at ${first}`);
  }

  /** DNS-rebinding guard: only accept requests addressed to loopback names. */
  private allowedHost(req: IncomingMessage): boolean {
    const host = (req.headers.host ?? "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  }

  private onSocket(ws: WebSocket) {
    this.clients.add(ws);
    ws.on("close", () => this.clients.delete(ws));
    ws.on("error", () => this.clients.delete(ws));
    this.sendTo(ws, { type: "hello", serverVersion: this.opts.version, lessonIds: this.opts.lessons.ids() });
    const current = this.opts.lessons.current();
    if (current) this.sendTo(ws, { type: "lesson", lesson: current });
    ws.on("message", (data) => {
      let raw: unknown;
      try {
        raw = JSON.parse(String(data));
      } catch {
        return;
      }
      const msg = ClientMessage.safeParse(raw);
      if (!msg.success) return;
      void this.onClientMessage(ws, msg.data);
    });
  }

  private async onClientMessage(ws: WebSocket, msg: ClientMessage) {
    if (msg.type === "event") {
      // Correctness of answers is decided by the server, never trusted from the client.
      if (msg.event.type === "check_answer") return;
      this.opts.events.add(msg.event);
      return;
    }
    if (msg.type === "check") {
      const result = await this.check(msg.lessonId, msg.answer, msg.locale);
      const reply: ServerMessage = { type: "check_result", requestId: msg.requestId, correct: result.correct };
      if (result.normalized !== undefined) reply.normalized = result.normalized;
      if (result.feedback !== undefined) reply.feedback = result.feedback;
      if (result.error !== undefined) reply.error = result.error;
      this.sendTo(ws, reply);
    }
  }

  /** Grade and record a check answer. */
  async check(lessonId: string, answer: string, locale: "en" | "pl"): Promise<CheckOutcome> {
    const lesson = this.opts.lessons.get(lessonId);
    if (!lesson) return { correct: false, error: `unknown lesson ${lessonId}` };
    const result = await this.opts.grade(lesson, answer, locale);
    const event: StudentEvent = { type: "check_answer", lessonId, at: Date.now(), answer };
    if (!result.error) event.correct = result.correct;
    this.opts.events.add(event);
    return result;
  }

  private sendTo(ws: WebSocket, msg: ServerMessage) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  }

  /** Push a lesson to every open viewer (hot-swap). */
  broadcastLesson(lesson: Lesson): void {
    for (const ws of this.clients) this.sendTo(ws, { type: "lesson", lesson });
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    if (!this.allowedHost(req)) return send(res, 403, { error: "forbidden host" });
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    if (path.startsWith("/api/")) return this.api(req, res, path);
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "method not allowed" });
    return this.serveStatic(res, path);
  }

  private async api(req: IncomingMessage, res: ServerResponse, path: string) {
    const { lessons, events } = this.opts;
    if (req.method === "GET") {
      if (path === "/api/lessons") return send(res, 200, { ids: lessons.ids(), current: lessons.current()?.id ?? null });
      if (path === "/api/lessons/current") {
        const l = lessons.current();
        return l ? send(res, 200, l) : send(res, 404, { error: "no lesson yet" });
      }
      const m = /^\/api\/lessons\/([^/]+)$/.exec(path);
      if (m) {
        const l = lessons.get(decodeURIComponent(m[1]!));
        return l ? send(res, 200, l) : send(res, 404, { error: "unknown lesson" });
      }
      if (path === "/api/health") return send(res, 200, { ok: true, version: this.opts.version });
    }
    if (req.method === "POST") {
      const body = await readJson(req);
      if (body === undefined) return send(res, 400, { error: "invalid JSON" });
      if (path === "/api/events") {
        const list = Array.isArray(body) ? body : [body];
        let accepted = 0;
        for (const item of list) {
          const e = StudentEvent.safeParse(item);
          if (e.success && e.data.type !== "check_answer") {
            events.add(e.data);
            accepted++;
          }
        }
        return send(res, 200, { accepted });
      }
      if (path === "/api/check") {
        const b = body as { lessonId?: unknown; answer?: unknown; locale?: unknown };
        if (typeof b.lessonId !== "string" || typeof b.answer !== "string") return send(res, 400, { error: "lessonId and answer required" });
        const locale = b.locale === "pl" ? "pl" : "en";
        return send(res, 200, await this.check(b.lessonId, b.answer.slice(0, 2000), locale));
      }
    }
    return send(res, 404, { error: "not found" });
  }

  private serveStatic(res: ServerResponse, path: string) {
    const root = findViewerDir();
    if (!root) {
      res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
      return res.end("Chalk viewer build not found. Run `pnpm build` (packages/viewer/dist) or set CHALK_VIEWER_DIR.");
    }
    let rel: string;
    try {
      rel = decodeURIComponent(path);
    } catch {
      return send(res, 400, { error: "bad path" });
    }
    let file = normalize(join(root, rel));
    if (!file.startsWith(root + sep) && file !== root) return send(res, 403, { error: "forbidden" });
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
    const type = MIME[extname(file).toLowerCase()] ?? "application/octet-stream";
    const headers: Record<string, string> = {
      "content-type": type,
      "x-content-type-options": "nosniff",
      "cache-control": file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable",
    };
    res.writeHead(200, headers);
    createReadStream(file).pipe(res);
  }

  async close(): Promise<void> {
    for (const ws of this.clients) ws.terminate();
    this.clients.clear();
    this.wss?.close();
    await new Promise<void>((done) => (this.server ? this.server.close(() => done()) : done()));
    this.server = undefined;
    this._port = 0;
    this.starting = undefined;
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  if (res.headersSent) return res.end();
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((done) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        req.destroy();
        done(undefined);
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        done(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        done(undefined);
      }
    });
    req.on("error", () => done(undefined));
  });
}
