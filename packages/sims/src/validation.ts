import type { Control, Params, ValidationIssue } from "@chalk/schema";
import { parseExpr } from "./expr.js";

export type Path = (string | number)[];
export const issue = (code: string, path: Path, message: string): ValidationIssue =>
  ({ severity: "error", code, path, message });

export function checkExpr(src: string | number, allowed: ReadonlySet<string>, path: Path, issues: ValidationIssue[]) {
  const result = parseExpr(src, allowed);
  if (!result.ok) issues.push(issue("expr", path, result.error.message));
}

export function checkControls(params: Params, controls: Control[], issues: ValidationIssue[]) {
  controls.forEach((c, i) => {
    const value = params[c.param];
    if (!Object.hasOwn(params, c.param)) {
      issues.push(issue("unknown_param", ["controls", i, "param"], `Control references unknown param "${c.param}"`));
    } else if (value! < c.min || value! > c.max) {
      issues.push(issue("param_out_of_range", ["controls", i], `Param "${c.param}" is outside [${c.min}, ${c.max}]`));
    }
  });
}

export function checkIds(entries: Iterable<[string, Path]>, issues: ValidationIssue[]) {
  const seen = new Set<string>();
  for (const [id, path] of entries) {
    if (seen.has(id)) issues.push(issue("duplicate_id", path, `Duplicate id "${id}"`));
    seen.add(id);
  }
}
