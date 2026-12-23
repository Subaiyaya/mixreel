import { describe, expect, it } from 'vitest';
import { extractFeatures, BANDS } from '../src/dsp/features';
import { matchGains, measureLoudness, truePeak } from '../src/dsp/loudness';
import { measureStereo } from '../src/dsp/stereo';
import { FS, noise, sine } from './helpers';

const db = (v: number) => 10 ** (v / 20);
const join = (...p: Float32Array[]) => { const o = new Float32Array(p.reduce((a, b) => a + b.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };

describe('ITU-R BS.1770 loudness', () => {
  it('reads -3.01 LUFS for a 0 dBFS 997 Hz sine in one channel (the standard’s own check)', () => {
    expect(measureLoudness([sine(997, 10)], FS).integrated).toBeCloseTo(-3.01, 1);
  });
  // EBU Tech 3341 cases 1-3: stereo 1 kHz sines.
  it('EBU 3341 case 1: -23 dBFS stereo sine reads -23 LUFS', () => {
    const x = sine(1000, 20, db(-23)); expect(Math.abs(measureLoudness([x, x], FS).integrated + 23)).toBeLessThan(0.1);
  });
  it('EBU 3341 case 3: relative gate ignores the quiet parts', () => {
    const x = join(sine(1000, 10, db(-36)), sine(1000, 60, db(-23)), sine(1000, 10, db(-36)));
    expect(Math.abs(measureLoudness([x, x], FS).integrated + 23)).toBeLessThan(0.1);
  });
  it('gives the same reading at 44.1 kHz and 48 kHz', () => {
    const a = sine(1000, 8, 0.2, 44100), b = sine(1000, 8, 0.2, 48000);
    expect(Math.abs(measureLoudness([a, a], 44100).integrated - measureLoudness([b, b], 48000).integrated)).toBeLessThan(0.05);
  });
  it('EBU 3342 case 1: 10 LU steps give a 10 LU range', () => {
    const x = join(sine(1000, 20, db(-20)), sine(1000, 20, db(-30)));
    expect(Math.abs(measureLoudness([x, x], FS).range - 10)).toBeLessThan(1);
  });
  it('tracks short-term loudness over time', () => {
    const x = join(sine(1000, 5, db(-30)), sine(1000, 5, db(-14))), r = measureLoudness([x, x], FS);
    expect(r.shortTermMax).toBeCloseTo(-14, 0); expect(r.shortTerm[40]).toBeCloseTo(-30, 0);
  });
  it('returns -Infinity for silence instead of NaN', () => {
    expect(measureLoudness([new Float32Array(FS * 2)], FS).integrated).toBe(-Infinity);
  });
});

describe('true peak', () => {
  it('finds the peak hiding between samples', () => {
    const x = sine(FS / 4, 0.5, 1, FS, Math.PI / 4); // every sample sits at -3 dBFS
    expect(Math.max(...x)).toBeCloseTo(0.707, 2);
    expect(Math.abs(truePeak([x]))).toBeLessThan(0.3);
  });
  it('matches the sample peak for low frequencies', () => { expect(truePeak([sine(100, 0.5, 0.5)])).toBeCloseTo(-6.02, 1); });
});

describe('loudness match', () => {
  it('brings both takes to the quieter one and never boosts', () => {
    const quiet = sine(1000, 5, db(-28)), loud = sine(1000, 5, db(-12));
    const L = (x: Float32Array) => measureLoudness([x, x], FS).integrated, g = matchGains(L(quiet), L(loud));
    expect(g.raw).toBe(1); expect(g.mixed).toBeLessThan(1);
    expect(Math.abs(L(loud.map((v) => v * g.mixed)) - L(quiet))).toBeLessThan(0.05);
  });
  it('does nothing when one side is silent', () => { expect(matchGains(-Infinity, -12)).toEqual({ raw: 1, mixed: 1 }); });
});

describe('phone mono check', () => {
  const a = noise(FS * 4, 3), b = noise(FS * 4, 12345);
  it('identical channels lose nothing', () => { const r = measureStereo(a, a, FS); expect(r.correlation).toBeCloseTo(1, 5); expect(r.monoDrop).toBeCloseTo(0, 3); });
  it('unrelated channels lose 3 dB', () => { const r = measureStereo(a, b, FS); expect(Math.abs(r.correlation)).toBeLessThan(0.02); expect(r.monoDrop).toBeCloseTo(-3.01, 1); });
  it('opposite channels vanish', () => { const r = measureStereo(a, a.map((v) => -v), FS); expect(r.correlation).toBeCloseTo(-1, 5); expect(r.monoDrop).toBeLessThan(-40); });
  it('points at the moment that breaks', () => {
    const r2 = a.slice(); for (let i = FS * 2; i < FS * 2.6; i++) r2[i] = -r2[i];
    const r = measureStereo(a, r2, FS); expect(r.worst).toBeLessThan(-0.9); expect(r.worstAt).toBeGreaterThan(1.9); expect(r.worstAt).toBeLessThan(2.7);
  });
  it('locates the damage by band', () => {
    const lo = sine(60, 3, 0.4), hi = sine(8000, 3, 0.4), l = lo.map((v, i) => v + hi[i]), r = lo.map((v, i) => v - hi[i]), m = measureStereo(l, r, FS);
    expect(m.bands.low).toBeGreaterThan(-0.2); expect(m.bands.high).toBeLessThan(-20);
  });
});

describe('visual features', () => {
  it('puts a tone in the right band and nowhere else', () => {
    const f = extractFeatures([sine(1000, 1, 0.3)], FS, -16), row = [...f.spectrum.slice(15 * BANDS, 16 * BANDS)];
    const want = Math.floor((Math.log(1000 / 55) / Math.log(17000 / 55)) * BANDS);
    expect(Math.abs(row.indexOf(Math.max(...row)) - want)).toBeLessThanOrEqual(1);
    expect(row[BANDS - 1]).toBeLessThan(40);
  });
});
