// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Lesson, type Locale } from "@chalk/schema";
import { Header } from "./Header";
import { LessonView } from "./LessonView";
import { UiProvider } from "../lib/ui";
import { parseQuery } from "../lib/query";

const raw = JSON.parse(readFileSync(resolve(__dirname, "../../../../examples/projectile-range-45.json"), "utf8"));
const lesson = Lesson.parse(raw);

beforeAll(() => {
  // jsdom lacks these; the viewer feature-detects IntersectionObserver but SVG sizing needs ResizeObserver.
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
});
afterEach(cleanup);

function Harness({ l, initial = "en" }: { l: Lesson; initial?: Locale }) {
  const [locale, setLocale] = useState<Locale>(initial);
  return (
    <UiProvider locale={locale}>
      <Header lesson={l} onLocale={setLocale} theme="system" onTheme={() => {}} connected={false} />
      <LessonView lesson={l} locale={locale} live={null} query={parseQuery("?example=x")} />
    </UiProvider>
  );
}

const panel = () => document.querySelector(".visual-panel") as HTMLElement;

describe("prediction lock", () => {
  it("locks the visual until a guess is committed, then reveals it with feedback", async () => {
    render(<Harness l={lesson} />);
    await waitFor(() => expect(panel()).toBeTruthy());
    expect(panel().dataset.locked).toBe("true");
    expect(document.querySelector(".lock-overlay")).toBeTruthy();
    expect(panel().querySelector(".visual-body")?.hasAttribute("inert")).toBe(true);
    expect(screen.queryByTestId("step-counter")).toBeNull();

    const commit = screen.getByRole("button", { name: /lock in|commit|confirm/i });
    expect((commit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("30°", { exact: false }));
    fireEvent.click(commit);

    await waitFor(() => expect(panel().dataset.locked).toBe("false"));
    expect(screen.getByTestId("prediction-feedback").dataset.correct).toBe("false");
    expect(screen.getByTestId("step-counter")).toBeTruthy();
  });

  it("marks the right option correct", async () => {
    render(<Harness l={lesson} />);
    fireEvent.click(screen.getByLabelText("45°", { exact: false }));
    fireEvent.click(screen.getByRole("button", { name: /lock in|commit|confirm/i }));
    await waitFor(() => expect(screen.getByTestId("prediction-feedback").dataset.correct).toBe("true"));
  });
});

describe("step navigation", () => {
  async function unlock() {
    render(<Harness l={lesson} />);
    fireEvent.click(screen.getByLabelText("45°", { exact: false }));
    fireEvent.click(screen.getByRole("button", { name: /lock in|commit|confirm/i }));
    await waitFor(() => expect(screen.getByTestId("step-counter")).toBeTruthy());
    await waitFor(() => expect(document.querySelector("svg [data-id]")).toBeTruthy());
  }

  it("highlights the step's ids and dims the rest, and moves with buttons and arrow keys", async () => {
    await unlock();
    expect(screen.getByTestId("step-counter").textContent).toBe("Step 1 of 5");
    const hl = () => Array.from(document.querySelectorAll("svg .is-hl")).map((n) => (n as HTMLElement).dataset.id);
    expect(hl()).toEqual(expect.arrayContaining(["vxArrow", "vyArrow", "angleArc"]));
    expect(document.querySelectorAll("svg .is-dim").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    await waitFor(() => expect(screen.getByTestId("step-counter").textContent).toBe("Step 2 of 5"));
    expect(hl()).toEqual(expect.arrayContaining(["trail"]));
    expect(hl()).not.toContain("vxArrow");

    fireEvent.keyDown(window, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByTestId("step-counter").textContent).toBe("Step 3 of 5"));
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await waitFor(() => expect(screen.getByTestId("step-counter").textContent).toBe("Step 2 of 5"));
  });

  it("ignores arrow keys typed into an input", async () => {
    await unlock();
    const input = screen.getByLabelText(/your answer/i);
    fireEvent.keyDown(input, { key: "ArrowRight" });
    expect(screen.getByTestId("step-counter").textContent).toBe("Step 1 of 5");
  });
});

describe("locale", () => {
  it("switches UI strings and lesson text with the toggle", () => {
    render(<Harness l={lesson} />);
    expect(screen.getByText("Why is the range largest at 45°?")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: /language/i })).getByText("PL"));
    expect(screen.getByText(/Dlaczego zasięg jest największy/)).toBeTruthy();
    expect(screen.getByText("Zatwierdzam")).toBeTruthy();
  });

  it("falls back to another language with a 'not translated' badge", () => {
    const partial = Lesson.parse({ ...raw, hook: { en: "Only English here." } });
    render(<Harness l={partial} initial="pl" />);
    expect(screen.getByText("Only English here.")).toBeTruthy();
    expect(document.querySelectorAll(".pill-warn").length).toBeGreaterThan(0);
  });
});
