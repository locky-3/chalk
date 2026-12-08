import { describe, expect, it } from "vitest";
import type { MathVisual } from "@chalk/schema";
import { parseExpr } from "../expr.js";
import { mathRuntimeEngine, mathStaticEngine } from "./math.js";

const empty: Omit<MathVisual, "primitives"> = {
  kind: "math", dimension: "2d", viewport: { xMin: -2, xMax: 2, yMin: -2, yMax: 2 }, controls: [], params: {},
};

describe("math geometry", () => {
  it("injects helpers only in derived expressions and uses ordered dependencies", () => {
    const visual: MathVisual = {
      ...empty, derived: {
        derivative: "slope(squareCurve, 3)", area: "integral(sine, 0, pi)",
        coarse: "riemann(squareCurve, 0, 1, 4, left)",
        fine: 'riemann(squareCurve, 0, 1, 100, "left")',
        doubled: "integral(scaled, 0, 1)",
      },
      primitives: [
        { id: "squareCurve", type: "function", expr: "x^2" },
        { id: "sine", type: "function", expr: "sin(x)" },
        { id: "scaled", type: "function", expr: "area*x" },
      ],
    };
    expect(mathStaticEngine.validate(visual)).toEqual([]);
    const { values } = mathRuntimeEngine.create(visual).sample(0);
    expect(values.derivative).toBeCloseTo(6, 8);
    expect(values.area).toBeCloseTo(2, 8);
    expect(values.doubled).toBeCloseTo(1, 8);
    expect(Math.abs(values.fine! - 1 / 3)).toBeLessThan(Math.abs(values.coarse! - 1 / 3));
    expect(parseExpr("slope(squareCurve,3)", new Set(["squareCurve"])).ok).toBe(false);
  });

  it("lets derived entries use earlier derived entries (like ode) but not later ones", () => {
    const visual: MathVisual = {
      ...empty, params: { a: 2 }, derived: { sq: "a^2", plusOne: "sq + 1" },
      primitives: [{ id: "f", type: "function", expr: "plusOne*x" }],
    };
    expect(mathStaticEngine.validate(visual)).toEqual([]);
    expect(mathRuntimeEngine.create(visual).sample(0).values.plusOne).toBe(5);
    const forward: MathVisual = { ...visual, derived: { plusOne: "sq + 1", sq: "a^2" } };
    expect(mathStaticEngine.validate(forward).map((i) => i.code)).toContain("expr");
  });

  it("rejects cyclic helpers, invalid function references and out-of-scope variables", () => {
    const issues = mathStaticEngine.validate({
      ...empty, derived: { loop: "slope(curve, 3)", bad: "integral(noSuchFunction, 0, 1)" },
      primitives: [
        { id: "curve", type: "function", expr: "x*loop" },
        { id: "point", type: "point", x: "t", y: "0" },
        { id: "tan", type: "tangent", of: "point", at: "0" },
      ],
    });
    expect(issues.map(({ code }) => code)).toEqual(expect.arrayContaining(["derived_cycle", "expr", "unknown_function"]));
  });

  it("traces a closed circle by marching squares", () => {
    const f = mathRuntimeEngine.create({ ...empty, primitives: [{ id: "circle", type: "implicit", expr: "x^2+y^2-1" }] }).sample(0);
    const lines = f.primitives[0]!.polylines!;
    expect(lines).toHaveLength(1);
    expect(lines[0]![0]).toEqual(lines[0]!.at(-1));
    expect(lines[0]!.length).toBeGreaterThan(80);
    for (const [x, y] of lines[0]!) expect(Math.abs(Math.hypot(x, y) - 1)).toBeLessThan(0.001);
  });

  it.each(["1/x", "x < 0 ? -1 : 1"])("splits a discontinuous curve %s", (expr) => {
    const f = mathRuntimeEngine.create({ ...empty, primitives: [{ id: "curve", type: "function", expr }] }).sample(0);
    const lines = f.primitives[0]!.polylines!;
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.every((l) => l.every(([x, y]) => Number.isFinite(y) && x * l.at(-1)![0] >= 0))).toBe(true);
  });

  it("animates, seeks and loops independently of parametric time", () => {
    const sim = mathRuntimeEngine.create({
      ...empty, params: { t: 0 }, animate: { param: "t", from: 0, to: 4, duration: 2, loop: true },
      primitives: [{ id: "p", type: "point", x: "t", y: "0" }, { id: "line", type: "parametric", x: "t", y: "t", t: [0, 1] }],
    });
    expect(sim.sample(2.5)).toEqual(sim.sample(0.5));
    const [point, line] = sim.sample(2.5).primitives;
    expect(point?.values.x).toBe(1);
    expect(line?.polylines?.[0]?.[0]).toEqual([0, 0]);
  });

  it("precomputes arrows with magnitudes and surface rows in y order", () => {
    const frame = mathRuntimeEngine.create({
      ...empty, dimension: "3d", primitives: [
        { id: "field", type: "vectorField", dx: "3", dy: "4", step: 1 },
        { id: "surface", type: "surface3d", expr: "x+2*y", x: [-1, 1], y: [0, 1] },
      ],
    }).sample(0);
    const arrow = frame.primitives[0]?.arrows?.[0];
    expect(arrow?.magnitude).toBe(5);
    expect(Math.hypot(arrow!.dx, arrow!.dy)).toBeCloseTo(0.7);
    expect(frame.primitives[1]?.surface?.zs.at(-1)?.[0]).toBe(1);
  });
});
