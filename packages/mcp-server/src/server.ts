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
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) };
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
        "Chalk turns explanations into interactive lessons (EN/PL). Workflow: list_templates -> compose a Lesson -> " +
        "verify every number with verify_math (and trace_code for algorithms) -> validate_lesson -> preview_visual for `code` visuals -> " +
        "show_lesson -> get_student_activity to adapt. Never compute numbers or traces yourself.",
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
        id: z.string().optional().describe("Return the full template with this id"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ kind, id }) => {
      if (id) {
        const t = templates.find((x) => x.id === id);
        return t ? json(t) : json({ ok: false, error: `No template "${id}"`, ids: templates.map((x) => x.id) }, true);
      }
      return json(
        templates
          .filter((t) => !kind || t.kind === kind)
          .map(({ id: tid, kind: k, title, description, tags, keyParams }) => ({ id: tid, kind: k, title, description, tags, keyParams })),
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
        "Always call before show_lesson and fix every error.",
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

  mcp.registerTool(
    "show_lesson",
    {
      title: "Show a lesson to the student",
      description:
        "Validate, store and push the lesson to the local viewer (opens the browser on first call). Returns { url, lessonId }. " +
        "Re-sending a lesson with the same id hot-swaps it.",
      inputSchema: { lesson: LESSON_ARG },
    },
    async ({ lesson }) => {
      const result = validateLesson(lesson, registry);
      if (!result.ok || !result.lesson) return json({ ok: false, issues: result.issues }, true);
      lessons.put(result.lesson);
      try {
        await viewer.start();
      } catch (e) {
        return json({ ok: false, lessonId: result.lesson.id, error: `viewer server failed: ${(e as Error).message}` }, true);
      }
      viewer.broadcastLesson(result.lesson);
      const url = viewer.url(result.lesson.id);
      let opened = false;
      if (!browserOpened && viewer.connectedClients() === 0 && options.openBrowser !== false) {
        opened = openBrowser(url);
        browserOpened = opened;
      }
      return json({
        ok: true,
        lessonId: result.lesson.id,
        url,
        openedBrowser: opened,
        liveViewers: viewer.connectedClients(),
        warnings: result.issues,
      });
    },
  );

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
        "Never compute in your head. kind=equivalent|solve|simplify|numeric. Accepts `9,81` and `9.81`, `tg`/`tan`. " +
        "Use it for every number and identity in a lesson, and to set check.expected.",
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
