import { check, control, predict, step, template, text, viewport } from "./shared.js";

export const waveTemplate = template(
  "wave-superposition", text("When two waves add", "Superpozycja dwóch fal"),
  text("Animate two counter-propagating waves and their standing-wave sum.", "Zobacz dwie fale biegnące w przeciwnych kierunkach i ich sumę tworzącą falę stojącą."),
  ["waves", "superposition", "math"], ["A", "t"], {
    subject: "physics", level: "extended",
    hook: text("Shake a rope and watch its reflection return. Sometimes the rope looks almost flat even though both waves are present.", "Porusz końcem liny i obserwuj powracającą falę odbitą. Czasem lina wygląda na płaską, choć nakładają się na niej dwie fale."),
    prediction: predict(text("What happens when a crest meets an equally deep trough?", "Co się stanie, gdy grzbiet fali spotka się z doliną o tej samej głębokości?"),
      text("Their displacements cancel", "Ich wychylenia się znoszą"), text("They make a taller crest", "Tworzą wyższy grzbiet")),
    visual: {
      kind: "math", dimension: "2d", viewport: viewport(-Math.PI, Math.PI, -4.1, 4.1), params: { A: 1, t: 0 },
      controls: [control("A", text("Wave amplitude", "Amplituda fali"), 0.1, 2, 0.05)],
      animate: { param: "t", from: 0, to: 2 * Math.PI, duration: 2 * Math.PI, loop: true },
      primitives: [
        { id: "rightWave", type: "function", expr: "A*sin(x-t)", color: "info", label: text("Right-moving wave", "Fala biegnąca w prawo") },
        { id: "leftWave", type: "function", expr: "A*sin(x+t)", color: "accent", label: text("Left-moving wave", "Fala biegnąca w lewo") },
        { id: "sum", type: "function", expr: "2*A*sin(x)*cos(t)", color: "primary", label: text("Sum", "Suma") },
        { id: "node", type: "point", x: "0", y: "0", color: "muted", label: text("Node", "Węzeł") },
      ],
    },
    steps: [
      step(text("The two waves have the same shape. Their phase terms carry the crests in opposite directions.", "Obie fale mają ten sam kształt. Ich fazy zmieniają się tak, że grzbiety biegną w przeciwnych kierunkach."),
        String.raw`y_1=A\sin(x-t),\quad y_2=A\sin(x+t)`, ["rightWave", "leftWave"], { playing: true }),
      step(text("Add the two displacements at each position. The result is a standing wave.", "Dodaj oba wychylenia w każdym punkcie. Wynikiem jest fala stojąca."),
        String.raw`y_1+y_2=2A\sin x\cos t`, ["sum", "rightWave", "leftWave"]),
      step(text("The node at the centre stays still. At a quarter period, the entire sum passes through zero at once.", "Środkowy węzeł pozostaje nieruchomy. Po ćwierci okresu suma wychyleń znika jednocześnie w każdym punkcie."),
        String.raw`y(0,t)=0,\qquad y(x,\pi/2)=0`, ["node", "sum"], { time: Math.PI / 2, playing: false }),
    ],
    misconceptions: [text("The component waves keep travelling through a moment of cancellation and reappear in the sum as their phases change.", "Fale składowe biegną dalej podczas chwilowego wygaszenia. Gdy ich fazy się zmienią, suma wychyleń znowu staje się widoczna.")],
    check: check(text("What is the sum at x = π/2 and t = π/2 when each component has amplitude 1?", "Ile wynosi suma wychyleń w punkcie x = π/2 w chwili t = π/2, gdy amplituda każdej fali wynosi 1?"), "0"),
    summary: text("Superposition adds displacements point by point. Equal counter-propagating waves can form a standing wave with fixed nodes.", "Zasada superpozycji każe dodawać wychylenia punkt po punkcie. Jednakowe fale biegnące w przeciwnych kierunkach mogą utworzyć falę stojącą z nieruchomymi węzłami."),
  },
);

