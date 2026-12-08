import { COLOR_TOKENS } from "@chalk/schema";

const TOKENS = new Set<string>(COLOR_TOKENS);

/** Theme token -> CSS variable (adapts to dark mode); a CSS color passes through; fallback otherwise. */
export function cssColor(color: string | undefined, fallback = "primary"): string {
  const c = color ?? fallback;
  if (TOKENS.has(c)) return `var(--c-${c})`;
  if (/^#[0-9a-f]{3,8}$/i.test(c) || /^(rgb|hsl)a?\(/i.test(c)) return c;
  return TOKENS.has(fallback) ? `var(--c-${fallback})` : fallback;
}

const CYCLE = ["primary", "secondary", "accent", "info", "success", "warning"] as const;
/** Deterministic default color for the n-th unnamed thing. */
export function cycleColor(index: number): string {
  return `var(--c-${CYCLE[((index % CYCLE.length) + CYCLE.length) % CYCLE.length]})`;
}
