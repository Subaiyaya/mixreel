import { renderDemo } from './demo/synth';
import { findOffset, type Alignment } from './dsp/align';
import { extractFeatures, type Features } from './dsp/features';
import { measureLoudness, truePeak, type Loudness } from './dsp/loudness';
import { measureStereo, type StereoReport } from './dsp/stereo';
import { encodeMp3, encodeWav, toBase64, type Quality } from './export/encode';
import mp3Wasm from 'wasm-media-encoders/wasm/mp3?url';

export interface Analysis { loudness: Loudness; truePeak: number; stereo: StereoReport; features: Features }
type Channels = Float32Array<ArrayBuffer>[];
export interface Jobs {
  demo: { in: null; out: { sampleRate: number; raw: Channels; mixed: Channels } };
  analyze: { in: { ch: Channels; fs: number }; out: { ch: Channels; analysis: Analysis } };
  align: { in: { raw: Channels; mixed: Channels; fs: number }; out: { raw: Channels; mixed: Channels; alignment: Alignment } };
  encode: { in: { raw: Channels; mixed: Channels; fs: number; quality: Quality }; out: { raw: string; mixed: string; mime: string } };
}

const post = (id: number, body: object, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage({ id, ...body }, transfer);
const bufs = (...c: Channels[]) => c.flat().map((x) => x.buffer);

const run: { [K in keyof Jobs]: (id: number, d: Jobs[K]['in']) => Promise<[Jobs[K]['out'], Transferable[]]> } = {
  async demo() {
    const d = renderDemo();
    const raw = d.raw as Channels, mixed = d.mixed as Channels;
    return [{ sampleRate: d.sampleRate, raw, mixed }, bufs(raw, mixed)];
  },
  async analyze(_, { ch, fs }) {
    const loudness = measureLoudness(ch, fs);
    const analysis = { loudness, truePeak: truePeak(ch), stereo: measureStereo(ch[0], ch[1], fs), features: extractFeatures(ch, fs, loudness.integrated) };
    return [{ ch, analysis }, bufs(ch)];
  },
  async align(_, { raw, mixed, fs }) {
    return [{ raw, mixed, alignment: findOffset(raw, mixed, fs) }, bufs(raw, mixed)];
  },
  async encode(id, { raw, mixed, fs, quality }) {
    const one = async (ch: Channels, base: number) => {
      const p = (v: number) => post(id, { progress: base + v / 2 });
      const bytes = quality === 'wav' ? encodeWav(ch, fs) : await encodeMp3(ch, fs, quality === 'mp3-192' ? 192 : 128, mp3Wasm, p);
      p(1);
      return toBase64(bytes);
    };
    return [{ raw: await one(raw, 0), mixed: await one(mixed, 0.5), mime: quality === 'wav' ? 'audio/wav' : 'audio/mpeg' }, []];
  },
};

self.onmessage = async (e: MessageEvent<{ id: number; job: keyof Jobs; data: never }>) => {
  const { id, job, data } = e.data;
  try {
    const [out, transfer] = await run[job](id, data);
    post(id, { ok: true, out }, transfer);
  } catch (err) {
    post(id, { ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
