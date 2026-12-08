/** World (y up) <-> screen (y down) transforms for the SVG scene. Pure, unit-tested. */

export interface Viewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface SceneTransform {
  width: number;
  height: number;
  /** Pixels per world unit. */
  sx: number;
  sy: number;
  x(wx: number): number;
  y(wy: number): number;
  /** Scale a world length into pixels (uses the x scale; equal to sy when equalAspect). */
  len(wl: number): number;
  invX(px: number): number;
  invY(py: number): number;
}

export interface TransformOptions {
  width: number;
  height: number;
  padding?: number;
  equalAspect?: boolean;
}

export function makeTransform(vp: Viewport, opts: TransformOptions): SceneTransform {
  const pad = opts.padding ?? 0;
  const innerW = Math.max(1, opts.width - 2 * pad);
  const innerH = Math.max(1, opts.height - 2 * pad);
  const dx = vp.xMax - vp.xMin || 1;
  const dy = vp.yMax - vp.yMin || 1;
  let sx = innerW / dx;
  let sy = innerH / dy;
  let ox = pad;
  let oy = pad;
  if (opts.equalAspect !== false) {
    const s = Math.min(sx, sy);
    ox += (innerW - s * dx) / 2;
    oy += (innerH - s * dy) / 2;
    sx = s;
    sy = s;
  }
  const x0 = ox;
  const yBottom = oy + sy * dy;
  return {
    width: opts.width,
    height: opts.height,
    sx,
    sy,
    x: (wx) => x0 + (wx - vp.xMin) * sx,
    y: (wy) => yBottom - (wy - vp.yMin) * sy,
    len: (wl) => wl * sx,
    invX: (px) => (px - x0) / sx + vp.xMin,
    invY: (py) => (yBottom - py) / sy + vp.yMin,
  };
}

/** Height that suits a viewport at a given width (equal aspect), clamped to a comfortable range. */
export function sceneHeight(vp: Viewport, width: number, equalAspect: boolean, opts: { min?: number; max?: number } = {}): number {
  const min = opts.min ?? 200;
  const max = opts.max ?? 480;
  const ratio = (vp.yMax - vp.yMin) / (vp.xMax - vp.xMin || 1);
  const h = equalAspect ? width * ratio : width * 0.62;
  return Math.round(Math.max(min, Math.min(max, h)));
}

/** "Nice" tick positions inside [min, max] with roughly `count` ticks (1, 2, 5 x 10^n steps). */
export function niceTicks(min: number, max: number, count = 6): number[] {
  if (!(max > min)) return [];
  const raw = (max - min) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * mag;
  const first = Math.ceil(min / step - 1e-9) * step;
  const out: number[] = [];
  for (let v = first; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
  return out;
}

export function niceStep(range: number, count = 6): number {
  const t = niceTicks(0, range, count);
  return t.length > 1 ? (t[1] ?? 1) - (t[0] ?? 0) : 1;
}

/** Points of an arrow head (triangle) at `tip`, pointing along (dx, dy) in screen space. */
export function arrowHead(tipX: number, tipY: number, dx: number, dy: number, size: number): string {
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const bx = tipX - ux * size;
  const by = tipY - uy * size;
  const px = -uy * size * 0.45;
  const py = ux * size * 0.45;
  return `${tipX},${tipY} ${bx + px},${by + py} ${bx - px},${by - py}`;
}

/** Zigzag path for a spring from (x1,y1) to (x2,y2) in screen space. */
export function springPath(x1: number, y1: number, x2: number, y2: number, coils: number, amplitude: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return `M${x1},${y1}`;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const lead = Math.min(len * 0.12, 18);
  const body = Math.max(0, len - 2 * lead);
  const n = Math.max(1, coils) * 2;
  let d = `M${x1},${y1} L${x1 + ux * lead},${y1 + uy * lead}`;
  for (let i = 1; i <= n; i++) {
    const s = lead + (body * (i - 0.5)) / n;
    const side = i % 2 === 1 ? 1 : -1;
    d += ` L${x1 + ux * s + nx * amplitude * side},${y1 + uy * s + ny * amplitude * side}`;
  }
  d += ` L${x1 + ux * (len - lead)},${y1 + uy * (len - lead)} L${x2},${y2}`;
  return d;
}

/** Sample an arc (CCW in world space) as screen-space points. */
export function arcPoints(t: SceneTransform, cx: number, cy: number, r: number, from: number, to: number, steps = 32): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    out.push([t.x(cx + r * Math.cos(a)), t.y(cy + r * Math.sin(a))]);
  }
  return out;
}

/** Corners of a rect centred at (x, y), rotated CCW by `angle`, in world space. */
export function rectCorners(x: number, y: number, w: number, h: number, angle = 0): Array<[number, number]> {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return ([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as const).map(([px, py]) => [x + px * c - py * s, y + px * s + py * c] as [number, number]);
}

export function pointsToString(points: ReadonlyArray<readonly [number, number]>): string {
  return points.map(([a, b]) => `${round(a)},${round(b)}`).join(" ");
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
