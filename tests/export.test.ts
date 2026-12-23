import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { css, font, js } from 'virtual:review-assets';
import { describe, expect, it } from 'vitest';
import { encodeMp3, encodeWav, estimateHtmlBytes, toBase64 } from '../src/export/encode';
import { buildReview, fileSlug, type ReviewMeta } from '../src/export/review';
import { cutSegments, mixdown, parseCuts, rhythmSegments, sideAt, sliceChannels } from '../src/export/timeline';
import { clock, parseNotes, toFile, toText } from '../src/review/notes';
import { FS, sine } from './helpers';

const meta: ReviewMeta = {
  app: 'MixReel', format: 1, id: 'id-1', title: '</title><script>alert(1)</script> 夜', mixer: '"><img src=x onerror=alert(1)>', version: 'v2', lang: 'ja', duration: 4,
  offsetMs: 37.1, gains: { raw: 1, mixed: 0.36 }, lufs: { raw: -21.5, mixed: -12.6 }, matched: true, created: '2026-12-23T00:00:00.000Z',
};
const page = (m = meta, mime = 'audio/wav', raw = 'UkFX', mixed = 'TUlY') => buildReview(m, { mime, raw, mixed }, { js, css, font }).join('');

describe('client-review.html', () => {
  const html = page();
  it('is one self-contained file: no external requests at all', () => {
    expect(html).not.toMatch(/(?:src|href)=["'](?!data:)/);
    expect(html).not.toMatch(/url\((?!data:)/);
    expect(html).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
    expect(html).toContain("default-src 'none'"); expect(html).not.toContain('connect-src');
  });
  it('carries both takes, the settings and the player', () => {
    expect(html).toContain('id="audio-raw" controls preload="none" src="data:audio/wav;base64,UkFX"');
    expect(html).toContain('id="audio-mixed" controls preload="none" src="data:audio/wav;base64,TUlY"');
    const json = /<script id="meta" type="application\/json">(.*?)<\/script>/s.exec(html)![1];
    expect(JSON.parse(json)).toEqual(meta);
    expect(html).toContain('lang="ja"'); expect(html.trimEnd().endsWith('</html>')).toBe(true);
  });
  it('escapes hostile titles', () => {
    expect(html).not.toContain('<script>alert(1)'); expect(html).not.toContain('<img src=x');
    expect(html.match(/<script/g)!.length).toBe(2); expect(html.match(/<\/script>/g)!.length).toBe(2);
  });
  it('contains no personal paths or emails', () => { expect(js + css).not.toMatch(/[A-Z]:\\|Users|@[a-z]+\.(com|tw)/); });
  it('makes safe file names', () => {
    expect(fileSlug('夜に/駆ける: v2?')).toBe('夜に-駆ける-v2'); expect(fileSlug('../..')).toBe('mix'); expect(fileSlug('  ')).toBe('mix');
  });
});

describe('audio packing', () => {
  const tone = [sine(440, 2, 0.4), sine(660, 2, 0.4)];
  it('writes a valid 16-bit WAV', () => {
    const w = encodeWav(tone, FS), v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe('RIFF'); expect(v.getUint32(24, true)).toBe(FS); expect(v.getUint32(40, true)).toBe(tone[0].length * 4); expect(w.length).toBe(44 + tone[0].length * 4);
  });
  it('writes MP3 frames near the promised bitrate', async () => {
    const wasm = readFileSync(createRequire(import.meta.url).resolve('wasm-media-encoders').replace(/dist.*/, 'wasm/mp3.wasm'));
    let p = 0; const m = await encodeMp3(tone, FS, 192, new Uint8Array(wasm), (v) => { p = v; });
    let i = 0; while (!(m[i] === 0xff && (m[i + 1] & 0xe0) === 0xe0)) i++;
    expect(i).toBeLessThan(10); expect(p).toBe(1); expect(Math.abs(m.length / 48000 - 1)).toBeLessThan(0.08);
  });
  it('base64 round-trips across chunk edges', () => {
    const b = Uint8Array.from({ length: 24576 * 2 + 1 }, (_, i) => (i * 7) & 255);
    expect(Buffer.from(toBase64(b), 'base64').equals(Buffer.from(b))).toBe(true);
  });
  it('estimates the size of the finished page', () => {
    const w = toBase64(encodeWav(tone, FS)), real = Buffer.byteLength(page(meta, 'audio/wav', w, w));
    expect(Math.abs(estimateHtmlBytes('wav', 2, FS) / real - 1)).toBeLessThan(0.05);
  });
});

describe('switching timeline', () => {
  it('alternates from RAW and folds a short tail into the last part', () => {
    expect(rhythmSegments(15, 4).map((s) => [s.start, s.end, s.side])).toEqual([[0, 4, 'raw'], [4, 8, 'mixed'], [8, 12, 'raw'], [12, 15, 'mixed']]);
    expect(rhythmSegments(9, 4).map((s) => s.end)).toEqual([4, 9]);
  });
  it('accepts custom points in any order and drops impossible ones', () => {
    expect(parseCuts('4, 8.5、0:12  abc -3')).toEqual([4, 8.5, 12]);
    const s = cutSegments(10, [8, 4, 4, 0, 99]); expect(s.map((x) => x.end)).toEqual([4, 8, 10]);
    expect(sideAt(s, 3.9)).toBe('raw'); expect(sideAt(s, 4)).toBe('mixed'); expect(sideAt(s, 9)).toBe('raw');
    expect(cutSegments(10, [])).toEqual([{ start: 0, end: 10, side: 'raw' }]);
  });
  it('slices past both ends with silence', () => { expect([...sliceChannels([Float32Array.of(1, 2, 3)], -1, 5, 2)[0]]).toEqual([0, 2, 4, 6, 0]); });
  it('mixdown applies offset and gains, and switches where asked', () => {
    const fs = 1000, raw = new Float32Array(4000).fill(0.5), mixed = new Float32Array(4000).fill(0.8);
    raw.fill(0, 0, 100);
    const [x] = mixdown({ raw: [raw], mixed: [mixed], sampleRate: fs, offset: 0.1, start: 0, length: 2, segments: cutSegments(2, [1]), gains: { raw: 1, mixed: 0.5 } });
    expect(x.length).toBe(2000); expect(x[500]).toBeCloseTo(0.5); expect(x[100]).toBeCloseTo(0.5); expect(x[1500]).toBeCloseTo(0.4); expect(x[0]).toBe(0);
    let jump = 0; for (let i = 900; i < 1100; i++) jump = Math.max(jump, Math.abs(x[i] - x[i - 1])); expect(jump).toBeLessThan(0.02);
  });
});

describe('client notes', () => {
  const notes = [{ id: 'b', t: 72.4, side: 'mixed' as const, text: '副歌人聲可以再亮一點' }, { id: 'a', t: 5, side: 'raw' as const, text: 'ok\nhere' }];
  const f = toFile({ id: 'x', title: '夜', version: 'v2' }, ' Mio ', 'changes', notes, new Date(0));
  it('formats clocks', () => { expect(clock(72.4)).toBe('01:12'); expect(clock(3725)).toBe('1:02:05'); expect(clock(-1)).toBe('00:00'); });
  it('exports a readable list in time order', () => {
    expect(toText(f, 'zh')).toBe('夜 (v2)\n來自: Mio\n✎ 需要修改\n\n00:05 ok / here (RAW)\n01:12 副歌人聲可以再亮一點\n');
    expect(toText(toFile({ id: 'x', title: 't', version: '' }, '', null, []), 'en')).toBe('t\n\nNo notes\n');
  });
  it('round-trips through JSON and rejects anything else', () => {
    expect(parseNotes(JSON.stringify(f))).toEqual(f);
    for (const bad of ['', '{}', '[]', 'null', '{"app":"MixReel"}']) expect(parseNotes(bad)).toBeNull();
    expect(parseNotes(JSON.stringify({ ...f, notes: [{ seconds: 'x' }, { seconds: 1, text: 5 }] }))!.notes).toEqual([{ time: '00:01', seconds: 1, heard: 'mixed', text: '' }]);
  });
});
