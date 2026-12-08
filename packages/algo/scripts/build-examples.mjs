import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { programs } from "./example-programs.mjs";

const tracer = fileURLToPath(new URL("../../../python/tracer.py", import.meta.url));
const destination = new URL("../src/examples/", import.meta.url);
mkdirSync(destination, { recursive: true });

for (const [name, { code, structures, notes }] of Object.entries(programs)) {
  const trace = JSON.parse(execFileSync("python3", ["-I", tracer], {
    input: JSON.stringify({ code }),
    encoding: "utf8",
    timeout: 5000,
  }));
  if (trace.error || trace.truncated) {
    throw new Error(`${name} did not finish: ${JSON.stringify(trace.error ?? trace.truncated)}`);
  }

  const lines = code.split("\n");
  const annotations = {};
  for (const [source, en, pl, occurrence] of notes) {
    const matches = lines.flatMap((line, index) => line.trim() === source ? [index + 1] : []);
    if (occurrence === undefined && matches.length !== 1) throw new Error(`${name}: ambiguous line "${source}"`);
    const step = trace.steps.find((s) => s.event === "line" && s.line === matches[occurrence ?? 0]);
    if (!step || annotations[step.i]) throw new Error(`${name}: invalid annotation on "${source}"`);
    annotations[step.i] = { en, pl };
  }
  const visual = { kind: "algorithm", language: "python", code, trace, annotations, structures, playback: "lines" };
  const json = JSON.stringify(visual, (key, value) => key === "steps" ? [] : value, 2);
  // Keep the metadata readable and each complete trace event on a single line.
  const steps = trace.steps.map((step) => "      " + JSON.stringify(step)).join(",\n");
  writeFileSync(new URL(name + ".json", destination), json.replace('"steps": []', `"steps": [\n${steps}\n    ]`) + "\n");
}
