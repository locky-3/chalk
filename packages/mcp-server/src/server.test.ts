import { readFileSync } from "node:fs";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import WebSocket from "ws";
import { request } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { projectileTemplate } from "@chalk/sims";
import { createChalkServer } from "./server.js";
import { createDefaultRegistry } from "./server.js";
import { validateLesson } from "./validate.js";
import { listExamples } from "./paths.js";

async function connect() {
  const server = createChalkServer({ port: 0, openBrowser: false });
  const client = new Client({ name: "test", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.mcp.connect(a), client.connect(b)]);
  return { server, client };
}

function parse(result: unknown): any {
  const r = result as { content: Array<{ type: string; text: string }> };
  return JSON.parse(r.content[0]!.text);
}

describe("MCP server", () => {
  let client: Client;
  let server: Awaited<ReturnType<typeof connect>>["server"];
  beforeAll(async () => {
    ({ client, server } = await connect());
  });
  afterAll(async () => {
    await server.close();
  });

  it("exposes every tool", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["show_template", "get_student_activity", "list_templates", "preview_visual", "show_lesson", "trace_code", "validate_lesson", "verify_math"].sort(),
    );
  });

  it("runs a template without sending lesson JSON and preserves the source", async () => {
    const r = parse(await client.callTool({ name: "show_template", arguments: { id: "projectile", locale: "pl", display: "chat" } }));
    expect(r.ok).toBe(true);
    expect(r.openedBrowser).toBe(false);
    expect(server.lessons.get(r.lessonId)?.locale).toBe("pl");
    expect(projectileTemplate.lesson.locale).toBe("en");
    const bad = await client.callTool({ name: "show_template", arguments: { id: "missing" } });
    expect(bad.isError).toBe(true);
  });

  it("exposes an inline UI resource with the local frame origin", async () => {
    const resource = await client.readResource({ uri: "ui://chalk/lesson" });
    const item = resource.contents[0]!;
    expect(item.mimeType).toBe("text/html;profile=mcp-app");
    expect(item._meta).toMatchObject({ ui: { csp: { frameDomains: [new URL(server.viewer.url()).origin] } } });
    expect((item as { text: string }).text).toContain("ui/initialize");
  });

  it("auto never opens a browser on clients without inline UI", async () => {
    const r = parse(await client.callTool({ name: "show_template", arguments: { id: "projectile" } }));
    expect(r.display).toBe("link");
    expect(r.openedBrowser).toBe(false);
  });

  it("filters a compact template index by topic", async () => {
    const r = parse(await client.callTool({ name: "list_templates", arguments: { query: "projectile" } }));
    expect(r).toHaveLength(1);
    expect(r[0].id).toBe("projectile");
    expect(r[0].description).toBeUndefined();
    expect(r[0].lesson).toBeUndefined();
  });

  it("lists templates and returns one in full", async () => {
    const index = parse(await client.callTool({ name: "list_templates", arguments: {} }));
    expect(index.map((t: { id: string }) => t.id)).toContain("projectile");
    const full = parse(await client.callTool({ name: "list_templates", arguments: { id: "projectile" } }));
    expect(full.lesson.visual.kind).toBe("ode");
  });

  it("validates the projectile template cleanly", async () => {
    const r = parse(await client.callTool({ name: "validate_lesson", arguments: { lesson: projectileTemplate.lesson } }));
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("verifies math with SymPy (decimal comma, tg)", async () => {
    const n = parse(await client.callTool({ name: "verify_math", arguments: { kind: "numeric", expr: "40,77", expected: "20^2/9.81", tolerance: 0.01, locale: "pl" } }));
    expect(n).toMatchObject({ ok: true, equal: true });
    const e = parse(await client.callTool({ name: "verify_math", arguments: { kind: "equivalent", expr: "tg x", expected: "sin(x)/cos(x)", locale: "pl" } }));
    expect(e.equal).toBe(true);
    const bad = await client.callTool({ name: "verify_math", arguments: { kind: "simplify", expr: "__import__('os')" } });
    expect(bad.isError).toBe(true);
  }, 60_000);

  it("shows a lesson, pushes it over WS, grades answers and records activity", async () => {
    const r = parse(await client.callTool({ name: "show_lesson", arguments: { lesson: projectileTemplate.lesson } }));
    expect(r.lessonId).toBe("projectile-range-45");
    expect(r.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?lesson=projectile-range-45$/);
    const port = new URL(r.url).port;

    const api = await fetch(`http://127.0.0.1:${port}/api/lessons/current`);
    expect(((await api.json()) as { id: string }).id).toBe("projectile-range-45");
    const evilStatus = await new Promise<number>((resolve) =>
      request({ host: "127.0.0.1", port, path: "/api/lessons/current", headers: { host: "evil.example" } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      }).end(),
    );
    expect(evilStatus).toBe(403);

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const inbox: any[] = [];
    const waitFor = (pred: (m: any) => boolean) =>
      new Promise<any>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("timeout")), 30_000);
        const check = () => {
          const m = inbox.find(pred);
          if (m) {
            clearTimeout(t);
            resolve(m);
          } else setTimeout(check, 20);
        };
        check();
      });
    ws.on("message", (d) => inbox.push(JSON.parse(String(d))));
    await new Promise((res) => ws.on("open", res));
    expect((await waitFor((m) => m.type === "lesson")).lesson.id).toBe("projectile-range-45");

    const base = { lessonId: "projectile-range-45", at: Date.now() };
    ws.send(JSON.stringify({ type: "event", event: { ...base, type: "lesson_opened", locale: "pl" } }));
    ws.send(JSON.stringify({ type: "event", event: { ...base, type: "prediction", option: 3 } }));
    ws.send(JSON.stringify({ type: "event", event: { ...base, type: "param_change", param: "angle", value: 60 } }));
    ws.send(JSON.stringify({ type: "event", event: { ...base, type: "check_answer", answer: "fake", correct: true } }));
    ws.send(JSON.stringify({ type: "check", requestId: "a", lessonId: "projectile-range-45", answer: "40,77", locale: "pl" }));
    ws.send(JSON.stringify({ type: "check", requestId: "b", lessonId: "projectile-range-45", answer: "35", locale: "pl" }));
    expect((await waitFor((m) => m.requestId === "a")).correct).toBe(true);
    expect((await waitFor((m) => m.requestId === "b")).correct).toBe(false);
    ws.close();

    const a = parse(await client.callTool({ name: "get_student_activity", arguments: { lessonId: r.lessonId } }));
    expect(a.opened).toBe(true);
    expect(a.locale).toBe("pl");
    expect(a.prediction).toEqual({ option: 3, correct: false });
    expect(a.paramChanges.angle).toEqual({ count: 1, last: 60 });
    expect(a.answers.map((x: any) => [x.answer, x.correct])).toEqual([
      ["40,77", true],
      ["35", false],
    ]);
  }, 60_000);

  it("traces real Python code and blocks escapes", async () => {
    const t = parse(await client.callTool({ name: "trace_code", arguments: { code: "a = [3, 1, 2]\na.sort()\nprint(a)\n" } }));
    expect(t.version).toBe(1);
    expect(t.stdout).toBe("[1, 2, 3]\n");
    expect(t.steps.length).toBeGreaterThan(2);
    const bad = parse(await client.callTool({ name: "trace_code", arguments: { code: "import os\nos.system('echo hi')\n" } }));
    expect(bad.error?.type).toBeTruthy();
  }, 30_000);

  it("serves schema, glossary and examples resources", async () => {
    const schema = await client.readResource({ uri: "chalk://schema" });
    expect(String((schema.contents[0] as { text: string }).text)).toContain("LocalizedText");
    const glossary = await client.readResource({ uri: "chalk://glossary" });
    expect(String((glossary.contents[0] as { text: string }).text)).toContain("równia pochyła");
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toContain("chalk://examples/projectile-range-45");
  });
});

