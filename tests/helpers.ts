export const FS = 48000;
export function noise(n: number, seed = 1): Float32Array {
  let s = seed >>> 0;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; out[i] = s / 2147483648 - 1; }
  return out;
}
export const sine = (f: number, sec: number, amp = 1, fs = FS, phase = 0) => Float32Array.from({ length: Math.round(sec * fs) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / fs + phase));
/** Positive ms = the copy starts later. */
export function shift(x: Float32Array, ms: number, fs = FS): Float32Array {
  const d = Math.round((ms / 1000) * fs), out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i - d] ?? 0;
  return out;
}
/** Something song-like: decaying notes with random pitch, plus noise hits. */
export function song(sec: number, seed = 7, fs = FS): Float32Array {
  const n = Math.round(sec * fs), out = new Float32Array(n), r = noise(4000, seed), hiss = noise(n, seed + 1);
  for (let k = 0, at = 0; at < n; k++, at += Math.round(fs * (0.18 + 0.14 * Math.abs(r[k])))) {
    const f = 160 * 2 ** ((r[k + 1000] + 1) * 1.5), hit = Math.abs(r[k + 2000]);
    for (let i = 0; i < fs * 0.35 && at + i < n; i++) {
      const t = i / fs, e = Math.exp(-t / 0.1);
      out[at + i] += e * 0.25 * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(4 * Math.PI * f * t) + 0.3 * Math.sin(6 * Math.PI * f * t)) + hiss[at + i] * 0.3 * hit * Math.exp(-t / 0.012);
    }
  }
  return out;
}
