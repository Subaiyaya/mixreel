import { fft, nextPow2 } from './fft';

export interface Alignment {
  /** Seconds the RAW track is late relative to MIXED (negative = early). */
  offset: number;
  /** 0..1. Below ~0.35 the two files probably are not the same performance. */
  confidence: number;
  /** True when the best match is upside down (polarity flipped). */
  inverted: boolean;
}

const mono = (ch: Float32Array[], from: number, to: number): Float32Array => {
  const out = new Float32Array(to - from);
  for (const x of ch) for (let i = Math.max(0, from); i < Math.min(to, x.length); i++) out[i - from] += x[i] / ch.length;
  return out;
};

/** Windowed-sinc low-pass plus decimation. */
function decimate(x: Float32Array, m: number): Float32Array {
  const half = 8 * m, h = new Float64Array(2 * half + 1);
  let sum = 0;
  for (let i = -half; i <= half; i++) {
    const s = i === 0 ? 1 : Math.sin((Math.PI * i * 0.9) / m) / ((Math.PI * i * 0.9) / m);
    h[i + half] = s * (0.5 + 0.5 * Math.cos((Math.PI * i) / (half + 1)));
    sum += h[i + half];
  }
  const out = new Float32Array(Math.floor(x.length / m));
  for (let o = 0; o < out.length; o++) {
    let s = 0;
    const c = o * m, lo = Math.max(0, c - half), hi = Math.min(x.length - 1, c + half);
    for (let i = lo; i <= hi; i++) s += x[i] * h[i - c + half];
    out[o] = s / sum;
  }
  return out;
}

function energeticStart(x: Float32Array[], fs: number, span: number, limit: number): number {
  const hop = fs, n = Math.floor(limit / hop);
  if (limit <= span) return 0;
  const e = new Float64Array(n + 1);
  for (let b = 0; b < n; b++) {
    let s = 0;
    for (let i = b * hop; i < (b + 1) * hop; i += 7) s += x[0][i] ** 2;
    e[b + 1] = e[b] + s;
  }
  const w = Math.floor(span / hop);
  let best = 0, at = 0;
  for (let b = 0; b + w <= n; b++) if (e[b + w] - e[b] > best) { best = e[b + w] - e[b]; at = b; }
  return at * hop;
}

/**
 * Finds the start offset between two versions of the same performance.
 * Coarse: partially whitened cross-correlation (robust to EQ and compression) at ~12 kHz.
 * Fine: full-rate correlation around the coarse peak, so the result is sample accurate.
 */
export function findOffset(raw: Float32Array[], mixed: Float32Array[], fs: number, maxLag = 10): Alignment {
  const none: Alignment = { offset: 0, confidence: 0, inverted: false };
  const len = Math.min(raw[0].length, mixed[0].length);
  if (len < fs * 0.2) return none;
  const span = Math.min(len, 50 * fs);
  const start = energeticStart(raw, fs, span, len);
  const pad = Math.round(maxLag * fs);
  const from = Math.max(0, start - pad), to = Math.min(Math.max(raw[0].length, mixed[0].length), start + span + pad);
  const m = Math.max(1, Math.round(fs / 12000)), rate = fs / m;
  const a = decimate(mono(raw, from, to), m), b = decimate(mono(mixed, from, to), m);
  // Silence has no timing; whitening would only amplify rounding noise.
  const energy = (x: Float32Array) => x.reduce((s, v) => s + v * v, 0) / x.length;
  if (energy(a) < 1e-10 || energy(b) < 1e-10) return none;
  const lagMax = Math.min(Math.round(maxLag * rate), a.length - 1);
  const n = nextPow2(a.length + lagMax + 1);

  // Two real signals in one complex FFT.
  const re = new Float64Array(n), im = new Float64Array(n);
  re.set(a); im.set(b);
  fft(re, im);
  const xr = new Float64Array(n), xi = new Float64Array(n);
  for (let k = 0; k <= n / 2; k++) {
    const j = (n - k) % n;
    const ar = (re[k] + re[j]) / 2, ai = (im[k] - im[j]) / 2;
    const br = (im[k] + im[j]) / 2, bi = (re[j] - re[k]) / 2;
    let cr = ar * br + ai * bi, ci = ai * br - ar * bi;
    const f = (k * rate) / n;
    const band = f < 60 || f > 5000 ? 0 : 1;
    const mag = Math.hypot(cr, ci);
    const w = mag > 1e-20 ? band / mag ** 0.7 : 0;
    cr *= w; ci *= w;
    xr[k] = cr; xi[k] = ci;
    if (k && k < n / 2) { xr[j] = cr; xi[j] = -ci; }
  }
  fft(xr, xi, true);
  const at = (lag: number) => xr[(lag + n) % n];
  let best = 0, peakAbs = 0, power = 0;
  for (let l = -lagMax; l <= lagMax; l++) {
    const v = Math.abs(at(l));
    power += v * v;
    if (v > peakAbs) { peakAbs = v; best = l; }
  }
  if (!peakAbs) return none;
  const inverted = at(best) < 0;
  const crest = peakAbs / Math.sqrt(power / (2 * lagMax + 1));
  const confidence = Math.max(0, Math.min(1, (crest - 6) / 24));

  // Fine search at the full rate.
  const coarse = best * m, reach = 2 * m + Math.round(fs * 0.0008);
  const fineLen = Math.min(span, 8 * fs);
  const fs0 = energeticStart(raw, fs, fineLen, len);
  const R = mono(raw, fs0 + coarse - reach - 1, fs0 + coarse + fineLen + reach + 1);
  const M = mono(mixed, fs0 - 1, fs0 + fineLen);
  // First difference = gentle pre-emphasis, so bass does not blur the peak.
  for (let i = R.length - 1; i > 0; i--) R[i] -= 0.9 * R[i - 1];
  for (let i = M.length - 1; i > 0; i--) M[i] -= 0.9 * M[i - 1];
  let fine = 0, fineBest = -Infinity;
  for (let d = -reach; d <= reach; d++) {
    let s = 0;
    for (let i = 1; i < M.length; i++) s += M[i] * R[i + d + reach];
    if (inverted) s = -s;
    if (s > fineBest) { fineBest = s; fine = d; }
  }
  return { offset: (coarse + fine) / fs, confidence, inverted };
}