describe("validateLesson semantics", () => {
  const registry = createDefaultRegistry();
  const base = structuredClone(projectileTemplate.lesson);

  it("flags unknown highlights, orphan math, out-of-range params and missing primary locale", () => {
    const bad = structuredClone(base);
    bad.steps[0]!.highlight = ["nope"];
    bad.steps[1]!.highlight = [];
    bad.steps[3]!.visualState = { params: { angle: 95 } };
    bad.summary = { pl: "tylko po polsku" };
    const codes = validateLesson(bad, registry).issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["unknown_highlight", "orphan_math", "param_out_of_range", "missing_locale"]));
  });

  it("reports Zod errors with paths", () => {
    const r = validateLesson({ ...base, visual: { ...base.visual, kind: "nope" } }, registry);
    expect(r.ok).toBe(false);
    expect(r.issues[0]!.path[0]).toBe("visual");
  });

  it("flags bad expressions from the engine", () => {
    const bad = structuredClone(base);
    if (bad.visual.kind !== "ode") throw new Error();
    bad.visual.derivatives.vy = "-g + import(x)";
    const r = validateLesson(bad, registry);
    expect(r.issues.some((i) => i.code === "expr" && i.path.join(".") === "visual.derivatives.vy")).toBe(true);
  });

  it.each(listExamples().map((e) => [e.name, e.path] as const))("example %s is valid", (_name, path) => {
    const r = validateLesson(JSON.parse(readFileSync(path, "utf8")), registry);
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
});
