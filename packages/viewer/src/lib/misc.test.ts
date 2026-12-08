import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CodeVisual } from "@chalk/schema";
import { renderLatex, renderMarkdown, plainText } from "./markdown";
import { formatTraceValue, shortValue } from "./trace-format";
import { countNodes, layoutTree } from "./layout";
import { clampStep, commandForStep, isTypingTarget } from "./flow";
import { buildSandboxHtml, CODE_SANDBOX_PROTOCOL } from "@chalk/sims";
import { navigableSteps, nextIn } from "../visuals/algorithm/AlgorithmPanel";

describe("markdown", () => {
  it("renders KaTeX and strips scripts", () => {
    const html = renderMarkdown("Hi $x^2$ <script>alert(1)</script> **b**", "en");
    expect(html).toContain("katex");
    expect(html).not.toContain("<script");
    expect(html).toContain("<strong>b</strong>");
  });
  it("localizes math: decimal comma and Polish trig names", () => {
    const pl = renderLatex("\\tan x + 1.5", "pl");
    expect(pl).toContain("tg");
    expect(pl).toContain("{,}");
    expect(renderLatex("\\tan x + 1.5", "en")).toContain("tan");
  });
  it("inline mode has no paragraph wrapper", () => {
    expect(renderMarkdown("a", "en", true)).not.toContain("<p>");
  });
  it("plainText drops markup", () => {
    expect(plainText("**bold** text")).toContain("bold text");
  });
});

describe("trace-format", () => {
  it("uses decimal comma and semicolons in Polish", () => {
    expect(formatTraceValue([1.5, 2], "pl")).toContain("1,5");
    expect(formatTraceValue([1.5, 2], "pl")).toContain("; ");
    expect(formatTraceValue([1.5, 2], "en")).toContain("1.5, 2");
  });
  it("renders None/True and truncates", () => {
    expect(formatTraceValue(null, "en")).toBe("None");
    expect(formatTraceValue(true, "en")).toBe("True");
    expect(shortValue("abcdefghijklmnopqrstuvwxyz", "en", 10).length).toBeLessThanOrEqual(11);
  });
});

describe("layout", () => {
  const tree = [{ id: "a", label: "a", children: [{ id: "b", label: "b", children: [] }, { id: "c", label: "c", children: [] }] }];
  it("places children below the parent without overlap", () => {
    const l = layoutTree(tree);
    const by = Object.fromEntries(l.nodes.map((n) => [n.id, n]));
    expect(by.b!.y).toBeGreaterThan(by.a!.y);
    expect(by.b!.x).toBeLessThan(by.c!.x);
    expect(l.edges).toHaveLength(2);
    expect(countNodes(tree)).toBe(3);
  });
});

describe("flow", () => {
  it("clamps steps", () => {
    expect(clampStep(-3, 5)).toBe(0);
    expect(clampStep(9, 5)).toBe(4);
  });
  it("detects typing targets", () => {
    expect(isTypingTarget(document.createElement("input"))).toBe(true);
    expect(isTypingTarget(document.createElement("div"))).toBe(false);
  });
  it("preview pins time and stops playback", () => {
    const lesson = { steps: [{ visualState: { playing: true, time: 1 } }], visual: { kind: "ode" } } as never;
    const c = commandForStep(lesson, 0, 1, { preview: true, time: 2.5, first: true, reducedMotion: false });
    expect(c.time).toBe(2.5);
    expect(c.playing).toBe(false);
  });
});

describe("algorithm playback modes", () => {
  const views = [
    { index: 0, event: "call", annotation: undefined },
    { index: 1, event: "line", annotation: undefined },
    { index: 2, event: "line", annotation: { en: "x" } },
    { index: 3, event: "return", annotation: undefined },
  ] as never[];
  it("filters by mode", () => {
    expect(navigableSteps(views, "all")).toEqual([0, 1, 2, 3]);
    expect(navigableSteps(views, "lines")).toEqual([0, 1, 2, 3]);
    expect(navigableSteps(views, "annotated")).toEqual([0, 2, 3]);
  });
  it("nextIn walks both ways", () => {
    expect(nextIn([0, 2, 3], 0, 1)).toBe(2);
    expect(nextIn([0, 2, 3], 2, -1)).toBe(0);
    expect(nextIn([0, 2, 3], 3, 1)).toBeUndefined();
  });
});

describe("sandbox html", () => {
  it("uses the @chalk/sims sandbox: CSP, escaped user code, error forwarding", () => {
    const fx = JSON.parse(readFileSync(resolve(__dirname, "../../test-fixtures/code-p5-spring.json"), "utf8"));
    const visual = CodeVisual.parse({ ...fx.visual, library: "vanilla", source: "var s='</script><b>';" });
    const html = buildSandboxHtml(visual, { locale: "en", params: {} });
    expect(html).toContain("default-src 'none'");
    expect(html.match(/<\/script>/g)!.length).toBe(1);
    expect(html).not.toContain("</script><b>");
    expect(CODE_SANDBOX_PROTOCOL.error).toBe("error");
  });
});
