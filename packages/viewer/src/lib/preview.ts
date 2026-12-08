/**
 * Hooks for the server's headless `preview_visual` tool (`?preview=1`).
 * `window.__chalk = { ready, errors, metrics, lessonId }`: `ready` flips once the visual drew its first frame.
 */
export interface ChalkPreviewHook {
  ready: boolean;
  errors: string[];
  metrics: Record<string, number>;
  lessonId: string;
}

declare global {
  interface Window {
    __chalk?: ChalkPreviewHook;
  }
}

let installed = false;

export function installPreviewHook(): ChalkPreviewHook | undefined {
  if (typeof window === "undefined") return undefined;
  if (window.__chalk) return window.__chalk;
  const hook: ChalkPreviewHook = { ready: false, errors: [], metrics: {}, lessonId: "" };
  window.__chalk = hook;
  if (installed) return hook;
  installed = true;
  const push = (msg: string) => {
    if (hook.errors.length < 50) hook.errors.push(msg);
  };
  const origError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    push(args.map((a) => (a instanceof Error ? a.message : typeof a === "string" ? a : safeJson(a))).join(" "));
    origError(...args);
  };
  window.addEventListener("error", (e) => push(e.message || String(e.error)));
  window.addEventListener("unhandledrejection", (e) => push(`Unhandled rejection: ${String((e.reason as Error | undefined)?.message ?? e.reason)}`));
  return hook;
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export function previewSetLesson(id: string): void {
  if (window.__chalk) {
    window.__chalk.lessonId = id;
    window.__chalk.ready = false;
    window.__chalk.metrics = {};
  }
}

export function previewMarkReady(): void {
  if (window.__chalk) window.__chalk.ready = true;
}

export function previewSetMetrics(metrics: Record<string, number>): void {
  if (window.__chalk) Object.assign(window.__chalk.metrics, metrics);
}

export function previewPushError(message: string): void {
  if (window.__chalk && window.__chalk.errors.length < 50) window.__chalk.errors.push(message);
}