export const derivativeTemplate = template(
  "derivative-as-tangent", text("A secant approaches a tangent", "Od siecznej do stycznej"),
  text("Compare the slope of a secant on a parabola with the derivative at one point.", "Porównaj nachylenie siecznej paraboli z pochodną w jednym punkcie."),
  ["calculus", "derivative", "math"], ["a", "h"], {
    subject: "math", level: "extended",
    hook: text("A road bends uphill. Two points tell you the average steepness between them. How could you estimate the steepness right where you stand?", "Droga zakręca pod górę. Dwa punkty wyznaczają jej średnie nachylenie na odcinku. Jak oszacować nachylenie dokładnie tam, gdzie stoisz?"),
    prediction: predict(text("As the second point approaches the first, what will the secant slope approach?", "Do czego dąży nachylenie siecznej, gdy drugi punkt zbliża się do pierwszego?"),
      text("The slope of the tangent", "Do nachylenia stycznej"), text("The height of the first point", "Do wysokości pierwszego punktu")),
    visual: {
      kind: "math", dimension: "2d", viewport: viewport(-1, 4.5, -2, 20), params: { a: 2, h: 1 },
      controls: [control("a", text("Anchor position", "Współrzędna pierwszego punktu"), 0, 3, 0.05),
        control("h", text("Horizontal separation", "Odległość w poziomie"), 0.01, 1, 0.01)],
      derived: { m: "slope(curve,a)" },
      primitives: [
        { id: "curve", type: "function", expr: "x^2", color: "primary" },
        { id: "anchor", type: "point", x: "a", y: "a^2", drag: { xParam: "a" }, color: "primary" },
        { id: "other", type: "point", x: "a+h", y: "(a+h)^2", color: "accent" },
        { id: "secant", type: "secant", of: "curve", a: "a", b: "a+h", color: "accent" },
        { id: "tangent", type: "tangent", of: "curve", at: "a", length: 10, color: "success" },
      ],
    },
    steps: [
      step(text("The secant connects two points on the parabola. Divide the rise by the horizontal separation.", "Sieczna łączy dwa punkty paraboli. Podziel różnicę wysokości przez odległość poziomą."),
        String.raw`m_{\mathrm{sec}}=\frac{(a+h)^2-a^2}{h}`, ["anchor", "other", "secant"], { params: { h: 1 } }),
      step(text("Expand and cancel the common factor while the points are still distinct.", "Rozwiń kwadrat i skróć wspólny czynnik, póki punkty są różne."),
        String.raw`m_{\mathrm{sec}}=2a+h\quad(h\ne0)`, ["secant"], { params: { h: 0.1 } }),
      step(text("Bring the second point close. The limiting slope is the derivative and determines the tangent.", "Przysuń drugi punkt. Granica nachylenia siecznej to pochodna wyznaczająca nachylenie stycznej."),
        String.raw`f'(a)=\lim_{h\to 0}(2a+h)=2a`, ["tangent", "secant"], { params: { h: 0.01 } }),
    ],
    misconceptions: [text("The limiting slope can exist even though the original quotient is undefined when the two points coincide.", "Granica nachylenia może istnieć, mimo że pierwotny iloraz jest nieokreślony, gdy oba punkty się pokrywają.")],
    check: check(text("What is the tangent slope of y = x² at x = 3?", "Jakie jest nachylenie stycznej do wykresu y = x² w punkcie x = 3?"), "6"),
    summary: text("A derivative is the limit of secant slopes as the two points come together.", "Pochodna jest granicą nachyleń siecznych, gdy dwa punkty zbliżają się do siebie."),
  },
);

export const riemannTemplate = template(
  "riemann-integral", text("From rectangles to an integral", "Od prostokątów do całki"),
  text("Compare a left Riemann sum and the exact area under an increasing curve.", "Porównaj lewostronną sumę Riemanna z dokładnym polem pod rosnącą krzywą."),
  ["calculus", "integration", "math"], ["n"], {
    subject: "math", level: "extended",
    hook: text("Imagine estimating a curved patch of paint using rectangular strips. Can you make the leftover gaps smaller?", "Wyobraź sobie, że przybliżasz pole obszaru o krzywym brzegu prostokątnymi paskami. Jak zmniejszyć luki przy krawędzi?"),
    prediction: predict(text("For an increasing curve, what happens when each rectangle uses the height at its left edge?", "Co dzieje się dla rosnącej funkcji, gdy wysokość prostokąta odczytujesz na jego lewym brzegu?"),
      text("The sum underestimates the area", "Suma zaniża pole"), text("The sum overestimates the area", "Suma zawyża pole")),
    visual: {
      kind: "math", dimension: "2d", viewport: viewport(-0.15, 1.28, -0.15, 1.25), params: { n: 4 },
      controls: [control("n", text("Number of rectangles", "Liczba prostokątów"), 1, 60, 1)],
      derived: { exact: "integral(curve,0,1)", estimate: "riemann(curve,0,1,n,left)" },
      primitives: [
        { id: "region", type: "areaUnder", of: "curve", from: "0", to: "1", color: "muted" },
        { id: "rectangles", type: "riemann", of: "curve", from: "0", to: "1", n: "n", rule: "left", color: "accent" },
        { id: "curve", type: "function", expr: "x^2", domain: [0, 1], color: "primary" },
        { id: "areaValue", type: "label", x: "0.37", y: "0.72", value: "exact", digits: 3, text: text("Area = {value}", "Pole = {value}") },
      ],
    },
    steps: [
      step(text("Split the unit interval into equal strips and use the square of the left endpoint as the height.", "Podziel odcinek jednostkowy na równe paski, a za wysokość przyjmij kwadrat lewego końca."),
        String.raw`\Delta x=1/n,\qquad S_n=\sum_{i=0}^{n-1}(i/n)^2\Delta x`, ["rectangles"], { params: { n: 4 } }),
      step(text("The function increases, so each rectangle lies below the curve. Narrower strips shrink the gap.", "Funkcja rośnie, więc każdy prostokąt leży pod wykresem. Węższe paski zmniejszają lukę."),
        String.raw`S_n\le\int_0^1 x^2\,dx`, ["rectangles", "region"], { params: { n: 30 } }),
      step(text("The limit of the sums is the definite integral. Evaluate the antiderivative at both endpoints.", "Granicą sum jest całka oznaczona. Oblicz wartości funkcji pierwotnej na obu końcach przedziału."),
        String.raw`\int_0^1 x^2\,dx=\left[\frac{x^3}{3}\right]_0^1=\frac13`, ["region", "areaValue"]),
    ],
    misconceptions: [text("Each finite sum depends on the sample points. The left and right choices approach the same integral as the strips shrink.", "Każda skończona suma zależy od wybranych punktów. Gdy paski stają się coraz węższe, sumy lewostronne i prawostronne dążą do tej samej całki.")],
    check: check(text("What is the exact area under y = x² from 0 to 1?", "Jakie jest dokładne pole pod wykresem y = x² od 0 do 1?"), "1/3"),
    summary: text("Riemann sums approximate the area with strips. The definite integral gives the limiting area.", "Sumy Riemanna przybliżają pole za pomocą pasków. Całka oznaczona jest granicą tych przybliżeń."),
  },
);

