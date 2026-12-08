# Contract requests

Append-only. Anyone can add a request. LEAD resolves requests (Phase 2 or earlier) and records the
outcome in place. While a request is open, continue with a local adapter in your own package.

Template:

```md
## CR-<n> [ROLE] Short title
- Status: open | accepted | rejected | done (<commit>)
- Package/file: e.g. packages/schema/src/scene.ts
- Request: what to change (exact field names, types)
- Why: the use case that needs it
- Local adapter meanwhile: what you did in your package
```

---

## CR-1 [SIMS] Refresh the workspace lockfile for Rapier
- Status: done (LEAD regenerated pnpm-lock.yaml when merging feat/sims)
- Package/file: pnpm-lock.yaml
- Request: Regenerate and commit the root lockfile after integrating the @chalk/sims dependency on @dimforge/rapier2d-compat 0.21.0.
- Why: pnpm frozen installs require the new importer entry and resolved package. SIMS owns the dependency declaration in packages/sims/package.json and LEAD owns the workspace lockfile update.
- Local adapter meanwhile: Install the pinned dependency with `pnpm install --no-lockfile` for local verification.


## CR-1 [VIEWER] Missing i18n keys (viewer keeps a local fallback)
- Status: done (LEAD moved the keys into @chalk/i18n en/pl dictionaries; viewer extra-dict.ts removed)
- Package/file: packages/i18n (dictionaries `en` and `pl`)
- Request: add these keys, same names as the viewer's local `extra-dict.ts`: `check.offline`, `check.normalized`,
  `check.explanation`, `check.hintLabel`, `check.choose`, `check.yourAnswer`, `explore.hint`, `steps.goTo`, `steps.nav`,
  `controls.slider`, `controls.pausedAt`, `sim.time`, `sim.haltedAt`, `sim.metric.drift`, `sim.paramsChanged`,
  `viz.loading`, `viz.loadingLibrary`, `viz.failed`, `viz.unsupported`, `math.orbitHint`,
  `algo.*` (playback, playback.all/lines/annotated, annotation, event.call/line/return/exception, stepBack, stepForward,
  first, last, index, line, empty, error, noCalls, noVariables), `app.reload`, `app.lessonNotFound`,
  `app.lessonInvalid`, `app.examplesHint`.
- Why: the viewer must not hard-code UI text.
- Local adapter meanwhile: `packages/viewer/src/lib/extra-dict.ts` (en + pl) is merged under the i18n dictionary in
  `lib/ui.tsx`; once a key lands in `@chalk/i18n`, it wins automatically.

## CR-2 [VIEWER] Runtime frame shapes for math and world engines, and the code sandbox protocol
- Status: done (LEAD: viewer now uses @chalk/sims runtime engines and buildSandboxHtml/CODE_SANDBOX_PROTOCOL; added an `error` message type)
- Package/file: packages/sims/src/runtime.ts (+ `buildSandboxHtml` if it moves to sims)
- Request: (a) publish typed frames for `math` (primitives: points, polylines, polygons, vectors, segments, surfaces with
  `surface3d`, plus `draggable` points that write `drag.xParam/yParam`) and `world` (`bodies: {id,type,x,y,angle,...}`);
  (b) if `buildSandboxHtml` lives in sims, keep the postMessage envelope `{source:"chalk", type:"ready"|"metric"|"error"|"params"|"locale", ...}`
  and the SDK (`chalk.param(name)`, `chalk.metric(name,value)`, `chalk.t(key)`).
- Why: the viewer reads these frames structurally and does not import engine internals.
- Local adapter meanwhile: `src/adapters/{math-types,world-types,math-engine,world-engine,sandbox-html}.ts`; `getRuntimeEngine(kind)` is
  tried first and the adapter is used when it returns `undefined`. `normalizeMathFrame` tolerates missing fields.
