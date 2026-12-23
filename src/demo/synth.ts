import { bandpass, highpass, highshelf, lowpass, peak, run } from '../dsp/biquad';
import { measureLoudness, truePeak } from '../dsp/loudness';

/**
 * "Paper Moon": an original 8-bar loop, sung and played entirely by the code below. No samples.
 * RAW and MIXED share the same performance; only the "mixing" differs.
 */
export interface DemoSong { sampleRate: number; raw: [Float32Array, Float32Array]; mixed: [Float32Array, Float32Array]; rawLate: number; bpm: number }

const BPM = 124, BEAT = 60 / BPM, BARS = 8;
export const DEMO_RAW_LATE = 0.037;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const SIN = (() => { const t = new Float32Array(4097); for (let i = 0; i < 4097; i++) t[i] = Math.sin((2 * Math.PI * i) / 4096); return t; })();
const sin = (phase: number) => SIN[((phase - Math.floor(phase)) * 4096) | 0];

// beat, length, midi, vowel, consonant noise
type Note = [number, number, number, string, number];
const MELODY: Note[] = [
  [0, 1, 69, 'a', 0.5], [1, 0.5, 72, 'i', 0], [1.5, 1.5, 76, 'a', 1], [3, 0.5, 74, 'o', 0], [3.5, 0.5, 72, 'e', 0.4],
  [4, 1.5, 74, 'a', 0.7], [5.5, 0.5, 71, 'u', 0], [6, 1, 67, 'o', 0.3], [7, 0.5, 69, 'i', 0.9], [7.5, 0.5, 71, 'a', 0],
  [8, 1.5, 76, 'e', 0.8], [9.5, 0.5, 74, 'a', 0], [10, 1, 71, 'i', 0.3], [11, 1, 67, 'o', 0.5],
  [12, 2.1, 69, 'a', 0.6], [14.5, 0.5, 64, 'o', 0.5], [15, 0.5, 67, 'e', 0], [15.5, 0.5, 69, 'a', 0.7],
  [16, 1, 77, 'a', 0.9], [17, 0.5, 76, 'i', 0], [17.5, 1.5, 74, 'o', 0.4], [19, 0.5, 72, 'a', 0], [19.5, 0.5, 74, 'e', 0.6],
  [20, 1.5, 79, 'a', 1], [21.5, 0.5, 77, 'o', 0], [22, 0.5, 76, 'e', 0.4], [22.5, 0.5, 74, 'i', 0], [23, 1, 71, 'a', 0.6],
  [24, 2.4, 72, 'o', 0.8], [26.5, 0.5, 67, 'a', 0.4], [27, 1, 72, 'i', 0.7],
  [28, 3.4, 76, 'a', 0.8],
];
// Uneven singing: every note of the raw take sits at a different level.
const RAW_RIDE = [-2, -10, 4, -8, -11, 3, -9, -5, -12, 2, 5, -9, -12, -3, 4, -13, -9, -2, 6, -7, -3, -12, 1, 6, -6, -11, -9, 2, -3, -12, 3, 1];
const CHORDS = [[53, 57, 60, 64], [55, 59, 62, 67], [52, 59, 62, 67], [57, 60, 64, 67], [50, 57, 60, 65], [55, 59, 62, 65], [48, 55, 62, 64], [48, 55, 59, 64]];
const ROOTS = [41, 43, 40, 45, 38, 43, 36, 40];

