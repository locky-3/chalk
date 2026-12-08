// Builds the publishable chalk-mcp package layout:
//   bundle/cli.js, bundle/index.js  (workspace @chalk/* packages inlined)
//   viewer/   python/   examples/   skill/   README.md   LICENSE
// Paths match dist/ at runtime (../viewer, ../python, ../examples relative to the module).
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(pkgDir, "../..");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
const external = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.optionalDependencies ?? {})];

for (const d of ["bundle", "viewer", "python", "examples", "skill"]) rmSync(join(pkgDir, d), { recursive: true, force: true });

await build({
  entryPoints: { cli: join(pkgDir, "src/index.ts"), index: join(pkgDir, "src/server.ts") },
  outdir: join(pkgDir, "bundle"),
  bundle: true,
  splitting: true,
  chunkNames: "chunks/[name]-[hash]",
  platform: "node",
  format: "esm",
  target: "node20",
  external,
  sourcemap: false,
  legalComments: "linked",
  // Some inlined CommonJS deps call require(); give ESM output a real one.
  banner: { js: "import { createRequire as __chalkCreateRequire } from 'node:module'; const require = __chalkCreateRequire(import.meta.url);" },
  logLevel: "warning",
});

// esbuild keeps the entry's hashbang only when it is the first line; enforce it for the CLI.
const cliPath = join(pkgDir, "bundle/cli.js");
let cli = readFileSync(cliPath, "utf8").replace(/^#!.*\n/m, "");
writeFileSync(cliPath, `#!/usr/bin/env node\n${cli}`, { mode: 0o755 });

const viewerDist = join(repo, "packages/viewer/dist");
if (!existsSync(join(viewerDist, "index.html"))) throw new Error("packages/viewer/dist missing: run `pnpm build` first");
cpSync(viewerDist, join(pkgDir, "viewer"), { recursive: true, filter: (src) => !src.endsWith(".map") });

mkdirSync(join(pkgDir, "python"));
for (const f of ["sympy_check.py", "tracer.py"]) {
  const src = join(repo, "python", f);
  if (existsSync(src)) cpSync(src, join(pkgDir, "python", f));
  else console.warn(`[bundle] warning: python/${f} not found`);
}
cpSync(join(repo, "examples"), join(pkgDir, "examples"), { recursive: true, filter: (src) => !src.endsWith(".md") });
cpSync(join(repo, "skills/chalk"), join(pkgDir, "skill"), { recursive: true });
cpSync(join(repo, "README.md"), join(pkgDir, "README.md"));
cpSync(join(repo, "README.pl.md"), join(pkgDir, "README.pl.md"));
cpSync(join(repo, "LICENSE"), join(pkgDir, "LICENSE"));
console.error("[bundle] chalk-mcp package assembled");
