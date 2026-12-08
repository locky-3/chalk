import type { Scene, ScenePrimitive, ValidationIssue } from "@chalk/schema";
import { compileExpr, parseExpr, type CompiledExpr } from "./expr.js";
import type { EvaluatedPrimitive } from "./types.js";

/** Field names of a primitive that hold Exprs (everything that is a string except metadata). */
const NON_EXPR_KEYS = new Set(["id", "type", "label", "color", "text", "unit", "series", "points", "yLabel", "yUnit", "direction"]);

function exprFields(p: ScenePrimitive): Array<[string, string]> {
  return Object.entries(p).filter(
    (e): e is [string, string] => typeof e[1] === "string" && !NON_EXPR_KEYS.has(e[0]),
  );
}

/** Validate every expression of a scene against the allowed symbols. */
export function validateScene(scene: Scene, allowed: ReadonlySet<string>, basePath: (string | number)[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();
  scene.primitives.forEach((p, i) => {
    const path = [...basePath, "primitives", i];
    if (seen.has(p.id)) issues.push({ severity: "error", code: "duplicate_id", path: [...path, "id"], message: `Duplicate primitive id "${p.id}"` });
    seen.add(p.id);
    for (const [key, src] of exprFields(p)) {
      const r = parseExpr(src, allowed);
      if (!r.ok) issues.push({ severity: "error", code: "expr", path: [...path, key], message: r.error.message });
    }
    if (p.type === "polygon") {
      p.points.forEach((pt, j) =>
        pt.forEach((src, k) => {
          const r = parseExpr(src, allowed);
          if (!r.ok) issues.push({ severity: "error", code: "expr", path: [...path, "points", j, k], message: r.error.message });
        }),
      );
    }
    if (p.type === "plotVsTime") {
      p.series.forEach((s, j) => {
        const r = parseExpr(s.expr, allowed);
        if (!r.ok) issues.push({ severity: "error", code: "expr", path: [...path, "series", j, "expr"], message: r.error.message });
      });
    }
  });
  return issues;
}

export function sceneElementIds(scene: Scene): string[] {
  const ids: string[] = [];
  for (const p of scene.primitives) {
    ids.push(p.id);
    if (p.type === "plotVsTime") for (const s of p.series) ids.push(s.id);
  }
  return ids;
}

interface CompiledPrimitive {
  source: ScenePrimitive;
  fields: Array<[string, CompiledExpr]>;
  visibleWhen?: CompiledExpr;
  points?: Array<[CompiledExpr, CompiledExpr]>;
  series?: Array<{ id: string; expr: CompiledExpr }>;
}

/**
 * Compiled scene: evaluate primitives for a scope. History-dependent primitives (trail, plotVsTime)
 * get their points from `history` (scopes at earlier sample times, oldest first).
 */
export class CompiledScene {
  private readonly prims: CompiledPrimitive[];

  constructor(scene: Scene) {
    this.prims = scene.primitives.map((p) => {
      const c: CompiledPrimitive = {
        source: p,
        fields: exprFields(p).filter(([k]) => k !== "visibleWhen").map(([k, src]) => [k, compileExpr(src)]),
      };
      if (p.visibleWhen) c.visibleWhen = compileExpr(p.visibleWhen);
      if (p.type === "polygon") c.points = p.points.map(([x, y]) => [compileExpr(x), compileExpr(y)]);
      if (p.type === "plotVsTime") c.series = p.series.map((s) => ({ id: s.id, expr: compileExpr(s.expr) }));
      return c;
    });
  }

  evaluate(scope: Record<string, number>, history: () => Array<Record<string, number>>): EvaluatedPrimitive<ScenePrimitive>[] {
    let hist: Array<Record<string, number>> | null = null;
    const getHistory = () => (hist ??= history());
    return this.prims.map((c) => {
      const values: Record<string, number> = {};
      for (const [k, e] of c.fields) values[k] = e.evaluate(scope);
      const out: EvaluatedPrimitive<ScenePrimitive> = {
        source: c.source,
        visible: c.visibleWhen ? Boolean(c.visibleWhen.evaluate(scope)) : true,
        values,
      };
      if (c.points) out.points = c.points.map(([x, y]) => [x.evaluate(scope), y.evaluate(scope)]);
      if (c.source.type === "trail") {
        const xs = c.fields.find(([k]) => k === "x")?.[1];
        const ys = c.fields.find(([k]) => k === "y")?.[1];
        const max = c.source.maxPoints ?? 5000;
        const h = getHistory();
        const from = Math.max(0, h.length - max);
        out.points = xs && ys ? h.slice(from).map((s) => [xs.evaluate(s), ys.evaluate(s)]) : [];
      }
      if (c.series) {
        const h = getHistory();
        out.series = c.series.map((s) => ({ id: s.id, points: h.map((sc) => [sc.t ?? 0, s.expr.evaluate(sc)]) }));
      }
      return out;
    });
  }
}
