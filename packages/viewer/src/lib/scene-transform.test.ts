import { describe, expect, it } from "vitest";
import { arrowHead, makeTransform, niceTicks, sceneHeight, springPath } from "./scene-transform";

const vp = { xMin: 0, xMax: 50, yMin: -5, yMax: 15 };

describe("makeTransform", () => {
  it("maps world corners to screen corners (y flips)", () => {
    const t = makeTransform(vp, { width: 500, height: 200, equalAspect: false });
    expect(t.x(0)).toBe(0);
    expect(t.x(50)).toBe(500);
    expect(t.y(15)).toBe(0);
    expect(t.y(-5)).toBe(200);
    expect(t.y(0)).toBeCloseTo(150);
  });

  it("keeps a 1:1 aspect ratio and centres the viewport when equalAspect", () => {
    const t = makeTransform(vp, { width: 500, height: 400, equalAspect: true });
    expect(t.sx).toBe(t.sy);
    expect(t.sx).toBeCloseTo(10); // 500px / 50 units
    // 20 units tall * 10 px = 200 px, centred in 400 px
    expect(t.y(15)).toBeCloseTo(100);
    expect(t.y(-5)).toBeCloseTo(300);
  });

  it("round-trips through the inverse", () => {
    const t = makeTransform(vp, { width: 640, height: 300, padding: 12 });
    for (const [x, y] of [[3, 4], [25, -2], [49.5, 14]] as const) {
      expect(t.invX(t.x(x))).toBeCloseTo(x);
      expect(t.invY(t.y(y))).toBeCloseTo(y);
    }
  });

  it("scales lengths with the x scale", () => {
    const t = makeTransform(vp, { width: 500, height: 200, equalAspect: true });
    expect(t.len(2)).toBeCloseTo(2 * t.sx);
  });
});

describe("sceneHeight", () => {
  it("follows the viewport ratio when equalAspect and clamps otherwise", () => {
    expect(sceneHeight(vp, 500, true)).toBe(200);
    expect(sceneHeight({ xMin: 0, xMax: 1, yMin: 0, yMax: 100 }, 500, true)).toBe(480);
    expect(sceneHeight(vp, 500, false)).toBe(310);
  });
});

describe("niceTicks", () => {
  it("returns round numbers inside the range", () => {
    expect(niceTicks(0, 50, 5)).toEqual([0, 10, 20, 30, 40, 50]);
    expect(niceTicks(-1, 1, 4)).toEqual([-1, -0.5, 0, 0.5, 1]);
    expect(niceTicks(3, 3)).toEqual([]);
  });
});

describe("shapes", () => {
  it("builds an arrow head at the tip", () => {
    const pts = arrowHead(10, 0, 1, 0, 8).split(" ");
    expect(pts[0]).toBe("10,0");
    expect(pts).toHaveLength(3);
  });
  it("starts and ends a spring on its anchors", () => {
    const d = springPath(0, 0, 100, 0, 5, 6);
    expect(d.startsWith("M0,0")).toBe(true);
    expect(d.endsWith("L100,0")).toBe(true);
  });
});
