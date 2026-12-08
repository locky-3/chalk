import { useMemo } from "react";
import type { CallTreeNode } from "@chalk/algo";
import type { TraceFrame } from "@chalk/schema";
import { countNodes, layoutTree, type LayoutNode } from "../../lib/layout";
import { formatTraceValue, shortValue } from "../../lib/trace-format";
import { useUi } from "../../lib/ui";
import { NodeLinkSvg } from "./Structures";

export function CallStack({ stack, active }: { stack: TraceFrame[]; active: ReadonlySet<string> }) {
  const ui = useUi();
  if (stack.length === 0) return <p className="muted small">{ui.tr("algo.noCalls")}</p>;
  return (
    <ul className="stack">
      {stack.map((f, i) => {
        const args = Object.entries(f.args ?? {})
          .map(([k, v]) => `${k}=${shortValue(v, ui.locale, 12)}`)
          .join(ui.locale === "pl" ? "; " : ", ");
        return (
          <li key={f.frameId} className={`frame${i === stack.length - 1 ? " is-top" : ""}${active.has(`frame:${f.frameId}`) ? " is-hl" : ""}`} data-frame={f.frameId}>
            <span className="fn">
              {f.func}({args})
            </span>
            <span className="where">{ui.tr("algo.line", { n: f.line })}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function hasRecursion(callTree: CallTreeNode[]): boolean {
  return countNodes(callTree) > 1;
}

export function RecursionTree({ callTree, currentFrame, active }: { callTree: CallTreeNode[]; currentFrame: number | undefined; active: ReadonlySet<string> }) {
  const ui = useUi();
  const layout = useMemo(() => {
    const conv = (n: CallTreeNode): LayoutNode => ({
      id: String(n.frameId),
      label: clip(
        `${n.func}(${Object.values(n.args)
          .map((v) => shortValue(v, ui.locale, 8))
          .join(ui.locale === "pl" ? "; " : ", ")})`,
        22,
      ),
      sub: n.returnValue !== undefined ? `→ ${formatTraceValue(n.returnValue, ui.locale)}` : undefined,
      children: n.children.map(conv),
    });
    const roots = callTree.map(conv);
    const widest = Math.max(40, ...flatten(roots).map((n) => n.label.length * 6.6 + 18));
    return layoutTree(roots, { gapX: widest + 8, gapY: 58 });
  }, [callTree, ui.locale]);
  return <NodeLinkSvg layout={layout} current={currentFrame === undefined ? undefined : String(currentFrame)} activeIds={active} prefix="frame" rects />;
}

function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function flatten(nodes: LayoutNode[]): LayoutNode[] {
  return nodes.flatMap((n) => [n, ...flatten(n.children)]);
}
