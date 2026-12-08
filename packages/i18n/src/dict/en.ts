/**
 * English UI dictionary. This is the canonical key set: `pl` must define every key.
 * Placeholders: `{name}`. Keep keys flat and dotted by area.
 */
export const en = {
  "app.name": "Chalk",
  "app.tagline": "Interactive lessons",
  "app.loading": "Loading lesson…",
  "app.waiting": "Waiting for a lesson from your agent…",
  "app.connected": "Connected",
  "app.disconnected": "Disconnected — reconnecting…",
  "app.error": "Something went wrong",

  "header.language": "Language",
  "header.theme": "Theme",
  "header.theme.light": "Light",
  "header.theme.dark": "Dark",
  "header.theme.system": "System",

  "badge.notTranslated": "not translated",
  "badge.level": "Level",
  "badge.subject": "Subject",

  "subject.physics": "Physics",
  "subject.math": "Mathematics",
  "subject.cs": "Computer science",

  "level.basic": "High school",
  "level.extended": "Advanced",
  "level.university": "University",

  "section.hook": "Intuition",
  "section.prediction": "Your prediction",
  "section.explore": "Explore",
  "section.steps": "Step by step",
  "section.misconceptions": "Common misconceptions",
  "section.check": "Check yourself",
  "section.summary": "Summary",

  "prediction.prompt": "Make a guess before you see the simulation.",
  "prediction.placeholder": "Type your guess…",
  "prediction.commit": "Commit my guess",
  "prediction.locked": "The visual unlocks after you commit a guess.",
  "prediction.yourGuess": "Your guess",
  "prediction.correct": "Good intuition!",
  "prediction.incorrect": "Not quite — let's see why.",

  "controls.play": "Play",
  "controls.pause": "Pause",
  "controls.reset": "Reset",
  "controls.restart": "Restart",
  "controls.speed": "Speed",
  "controls.time": "Time",
  "controls.params": "Parameters",
  "controls.resetParams": "Reset parameters",

  "steps.prev": "Previous",
  "steps.next": "Next",
  "steps.counter": "Step {current} of {total}",
  "steps.keyboardHint": "Use ← and → to move between steps",

  "check.placeholder": "Your answer…",
  "check.submit": "Check",
  "check.checking": "Checking…",
  "check.correct": "Correct!",
  "check.incorrect": "Not yet. Try again.",
  "check.hint": "Show a hint",
  "check.verifiedBy": "Verified by SymPy",
  "check.unit": "Unit: {unit}",
  "check.error": "Could not verify the answer: {message}",

  "algo.code": "Code",
  "algo.variables": "Variables",
  "algo.callStack": "Call stack",
  "algo.recursionTree": "Recursion tree",
  "algo.stdout": "Output",
  "algo.step": "Step {current} / {total}",
  "algo.truncated": "Trace truncated after {count} steps",
  "algo.returned": "returned {value}",
  "algo.comparing": "comparing",
  "algo.swapping": "swapping",

  "sim.metrics": "Sanity checks",
  "sim.energy": "Energy",
  "sim.drift": "drift {value}",
  "sim.halted": "Simulation stopped: {reason}",
  "sim.sandboxNotice": "This visual runs custom code in a sandbox.",
  "sim.equations": "Equations used",

  "dev.title": "Example lessons",
  "dev.open": "Open",
} as const;

export type MessageKey = keyof typeof en;
