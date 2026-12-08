export type State = Float64Array;
export type Derivative = (t: number, y: State) => State;

export interface Step {
  end: State;
  at(fraction: number): State;
  error: number;
}

export function rk4(f: Derivative, t: number, y: State, h: number): Step {
  const k1 = f(t, y);
  const k2 = f(t + h / 2, y.map((v, i) => v + h / 2 * k1[i]!));
  const k3 = f(t + h / 2, y.map((v, i) => v + h / 2 * k2[i]!));
  const k4 = f(t + h, y.map((v, i) => v + h * k3[i]!));
  const end = y.map((v, i) => v + h / 6 * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!));
  let endSlope: State | undefined;
  return { end, error: 0, at(s) {
    if (s === 0) return y;
    if (s === 1) return end;
    const kEnd = endSlope ??= f(t + h, end);
    const a = (1 - s) ** 2;
    const b = s * s;
    return y.map((v, i) => a * ((1 + 2 * s) * v + s * h * k1[i]!)
      + b * ((3 - 2 * s) * end[i]! + (s - 1) * h * kEnd[i]!));
  } };
}

// Dormand–Prince 5(4) tableau and its quartic continuous extension (Shampine).
const C = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
const A = [
  [],
  [1 / 5],
  [3 / 40, 9 / 40],
  [44 / 45, -56 / 15, 32 / 9],
  [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
  [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
  [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84],
];
const E = [-71 / 57600, 0, 71 / 16695, -71 / 1920, 17253 / 339200, -22 / 525, 1 / 40];
const P = [
  [1, -8048581381 / 2820520608, 8663915743 / 2820520608, -12715105075 / 11282082432],
  [0, 0, 0, 0],
  [0, 131558114200 / 32700410799, -68118460800 / 10900136933, 87487479700 / 32700410799],
  [0, -1754552775 / 470086768, 14199869525 / 1410260304, -10690763975 / 1880347072],
  [0, 127303824393 / 49829197408, -318862633887 / 49829197408, 701980252875 / 199316789632],
  [0, -282668133 / 205662961, 2019193451 / 616988883, -1453857185 / 822651844],
  [0, 40617522 / 29380423, -110615467 / 29380423, 69997945 / 29380423],
] as const;

export function rk45(f: Derivative, t: number, y: State, h: number, rtol: number, atol: number): Step {
  const stages: State[] = [];
  let end = y;
  for (let i = 0; i < A.length; i++) {
    end = y.map((v, j) => v + h * A[i]!.reduce((sum, a, k) => sum + a * stages[k]![j]!, 0));
    stages.push(f(t + C[i]! * h, end));
  }
  let error = 0;
  for (let j = 0; j < y.length; j++) {
    const scale = atol + rtol * Math.max(Math.abs(y[j]!), Math.abs(end[j]!));
    const delta = h * E.reduce((sum, e, k) => sum + e * stages[k]![j]!, 0);
    error = Math.max(error, Math.abs(delta) / scale);
  }
  return { end, error, at(s) {
    if (s === 0) return y;
    if (s === 1) return end;
    const weights = P.map(([a, b, c, d]) => s * (a + s * (b + s * (c + s * d))));
    return y.map((v, j) => v + h * weights.reduce((sum, w, k) => sum + w * stages[k]![j]!, 0));
  } };
}