const FORMANTS: Record<string, [number, number, number][]> = {
  a: [[850, 110, 1], [1250, 120, 0.7], [2850, 170, 0.32], [3900, 240, 0.22], [5000, 350, 0.1]],
  i: [[350, 80, 1], [2500, 150, 0.4], [3200, 190, 0.34], [4200, 260, 0.2], [5300, 350, 0.1]],
  u: [[390, 80, 1], [1050, 110, 0.35], [2700, 170, 0.14], [3700, 240, 0.1], [4900, 350, 0.05]],
  e: [[580, 90, 1], [2200, 140, 0.45], [2950, 180, 0.32], [3950, 250, 0.2], [5100, 350, 0.1]],
  o: [[560, 90, 1], [920, 100, 0.65], [2750, 170, 0.2], [3750, 240, 0.14], [4900, 350, 0.06]],
};
const formantGain = (v: string, f: number) => {
  let g = 0;
  for (const [c, bw, a] of FORMANTS[v]) g += a / Math.sqrt(1 + ((f - c) / (bw * 1.6)) ** 2);
  return g;
};

interface VoiceOpt { shift?: (m: number) => number; ride?: number[]; cents?: number; delay?: number; seed: number; partials?: number; sibilance?: number; breath?: number }

/** Additive singing voice: harmonics follow a vowel formant curve, with glide, vibrato, jitter and breath. */
function sing(len: number, fs: number, o: VoiceOpt): Float32Array {
  const out = new Float32Array(len), noise = new Float32Array(len), sib = new Float32Array(len);
  const rand = rng(o.seed), maxP = o.partials ?? 30, hop = 64;
  const phase = new Float64Array(maxP + 1);
  for (let p = 0; p <= maxP; p++) phase[p] = rand();
  let prev = 0, prevEnd = -1;
  MELODY.forEach(([beat, dur, midi0, vowel, cons], idx) => {
    const midi = o.shift ? o.shift(midi0) : midi0;
    const t0 = beat * BEAT + (o.delay ?? 0), t1 = t0 + dur * BEAT;
    const legato = prevEnd > t0 - 0.03 && prev > 0;
    const from = legato ? prev : midi - 0.8;
    const gain = 10 ** ((o.ride?.[idx] ?? 0) / 20);
    const start = Math.max(0, Math.round(t0 * fs)), end = Math.min(len, Math.round((t1 + 0.09) * fs));
    const amp = new Float64Array(maxP + 1), step = new Float64Array(maxP + 1);
    let wobble = 0;
    for (let i = start; i < end; i += hop) {
      const t = i / fs - t0, rel = i / fs - t1;
      wobble += (rand() - 0.5) * 0.02 - wobble * 0.03;
      const glide = from + (midi - from) * (1 - Math.exp(-t / 0.028));
      const vib = Math.min(1, Math.max(0, (t - 0.22) / 0.3)) * 0.32 * Math.sin(2 * Math.PI * 5.7 * t + idx);
      const f0 = hz(glide + vib + wobble + (o.cents ?? 0) / 100);
      const env = Math.min(1, t / 0.035) * (rel > 0 ? Math.exp(-rel / 0.028) : 1) * (0.82 + 0.18 * Math.exp(-t / 0.15)) * gain;
      const stop = Math.min(end, i + hop), count = Math.min(maxP, Math.floor(Math.min(14000, fs * 0.45) / f0));
      for (let p = 1; p <= maxP; p++) {
        const target = p <= count ? (env * formantGain(vowel, p * f0) * 0.3) / p ** 0.55 : 0;
        step[p] = (target - amp[p]) / hop;
      }
      for (let p = 1; p <= maxP; p++) {
        if (amp[p] < 1e-6 && step[p] <= 0) { amp[p] = 0; continue; }
        let a = amp[p], ph = phase[p];
        const inc = (p * f0) / fs, da = step[p];
        for (let k = i; k < stop; k++) { out[k] += a * sin(ph); ph += inc; a += da; }
        phase[p] = ph - Math.floor(ph);
        amp[p] = a;
      }
      for (let k = i; k < stop; k++) noise[k] += (rand() - 0.5) * env;
    }
    if (cons > 0) {
      const c0 = Math.round((t0 - 0.07) * fs), cl = Math.round(0.085 * fs);
      for (let k = 0; k < cl; k++) if (c0 + k >= 0 && c0 + k < len) sib[c0 + k] += (rand() - 0.5) * Math.sin((Math.PI * k) / cl) ** 0.7 * cons * gain;
    }
    prev = midi; prevEnd = t1;
  });
  run(noise, bandpass(fs, 3400, 0.6));
  run(run(sib, highpass(fs, 5200)), peak(fs, 7600, 1.5, 6));
  const b = o.breath ?? 0.09, s = o.sibilance ?? 0.3;
  for (let i = 0; i < len; i++) out[i] += noise[i] * b + sib[i] * s;
  return out;
}

