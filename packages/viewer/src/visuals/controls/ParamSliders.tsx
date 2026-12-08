import type { CSSProperties } from "react";
import type { Control } from "@chalk/schema";
import { ResetIcon } from "../../components/Icons";
import { LText } from "../../components/Markdown";
import { stepDigits, useUi } from "../../lib/ui";

interface Props {
  controls: Control[];
  params: Record<string, number>;
  defaults: Record<string, number>;
  onChange: (param: string, value: number) => void;
  onReset: () => void;
  disabled?: boolean;
}

/** Labelled sliders: label + current value (+ unit) are always visible and exposed to assistive tech. */
export function ParamSliders({ controls, params, defaults, onChange, onReset, disabled }: Props) {
  const ui = useUi();
  if (controls.length === 0) return null;
  const changed = controls.some((c) => Math.abs((params[c.param] ?? 0) - (defaults[c.param] ?? 0)) > 1e-12);
  return (
    <div className="params" role="group" aria-label={ui.tr("controls.params")}>
      <div className="params-head">
        <h3 className="panel-title">{ui.tr("controls.params")}</h3>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onReset} disabled={disabled || !changed} aria-label={ui.tr("controls.resetParams")} title={ui.tr("controls.resetParams")}>
          <ResetIcon /> {ui.tr("controls.reset")}
        </button>
      </div>
      {controls.map((c) => {
        const value = params[c.param] ?? c.min;
        const digits = stepDigits(c.step);
        const shown = ui.qty(value, c.unit, { digits, minDigits: digits });
        const pct = ((value - c.min) / (c.max - c.min)) * 100;
        const label = ui.pick(c.label).text;
        const id = `p-${c.param}`;
        return (
          <div className="slider-row" key={c.param}>
            <label htmlFor={id} className="slider-label">
              <LText text={c.label} inline />
            </label>
            <output htmlFor={id} className="slider-value">
              {shown}
            </output>
            <input
              id={id}
              className="slider"
              type="range"
              min={c.min}
              max={c.max}
              step={c.step}
              value={value}
              disabled={disabled}
              style={{ "--pct": `${Math.max(0, Math.min(100, pct))}%` } as CSSProperties}
              aria-label={label}
              aria-valuetext={`${label}: ${shown}`}
              onChange={(e) => onChange(c.param, Number(e.target.value))}
            />
          </div>
        );
      })}
    </div>
  );
}
