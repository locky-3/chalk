import { memo, useEffect, useMemo, useRef } from "react";
import { tokenizeLine } from "../../lib/pyhighlight";
import { useUi } from "../../lib/ui";

interface Props {
  code: string;
  currentLine: number;
  /** Lines glowing because the lesson step highlights them (`line:<n>`). */
  highlightLines: ReadonlySet<number>;
  event: string;
  autoScroll: boolean;
}

export const CodePane = memo(function CodePane({ code, currentLine, highlightLines, event, autoScroll }: Props) {
  const ui = useUi();
  const lines = useMemo(() => code.replace(/\n$/, "").split("\n").map((l) => tokenizeLine(l)), [code]);
  const ref = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!autoScroll) return;
    const el = ref.current?.querySelector<HTMLElement>(".is-current");
    const pane = ref.current?.parentElement;
    if (!el || !pane) return;
    const top = el.offsetTop;
    if (top < pane.scrollTop + 8 || top > pane.scrollTop + pane.clientHeight - 40) pane.scrollTo({ top: Math.max(0, top - pane.clientHeight / 3), behavior: "smooth" });
  }, [currentLine, autoScroll]);

  return (
    <section className="algo-pane algo-code-pane" aria-label={ui.tr("algo.code")}>
      <h3 className="panel-title">
        <span>{ui.tr("algo.code")}</span>
        <span className="event-badge" data-event={event}>
          {event === "line" ? "" : `${ui.tr(`algo.event.${event === "call" || event === "return" || event === "exception" ? event : "line"}`)} · `}
          {ui.tr("algo.line", { n: currentLine })}
        </span>
      </h3>
      <div className="code-scroll">
        <pre className="code" ref={ref}>
          {lines.map((tokens, i) => {
            const n = i + 1;
            const cls = `code-line${n === currentLine ? " is-current" : ""}${highlightLines.has(n) ? " is-hl" : ""}`;
            return (
              <div key={n} className={cls} data-line={n} aria-current={n === currentLine ? "step" : undefined}>
                <span className="ln">{n}</span>
                <span className="src">
                  {tokens.length === 0 ? " " : tokens.map((t, k) => (t.cls ? <span key={k} className={`tok-${t.cls}`}>{t.text}</span> : t.text))}
                </span>
              </div>
            );
          })}
        </pre>
      </div>
    </section>
  );
});
