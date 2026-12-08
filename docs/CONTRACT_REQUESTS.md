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
