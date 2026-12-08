import type { Lesson } from "@chalk/schema";

/** Every example lesson in /examples, bundled for the dev page. */
const modules = import.meta.glob<{ default: Lesson }>("../../../examples/*.json", { eager: true });

export const examples: Record<string, Lesson> = Object.fromEntries(
  Object.entries(modules).map(([path, mod]) => [path.split("/").pop()!.replace(/\.json$/, ""), mod.default]),
);
