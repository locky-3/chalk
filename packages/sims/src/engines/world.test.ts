import { beforeAll, describe, expect, it } from "vitest";
import type { WorldVisual } from "@chalk/schema";
import { worldRuntimeEngine, worldStaticEngine } from "./world.js";

const fall: WorldVisual = {
  kind: "world", gravity: { x: 0, y: -9.81 }, params: {}, controls: [], tMax: 1.17,
  bodies: [{ id: "ball", type: "dynamic", shape: { type: "ball", r: 0.3 }, x: 0, y: 10, mass: 2 }],
  scene: { viewport: { xMin: -2, xMax: 2, yMin: 0, yMax: 10 }, primitives: [] },
};

describe("Rapier world", () => {
  beforeAll(async () => { await Promise.all([worldRuntimeEngine.init!(), worldRuntimeEngine.init!()]); });

  it("is deterministic and seekable through a fractional final step", () => {
    const a = worldRuntimeEngine.create(fall);
    const b = worldRuntimeEngine.create(fall);
    for (const t of [0.6, 9, 0.2, 0, 0.601]) expect(a.sample(t)).toEqual(b.sample(t));
    expect(a.sample(9).t).toBe(fall.tMax);
  });

  it("matches free fall within fixed-step integration accuracy", () => {
    const { values, bodies } = worldRuntimeEngine.create(fall).sample(1);
    expect(Math.abs(values.ball_y! - (10 - 9.81 / 2))).toBeLessThan(0.03);
    expect(values.ball_vy).toBeCloseTo(-9.81, 3);
    expect(bodies[0]?.y).toEqual(values.ball_y);
  });

  it("preserves momentum and energy in a head-on elastic collision", () => {
    const sim = worldRuntimeEngine.create({
      ...fall, gravity: { x: 0, y: 0 }, tMax: 2,
      bodies: [
        { ...fall.bodies[0]!, id: "a", x: -1, y: 0, vx: 2, mass: 1, restitution: 1 },
        { ...fall.bodies[0]!, id: "b", x: 1, y: 0, vx: 0, mass: 1, restitution: 1 },
      ],
      metrics: [{ name: "p", expr: "a_vx+b_vx" }, { name: "energy", expr: "(a_vx^2+b_vx^2)/2" }],
    });
    expect(sim.sample(2).values.b_vx).toBeCloseTo(2, 3);
    expect(sim.metrics().p_drift).toBeLessThan(1e-4);
    expect(sim.metrics().energy_drift).toBeLessThan(1e-4);
  });

  it("applies continuous forces and recomputes when parameters change", () => {
    const sim = worldRuntimeEngine.create({
      ...fall, gravity: { x: 0, y: 0 }, params: { push: 4 },
      forces: [{ id: "pushArrow", body: "ball", fx: "push", fy: "0" },
        { id: "hidden", body: "ball", fx: "0", fy: "0", show: false }],
    });
    expect(sim.sample(1).values.ball_vx).toBeCloseTo(2, 3);
    sim.setParams({ push: 6 });
    const f = sim.sample(1);
    expect(f.values.ball_vx).toBeCloseTo(3, 3);
    expect(f.primitives).toMatchObject([{ source: { id: "pushArrow" }, values: { x: f.values.ball_x, dx: 6 } }]);
  });

  it("keeps a body attached to a world-space anchor", () => {
    const sim = worldRuntimeEngine.create({
      ...fall, joints: [{ id: "pin", type: "revolute", a: "ball", b: null, anchorB: { x: 0, y: 10 } }],
    });
    expect(sim.sample(1).values.ball_y).toBeCloseTo(10, 3);
  });

  it("rejects malformed setup expressions, intersecting polygons and missing references", () => {
    const issues = worldStaticEngine.validate({
      ...fall,
      bodies: [{ ...fall.bodies[0]!, shape: { type: "polygon", points: [[0, 0], [1, 1], [1, 0], [0, 1]] } }],
      joints: [{ id: "ball", type: "prismatic", a: "unknown", b: null, axis: { x: "t", y: 0 } }],
    });
    expect(issues.map((i) => i.code)).toEqual(expect.arrayContaining(["invalid_shape", "unknown_body", "expr", "duplicate_id"]));
  });
});
