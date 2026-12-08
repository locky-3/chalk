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
