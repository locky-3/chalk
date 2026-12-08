import { describe, expect, it } from "vitest";
import type { OdeVisual } from "@chalk/schema";
import { odeRuntimeEngine } from "./ode.js";

const decay: OdeVisual = {
  kind: "ode", params: { rc: 0.5 }, controls: [],
  state: [{ name: "v", initial: 5 }], derivatives: { v: "-v/rc" }, tMax: 3,
  scene: { viewport: { xMin: 0, xMax: 3, yMin: 0, yMax: 5 }, primitives: [] },
};

describe("ODE integration", () => {
  it.each(["rk4", "rk45"] as const)("matches RC decay between steps with %s", (method) => {
    const sim = odeRuntimeEngine.create({ ...decay, integrator: { method, dt: 0.02, rtol: 1e-9, atol: 1e-11 } });
    expect(sim.sample(0.731).values.v).toBeCloseTo(5 * Math.exp(-0.731 / 0.5), 6);
  });

  it("controls RK45 local error with both tolerances", () => {
    const error = (rtol: number, atol: number) => {
      const sim = odeRuntimeEngine.create({ ...decay, integrator: { method: "rk45", dt: 2, rtol, atol } });
      return Math.abs(sim.sample(2.731).values.v! - 5 * Math.exp(-2.731 / 0.5));
    };
    expect(error(1e-9, 1e-12)).toBeLessThan(error(1e-3, 1e-12) / 100);
    expect(error(1e-12, 1e-12)).toBeLessThan(error(1e-12, 1e-3) / 100);
  });

  it("chooses the earliest event and samples both sides of a set discontinuity", () => {
    const sim = odeRuntimeEngine.create({
      ...decay, state: [{ name: "v", initial: 0 }], derivatives: { v: "1" },
      tMax: 2, integrator: { method: "rk45", dt: 2 },
      events: [
        { id: "stop", when: "t >= 1.5", action: "stop" },
        { id: "reset", when: "t >= 1", action: "set", set: { v: "10" } },
      ],
    });
    expect(sim.sample(0.99999).values.v).toBeCloseTo(0.99999, 9);
    expect(sim.sample(1.00001).values.v).toBeCloseTo(10.00001, 9);
    expect(sim.duration).toBeCloseTo(1.5, 10);
    expect(sim.sample(2)).toMatchObject({ halted: true, haltReason: "stop" });
  });

  it("uses RK45 dense output to locate a free-fall crossing inside a large step", () => {
    const sim = odeRuntimeEngine.create({
      ...decay, state: [{ name: "y", initial: 20 }, { name: "v", initial: 0 }],
      derivatives: { y: "v", v: "-9.81" }, integrator: { method: "rk45", dt: 3 },
      events: [{ id: "ground", when: "y < 0", action: "stop" }],
    });
    expect(sim.duration).toBeCloseTo(Math.sqrt(40 / 9.81), 10);
  });
});
