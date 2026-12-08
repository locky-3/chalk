import { useEffect } from "react";
import type { SanityMetric } from "@chalk/schema";
import { useReporter } from "../../lib/reporter-context";
import { previewSetMetrics } from "../../lib/preview";
import { useUi } from "../../lib/ui";

/** "Sanity checks": the engine's conserved/derived quantities and their drift. */
export function Metrics({ declared, values }: { declared: SanityMetric[] | undefined; values: Record<string, number> }) {
  const ui = useUi();
  const reporter = useReporter();
  useEffect(() => {
    previewSetMetrics(values);
  }, [values]);
  void reporter;
  const rows = (declared ?? []).filter((m) => Number.isFinite(values[m.name]));
  if (rows.length === 0) return null;
  return (
    <details className="metrics">
      <summary>{ui.tr("sim.metrics")}</summary>
      <dl>
        {rows.map((m) => {
          const drift = values[`${m.name}_drift`];
          const label = m.label ? ui.pick(m.label).text : m.name;
          return (
            <div className="metric" key={m.name} data-metric={m.name}>
              <dt>{label}</dt>
              <dd>
                {ui.qty(values[m.name]!, m.unit, { digits: 3 })}
                {drift !== undefined && Number.isFinite(drift) && <span className={`drift${m.conserved && drift > (m.tolerance ?? 1e-3) ? " is-bad" : ""}`}> · {ui.tr("sim.drift", { value: ui.num(drift, { digits: 2, scientific: "auto", significant: 2 }) })}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </details>
  );
}
