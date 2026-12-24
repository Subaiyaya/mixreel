// Full walk-through on the production build. node e2e/run.mjs <outdir>
import { existsSync, readFileSync, statSync } from 'node:fs';
import { freemem } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SIZES, browser, demoReady, dir, open, serve } from './lib.mjs';

const out = dir(process.argv[2] ?? join(import.meta.dirname, '../.tmp/e2e'));
const checks = [];
const ok = (who, name, pass, info = '') => { checks.push({ who, name, pass: !!pass, info: String(info) }); console.log(`${pass ? 'PASS' : 'FAIL'} [${who}] ${name} ${info}`); };
const text = (p, id) => p.textContent(`#${id}`);
/** RMS and share of energy above 5 kHz of what would have reached the speakers. */
const listen = (p) => p.evaluate(async () => {
  const a = window.__ctx.__tap, t = new Float32Array(2048), f = new Float32Array(1024); let e = 0, hi = 0, all = 0;
  for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 45)); a.getFloatTimeDomainData(t); a.getFloatFrequencyData(f); for (const v of t) e += v * v; f.forEach((d, k) => { const q = 10 ** (d / 10); all += q; if (k * a.context.sampleRate / 2048 > 5000) hi += q; }); }
  return { db: 10 * Math.log10(e / (12 * 2048) + 1e-12), bright: hi / all };
});
const layout = (p) => p.evaluate((width) => {
  const small = [...document.querySelectorAll('button,a,label.lane,label.btn')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 30 || r.width < 24); }).map((e) => e.textContent.trim().slice(0, 20));
  const cut = [...document.querySelectorAll('button,h1 span,h2,legend,dt,.lg')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2).map((e) => e.textContent.trim().slice(0, 24));
  return { overflow: document.documentElement.scrollWidth - width, small, cut };
}, p.viewportSize().width);

