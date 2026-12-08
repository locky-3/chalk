# Chalk contracts

This is the source of truth every agent works from. The **types** live in code
(`/packages/schema`, `/packages/sims/src/types.ts`, `/packages/algo/src/types.ts`). This document
explains them and records who owns what. If this document and the code disagree, the code wins.
Report the mismatch in `CONTRACT_REQUESTS.md`.

- [1. Ownership and process](#1-ownership-and-process)
- [2. How to run](#2-how-to-run)
- [3. Lesson schema](#3-lesson-schema-packagesschema)
- [4. Expressions](#4-expressions)
- [5. Visual kinds](#5-visual-kinds)
- [6. Engine interfaces](#6-engine-interfaces)
- [7. Algorithms: tracer and visualizers](#7-algorithms-tracer-and-visualizers)
- [8. Viewer](#8-viewer)
- [9. MCP server: tools and resources](#9-mcp-server-tools-and-resources)
- [10. i18n](#10-i18n-packagesi18n)
- [11. Python helpers](#11-python-helpers)
- [12. Templates and examples](#12-templates-and-examples)
- [13. Quality bar](#13-quality-bar)

---

## 1. Ownership and process

| Path | Package | Owner | Notes |
|---|---|---|---|
| `/packages/schema` | `@chalk/schema` | LEAD | Zod schemas, TS types, JSON Schema, `StaticEngine` interface |
| `/packages/i18n` | `@chalk/i18n` | LEAD | UI dictionaries, glossary, `formatNumber`, KaTeX macros |
| `/packages/sims` | `@chalk/sims` | SIMS | ode/world/math/scene/code-sandbox engines, templates |
| `/packages/algo` | `@chalk/algo` | ALGO | `analyzeTrace`, structure detection, `algorithmStaticEngine` |
| `/packages/viewer` | `@chalk/viewer` (private) | VIEWER | Vite + React page |
| `/packages/mcp-server` | `chalk-mcp` (npm) | LEAD | MCP stdio server, HTTP/WS server for the viewer |
| `/python/sympy_check.py` | – | LEAD | SymPy verification |
| `/python/tracer.py` | – | ALGO | sandboxed `sys.settrace` tracer |
| `/skills/chalk/SKILL.md`, `/examples`, `/docs` | – | LEAD | `/docs/CONTRACT_REQUESTS.md` is append-only for everyone |

Rules:

1. Touch only the paths you own. `@chalk/schema` and `@chalk/i18n` change only through LEAD.
2. Need a contract change? Append an entry to `/docs/CONTRACT_REQUESTS.md` (template inside),
   then keep going with a **local adapter** in your package. LEAD resolves requests in Phase 2.
3. Need a UI string? Use an existing key from `@chalk/i18n`. If none fits, request one and use a
   local fallback map in your package until it lands. Never hard-code user-facing English or Polish.
4. Branch per role: `feat/lead`, `feat/sims`, `feat/viewer`, `feat/algo`, branched from `main`.
   Use small commits with conventional messages (`feat(sims): add rk45 integrator`).
5. Log non-obvious choices in `/docs/DECISIONS.md` (append, newest last, prefix with your role).
6. Don't block on questions. Decide, log it, move on.
7. Code identifiers, comments and commit messages are in English. User-facing content is in EN and PL.

Placeholders that their owners replace (keep the exported signatures):

- `@chalk/sims` `engines/ode.ts`: minimal fixed-step RK4. SIMS adds adaptive RK45 and keeps `odeStaticEngine` and `odeRuntimeEngine`.
- `@chalk/algo` `analyzeTrace`: naive (lists become arrays, everything else is a scalar). ALGO replaces it.
- `@chalk/viewer` `App.tsx`: raw-JSON shell. VIEWER replaces it.
- ~~`chalk-mcp` stubs~~ and ~~`python/sympy_check.py`~~: done in Phase 2 (LEAD).
- ~~`@chalk/algo` `analyzeTrace`~~: replaced by ALGO in Phase 2.

## 2. How to run

Requirements: Node ≥ 20 (CI uses 22), pnpm 9 (`npm i -g pnpm@9`), Python ≥ 3.10, and [uv](https://docs.astral.sh/uv/) for Python tests.

```bash
pnpm install
pnpm build          # topological: schema -> i18n -> sims/algo -> mcp-server/viewer
pnpm test           # vitest in every package (build first: packages import each other's dist/)
pnpm typecheck
pnpm test:py        # pytest in /python (uv provides sympy + pytest)
pnpm dev:viewer     # Vite dev server on :5173; dev page lists /examples (?example=<name>)

# MCP server over stdio
node packages/mcp-server/dist/index.js
npx @modelcontextprotocol/inspector node packages/mcp-server/dist/index.js
```

Packages resolve each other through `workspace:*` and their `dist/` exports. After you change
`schema` or `i18n`, rebuild them (`pnpm --filter @chalk/schema build`) before testing dependants.

Module system: ESM everywhere, TypeScript `strict` + `noUncheckedIndexedAccess`, NodeNext
resolution (relative imports end in `.js`). The viewer uses Bundler resolution.

## 3. Lesson schema (`/packages/schema`)

Import types and validators from `@chalk/schema`. The JSON Schema is built to
`packages/schema/dist/lesson.schema.json`, alongside `trace`, `studentEvent` and `template`, and
served as `chalk://schema`.

```ts
type Locale = "en" | "pl";
type LocalizedText = { en?: string; pl?: string };    // at least one; Markdown + KaTeX ($..$, $$..$$)

Lesson = {
  id: string;                       // lowercase slug, e.g. "projectile-range-45"
  schemaVersion?: 1;
  locale: Locale;                   // primary language: EVERY LocalizedText must contain it
  title: LocalizedText;
  subject: "physics" | "math" | "cs";
  level: "basic" | "extended" | "university";   // podstawa | rozszerzenie | studia
  hook: LocalizedText;              // intuition first, never a formula first
  prediction?: { question; options?: LocalizedText[]; correctOption?: number; reveal?: LocalizedText };
  visual: Visual;                   // ode | world | math | algorithm | code (section 5)
  steps: {
    text: LocalizedText;
    latex?: string;                 // canonical LaTeX: \tan, decimal point. Viewer localizes.
    highlight?: string[];           // see "Highlight ids"
    visualState?: { time?: number; params?: Record<string, number>; traceStep?: number; playing?: boolean };
  }[];
  misconceptions: LocalizedText[];
  check: {
    question: LocalizedText;
    answerType: "expression" | "number" | "choice";
    expected: string;               // see "Check semantics"
    tolerance?: number;             // absolute; default relative 1e-6
    options?: LocalizedText[];      // required for choice
    variables?: string[];           // free symbols allowed in an expression answer
    unit?: string; hint?: LocalizedText; explanation?: LocalizedText;
  };
  summary: LocalizedText;
};

Control = { param: Id; label: LocalizedText; unit?: string; min: number; max: number; step: number };
```

Objects are **strict**: unknown keys are rejected, which catches typos like `hilight`.

**Ids** (`Id`) match `/^[A-Za-z_][A-Za-z0-9_]*$/` (≤ 64 chars). Use them for params, state variables and primitive ids.

**Colors**: a theme token (`primary | secondary | accent | muted | danger | success | warning | info`)
or a CSS hex color. The viewer maps tokens to light and dark palettes.

**Highlight ids** (`steps[].highlight`):

| Visual | Valid ids |
|---|---|
| ode | scene primitive ids, `plotVsTime` series ids |
| world | body, joint and force ids, plus scene primitive ids |
| math | primitive ids |
| code | ids listed in `CodeVisual.elementIds` |
| algorithm | `line:<n>`, `var:<name>`, `var:<name>[<i>]` (any depth), `frame:<frameId>`, `stdout` |

`StaticEngine.elementIds()` plus the optional `matchesElementId()` decide which ids are valid.

**Check semantics** (verified server-side by SymPy, never by the model):

- `number`: `expected` is a SymPy-evaluable expression (`"20**2/9.81"`). The answer is parsed
  leniently (`40,77` and `40.77` both work) and compared within `tolerance`.
- `expression`: compared symbolically with `simplify(answer - expected) == 0`, with a numeric
  fallback at random points. `tg`/`ctg` are accepted.
- `choice`: `expected` is the 0-based option index as a string.

**Semantic validation** (`validate_lesson`) returns `{ ok, issues: ValidationIssue[] }` with
`{ severity, code, path, message }`. Current codes:
`zod`, `missing_locale`, `partial_translation` (warning), `formula_first` (warning), `no_engine` (warning),
`unknown_highlight`, `orphan_math`, `unknown_param`, `param_out_of_range`, `trace_step_ignored` (warning),
`trace_step_out_of_range`, `no_prediction` (warning), `bad_correct_option`, `bad_expected_choice`,
`no_misconceptions` (warning), plus every code an engine emits (`expr`, `duplicate_id`,
`missing_derivative`, `unknown_state`, `name_collision`, `reserved_name`, `trace_mismatch`,
`annotation_out_of_range`, `no_annotations`, `trace_error`, …). Engine issue paths are relative to
the visual; the server prefixes them with `["visual"]`.

## 4. Expressions

Every `Expr` is a [mathjs](https://mathjs.org) expression string. Parse it with
`parseExpr(src, allowedSymbols)` from `@chalk/sims`. It is never passed to `eval`, and the server
rejects anything outside the whitelist:

- Nodes: constants, symbols, operators, parentheses, function calls, `cond ? a : b`, and chained comparisons.
  Assignment, function definitions, property access, indexing, arrays, objects, ranges and blocks are rejected.
- Operators: `+ - * / ^ % !`, `< > <= >= == !=`, `and or not xor`.
- Functions: `sin cos tan cot sec csc asin acos atan acot atan2 sinh cosh tanh asinh acosh atanh exp log log10 log2 log1p sqrt cbrt nthRoot abs sign floor ceil round fix min max pow mod hypot square cube`.
- Constants: `pi e tau phi Infinity`. A param named `e` shadows Euler's number.
- Booleans evaluate to `1`/`0`. Errors evaluate to `NaN`.
- Angles are in **radians**. Convert degree params explicitly, e.g. `angle*pi/180`.

**Scope per field:**

| Field | Symbols in scope |
|---|---|
| `ode.state[].initial`, `ode.tMax`, `world` initial values, `NumOrExpr` | params |
| `ode.derived` | `t`, state, params, and derived entries declared **earlier** |
| `ode.derivatives`, `ode.events[].when/set`, `ode.metrics[].expr` | `t`, state, params, derived |
| `ode.scene.*` | the above, plus metric names |
| `world.forces[].fx/fy`, `world.scene.*` | `t`, params, derived, `<body>_x _y _vx _vy _angle _omega` |
| `math.primitives[]` | params, derived, plus the primitive's variable (`x` for `function`, `t` for `parametric`, `x,y` for `implicit`/`vectorField`/`surface3d`) |
| `math.derived` | params, derived entries declared **earlier**, and the helpers below |

- `slope(f, x)` estimates the derivative at `x` by a centered difference.
- `integral(f, a, b)` computes the signed integral by adaptive Simpson quadrature.
- `riemann(f, a, b, n, rule)` computes a signed sum with integer `n` from 1 to 10,000.
  The rule is `left`, `right`, `midpoint` or `trapezoid`, written bare or quoted.

In each helper, `f` is the bare or quoted id of a `function` primitive. Bounds and evaluation
points are numeric expressions. Helpers evaluate the function formula, including beyond its drawing
domain, and may refer indirectly to derived values the formula uses. Cycles are validation errors.
World derived expressions use `t`, body state, params, and earlier derived values. World metrics use
that scope with all derived values available.

## 5. Visual kinds

The skill prefers the most deterministic kind that fits: **ode > world > math > code**. Use
`algorithm` for code explanations.

### `ode`

State variables, derivatives, params, `derived`, `events` (`stop` or `set`, fired on a false→true
transition and located by bisection), `integrator` (`rk4` or `rk45`, `dt`, `rtol`, `atol`), `tMax`,
`metrics` (sanity metrics, `conserved: true` asserts drift ≤ tolerance), and `scene`.
RK4 defaults to a fixed step of 0.01 s. For RK45, `dt` is the initial step size and defaults to
0.01 s, with `rtol = 1e-6` and `atol = 1e-9`. Both methods sample within accepted steps and locate
events bracketed by their endpoints. When a set event fires, the frame at the crossing contains
the new state. For an example, see `packages/sims/src/templates/projectile.ts`.

### `world` (Rapier, owner SIMS)

Bodies (`ball | box | polygon`, `dynamic | fixed | kinematic`, initial pose and velocity, mass or
density, friction, restitution), joints (`revolute | prismatic | fixed | spring | rope`, `b: null`
anchors to the world), continuous forces (Expr), gravity, `dt`, `tMax`, metrics, and an overlay
`scene`. The viewer draws bodies automatically. Determinism: same input gives the same trajectory
(fixed `dt`, no wall-clock). Await `worldRuntimeEngine.init()` before creating an instance.
The step defaults to 1/240 s. The engine interpolates stored poses for arbitrary seek times.
The default kinematic mode follows the supplied velocity. Each shown force is also returned as a
scene vector whose origin is the application point.

### `math`

`dimension: "2d"` (Mafs) or `"3d"` (three.js), a viewport, params and controls, `derived`,
optional `animate` of one param, and primitives:
`function, parametric, implicit, vectorField, point (drag→params), segment, vector, tangent, secant, areaUnder, riemann, surface3d, label`.
`tangent`, `secant`, `areaUnder` and `riemann` reference a `function` primitive by `of`.

### `algorithm`

`code` (Python), `input`, `trace` (verbatim from `trace_code`; `code` must equal `trace.code`),
`annotations: Record<stepIndex, LocalizedText>` (why, not what), optional `structures` hints, and
`playback: all | lines | annotated`.

### `code` (escape hatch)

`library: p5 | three | vanilla`, `source`, `equations[]` (≥ 1, LaTeX), `sanityMetrics[]` (≥ 1),
params and controls, `strings` (for `chalk.t`), and `elementIds`. It runs in a sandboxed iframe
with `sandbox="allow-scripts"`. `buildSandboxHtml(visual, { locale, params?, libSource? })` returns the
`srcdoc`, with the optional library inlined before the lesson script. The CSP is
`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:`.

SDK (implemented by SIMS in `@chalk/sims`; VIEWER hosts the iframe):

```ts
chalk.locale: "en" | "pl"
chalk.slider(name, min, max): number   // current value of a declared param (controls render outside the iframe)
chalk.param(name): number
chalk.onParams(fn: (params) => void)
chalk.onHighlight(fn: (ids: string[]) => void)
chalk.onStep(fn: (index: number, visualState) => void)
chalk.report(metric: string, value: number)    // sanity metrics -> viewer + preview_visual
chalk.t(key): string                            // localized from visual.strings
chalk.format(n: number, digits?: number): string  // formatNumber(locale)
```

Transport uses `postMessage` with `{ source: "chalk", type, ... }` envelopes. The names are
exported in `CODE_SANDBOX_PROTOCOL`.

| Direction | `type` | Additional fields |
|---|---|---|
| Host → iframe | `params` | `params: Record<string, number>` (partial update) |
| Host → iframe | `highlight` | `ids: string[]` |
| Host → iframe | `step` | `index: number`, `visualState?: VisualState` |
| Iframe → host | `report` | `metric: string`, `value: number` |
| Iframe → host | `ready` | none |

The iframe accepts messages from its parent window. The host should verify that the sending
window is the frame it created.

### Scene primitives (`ode`, `world`)

All numeric fields are Exprs. World units, y up, radians. Common fields: `id, label?, color?, visibleWhen?`.

| type | fields |
|---|---|
| `circle` | `x, y, r, fill?` |
| `rect` | `x, y` (centre), `width, height, angle?, fill?` |
| `line` | `x1, y1, x2, y2, dashed?, width?` |
| `polygon` | `points: [Expr, Expr][]` (≥ 3), `fill?` |
| `vector` | `x, y, dx, dy, scale?` (arrow from (x,y) to (x+scale·dx, y+scale·dy)) |
| `trail` | `x, y, maxPoints?` (path over time) |
| `spring` | `x1, y1, x2, y2, coils?, width?` |
| `arc` | `x, y, r, from, to` (angle marker) |
| `label` | `x, y, text?` (may contain `{value}`), `value?, unit?, digits?` (formatted with `formatNumber(locale)`) |
| `axis` | `direction: x \| y, at?, unit?, ticks?` |
| `plotVsTime` | `series: {id, expr, label, color?}[], yLabel?, yUnit?, window?` (side panel) |

Scene: `{ viewport: {xMin,xMax,yMin,yMax}, equalAspect? (default true), grid?, axes?: {x?: {label, unit?}, y?: ...}, primitives }`.

## 6. Engine interfaces

### Static engine (`@chalk/schema`, used by `validate_lesson`; must be DOM-free)

```ts
interface StaticEngine<K extends VisualKind> {
  kind: K;
  validate(visual): ValidationIssue[];        // paths relative to the visual
  elementIds(visual): string[];               // valid highlight ids
  matchesElementId?(visual, id): boolean;     // dynamic ids (algorithm)
}
interface EngineRegistry { register(engine); get(kind); kinds(); }
createEngineRegistry(): EngineRegistry
```

- `@chalk/sims` exports `simsStaticEngines`, `registerSimsEngines(registry)` and `createSimsRegistry()`.
  Registers ode, world, math and code validators.
- `@chalk/algo` exports `algorithmStaticEngine`.
- `chalk-mcp` exports `createDefaultRegistry()`, which combines them. A kind with no engine produces a `no_engine` warning.

### Runtime engine (`@chalk/sims/src/types.ts`, consumed by the viewer and `preview_visual`)

```ts
interface RuntimeEngine<K> {
  kind: K;
  init?(): Promise<void>;        // await before create when present
  create(visual, { params? }): SimulationInstance;
}
interface SimulationInstance {
  kind; duration; params;
  setParams(partial): void;       // recompute; cheap enough for slider drags
  sample(t): Frame;               // deterministic, t clamped to [0, duration]
  metrics(): Record<string, number>;   // e.g. { energy, energy_drift }
  dispose(): void;
}
interface Frame { t; values: Record<string, number>; primitives: EvaluatedPrimitive[]; halted; haltReason? }
interface EvaluatedPrimitive {
  source: ScenePrimitive | MathPrimitive; visible: boolean;
  values: Record<string, number>;       // every Expr field evaluated
  points?: [number, number][];          // polygon vertices / trail history
  series?: { id; points: [t, v][] }[];  // plotVsTime
}
getRuntimeEngine(kind) / simsRuntimeEngines
```

The runtime registry contains ode, world and math. Code visuals execute in the viewer's iframe
using the SDK above.

`WorldFrame.bodies` is an array of `{ id, shape, x, y, angle, vx, vy, omega }`. Shape fields
contain resolved numbers. Every pose component also appears in `values` as `<body>_<component>`.

`MathFrame.primitives` carry the original math primitive as `source` and optional sampled geometry.

- `polylines: [number, number][][]` stores separate connected runs for functions, parametric curves
  and implicit contours. Parametric curves with `z` also provide `spatialPolylines` as triples.
- `arrows: { x, y, dx, dy, magnitude }[]` stores vector fields. `dx, dy` are normalized to a
  display length and `magnitude` holds the original vector norm.
- `rects: { x, y, width, height }[]` stores Riemann rectangles with signed heights. Trapezoidal
  sums provide average-height rectangles and exact trapezoids in `polygons`.
- `polygon: [number, number][]` holds the first area-under-curve fill, with every fill in `polygons`.
- `values` holds evaluated numeric fields for points, segments, vectors and labels. Tangents
  provide `x0, y0, slope, x1, y1, x2, y2`. Secants provide `slope, x1, y1, x2, y2`.
- `surface: { xs: number[]; ys: number[]; zs: number[][] }` holds a surface grid, with
  `zs[yIndex][xIndex]` giving the height.

Math `sample(t)` clamps time for finite animations and wraps time modulo duration for looping
animations. Numeric sampling bounds use params. A curve's `visibleWhen` uses each local
coordinate at the midpoint of its sampling range.

## 7. Algorithms: tracer and visualizers

### `python/tracer.py` (ALGO)

- CLI: JSON `TraceCodeInput` on stdin (`{ code, input?, maxSteps?, timeoutMs? }`), JSON `Trace` on stdout.
  Exit code 0 even when user code fails (the failure goes in `trace.error`).
- Run as `python3 -I tracer.py`. The server adds a 3 s wall-clock kill on top of the internal timeout.
- Limits: 2000 steps (`truncated: true`), stdout capped (64 KB), value depth and length limited (`$trunc`).
- Import whitelist: `math, collections, heapq, itertools, functools` (plus what they need internally).
  No `open`, file access, network, `subprocess`, `os`, `sys` or `ctypes`.
- Only frames from the user's code (`<chalk>` filename) are traced.
- Format: `Trace`, `TraceStep`, `TraceFrame` and `TraceValue` in `packages/schema/src/trace.ts`.
  Values: lists → arrays; `$tuple`, `$dict` (pairs, which keeps int keys), `$set`, `$float`, `$obj`, `$trunc`, `$repr`, `$ref`.
  `line` is 1-based. `stack` lists frames outermost first. `stdout` is the delta since the previous step.

### `@chalk/algo` (ALGO)

```ts
analyzeTrace(trace, hints?: StructureHint[], annotations?): StepView[]
StepView = { index, line, event, structures: Structure[], stack, callTree: CallTreeNode[],
             changed: string[], highlights: string[], stdout (cumulative), annotation? }
Structure = array (pointers, compared, swapped, changed) | matrix | hashmap | tree | graph | linkedList | scalar
algorithmStaticEngine: StaticEngine<"algorithm">
algorithmExamples: Record<string, AlgorithmVisual>
```

Structure hints can override detection, name array pointers, hide a variable or add a localized
label. Local changes are measured against the previous snapshot of the same frame. Render
components and layout live in the viewer.

Example keys are `bubble-sort`, `quicksort`, `binary-search`, `bfs`, `fibonacci` and
`two-pointers`. Regenerate the committed example visuals with
`node packages/algo/scripts/build-examples.mjs` from the repo root.

## 8. Viewer

- Consumes `@chalk/schema` (types, `ServerMessage`), `@chalk/i18n` (every UI string, `formatNumber`,
  `katexOptions`, `localizeLatex`, `localizeMarkdownMath`, `pickText`), `@chalk/sims` (runtime registry)
  and `@chalk/algo` (`analyzeTrace`). Until a dependency lands, use local mocks behind the same interfaces.
- Flow: hook → prediction (visual locked until commit) → explore → steps (←/→; apply `highlight` + `visualState`)
  → misconceptions → check (server-verified) → summary.
- Locale: EN/PL toggle stored in `localStorage["chalk.locale"]` (always inside try/catch). The default is the lesson's `locale`.
  Missing content falls back to the other language with the `badge.notTranslated` badge.
- **WebSocket** `ws://<host>/ws`. Message types are `ServerMessage` and `ClientMessage` in `packages/schema/src/events.ts`:
  - server → client: `hello`, `lesson` (hot-swap), `check_result`
  - client → server: `hello`, `event` (`StudentEvent`), `check` (`requestId`, `lessonId`, `answer`, `locale`)
- **HTTP** (served by `chalk-mcp` on `127.0.0.1:<port>`, default 4747, next free port if taken; the server is
  started lazily by the first `show_lesson` / `preview_visual`; requests whose `Host` is not loopback get 403):
  `GET /` (viewer build), `GET /?lesson=<id>`, `GET /api/lessons` (`{ ids, current }`), `GET /api/lessons/:id`,
  `GET /api/lessons/current`, `GET /api/health`, `POST /api/events` (one `StudentEvent` or an array;
  fallback when WS is down), `POST /api/check` (`{ lessonId, answer, locale }` → `{ correct, normalized?, feedback?, error? }`).
- The server never trusts client-reported correctness: `check_answer` events sent by the viewer are ignored;
  the server records its own `check_answer` (with `correct`) for every `check` it grades.
- **Preview hooks** (used by `preview_visual`): `?lesson=<key>&preview=1[&step=<n>][&time=<t>]` skips the
  prediction lock and animations; the page exposes `window.__chalk = { ready, errors, metrics, lessonId }`
  and sets `ready = true` after the first rendered frame.
- Dev: `pnpm dev:viewer` proxies `/ws` and `/api` to `CHALK_PORT` (4747). The dev page bundles
  `/examples/*.json` (`?example=<name>`).
- Report every student event: `lesson_opened`, `section_view`, `prediction`, `param_change` (debounced),
  `step_view`, `trace_step`, `playback`, `check_answer`, `locale_change`, `metric`, `error`.
- The viewer build output (`packages/viewer/dist`) is copied into the `chalk-mcp` package at publish time.

## 9. MCP server: tools and resources

Server id `chalk`, npm `chalk-mcp`, bin `chalk-mcp`, stdio transport. Tool input schemas are Zod
schemas from `@chalk/schema`. A `lesson` argument is accepted as a generic object and validated by
the server so that errors come back as `ValidationIssue`s.

| Tool | Input | Output | Status |
|---|---|---|---|
| `list_templates` | `{ kind?, id? }` | index `{id, kind, title, description, tags, keyParams}[]`, or the full `Template` | ✅ |
| `validate_lesson` | `{ lesson }` | `{ ok, issues }` | ✅ |
| `preview_visual` | `{ lesson, time?, step? }` | `{ ok, ready, consoleErrors, pageErrors, metrics, warnings }` + PNG image content | ✅ playwright-core (optional dep) |
| `show_lesson` | `{ lesson }` | `{ ok, lessonId, url, openedBrowser, liveViewers, warnings }` | ✅ |
| `trace_code` | `TraceCodeInput` | `Trace` | ✅ runs `python3 -I tracer.py`, 5 s hard kill, output validated against `Trace` |
| `verify_math` | `VerifyMathInput` | `VerifyMathResult` | ✅ persistent `sympy_check.py --serve` worker |
| `get_student_activity` | `{ lessonId }` | `StudentActivity` | ✅ (in-memory store) |

Python resolution: `$CHALK_PYTHON`, else `python3`/`python` with SymPy importable, else
`uv run --no-project --with sympy python`. The tracer needs no third-party packages and runs with `python3`.

CLI: `chalk-mcp` (stdio server), `chalk-mcp install-skill [claude|codex|agents] [--global] [--dir p]`,
`chalk-mcp skill-path`, `--help`, `--version`.

Packaging: `pnpm bundle` builds `packages/mcp-server/bundle/` with esbuild (workspace `@chalk/*` packages
inlined; `@modelcontextprotocol/sdk`, `zod`, `ws` external; `playwright-core` optional) and copies
`viewer/`, `python/`, `examples/`, `skill/` and the READMEs next to it. Asset lookup works from `dist/`
(monorepo) and `bundle/`, `bundle/chunks/` (package) via `findAssetDir`.

Resources: `chalk://schema` (Lesson JSON Schema), `chalk://glossary` (`glossary.json`), and
`chalk://examples/{name}` (files in `/examples`, which are listable).

## 10. i18n (`/packages/i18n`)

```ts
t(locale, key, vars?) / createTranslator(locale)   // keys: MessageKey (en is canonical; pl must cover all keys)
pickText(localizedText, locale) -> { text, locale, fallback }
formatNumber(value, locale, { digits=3, minDigits=0, scientific="auto"|"never"|"always", significant=3, sign })
  en: 9.81 · 12,345.6 · −3 · 1.23 × 10⁻⁴        pl: 9,81 · 12 345,6 (U+202F) · −3 · 1,23 · 10⁻⁴
formatNumberLatex(value, locale, opts)            // pl: 9{,}81, 12\,345{,}6, 1{,}23 \cdot 10^{-4}
formatQuantity(value, unit, locale, opts)         // "9,81 m/s²" (NBSP), "45°"
parseLocaleNumber("9,81" | "9.81" | "12 345,6" | "12,345.6") -> number | NaN
KATEX_MACROS[locale], katexOptions(locale)        // pl: \tan -> tg, \cot -> ctg, \arctan -> arctg
localizeLatex(latex, locale)                      // pl: 9.81 -> 9{,}81 (outside \text{})
localizeMarkdownMath(markdown, locale)            // same, only inside $...$ / $$...$$
levelLabel(level, locale), subjectLabel(subject, locale), DEFAULT_LEVEL = "extended"
glossary, lookupTerm(query), termsForSubject(subject)   // packages/i18n/glossary.json (@chalk/i18n/glossary.json)
```

## 11. Python helpers

`sympy_check.py` (LEAD): JSON `VerifyMathInput` on stdin, JSON `VerifyMathResult` on stdout.
Run with `python3 -I`. Parsing accepts decimal commas (`9,81`; separate list items with `;`) and
`tg`, `ctg`, `arctg` and `arcctg`. Tests run through `pnpm test:py` (pytest via uv).

## 12. Templates and examples

- Templates (`@chalk/sims` `templates: Template[]`): `{ id, kind, title, description, tags, keyParams?, lesson }`.
  Each one is a complete, valid, bilingual lesson. Tests check every template against the schema
  and semantic validation, with no errors or warnings. Planned set: projectile ✅, nonlinear pendulum,
  damped spring, incline with friction, 1D collisions, RC circuit, wave superposition, derivative as
  tangent, Riemann integral, unit circle, plus at least one `world` and one `code` template.
- Examples (`/examples/*.json`, LEAD): polished bilingual lessons, each a plain `Lesson` JSON. The
  viewer dev page loads them all, `chalk://examples/*` serves them, and the `chalk-mcp` tests validate them.

## 13. Quality bar

- Every package passes `pnpm build`, `pnpm test` and `pnpm typecheck`. `/python` passes pytest.
- Required sims tests: integrators against analytic solutions (harmonic oscillator, free fall, RC
  decay), energy conservation, Rapier determinism, expression parser safety, and locale formatting.
- No `eval` / `new Function` outside the `code` sandbox iframe.
- Keep the stdout of `chalk-mcp` clean; it is the MCP channel. Log to stderr.
