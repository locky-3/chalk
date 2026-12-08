import { check, control, predict, step, template, text, viewport } from "./shared.js";

export const pendulumTemplate = template(
  "nonlinear-pendulum", text("The nonlinear pendulum", "Wahadło nieliniowe"),
  text("Compare gravity and energy as a pendulum swings through large angles.", "Porównaj działanie grawitacji i energię wahadła przy dużych wychyleniach."),
  ["mechanics", "pendulum", "ode"], ["theta0", "L"], {
    subject: "physics", level: "extended",
    hook: text("Pull a swing back until its ropes are nearly horizontal. Where will the rider be moving fastest?", "Odciągnij huśtawkę tak daleko, by jej liny były prawie poziome. Gdzie osoba na huśtawce będzie poruszać się najszybciej?"),
    prediction: predict(text("Where is the bob fastest after release?", "Gdzie ciężarek porusza się najszybciej po puszczeniu?"),
      text("At the bottom", "W najniższym położeniu"), text("Halfway down", "W połowie drogi w dół")),
    visual: {
      kind: "ode", state: [{ name: "theta", initial: "theta0" }, { name: "omega", initial: 0 }],
      derivatives: { theta: "omega", omega: "-g/L*sin(theta)" },
      params: { theta0: Math.PI / 3, L: 1, g: 9.81 },
      controls: [control("theta0", text("Release angle", "Kąt początkowy"), 0.1, 2.4, 0.01, "rad"),
        control("L", text("Length", "Długość wahadła"), 0.5, 1.5, 0.05, "m")],
      integrator: { method: "rk45", rtol: 1e-8 }, tMax: 8,
      derived: { x: "L*sin(theta)", y: "-L*cos(theta)" },
      metrics: [{ name: "energy", expr: "0.5*(L*omega)^2+g*(L+y)", conserved: true }],
      events: [{ id: "bottom", when: "theta < 0", action: "stop" }],
      scene: {
        viewport: viewport(-1.7, 1.7, -1.7, 1.3),
        primitives: [
          { id: "rod", type: "line", x1: "0", y1: "0", x2: "x", y2: "y", color: "muted" },
          { id: "bob", type: "circle", x: "x", y: "y", r: "0.09", fill: true, color: "primary" },
          { id: "speed", type: "vector", x: "x", y: "y", dx: "L*omega*cos(theta)", dy: "L*omega*sin(theta)", scale: 0.15, color: "accent" },
        ],
      },
    },
    steps: [
      step(text("Gravity accelerates the bob along the arc. The sine gives the tangential component at any angle.", "Grawitacja rozpędza ciężarek wzdłuż łuku. Sinus wyznacza składową styczną przy dowolnym kącie."),
        String.raw`\ddot\theta=-\frac{g}{L}\sin\theta`, ["rod", "bob"], { time: 0, playing: false }),
      step(text("Measure height from the lowest point. During the descent, the loss of potential energy equals the gain in kinetic energy.", "Mierz wysokość od najniższego położenia. Podczas opadania ubytek energii potencjalnej jest równy przyrostowi energii kinetycznej."),
        String.raw`\tfrac12v^2+gL(1-\cos\theta)=gL(1-\cos\theta_0)`, ["bob"], { playing: true }),
      step(text("At the bottom, the energy is entirely kinetic and the speed reaches its maximum.", "W najniższym położeniu cała energia jest kinetyczna, a szybkość osiąga maksimum."),
        String.raw`v_{\max}=\sqrt{2gL(1-\cos\theta_0)}`, ["speed"]),
    ],
    misconceptions: [text("The small-angle approximation loses accuracy when the swing starts far from the vertical.", "Przybliżenie małych kątów traci dokładność przy dużym wychyleniu początkowym.")],
    check: check(text("Find the speed at the bottom for a 1 m pendulum released from 60° with gravity 9.81 m/s².", "Oblicz szybkość w najniższym położeniu dla wahadła o długości 1 m, puszczonego z 60°, przy przyspieszeniu ziemskim 9,81 m/s²."), "sqrt(9.81)", "m/s"),
    summary: text("The bob is fastest at the bottom, where it has lost the most gravitational potential energy.", "Ciężarek jest najszybszy w najniższym położeniu, gdzie ubytek energii potencjalnej grawitacji jest największy."),
  },
);

