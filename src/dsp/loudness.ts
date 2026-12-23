import type { Coefs } from './biquad';

/** ITU-R BS.1770 K-weighting, derived for any sample rate from the analogue prototype. */
export function kWeighting(fs: number): [Coefs, Coefs] {
  let f0 = 1681.974450955533, Q = 0.7071752369554196;
  const G = 3.999843853973347;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = 10 ** (G / 20), Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const shelf: Coefs = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0, b1: (2 * (K * K - Vh)) / a0, b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0,
  };
  f0 = 38.13547087602444; Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  return [shelf, { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 }];
}

const toLufs = (e: number) => (e > 0 ? -0.691 + 10 * Math.log10(e) : -Infinity);
const toEnergy = (l: number) => 10 ** ((l + 0.691) / 10);

export interface Loudness {
  /** Gated programme loudness, LUFS. */
  integrated: number;
  /** Loudest 3 s window, LUFS. */
  shortTermMax: number;
  /** Loudness range (EBU Tech 3342), LU. */
  range: number;
  /** Short-term loudness of the 3 s window ending at each 100 ms step. */
  shortTerm: Float32Array;
}

/** Mean K-weighted power per 100 ms step, channels summed. */
function stepPower(ch: Float32Array[], fs: number): Float64Array {
  const step = Math.round(fs / 10);
  const n = Math.max(1, Math.ceil(ch[0].length / step));
  const out = new Float64Array(n);
  const [s, h] = kWeighting(fs);
  for (const x of ch) {
    let p1 = 0, p2 = 0, q1 = 0, q2 = 0;
    for (let b = 0, i = 0; b < n; b++) {
      let sum = 0;
      for (const end = Math.min(x.length, i + step); i < end; i++) {
        const v = x[i];
        const y = s.b0 * v + p1;
        p1 = s.b1 * v - s.a1 * y + p2;
        p2 = s.b2 * v - s.a2 * y;
        const w = y + q1;
        q1 = -2 * y - h.a1 * w + q2;
        q2 = y - h.a2 * w;
        sum += w * w;
      }
      out[b] += sum / step;
    }
  }
  return out;
}

export function measureLoudness(ch: Float32Array[], fs: number): Loudness {
  const p = stepPower(ch, fs);
  // The last step may be partial, so only complete steps take part in gating (unless the file is tiny).
  const whole = Math.max(1, Math.floor(ch[0].length / Math.round(fs / 10)));
  const blocks: number[] = [];
  for (let i = 0; i + 4 <= whole; i++) blocks.push((p[i] + p[i + 1] + p[i + 2] + p[i + 3]) / 4);
  if (!blocks.length) blocks.push(p.reduce((a, b) => a + b, 0) / p.length);

  const gate = (list: number[], floor: number) => list.filter((e) => e > floor);
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  const abs = gate(blocks, toEnergy(-70));
  let integrated = -Infinity;
  if (abs.length) {
    const rel = gate(abs, mean(abs) * 0.1);
    integrated = toLufs(mean(rel));
  }

  const shortTerm = new Float32Array(p.length);
  const st: number[] = [];
  let acc = 0, shortTermMax = -Infinity;
  for (let i = 0; i < p.length; i++) {
    acc += p[i] - (i >= 30 ? p[i - 30] : 0);
    const e = Math.max(0, acc) / Math.min(30, i + 1);
    shortTerm[i] = Math.max(-120, toLufs(e));
    if (i >= 29 || p.length < 30) { st.push(e); shortTermMax = Math.max(shortTermMax, toLufs(e)); }
  }

  let range = 0;
  const lraAbs = gate(st, toEnergy(-70));
  if (lraAbs.length) {
    const s = gate(lraAbs, mean(lraAbs) * 0.01).sort((a, b) => a - b);
    const at = (q: number) => toLufs(s[Math.round((s.length - 1) * q)]);
    range = at(0.95) - at(0.1);
  }
  return { integrated, shortTermMax, range, shortTerm };
}

const PHASES = 4, TAPS = 24;
const kernel = (() => {
  // Kaiser-windowed sinc, one row per fractional position 1/4, 2/4, 3/4.
  const i0 = (x: number) => { let s = 1, t = 1; for (let k = 1; k < 30; k++) { t *= (x / (2 * k)) ** 2; s += t; } return s; };
  const beta = 7, rows: Float64Array[] = [];
  for (let p = 1; p < PHASES; p++) {
    const row = new Float64Array(TAPS);
    let sum = 0;
    for (let k = 0; k < TAPS; k++) {
      const d = k - (TAPS / 2 - 1) - p / PHASES;
      const w = i0(beta * Math.sqrt(Math.max(0, 1 - (d / (TAPS / 2)) ** 2))) / i0(beta);
      row[k] = (Math.sin(Math.PI * d) / (Math.PI * d)) * w;
      sum += row[k];
    }
    for (let k = 0; k < TAPS; k++) row[k] /= sum;
    rows.push(row);
  }
  return rows;
})();

/** True peak in dBTP using 4x oversampling. */
export function truePeak(ch: Float32Array[]): number {
  let max = 0;
  for (const x of ch) for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > max) max = a; }
  if (!max) return -Infinity;
  const samplePeak = max;
  for (const x of ch) {
    const n = x.length;
    for (let i = 0; i < n - 1; i++) {
      // An inter-sample peak needs energy nearby; quiet neighbourhoods cannot beat the sample peak.
      if (Math.abs(x[i]) < samplePeak * 0.5 && Math.abs(x[i + 1]) < samplePeak * 0.5) continue;
      for (const row of kernel) {
        let s = 0;
        for (let k = 0; k < TAPS; k++) {
          const j = i + k - (TAPS / 2 - 1);
          if (j >= 0 && j < n) s += x[j] * row[k];
        }
        s = Math.abs(s);
        if (s > max) max = s;
      }
    }
  }
  return 20 * Math.log10(max);
}

/** Linear gains that put both tracks at the loudness of the quieter one. Never boosts, so it never clips. */
export function matchGains(raw: number, mixed: number): { raw: number; mixed: number } {
  if (!Number.isFinite(raw) || !Number.isFinite(mixed)) return { raw: 1, mixed: 1 };
  const target = Math.min(raw, mixed);
  return { raw: 10 ** ((target - raw) / 20), mixed: 10 ** ((target - mixed) / 20) };
}
