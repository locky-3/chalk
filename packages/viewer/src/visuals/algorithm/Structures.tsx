import { useMemo } from "react";
import type { Structure, TreeNode } from "@chalk/algo";
import type { TraceValue } from "@chalk/schema";
import { hasHighlightedChild, isHighlighted } from "../../lib/highlight";
import { layoutCircle, layoutTree, type LayoutNode } from "../../lib/layout";
import { formatTraceValue } from "../../lib/trace-format";
import { useUi } from "../../lib/ui";

interface Ctx {
  active: ReadonlySet<string>;
  /** Step index: lets "changed" flash animations restart on every step. */
  step: number;
}

function structClass(ctx: Ctx, variable: string): string {
  const id = `var:${variable}`;
  return isHighlighted(ctx.active, id) || hasHighlightedChild(ctx.active, id) ? " is-hl" : "";
}

/** Dispatch on the structure kind. Scalars are rendered together by `ScalarTable`. */
export function StructureView({ s, ctx }: { s: Exclude<Structure, { kind: "scalar" }>; ctx: Ctx }) {
  switch (s.kind) {
    case "array":
      return <ArrayView s={s} ctx={ctx} />;
    case "matrix":
      return <MatrixView s={s} ctx={ctx} />;
    case "hashmap":
      return <HashmapView s={s} ctx={ctx} />;
    case "tree":
      return <TreeView s={s} ctx={ctx} />;
    case "graph":
      return <GraphView s={s} ctx={ctx} />;
    case "linkedList":
      return <ListView s={s} ctx={ctx} />;
  }
}

