import type { Locale } from "@chalk/schema";

/** Parsed `location.search`. Everything is optional; invalid values are ignored. */
export interface ViewerQuery {
  /** `?lesson=<id>`: fetch `/api/lessons/<id>`. */
  lesson?: string;
  /** `?example=<name>`: bundled example (dev + docs). */
  example?: string;
  /** `?locale=pl|en` overrides everything else. */
  locale?: Locale;
  /** `?preview=1`: headless preview mode (no lock, no animations, `window.__chalk`). */
  preview: boolean;
  /** `&step=<n>`: apply this lesson step (preview). */
  step?: number;
  /** `&time=<t>`: seek the visual to this time (preview). */
  time?: number;
  /** `?dev=1`: show the example index even in a production build. */
  dev: boolean;
}

function num(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function parseQuery(search: string): ViewerQuery {
  const q = new URLSearchParams(search);
  const locale = q.get("locale");
  const step = num(q.get("step"));
  const time = num(q.get("time"));
  const out: ViewerQuery = {
    preview: q.get("preview") === "1" || q.get("preview") === "true",
    dev: q.get("dev") === "1",
  };
  const lesson = q.get("lesson");
  const example = q.get("example");
  if (lesson) out.lesson = lesson;
  if (example) out.example = example;
  if (locale === "pl" || locale === "en") out.locale = locale;
  if (step !== undefined && step >= 0) out.step = Math.floor(step);
  if (time !== undefined && time >= 0) out.time = time;
  return out;
}
