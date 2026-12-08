# Decisions

Append-only log. Newest last. Format: `## YYYY-MM-DD [ROLE] Title`, then context → decision → consequence.

## 2026-12-08 [LEAD] Toolchain versions
Picked well-established majors over the newest ones to reduce risk for four agents working in parallel:
TypeScript 5.9 (not the 7.x native port), Vitest 3.2, Vite 7, @vitejs/plugin-react 5, React 19, pnpm 9.
Zod 4 (`z.toJSONSchema` built in, which removes the `zod-to-json-schema` dependency).
@modelcontextprotocol/sdk 1.32 accepts Zod 4. Upgrading to TS 7 / Vitest 5 is a separate later task.

## 2026-12-08 [LEAD] Package names and layout
Internal packages are scoped `@chalk/*` (`schema`, `i18n`, `sims`, `algo`, `viewer`), and the published
package is `chalk-mcp` (bin `chalk-mcp`). In Phase 2, `chalk-mcp` will bundle the workspace packages and
the viewer build so that `npx -y chalk-mcp` needs nothing else from npm under `@chalk`.

## 2026-12-08 [LEAD] Build: tsc to dist, packages import each other's dist
Every library builds with `tsc` to `dist/` and exports only `dist`. `pnpm -r build` runs in topological
order. Tests import sibling packages through their builds, so you must build before you test. This is
simpler than source aliases and matches what ships.

## 2026-12-08 [LEAD] Strict objects in the schema
All schema objects are `z.strictObject`. Unknown keys are errors, because a model typo (`hilight`)
should fail loudly instead of being silently dropped.

## 2026-12-08 [LEAD] `lesson` tool arguments are generic objects
`validate_lesson`, `show_lesson` and `preview_visual` declare `lesson` as `Record<string, unknown>` and
validate inside the handler. If the SDK validated against the full schema, the agent would get one
opaque error. Our validator returns every issue with a path and an actionable message. The full JSON
Schema is available as `chalk://schema`.

## 2026-12-08 [LEAD] Schema refinements beyond the brief (shape kept)
- `Lesson.schemaVersion?: 1`.
- `prediction.correctOption` and `prediction.reveal` enable targeted feedback for a wrong guess.
- `check.variables`, `unit`, `hint` (supports "hint first" for homework) and `explanation`.
- `visualState.playing`.
- `ode`: `params` is a `Record<Id, number>` of defaults. Sliders are `controls`, separate from params,
  so not every param needs a slider. `derived`, `events` (`stop`/`set` with a false→true trigger),
  and `metrics` (sanity checks) were added.
- Scene primitives gained `polygon` (inclined planes) and `arc` (angle markers). `math` gained `vector` and `secant`.
- `code` visual: `elementIds` makes highlight validation possible, and `strings` backs `chalk.t(key)`.
- `NumOrExpr` is used wherever a value is evaluated once over params (initial conditions, `tMax`, world setup).

## 2026-12-08 [LEAD] Expression language = whitelisted mathjs
Expressions are mathjs strings. The parse tree is checked against whitelists of node types, operators,
functions and symbols (`parseExpr` in `@chalk/sims`) before `compile()`, and nothing goes through `eval`.
Angles are in radians. Booleans evaluate to 1/0, so events can be written as `y < 0`.

## 2026-12-08 [LEAD] Trace value encoding
Python values map to JSON with tagged forms for anything JSON can't represent: `$tuple`, `$dict`
(as pairs, which keeps int keys for adjacency lists), `$set`, `$float`, `$obj`, `$trunc`, `$repr`, `$ref`.
`stdout` is stored per step as a delta to keep traces small.

## 2026-12-08 [LEAD] Polish number formatting
Decimal comma. Thousands are grouped with U+202F (a narrow no-break space: a thin space that never
breaks a line), and only from 5 integer digits (`1000`, `12 345`), which follows Polish typographic
practice and `Intl` pl-PL. Scientific notation uses `·` in pl and `×` in en. Negative numbers use U+2212.
`parseLocaleNumber` treats a lone comma as a decimal separator even in en, because answers are far more
often decimals than thousands.

## 2026-12-08 [LEAD] KaTeX localization by macros
The agent writes canonical LaTeX (`\tan`). In Polish, the viewer passes `KATEX_MACROS.pl`
(`\tan → \operatorname{tg}`, …) and runs `localizeLatex` to turn `9.81` into `9{,}81`, but only outside `\text{}`.

## 2026-12-08 [LEAD] glossary.json location
The glossary lives at `packages/i18n/glossary.json` as specified and is imported with a JSON import
attribute. As a result, i18n compiles with `rootDir: "."` and its entry point is `dist/src/index.js`.
The file is also exported as `@chalk/i18n/glossary.json`.

## 2026-12-08 [LEAD] Static vs runtime engine split
`StaticEngine` (validate + element ids, DOM-free) lives in `@chalk/schema`, so the MCP server, sims
and algo share it without depending on each other. Runtime interfaces (`SimulationInstance`, `Frame`)
live in `@chalk/sims` because only the viewer and `preview_visual` need them.