function drums(len: number, fs: number) {
  const kick = new Float32Array(len), clap = new Float32Array(len), hat = new Float32Array(len), hatR = new Float32Array(len);
  const rand = rng(77);
  const hit = (beat: number, dur: number, f: (t: number, i: number) => void) => {
    const s = Math.round(beat * BEAT * fs);
    for (let i = 0; i < dur * fs && s + i < len; i++) f(i / fs, s + i);
  };
  for (let bar = 0; bar < BARS; bar++) {
    const b = bar * 4;
    for (const k of bar % 2 ? [0, 1.5, 2.5] : [0, 2.5]) {
      let ph = 0;
      hit(b + k, 0.32, (t, i) => {
        ph += (48 + 130 * Math.exp(-t / 0.022)) / fs;
        kick[i] += sin(ph) * Math.exp(-t / 0.11) * 0.95 + (rand() - 0.5) * Math.exp(-t / 0.002) * 0.35;
      });
    }
    for (const k of [1, 3]) hit(b + k, 0.3, (t, i) => {
      const e = Math.exp(-t / 0.07) + (t < 0.012 ? 1 : 0) * Math.exp(-((t % 0.006) / 0.002));
      clap[i] += (rand() - 0.5) * e * 0.8 + sin(t * 190) * Math.exp(-t / 0.05) * 0.35;
    });
    for (let k = 0; k < 8; k++) {
      const open = k === 7 && bar % 2 === 1, v = k % 2 ? 0.5 : 0.28, right = k % 4 > 1;
      hit(b + k / 2, open ? 0.25 : 0.07, (t, i) => {
        const x = (rand() - 0.5) * Math.exp(-t / (open ? 0.09 : 0.018)) * v;
        hat[i] += x * (right ? 0.55 : 1); hatR[i] += x * (right ? 1 : 0.55);
      });
    }
  }
  run(run(clap, highpass(fs, 700)), peak(fs, 1800, 1, 5));
  run(run(hat, highpass(fs, 7000)), highpass(fs, 6000));
  run(run(hatR, highpass(fs, 7000)), highpass(fs, 6000));
  return { kick, clap, hat, hatR };
}

/** PolyBLEP saw. */
function saw(out: Float32Array, fs: number, f: number, t0: number, dur: number, gain: number, atk: number, rel: number, phase: number) {
  const s = Math.round(t0 * fs), e = Math.min(out.length, Math.round((t0 + dur + rel * 4) * fs)), dt = f / fs;
  let p = phase;
  for (let i = Math.max(0, s); i < e; i++) {
    const t = (i - s) / fs;
    let v = 2 * p - 1;
    if (p < dt) { const x = p / dt; v -= x + x - x * x - 1; } else if (p > 1 - dt) { const x = (p - 1) / dt; v -= x * x + x + x + 1; }
    out[i] += v * gain * Math.min(1, t / atk) * (t > dur ? Math.exp(-(t - dur) / rel) : 1);
    p += dt; if (p >= 1) p -= 1;
  }
}

