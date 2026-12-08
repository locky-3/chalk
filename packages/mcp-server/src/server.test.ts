import { readFileSync } from "node:fs";
import { describe, expect, it, beforeAll } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { projectileTemplate } from "@chalk/sims";
import { createChalkServer } from "./server.js";
import { createDefaultRegistry } from "./server.js";
import { validateLesson } from "./validate.js";
import { listExamples } from "./paths.js";

async function connect() {
  const server = createChalkServer();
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
  beforeAll(async () => {
    ({ client } = await connect());
  });

  it("exposes every tool", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["get_student_activity", "list_templates", "preview_visual", "show_lesson", "trace_code", "validate_lesson", "verify_math"].sort(),
    );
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

  it("shows a lesson and reports empty activity", async () => {
    const r = parse(await client.callTool({ name: "show_lesson", arguments: { lesson: projectileTemplate.lesson } }));
    expect(r.lessonId).toBe("projectile-range-45");
    const a = parse(await client.callTool({ name: "get_student_activity", arguments: { lessonId: r.lessonId } }));
    expect(a.opened).toBe(false);
  });

  it("stubs return isError", async () => {
    const r = await client.callTool({ name: "verify_math", arguments: { kind: "numeric", expr: "1+1", expected: "2" } });
    expect(r.isError).toBe(true);
  });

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