## 2026-12-08 [LEAD] Minimal placeholder implementations in Phase 0
A small fixed-step RK4 ode engine, a naive `analyzeTrace` and a raw-JSON viewer ship now, so the
projectile template is tested end to end and every interface has a working reference. Owners replace
the internals and keep the signatures.

## 2026-12-08 [ALGO] Python limits and trace values

The CLI keeps the version-1 schema. It serializes deques as arrays, limits nested
values by depth, size and a per-event traversal budget, and uses `$trunc` for cycles.
Top-level container aliases share a runtime ID in `ids`. Trace capture avoids
calling user-defined repr methods. The deadline combines trace checks with a
POSIX timer where available. The restricted builtins and source checks limit the
Python surface for lesson snippets. The server still owns the outer process
timeout and any OS-level isolation needed for untrusted workloads.

## 2026-12-08 [ALGO] Structure inference and examples

The analyzer compares values within each frame so a recursive child cannot
overwrite its caller's previous local snapshot. Index inference uses simple
source expressions and Python negative indices. Explicit hints override inference.
Rectangular list data defaults to a matrix unless the variable name suggests a
graph or a hint specifies one. Directed edges are inferred from asymmetric
adjacency. Hinted nested trees use `[label, ...children]` for both lists and tuples.
The viewer owns layout and rendering.

The example generator resolves bilingual annotations to actual line events. It
keeps the trace verbatim, so process-local object IDs can differ between runs.
The Fibonacci example shares an explicit memo dictionary to show both cache
state and the reduction in traced function calls.

## 2026-12-08 [LEAD] Phase 2: roles delegated to different models
At the start of Phase 2, no SIMS, VIEWER or ALGO branch existed. On the user's instruction to balance cost
and performance across providers, LEAD delegated each role to its own worktree and branch: SIMS to Codex
gpt-6.2-sol (high reasoning: numerics, Rapier, math sampling), ALGO to Codex gpt-6.2-sol (medium: tracer
and analysis), and VIEWER to Claude Sonnet 5.5 (UI). LEAD (Claude Opus) integrates and merges.

## 2026-12-08 [LEAD] SymPy runs as a persistent worker
`sympy_check.py --serve` reads JSON lines and replies with one line per request, echoing `id`. The server
keeps one worker alive so that grading a student answer does not pay the ~1 s SymPy import each time.
A request that takes longer than 20 s kills and restarts the worker.

## 2026-12-08 [LEAD] Parsing untrusted math input
Student answers reach SymPy, whose `parse_expr` uses eval internally. Defences: a character whitelist
(no quotes, brackets, braces or `:` attribute tricks; `:` becomes division), a ban on identifiers starting
with `_` or containing `__`, `__builtins__` set to `{}`, and a curated function namespace. Unknown names
become symbols. With implicit multiplication, `f(x)` for an unknown `f` means `f*x`, which is right for
student input like `a(b+c)`. There is no `split_symbols`, so `v0`, `alpha` and `range` stay single symbols.

## 2026-12-08 [LEAD] Decimal commas vs argument commas
A comma between digits is a decimal separator when the locale is `pl`, when `;` appears (then `;` separates
arguments), or when the input has no parentheses (a bare `40,77`). Otherwise commas separate arguments.
Lesson authors should keep `check.expected` free of comma-separated arguments (prefer `15/2` over
`integrate(f, (x, 0, 3))`), because the viewer sends Polish answers with `locale: "pl"`.

## 2026-12-08 [LEAD] Viewer server security
The server binds 127.0.0.1 only and answers HTTP/WS only when `Host` is loopback (a DNS-rebinding guard).
It ignores client-reported `check_answer.correct`, caps request bodies at 1 MB and validates every message
with Zod. Static files are served from the viewer build with a path-traversal check.

## 2026-12-08 [LEAD] Publishing layout
`chalk-mcp` ships a bundled CLI (`bundle/cli.js`) with the workspace packages inlined, so `@chalk/*`
packages never need to be published. The viewer build, Python helpers, examples and skill are copied into
the package by `scripts/bundle.mjs` (also the `prepack` hook). `npm publish` has not been run.

## 2026-12-08 [LEAD] Skill installation helper
`chalk-mcp install-skill` copies SKILL.md to `.claude/skills/chalk/` (Claude Code) or `.agents/skills/chalk/`
(Codex, which reads skills from `~/.agents/skills` and `<repo>/.agents/skills`), with `--global` for the
home directory. This gives the README a single command that works for both agents.

## 2026-12-08 [SIMS] Precomputed simulation state and numerical defaults

ODE keeps RK4 as the default. RK45 uses the Dormand–Prince embedded error estimate and
a quartic interpolant. Both methods locate bracketed events on their interpolants, and history
scopes are computed once during integration. Set events update the state at the crossing, so
seeking immediately before the crossing still shows the pre-event state.

