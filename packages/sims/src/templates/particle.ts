import { check, control, predict, step, template, text } from "./shared.js";

export const codeParticleTemplate = template(
  "code-particle", text("A particle with constant speed", "Cząstka o stałej szybkości"),
  text("Use the code sandbox SDK to draw motion and report kinetic energy.", "Użyj interfejsu piaskownicy do narysowania ruchu i obliczenia energii kinetycznej."),
  ["mechanics", "energy", "code"], ["speed"], {
    subject: "physics", level: "basic",
    hook: text("Watch a bead glide along a frictionless rail. If it keeps the same pace, what happens to its energy as it moves?", "Obserwuj koralik sunący po szynie bez tarcia. Co dzieje się z jego energią podczas ruchu ze stałą szybkością?"),
    prediction: predict(text("What happens to the bead's kinetic energy as it slides at constant speed?", "Co dzieje się z energią kinetyczną koralika podczas ruchu ze stałą szybkością?"),
      text("It stays constant", "Pozostaje stała"), text("It increases with distance", "Rośnie wraz z przebytą drogą")),
    visual: {
      kind: "code", library: "vanilla", params: { speed: 2, mass: 2 },
      controls: [control("speed", text("Speed", "Szybkość"), 0, 4, 0.1, "m/s")],
      strings: { energy: text("Kinetic energy", "Energia kinetyczna") },
      elementIds: ["rail", "bead", "energy"],
      equations: [
        { latex: String.raw`x=vt`, description: text("Uniform motion", "Ruch jednostajny") },
        { latex: String.raw`E_k=\tfrac12mv^2`, description: text("Kinetic energy", "Energia kinetyczna") },
      ],
      sanityMetrics: [{ name: "energy", label: text("Kinetic energy", "Energia kinetyczna"), unit: "J", conserved: true }],
      source: `
const canvas = document.createElement("canvas");
canvas.width = 480;
canvas.height = 140;
document.body.append(canvas);
const ctx = canvas.getContext("2d");
let time = 0;
let highlighted = [];
function draw() {
  const speed = chalk.slider("speed", 0, 4);
  const energy = chalk.param("mass") * speed ** 2 / 2;
  const x = 28 + 50 * speed * time;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = highlighted.includes("rail") ? "#2a69ac" : "#6b7280";
  ctx.beginPath();
  ctx.moveTo(20, 86);
  ctx.lineTo(460, 86);
  ctx.stroke();
  ctx.fillStyle = highlighted.includes("bead") ? "#b45309" : "#2a69ac";
  ctx.beginPath();
  ctx.arc(x, 76, 10, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = highlighted.includes("energy") ? "#b45309" : "#334155";
  ctx.font = "16px sans-serif";
  ctx.fillText(chalk.t("energy") + " = " + chalk.format(energy, 2) + " J", 20, 115);
  chalk.report("energy", energy);
}
chalk.onParams(draw);
chalk.onHighlight((ids) => { highlighted = ids; draw(); });
chalk.onStep((_index, state) => { time = Math.min(2, Math.max(0, state?.time ?? 0)); draw(); });
draw();`,
    },
    steps: [
      step(text("The bead covers equal distances in equal times. Each step in the demonstration advances the clock.", "Koralik pokonuje równe drogi w równych odstępach czasu. Każdy krok demonstracji przesuwa zegar."),
        String.raw`x=vt`, ["rail", "bead"], { time: 0 }),
      step(text("At the next instant the bead has moved. Its kinetic energy is determined by mass and speed.", "W następnej chwili koralik zmienia położenie. Jego energię kinetyczną wyznaczają masa i szybkość."),
        String.raw`E_k=\tfrac12mv^2`, ["bead", "energy"], { time: 1 }),
      step(text("Set a new speed twice as large. The new motion has four times the kinetic energy.", "Ustaw dwa razy większą szybkość. Energia kinetyczna w nowym ruchu jest czterokrotnie większa."),
        String.raw`E_k(2v)=4E_k(v)`, ["energy"], { time: 2, params: { speed: 4 } }),
    ],
    misconceptions: [text("A bead can gain distance without gaining kinetic energy when its speed stays constant.", "Koralik może przebywać coraz dłuższą drogę przy stałej energii kinetycznej, jeśli jego szybkość się nie zmienia.")],
    check: check(text("What is the kinetic energy of a 2 kg bead moving at 2 m/s?", "Jaką energię kinetyczną ma koralik o masie 2 kg poruszający się z szybkością 2 m/s?"), "4", "J"),
    summary: text("At constant speed kinetic energy stays fixed. Comparing two speeds, the energy changes with the square of the speed.", "Przy stałej szybkości energia kinetyczna się nie zmienia. Porównując dwa ruchy, energia zależy od kwadratu szybkości."),
  },
);
