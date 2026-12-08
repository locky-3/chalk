import { lazy, Suspense, type ReactNode } from "react";
import type { Visual } from "@chalk/schema";
import { LockIcon } from "../components/Icons";
import { useUi } from "../lib/ui";
import { SimPanel } from "./SimPanel";
import type { PanelProps, VisualCommand } from "./types";

const MathPanel = lazy(() => import("./math/MathPanel"));
const AlgorithmPanel = lazy(() => import("./algorithm/AlgorithmPanel"));
const CodePanel = lazy(() => import("./code/CodePanel"));

interface Props {
  visual: Visual;
  locked: boolean;
  highlights: readonly string[];
  command: VisualCommand | null;
  preview: boolean;
}

/** The right-hand pane: picks a renderer by `visual.kind` and gates it behind the prediction lock. */
export default function VisualPanel({ visual, locked, highlights, command, preview }: Props) {
  const ui = useUi();
  let body: ReactNode;
  switch (visual.kind) {
    case "ode":
    case "world":
      body = <SimPanel visual={visual} locked={locked} highlights={highlights} command={command} preview={preview} />;
      break;
    case "math":
      body = <MathPanel {...({ visual, locked, highlights, command, preview } satisfies PanelProps<typeof visual>)} />;
      break;
    case "algorithm":
      body = <AlgorithmPanel {...({ visual, locked, highlights, command, preview } satisfies PanelProps<typeof visual>)} />;
      break;
    case "code":
      body = <CodePanel {...({ visual, locked, highlights, command, preview } satisfies PanelProps<typeof visual>)} />;
      break;
    default:
      body = <p className="viz-error">{ui.tr("viz.unsupported")}</p>;
  }
  return (
    <div className={`visual-panel kind-${visual.kind}`} data-locked={locked} data-kind={visual.kind}>
      <div className="visual-body" inert={locked} aria-hidden={locked || undefined}>
        <Suspense fallback={<div className="visual-loading"><div className="spinner" />{ui.tr("viz.loading")}</div>}>{body}</Suspense>
      </div>
      {locked && (
        <div className="lock-overlay" role="status">
          <div className="lock-card">
            <span className="lock-icon">
              <LockIcon />
            </span>
            <p>{ui.tr("prediction.locked")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