World uses Rapier's compatibility package and lazy WASM initialization. Each reset builds a
fresh world, advances it on a fixed time grid, stores poses, and releases the WASM world.
Kinematic bodies use their specified velocity. Connected bodies have their mutual contacts
disabled. A spring or rope defaults to the starting anchor distance, and concave simple
polygons are partitioned into colliders. CR-1 requests the workspace lockfile update.

Math helpers are injected only into derived expressions. Their curve dependencies are
ordered and cycles are rejected. The code runtime is hosted in a sandboxed iframe with a
documented message protocol, and its source lint supplements the iframe sandbox and CSP.
The code template uses Canvas2D and the SDK, so it can run with no library source.

## 2026-12-08 [LEAD] math.derived may reference earlier derived entries
When merging feat/sims, LEAD changed `math.derived` scoping to match `ode`: an entry may use params and the
derived entries declared before it. Agents write `fa`, `fah`, then `(fah - fa)/h` naturally, and having the
same rule for both kinds avoids surprising validation errors. Test: `math.test.ts`.

## 2026-12-08 [VIEWER] Engine resolution with local adapters
`getRuntimeEngine(kind)` from `@chalk/sims` first; if `undefined`, `src/adapters/engines.ts` supplies a local engine
(ode uses the sims engine, math = mathjs-free expression evaluator over `compileExpr`, world = tiny particle world).
Swapping to the real engine needs no viewer change. An engine's optional `init()` (Rapier WASM) is awaited before `create`.

## 2026-12-08 [VIEWER] Prediction lock is `inert` + overlay, not unmounting
The visual stays mounted (so the engine warms up) but is `inert`, `aria-hidden`, blurred and covered by `prediction.locked`.
Steps, misconceptions, check and summary are not rendered until a guess is committed. `?preview=1` skips the lock.

## 2026-12-08 [VIEWER] Check is never graded locally
`check` goes over WS to the server (SymPy). Offline, timeout or closed connection show `check.error`; there is no local fallback.

## 2026-12-08 [VIEWER] Markdown pipeline
Math is localized, cut out into placeholders, then marked, DOMPurify, and finally KaTeX output is reinserted. This keeps
markdown from mangling `_`/`*` in LaTeX and keeps KaTeX markup out of the sanitizer. Results are cached by (text, locale).

## 2026-12-08 [VIEWER] Locale precedence
`?locale=` > `localStorage["chalk.locale"]` > the first lesson's locale. Hot-swapped lessons keep the choice.

## 2026-12-08 [VIEWER] Event reporting
Events go over the WS when open, else `POST /api/events`; examples/previews never post. param_change and trace_step are debounced
at 400 ms, metric throttled to 1/s per name, section_view reported once per section. Previews use a null reporter.

## 2026-12-08 [VIEWER] Code sandbox
`<iframe sandbox="allow-scripts">` with `srcdoc`, CSP `default-src 'none'; script-src 'unsafe-inline'`. p5/three are loaded
lazily as raw source text and inlined (no network access inside the frame). `</script` in user source is escaped.

## 2026-12-08 [VIEWER] Dev-only fixtures
`packages/viewer/test-fixtures/*.json` (algorithm, math, world, code lessons) are exposed as `?example=fixture-<name>` in dev
only (via `import.meta.env.DEV`), so they do not ship in the production bundle. Production gets `/examples` only with `?dev=1`.

## 2026-12-08 [LEAD] Viewer uses the real sims/algo engines
On merging feat/viewer, the viewer's interim adapters (`math-engine.ts`, `world-engine.ts`, `sandbox-html.ts`) were removed.
`adapters/engines.ts` resolves runtime engines via `getRuntimeEngine(kind)` from `@chalk/sims`, and the code panel builds its
iframe with sims `buildSandboxHtml`. The sandbox protocol gains an `error` message (window `error` and
`unhandledrejection` forwarded to the parent) so console errors surface in the viewer and in `preview_visual`.
`analyzeTrace` already comes from `@chalk/algo`. Viewer-only i18n keys moved into `@chalk/i18n` (CR-1 [VIEWER]); a test
enforces matching `{placeholders}` across en/pl.

## 2026-12-08 [LEAD] Browser e2e for preview_visual
`scripts/e2e-preview.mjs` drives `preview_visual` over stdio MCP against the bundled CLI for every example in EN and PL and
requires `ready`, a screenshot and zero console/page errors. Locally it skips when Chromium is missing; CI sets
`CHALK_E2E_PREVIEW=required`. It caught a viewer bug: the first-frame `ready` callback was cancelled when step 0 changed
params right after the first frame, so math previews never became ready. Headless previews hide the live-connection badge.

## 2026-12-08 [LEAD] jsdom pinned to 26 for Node 20 CI
jsdom 31 pulls undici 8, which needs Node ≥ 22.19, so viewer tests crashed on the Node 20 CI leg. `chalk-mcp` supports
Node ≥ 20, so the viewer pins jsdom ^26.1.0 (root `pnpm.overrides`). Testing Library's async timeout is 5 s because lazy
panels load slower on CI runners.