function backing(len: number, fs: number) {
  const padL = new Float32Array(len), padR = new Float32Array(len), bass = new Float32Array(len);
  const keys = new Float32Array(len), arpL = new Float32Array(len), arpR = new Float32Array(len);
  const rand = rng(5);
  const fm = (out: Float32Array, m: number, t0: number, dur: number, g: number, ratio: number, depth: number) => {
    const s = Math.round(t0 * fs), f = hz(m);
    for (let i = 0; i < (dur + 0.35) * fs && s + i < out.length; i++) {
      const t = i / fs, e = Math.exp(-t / (dur * 0.9)) * Math.min(1, t / 0.003) * (t > dur ? Math.exp(-(t - dur) / 0.07) : 1);
      out[s + i] += sin(f * t + (depth * Math.exp(-t / 0.12) * sin(f * ratio * t)) / 6.283) * e * g;
    }
  };
  CHORDS.forEach((ch, bar) => {
    const t = bar * 4 * BEAT;
    for (const n of ch) {
      saw(padL, fs, hz(n) * 0.9965, t, 4 * BEAT - 0.05, 0.07, 0.06, 0.08, rand());
      saw(padL, fs, hz(n + 12) * 1.002, t, 4 * BEAT - 0.05, 0.025, 0.09, 0.08, rand());
      saw(padR, fs, hz(n) * 1.0035, t, 4 * BEAT - 0.05, 0.07, 0.06, 0.08, rand());
      saw(padR, fs, hz(n + 12) * 0.998, t, 4 * BEAT - 0.05, 0.025, 0.09, 0.08, rand());
      for (const b of [0, 1.5, 2.5]) fm(keys, n + 12, t + b * BEAT, 0.42, 0.1, 2, 2.2);
    }
    for (let k = 0; k < 16; k++) {
      const n = ch[[0, 2, 1, 3, 2, 3, 1, 2][k % 8]] + 24 + (k % 8 === 7 ? 12 : 0);
      fm(k % 2 ? arpR : arpL, n, t + (k * BEAT) / 4, 0.12, k % 4 ? 0.08 : 0.12, 3, 1.4);
    }
    for (const [b, d, o] of [[0, 1.2, 0], [1.5, 0.8, 0], [2.5, 0.45, 12], [3, 0.8, 0]]) saw(bass, fs, hz(ROOTS[bar] + o), t + b * BEAT, d * BEAT, 0.42, 0.004, 0.03, 0.5);
  });
  run(run(padL, lowpass(fs, 3200)), highpass(fs, 160));
  run(run(padR, lowpass(fs, 3200)), highpass(fs, 160));
  run(run(bass, lowpass(fs, 620)), lowpass(fs, 1400));
  return { padL, padR, bass, keys, arpL, arpR };
}

/** Schroeder/Moorer stereo reverb. */
function reverb(inL: Float32Array, inR: Float32Array, fs: number, time: number, pre: number): [Float32Array, Float32Array] {
  const n = inL.length, k = fs / 44100;
  const mk = (src: Float32Array, spread: number) => {
    const out = new Float32Array(n), d0 = Math.round(pre * fs);
    for (const d of [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116]) {
      const size = Math.round((d + spread) * k), buf = new Float32Array(size), fb = 10 ** ((-3 * size) / fs / time);
      let lp = 0;
      for (let i = 0, j = 0; i < n; i++) {
        const y = buf[j];
        lp = y * 0.72 + lp * 0.28;
        buf[j] = (i >= d0 ? src[i - d0] : 0) + lp * fb;
        out[i] += y * 0.125;
        if (++j === size) j = 0;
      }
    }
    for (const d of [556, 441, 341, 225]) {
      const size = Math.round((d + spread) * k), buf = new Float32Array(size);
      for (let i = 0, j = 0; i < n; i++) { const b = buf[j], x = out[i]; out[i] = b - x; buf[j] = x + b * 0.5; if (++j === size) j = 0; }
    }
    return out;
  };
  return [mk(inL, 0), mk(inR, 23)];
}