const s = await serve(), b = await browser();
async function walk(size, video) {
  const { page: p, errors, outside, ctx } = await open(b, size, s.url);
  const shot = (n, o) => p.screenshot({ path: join(out, `${size}-${n}.png`), ...o });
  const t0 = Date.now(); await demoReady(p); ok(size, 'demo ready', true, `${Date.now() - t0} ms`);
  await p.waitForTimeout(300); await shot('01-start');
  ok(size, 'auto alignment +37 ms', Math.abs(parseFloat(await text(p, 'offset')) - 37) < 1, await text(p, 'offset'));

  await p.click('#play'); await p.waitForTimeout(900); await shot('02-raw');
  ok(size, 'opens on RAW', await p.getAttribute('#sideRaw', 'aria-pressed') === 'true');
  const raw = await listen(p);
  await p.waitForFunction(() => document.querySelector('#sideMixed').getAttribute('aria-pressed') === 'true', null, { timeout: 4000 });
  await p.waitForTimeout(450); await shot('03-mixed'); const mix = await listen(p);
  ok(size, 'flips to MIXED by itself, sound gets brighter', mix.bright > raw.bright * 3, `${raw.bright.toExponential(1)} -> ${mix.bright.toExponential(1)}`);
  ok(size, 'matched loudness while playing', Math.abs(mix.db - raw.db) < 5, `${raw.db.toFixed(1)} / ${mix.db.toFixed(1)} dB`);
  await p.click('#match'); await p.waitForTimeout(150); const loud = await listen(p);
  ok(size, 'loudness match off: MIXED jumps up', loud.db - mix.db > 5 && await text(p, 'lufsMixed') !== await text(p, 'lufsRaw'), `+${(loud.db - mix.db).toFixed(1)} dB`);
  await p.waitForTimeout(500); await p.locator('.c-loud').screenshot({ path: join(out, `${size}-04-loudness-off.png`) }); await p.click('#match');
  await p.click('#phone'); await p.waitForTimeout(200); ok(size, 'phone mono on', await p.getAttribute('#phone', 'aria-checked') === 'true' && (await listen(p)).db > -60); await p.click('#phone');
  await p.keyboard.press('a'); ok(size, 'A key selects RAW', await p.getAttribute('#sideRaw', 'aria-pressed') === 'true'); await p.keyboard.press('b');
  await p.click('#play');
  const box = await p.locator('#tape').boundingBox(); await p.mouse.click(box.x + box.width / 2, box.y + 50); await p.waitForTimeout(120);
  ok(size, 'tape seeks', /00:08/.test(await text(p, 'now')), await text(p, 'now'));
  await p.click('#plus'); ok(size, 'nudge +0.1 ms', Math.abs(parseFloat(await text(p, 'offset')) - 37.2) < 0.06, await text(p, 'offset')); await p.click('#auto');

  for (const l of ['en', 'ja', 'zh']) {
    await p.click(`[data-lang=${l}]`); await p.waitForTimeout(120);
    const g = await layout(p); ok(size, `${l}: no overflow, no clipped or tiny controls`, g.overflow <= 0 && !g.small.length && !g.cut.length, JSON.stringify(g));
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(80); await shot(`05-${l}`, { fullPage: true });
  }

  // ---- client page: export, open the real file from disk, use it
  await p.fill('#fMixer', '蘇白'); await p.click('#quality [data-v=mp3-128]');
  let wait = p.waitForEvent('download'); await p.click('#exportReview');
  const html = join(out, `${size}-client-review.html`); await (await wait).saveAs(html);
  const mb = statSync(html).size / 2 ** 20; ok(size, 'client-review.html exported', mb > 0.3, `${mb.toFixed(2)} MB`);
  const c = await open(b, size, pathToFileURL(html).href, { offline: true }); const q = c.page;
  await q.waitForSelector('.ab', { timeout: 15000 }); await q.click('.go'); await q.waitForTimeout(500);
  // Same bars for both sides, so only the side differs.
  const strip = await q.locator('.wave').boundingBox();
  const hear = async (side) => { await q.click(`.side.${side}`); await q.mouse.click(strip.x + strip.width * 0.2, strip.y + 60); await q.waitForTimeout(120); return listen(q); };
  const r1 = await hear('raw'), r2 = await hear('mixed');
  ok(size, 'client page plays and switches, offline', r1.db > -50 && r2.bright > r1.bright * 3, `${r1.db.toFixed(1)} / ${r2.db.toFixed(1)} dB, bright ${r1.bright.toExponential(1)} -> ${r2.bright.toExponential(1)}`); await q.click('.go');
  const w = await q.locator('.wave').boundingBox();
  await q.mouse.click(w.x + w.width * 0.45, w.y + 60); await q.fill('#note', '副歌人聲可以再亮一點'); await q.click('#add');
  await q.mouse.click(w.x + w.width * 0.8, w.y + 60); await q.locator('.tags button').nth(3).click(); await q.click('#add');
  await q.click('.verdict .no'); await q.fill('.end input', 'Mio'); await q.waitForTimeout(150);
  ok(size, 'two notes pinned', await q.locator('.pin').count() === 2 && await q.locator('li').count() === 2);
  await q.screenshot({ path: join(out, `${size}-06-client.png`), fullPage: true });
  await c.ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await q.click('#copy'); await q.waitForTimeout(150); ok(size, 'copy button confirms', (await text(q, 'copy')) === '複製好了');
  ok(size, 'copying says the text cannot be loaded', /只能閱讀/.test(await q.textContent('[role=status]')) && /\.json/.test(await q.textContent('[role=status]')));
  wait = q.waitForEvent('download'); await q.click('#txt'); const txt = join(out, `${size}-notes.txt`); await (await wait).saveAs(txt);
  wait = q.waitForEvent('download'); await q.click('#json'); const json = join(out, `${size}-notes.json`); await (await wait).saveAs(json);
  ok(size, 'saving JSON says to send that file', /把這個 \.json 檔傳給混音師/.test(await q.textContent('[role=status]')));
  const big = await q.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return { json: r('json').width * r('json').height, copy: r('copy').width * r('copy').height, first: r('json').top < r('copy').top, red: getComputedStyle(document.getElementById('json')).backgroundColor, plain: getComputedStyle(document.getElementById('copy')).backgroundColor }; });
  ok(size, 'JSON is the main button, above the text summary', big.first && big.json > big.copy && big.red !== big.plain, JSON.stringify(big));
  const notes = JSON.parse(readFileSync(json, 'utf8'));
  ok(size, 'notes exported with timecodes', notes.notes.length === 2 && notes.verdict === 'changes' && /00:07 副歌人聲可以再亮一點/.test(readFileSync(txt, 'utf8')), notes.notes.map((n) => n.time).join());
  await q.reload(); await q.waitForSelector('.pin'); ok(size, 'notes survive a reload', await q.locator('.pin').count() === 2);
  const g = await layout(q); ok(size, 'client page layout', g.overflow <= 0 && !g.cut.length, JSON.stringify(g));
  for (const l of ['en', 'ja', 'zh']) {
    await q.click(`[data-lang=${l}]`); await q.waitForTimeout(100); const gl = await layout(q);
    ok(size, `client page ${l}: no overflow or clipped text`, gl.overflow <= 0 && !gl.cut.length, JSON.stringify(gl)); await q.locator('.end').screenshot({ path: join(out, `${size}-06-send-${l}.png`) });
  }
  ok(size, 'client page: no errors, no network', !c.errors.length && !c.outside.length, c.errors.concat(c.outside).join(' | ')); await c.ctx.close();
  await p.setInputFiles('#fileNotes', txt); await p.waitForSelector('#toast:not([hidden])'); ok(size, 'loading the text summary asks for the .json file', /存成 JSON/.test(await text(p, 'toast')) && !(await p.isVisible('#notes')));
  await p.setInputFiles('#fileNotes', json); await p.waitForSelector('#pins button'); ok(size, 'engineer loads the notes back', await p.locator('#notes button').count() === 2 && !(await p.isVisible('#toast')));
  await p.locator('#review').screenshot({ path: join(out, `${size}-07-notes-back.png`) });

  // ---- video
  await p.click(`#shape [data-v=${video.shape}]`); await p.click(`#format [data-v=${video.format}]`); await p.click('#rhythm [data-v="4"]');
  wait = p.waitForEvent('download', { timeout: 120000 }); const v0 = Date.now(); await p.click('#exportVideo'); await p.waitForTimeout(700);
  await p.locator('#video').screenshot({ path: join(out, `${size}-08-rendering.png`) });
  const clip = join(out, `${size}-before-after.${video.format}`); await (await wait).saveAs(clip);
  ok(size, `${video.shape} ${video.format} exported`, statSync(clip).size > 500000, `${(statSync(clip).size / 2 ** 20).toFixed(1)} MB in ${((Date.now() - v0) / 1000).toFixed(1)} s`);
  await p.waitForFunction(() => document.getElementById('result').readyState >= 2); await p.locator('#video').screenshot({ path: join(out, `${size}-09-video-done.png`) });
  ok(size, 'page: no errors or warnings, nothing left the device', !errors.length && !outside.length, errors.concat(outside).join(' | '));
  await ctx.close();
}
/** A previewer that blocks scripts must still show two players that really hold audio. */
async function noscript() {
  const html = [process.argv[4], join(out, 'desktop-client-review.html')].find((f) => f && existsSync(f));
  if (!html) return;
  const { page: p, ctx } = await open(b, 'mobile', pathToFileURL(html).href, { javaScriptEnabled: false });
  const boxes = await Promise.all(['raw', 'mixed'].map((k) => p.locator(`#audio-${k}`).boundingBox()));
  const src = await p.locator('#audio-mixed').getAttribute('src');
  ok('noscript', 'two visible players with audio inside', boxes.every((r) => r && r.height > 30) && /^data:audio\/mpeg;base64,.{100000}/.test(src) && await p.getByText('MIXED').isVisible());
  await p.screenshot({ path: join(out, 'noscript.png') }); await ctx.close();
}
/** Real files: drag-in style loading, broken files, polarity, custom cuts, cancel. */
async function files() {
  const { page: p, errors, ctx } = await open(b, 'desktop', s.url); await demoReady(p);
  const wav = (make, sec = 6, fs = 44100) => { const n = sec * fs, o = Buffer.alloc(44 + n * 4); o.write('RIFF', 0); o.writeUInt32LE(36 + n * 4, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(2, 22); o.writeUInt32LE(fs, 24); o.writeUInt32LE(fs * 4, 28); o.writeUInt16LE(4, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(n * 4, 40); for (let i = 0; i < n; i++) { const [l, r] = make(i / fs); o.writeInt16LE(l * 32767 | 0, 44 + i * 4); o.writeInt16LE(r * 32767 | 0, 46 + i * 4); } return o; };
  const tune = (t) => (t < 0 ? 0 : 0.3 * Math.exp(-(t % 0.37) * 9) * Math.sin(6.2832 * (200 + 70 * Math.floor(t / 0.37) % 510) * t));
  const file = (name, buffer) => ({ name, mimeType: 'audio/wav', buffer });
  await p.setInputFiles('#fileRaw', file('take-dry.wav', wav((t) => { const v = -0.5 * tune(t + 0.12); return [v, v]; })));
  await p.waitForFunction(() => document.getElementById('nameRaw').textContent === 'take-dry.wav');
  ok('files', 'first own file clears the demo and asks for the other', await p.locator('.lane.mixed.vacant').count() === 1 && await p.isDisabled('#exportReview'));
  await p.setInputFiles('#fileMixed', file('take-mix.wav', wav((t) => [tune(t), -tune(t) * 0.9]))); await p.waitForFunction(() => !document.getElementById('exportReview').disabled);
  ok('files', 'finds -120 ms', Math.abs(parseFloat((await text(p, 'offset')).replace('−', '-')) + 120) < 1, await text(p, 'offset'));
  ok('files', 'flags flipped polarity', await p.isVisible('#inverted')); ok('files', 'flags phone cancellation', /消失/.test(await text(p, 'phoneSay')), await text(p, 'dropMixed'));
  await p.screenshot({ path: join(out, 'files-10-own-tracks.png') });
  await p.setInputFiles('#fileMixed', file('broken.wav', Buffer.from('nope'))); await p.waitForSelector('#toast:not([hidden])'); ok('files', 'broken file explains itself and keeps the old one', /broken/.test(await text(p, 'toast')) && await text(p, 'nameMixed') === 'take-mix.wav');
  await p.click('#rhythm [data-v=custom]'); await p.fill('#cuts', '1, 2.5'); await p.click('#shape [data-v=wide]'); await p.waitForTimeout(200); await p.locator('#video').screenshot({ path: join(out, 'files-11-custom.png') });
  await p.click('#exportVideo'); await p.waitForTimeout(300); await p.click('#cancelVideo'); await p.waitForFunction(() => document.getElementById('cancelVideo').hidden && !document.getElementById('exportVideo').disabled); ok('files', 'video export can be cancelled', !(await p.isVisible('#result')));
  await p.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'a.wav')); dispatchEvent(new DragEvent('dragenter', { dataTransfer: d, clientX: 900 })); }); await p.waitForTimeout(150); await p.screenshot({ path: join(out, 'files-12-drop.png') });
  ok('files', 'no page errors', !errors.length, errors.join(' | ')); await ctx.close();
}
try {
  // One browser, separate contexts. Pass a comma list as the second argument to run only part of it.
  const only = (process.argv[3] ?? 'desktop,mobile,files').split(',');
  const jobs = { desktop: () => walk('desktop', { shape: 'wide', format: 'webm' }), mobile: () => walk('mobile', { shape: 'tall', format: 'mp4' }), files, noscript };
  // All at once only when there is memory to spare; otherwise two, then one.
  const roomy = freemem() / 2 ** 30 > 4.5, first = only.filter((k) => roomy || k !== 'mobile' || only.length === 1);
  await Promise.all(first.map((k) => jobs[k]()));
  if (!roomy && only.length > 1 && only.includes('mobile')) await jobs.mobile();
  if (only.includes('desktop')) await noscript();
} catch (e) { ok('run', 'finished', false, e.stack); } finally { await b.close(); s.close(); }
const bad = checks.filter((c) => !c.pass); console.log(`\n${checks.length - bad.length}/${checks.length} passed`, Object.keys(SIZES).join('+')); process.exit(bad.length ? 1 : 0);
