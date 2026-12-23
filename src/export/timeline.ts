import type { Side } from '../audio/player';

export interface Segment { start: number; end: number; side: Side }

/** Alternates RAW/MIXED every `every` seconds, always opening on RAW and never leaving a sliver at the end. */
export function rhythmSegments(length: number, every: number): Segment[] {
  const out: Segment[] = [];
  for (let t = 0, i = 0; t < length - 1e-6; t += every, i++) {
    if (i && length - t < every * 0.4) { out[out.length - 1].end = length; break; }
    out.push({ start: t, end: Math.min(length, t + every), side: i % 2 ? 'mixed' : 'raw' });
  }
  return out;
}

/** Switches at the given clip-relative seconds. */
export function cutSegments(length: number, cuts: number[]): Segment[] {
  const pts = [...new Set(cuts.map((c) => Math.round(c * 1000) / 1000))].filter((c) => c > 0.05 && c < length - 0.05).sort((a, b) => a - b);
  const edges = [0, ...pts, length];
  return edges.slice(1).map((end, i) => ({ start: edges[i], end, side: i % 2 ? 'mixed' : 'raw' }) as Segment);
}

/** Reads "4, 8.5 0:12" into seconds. */
export function parseCuts(text: string): number[] {
  return text.split(/[\s,、，;；]+/).filter(Boolean).map((p) => {
    const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(p);
    return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : NaN;
  }).filter((n) => Number.isFinite(n));
}

export function sideAt(segs: Segment[], t: number): Side {
  for (const s of segs) if (t < s.end) return s.side;
  return segs[segs.length - 1]?.side ?? 'raw';
}

/** Copies `len` samples starting at `from` (may be negative or run past the end; gaps are silence). */
export function sliceChannels(ch: Float32Array[], from: number, len: number, gain = 1): Float32Array[] {
  return ch.map((x) => {
    const out = new Float32Array(len), lo = Math.max(0, -from), hi = Math.min(len, x.length - from);
    for (let i = lo; i < hi; i++) out[i] = x[from + i] * gain;
    return out;
  });
}

export interface MixdownInput {
  raw: Float32Array[]; mixed: Float32Array[]; sampleRate: number;
  offset: number; start: number; length: number; segments: Segment[]; gains: { raw: number; mixed: number };
}

/** Renders the switched soundtrack: aligned, gain matched, 10 ms crossfades at every cut, short fades at both ends. */
export function mixdown(o: MixdownInput): Float32Array[] {
  const fs = o.sampleRate, n = Math.round(o.length * fs), from = Math.round(o.start * fs);
  const a = sliceChannels(o.raw, from + Math.round(o.offset * fs), n, o.gains.raw);
  const b = sliceChannels(o.mixed, from, n, o.gains.mixed);
  const step = 1 / (0.01 * fs), fade = Math.round(0.02 * fs);
  let w = o.segments[0]?.side === 'mixed' ? 1 : 0, k = 0, top = 0;
  const out = a.map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    while (k < o.segments.length - 1 && i / fs >= o.segments[k].end) k++;
    const target = o.segments[k]?.side === 'mixed' ? 1 : 0;
    w = target > w ? Math.min(1, w + step) : Math.max(target, w - step);
    const edge = Math.min(1, i / fade, (n - 1 - i) / fade);
    for (let c = 0; c < out.length; c++) {
      const v = (a[c][i] * (1 - w) + b[c][i] * w) * edge;
      out[c][i] = v;
      if (Math.abs(v) > top) top = Math.abs(v);
    }
  }
  if (top > 0.98) for (const x of out) for (let i = 0; i < n; i++) x[i] *= 0.98 / top;
  return out;
}