export const dampedSpringTemplate = template(
  "damped-spring", text("A spring with damping", "Drgania tłumione na sprężynie"),
  text("Track the displacement and energy of a mass in an underdamped oscillator.", "Śledź wychylenie i energię masy w oscylatorze o słabym tłumieniu."),
  ["mechanics", "oscillation", "ode"], ["b", "k"], {
    subject: "physics", level: "extended",
    hook: text("A door closer softens the motion of a swinging door. Imagine attaching a similar damper to a spring.", "Samozamykacz łagodzi ruch skrzydła drzwi. Wyobraź sobie podobny tłumik połączony ze sprężyną."),
    prediction: predict(text("What happens to successive peaks as the damper dissipates energy?", "Co dzieje się z kolejnymi maksimami wychylenia, gdy tłumik rozprasza energię?"),
      text("They get smaller", "Maleją"), text("They stay the same height", "Pozostają na tej samej wysokości")),
    visual: {
      kind: "ode", state: [{ name: "x", initial: 1 }, { name: "v", initial: 0 }],
      derivatives: { x: "v", v: "-k*x-b*v" }, params: { k: 4, b: 1 },
      controls: [control("b", text("Damping", "Współczynnik tłumienia"), 0, 2, 0.05, "kg/s"),
        control("k", text("Spring stiffness", "Sztywność sprężyny"), 3, 8, 0.1, "N/m")],
      tMax: 8, integrator: { method: "rk45", rtol: 1e-8 },
      metrics: [{ name: "energy", expr: "(k*x^2+v^2)/2" }],
      scene: {
        viewport: viewport(-2.2, 1.5, -1, 1),
        primitives: [
          { id: "spring", type: "spring", x1: "-2", y1: "0", x2: "x", y2: "0", color: "muted" },
          { id: "mass", type: "rect", x: "x", y: "0", width: "0.3", height: "0.3", fill: true, color: "primary" },
          { id: "damping", type: "vector", x: "x", y: "0.3", dx: "-b*v", dy: "0", scale: 0.3, color: "accent" },
          { id: "plots", type: "plotVsTime", series: [
            { id: "position", expr: "x", label: text("Displacement", "Wychylenie") },
            { id: "energyPlot", expr: "energy", label: text("Energy", "Energia") },
          ] },
        ],
      },
    },
    steps: [
      step(text("The stretched spring pulls the mass toward equilibrium.", "Rozciągnięta sprężyna ciągnie masę w stronę położenia równowagi."),
        String.raw`F_s=-kx`, ["spring", "mass"], { time: 0, playing: false }),
      step(text("The damper exerts a force opposite to the velocity, so it does negative work during motion.", "Siła tłumienia jest skierowana przeciwnie do prędkości, więc podczas ruchu wykonuje pracę ujemną."),
        String.raw`F_d=-bv,\qquad \frac{dE}{dt}=-bv^2`, ["damping", "energyPlot"], { playing: true }),
      step(text("In the underdamped case, the displacement oscillates inside an exponentially shrinking envelope.", "Przy słabym tłumieniu wychylenie oscyluje wewnątrz wykładniczo malejącej obwiedni."),
        String.raw`\omega_d=\sqrt{k/m-(b/2m)^2},\qquad T_d=2\pi/\omega_d`, ["position"]),
    ],
    misconceptions: [text("Damping can reduce the energy while the mass still overshoots equilibrium.", "Tłumienie może zmniejszać energię, choć masa wciąż przechodzi przez położenie równowagi.")],
    check: check(text("What is the damped period for a mass of 1 kg, spring stiffness 4 N/m and damping 1 kg/s?", "Ile wynosi okres drgań tłumionych dla masy 1 kg, sztywności sprężyny 4 N/m i współczynnika tłumienia 1 kg/s?"), "4*pi/sqrt(15)", "s"),
    summary: text("A weak damper removes energy each cycle and makes the period longer than that of the undamped oscillator.", "Słabe tłumienie odbiera energię w każdym cyklu i wydłuża okres względem oscylatora bez tłumienia."),
  },
);

