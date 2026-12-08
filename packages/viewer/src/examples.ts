import type { Lesson } from "@chalk/schema";

/** Every example lesson in /examples, loaded lazily (one chunk each) for the dev page and `?example=`. */
const loaders = import.meta.glob<{ default: Lesson }>("../../../examples/*.json");

const nameOf = (path: string) => path.split("/").pop()!.replace(/\.json$/, "");

export function exampleNames(): string[] {
  return Object.keys(loaders).map(nameOf).sort();
}

export async function loadExample(name: string): Promise<Lesson | undefined> {
  const entry = Object.entries(loaders).find(([path]) => nameOf(path) === name);
  return entry ? (await entry[1]()).default : undefined;
}

export async function loadAllExamples(): Promise<Record<string, Lesson>> {
  const out: Record<string, Lesson> = {};
  await Promise.all(
    Object.entries(loaders).map(async ([path, load]) => {
      out[nameOf(path)] = (await load()).default;
    }),
  );
  return out;
}