/** Stereo-linked look-ahead limiter. */
function limit(l: Float32Array, r: Float32Array, fs: number, ceiling: number) {
  const la = Math.round(0.002 * fs), rel = Math.exp(-1 / (0.09 * fs)), n = l.length;
  const need = new Float32Array(n + la).fill(1);
  for (let i = 0; i < n; i++) need[i] = Math.min(1, ceiling / Math.max(1e-9, Math.abs(l[i]), Math.abs(r[i])));
  let g = 1;
  const gain = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = 1;
    if (need[i + la] < 1 || g < 1) for (let k = 0; k <= la; k += 1) if (need[i + k] < m) m = need[i + k];
    g = m < g ? g + (m - g) * 0.12 : 1 - (1 - g) * rel;
    if (g > need[i]) g = need[i];
    gain[i] = g;
  }
  for (let i = 0; i < n; i++) { l[i] *= gain[i]; r[i] *= gain[i]; }
}

const scaleTo = (ch: Float32Array[], fs: number, lufs: number) => {
  const g = 10 ** ((lufs - measureLoudness(ch, fs).integrated) / 20);
  for (const x of ch) for (let i = 0; i < x.length; i++) x[i] *= g;
};

export function renderDemo(fs = 44100): DemoSong {
  const len = Math.round((BARS * 4 * BEAT + 1.3) * fs);
  const d = drums(len, fs), b = backing(len, fs);

  // ---- RAW: one uneven, boxy, dull vocal over a flat mono-ish backing track.
  const dry = sing(len, fs, { seed: 11, ride: RAW_RIDE, sibilance: 0.55, breath: 0.12 });
  const late = Math.round(DEMO_RAW_LATE * fs), rl = new Float32Array(len), rr = new Float32Array(len);
  const room = [[0.0071, 0.5], [0.0113, -0.42], [0.0171, 0.36], [0.0239, 0.27], [0.0313, -0.2]].map(([t, g]) => [Math.round(t * fs), g]);
  const box = dry.slice();
  for (const [dly, g] of room) for (let i = dly; i < len; i++) box[i] += dry[i - dly] * g;
  run(run(run(box, peak(fs, 330, 0.8, 8)), peak(fs, 2900, 2.5, 4)), lowpass(fs, 5200));
  const flat = new Float32Array(len), noise = rng(3);
  for (let i = 0; i < len; i++) {
    flat[i] = d.kick[i] * 0.42 + d.clap[i] * 0.22 + d.hat[i] * 0.3 + b.bass[i] * 0.62 + (b.padL[i] + b.padR[i]) * 0.62 + b.keys[i] * 0.55 + (b.arpL[i] + b.arpR[i]) * 0.2;
  }
  run(run(flat, peak(fs, 210, 0.7, 6)), lowpass(fs, 4300));
  for (let i = 0; i < len; i++) {
    const hum = sin((60 * i) / fs) * 0.006 + sin((180 * i) / fs) * 0.0025, hiss = (noise() - 0.5) * 0.007, side = (b.padL[i] - b.padR[i]) * 0.1;
    if (i + late < len) { const m = box[i] * 0.85 + flat[i] * 0.75; rl[i + late] = m + side; rr[i + late] = m - side; }
    rl[i] += hum + hiss; rr[i] += hum + hiss;
  }

  // ---- MIXED: the same take, levelled, brightened, doubled, and given a room.
  const third = (m: number) => m - ([0, 4, 5, 7, 9, 11, 2].includes(m % 12) ? { 0: 3, 2: 3, 4: 4, 5: 3, 7: 3, 9: 4, 11: 4 }[m % 12] ?? 3 : 3);
  const lead = sing(len, fs, { seed: 11, sibilance: 0.2, breath: 0.1 });
  const dl = sing(len, fs, { seed: 21, cents: -9, delay: 0.014, partials: 16, sibilance: 0.05 });
  const dr = sing(len, fs, { seed: 31, cents: 8, delay: 0.021, partials: 16, sibilance: 0.05 });
  const h = sing(len, fs, { seed: 41, shift: third, delay: 0.009, partials: 16, sibilance: 0.04 });
  run(run(run(run(lead, highpass(fs, 140)), peak(fs, 380, 1, -3)), peak(fs, 3600, 0.8, 3.5)), highshelf(fs, 9000, 6));
  for (const x of [dl, dr, h]) run(run(x, highpass(fs, 260)), highshelf(fs, 7000, 5));
  const duck = new Float32Array(len).fill(1);
  for (let bar = 0; bar < BARS; bar++) for (const k of bar % 2 ? [0, 1.5, 2.5] : [0, 2.5]) {
    const s = Math.round((bar * 4 + k) * BEAT * fs);
    for (let i = 0; i < 0.2 * fs && s + i < len; i++) duck[s + i] = Math.min(duck[s + i], 0.4 + 0.6 * (i / (0.2 * fs)) ** 0.8);
  }
  const ml = new Float32Array(len), mr = new Float32Array(len), sl = new Float32Array(len), sr = new Float32Array(len);
  const echo = Math.round(BEAT * 0.75 * fs);
  for (let i = 0; i < len; i++) {
    const e1 = i >= echo ? lead[i - echo] * 0.13 : 0, e2 = i >= echo * 2 ? lead[i - echo * 2] * 0.08 : 0;
    const vl = lead[i] * 0.74 + dl[i] * 0.3 + dr[i] * 0.05 + h[i] * 0.2, vr = lead[i] * 0.74 + dr[i] * 0.3 + dl[i] * 0.05 + h[i] * 0.15;
    const k = duck[i], low = b.bass[i] * 0.72 * k + d.kick[i] * 0.92;
    ml[i] = vl + e1 + low + d.clap[i] * 0.62 + d.hat[i] * 0.85 + (b.padL[i] * 0.85 + b.arpL[i] * 0.8 + b.arpR[i] * 0.16) * k + b.keys[i] * 0.42;
    mr[i] = vr + e2 + low + d.clap[i] * 0.62 + d.hatR[i] * 0.85 + (b.padR[i] * 0.85 + b.arpR[i] * 0.8 + b.arpL[i] * 0.16) * k + b.keys[i] * 0.36;
    sl[i] = vl * 0.32 + e2 + d.clap[i] * 0.22 + b.arpL[i] * 0.4 + b.keys[i] * 0.12;
    sr[i] = vr * 0.32 + e1 + d.clap[i] * 0.22 + b.arpR[i] * 0.4 + b.keys[i] * 0.12;
  }
  const [wl, wr] = reverb(sl, sr, fs, 1.7, 0.024);
  run(run(wl, highpass(fs, 320)), highshelf(fs, 6000, 3)); run(run(wr, highpass(fs, 320)), highshelf(fs, 6000, 3));
  for (let i = 0; i < len; i++) { ml[i] += wl[i] * 0.9; mr[i] += wr[i] * 0.9; }
  for (const x of [ml, mr]) {
    run(run(run(x, peak(fs, 260, 0.8, -2)), highshelf(fs, 8500, 3.5)), highpass(fs, 32));
  }
  scaleTo([ml, mr], fs, -12.5);
  for (const x of [ml, mr]) for (let i = 0; i < len; i++) x[i] = Math.tanh(x[i] * 1.05) / 1.05;
  limit(ml, mr, fs, 0.86);
  scaleTo([rl, rr], fs, -21.5);
  const top = truePeak([rl, rr]);
  if (top > -1) { const g = 10 ** ((-1 - top) / 20); for (const x of [rl, rr]) for (let i = 0; i < len; i++) x[i] *= g; }
  for (const x of [rl, rr, ml, mr]) for (let i = 0, f = Math.round(0.25 * fs); i < f; i++) x[len - 1 - i] *= i / f;
  return { sampleRate: fs, raw: [rl, rr], mixed: [ml, mr], rawLate: DEMO_RAW_LATE, bpm: BPM };
}
