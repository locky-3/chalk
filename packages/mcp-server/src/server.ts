import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { algorithmStaticEngine } from "@chalk/algo";
import { glossary } from "@chalk/i18n";
import {
  TraceCodeInput,
  VISUAL_KINDS,
  VerifyMathInput,
  VerifyMathResult,
  createEngineRegistry,
  lessonJsonSchema,
  type EngineRegistry,
  type StaticEngine,
  type VisualKind,
} from "@chalk/schema";
import { registerSimsEngines, templates } from "@chalk/sims";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Trace } from "@chalk/schema";
import { openBrowser } from "./browser.js";
import { gradeAnswer } from "./check.js";
import { ViewerServer } from "./http.js";
import { listExamples, readExample } from "./paths.js";
import { previewLesson } from "./preview.js";
import { SympyWorker, findPythonDir, runPythonScript } from "./python.js";
import { EventStore, LessonStore } from "./store.js";
import { validateLesson } from "./validate.js";

export const SERVER_NAME = "chalk";
export const SERVER_VERSION = "0.1.0";

export interface ChalkServerOptions {
  registry?: EngineRegistry;
  lessons?: LessonStore;
  events?: EventStore;
  /** Viewer HTTP port (default $CHALK_PORT or 4747; 0 = random). */
  port?: number;
  /** Open the browser on the first show_lesson (default true unless CHALK_NO_OPEN=1). */
  openBrowser?: boolean;
}

export interface ChalkServer {
  mcp: McpServer;
  registry: EngineRegistry;
  lessons: LessonStore;
  events: EventStore;
  viewer: ViewerServer;
  sympy: SympyWorker;
  verifyMath(input: VerifyMathInput): Promise<VerifyMathResult>;
  close(): Promise<void>;
}

const TRACE_TIMEOUT_MS = 5_000;

/** Registry with every engine known to the server (sims + algo). */
export function createDefaultRegistry(): EngineRegistry {
  const registry = registerSimsEngines(createEngineRegistry());
  registry.register(algorithmStaticEngine as unknown as StaticEngine<VisualKind>);
  return registry;
}

function json(value: unknown, isError = false): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }], ...(isError ? { isError: true } : {}) };
}

const LESSON_ARG = z
  .record(z.string(), z.unknown())
  .describe("A Chalk Lesson object. Read the `chalk://schema` resource for its JSON Schema and `list_templates` for examples.");