export const inclineTemplate = template(
  "incline-with-friction", text("Sliding down an incline", "Poślizg na równi pochyłej"),
  text("Resolve gravity along a ramp and quantify the effect of kinetic friction.", "Rozłóż siłę ciężkości na składowe i oblicz wpływ tarcia kinetycznego."),
  ["mechanics", "friction", "ode"], ["alpha", "mu"], {
    subject: "physics", level: "extended",
    hook: text("A crate is already sliding down a ramp. The ramp has a rough mat on it. How will the mat change the motion?", "Skrzynia już zsuwa się po rampie pokrytej szorstką matą. Jak mata wpłynie na jej ruch?"),
    prediction: predict(text("Compared with a smooth ramp at the same angle, how does the mat affect the downhill acceleration?", "Jak mata zmienia przyspieszenie w dół w porównaniu z gładką rampą o tym samym nachyleniu?"),
      text("It decreases", "Zmniejsza je"), text("It increases", "Zwiększa je")),
    visual: {
      kind: "ode", state: [{ name: "s", initial: 0 }, { name: "v", initial: 0.5 }],
      derivatives: { s: "v", v: "acc" },
      params: { alpha: 30, mu: 0.2, g: 9.81 },
      controls: [control("alpha", text("Ramp angle", "Kąt nachylenia równi"), 25, 45, 1, "°"),
        control("mu", text("Kinetic friction coefficient", "Współczynnik tarcia kinetycznego"), 0, 0.45, 0.01)],
      derived: { rad: "alpha*pi/180", acc: "g*(sin(rad)-mu*cos(rad))", x: "s*cos(rad)", y: "(6-s)*sin(rad)" },
      events: [{ id: "finish", when: "s >= 6", action: "stop" }], tMax: 10,
      scene: {
        viewport: viewport(-1, 7, -1, 5),
        primitives: [
          { id: "ramp", type: "polygon", points: [["0", "0"], ["6*cos(rad)", "0"], ["0", "6*sin(rad)"]], color: "muted" },
          { id: "crate", type: "rect", x: "x+0.18*sin(rad)", y: "y+0.18*cos(rad)", width: "0.36", height: "0.36", angle: "-rad", fill: true, color: "primary" },
          { id: "downhill", type: "vector", x: "x", y: "y", dx: "g*sin(rad)*cos(rad)", dy: "-g*sin(rad)^2", scale: 0.16, color: "info" },
          { id: "friction", type: "vector", x: "x", y: "y", dx: "-mu*g*cos(rad)^2", dy: "mu*g*cos(rad)*sin(rad)", scale: 0.3, color: "accent" },
        ],
      },
    },
    steps: [
      step(text("Choose the downhill direction as positive. Along the ramp, only the tangential component of gravity pulls the crate downhill.", "Przyjmij zwrot w dół równi za dodatni. Za zsuwanie skrzyni w dół odpowiada składowa siły ciężkości równoległa do równi."),
        String.raw`F_{g,\parallel}=mg\sin\alpha`, ["ramp", "downhill"], { time: 0, playing: false }),
      step(text("The crate slides downhill, so kinetic friction points uphill. Its magnitude is proportional to the normal force.", "Skrzynia zsuwa się w dół, więc tarcie kinetyczne działa w górę równi. Jego wartość jest proporcjonalna do siły nacisku."),
        String.raw`F_k=\mu_k mg\cos\alpha`, ["friction", "crate"]),
      step(text("Subtract the uphill force from the downhill force and divide by mass.", "Od siły skierowanej w dół odejmij wartość siły skierowanej w górę równi, a wynik podziel przez masę."),
        String.raw`a=g(\sin\alpha-\mu_k\cos\alpha)`, ["downhill", "friction"], { playing: true }),
    ],
    misconceptions: [text("The normal force on a ramp balances only the component of weight perpendicular to the surface.", "Siła reakcji podłoża na równi równoważy tylko składową ciężaru prostopadłą do powierzchni.")],
    check: check(text("Find the acceleration at 30° with a kinetic friction coefficient of 0.2 and gravity 9.81 m/s².", "Oblicz przyspieszenie przy nachyleniu 30°, współczynniku tarcia kinetycznego 0,2 i przyspieszeniu ziemskim 9,81 m/s²."), "9.81*(1/2-0.2*sqrt(3)/2)", "m/s²"),
    summary: text("The crate's downhill acceleration comes from the component of gravity along the ramp, reduced by kinetic friction.", "Przyspieszenie skrzyni w dół równi obliczamy, dzieląc różnicę między składową siły ciężkości wzdłuż równi a siłą tarcia kinetycznego przez masę."),
  },
);

