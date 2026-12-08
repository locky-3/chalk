import type { Visual } from "@chalk/schema";
import type { VisualCommand } from "./types";

export default function VisualPanel(props: { visual: Visual; locked: boolean; highlights: readonly string[]; command: VisualCommand | null; preview: boolean }) {
  return <pre>{props.visual.kind}</pre>;
}
