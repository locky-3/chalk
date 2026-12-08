import { describe, expect, it } from "vitest";
import { coversId, hasHighlightedChild, highlightClass, isHighlighted, lineHighlights, resolveHighlights } from "./highlight";

describe("resolveHighlights", () => {
  const known = new Set(["ball", "v0", "ground"]);
  it("keeps only ids the visual knows and dims the rest", () => {
    const s = resolveHighlights(["ball", "typo"], known);
    expect([...s.active]).toEqual(["ball"]);
    expect(s.dimOthers).toBe(true);
    expect(highlightClass(s, "ball")).toBe("is-hl");
    expect(highlightClass(s, "ground")).toBe("is-dim");
  });
  it("does not dim anything when no id matches", () => {
    const s = resolveHighlights(["nope"], known);
    expect(s.dimOthers).toBe(false);
    expect(highlightClass(s, "ball")).toBe("");
  });
  it("keeps everything when ids are dynamic (algorithms)", () => {
    expect(resolveHighlights(["line:3", "var:arr[2]"]).active.size).toBe(2);
  });
});

describe("algorithm ids", () => {
  it("var:arr covers its elements, not the other way round", () => {
    expect(coversId("var:arr", "var:arr[3]")).toBe(true);
    expect(coversId("var:arr", "var:arr2")).toBe(false);
    expect(coversId("var:arr[3]", "var:arr")).toBe(false);
    expect(isHighlighted(new Set(["var:arr"]), "var:arr[0][1]")).toBe(true);
    expect(hasHighlightedChild(new Set(["var:arr[2]"]), "var:arr")).toBe(true);
    expect(hasHighlightedChild(new Set(["var:arr[2]"]), "var:other")).toBe(false);
  });
  it("extracts highlighted lines", () => {
    expect([...lineHighlights(new Set(["line:4", "var:x", "line:9"]))]).toEqual([4, 9]);
  });
});
