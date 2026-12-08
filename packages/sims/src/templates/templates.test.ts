import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";
import { Lesson, Template, type Visual } from "@chalk/schema";
import { buildSandboxHtml, createSimsRegistry, mathRuntimeEngine, odeRuntimeEngine, worldRuntimeEngine } from "../index.js";
import {
  codeParticleTemplate, collisionTemplate, dampedSpringTemplate, derivativeTemplate, inclineTemplate, pendulumTemplate,
  rcCircuitTemplate, riemannTemplate, templates, unitCircleTemplate, waveTemplate,
} from "./index.js";

const registry = createSimsRegistry();

function bilingual(value: unknown) {
  if (!value || typeof value !== "object") return;
  const entries = Object.entries(value);
  if (entries.length && entries.every(([key, text]) => (key === "en" || key === "pl") && typeof text === "string")) {
    expect(entries.map(([key]) => key).sort()).toEqual(["en", "pl"]);
  } else {
    entries.forEach(([, child]) => bilingual(child));
  }
}

it.each(templates.map((t) => [t.id, t] as const))("%s is fully bilingual and passes schema and engine validation", (_id, template) => {
  expect(Template.safeParse(template).error?.issues).toBeUndefined();
  expect(Lesson.safeParse(template.lesson).error?.issues).toBeUndefined();
  bilingual(template);
  const { visual, hook, prediction, steps, misconceptions, check } = template.lesson;
  expect(visual.kind).toBe(template.kind);
  const engine = registry.get(visual.kind)!;
  expect(engine.validate(visual)).toEqual([]);
  const ids = engine.elementIds(visual);
  expect(hook.en?.trimStart()).not.toMatch(/^\$/);
  expect(hook.pl?.trimStart()).not.toMatch(/^\$/);
  expect(prediction?.options?.[prediction.correctOption!]).toBeDefined();
  expect(steps.length).toBeGreaterThanOrEqual(3);
  expect(steps.length).toBeLessThanOrEqual(5);
  expect(misconceptions.length).toBeGreaterThan(0);
  expect(["number", "expression"]).toContain(check.answerType);
  for (const { latex, highlight, visualState } of steps) {
    if (latex) expect(highlight?.length).toBeGreaterThan(0);
    for (const id of highlight ?? []) expect(ids).toContain(id);
    for (const [param, value] of Object.entries(visualState?.params ?? {})) {
      if (!("params" in visual)) throw new Error("Missing visual params");
      expect(visual.params).toHaveProperty(param);
      const control = visual.controls.find((c) => c.param === param);
      if (control) {
        expect(value).toBeGreaterThanOrEqual(control.min);
        expect(value).toBeLessThanOrEqual(control.max);
      }
    }
  }
});

function visual<K extends Visual["kind"]>(template: Template, kind: K): Extract<Visual, { kind: K }> {
  expect(template.lesson.visual.kind).toBe(kind);
  return template.lesson.visual as Extract<Visual, { kind: K }>;
}

it("pendulum converts gravitational potential energy into speed at the bottom", () => {
  const sim = odeRuntimeEngine.create(visual(pendulumTemplate, "ode"));
  expect(sim.sample(sim.duration).haltReason).toBe("bottom");
  expect(Math.abs(sim.sample(sim.duration).values.omega!)).toBeCloseTo(Math.sqrt(9.81), 6);
  expect(sim.metrics().energy_drift).toBeLessThan(1e-7);
});

it("spring reaches its next positive peak one damped period later with less energy", () => {
  const sim = odeRuntimeEngine.create(visual(dampedSpringTemplate, "ode"));
  const period = 4 * Math.PI / Math.sqrt(15);
  const values = sim.sample(period).values;
  expect(values.v).toBeCloseTo(0, 6);
  expect(values.x).toBeCloseTo(Math.exp(-period / 2), 6);
  expect(values.energy).toBeLessThan(sim.sample(0).values.energy!);
});

