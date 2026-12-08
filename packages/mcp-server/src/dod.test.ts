// Definition of done: a phenomenon with no template ("simulate a double pendulum" /
// "zasymuluj wahadło podwójne") is expressible as a plain `ode` lesson, with no new engine code.
import { describe, expect, it } from "vitest";
import type { Lesson } from "@chalk/schema";
import { getRuntimeEngine } from "@chalk/sims";
import { createDefaultRegistry } from "./server.js";
import { validateLesson } from "./validate.js";

const T = (en: string, pl: string) => ({ en, pl });

const doublePendulum: Lesson = {
  id: "double-pendulum",
  locale: "pl",
  title: T("Double pendulum: order turns into chaos", "Wahadło podwójne: od porządku do chaosu"),
  subject: "physics",
  level: "university",
  hook: T(
    "Hang a second pendulum from the first. Two copies started almost identically soon do completely different things. Why?",
    "Zawieś drugie wahadło na pierwszym. Dwie kopie puszczone niemal identycznie po chwili robią coś zupełnie innego. Dlaczego?",
  ),
  prediction: {
    question: T("Two double pendulums differ by 0.001 rad at the start. After 10 s they are…", "Dwa wahadła podwójne różnią się na starcie o 0,001 rad. Po 10 s są…"),
    options: [T("still nearly identical", "nadal prawie identyczne"), T("completely different", "zupełnie różne")],
    correctOption: 1,
  },
  visual: {
    kind: "ode",
    state: [
      { name: "th1", initial: "a1*pi/180" },
      { name: "th2", initial: "a2*pi/180" },
      { name: "w1", initial: 0 },
      { name: "w2", initial: 0 },
    ],
    derivatives: {
      th1: "w1",
      th2: "w2",
      w1: "(-g*(2*m1+m2)*sin(th1) - m2*g*sin(th1-2*th2) - 2*sin(th1-th2)*m2*(w2^2*L2 + w1^2*L1*cos(th1-th2))) / (L1*(2*m1+m2-m2*cos(2*th1-2*th2)))",
      w2: "(2*sin(th1-th2)*(w1^2*L1*(m1+m2) + g*(m1+m2)*cos(th1) + w2^2*L2*m2*cos(th1-th2))) / (L2*(2*m1+m2-m2*cos(2*th1-2*th2)))",
    },
    params: { g: 9.81, m1: 1, m2: 1, L1: 1, L2: 1, a1: 120, a2: -20 },
    controls: [
      { param: "a1", label: T("Angle θ₁", "Kąt θ₁"), unit: "°", min: -180, max: 180, step: 1 },
      { param: "a2", label: T("Angle θ₂", "Kąt θ₂"), unit: "°", min: -180, max: 180, step: 1 },
      { param: "m2", label: T("Mass m₂", "Masa m₂"), unit: "kg", min: 0.1, max: 3, step: 0.1 },
    ],
    derived: {
      x1: "L1*sin(th1)",
      y1: "-L1*cos(th1)",
      x2: "x1 + L2*sin(th2)",
      y2: "y1 - L2*cos(th2)",
    },
    integrator: { method: "rk4", dt: 0.001 },
    tMax: 10,
    metrics: [
      {
        name: "energy",
        expr: "0.5*m1*L1^2*w1^2 + 0.5*m2*(L1^2*w1^2 + L2^2*w2^2 + 2*L1*L2*w1*w2*cos(th1-th2)) - (m1+m2)*g*L1*cos(th1) - m2*g*L2*cos(th2)",
        label: T("Total energy", "Energia całkowita"),
        unit: "J",
        conserved: true,
      },
    ],
    scene: {
      viewport: { xMin: -2.2, xMax: 2.2, yMin: -2.2, yMax: 2.2 },
      primitives: [
        { id: "rod1", type: "line", x1: "0", y1: "0", x2: "x1", y2: "y1", color: "muted" },
        { id: "rod2", type: "line", x1: "x1", y1: "y1", x2: "x2", y2: "y2", color: "muted" },
        { id: "bob1", type: "circle", x: "x1", y: "y1", r: "0.08", fill: true, color: "primary" },
        { id: "bob2", type: "circle", x: "x2", y: "y2", r: "0.08", fill: true, color: "accent" },
        { id: "trail2", type: "trail", x: "x2", y: "y2", color: "accent", maxPoints: 3000 },
      ],
    },
  },
  steps: [
    {
      text: T("Each bob feels gravity and the pull of its rod; Lagrange's equations give two coupled equations.", "Na każdy ciężarek działa grawitacja i naciąg pręta; równania Lagrange'a dają dwa sprzężone równania."),
      latex: "\\mathcal{L} = T - V,\\quad \\frac{d}{dt}\\frac{\\partial\\mathcal{L}}{\\partial\\dot\\theta_i} = \\frac{\\partial\\mathcal{L}}{\\partial\\theta_i}",
      highlight: ["rod1", "rod2"],
    },
    {
      text: T("The lower bob's path never repeats: tiny changes in the start grow exponentially.", "Tor dolnego ciężarka się nie powtarza: drobne zmiany warunków początkowych rosną wykładniczo."),
      latex: "|\\delta(t)| \\approx |\\delta_0|\\,e^{\\lambda t}",
      highlight: ["trail2", "bob2"],
      visualState: { playing: true },
    },
  ],
  misconceptions: [T("\"Chaotic means random.\" The motion is fully deterministic, just unpredictable in practice.", "„Chaotyczny znaczy losowy.” Ruch jest w pełni deterministyczny, tylko w praktyce nieprzewidywalny.")],
  check: {
    question: T("Is total energy conserved without friction? (1 = yes, 0 = no)", "Czy bez tarcia energia całkowita jest zachowana? (1 = tak, 0 = nie)"),
    answerType: "number",
    expected: "1",
    tolerance: 0,
  },
  summary: T("Simple laws, deterministic equations, unpredictable motion: chaos.", "Proste prawa, deterministyczne równania, nieprzewidywalny ruch: chaos."),
};

describe("definition of done: no-template phenomenon as a plain ode lesson", () => {
  it("validates without errors", () => {
    const r = validateLesson(doublePendulum, createDefaultRegistry());
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("simulates with energy conserved and shows sensitive dependence", () => {
    if (doublePendulum.visual.kind !== "ode") throw new Error("ode expected");
    const engine = getRuntimeEngine("ode")!;
    const a = engine.create(doublePendulum.visual);
    expect(a.metrics().energy_drift).toBeLessThan(1e-4);
    const b = engine.create(doublePendulum.visual, { params: { a1: 120 + (0.001 * 180) / Math.PI } });
    const gap0 = Math.abs(a.sample(0.5).values.th2! - b.sample(0.5).values.th2!);
    const gap10 = Math.abs(a.sample(10).values.th2! - b.sample(10).values.th2!);
    expect(gap10).toBeGreaterThan(100 * gap0);
  });
});