export function ArrayView({ s, ctx }: { s: Extract<Structure, { kind: "array" }>; ctx: Ctx }) {
  const ui = useUi();
  const byIndex = new Map<number, string[]>();
  for (const p of s.pointers) byIndex.set(p.index, [...(byIndex.get(p.index) ?? []), p.name]);
  const hasCmp = s.compared.length > 0;
  const hasSwap = s.swapped.length > 0;
  return (
    <div className={`struct struct-array${structClass(ctx, s.variable)}`} data-var={s.variable}>
      <div className="struct-name">{s.variable}</div>
      <div className="cells" role="list" aria-label={s.variable}>
        {s.values.length === 0 && <span className="muted small">{ui.tr("algo.empty")}</span>}
        {s.values.map((val, i) => {
          const cls = [
            "cell",
            s.compared.includes(i) ? "is-compared" : "",
            s.swapped.includes(i) ? "is-swapped" : "",
            s.changed.includes(i) ? "is-changed" : "",
            isHighlighted(ctx.active, `var:${s.variable}[${i}]`) ? "is-hl" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <div className="cell-col" key={i} role="listitem">
              {/* key includes the step so that a changed cell re-flashes on every step */}
              <div className={cls} key={s.changed.includes(i) ? `c${ctx.step}` : "n"} data-index={i}>
                {formatTraceValue(val, ui.locale)}
              </div>
              <span className="cell-index">{i}</span>
              <div className="pointers">
                {(byIndex.get(i) ?? []).map((name) => (
                  <span className="pointer" key={name}>
                    {name}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {(hasCmp || hasSwap) && (
        <div className="legend-inline">
          {hasCmp && (
            <span>
              <i style={{ background: "var(--c-info)" }} />
              {ui.tr("algo.comparing")}
            </span>
          )}
          {hasSwap && (
            <span>
              <i style={{ background: "var(--c-accent)" }} />
              {ui.tr("algo.swapping")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function MatrixView({ s, ctx }: { s: Extract<Structure, { kind: "matrix" }>; ctx: Ctx }) {
  const ui = useUi();
  const changed = new Set(s.changed.map(([r, c]) => `${r},${c}`));
  return (
    <div className={`struct${structClass(ctx, s.variable)}`} data-var={s.variable}>
      <div className="struct-name">{s.variable}</div>
      <table className="grid-table">
        <tbody>
          {s.rows.map((row, r) => (
            <tr key={r}>
              {row.map((val, c) => (
                <td key={changed.has(`${r},${c}`) ? `x${ctx.step}-${c}` : c} className={`${changed.has(`${r},${c}`) ? "is-changed" : ""}${isHighlighted(ctx.active, `var:${s.variable}[${r}][${c}]`) ? " is-hl" : ""}`}>
                  {formatTraceValue(val, ui.locale)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HashmapView({ s, ctx }: { s: Extract<Structure, { kind: "hashmap" }>; ctx: Ctx }) {
  const ui = useUi();
  const changed = new Set(s.changedKeys.map((k) => JSON.stringify(k)));
  return (
    <div className={`struct${structClass(ctx, s.variable)}`} data-var={s.variable}>
      <div className="struct-name">{s.variable}</div>
      <table className="kv-table">
        <tbody>
          {s.entries.length === 0 && (
            <tr>
              <td className="muted">{ui.tr("algo.empty")}</td>
            </tr>
          )}
          {s.entries.map(([k, v]) => {
            const key = JSON.stringify(k);
            const ch = changed.has(key);
            return (
              <tr key={ch ? `${key}@${ctx.step}` : key} className={ch ? "is-changed" : ""}>
                <td className="k">{formatTraceValue(k, ui.locale)}</td>
                <td>{formatTraceValue(v, ui.locale)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function treeToLayout(n: TreeNode): LayoutNode {
  return { id: n.id, label: n.label, children: n.children.map(treeToLayout) };
}

export function TreeView({ s, ctx }: { s: Extract<Structure, { kind: "tree" }>; ctx: Ctx }) {
  const layout = useMemo(() => (s.root ? layoutTree([treeToLayout(s.root)]) : null), [s.root]);
  return (
    <div className={`struct${structClass(ctx, s.variable)}`} data-var={s.variable}>
      <div className="struct-name">{s.variable}</div>
      {layout && <NodeLinkSvg layout={layout} current={undefined} activeIds={ctx.active} prefix={`var:${s.variable}`} />}
    </div>
  );
}

export function NodeLinkSvg({ layout, current, activeIds, prefix, rects = false }: { layout: ReturnType<typeof layoutTree>; current: string | undefined; activeIds: ReadonlySet<string>; prefix: string; rects?: boolean }) {
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const nodeW = rects ? Math.max(36, ...layout.nodes.map((n) => n.label.length * 6.6 + 14)) : 28;
  return (
    <svg className="svg-struct" viewBox={`0 0 ${Math.max(layout.width, 60)} ${Math.max(layout.height, 60)}`} role="img" aria-label={prefix} style={{ width: "100%", maxWidth: Math.max(layout.width, 80) * 1.15 }}>
      {layout.edges.map((e) => {
        const a = byId.get(e.from)!;
        const b = byId.get(e.to)!;
        return <path key={`${e.from}-${e.to}`} className="edge" d={`M${a.x},${a.y + (rects ? 12 : 14)} C${a.x},${(a.y + b.y) / 2} ${b.x},${(a.y + b.y) / 2} ${b.x},${b.y - (rects ? 12 : 14)}`} />;
      })}
      {layout.nodes.map((n) => {
        const cls = `node${current === n.id ? " is-current" : ""}${isHighlighted(activeIds, `${prefix}:${n.id}`) || (prefix.startsWith("frame") && activeIds.has(`frame:${n.id}`)) ? " is-hl" : ""}`;
        return (
          <g key={n.id} className={cls} data-id={n.id}>
            {rects ? <rect x={n.x - nodeW / 2} y={n.y - 12} width={nodeW} height={24} rx={7} fill="var(--surface)" stroke={current === n.id ? "var(--accent)" : "var(--border-strong)"} strokeWidth={current === n.id ? 2.6 : 1.6} /> : <circle cx={n.x} cy={n.y} r={14} />}
            <text x={n.x} y={n.y}>{n.label}</text>
            {n.sub && (
              <text className="ret" x={n.x} y={n.y + 25}>
                {n.sub}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function GraphView({ s, ctx }: { s: Extract<Structure, { kind: "graph" }>; ctx: Ctx }) {
  const layout = useMemo(() => layoutCircle(s.nodes), [s.nodes]);
  const pos = new Map(layout.nodes.map((n) => [n.id, n]));
  return (
    <div className={`struct${structClass(ctx, s.variable)}`} data-var={s.variable}>
      <div className="struct-name">{s.variable}</div>
      <svg className="svg-struct" viewBox={`0 0 ${layout.size} ${layout.size}`} role="img" aria-label={s.variable} style={{ maxHeight: 240 }}>
        <defs>
          <marker id={`arr-${s.variable}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--text-faint)" />
          </marker>
        </defs>
        {s.edges.map((e, i) => {
          const a = pos.get(e.from);
          const b = pos.get(e.to);
          if (!a || !b) return null;
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const ux = (b.x - a.x) / len;
          const uy = (b.y - a.y) / len;
          return (
            <g key={i}>
              <line className="edge" x1={a.x + ux * 15} y1={a.y + uy * 15} x2={b.x - ux * 15} y2={b.y - uy * 15} markerEnd={s.directed ? `url(#arr-${s.variable})` : undefined} />
              {e.weight !== undefined && (
                <text className="edge-label" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4}>
                  {formatTraceValue(e.weight, "en")}
                </text>
              )}
            </g>
          );
        })}
        {layout.nodes.map((n) => (
          <g key={n.id} className={`node${isHighlighted(ctx.active, `var:${s.variable}:${n.id}`) ? " is-hl" : ""}`}>
            <circle cx={n.x} cy={n.y} r={14} />
            <text x={n.x} y={n.y}>{n.label}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function ListView({ s, ctx }: { s: Extract<Structure, { kind: "linkedList" }>; ctx: Ctx }) {
  const ui = useUi();
  return (
    <div className={`struct${structClass(ctx, s.variable)}`} data-var={s.variable}>
      <div className="struct-name">{s.variable}</div>
      <div className="list-flow">
        {s.nodes.map((n, i) => (
          <span key={n.id} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className="cell">{formatTraceValue(n.value, ui.locale)}</span>
            <span className="arrow" aria-hidden>
              {i < s.nodes.length - 1 ? "→" : "∅"}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Scalars (and anything without a dedicated view) as a compact variables table. */
export function ScalarTable({ scalars, ctx, extra }: { scalars: Array<Extract<Structure, { kind: "scalar" }>>; ctx: Ctx; extra?: Array<{ name: string; value: TraceValue }> }) {
  const ui = useUi();
  const rows = [...scalars.map((s) => ({ name: s.variable, value: s.value, changed: s.changed })), ...(extra ?? []).map((e) => ({ ...e, changed: false }))];
  return (
    <table className="kv-table">
      <thead className="sr-only">
        <tr>
          <th>{ui.tr("algo.variables")}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && (
          <tr>
            <td className="muted">{ui.tr("algo.noVariables")}</td>
          </tr>
        )}
        {rows.map((r) => (
          <tr key={r.changed ? `${r.name}@${ctx.step}` : r.name} className={`${r.changed ? "is-changed" : ""}${isHighlighted(ctx.active, `var:${r.name}`) ? " is-hl" : ""}`} data-var={r.name}>
            <td className="k">{r.name}</td>
            <td>{formatTraceValue(r.value, ui.locale)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
