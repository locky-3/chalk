import type { CSSProperties } from "react";
import { PauseIcon, PlayIcon, RestartIcon } from "../../components/Icons";
import { useUi } from "../../lib/ui";

interface Props {
  playing: boolean;
  t: number;
  duration: number;
  rate: number;
  onToggle: () => void;
  onRestart: () => void;
  onSeek: (t: number) => void;
  onRate: (rate: number) => void;
  disabled?: boolean;
}

const RATES = [0.25, 0.5, 1, 2];

export function Transport({ playing, t, duration, rate, onToggle, onRestart, onSeek, onRate, disabled }: Props) {
  const ui = useUi();
  const pct = duration > 0 ? (t / duration) * 100 : 0;
  const timeText = ui.qty(t, "s", { digits: 2, minDigits: 2 });
  return (
    <div className="transport" role="group" aria-label={ui.tr("controls.time")}>
      <button type="button" className="icon-btn icon-btn-primary" onClick={onToggle} disabled={disabled} aria-label={playing ? ui.tr("controls.pause") : ui.tr("controls.play")} title={playing ? ui.tr("controls.pause") : ui.tr("controls.play")}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <button type="button" className="icon-btn" onClick={onRestart} disabled={disabled} aria-label={ui.tr("controls.restart")} title={ui.tr("controls.restart")}>
        <RestartIcon />
      </button>
      <input
        className="slider scrubber"
        type="range"
        min={0}
        max={duration || 1}
        step={(duration || 1) / 1000}
        value={Math.min(t, duration || 1)}
        disabled={disabled || duration <= 0}
        style={{ "--pct": `${pct}%` } as CSSProperties}
        aria-label={ui.tr("controls.time")}
        aria-valuetext={timeText}
        onChange={(e) => onSeek(Number(e.target.value))}
      />
      <output className="time-readout" aria-hidden>
        {timeText}
      </output>
      <label className="speed">
        <span className="sr-only">{ui.tr("controls.speed")}</span>
        <select value={rate} onChange={(e) => onRate(Number(e.target.value))} disabled={disabled} aria-label={ui.tr("controls.speed")} title={ui.tr("controls.speed")}>
          {RATES.map((r) => (
            <option key={r} value={r}>
              {ui.num(r)}×
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
