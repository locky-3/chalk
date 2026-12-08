import type { Locale } from "./common.js";
import type { ValidationIssue } from "./tools.js";
import type { Visual, VisualKind } from "./visual.js";

/**
 * Static (non-rendering) part of a visual engine. Implemented by:
 *  - @chalk/sims  for ode, world, math, code
 *  - @chalk/algo  for algorithm
 * Collected by the MCP server into an EngineRegistry and used by validate_lesson.
 * Must be pure, synchronous and runnable in Node (no DOM).
 */
export interface StaticEngine<K extends VisualKind = VisualKind> {
  readonly kind: K;
  /**
   * Semantic validation beyond Zod: expressions parse and only reference symbols in scope,
   * derivatives cover every state variable, controls reference known params, etc.
   * Paths are relative to the visual (the caller prefixes ["visual"]).
   */
  validate(visual: Extract<Visual, { kind: K }>): ValidationIssue[];
  /** Ids that LessonStep.highlight may reference. */
  elementIds(visual: Extract<Visual, { kind: K }>): string[];
  /**
   * Optional matcher for dynamic ids (algorithm: `var:arr[3]`, `line:5`).
   * Return true if `id` is a valid highlight target.
   */
  matchesElementId?(visual: Extract<Visual, { kind: K }>, id: string): boolean;
}

export type AnyStaticEngine = { [K in VisualKind]: StaticEngine<K> }[VisualKind];

/** Registry of static engines keyed by visual kind. */
export interface EngineRegistry {
  register<K extends VisualKind>(engine: StaticEngine<K>): void;
  get<K extends VisualKind>(kind: K): StaticEngine<K> | undefined;
  kinds(): VisualKind[];
}

export function createEngineRegistry(): EngineRegistry {
  const engines = new Map<VisualKind, StaticEngine<VisualKind>>();
  return {
    register(engine) {
      engines.set(engine.kind, engine as unknown as StaticEngine<VisualKind>);
    },
    get<K extends VisualKind>(kind: K) {
      return engines.get(kind) as unknown as StaticEngine<K> | undefined;
    },
    kinds() {
      return [...engines.keys()];
    },
  };
}

/** Helper for UI code that needs a default text locale. */
export type LocaleLike = Locale;