it("the crate's change in speed agrees with the acceleration on the ramp", () => {
  const sim = odeRuntimeEngine.create(visual(inclineTemplate, "ode"));
  expect(sim.sample(1).values.v! - 0.5).toBeCloseTo(9.81 * (0.5 - 0.2 * Math.sqrt(3) / 2), 8);
});

it("capacitor voltage decays by a factor e in one time constant", () => {
  const sim = odeRuntimeEngine.create(visual(rcCircuitTemplate, "ode"));
  expect(sim.sample(1).values.V).toBeCloseTo(6 / Math.E, 6);
});

it("the marbles exchange velocities", async () => {
  await worldRuntimeEngine.init!();
  const sim = worldRuntimeEngine.create(visual(collisionTemplate, "world"));
  expect(sim.sample(1.5).values.a_vx).toBeCloseTo(0, 4);
  expect(sim.sample(1.5).values.b_vx).toBeCloseTo(2, 4);
});

it("the standing wave passes through zero at a quarter period", () => {
  const sim = mathRuntimeEngine.create(visual(waveTemplate, "math"));
  const sum = (t: number) => sim.sample(t).primitives.find(({ source }) => source.id === "sum")!.polylines!.flat();
  expect(Math.max(...sum(0).map(([, y]) => y))).toBeCloseTo(2, 6);
  expect(Math.max(...sum(Math.PI / 2).map(([, y]) => Math.abs(y)))).toBeLessThan(1e-8);
});

it("the secant approaches the tangent with slope 6 at x = 3", () => {
  const sim = mathRuntimeEngine.create(visual(derivativeTemplate, "math"), { params: { a: 3, h: 0.01 } });
  const frame = sim.sample(0);
  expect(frame.primitives.find(({ source }) => source.id === "tangent")?.values.slope).toBeCloseTo(6, 8);
  expect(frame.primitives.find(({ source }) => source.id === "secant")?.values.slope).toBeCloseTo(6.01, 8);
});

it("left Riemann sums approach 1/3 from below", () => {
  const sim = mathRuntimeEngine.create(visual(riemannTemplate, "math"));
  const coarse = sim.metrics().estimate!;
  sim.setParams({ n: 60 });
  expect(sim.metrics().exact).toBeCloseTo(1 / 3, 10);
  expect(sim.metrics().estimate).toBeGreaterThan(coarse);
  expect(sim.metrics().estimate).toBeLessThan(1 / 3);
});

it("the unit-circle tangent segment has length 1 at 45 degrees", () => {
  const sim = mathRuntimeEngine.create(visual(unitCircleTemplate, "math"));
  expect(sim.sample(0).primitives.find(({ source }) => source.id === "tangentLength")?.values.y2).toBeCloseTo(1, 10);
});

it("the bead's sandbox reports 4 J and four times that when speed doubles", () => {
  const html = buildSandboxHtml(visual(codeParticleTemplate, "code"), { locale: "en" });
  const messages: Array<{ type: string; value: number }> = [];
  const parent = { postMessage: (msg: typeof messages[number]) => messages.push(msg) };
  let onMessage: (event: unknown) => void = () => undefined;
  const window = {} as { chalk?: object };
  const ctx = { clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {}, fillText() {} };
  const document = {
    createElement: (tag: string) => tag === "canvas" ? { getContext: () => ctx } : {},
    body: { append: ({ textContent }: { textContent?: string }) => {
      if (textContent) runInNewContext(textContent, { chalk: window.chalk, document });
    } },
  };
  runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)![1]!, {
    window, parent, document,
    addEventListener: (type: string, callback: typeof onMessage) => { if (type === "message") onMessage = callback; },
  });
  const send = (type: string, fields: object) => onMessage({ source: parent, data: { source: "chalk", type, ...fields } });
  send("step", { index: 1, visualState: { time: 1 } });
  send("params", { params: { speed: 4 } });
  expect(messages.filter(({ type }) => type === "report").map(({ value }) => value)).toEqual([4, 4, 16]);
});
