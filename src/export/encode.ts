import { createEncoder } from 'wasm-media-encoders';

export type Quality = 'mp3-128' | 'mp3-192' | 'wav';

export function bytesPerSecond(q: Quality, fs: number): number {
  return q === 'wav' ? fs * 4 : q === 'mp3-192' ? 24000 : 16000;
}

/** Final .html size: two tracks, base64 overhead, plus the page itself. */
export function estimateHtmlBytes(q: Quality, seconds: number, fs: number): number {
  return Math.round(bytesPerSecond(q, fs) * seconds * 2 * (4 / 3) + 60_000);
}

export function encodeWav(ch: Float32Array[], fs: number): Uint8Array<ArrayBuffer> {
  const n = ch[0].length, out = new Uint8Array(44 + n * 4), v = new DataView(out.buffer);
  const tag = (o: number, s: string) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, fs, true); v.setUint32(28, fs * 4, true);
  v.setUint16(32, 4, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, n * 4, true);
  const l = ch[0], r = ch[1] ?? ch[0];
  for (let i = 0, o = 44; i < n; i++, o += 4) {
    v.setInt16(o, Math.max(-1, Math.min(1, l[i])) * 32767, true);
    v.setInt16(o + 2, Math.max(-1, Math.min(1, r[i])) * 32767, true);
  }
  return out;
}

export async function encodeMp3(ch: Float32Array[], fs: number, kbps: 128 | 192, wasm: string | ArrayBuffer | Uint8Array, onProgress?: (p: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const enc = await createEncoder('audio/mpeg', wasm);
  const rate = fs === 44100 || fs === 48000 || fs === 32000 ? fs : 48000;
  enc.configure({ channels: 2, sampleRate: fs, bitrate: kbps, outputSampleRate: rate });
  const chunks: Uint8Array[] = [], n = ch[0].length, hop = 1152 * 40, l = ch[0], r = ch[1] ?? ch[0];
  let size = 0;
  const push = (b: Uint8Array) => { chunks.push(b.slice()); size += b.length; };
  for (let i = 0; i < n; i += hop) {
    push(enc.encode([l.subarray(i, i + hop), r.subarray(i, i + hop)]));
    onProgress?.(Math.min(1, (i + hop) / n));
  }
  push(enc.finalize());
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

export function toBase64(b: Uint8Array): string {
  const parts: string[] = [], step = 3 * 8192;
  for (let i = 0; i < b.length; i += step) parts.push(btoa(String.fromCharCode(...b.subarray(i, i + step))));
  return parts.join('');
}
