import { describe, expect, it } from "vitest";
import { Lesson, Template, type OdeVisual } from "@chalk/schema";
import { parseExpr, odeRuntimeEngine, odeStaticEngine, templates, projectileTemplate } from "./index.js";

describe("expression safety", () => {
  const scope = new Set(["x", "g"]);
  it.each([
    "x = 3",
    "f(x) = x",
    "import({}, {})",
    "evaluate('1+1')",
    "x.constructor",
    "[1,2,3]",
    "{a: 1}",
    "1:3",
    "createUnit('foo')",
    "unknownVar + 1",
    "a; b",
  ])("rejects %s", (src) => {
    expect(parseExpr(src, scope).ok).toBe(false);
  });
  it("accepts arithmetic, functions, comparisons and ternaries", () => {
    const r = parseExpr("x < 0 ? -g*sin(x)^2 : sqrt(abs(x)) + pi", scope);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.expr.evaluate({ x: 4, g: 9.81 })).toBeCloseTo(2 + Math.PI);
  });
  it("turns booleans into 1/0", () => {
    const r = parseExpr("x > 1 and g > 1", scope);
    expect(r.ok && r.expr.evaluate({ x: 2, g: 2 })).toBe(1);
  });
});

describe("ode engine (minimal RK4)", () => {
  const freeFall: OdeVisual = {
    kind: "ode",
    state: [
      { name: "y", initial: "h" },
      { name: "vy", initial: 0 },
    ],
    derivatives: { y: "vy", vy: "-g" },
    params: { g: 9.81, h: 20 },
    controls: [],
    events: [{ id: "ground", when: "y < 0", action: "stop" }],
    tMax: 10,
    scene: { viewport: { xMin: -1, xMax: 1, yMin: 0, yMax: 21 }, primitives: [{ id: "ball", type: "circle", x: "0", y: "y", r: "0.1" }] },
  };

  it("matches the analytic free-fall solution", () => {
    const sim = odeRuntimeEngine.create({ ...freeFall, events: [] });
    const f = sim.sample(1.5);
    expect(f.values.y).toBeCloseTo(20 - 0.5 * 9.81 * 1.5 ** 2, 8);
    expect(f.values.vy).toBeCloseTo(-9.81 * 1.5, 8);
  });

  it("locates the stop event precisely", () => {
    const sim = odeRuntimeEngine.create(freeFall);
    expect(sim.duration).toBeCloseTo(Math.sqrt((2 * 20) / 9.81), 6);
    expect(sim.sample(100).halted).toBe(true);
  });

  it("recomputes on setParams", () => {
    const sim = odeRuntimeEngine.create(freeFall);
    sim.setParams({ h: 5 });
    expect(sim.duration).toBeCloseTo(Math.sqrt(10 / 9.81), 6);
  });

  it("conserves energy for a harmonic oscillator", () => {
    const sim = odeRuntimeEngine.create({
      ...freeFall,
      state: [
        { name: "x", initial: 1 },
        { name: "v", initial: 0 },
      ],
      derivatives: { x: "v", v: "-k*x" },
      params: { k: 4 },
      events: [],
      tMax: 20,
      metrics: [{ name: "E", expr: "0.5*v^2 + 0.5*k*x^2", conserved: true }],
      scene: { viewport: { xMin: -2, xMax: 2, yMin: -1, yMax: 1 }, primitives: [] },
    });
    expect(sim.sample(20).values.x).toBeCloseTo(Math.cos(2 * 20), 5);
    expect(sim.metrics().E_drift).toBeLessThan(1e-6);
  });

  it("reports semantic errors", () => {
    const issues = odeStaticEngine.validate({ ...freeFall, derivatives: { y: "vy + nope" } });
    const codes = issues.map((i) => i.code);
    expect(codes).toContain("expr");
    expect(codes).toContain("missing_derivative");
  });
});

describe("templates", () => {
  it.each(templates.map((t) => [t.id, t] as const))("%s is a valid template and lesson", (_id, tpl) => {
    expect(Template.safeParse(tpl).error?.issues).toBeUndefined();
    expect(Lesson.safeParse(tpl.lesson).error?.issues).toBeUndefined();
  });

  it("projectile passes semantic validation and highlights exist", () => {
    const v = projectileTemplate.lesson.visual;
    if (v.kind !== "ode") throw new Error("expected ode");
    expect(odeStaticEngine.validate(v)).toEqual([]);
    const ids = new Set(odeStaticEngine.elementIds(v));
    for (const s of projectileTemplate.lesson.steps) for (const h of s.highlight ?? []) expect(ids.has(h), h).toBe(true);
  });

  it("projectile: 45° beats 30° and 60°, and lands at v0²/g", () => {
    const v = projectileTemplate.lesson.visual;
    if (v.kind !== "ode") throw new Error("expected ode");
    const sim = odeRuntimeEngine.create(v);
    const landX = (angle: number) => {
      sim.setParams({ angle });
      return sim.sample(sim.duration).values.x!;
    };
    const r45 = landX(45);
    expect(r45).toBeCloseTo(400 / 9.81, 3);
    expect(r45).toBeGreaterThan(landX(30));
    expect(landX(30)).toBeCloseTo(landX(60), 3);
    expect(sim.metrics().energy_drift).toBeLessThan(1e-9);
  });
});
