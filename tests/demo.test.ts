import { describe, expect, it } from 'vitest';
import { DEMO_RAW_LATE, renderDemo } from '../src/demo/synth';
import { findOffset } from '../src/dsp/align';
import { BANDS, extractFeatures } from '../src/dsp/features';
import { measureLoudness, truePeak } from '../src/dsp/loudness';
import { measureStereo } from '../src/dsp/stereo';

const d = renderDemo(), fs = d.sampleRate;
describe('built-in demo', () => {
  const raw = measureLoudness(d.raw, fs), mixed = measureLoudness(d.mixed, fs);
  it('has no NaN and never clips', () => {
    for (const x of [...d.raw, ...d.mixed]) expect(x.every(Number.isFinite)).toBe(true);
    expect(truePeak(d.raw)).toBeLessThan(-0.5); expect(truePeak(d.mixed)).toBeLessThan(-0.5);
  });
  it('MIXED is louder, steadier, brighter and wider than RAW', () => {
    expect(mixed.integrated - raw.integrated).toBeGreaterThan(6);
    expect(raw.range).toBeGreaterThan(mixed.range + 2);
    const top = (c: Float32Array[], l: number) => { const f = extractFeatures(c, fs, l); let s = 0; for (let i = 0; i < f.frames; i++) for (let b = 24; b < BANDS; b++) s += f.spectrum[i * BANDS + b]; return s; };
    expect(top(d.mixed, mixed.integrated)).toBeGreaterThan(top(d.raw, raw.integrated) * 2);
    expect(measureStereo(...d.raw, fs).correlation).toBeGreaterThan(0.95);
    const w = measureStereo(...d.mixed, fs); expect(w.correlation).toBeLessThan(0.8); expect(w.monoDrop).toBeGreaterThan(-3);
  });
  it('its late RAW take is found automatically', () => { expect(Math.abs(findOffset(d.raw, d.mixed, fs).offset - DEMO_RAW_LATE) * 1000).toBeLessThan(1); });
});
