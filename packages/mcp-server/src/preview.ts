import type { ViewerServer } from "./http.js";

export interface PreviewResult {
  ok: boolean;
  /** PNG, base64. */
  screenshot?: string;
  ready: boolean;
  consoleErrors: string[];
  pageErrors: string[];
  metrics: Record<string, number>;
  error?: string;
  url?: string;
}

interface ChalkWindow {
  __chalk?: { ready?: boolean; errors?: string[]; metrics?: Record<string, number> };
}

type Browser = { newPage(opts: object): Promise<Page>; close(): Promise<void> };
type Page = {
  on(ev: string, fn: (arg: never) => void): void;
  goto(url: string, opts: object): Promise<unknown>;
  waitForFunction(fn: () => boolean, arg: undefined, opts: object): Promise<unknown>;
  evaluate<T>(fn: () => T): Promise<T>;
  screenshot(opts: object): Promise<Buffer>;
  waitForTimeout(ms: number): Promise<void>;
};

let browserPromise: Promise<Browser> | undefined;

async function getBrowser(): Promise<Browser> {
  browserPromise ??= (async () => {
    let pw: { chromium: { launch(opts: object): Promise<Browser> } };
    try {
      pw = (await import("playwright-core")) as unknown as typeof pw;
    } catch {
      throw new Error("preview_visual needs playwright-core: `npm i -g playwright-core` or install chalk-mcp with optional dependencies.");
    }
    try {
      return await pw.chromium.launch({ headless: true });
    } catch (first) {
      try {
        return await pw.chromium.launch({ headless: true, channel: "chrome" });
      } catch {
        throw new Error(`Could not launch Chromium (${(first as Error).message.split("\n")[0]}). Run \`npx playwright install chromium-headless-shell\`.`);
      }
    }
  })();
  try {
    return await browserPromise;
  } catch (e) {
    browserPromise = undefined;
    throw e;
  }
}

export async function closePreviewBrowser(): Promise<void> {
  const b = browserPromise;
  browserPromise = undefined;
  if (b) await (await b.catch(() => undefined))?.close();
}

/** Render a stored lesson headlessly via the viewer's preview hooks (`?preview=1`, window.__chalk). */
export async function previewLesson(
  server: ViewerServer,
  lessonId: string,
  opts: { step?: number; time?: number; timeoutMs?: number; width?: number; height?: number } = {},
): Promise<PreviewResult> {
  await server.start();
  const query: Record<string, string> = { preview: "1" };
  if (opts.step !== undefined) query.step = String(opts.step);
  if (opts.time !== undefined) query.time = String(opts.time);
  const url = server.url(lessonId, query);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  let browser: Browser;
  try {
    browser = await getBrowser();
  } catch (e) {
    return { ok: false, ready: false, consoleErrors, pageErrors, metrics: {}, error: (e as Error).message, url };
  }
  const page = await browser.newPage({ viewport: { width: opts.width ?? 1280, height: opts.height ?? 800 }, deviceScaleFactor: 1 });
  page.on("console", ((msg: { type(): string; text(): string }) => {
    if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 1000));
  }) as (arg: never) => void);
  page.on("pageerror", ((err: Error) => pageErrors.push(String(err.message).slice(0, 1000))) as (arg: never) => void);
  let ready = false;
  try {
    await page.goto(url, { waitUntil: "load", timeout: opts.timeoutMs ?? 15_000 });
    try {
      await page.waitForFunction(() => (globalThis as unknown as ChalkWindow).__chalk?.ready === true, undefined, { timeout: opts.timeoutMs ?? 15_000 });
      ready = true;
    } catch {
      ready = false;
    }
    await page.waitForTimeout(250);
    const state = await page.evaluate(() => {
      const c = (globalThis as unknown as ChalkWindow).__chalk;
      return { errors: c?.errors ?? [], metrics: c?.metrics ?? {} };
    });
    const png = await page.screenshot({ type: "png", fullPage: false });
    const allErrors = [...new Set([...consoleErrors, ...state.errors])];
    return {
      ok: ready && allErrors.length === 0 && pageErrors.length === 0,
      screenshot: Buffer.from(png).toString("base64"),
      ready,
      consoleErrors: allErrors,
      pageErrors,
      metrics: state.metrics,
      url,
    };
  } catch (e) {
    return { ok: false, ready, consoleErrors, pageErrors, metrics: {}, error: (e as Error).message, url };
  } finally {
    await (page as unknown as { close(): Promise<void> }).close().catch(() => undefined);
  }
}
