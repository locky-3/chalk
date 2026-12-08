import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** Examples live in <pkg>/examples when published, <repo>/examples in the monorepo. */
export function findExamplesDir(): string | undefined {
  for (const candidate of [resolve(here, "../examples"), resolve(here, "../../../examples")]) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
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