export const unitCircleTemplate = template(
  "unit-circle", text("Trigonometry on the unit circle", "Trygonometria na okręgu jednostkowym"),
  text("Link sine, cosine and tangent to lengths and slopes on a unit circle.", "Powiąż sinus, cosinus i tangens z długościami i nachyleniami na okręgu jednostkowym."),
  ["trigonometry", "unit-circle", "math"], ["angle"], {
    subject: "math", level: "extended",
    hook: text("Turn a clock hand slowly. Its tip moves sideways and upward by different amounts. What do these two coordinates tell you about the angle?", "Powoli obracaj wskazówkę zegara. Jej koniec przesuwa się w bok i w górę o różne odległości. Co obie współrzędne mówią o kącie?"),
    prediction: predict(text("At a 45° angle from the positive horizontal axis, how do the two coordinates compare?", "Jak mają się do siebie współrzędne punktu pod kątem 45° od dodatniej półosi poziomej?"),
      text("They are equal", "Są sobie równe"), text("The horizontal one is twice as large", "Współrzędna pozioma jest dwa razy większa")),
    visual: {
      kind: "math", dimension: "2d", viewport: viewport(-1.3, 1.4, -1.3, 2.8), equalAspect: true,
      params: { angle: Math.PI / 4 }, controls: [control("angle", text("Angle", "Kąt"), 0, 1.2, 0.01, "rad")],
      primitives: [
        { id: "circle", type: "parametric", x: "cos(t)", y: "sin(t)", t: [0, "2*pi"], color: "muted" },
        { id: "p", type: "point", x: "cos(angle)", y: "sin(angle)", color: "primary" },
        { id: "radius", type: "segment", x1: "0", y1: "0", x2: "cos(angle)", y2: "sin(angle)", color: "primary" },
        { id: "cosine", type: "segment", x1: "0", y1: "0", x2: "cos(angle)", y2: "0", color: "info" },
        { id: "sine", type: "segment", x1: "cos(angle)", y1: "0", x2: "cos(angle)", y2: "sin(angle)", color: "accent" },
        { id: "tangentRay", type: "segment", x1: "cos(angle)", y1: "sin(angle)", x2: "1", y2: "tan(angle)", dashed: true },
        { id: "tangentLength", type: "segment", x1: "1", y1: "0", x2: "1", y2: "tan(angle)", color: "success" },
      ],
    },
    steps: [
      step(text("The radius has length one. Its horizontal projection gives cosine and the vertical projection gives sine.", "Promień ma długość jeden. Rzut poziomy daje cosinus, a rzut pionowy daje sinus."),
        String.raw`P=(\cos\phi,\sin\phi)`, ["p", "radius", "cosine", "sine"]),
      step(text("The two projections form the legs of a right triangle. Their squares add up to the square of the radius.", "Oba rzuty tworzą przyprostokątne trójkąta prostokątnego. Suma ich kwadratów jest równa kwadratowi promienia."),
        String.raw`\cos^2\phi+\sin^2\phi=1`, ["circle", "cosine", "sine"]),
      step(text("Extend the radius until it reaches the vertical line through the right edge of the circle. The height there is tangent.", "Przedłuż promień aż do prostej pionowej przechodzącej przez prawy skraj okręgu. Wysokość punktu przecięcia to tangens."),
        String.raw`\tan\phi=\frac{\sin\phi}{\cos\phi}`, ["tangentRay", "tangentLength"], { params: { angle: Math.PI / 4 } }),
    ],
    misconceptions: [text("Sine and cosine stay between −1 and 1. Tangent can grow without bound as the radius approaches vertical.", "Sinus i cosinus mają wartości od −1 do 1. Tangens może rosnąć bez ograniczeń, gdy promień zbliża się do pionu.")],
    check: check(text("What is the tangent of 45°?", "Ile wynosi tangens 45°?"), "1"),
    summary: text("Cosine and sine are coordinates on the unit circle. Tangent is the slope of its radius when the horizontal coordinate is nonzero.", "Cosinus i sinus są współrzędnymi punktu na okręgu jednostkowym. Tangens to nachylenie promienia, gdy współrzędna pozioma jest niezerowa."),
  },
);
