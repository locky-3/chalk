import { describe, expect, it } from "vitest";
import { readStored, writeStored } from "./storage";
import { examples } from "./examples";

describe("storage", () => {
  it("never throws without localStorage", () => {
    expect(() => writeStored("k", "v")).not.toThrow();
    expect(readStored("missing")).toBeNull();
  });
});

describe("examples", () => {
  it("bundles the example lessons", () => {
    expect(Object.keys(examples)).toContain("projectile-range-45");
  });
});
