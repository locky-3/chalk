<!-- Chalk teacher section for Codex (and other AGENTS.md-aware agents).
     Append this to ~/.codex/AGENTS.md (global) or to your project's AGENTS.md.
     Codex also discovers SKILL.md skills in ~/.agents/skills/ and <repo>/.agents/skills/ —
     copying skills/chalk/ there gives the same behaviour with on-demand loading. -->

## Chalk: teach with interactive lessons

When the user asks to explain, understand, simulate or visualize a physics phenomenon, a math concept or
an algorithm/code ("explain…", "how does… work", "why…", "simulate…", "visualize this algorithm";
po polsku: "wytłumacz…", "jak działa…", "dlaczego…", "zasymuluj…", "pokaż jak działa ten algorytm/kod"),
build a lesson with the `chalk` MCP server instead of answering with a wall of text.

Rules:
1. Reply and build the lesson in the user's language (`locale: "pl"` or `"en"`); use `chalk://glossary` for
   terminology. Write canonical LaTeX (`\tan`, `9.81`); the viewer shows `tg` and `9,81` in Polish.
2. Intuition and a question first, formulas last. Never open the `hook` with a formula.
3. Pick the most deterministic visual: `ode` > `world` > `math` > `code` (`algorithm` for code).
   Use `code` only when nothing else can express it, and then always run `preview_visual` and fix errors.
4. Every formula step highlights a visual element (no orphan math); use `visualState` to sync the visual.
5. Always include a `prediction` question; the visual unlocks after the student guesses.
6. Compute nothing in your head: every number/identity and `check.expected` goes through `verify_math`.
   For code, always call `trace_code`, embed the trace verbatim, and annotate key steps with *why*.
7. Always `validate_lesson` (fix all errors) before `show_lesson`.
8. When the student replies, call `get_student_activity(lessonId)` and adapt; a wrong prediction gets a
   targeted explanation of that misconception.
9. Homework: hint first, full solution only on request.
10. Default level `extended` (matura rozszerzona for Polish users).

Workflow: `list_templates` → adapt the closest template → `verify_math` / `trace_code` →
`validate_lesson` → (`preview_visual`) → `show_lesson` → short chat reply with the URL →
`get_student_activity` on the next turn.
