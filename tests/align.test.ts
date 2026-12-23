import { describe, expect, it } from 'vitest';
import { findOffset } from '../src/dsp/align';
import { highshelf, lowpass, peak, run } from '../src/dsp/biquad';
import { FS, noise, shift, song } from './helpers';

const base = song(12);
/** A crude "mix": different EQ, saturation and level, so the files are clearly not identical. */
const mix = (x: Float32Array) => { const y = run(run(x.slice(), peak(FS, 300, 1, -6)), highshelf(FS, 6000, 8)); return y.map((v) => Math.tanh(v * 2.5) * 0.7); };
const mixed = mix(base);

describe('cross-correlation alignment', () => {
  for (const ms of [37, -120, 0, 3.4, 850, -2400]) {
    it(`recovers ${ms} ms within 1 ms, through EQ and saturation`, () => {
      const raw = run(shift(base, ms), lowpass(FS, 5000));
      const r = findOffset([raw, raw], [mixed, mixed], FS);
      expect(Math.abs(r.offset * 1000 - ms)).toBeLessThan(1);
      expect(r.confidence).toBeGreaterThan(0.35);
      expect(r.inverted).toBe(false);
    });
  }
  it('is sample accurate when the files are otherwise identical', () => {
    const raw = shift(base, 37);
    expect(Math.round(findOffset([raw], [base], FS).offset * FS)).toBe(Math.round(0.037 * FS));
  });
  it('notices flipped polarity', () => {
    const raw = shift(base, 37).map((v) => -v);
    const r = findOffset([raw], [mixed], FS);
    expect(r.inverted).toBe(true);
    expect(Math.abs(r.offset * 1000 - 37)).toBeLessThan(1);
  });
  it('survives background noise', () => {
    const n = noise(base.length, 99), raw = shift(base, -120).map((v, i) => v + n[i] * 0.05);
    expect(Math.abs(findOffset([raw], [mixed], FS).offset * 1000 + 120)).toBeLessThan(1);
  });
  it('reports low confidence for unrelated audio and for silence', () => {
    const other = noise(base.length, 5);
    expect(findOffset([other], [mixed], FS).confidence).toBeLessThan(0.2);
    expect(findOffset([new Float32Array(FS * 3)], [mixed], FS)).toEqual({ offset: 0, confidence: 0, inverted: false });
  });
});
