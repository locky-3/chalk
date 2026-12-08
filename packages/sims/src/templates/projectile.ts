import type { Template } from "@chalk/schema";

/**
 * Projectile motion without air resistance. Canonical few-shot example of an `ode` visual:
 * state + derivatives + stop event + derived quantities + bilingual scene labels + synced steps.
 */
export const projectileTemplate: Template = {
  id: "projectile",
  kind: "ode",
  title: { en: "Projectile motion", pl: "Rzut ukośny" },
  description: {
    en: "ode visual: 2D point mass under gravity, stop event on landing, velocity components, range marker. Use for any launch / throw / ballistic question.",
    pl: "Wizualizacja ode: punkt materialny w polu grawitacyjnym, zdarzenie zatrzymania przy lądowaniu, składowe prędkości, znacznik zasięgu. Do pytań o rzuty.",
  },
  tags: ["mechanics", "kinematics", "projectile", "rzut ukośny", "ode"],
  keyParams: ["v0", "angle", "g"],
  lesson: {
    id: "projectile-range-45",
    schemaVersion: 1,
    locale: "en",
    title: { en: "Why is the range largest at 45°?", pl: "Dlaczego zasięg jest największy przy 45°?" },
    subject: "physics",
    level: "extended",
    hook: {
      en: "Throw a ball almost flat and it hits the ground right away. Throw it almost straight up and it lands at your feet. Somewhere in between is the throw that goes **furthest**. Where is that sweet spot, and why there?",
      pl: "Rzuć piłkę prawie poziomo, a od razu spadnie na ziemię. Rzuć ją prawie pionowo, a wyląduje u twoich stóp. Gdzieś pomiędzy jest rzut, który leci **najdalej**. Gdzie jest ten złoty środek i dlaczego właśnie tam?",
    },
    prediction: {
      question: {
        en: "With the same launch speed, which angle gives the longest throw?",
        pl: "Przy tej samej prędkości początkowej, który kąt daje najdalszy rzut?",
      },
      options: [
        { en: "30°", pl: "30°" },
        { en: "45°", pl: "45°" },
        { en: "60°", pl: "60°" },
        { en: "The steeper the better", pl: "Im bardziej stromo, tym lepiej" },
      ],
      correctOption: 1,
    },
    visual: {
      kind: "ode",
      state: [
        { name: "x", initial: 0, label: { en: "horizontal position", pl: "położenie poziome" }, unit: "m" },
        { name: "y", initial: 0, label: { en: "height", pl: "wysokość" }, unit: "m" },
        { name: "vx", initial: "v0*cos(angle*pi/180)", label: { en: "horizontal velocity", pl: "prędkość pozioma" }, unit: "m/s" },
        { name: "vy", initial: "v0*sin(angle*pi/180)", label: { en: "vertical velocity", pl: "prędkość pionowa" }, unit: "m/s" },
      ],
      derivatives: { x: "vx", y: "vy", vx: "0", vy: "-g" },
      params: { v0: 20, angle: 30, g: 9.81 },
      controls: [
        { param: "v0", label: { en: "Launch speed v₀", pl: "Prędkość początkowa v₀" }, unit: "m/s", min: 5, max: 20, step: 0.5 },
        { param: "angle", label: { en: "Launch angle α", pl: "Kąt rzutu α" }, unit: "°", min: 5, max: 85, step: 1 },
        { param: "g", label: { en: "Gravity g", pl: "Przyspieszenie ziemskie g" }, unit: "m/s²", min: 1.6, max: 25, step: 0.1 },
      ],
      derived: {
        alpha: "angle*pi/180",
        range: "v0^2*sin(2*alpha)/g",
        tFlight: "2*v0*sin(alpha)/g",
        hMax: "(v0*sin(alpha))^2/(2*g)",
      },
      events: [{ id: "landing", when: "t > 0.001 and y < 0", action: "stop", label: { en: "landed", pl: "lądowanie" } }],
      integrator: { method: "rk4", dt: 0.005 },
      tMax: "2*v0*sin(angle*pi/180)/g + 0.5",
      metrics: [{ name: "energy", expr: "0.5*(vx^2+vy^2) + g*y", label: { en: "Energy per kg", pl: "Energia na kg" }, unit: "J/kg", conserved: true }],
      scene: {
        viewport: { xMin: -2, xMax: 45, yMin: -2, yMax: 24 },
        equalAspect: true,
        grid: true,
        axes: {
          x: { label: { en: "distance", pl: "odległość" }, unit: "m" },
          y: { label: { en: "height", pl: "wysokość" }, unit: "m" },
        },
        primitives: [
          { id: "ground", type: "line", x1: "-2", y1: "0", x2: "45", y2: "0", color: "muted", width: 2 },
          { id: "trail", type: "trail", x: "x", y: "y", color: "secondary" },
          { id: "ball", type: "circle", x: "x", y: "y", r: "0.5", fill: true, color: "primary", label: { en: "ball", pl: "piłka" } },
          { id: "velocity", type: "vector", x: "x", y: "y", dx: "vx", dy: "vy", scale: 0.25, color: "accent", label: { en: "v", pl: "v" } },
          { id: "vxArrow", type: "vector", x: "x", y: "y", dx: "vx", dy: "0", scale: 0.25, color: "info", label: { en: "vₓ", pl: "vₓ" } },
          { id: "vyArrow", type: "vector", x: "x", y: "y", dx: "0", dy: "vy", scale: 0.25, color: "warning", label: { en: "v_y", pl: "v_y" } },
          { id: "angleArc", type: "arc", x: "0", y: "0", r: "3", from: "0", to: "alpha", color: "accent", label: { en: "α", pl: "α" } },
          { id: "rangeMarker", type: "line", x1: "range", y1: "-1", x2: "range", y2: "1.5", dashed: true, color: "success" },
          {
            id: "rangeLabel",
            type: "label",
            x: "range",
            y: "2.5",
            text: { en: "R = {value}", pl: "R = {value}" },
            value: "range",
            unit: "m",
            digits: 2,
            color: "success",
          },
          {
            id: "heightPlot",
            type: "plotVsTime",
            series: [{ id: "heightSeries", expr: "y", label: { en: "height y(t)", pl: "wysokość y(t)" }, color: "primary" }],
            yLabel: { en: "height", pl: "wysokość" },
            yUnit: "m",
          },
        ],
      },
    },
    steps: [
      {
        text: {
          en: "Split the launch velocity into a horizontal and a vertical part. The angle decides how the speed is shared.",
          pl: "Rozłóż prędkość początkową na składową poziomą i pionową. Kąt decyduje, jak prędkość się między nie dzieli.",
        },
        latex: "v_x = v_0\\cos\\alpha,\\qquad v_y = v_0\\sin\\alpha,\\qquad \\tan\\alpha = \\frac{v_y}{v_x}",
        highlight: ["vxArrow", "vyArrow", "angleArc"],
        visualState: { time: 0, playing: false },
      },
      {
        text: {
          en: "Nothing pushes sideways, so $v_x$ never changes. Gravity only eats the vertical part: the ball is in the air until it comes back to $y = 0$.",
          pl: "Nic nie pcha piłki w bok, więc $v_x$ się nie zmienia. Grawitacja zmniejsza tylko składową pionową: piłka leci, dopóki nie wróci do $y = 0$.",
        },
        latex: "y(t) = v_0\\sin\\alpha\\, t - \\tfrac{1}{2} g t^2 = 0 \;\\Rightarrow\; t_f = \\frac{2 v_0 \\sin\\alpha}{g}",
        highlight: ["trail", "heightPlot"],
        visualState: { playing: true },
      },
      {
        text: {
          en: "Range = horizontal speed × time in the air. More angle means more time but less horizontal speed: a trade-off.",
          pl: "Zasięg = prędkość pozioma × czas lotu. Większy kąt to dłuższy lot, ale mniejsza prędkość pozioma: kompromis.",
        },
        latex: "R = v_x\\, t_f = \\frac{2 v_0^2 \\sin\\alpha\\cos\\alpha}{g} = \\frac{v_0^2 \\sin 2\\alpha}{g}",
        highlight: ["rangeMarker", "rangeLabel"],
      },
      {
        text: {
          en: "The sine is at most 1, and it reaches 1 when $2\\alpha = 90°$. That is the best compromise.",
          pl: "Sinus wynosi co najwyżej 1 i osiąga 1, gdy $2\\alpha = 90°$. To najlepszy kompromis.",
        },
        latex: "\\sin 2\\alpha \\le 1 \;\\Rightarrow\; R_{\\max} = \\frac{v_0^2}{g} \\text{ for } \\alpha = 45^\\circ",
        highlight: ["angleArc", "rangeMarker"],
        visualState: { params: { angle: 45 }, playing: true },
      },
      {
        text: {
          en: "Complementary angles give the same range: 30° and 60° land in the same spot, one low and fast, one high and slow.",
          pl: "Kąty dopełniające dają ten sam zasięg: 30° i 60° lądują w tym samym miejscu, jeden nisko i szybko, drugi wysoko i wolno.",
        },
        latex: "\\sin\\big(2(90^\\circ - \\alpha)\\big) = \\sin(180^\\circ - 2\\alpha) = \\sin 2\\alpha",
        highlight: ["rangeLabel", "trail"],
        visualState: { params: { angle: 60 }, playing: true },
      },
    ],
    misconceptions: [
      {
        en: "\"Steeper means further.\" A steeper throw stays up longer, but its horizontal speed shrinks; past 45° you lose more than you gain.",
        pl: "„Im bardziej stromo, tym dalej.” Stromy rzut dłużej leci, ale ma mniejszą prędkość poziomą; powyżej 45° tracisz więcej, niż zyskujesz.",
      },
      {
        en: "\"The ball slows down horizontally during flight.\" Without air resistance $v_x$ is constant; only $v_y$ changes.",
        pl: "„Piłka zwalnia w poziomie w trakcie lotu.” Bez oporu powietrza $v_x$ jest stałe; zmienia się tylko $v_y$.",
      },
      {
        en: "\"45° is always optimal.\" Only on flat ground without air resistance. Launching from a height or with drag, the best angle is lower.",
        pl: "„45° jest zawsze najlepsze.” Tylko na płaskim terenie i bez oporu powietrza. Przy rzucie z wysokości lub z oporem optymalny kąt jest mniejszy.",
      },
    ],
    check: {
      question: {
        en: "A ball is thrown at $v_0 = 20$ m/s with $g = 9.81$ m/s². What is the largest possible range (in metres)?",
        pl: "Piłkę rzucono z prędkością $v_0 = 20$ m/s przy $g = 9.81$ m/s². Jaki jest największy możliwy zasięg (w metrach)?",
      },
      answerType: "number",
      expected: "20**2/9.81",
      tolerance: 0.05,
      unit: "m",
      hint: { en: "Use $R_{\\max} = v_0^2 / g$.", pl: "Skorzystaj z $R_{\\max} = v_0^2 / g$." },
    },
    summary: {
      en: "Range $R = v_0^2 \\sin 2\\alpha / g$ is a trade-off between time in the air and horizontal speed. It peaks when $\\sin 2\\alpha = 1$, i.e. at $45°$, giving $R_{\\max} = v_0^2/g$.",
      pl: "Zasięg $R = v_0^2 \\sin 2\\alpha / g$ to kompromis między czasem lotu a prędkością poziomą. Jest największy, gdy $\\sin 2\\alpha = 1$, czyli przy $45°$, i wynosi $R_{\\max} = v_0^2/g$.",
    },
  },
};
