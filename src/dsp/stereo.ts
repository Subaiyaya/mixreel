import { highpass, lowpass, run } from './biquad';

export interface StereoReport {
  /** Pearson-style correlation of L and R, -1..+1. */
  correlation: number;
  /** Energy lost when folded to mono, dB. 0 = nothing lost, -3 = unrelated channels, very low = cancellation. */
  monoDrop: number;
  bands: { low: number; mid: number; high: number };
  /** Correlation per 100 ms (400 ms window). */
  series: Float32Array;
  /** Seconds of the weakest audible moment. */
  worstAt: number;
  worst: number;
}

const FLOOR = -60;

function fold(l: Float32Array, r: Float32Array) {
  let ll = 0, rr = 0, lr = 0;
  for (let i = 0; i < l.length; i++) { ll += l[i] * l[i]; rr += r[i] * r[i]; lr += l[i] * r[i]; }
  const stereo = (ll + rr) / 2, mono = (ll + rr + 2 * lr) / 4;
  return {
    corr: ll > 1e-12 && rr > 1e-12 ? lr / Math.sqrt(ll * rr) : stereo > 1e-12 ? 0 : 1,
    drop: stereo > 1e-12 ? Math.max(FLOOR, 10 * Math.log10(Math.max(1e-12, mono / stereo))) : 0,
  };
}

export function measureStereo(l: Float32Array, r: Float32Array, fs: number): StereoReport {
  const total = fold(l, r);
  const band = (...f: ((x: Float32Array) => Float32Array)[]) => {
    const a = l.slice(), b = r.slice();
    for (const g of f) { g(a); g(b); }
    return fold(a, b).drop;
  };
  const lp = (f: number) => (x: Float32Array) => run(run(x, lowpass(fs, f)), lowpass(fs, f));
  const hp = (f: number) => (x: Float32Array) => run(run(x, highpass(fs, f)), highpass(fs, f));

  const step = Math.round(fs / 10), n = Math.max(1, Math.ceil(l.length / step));
  const ll = new Float64Array(n), rr = new Float64Array(n), lr = new Float64Array(n);
  let loudest = 0;
  for (let b = 0; b < n; b++) {
    for (let i = b * step; i < Math.min(l.length, (b + 1) * step); i++) { ll[b] += l[i] ** 2; rr[b] += r[i] ** 2; lr[b] += l[i] * r[i]; }
    loudest = Math.max(loudest, ll[b] + rr[b]);
  }
  const series = new Float32Array(n);
  let worst = 1, worstAt = 0;
  for (let b = 0; b < n; b++) {
    let a = 0, c = 0, x = 0;
    for (let k = Math.max(0, b - 3); k <= b; k++) { a += ll[k]; c += rr[k]; x += lr[k]; }
    series[b] = a > 1e-10 && c > 1e-10 ? x / Math.sqrt(a * c) : a + c > 1e-10 ? 0 : 1;
    if (a + c > loudest * 0.02 && series[b] < worst) { worst = series[b]; worstAt = Math.max(0, (b - 1.5) / 10); }
  }
  return {
    correlation: total.corr, monoDrop: total.drop, series, worst, worstAt,
    bands: { low: band(lp(150)), mid: band(hp(150), lp(4000)), high: band(hp(4000)) },
  };
}
