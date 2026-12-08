import type { CodeVisual, Locale } from "@chalk/schema";

export interface SandboxOptions {
  locale: Locale;
  params: Record<string, number>;
  /** Source text of the p5 / three library (the viewer supplies it; the sandbox has no network). */
  libSource?: string;
}

export const SANDBOX_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:";

/** Never let user text close our <script> blocks early. */
export function escapeScript(src: string): string {
  return src.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
}

function escapeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/**
 * The `chalk` SDK inside the iframe (see CONTRACTS section 5). Messages are `{ source: "chalk", type, ... }`:
 *   host -> frame: params | highlight | step | locale
 *   frame -> host: ready | report | error
 */
const SDK = `
(function () {
  var cfg = window.__CHALK__;
  /* Sensor events are blocked in the sandbox; stop libraries (p5) from even trying. */
  var nativeAdd = window.addEventListener.bind(window);
  window.addEventListener = function (type, fn, opts) { if (type === "devicemotion" || type === "deviceorientation") return; return nativeAdd(type, fn, opts); };
  var state = { locale: cfg.locale, params: cfg.params, listeners: { params: [], highlight: [], step: [] }, last: { highlight: [], step: null } };
  function post(msg) { msg.source = "chalk"; try { parent.postMessage(msg, "*"); } catch (e) {} }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function fire(kind, a, b) { state.listeners[kind].forEach(function (fn) { try { fn(a, b); } catch (e) { post({ type: "error", message: String(e && e.message || e) }); } }); }
  var nf = null;
  function format(n, digits) {
    if (typeof n !== "number" || !isFinite(n)) return String(n);
    var d = digits == null ? 3 : digits;
    try { nf = new Intl.NumberFormat(state.locale === "pl" ? "pl-PL" : "en-US", { maximumFractionDigits: d, minimumFractionDigits: 0, useGrouping: Math.abs(n) >= (state.locale === "pl" ? 10000 : 1000) }); return nf.format(n).replace("-", "\\u2212"); } catch (e) { return n.toFixed(d); }
  }
  window.chalk = {
    get locale() { return state.locale; },
    slider: function (name, min, max) { var v = state.params[name]; return typeof v === "number" ? clamp(v, min, max) : min; },
    param: function (name) { return state.params[name]; },
    onParams: function (fn) { state.listeners.params.push(fn); fn(state.params); },
    onHighlight: function (fn) { state.listeners.highlight.push(fn); fn(state.last.highlight); },
    onStep: function (fn) { state.listeners.step.push(fn); if (state.last.step) fn(state.last.step.index, state.last.step.visualState); },
    report: function (metric, value) { if (typeof value === "number" && isFinite(value)) post({ type: "report", name: String(metric), value: value }); },
    t: function (key) { var s = cfg.strings[key]; if (!s) return key; return s[state.locale] != null ? s[state.locale] : (s.en != null ? s.en : (s.pl != null ? s.pl : key)); },
    format: format
  };
  window.addEventListener("message", function (ev) {
    if (ev.source !== parent) return;
    var d = ev.data;
    if (!d || d.source !== "chalk") return;
    if (d.type === "params") { state.params = d.params || {}; fire("params", state.params); }
    else if (d.type === "highlight") { state.last.highlight = d.ids || []; fire("highlight", state.last.highlight); }
    else if (d.type === "step") { state.last.step = { index: d.index, visualState: d.visualState || {} }; fire("step", d.index, d.visualState || {}); }
    else if (d.type === "locale") { state.locale = d.locale; fire("params", state.params); }
  });
  window.addEventListener("error", function (e) { post({ type: "error", message: e.message || String(e.error) }); });
  window.addEventListener("unhandledrejection", function (e) { post({ type: "error", message: String(e.reason && e.reason.message || e.reason) }); });
  window.addEventListener("load", function () { post({ type: "ready" }); });
})();
`;

/**
 * LOCAL ADAPTER for SIMS' `buildSandboxHtml(visual, { locale, params, libSource })` (swap: import it from
 * `@chalk/sims` in CodePanel when it lands). Builds a CSP-locked document with the `chalk` SDK,
 * the optional library and the lesson's source.
 */
export function buildSandboxHtml(visual: CodeVisual, opts: SandboxOptions): string {
  const config = { locale: opts.locale, params: opts.params, strings: visual.strings ?? {} };
  const lib = visual.library !== "vanilla" && opts.libSource ? `<script>${escapeScript(opts.libSource)}</script>` : "";
  return `<!doctype html>
<html lang="${opts.locale}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent;font-family:system-ui,sans-serif}canvas{display:block}</style>
</head><body>
<script>window.__CHALK__=${escapeJson(config)};</script>
<script>${SDK}</script>
${lib}
<script>${escapeScript(visual.source)}</script>
</body></html>`;
}

/** Wrap three's CommonJS build (`three.cjs`) so it exposes `window.THREE` without a module loader. */
export function wrapThreeCjs(cjs: string): string {
  return `(function(){var module={exports:{}};var exports=module.exports;${cjs}\nwindow.THREE=module.exports;})();`;
}
