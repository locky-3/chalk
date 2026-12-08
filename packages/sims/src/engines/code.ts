import type { CodeVisual, Locale, Params, StaticEngine } from "@chalk/schema";
import { checkControls, checkIds, issue } from "../validation.js";

export const CODE_SANDBOX_PROTOCOL = {
  source: "chalk",
  params: "params",
  highlight: "highlight",
  step: "step",
  report: "report",
  ready: "ready",
  /** Uncaught errors and unhandled rejections inside the sandbox: `{ message }`. */
  error: "error",
} as const;

const NETWORK_OR_EXECUTION = /\b(?:fetch|XMLHttpRequest|WebSocket|importScripts|eval)\b|\bFunction\s*\(|\bdocument\s*\.\s*cookie\b/;

export const codeStaticEngine: StaticEngine<"code"> = {
  kind: "code",
  validate(v) {
    const issues = [];
    if (!v.equations.length) issues.push(issue("missing_equation", ["equations"], "Code visuals require an equation"));
    if (!v.sanityMetrics.length) issues.push(issue("missing_metric", ["sanityMetrics"], "Code visuals require a sanity metric"));
    const blocked = NETWORK_OR_EXECUTION.exec(v.source);
    if (blocked) issues.push(issue("unsafe_source", ["source"], `Code visual source references "${blocked[0]}"`));
    checkControls(v.params, v.controls, issues);
    checkIds(v.elementIds.map((id, i) => [id, ["elementIds", i]]), issues);
    checkIds(v.sanityMetrics.map(({ name }, i) => [name, ["sanityMetrics", i, "name"]]), issues);
    return issues;
  },
  elementIds: (visual) => visual.elementIds,
};

export interface SandboxOptions {
  locale: Locale;
  params?: Partial<Params>;
  libSource?: string;
}

const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:";
// Serialized scripts are inserted as text nodes after the HTML parser has passed them.
const scriptData = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export function buildSandboxHtml(visual: CodeVisual, { locale, params, libSource = "" }: SandboxOptions): string {
  const issues = codeStaticEngine.validate(visual);
  if (issues.length) throw new Error(issues.map(({ message }) => message).join("\n"));
  const overrides = Object.fromEntries(Object.entries(params ?? {}).filter(([name, value]) =>
    Object.hasOwn(visual.params, name) && Number.isFinite(value)));
  const config = scriptData({
    locale, params: { ...visual.params, ...overrides }, strings: visual.strings ?? {},
    metrics: visual.sanityMetrics.map((metric) => metric.name), protocol: CODE_SANDBOX_PROTOCOL,
  });
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0}canvas{display:block;max-width:100%}</style>
</head>
<body>
<script>
(() => {
  const config = ${config};
  const { locale, protocol } = config;
  const params = new Map(Object.entries(config.params));
  const names = new Set(Object.keys(config.params));
  const strings = new Map(Object.entries(config.strings));
  const metrics = new Set(config.metrics);
  const paramListeners = [], highlightListeners = [], stepListeners = [];
  const send = (type, fields = {}) => parent.postMessage({ source: protocol.source, type, ...fields }, "*");
  const param = (name) => params.get(name) ?? NaN;
  window.chalk = Object.freeze({
    locale,
    slider: (name, _min, _max) => param(name),
    param,
    onParams: (fn) => paramListeners.push(fn),
    onHighlight: (fn) => highlightListeners.push(fn),
    onStep: (fn) => stepListeners.push(fn),
    report: (metric, value) => {
      if (metrics.has(metric) && Number.isFinite(value)) send(protocol.report, { metric, value });
    },
    t: (key) => {
      const entry = strings.get(key);
      return entry?.[locale] ?? entry?.[locale === "en" ? "pl" : "en"] ?? key;
    },
    format: (n, digits = 3) => new Intl.NumberFormat(locale === "pl" ? "pl-PL" : "en-US", {
      maximumFractionDigits: Math.min(20, Math.max(0, Math.trunc(digits) || 0))
    }).format(n)
  });
  addEventListener("message", (event) => {
    const msg = event.data;
    if (event.source !== parent || msg?.source !== protocol.source) return;
    if (msg.type === protocol.params && msg.params && typeof msg.params === "object") {
      for (const [name, value] of Object.entries(msg.params)) {
        if (names.has(name) && Number.isFinite(value)) params.set(name, value);
      }
      paramListeners.forEach((fn) => fn(Object.fromEntries(params)));
    } else if (msg.type === protocol.highlight && Array.isArray(msg.ids) && msg.ids.every((id) => typeof id === "string")) {
      highlightListeners.forEach((fn) => fn(msg.ids));
    } else if (msg.type === protocol.step && Number.isSafeInteger(msg.index) && msg.index >= 0) {
      stepListeners.forEach((fn) => fn(msg.index, msg.visualState));
    }
  });
  const install = (source) => {
    if (!source) return;
    const script = document.createElement("script");
    script.textContent = source;
    document.body.append(script);
  };
  addEventListener("error", (event) => send(protocol.error, { message: String(event.message || event.error || "error") }));
  addEventListener("unhandledrejection", (event) => send(protocol.error, { message: String(event.reason?.message ?? event.reason) }));
  install(${scriptData(libSource)});
  install(${scriptData(visual.source)});
  send(protocol.ready);
})();
</script>
</body>
</html>`;
}