export function createChalkServer(options: ChalkServerOptions = {}): ChalkServer {
  const registry = options.registry ?? createDefaultRegistry();
  const lessons = options.lessons ?? new LessonStore();
  const events = options.events ?? new EventStore();
  const sympy = new SympyWorker();
  const verifyMath = async (input: VerifyMathInput): Promise<VerifyMathResult> => {
    const raw = await sympy.request(input as unknown as Record<string, unknown>);
    const parsed = VerifyMathResult.safeParse(raw);
    return parsed.success ? parsed.data : { ok: false, error: `unexpected sympy output: ${JSON.stringify(raw).slice(0, 300)}` };
  };
  const viewer = new ViewerServer({
    lessons,
    events,
    version: SERVER_VERSION,
    grade: (lesson, answer, locale) => gradeAnswer(lesson, answer, locale, verifyMath),
    ...(options.port !== undefined ? { port: options.port } : {}),
  });
  let browserOpened = false;
  const mcp = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        "Answer explanation questions briefly in chat without tools. Only create a simulation when requested. " +
        "prefer show_template with a template id and locale (no full lesson download). show_lesson validates internally; do not validate twice. " +
        "Use verify_math for new computed claims, trace_code for new algorithms. Fetch activity only when needed.",
    },
  );

  /* ------------------------------------------------------------ tools */

  mcp.registerTool(
    "list_templates",
    {
      title: "List lesson templates",
      description:
        "Few-shot templates: complete, valid lessons per visual kind (ode, world, math, algorithm, code). " +
        "Without `id`: a compact index. With `id`: the full template lesson to adapt.",
      inputSchema: {
        kind: z.enum(VISUAL_KINDS).optional().describe("Filter by visual kind"),
        id: z.string().optional().describe("Return the full template with this id (custom lessons only)"),
        query: z.string().optional().describe("Filter index by topic or keyword"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ kind, id, query }) => {
      if (id) {
        const t = templates.find((x) => x.id === id);
        return t ? json(t) : json({ ok: false, error: `No template "${id}"`, ids: templates.map((x) => x.id) }, true);
      }
      return json(
        templates
          .filter((t) => (!kind || t.kind === kind) && (!query || JSON.stringify([t.id, t.title, t.tags]).toLowerCase().includes(query.toLowerCase())))
          .map(({ id: tid, kind: k, title, keyParams }) => ({ id: tid, kind: k, title, keyParams })),
      );
    },
  );

  mcp.registerTool(
    "validate_lesson",
    {
      title: "Validate a lesson",
      description:
        "Zod schema + semantic checks: highlight ids exist, params within slider ranges, expressions parse and only use " +
        "known symbols, every formula step highlights something (non-algorithm), primary-locale text everywhere. " +
        "Optional diagnostic; show_lesson already validates internally.",
      inputSchema: { lesson: LESSON_ARG },
      annotations: { readOnlyHint: true },
    },
    async ({ lesson }) => {
      const { ok, issues } = validateLesson(lesson, registry);
      return json({ ok, issues });
    },
  );

  mcp.registerTool(
    "preview_visual",
    {
      title: "Preview a visual headlessly",
      description:
        "Render the lesson's visual in a headless browser and return a screenshot, console errors and reported metrics, " +
        "so you can self-correct before showing. Mandatory for `code` visuals.",
      inputSchema: {
        lesson: LESSON_ARG,
        time: z.number().nonnegative().optional().describe("Simulation time to capture (s)"),
        step: z.number().int().nonnegative().optional().describe("Lesson step to apply before capturing"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ lesson, time, step }) => {
      const result = validateLesson(lesson, registry);
      if (!result.ok || !result.lesson) return json({ ok: false, stage: "validation", issues: result.issues }, true);
      if (step !== undefined && step >= result.lesson.steps.length)
        return json({ ok: false, error: `step ${step} out of range (lesson has ${result.lesson.steps.length})` }, true);
      const key = lessons.putPreview(result.lesson);
      const opts: { step?: number; time?: number } = {};
      if (step !== undefined) opts.step = step;
      if (time !== undefined) opts.time = time;
      const p = await previewLesson(viewer, key, opts);
      const report = {
        ok: p.ok,
        ready: p.ready,
        consoleErrors: p.consoleErrors,
        pageErrors: p.pageErrors,
        metrics: p.metrics,
        warnings: result.issues,
        ...(p.error ? { error: p.error } : {}),
      };
      const content: CallToolResult["content"] = [{ type: "text", text: JSON.stringify(report, null, 2) }];
      if (p.screenshot) content.push({ type: "image", data: p.screenshot, mimeType: "image/png" });
      return { content, ...(p.error ? { isError: true } : {}) };
    },
  );

  const uiUri = "ui://chalk/lesson";
  const supportsUi = () => {
    const caps = mcp.server.getClientCapabilities() as Record<string, any> | undefined;
    return caps?.extensions?.["io.modelcontextprotocol/ui"]?.mimeTypes?.includes("text/html;profile=mcp-app") === true;
  };
  const present = async (lesson: unknown, display: "auto" | "chat" | "browser" = "auto"): Promise<CallToolResult> => {
    const result = validateLesson(lesson, registry);
    if (!result.ok || !result.lesson) return json({ ok: false, issues: result.issues }, true);
    try { await viewer.start(); }
    catch (e) { return json({ ok: false, error: `viewer server failed: ${(e as Error).message}` }, true); }
    lessons.put(result.lesson);
    viewer.broadcastLesson(result.lesson);
    const url = viewer.url(result.lesson.id);
    const inline = supportsUi() && display !== "browser";
    let opened = false;
    if (!inline && display === "browser" && !browserOpened && viewer.connectedClients() === 0 && options.openBrowser !== false) {
      opened = openBrowser(url);
      browserOpened = opened;
    }
    const data = { ok: true, lessonId: result.lesson.id, url, display: inline ? "chat" : "link",
      openedBrowser: opened, liveViewers: viewer.connectedClients(), warnings: result.issues };
    return { ...json(data), structuredContent: data };
  };
  mcp.registerTool("show_template", {
    title: "Run a ready simulation",
    description: "Fast default: run a built-in lesson by template id, without downloading or rewriting its JSON. Validates internally. Auto embeds when supported, otherwise returns a link without opening a browser.",
    inputSchema: { id: z.string(), locale: z.enum(["en", "pl"]).default("en"),
      display: z.enum(["auto", "chat", "browser"]).default("auto") },
    _meta: { ui: { resourceUri: uiUri } },
  }, async ({ id, locale, display }) => {
    const template = templates.find(t => t.id === id);
    if (!template) return json({ ok: false, error: "Unknown template", ids: templates.map(t => t.id) }, true);
    return present({ ...structuredClone(template.lesson), locale }, display);
  });
  mcp.registerTool("show_lesson", {
    title: "Show a custom lesson",
    description: "Validate and display a custom lesson. Use show_template for built-in topics. No separate validate_lesson call needed.",
    inputSchema: { lesson: LESSON_ARG, display: z.enum(["auto", "chat", "browser"]).default("auto") },
    _meta: { ui: { resourceUri: uiUri } },
  }, async ({ lesson, display }) => present(lesson, display));

  mcp.registerResource("lesson-ui", uiUri, { mimeType: "text/html;profile=mcp-app" }, async uri => {
    await viewer.start();
    const origin = new URL(viewer.url()).origin;
    return { contents: [{ uri: uri.href, mimeType: "text/html;profile=mcp-app",
      _meta: { ui: { csp: { frameDomains: [origin] } } },
      text: `<!doctype html><html><body style="margin:0"><p id="status">Chalk</p><iframe title="Chalk lesson" style="width:100%;height:650px;border:0" id="lesson"></iframe><script>
const send = message => parent.postMessage({jsonrpc:"2.0",...message},"*");
addEventListener("message", event => {
 if(event.source !== parent) return;
 const m = event.data;
 if(m.id === 1 && m.result) send({method:"ui/notifications/initialized"});
 if(m.method === "ui/notifications/tool-result") {
  const data = m.params.structuredContent;
  if(data && data.ok && typeof data.url === "string" && new URL(data.url).origin === ${JSON.stringify(origin)}) {
   document.getElementById("lesson").src = data.url;
   document.getElementById("status").hidden = true;
   send({method:"ui/notifications/size-changed",params:{height:660}});
  }
 }
 if(m.method === "ui/resource-teardown") send({id:m.id,result:{}});
});
send({id:1,method:"ui/initialize",params:{protocolVersion:"2026-01-26",appInfo:{name:"Chalk",version:"0.1.0"},appCapabilities:{availableDisplayModes:["inline"]}}});
</script></body></html>` }] };
  });

  mcp.registerTool(
    "trace_code",
    {
      title: "Trace Python code",
      description:
        "Run Python code in a sandbox (3 s, 2000 steps, whitelisted imports) and return the real execution trace " +
        "(lines, locals, call stack, stdout). Put the trace verbatim into an `algorithm` visual and annotate key steps with WHY.",
      inputSchema: TraceCodeInput.shape,
      annotations: { readOnlyHint: true },
    },
    async (input) => {
      const dir = findPythonDir();
      const script = dir ? join(dir, "tracer.py") : undefined;
      if (!script || !existsSync(script)) return json({ ok: false, error: "tracer.py not found in Chalk's python helpers" }, true);
      const run = await runPythonScript(script, JSON.stringify(input), TRACE_TIMEOUT_MS, true);
      if (run.timedOut) return json({ ok: false, error: `tracer timed out after ${TRACE_TIMEOUT_MS} ms` }, true);
      let raw: unknown;
      try {
        raw = JSON.parse(run.stdout);
      } catch {
        return json({ ok: false, error: "tracer produced invalid output", stderr: run.stderr.slice(0, 2000) }, true);
      }
      const trace = Trace.safeParse(raw);
      if (!trace.success) return json({ ok: false, error: "tracer output does not match the Trace schema", issues: trace.error.issues.slice(0, 10) }, true);
      return json(trace.data);
    },
  );

  mcp.registerTool(
    "verify_math",
    {
      title: "Verify math with SymPy",
      description:
        "kind=equivalent|solve|simplify|numeric. Accepts decimal commas and tg/tan. " +
        "Use for newly computed claims; do not recheck unchanged templates.",
      inputSchema: VerifyMathInput.shape,
      annotations: { readOnlyHint: true },
    },
    async (input) => {
      const r = await verifyMath(input);
      return json(r, !r.ok);
    },
  );

  mcp.registerTool(
    "get_student_activity",
    {
      title: "Get student activity",
      description:
        "What the student did in the viewer: prediction (and whether it was right), slider changes, steps viewed, answers. " +
        "Call when the student replies and adapt; a wrong prediction deserves a targeted explanation of that misconception.",
      inputSchema: { lessonId: z.string().describe("lessonId returned by show_lesson") },
      annotations: { readOnlyHint: true },
    },
    async ({ lessonId }) => json(events.summarize(lessonId, lessons.get(lessonId))),
  );

  /* -------------------------------------------------------- resources */

  mcp.registerResource(
    "schema",
    "chalk://schema",
    { title: "Lesson JSON Schema", description: "JSON Schema (draft 2020-12) of a Chalk Lesson", mimeType: "application/schema+json" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "application/schema+json", text: JSON.stringify(lessonJsonSchema()) }] }),
  );

  mcp.registerResource(
    "glossary",
    "chalk://glossary",
    { title: "EN/PL glossary", description: "Physics, math and CS terminology in English and Polish", mimeType: "application/json" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(glossary) }] }),
  );

  mcp.registerResource(
    "examples",
    new ResourceTemplate("chalk://examples/{name}", {
      list: async () => ({
        resources: listExamples().map((e) => ({ uri: `chalk://examples/${e.name}`, name: e.name, mimeType: "application/json" })),
      }),
    }),
    { title: "Example lessons", description: "Polished bilingual example lessons", mimeType: "application/json" },
    async (uri, { name }) => {
      const text = readExample(String(name));
      if (text === undefined) throw new Error(`No example "${String(name)}"`);
      return { contents: [{ uri: uri.href, mimeType: "application/json", text }] };
    },
  );

  return {
    mcp,
    registry,
    lessons,
    events,
    viewer,
    sympy,
    verifyMath,
    async close() {
      sympy.dispose();
      await viewer.close();
      await mcp.close();
    },
  };
}
