import type { Lesson } from "@chalk/schema";
import type { VisualCommand } from "../visuals/types";

export function clampStep(index: number, total: number): number {
  return Math.max(0, Math.min(total - 1, Math.floor(index)));
}

/**
 * Command for showing lesson step `index`: its visualState, plus (in a preview) a pinned time and no playback.
 * The very first command of a lesson starts playback for time-based visuals so the reveal feels alive.
 */
export function commandForStep(
  lesson: Lesson,
  index: number,
  seq: number,
  opts: { preview: boolean; time?: number | undefined; first: boolean; reducedMotion: boolean },
): VisualCommand {
  const vs = lesson.steps[index]?.visualState ?? {};
  const cmd: VisualCommand = { seq };
  if (vs.time !== undefined) cmd.time = vs.time;
  if (vs.params) cmd.params = { ...vs.params };
  if (vs.traceStep !== undefined) cmd.traceStep = vs.traceStep;
  if (vs.playing !== undefined) cmd.playing = vs.playing;
  if (opts.preview) {
    if (opts.time !== undefined) cmd.time = opts.time;
    cmd.playing = false;
    return cmd;
  }
  const timed = lesson.visual.kind === "ode" || lesson.visual.kind === "world" || (lesson.visual.kind === "math" && !!lesson.visual.animate);
  if (opts.first && timed && cmd.playing === undefined && cmd.time === undefined && !opts.reducedMotion) cmd.playing = true;
  return cmd;
}

/** Is the keyboard event aimed at something that wants the arrow keys itself? */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  const tag = el.tagName.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") return true;
  if (el.isContentEditable) return true;
  const role = el.getAttribute?.("role");
  return role === "slider" || role === "textbox" || role === "combobox" || role === "radio";
}
