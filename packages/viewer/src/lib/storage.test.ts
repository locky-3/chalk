import { describe, expect, it } from "vitest";
import { readStored, writeStored } from "./storage";
import { exampleNames, loadExample } from "../examples";

describe("storage", () => {
  it("never throws when localStorage is unavailable or blocked", () => {
    expect(() => writeStored("k", "v")).not.toThrow();
    expect(() => readStored("missing")).not.toThrow();
  });
});

describe("examples", () => {
  it("bundles the example lessons lazily", async () => {
    expect(exampleNames()).toContain("projectile-range-45");
    const lesson = await loadExample("projectile-range-45");
    expect(lesson?.id).toBe("projectile-range-45");
    expect(await loadExample("nope")).toBeUndefined();
  });
});
