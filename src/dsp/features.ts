import { fft } from './fft';

export const BANDS = 32;
export const FPS = 30;

export interface Features {
  /** BANDS values (0..255) per frame, 30 frames per second. */
  spectrum: Uint8Array;
  /** Envelope 0..255 per frame. */
  level: Uint8Array;
  frames: number;
  /** Interleaved min/max pairs, `PEAKS_PER_SEC` pairs per second. */
  peaks: Float32Array;
}

export const PEAKS_PER_SEC = 100;

/** Pre-computed visuals, shared by the live stage and the video export so both look identical. */
export function extractFeatures(ch: Float32Array[], fs: number, integrated: number): Features {
  const n = ch[0].length, size = 4096, hop = fs / FPS;
  const frames = Math.max(1, Math.ceil(n / hop));
  const spectrum = new Uint8Array(frames * BANDS), level = new Uint8Array(frames);
  const win = new Float64Array(size);
  for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => 55 * (17000 / 55) ** (i / BANDS));
  // Normalise by loudness: the picture should show tone, not volume.
  const norm = Number.isFinite(integrated) ? 10 ** ((-16 - integrated) / 20) : 1;
  const re = new Float64Array(size), im = new Float64Array(size);
  // Two frames share one complex FFT.
  for (let f = 0; f < frames; f += 2) {
    for (let i = 0; i < size; i++) {
      for (let p = 0; p < 2; p++) {
        const j = Math.round((f + p) * hop) - size / 2 + i;
        let v = 0;
        if (j >= 0 && j < n) for (const x of ch) v += x[j];
        (p ? im : re)[i] = (v / ch.length) * win[i] * norm;
      }
    }
    fft(re, im);
    for (let p = 0; p < 2 && f + p < frames; p++) {
      for (let b = 0; b < BANDS; b++) {
        const lo = Math.max(1, Math.floor((edges[b] * size) / fs));
        const hi = Math.max(lo + 1, Math.ceil((edges[b + 1] * size) / fs));
        let e = 0;
        for (let k = lo; k < hi; k++) {
          const j = size - k;
          const r = p ? im[k] + im[j] : re[k] + re[j];
          const q = p ? re[j] - re[k] : im[k] - im[j];
          e += (r * r + q * q) / 4;
        }
        const db = 10 * Math.log10(e / (size * size * 0.09) + 1e-12) + b * 0.75;
        spectrum[(f + p) * BANDS + b] = Math.max(0, Math.min(255, ((db + 48) / 44) * 255));
      }
    }
  }
  let env = 0;
  for (let f = 0; f < frames; f++) {
    let s = 0, c = 0;
    for (let i = Math.round(f * hop); i < Math.min(n, Math.round((f + 1) * hop)); i++) { for (const x of ch) s += x[i] * x[i]; c += ch.length; }
    const v = Math.min(1, Math.sqrt(s / Math.max(1, c)) * norm * 3.2);
    env = Math.max(v, env * 0.82);
    level[f] = env * 255;
  }
  const cols = Math.max(1, Math.ceil((n / fs) * PEAKS_PER_SEC)), per = fs / PEAKS_PER_SEC;
  const peaks = new Float32Array(cols * 2);
  for (let c = 0; c < cols; c++) {
    let lo = 0, hi = 0;
    for (let i = Math.round(c * per); i < Math.min(n, Math.round((c + 1) * per)); i++) {
      for (const x of ch) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
    }
    peaks[c * 2] = lo; peaks[c * 2 + 1] = hi;
  }
  return { spectrum, level, frames, peaks };
}
