import {
  Lesson,
  type EngineRegistry,
  type Lesson as LessonT,
  type Locale,
  type ValidationIssue,
  type ValidationReport,
  type Visual,
} from "@chalk/schema";

type Path = (string | number)[];

function isLocalizedText(v: unknown): v is { en?: string; pl?: string } {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  return keys.length > 0 && keys.every((k) => (k === "en" || k === "pl") && typeof (v as Record<string, unknown>)[k] === "string");
}

/** Walk every LocalizedText in the lesson (the raw trace is skipped). */
function walkTexts(node: unknown, path: Path, visit: (t: { en?: string; pl?: string }, path: Path) => void): void {
  if (isLocalizedText(node)) return visit(node, path);
  if (Array.isArray(node)) return node.forEach((x, i) => walkTexts(x, [...path, i], visit));
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (path.length === 1 && path[0] === "visual" && k === "trace") continue;
      walkTexts(v, [...path, k], visit);
    }
  }
}

function paramsOf(visual: Visual): Record<string, number> | null {
  return "params" in visual ? visual.params : null;
}

function controlsOf(visual: Visual) {
  return "controls" in visual ? visual.controls : [];
}

/** Semantic checks that hold for every visual kind. */
export function semanticIssues(lesson: LessonT, registry: EngineRegistry): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (severity: ValidationIssue["severity"], code: string, path: Path, message: string) =>
    issues.push({ severity, code, path, message });
  const primary: Locale = lesson.locale;
  const secondary: Locale = primary === "en" ? "pl" : "en";

  // Locales.
  let missingSecondary = 0;
  let presentSecondary = 0;
  walkTexts(lesson, [], (t, path) => {
    if (t[primary] === undefined) add("error", "missing_locale", path, `Missing primary-locale ("${primary}") text`);
    if (t[secondary] === undefined) missingSecondary++;
    else presentSecondary++;
  });
  if (presentSecondary > 0 && missingSecondary > 0)
    add("warning", "partial_translation", [], `${missingSecondary} text field(s) lack "${secondary}"; the viewer will show a "not translated" badge`);

  // Intuition first.
  const hook = lesson.hook[primary]?.trimStart() ?? "";
  if (hook.startsWith("$")) add("warning", "formula_first", ["hook", primary], "Never open with a formula: start with intuition or a question");

  // Engine checks.
  const visual = lesson.visual;
  const engine = registry.get(visual.kind);
  let ids = new Set<string>();
  if (!engine) {
    add("warning", "no_engine", ["visual", "kind"], `No validator registered for visual kind "${visual.kind}" yet; only schema checks ran`);
  } else {
    for (const i of engine.validate(visual as never)) issues.push({ ...i, path: ["visual", ...i.path] });
    ids = new Set(engine.elementIds(visual as never));
  }

  // Steps: highlights, orphan math, visual state.
  const params = paramsOf(visual);
  const controls = controlsOf(visual);
  lesson.steps.forEach((step, i) => {
    const sp: Path = ["steps", i];
    (step.highlight ?? []).forEach((id, j) => {
      const ok = ids.has(id) || (engine?.matchesElementId?.(visual as never, id) ?? false);
      if (engine && !ok) add("error", "unknown_highlight", [...sp, "highlight", j], `Unknown highlight id "${id}". Known: ${[...ids].join(", ") || "(none)"}`);
    });
    if (step.latex && visual.kind !== "algorithm" && !(step.highlight && step.highlight.length > 0))
      add("error", "orphan_math", [...sp, "highlight"], "Every formula step must highlight at least one visual element");
    const vs = step.visualState;
    if (!vs) return;
    for (const [name, value] of Object.entries(vs.params ?? {})) {
      if (!params || !(name in params)) {
        add("error", "unknown_param", [...sp, "visualState", "params", name], `Unknown param "${name}"`);
        continue;
      }
      const c = controls.find((x) => x.param === name);
      if (c && (value < c.min || value > c.max))
        add("error", "param_out_of_range", [...sp, "visualState", "params", name], `${name} = ${value} is outside the slider range [${c.min}, ${c.max}]`);
    }
    if (vs.traceStep !== undefined) {
      if (visual.kind !== "algorithm") add("warning", "trace_step_ignored", [...sp, "visualState", "traceStep"], "traceStep only applies to algorithm visuals");
      else if (vs.traceStep >= visual.trace.steps.length)
        add("error", "trace_step_out_of_range", [...sp, "visualState", "traceStep"], `Trace has ${visual.trace.steps.length} steps`);
    }
  });

  // Prediction & check.
  const pred = lesson.prediction;
  if (!pred) add("warning", "no_prediction", ["prediction"], "Ask a prediction question before the visual unlocks");
  else if (pred.correctOption !== undefined && (!pred.options || pred.correctOption >= pred.options.length))
    add("error", "bad_correct_option", ["prediction", "correctOption"], "correctOption must index into options");
  if (lesson.check.answerType === "choice" && lesson.check.options && Number(lesson.check.expected) >= lesson.check.options.length)
    add("error", "bad_expected_choice", ["check", "expected"], "expected must be the index of an option");
  if (lesson.misconceptions.length === 0) add("warning", "no_misconceptions", ["misconceptions"], "List at least one common misconception");
  return issues;
}

export interface ValidationResult extends ValidationReport {
  lesson?: LessonT;
}

/** Zod + semantic validation. `ok` is false when any error-severity issue exists. */
export function validateLesson(input: unknown, registry: EngineRegistry): ValidationResult {
  const parsed = Lesson.safeParse(input);
  if (!parsed.success) {
    const issues: ValidationIssue[] = parsed.error.issues.map((i) => ({
      severity: "error",
      code: "zod",
      path: i.path.filter((p): p is string | number => typeof p !== "symbol"),
      message: i.message,
    }));
    return { ok: false, issues };
  }
  const issues = semanticIssues(parsed.data, registry);
  return { ok: !issues.some((i) => i.severity === "error"), issues, lesson: parsed.data };
}
