import type { Lesson } from "@chalk/schema";

/** Every example lesson in /examples, loaded lazily (one chunk each) for the dev page and `?example=`. */
const loaders: Record<string, () => Promise<{ default: Lesson }>> = import.meta.glob<{ default: Lesson }>("../../../examples/*.json");

/** Viewer-only fixtures (math, algorithm, world, code visuals) exist in dev builds only. */
const fixtureLoaders: Record<string, () => Promise<{ default: Lesson }>> = import.meta.env.DEV ? import.meta.glob<{ default: Lesson }>("../test-fixtures/*.json") : {};

const nameOf = (path: string) => path.split("/").pop()!.replace(/\.json$/, "");

function table(): Record<string, () => Promise<{ default: Lesson }>> {
  const out: Record<string, () => Promise<{ default: Lesson }>> = {};
  for (const [p, l] of Object.entries(loaders)) out[nameOf(p)] = l;
  for (const [p, l] of Object.entries(fixtureLoaders)) out[`fixture-${nameOf(p)}`] = l;
  return out;
}

export function exampleNames(): string[] {
  return Object.keys(table()).sort();
}

export async function loadExample(name: string): Promise<Lesson | undefined> {
  const load = table()[name];
  return load ? (await load()).default : undefined;
}

export async function loadAllExamples(): Promise<Record<string, Lesson>> {
  const out: Record<string, Lesson> = {};
  await Promise.all(
    Object.entries(table()).map(async ([name, load]) => {
      out[name] = (await load()).default;
    }),
  );
  return out;
}
