import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { freemem } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain' };

export function serve() {
  const dist = join(root, 'dist');
  const s = createServer((q, r) => {
    const p = normalize(join(dist, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')));
    if (!p.startsWith(dist) || !existsSync(p) || !statSync(p).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); createReadStream(p).pipe(r);
  });
  return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() })));
}

/** One muted, isolated, headless Edge. Refuses to start when memory is short. */
export async function browser() {
  const free = freemem() / 2 ** 30;
  if (free < 3) throw new Error(`Only ${free.toFixed(1)} GB of memory free, need 3 GB`);
  console.log(`free memory ${free.toFixed(1)} GB`);
  return chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio', '--autoplay-policy=user-gesture-required'] });
}

/** Second mute: everything sent to the speakers passes a zero gain. */
export const SILENCE = () => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && this.context instanceof AudioContext) {
      const c = this.context;
      if (!c.__mute) { c.__mute = c.createGain(); c.__mute.gain.value = 0; connect.call(c.__mute, to); c.__tap = c.createAnalyser(); c.__tap.fftSize = 2048; c.__tap.smoothingTimeConstant = 0; window.__ctx = c; }
      connect.call(this, c.__tap); return connect.call(this, c.__mute, ...rest);
    }
    return connect.call(this, to, ...rest);
  };
};
export const SIZES = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } };
export async function open(b, size, url, o = {}) {
  const ctx = await b.newContext({ viewport: SIZES[size], deviceScaleFactor: size === 'mobile' ? 2 : 1, isMobile: size === 'mobile', hasTouch: size === 'mobile', locale: 'zh-TW', acceptDownloads: true, ...o });
  await ctx.addInitScript(SILENCE);
  const page = await ctx.newPage(), errors = [], outside = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { if (!/^(data|blob|file):/.test(r.url()) && !r.url().startsWith(url.startsWith('http') ? new URL(url).origin : '\0')) outside.push(r.url()); });
  await page.goto(url);
  return { ctx, page, errors, outside };
}
export const demoReady = (p) => p.waitForFunction(() => document.getElementById('offset').textContent.startsWith('+') && !document.getElementById('exportReview').disabled && document.getElementById('exportVideo').disabled === false, null, { timeout: 30000 });
export const dir = (p) => { mkdirSync(p, { recursive: true }); return p; };
