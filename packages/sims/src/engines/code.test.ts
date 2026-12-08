import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { CodeVisual } from "@chalk/schema";
import { buildSandboxHtml, codeStaticEngine, CODE_SANDBOX_PROTOCOL } from "./code.js";

const visual: CodeVisual = {
  kind: "code", library: "vanilla", source: "chalk.report('energy', chalk.param('speed') ** 2 / 2)",
  params: { speed: 2 }, controls: [], strings: { name: { en: "Ball" } }, equations: [{ latex: "E=v^2/2" }],
  sanityMetrics: [{ name: "energy", label: { en: "Energy", pl: "Energia" } }], elementIds: ["ball"],
};

describe("code sandbox", () => {
  it.each(["fetch", "XMLHttpRequest", "WebSocket", "importScripts", "eval", "Function(", "document.cookie"])(
    "lints references to %s", (source) => {
      expect(codeStaticEngine.validate({ ...visual, source })).toMatchObject([{ code: "unsafe_source" }]);
    },
  );

  it("embeds exact scripts and delivers reports, translations and parent updates", () => {
    const libSource = 'const metadata = "</script>więcej"';
    const html = buildSandboxHtml({
      ...visual, source: visual.source + "; chalk.onParams(() => chalk.report('energy', chalk.slider('speed', 0, 20) ** 2 / 2));",
    }, { locale: "pl", params: { speed: 4 }, libSource });
    expect(html).toContain("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:");
    expect(html).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|importScripts)\b/);
    expect(html.match(/<\/script>/g)).toHaveLength(1);

    const messages: unknown[] = [];
    const scripts: string[] = [];
    const parent = { postMessage: (msg: unknown) => messages.push(msg) };
    let onMessage: (event: unknown) => void = () => undefined;
    const context = {
      window: {} as { chalk?: { format(n: number): string; t(key: string): string } },
      parent,
      addEventListener: (type: string, callback: typeof onMessage) => { if (type === "message") onMessage = callback; },
      document: { createElement: () => ({}), body: { append: ({ textContent }: { textContent: string }) => {
        scripts.push(textContent);
        runInNewContext(textContent, { chalk: context.window.chalk });
      } } },
    };
    runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)![1]!, context);
    expect(scripts[0]).toBe(libSource);
    expect(messages).toEqual([
      { source: "chalk", type: CODE_SANDBOX_PROTOCOL.report, metric: "energy", value: 8 },
      { source: "chalk", type: CODE_SANDBOX_PROTOCOL.ready },
    ]);
    onMessage({ source: {}, data: { source: "chalk", type: "params", params: { speed: 5 } } });
    expect(messages).toHaveLength(2);
    onMessage({ source: parent, data: { source: "chalk", type: "params", params: { speed: 6 } } });
    expect(messages.at(-1)).toMatchObject({ metric: "energy", value: 18 });
    expect(context.window.chalk?.format(1.25)).toBe("1,25");
    expect(context.window.chalk?.t("name")).toBe("Ball");
  });
});