export const rcCircuitTemplate = template(
  "rc-discharge", text("Discharging a capacitor", "Rozładowanie kondensatora"),
  text("Use an RC circuit to explore exponential decay and time constants.", "Zbadaj zanik wykładniczy i stałą czasową w obwodzie RC."),
  ["electricity", "exponential", "ode"], ["R", "C"], {
    subject: "physics", level: "extended",
    hook: text("Connect a charged capacitor to a resistor. Watch the voltage fall quickly at first and then creep toward zero.", "Podłącz naładowany kondensator do rezystora. Napięcie najpierw opada szybko, a potem powoli zbliża się do zera."),
    prediction: predict(text("If you double the resistance, how will the discharge change?", "Jak zmieni się rozładowanie po podwojeniu rezystancji?"),
      text("It will slow down", "Zwolni"), text("It will speed up", "Przyspieszy")),
    visual: {
      kind: "ode", state: [{ name: "V", initial: "V0" }], derivatives: { V: "-V/(R*C)" },
      derived: { I: "V/R", tauRC: "R*C" },
      params: { V0: 6, R: 2, C: 0.5 }, tMax: "4*R*C", integrator: { method: "rk45", rtol: 1e-8 },
      controls: [control("R", text("Resistance", "Rezystancja"), 1, 4, 0.1, "Ω"),
        control("C", text("Capacitance", "Pojemność elektryczna"), 0.1, 1, 0.05, "F")],
      scene: {
        viewport: viewport(-1, 1, -0.5, 6.5),
        primitives: [
          { id: "voltage", type: "rect", x: "-0.4", y: "V/2", width: "0.4", height: "V", color: "primary", fill: true, label: text("Voltage (V)", "Napięcie (V)") },
          { id: "current", type: "vector", x: "0.4", y: "0.2", dx: "0", dy: "I", color: "accent", label: text("Current (A)", "Natężenie prądu (A)") },
          { id: "decay", type: "plotVsTime", series: [{ id: "voltageCurve", expr: "V", label: text("Capacitor voltage", "Napięcie na kondensatorze") }] },
        ],
      },
    },
    steps: [
      step(text("A larger capacitor voltage drives a larger current through the resistor.", "Większe napięcie na kondensatorze wywołuje większe natężenie prądu płynącego przez rezystor."),
        String.raw`I=\frac VR`, ["voltage", "current"], { time: 0, playing: false }),
      step(text("As charge leaves the capacitor, voltage and current both shrink. That keeps slowing the discharge.", "Gdy kondensator traci ładunek, maleją napięcie i natężenie prądu. Rozładowanie stopniowo zwalnia."),
        String.raw`C\frac{dV}{dt}=-I=-\frac VR`, ["current", "voltageCurve"], { playing: true }),
      step(text("After one time constant, about 37 percent of the initial voltage remains.", "Po upływie jednej stałej czasowej pozostaje około 37 procent napięcia początkowego."),
        String.raw`V(RC)=V_0e^{-1}`, ["voltageCurve"], { time: 1, playing: false }),
    ],
    misconceptions: [text("The capacitor loses the same fraction of its voltage over each time constant. The number of volts lost keeps decreasing.", "W każdym przedziale równym stałej czasowej kondensator traci taką samą część aktualnego napięcia. Spadek wyrażony w woltach jest coraz mniejszy.")],
    check: check(text("What voltage remains after 1 s from 6 V when R = 2 Ω and C = 0.5 F?", "Jakie napięcie pozostaje po 1 s z początkowych 6 V, gdy R = 2 Ω, a C = 0,5 F?"), "6/exp(1)", "V"),
    summary: text("The product RC sets the timescale for exponential discharge.", "Iloczyn RC wyznacza skalę czasową rozładowania wykładniczego."),
  },
);

