import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Locate a bundled asset directory. Code runs from one of:
 *   <repo>/packages/mcp-server/dist          (monorepo, tsc output)
 *   <pkg>/bundle  or  <pkg>/bundle/chunks    (published package / local bundle)
 * `monorepo` is relative to dist/, `packaged` is the directory name inside the package root.
 */
export function findAssetDir(opts: { env?: string; monorepo: string; packaged: string; marker: string }): string | undefined {
  const candidates = [
    opts.env ? process.env[opts.env] : undefined,
    resolve(here, opts.monorepo),
    resolve(here, "..", opts.packaged),
    resolve(here, "../..", opts.packaged),
  ];
  for (const c of candidates) if (c && existsSync(join(c, opts.marker))) return c;
  return undefined;
}

/** Examples live in <pkg>/examples when published, <repo>/examples in the monorepo. */
export function findExamplesDir(): string | undefined {
  return findAssetDir({ env: "CHALK_EXAMPLES_DIR", monorepo: "../../../examples", packaged: "examples", marker: "projectile-range-45.json" });
}

export interface ExampleFile {
  name: string;
  path: string;
}

export function listExamples(): ExampleFile[] {
  const dir = findExamplesDir();
  if (!dir) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => ({ name: f.replace(/\.json$/, ""), path: join(dir, f) }));
}

export function readExample(name: string): string | undefined {
  const file = listExamples().find((e) => e.name === name);
  return file ? readFileSync(file.path, "utf8") : undefined;
}
