/**
 * Highlight ids (`LessonStep.highlight`): scene/primitive/body ids, or for algorithms
 * `line:<n>`, `var:<name>`, `var:<name>[<i>]`, `frame:<id>`, `stdout`.
 */

export interface HighlightState {
  /** Highlight ids that exist in this visual. */
  active: ReadonlySet<string>;
  /** True when at least one active id exists: non-highlighted elements are dimmed. */
  dimOthers: boolean;
}

/**
 * Keep only highlight ids this visual knows, so a typo or an id of a different visual never dims everything.
 * `known === undefined` keeps all ids (algorithm visuals have dynamic ids).
 */
export function resolveHighlights(ids: readonly string[] | undefined, known?: ReadonlySet<string>): HighlightState {
  const active = new Set((ids ?? []).filter((id) => !known || known.has(id)));
  return { active, dimOthers: active.size > 0 };
}

/** CSS class for an element given the highlight state. */
export function highlightClass(state: HighlightState, id: string): string {
  if (!state.dimOthers) return "";
  return state.active.has(id) ? "is-hl" : "is-dim";
}

/** `var:arr` also covers `var:arr[3]` and `var:arr[3][1]`; `var:arr[3]` does not cover `var:arr`. */
export function coversId(highlight: string, id: string): boolean {
  if (highlight === id) return true;
  return id.startsWith(highlight) && id.charAt(highlight.length) === "[";
}

/** Does any highlight id equal or cover `id`? */
export function isHighlighted(active: ReadonlySet<string>, id: string): boolean {
  if (active.has(id)) return true;
  for (const h of active) if (coversId(h, id)) return true;
  return false;
}

/** Is `id` a strict ancestor of a highlighted element (`var:arr` when `var:arr[2]` is highlighted)? */
export function hasHighlightedChild(active: ReadonlySet<string>, id: string): boolean {
  for (const h of active) if (h !== id && coversId(id, h)) return true;
  return false;
}

export function lineHighlights(active: ReadonlySet<string>): Set<number> {
  const out = new Set<number>();
  for (const h of active) {
    const m = /^line:(\d+)$/.exec(h);
    if (m) out.add(Number(m[1]));
  }
  return out;
}