export const collisionTemplate = template(
  "elastic-collision", text("An elastic head-on collision", "Centralne zderzenie sprężyste"),
  text("Use two equal masses to compare momentum and energy before and after impact.", "Porównaj pęd i energię dwóch jednakowych mas przed zderzeniem i po nim."),
  ["mechanics", "momentum", "world"], ["u"], {
    subject: "physics", level: "extended",
    hook: text("Roll a marble straight toward an identical marble at rest. Watch where the motion goes after they touch.", "Potocz kulkę prosto w stronę identycznej, nieruchomej kulki. Przyjrzyj się ich ruchowi po zetknięciu."),
    prediction: predict(text("What happens after an ideal head-on elastic collision?", "Co dzieje się po idealnym centralnym zderzeniu sprężystym?"),
      text("The first marble stops and the second moves away", "Pierwsza kulka się zatrzymuje, a druga odjeżdża"),
      text("The marbles stick and travel together", "Kulki się łączą i poruszają razem")),
    visual: {
      kind: "world", gravity: { x: 0, y: 0 }, tMax: 2, params: { u: 2 },
      controls: [control("u", text("Incoming speed", "Szybkość przed zderzeniem"), 1.5, 2.5, 0.05, "m/s")],
      bodies: [
        { id: "a", type: "dynamic", shape: { type: "ball", r: 0.3 }, x: -1, y: 0, vx: "u", mass: 1, restitution: 1, friction: 0, color: "primary" },
        { id: "b", type: "dynamic", shape: { type: "ball", r: 0.3 }, x: 1, y: 0, mass: 1, restitution: 1, friction: 0, color: "accent" },
      ],
      metrics: [{ name: "momentum", expr: "a_vx+b_vx", conserved: true }, { name: "kinetic", expr: "(a_vx^2+b_vx^2)/2", conserved: true }],
      scene: {
        viewport: viewport(-2, 6, -1, 1), primitives: [
          { id: "aVelocity", type: "vector", x: "a_x", y: "a_y", dx: "a_vx", dy: "0", scale: 0.4, color: "primary" },
          { id: "bVelocity", type: "vector", x: "b_x", y: "b_y", dx: "b_vx", dy: "0", scale: 0.4, color: "accent" },
        ],
      },
    },
    steps: [
      step(text("The incoming marble carries all the momentum initially. With no external horizontal impulse, the total stays fixed.", "Początkowo cały pęd ma nadlatująca kulka. Bez poziomego impulsu sił zewnętrznych pęd całkowity jest stały."),
        String.raw`u=v_a+v_b`, ["a", "aVelocity"], { time: 0, playing: false }),
      step(text("The elastic collision also preserves kinetic energy. With equal masses, the common mass cancels on both sides.", "Zderzenie sprężyste zachowuje też energię kinetyczną. Przy jednakowych masach wspólna masa skraca się po obu stronach równania."),
        String.raw`u^2=v_a^2+v_b^2`, ["a", "b"], { playing: true }),
      step(text("The marbles separate with the second carrying the incoming speed. The first is left at rest.", "Po rozdzieleniu druga kulka porusza się z początkową szybkością pierwszej, a pierwsza pozostaje w spoczynku."),
        String.raw`v_a=0,\qquad v_b=u`, ["aVelocity", "bVelocity"], { time: 1.5, playing: false }),
    ],
    misconceptions: [text("Momentum is conserved in a sticking collision too. Kinetic energy distinguishes a perfectly elastic collision.", "Pęd zachowuje się także wtedy, gdy ciała po zderzeniu się złączą. Zderzenie doskonale sprężyste wyróżnia zachowanie energii kinetycznej.")],
    check: check(text("An identical marble arrives at 2 m/s. What is the initially stationary marble's speed after the elastic head-on collision?", "Identyczna kulka nadlatuje z szybkością 2 m/s. Jaką szybkość ma po centralnym zderzeniu sprężystym kulka, która wcześniej spoczywała?"), "2", "m/s"),
    summary: text("Equal masses exchange velocities in a head-on elastic collision.", "W centralnym zderzeniu sprężystym ciała o równych masach wymieniają się prędkościami."),
  },
);
