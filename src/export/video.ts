import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import type { Features } from '../dsp/features';
import { measureLoudness, truePeak } from '../dsp/loudness';
import { Stage, clipTear, type Art, type ClipText } from '../stage/stage';
import { mixdown, type Segment } from './timeline';

export type VideoFormat = 'mp4' | 'webm';
export const CLIP_FPS = 30;
export const SIZES = { tall: [1080, 1920], wide: [1920, 1080] } as const;
export type Shape = keyof typeof SIZES;
const VIDEO_BITRATE = 9_000_000, AUDIO_BITRATE = 192_000;

const audioOf = (f: VideoFormat) => (f === 'mp4' ? 'aac' : 'opus') as 'aac' | 'opus';

async function videoCodec(f: VideoFormat, w: number, h: number) {
  const o = { width: w, height: h, bitrate: VIDEO_BITRATE, frameRate: CLIP_FPS };
  for (const c of f === 'mp4' ? (['avc'] as const) : (['vp9', 'vp8'] as const)) if (await canEncodeVideo(c, o)) return c;
  return null;
}

/** What this browser can really encode. MP4 first: X and Instagram only take MP4. */
export async function videoFormats(): Promise<VideoFormat[]> {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') return [];
  const out: VideoFormat[] = [];
  for (const f of ['mp4', 'webm'] as const) {
    const ok = await Promise.all([videoCodec(f, 1080, 1920), canEncodeAudio(audioOf(f), { numberOfChannels: 2, sampleRate: 48000, bitrate: AUDIO_BITRATE })]).catch(() => [null, false]);
    if (ok[0] && ok[1]) out.push(f);
  }
  return out;
}

export interface ClipJob {
  art: Art; shape: Shape; format: VideoFormat;
  raw: { ch: Float32Array[]; features: Features }; mixed: { ch: Float32Array[]; features: Features };
  sampleRate: number; offset: number; start: number; length: number; segments: Segment[];
  gains: { raw: number; mixed: number }; text: Omit<ClipText, 'clip' | 'length' | 'segments'>;
}

/** Soundtrack for a clip, lifted towards -14 LUFS but never past -1 dBTP. */
export function clipAudio(o: Pick<ClipJob, 'raw' | 'mixed' | 'sampleRate' | 'offset' | 'start' | 'length' | 'segments' | 'gains'>): Float32Array[] {
  const ch = mixdown({ raw: o.raw.ch, mixed: o.mixed.ch, sampleRate: o.sampleRate, offset: o.offset, start: o.start, length: o.length, segments: o.segments, gains: o.gains });
  const lufs = measureLoudness(ch, o.sampleRate).integrated, tp = truePeak(ch);
  if (Number.isFinite(lufs) && Number.isFinite(tp)) {
    const g = 10 ** (Math.min(-14 - lufs, -1 - tp) / 20);
    for (const x of ch) for (let i = 0; i < x.length; i++) x[i] *= g;
  }
  return ch;
}

export async function renderClip(job: ClipJob, onProgress: (p: number) => void, signal: AbortSignal): Promise<Blob> {
  const [w, h] = SIZES[job.shape];
  const codec = await videoCodec(job.format, w, h);
  if (!codec) throw new Error('codec');
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const x = canvas.getContext('2d', { alpha: false })!;
  const stage = new Stage(job.art);
  const out = new Output({ format: job.format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec, bitrate: VIDEO_BITRATE, keyFrameInterval: 1 });
  const sound = new AudioBufferSource({ codec: audioOf(job.format), bitrate: AUDIO_BITRATE });
  out.addVideoTrack(video, { frameRate: CLIP_FPS });
  out.addAudioTrack(sound);
  out.setMetadataTags({ title: job.text.title, comment: 'Made with MixReel' });
  await out.start();
  try {
    const ch = clipAudio(job);
    const buf = new AudioBuffer({ numberOfChannels: 2, length: ch[0].length, sampleRate: job.sampleRate });
    ch.forEach((c, i) => buf.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    // WebCodecs encoders want 48 kHz for Opus; resample once, offline.
    const rate = 48000, off = new OfflineAudioContext(2, Math.round((ch[0].length * rate) / job.sampleRate), rate), node = off.createBufferSource();
    node.buffer = buf; node.connect(off.destination); node.start();
    const feed = off.startRendering().then((b) => sound.add(b)).then(() => sound.close());
    const frames = Math.round(job.length * CLIP_FPS);
    let last = performance.now();
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const t = i / CLIP_FPS, { tear, since } = clipTear(job.segments, t);
      stage.draw(x, w, h, { t: job.start + t, raw: job.raw.features, mixed: job.mixed.features, offset: job.offset, tear, since, active: true },
        { ...job.text, segments: job.segments, clip: t, length: job.length });
      await video.add(t, 1 / CLIP_FPS);
      // Give the page a breath so the progress bar and Cancel stay alive.
      if (performance.now() - last > 60) { onProgress(i / frames); await new Promise((r) => setTimeout(r)); last = performance.now(); }
    }
    video.close();
    await feed;
    await out.finalize();
  } catch (e) {
    await out.cancel().catch(() => {});
    throw e;
  }
  onProgress(1);
  return new Blob([out.target.buffer!], { type: job.format === 'mp4' ? 'video/mp4' : 'video/webm' });
}
