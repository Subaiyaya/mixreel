import { css as reviewCss, font as reviewFont, js as reviewJs } from 'virtual:review-assets';
import { ABPlayer, type Side } from '../audio/player';
import type { Alignment } from '../dsp/align';
import { PEAKS_PER_SEC } from '../dsp/features';
import { matchGains } from '../dsp/loudness';
import { estimateHtmlBytes, type Quality } from '../export/encode';
import { buildReview, fileSlug, type ReviewMeta } from '../export/review';
import { cutSegments, parseCuts, rhythmSegments, sideAt, sliceChannels, type Segment } from '../export/timeline';
import { SIZES, renderClip, videoFormats, type Shape, type VideoFormat } from '../export/video';
import { HTML_LANG, LANGS, detectLang, lang, setLang, t, type Key, type Lang } from '../i18n';
import { clock, parseNotes, type NotesFile } from '../review/notes';
import { call } from '../rpc';
import { loadArt } from '../stage/art';
import { Stage, clipTear, type Art, type ClipText } from '../stage/stage';
import type { Analysis } from '../worker';

type Ch = Float32Array<ArrayBuffer>[];
interface Slot { name: string; demo: boolean; buffer?: AudioBuffer; ch?: Ch; an?: Analysis; busy?: 'loading' | 'analyzing' }

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const SIDES = ['raw', 'mixed'] as const;
const cap = (s: Side) => (s === 'raw' ? 'Raw' : 'Mixed');
/** Discord's free upload limit since August 2026. */
const DISCORD_FREE_MB = 20;
const MAX_SECONDS = 20 * 60;
const store = { get: (k: string) => { try { return localStorage.getItem(`mixreel.${k}`); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(`mixreel.${k}`, v); } catch { /* private mode */ } } };
const num = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d).replace('-', '−') : '–');

export function boot() {
  const player = new ABPlayer();
  const slots: Record<Side, Slot> = { raw: { name: '', demo: true, busy: 'loading' }, mixed: { name: '', demo: true, busy: 'loading' } };
  let auto: Alignment = { offset: 0, confidence: 0, inverted: false };
  let nudge = 0, matched = true, phone = false, idle = true, wantPlay = false, teaser = 0;
  let tear = 0.5, lastSwitch = -9, art: Art | undefined, stage: Stage | undefined, clipStage: Stage | undefined;
  let quality: Quality = 'mp3-192', notes: NotesFile | null = null;
  let shape: Shape = 'tall', rhythm = '4', length = 15, clipStart = 0, format: VideoFormat | null = null, formats: VideoFormat[] | null = null;
  let previewing = false, exporting: AbortController | null = null, clipDirty = true, resultUrl = '';
  let titleTouched = false, generation = 0, last = performance.now();

  const offset = () => auto.offset + nudge / 1000;
  const ready = () => SIDES.every((s) => slots[s].an);
  const isDemo = () => slots.raw.demo && slots.mixed.demo;
  const gains = () => (matched && ready() ? matchGains(slots.raw.an!.loudness.integrated, slots.mixed.an!.loudness.integrated) : { raw: 1, mixed: 1 });

  // ---------------------------------------------------------------- text
  function applyLang(l: Lang) {
    setLang(l); store.set('lang', l);
    document.documentElement.lang = HTML_LANG[l];
    document.title = t('docTitle');
    document.querySelector('meta[name=description]')!.setAttribute('content', t('docDesc'));
    for (const e of document.querySelectorAll<HTMLElement>('[data-i18n]')) e.textContent = t(e.dataset.i18n as Key);
    for (const e of document.querySelectorAll<HTMLElement>('[data-i18n-label]')) e.setAttribute('aria-label', t(e.dataset.i18nLabel as Key));
    for (const e of document.querySelectorAll<HTMLInputElement>('[data-i18n-ph]')) e.placeholder = t(e.dataset.i18nPh as Key);
    for (const b of document.querySelectorAll<HTMLElement>('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === l));
    for (const b of document.querySelectorAll<HTMLElement>('#rhythm [data-v]')) if (b.dataset.v !== 'custom') b.textContent = t('everyN', { n: b.dataset.v! });
    for (const b of document.querySelectorAll<HTMLElement>('#length [data-v]')) b.textContent = t('secondsN', { n: b.dataset.v! });
    if (!titleTouched && isDemo()) $<HTMLInputElement>('fTitle').value = 'Paper Moon';
    refresh();
  }

  let toastTimer = 0;
  function toast(msg: string) {
    const e = $('toast'); e.textContent = msg; e.hidden = false;
    clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { e.hidden = true; }, 6000);
  }

  // ---------------------------------------------------------------- loading
  function toBuffer(ch: Ch, fs: number): AudioBuffer {
    const b = new AudioBuffer({ numberOfChannels: 2, length: ch[0].length, sampleRate: fs });
    ch.forEach((c, i) => b.copyToChannel(c, i));
    return b;
  }

  async function analyse(side: Side, gen: number) {
    const s = slots[side];
    s.busy = 'analyzing'; refresh();
    const copy = s.ch!.map((c) => c.slice());
    const r = await call('analyze', { ch: copy, fs: s.buffer!.sampleRate }, copy.map((c) => c.buffer));
    if (slots[side] !== s || gen !== generation) return;
    s.an = r.analysis; s.busy = undefined;
  }

  async function align(gen: number) {
    if (!ready()) return;
    const raw = slots.raw.ch!.map((c) => c.slice()), mixed = slots.mixed.ch!.map((c) => c.slice());
    const r = await call('align', { raw, mixed, fs: slots.raw.buffer!.sampleRate }, [...raw, ...mixed].map((c) => c.buffer));
    if (gen !== generation) return;
    auto = r.alignment.confidence >= 0.2 ? r.alignment : { ...r.alignment, offset: 0, inverted: false };
    nudge = 0;
  }

  function settle() {
    const g = gains();
    player.setGains(g.raw, g.mixed);
    player.setOffset(offset());
    clipStart = Math.min(clipStart, Math.max(0, player.duration - 1));
    clipDirty = true;
    refresh();
  }

  async function loadDemo() {
    const gen = generation;
    const d = await call('demo', null);
    if (gen !== generation) return;
    for (const side of SIDES) {
      slots[side] = { name: '', demo: true, ch: d[side], buffer: toBuffer(d[side], d.sampleRate) };
      player.setBuffer(side, slots[side].buffer);
    }
    player.loop = true;
    await Promise.all(SIDES.map((s) => analyse(s, gen)));
    await align(gen);
    if (gen !== generation) return;
    settle();
    if (wantPlay) { wantPlay = false; void start(); }
  }

  async function loadFile(side: Side, file: File) {
    if (/\.(json|txt)$/i.test(file.name)) return loadNotes(file); // a text summary gets the "send the .json" message
    const gen = ++generation;
    stopPreview(); player.pause(); wantPlay = false;
    const other: Side = side === 'raw' ? 'mixed' : 'raw';
    const before = slots[side], otherWasDemo = slots[other].demo;
    slots[side] = { name: file.name, demo: false, busy: 'loading' };
    refresh();
    try {
      const buf = await player.ctx.decodeAudioData(await file.arrayBuffer());
      if (gen !== generation) return;
      if (buf.duration > MAX_SECONDS) throw new Error('long');
      const l = buf.getChannelData(0).slice(), r = buf.numberOfChannels > 1 ? buf.getChannelData(1).slice() : l.slice();
      const ch: Ch = [l, r];
      slots[side] = { name: file.name, demo: false, ch, buffer: toBuffer(ch, buf.sampleRate) };
      if (otherWasDemo) { slots[other] = { name: '', demo: false }; player.setBuffer(other, undefined); }
      player.loop = false; notes = null; clipStart = 0; auto = { offset: 0, confidence: 0, inverted: false }; nudge = 0;
      player.setBuffer(side, slots[side].buffer);
      idle = false; document.body.classList.remove('idle');
      setSide(side);
      if (!titleTouched && (side === 'mixed' || !slots.mixed.buffer)) $<HTMLInputElement>('fTitle').value = file.name.replace(/\.[^.]+$/, '');
      await analyse(side, gen);
      if (gen !== generation) return;
      if (slots[other].buffer && !slots[other].an) await analyse(other, gen);
      await align(gen);
      if (gen === generation) settle();
    } catch (e) {
      if (gen !== generation) return;
      slots[side] = before;
      toast(t(e instanceof Error && e.message === 'long' ? 'errLong' : 'errDecode', { name: file.name }));
      settle();
    }
  }

  async function loadNotes(file: File) {
    const f = file.size < 5e6 ? parseNotes(await file.text()) : null;
    if (!f) return toast(t('errNotes'));
    $('toast').hidden = true; notes = f; refresh();
    $('notes').scrollIntoView({ block: 'nearest' });
  }

  // ---------------------------------------------------------------- playback
  function setSide(side: Side, byUser = false) {
    if (byUser) teaser = 0;
    if (!player.has(side)) return;
    if (player.side !== side) lastSwitch = performance.now();
    player.setSide(side);
    refreshSide();
  }
  async function start() {
    if (!player.has('raw') && !player.has('mixed')) return;
    if (idle) {
      idle = false; document.body.classList.remove('idle');
      if (isDemo()) { setSide('raw'); teaser = (60 / 124) * 4; }
    }
    if (!player.has(player.side)) setSide(player.side === 'raw' ? 'mixed' : 'raw');
    await player.play();
    refresh();
  }
  async function toggle() {
    if (previewing) stopPreview();
    if (player.playing) { player.pause(); refresh(); return; }
    // The click itself must unlock audio, even when the demo is still being rendered.
    void player.ctx.resume();
    if (SIDES.some((s) => slots[s].busy) && !player.duration) { wantPlay = !wantPlay; refresh(); return; }
    await start();
  }
  async function pick(side: Side) {
    if (previewing) stopPreview();
    const wasIdle = idle;
    if (idle) { idle = false; document.body.classList.remove('idle'); }
    setSide(side, true);
    if (wasIdle && !player.playing) await toggle();
  }
  player.onEnd = () => { stopPreview(); refresh(); };

  // ---------------------------------------------------------------- drawing
  function fit(c: HTMLCanvasElement, max = 2): [CanvasRenderingContext2D, number, number, number] {
    const r = c.getBoundingClientRect(), d = Math.min(max, devicePixelRatio || 1), w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return [c.getContext('2d')!, w, h, d];
  }

  const wave = $<HTMLCanvasElement>('wave');
  let waveKey = '';
  const waveCache = document.createElement('canvas');
  function drawWave() {
    const [x, w, h, d] = fit(wave), dur = player.duration || 1;
    const key = [w, h, offset().toFixed(4), matched, slots.raw.name, slots.mixed.name, !!slots.raw.an, !!slots.mixed.an, dur].join();
    if (key !== waveKey) {
      waveKey = key; waveCache.width = w; waveCache.height = h * 2;
      const c = waveCache.getContext('2d')!, g = gains();
      let top = 0.02;
      for (const s of SIDES) { const p = slots[s].an?.features.peaks; if (p) for (const v of p) top = Math.max(top, Math.abs(v) * g[s]); }
      const bar = Math.max(2, Math.round(3 * d)), gap = Math.max(1, Math.round(1.4 * d));
      SIDES.forEach((s, lane) => {
        const p = slots[s].an?.features.peaks, mid = h * (lane ? 0.75 : 0.25);
        for (let px = 0; px < w; px += bar + gap) {
          let v = 0;
          if (p) {
            const a = Math.floor(((px / w) * dur + (lane ? 0 : offset())) * PEAKS_PER_SEC), b = Math.max(a + 1, Math.floor((((px + bar + gap) / w) * dur + (lane ? 0 : offset())) * PEAKS_PER_SEC));
            for (let i = Math.max(0, a); i < b && i * 2 + 1 < p.length; i++) v = Math.max(v, p[i * 2 + 1], -p[i * 2]);
          }
          const bh = Math.max(d * 2, ((v * g[s]) / top) * h * 0.46);
          c.fillStyle = lane ? '#FFD045' : '#D9D4C7'; c.fillRect(px, mid - bh / 2, bar, bh);
          c.fillStyle = lane ? '#8A6D22' : '#6E695F'; c.fillRect(px, h + mid - bh / 2, bar, bh);
        }
      });
    }
    x.clearRect(0, 0, w, h);
    const head = Math.round((player.time / dur) * w), half = h / 2;
    SIDES.forEach((s, lane) => {
      const y = lane * half, on = player.side === s && !idle;
      x.globalAlpha = on || idle ? 1 : 0.62;
      if (on && head > 0) x.drawImage(waveCache, 0, y, head, half, 0, y, head, half);
      const from = on ? head : 0;
      if (idle) x.drawImage(waveCache, 0, y, w, half, 0, y, w, half);
      else if (from < w) x.drawImage(waveCache, from, y + h, w - from, half, from, y, w - from, half);
    });
    x.globalAlpha = 1;
    x.fillStyle = '#E2382B'; x.fillRect(head - d, 0, 2.5 * d, h);
    const p = 7 * d; x.beginPath(); x.moveTo(head - p, 0); x.lineTo(head + p, 0); x.lineTo(head, p * 1.2); x.fill();
  }

  /** ±25 ms around a loud attack in both files, so alignment is something you can see. */
  let anchor = 0, anchorKey = '';
  function drawZoom() {
    const [x, w, h, d] = fit($<HTMLCanvasElement>('zoom'));
    x.fillStyle = '#191815'; x.fillRect(0, 0, w, h);
    if (!ready()) return;
    const m = slots.mixed.ch!, r = slots.raw.ch!, fs = slots.mixed.buffer!.sampleRate, key = slots.mixed.name + m[0].length;
    if (key !== anchorKey) {
      anchorKey = key; let best = 0;
      const pk = slots.mixed.an!.features.peaks;
      const lim = Math.min(pk.length / 2, PEAKS_PER_SEC * 60);
      for (let i = 3; i < lim; i++) { const rise = pk[i * 2 + 1] - pk[(i - 1) * 2 + 1] - pk[(i - 2) * 2 + 1] * 0.5; if (rise > best) { best = rise; anchor = i / PEAKS_PER_SEC; } }
    }
    const span = 0.05, g = gains();
    x.fillStyle = 'rgba(255,250,240,.14)';
    for (let k = -2; k <= 2; k++) x.fillRect(Math.round(w / 2 + (k * 0.01 * w) / span), 0, d, h);
    const line = (ch: Ch, off: number, rate: number, mid: number, gain: number, color: string) => {
      const n = Math.round(span * rate), s0 = Math.round((anchor - span / 2 + off) * rate);
      let top = 1e-4;
      for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(ch[0][s0 + i] ?? 0));
      x.strokeStyle = color; x.lineWidth = 2 * d; x.beginPath();
      for (let i = 0; i < n; i += 2) { const y = mid - (((ch[0][s0 + i] ?? 0) * (auto.inverted && ch === r ? -1 : 1)) / top) * h * 0.21 * Math.min(1, gain * 9); if (i) x.lineTo((i / n) * w, y); else x.moveTo(0, y); }
      x.stroke();
    };
    line(r, offset(), slots.raw.buffer!.sampleRate, h * 0.26, g.raw, '#D9D4C7');
    line(m, 0, fs, h * 0.74, g.mixed, '#FFD045');
  }

  const clip = $<HTMLCanvasElement>('clip');
  const segments = (): Segment[] => {
    const len = clipLength();
    return rhythm === 'custom' ? cutSegments(len, parseCuts($<HTMLInputElement>('cuts').value)) : rhythmSegments(len, Number(rhythm));
  };
  const clipLength = () => Math.max(1, Math.min(length, player.duration - clipStart));
  const clipText = (): Omit<ClipText, 'segments' | 'clip' | 'length'> => {
    const mixer = $<HTMLInputElement>('fMixer').value.trim();
    return {
      title: $<HTMLInputElement>('fTitle').value.trim() || 'Untitled', mixer: mixer ? `Mix  ${mixer}` : '', raw: t('raw'), mixed: t('mixed'),
      badge: matched ? t('sameLoudness') : '', credit: $<HTMLInputElement>('credit').checked,
      font: getComputedStyle(document.documentElement).getPropertyValue('--user').trim(),
    };
  };
  function drawClip() {
    if (!clipStage || !ready()) return;
    const [w, h] = SIZES[shape], cw = 540 * (shape === 'tall' ? 1 : 16 / 9), ch = (cw * h) / w;
    if (clip.width !== Math.round(cw)) { clip.width = Math.round(cw); clip.height = Math.round(ch); }
    const segs = segments();
    // Not playing: show the poster frame, just after the first switch to MIXED.
    const rest = (segs[1]?.start ?? 0) + 0.7;
    const at = previewing ? Math.max(0, player.time - clipStart) : Math.min(rest, clipLength() - 0.01);
    const { tear: tr, since } = clipTear(segs, at);
    clipStage.draw(clip.getContext('2d')!, clip.width, clip.height,
      { t: clipStart + at, raw: slots.raw.an!.features, mixed: slots.mixed.an!.features, offset: offset(), tear: tr, since, active: true },
      { ...clipText(), segments: segs, clip: at, length: clipLength() });
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (teaser && player.playing && player.time >= teaser) { teaser = 0; setSide('mixed'); }
    if (previewing) {
      const at = player.time - clipStart;
      if (at >= clipLength() || !player.playing) stopPreview(); else setSide(sideAt(segments(), at));
    }
    const target = idle ? 0.5 : player.side === 'mixed' ? 1 : 0;
    tear += (target - tear) * (reduced.matches ? 1 : 1 - Math.exp(-dt * 13));
    if (Math.abs(target - tear) < 0.002) tear = target;
    const time = player.time;
    if (stage && scrollY < innerHeight) {
      const [x, w, h] = fit($<HTMLCanvasElement>('stage'), 1.5);
      stage.draw(x, w, h, { t: time, raw: slots.raw.an?.features, mixed: slots.mixed.an?.features, offset: offset(), tear, since: reduced.matches ? 9 : (now - lastSwitch) / 1000, active: player.playing });
    }
    drawWave();
    $('now').textContent = clock(time);
    $('tape').setAttribute('aria-valuenow', time.toFixed(1)); $('tape').setAttribute('aria-valuetext', clock(time));
    if (previewing || clipDirty) { clipDirty = false; drawClip(); }
    if (ready()) {
      for (const s of SIDES) {
        const st = slots[s].an!.loudness.shortTerm, i = Math.floor((time + (s === 'raw' ? offset() : 0)) * 10), g = gains()[s];
        const v = st[Math.max(0, Math.min(st.length - 1, i))] + 20 * Math.log10(g);
        $(`st${cap(s)}`).textContent = player.playing || time > 0 ? (v > -70 ? num(v) : '–') : '–';
      }
      const a = slots[player.side].an!, ser = a.stereo.series, i = Math.floor((time + (player.side === 'raw' ? offset() : 0)) * 10);
      const c = player.playing || time > 0 ? ser[Math.max(0, Math.min(ser.length - 1, i))] : a.stereo.correlation;
      $('corr').textContent = `${c >= 0 ? '+' : '−'}${Math.abs(c).toFixed(2)}`;
      $('needle').style.transform = `rotate(${(c * 80).toFixed(1)}deg)`;
    }
  }

  // ---------------------------------------------------------------- DOM state
  function refreshSide() {
    for (const s of SIDES) { const b = $<HTMLButtonElement>(`side${cap(s)}`); b.setAttribute('aria-pressed', String(player.side === s)); b.disabled = !player.has(s) && !slots[s].busy; }
    refreshPhone();
  }
  function refreshPhone() {
    const a = slots[player.side].an;
    const drop = a ? a.stereo.monoDrop : 0, worst = a ? a.stereo.worst : 1;
    const bad = drop < -6 || (a?.stereo.correlation ?? 1) < -0.1, warn = drop < -3.2 || worst < -0.4;
    $('phoneSay').textContent = a ? t(bad ? 'phoneBad' : warn ? 'phoneWarn' : 'phoneGood') : '';
    $('phoneSay').style.color = bad ? 'var(--red)' : '';
    for (const k of ['Low', 'Mid', 'High'] as const) {
      const v = a ? a.stereo.bands[k.toLowerCase() as 'low' | 'mid' | 'high'] : 0, e = $(`band${k}`);
      e.style.transform = `scaleX(${Math.max(0.03, Math.min(1, 10 ** (v / 10)))})`; e.style.background = v < -6 ? 'var(--red)' : v < -3.2 ? 'var(--yellow)' : '';
    }
    $('worst').hidden = !a;
    if (a) $('worst').textContent = t('worst', { v: num(worst, 2), t: clock(a.stereo.worstAt) });
  }
  function refresh() {
    const g = gains(), all = ready(), playing = player.playing;
    document.body.classList.toggle('playing', playing);
    document.body.classList.toggle('waiting', wantPlay);
    $('play').setAttribute('aria-label', t(playing ? 'pause' : idle && isDemo() ? 'playDemo' : 'play'));
    for (const s of SIDES) {
      const slot = slots[s], n = $(`name${cap(s)}`), a = slot.an, vacant = !slot.buffer && !slot.busy;
      n.textContent = slot.busy ? `${t(slot.busy)}…` : vacant ? t('empty') : slot.demo ? t(s === 'raw' ? 'demoRaw' : 'demoMixed') : slot.name;
      n.title = slot.name;
      n.parentElement!.classList.toggle('vacant', vacant);
      n.parentElement!.querySelector('em')!.textContent = t(vacant ? 'choose' : 'replace');
      const shift = 20 * Math.log10(g[s]);
      $(`lufs${cap(s)}`).textContent = a ? num(a.loudness.integrated + shift) : '–';
      $(`tp${cap(s)}`).textContent = a ? num(a.truePeak + shift) : '–';
      $(`lra${cap(s)}`).textContent = a ? num(a.loudness.range) : '–';
      $(`drop${cap(s)}`).textContent = a ? `${num(a.stereo.monoDrop > -0.05 ? 0 : a.stereo.monoDrop)} dB` : '–';
      if (!a) $(`st${cap(s)}`).textContent = '–';
    }
    const diff = all ? slots.mixed.an!.loudness.integrated - slots.raw.an!.loudness.integrated : 0;
    $('beam').style.transform = `rotate(${matched || !Number.isFinite(diff) ? 0 : Math.max(-11, Math.min(11, diff * 1.3))}deg)`;
    const flip = (id: string, on: boolean, a: Key, b: Key) => { $(id).setAttribute('aria-checked', String(on)); $(id).querySelector('span')!.textContent = t(on ? a : b); };
    flip('match', matched, 'matchOn', 'matchOff');
    flip('phone', phone, 'phoneOn', 'phoneOff');

    const ms = offset() * 1000;
    $('offset').textContent = all ? `${ms > 0.05 ? '+' : ''}${num(Math.abs(ms) < 0.05 ? 0 : ms)}` : '–';
    $('alignSay').textContent = !all ? '' : auto.confidence < 0.2 ? t('alignLow') : Math.abs(ms) < 0.5 ? t('alignSame') : t(ms > 0 ? 'alignLate' : 'alignEarly');
    $('inverted').hidden = !auto.inverted;
    $('auto').setAttribute('aria-pressed', String(all && nudge === 0 && auto.confidence >= 0.2));
    $<HTMLInputElement>('nudge').value = String(nudge);
    drawZoom();

    $('total').textContent = clock(player.duration);
    $('tape').setAttribute('aria-valuemax', player.duration.toFixed(1));
    refreshSide(); refreshNotes(); refreshExports();
  }

  function refreshNotes() {
    const pins = $('pins'), box = $('notes');
    pins.replaceChildren(); box.replaceChildren(); box.hidden = !notes;
    if (!notes) return;
    const h = document.createElement('h3');
    h.append(t('notesFrom', { who: notes.client || t('someone') }));
    if (notes.verdict) { const e = document.createElement('em'); e.textContent = t(notes.verdict); h.append(e); }
    box.append(h);
    if (!notes.notes.length) box.append(t('noNotes'));
    for (const n of notes.notes) {
      const go = () => { player.seek(n.seconds); if (previewing) stopPreview(); refresh(); };
      const b = document.createElement('button'), at = document.createElement('b'), tx = document.createElement('span');
      b.type = 'button'; at.textContent = n.time; tx.textContent = n.text; b.append(at, tx); b.onclick = go; box.append(b);
      if (n.seconds <= player.duration) { const p = document.createElement('button'); p.type = 'button'; p.style.left = `${(n.seconds / player.duration) * 100}%`; p.setAttribute('aria-label', `${n.time} ${n.text}`); p.title = `${n.time} ${n.text}`; p.onclick = (e) => { e.stopPropagation(); go(); }; pins.append(p); }
    }
  }

  function press(id: string, v: string) { for (const b of $(id).querySelectorAll<HTMLElement>('[data-v]')) b.setAttribute('aria-pressed', String(b.dataset.v === v)); }
  function refreshExports() {
    const all = ready(), fs = slots.mixed.buffer?.sampleRate ?? 44100;
    press('quality', quality); press('shape', shape); press('rhythm', rhythm); press('length', String(length)); press('format', format ?? '');
    const mb = estimateHtmlBytes(quality, player.duration, fs) / 1048576;
    $('est').textContent = all ? t('estimate', { mb: mb < 10 ? mb.toFixed(1) : Math.round(mb) }) : '';
    $('fits').textContent = all ? t(mb < DISCORD_FREE_MB ? 'discordOk' : 'discordBig') : '';
    $('est').parentElement!.classList.toggle('over', mb >= DISCORD_FREE_MB);
    $<HTMLButtonElement>('exportReview').disabled = !all || !!exporting;
    $<HTMLButtonElement>('exportVideo').disabled = !all || !!exporting || !format;
    for (const b of $('format').querySelectorAll<HTMLButtonElement>('button')) b.disabled = !!formats && !formats.includes(b.dataset.v as VideoFormat);
    $('cutsRow').hidden = rhythm !== 'custom';
    $('startAt').textContent = clock(clipStart);
    $('video').querySelector('.split')!.classList.toggle('wide', shape === 'wide');
    $('peek').textContent = t(previewing ? 'stopPreview' : 'previewClip');
    $<HTMLButtonElement>('peek').disabled = !all;
    if (formats && !formats.length) { $('videoDone').hidden = false; $('videoDone').textContent = t('videoUnsupported'); }
    clipDirty = true;
  }

  function dropResult() {
    if (!resultUrl) return;
    const v = $<HTMLVideoElement>('result'); v.pause(); v.removeAttribute('src'); v.load(); v.hidden = true;
    URL.revokeObjectURL(resultUrl); resultUrl = ''; clip.hidden = false; $('peek').hidden = false; $('videoDone').hidden = true;
  }

  // ---------------------------------------------------------------- exports
  function save(blob: Blob, name: string, keep = false): string {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    if (!keep) setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return url;
  }
  function progress(id: string, p: number | null, key: Key = 'packing') {
    const e = $(id); e.hidden = p === null;
    if (p !== null) { e.querySelector('i')!.style.transform = `scaleX(${p})`; e.querySelector('span')!.textContent = t(key, { p: Math.round(p * 100) }); }
  }
  function done(id: string, name: string, url: string) {
    const e = $(id), a = document.createElement('a');
    a.href = url; a.download = name; a.textContent = t('download');
    e.replaceChildren(t('saved', { name }), ' ', a); e.hidden = false;
  }
  const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

  let reviewUrl = '';
  async function exportReview() {
    if (!ready()) return toast(t('needBoth'));
    exporting = new AbortController(); refreshExports(); $('reviewDone').hidden = true;
    try {
      const fs = slots.mixed.buffer!.sampleRate, len = slots.mixed.ch![0].length;
      const raw = sliceChannels(slots.raw.ch!, Math.round(offset() * fs), len, auto.inverted ? -1 : 1) as Ch, mixed = slots.mixed.ch!.map((c) => c.slice());
      progress('reviewProgress', 0);
      const enc = await call('encode', { raw, mixed, fs, quality }, [...raw, ...mixed].map((c) => c.buffer), (p) => progress('reviewProgress', p * 0.98));
      const L = (s: Side) => Math.round(slots[s].an!.loudness.integrated * 100) / 100, g = matchGains(L('raw'), L('mixed'));
      const title = $<HTMLInputElement>('fTitle').value.trim() || 'Untitled';
      const meta: ReviewMeta = {
        app: 'MixReel', format: 1, id: crypto.randomUUID?.() ?? String(Date.now()), title, mixer: $<HTMLInputElement>('fMixer').value.trim(), version: $<HTMLInputElement>('fVersion').value.trim(),
        lang: lang(), duration: len / fs, offsetMs: Math.round(offset() * 1e5) / 100, gains: g, lufs: { raw: L('raw'), mixed: L('mixed') }, matched, created: new Date().toISOString(),
      };
      const blob = new Blob(buildReview(meta, enc, { js: reviewJs, css: reviewCss, font: reviewFont }), { type: 'text/html' });
      const name = `${fileSlug(title)}_client-review.html`;
      if (reviewUrl) URL.revokeObjectURL(reviewUrl);
      reviewUrl = save(blob, name, true); done('reviewDone', name, reviewUrl);
    } catch (e) { toast(t('exportFailed', { why: why(e) })); }
    exporting = null; progress('reviewProgress', null); refreshExports();
  }

  function stopPreview() {
    if (!previewing) return;
    previewing = false; player.pause(); refresh();
  }
  async function preview() {
    if (previewing) return stopPreview();
    if (!ready()) return;
    dropResult(); teaser = 0; idle = false; document.body.classList.remove('idle');
    player.pause(); player.seek(clipStart); setSide(segments()[0].side);
    previewing = true;
    await player.play(); refresh();
  }

  async function exportVideo() {
    if (!ready() || !art || !format) return;
    stopPreview(); player.pause(); dropResult();
    const ctl = (exporting = new AbortController());
    $('cancelVideo').hidden = false; refresh();
    try {
      progress('videoProgress', 0, 'rendering');
      await document.fonts.ready;
      const f = format, side = (s: Side) => ({ ch: s === 'raw' && auto.inverted ? slots.raw.ch!.map((c) => c.map((v) => -v)) : slots[s].ch!, features: slots[s].an!.features });
      const blob = await renderClip({
        art, shape, format: f, raw: side('raw'), mixed: side('mixed'), sampleRate: slots.mixed.buffer!.sampleRate, offset: offset(),
        start: clipStart, length: clipLength(), segments: segments(), gains: gains(), text: clipText(),
      }, (p) => progress('videoProgress', p, 'rendering'), ctl.signal);
      const name = `${fileSlug(clipText().title)}_before-after_${shape === 'tall' ? '9x16' : '16x9'}.${f}`;
      resultUrl = save(blob, name, true);
      const v = $<HTMLVideoElement>('result'); v.src = resultUrl; v.hidden = false; clip.hidden = true; $('peek').hidden = true;
      done('videoDone', name, resultUrl);
    } catch (e) { if (!ctl.signal.aborted) toast(t('exportFailed', { why: why(e) })); }
    exporting = null; $('cancelVideo').hidden = true; progress('videoProgress', null); refresh();
  }

  // ---------------------------------------------------------------- events
  const on = (id: string, f: () => void) => $(id).addEventListener('click', f);
  on('play', () => void toggle());
  on('sideRaw', () => void pick('raw'));
  on('sideMixed', () => void pick('mixed'));
  on('stage', () => void (idle ? toggle() : pick(player.side === 'raw' ? 'mixed' : 'raw')));
  on('match', () => { matched = !matched; settle(); });
  on('phone', () => { phone = !phone; player.setPhone(phone); refresh(); });
  on('auto', () => { nudge = 0; settle(); });
  const nudgeTo = (v: number) => { nudge = Math.max(-60, Math.min(60, Math.round(v * 10) / 10)); settle(); };
  on('minus', () => nudgeTo(nudge - 0.1));
  on('plus', () => nudgeTo(nudge + 0.1));
  $('nudge').addEventListener('input', () => nudgeTo(Number($<HTMLInputElement>('nudge').value)));
  on('worst', () => { player.seek(slots[player.side].an!.stereo.worstAt); refresh(); });
  for (const b of document.querySelectorAll<HTMLElement>('[data-lang]')) b.addEventListener('click', () => { if (LANGS.includes(b.dataset.lang as Lang)) applyLang(b.dataset.lang as Lang); });

  const tape = $('tape');
  const seekTo = (e: PointerEvent) => { const r = tape.getBoundingClientRect(); teaser = 0; stopPreview(); player.seek(((e.clientX - r.left) / r.width) * player.duration); };
  tape.addEventListener('pointerdown', (e) => { if ((e.target as Element).closest('#pins button') || !player.duration) return; tape.setPointerCapture(e.pointerId); seekTo(e); });
  tape.addEventListener('pointermove', (e) => { if (tape.hasPointerCapture(e.pointerId)) seekTo(e); });
  tape.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (step) { e.preventDefault(); player.seek(player.time + step); } else if (e.key === 'Home') { e.preventDefault(); player.seek(0); }
  });

  for (const s of SIDES) $<HTMLInputElement>(`file${cap(s)}`).addEventListener('change', (e) => { const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (f) void loadFile(s, f); });
  $<HTMLInputElement>('fileNotes').addEventListener('change', (e) => { const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (f) void loadNotes(f); });

  const seg = (id: string, f: (v: string) => void) => $(id).addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLButtonElement>('[data-v]'); if (b && !b.disabled) f(b.dataset.v!); });
  const clipChange = (f: (v: string) => void) => (v: string) => { stopPreview(); if (!exporting) dropResult(); f(v); refreshExports(); };
  seg('quality', (v) => { quality = v as Quality; refreshExports(); });
  seg('shape', clipChange((v) => { shape = v as Shape; }));
  seg('rhythm', clipChange((v) => { rhythm = v; }));
  seg('length', clipChange((v) => { length = Number(v); }));
  seg('format', clipChange((v) => { format = v as VideoFormat; }));
  on('useNow', () => clipChange(() => { clipStart = Math.min(Math.floor(player.time * 10) / 10, Math.max(0, player.duration - 3)); })(''));
  on('addCut', () => clipChange(() => { const i = $<HTMLInputElement>('cuts'), at = Math.max(0, player.time - clipStart); i.value = [...parseCuts(i.value), Math.round(at * 10) / 10].sort((a, b) => a - b).join(', '); })(''));
  for (const id of ['fTitle', 'fMixer', 'cuts', 'credit']) $(id).addEventListener('input', () => { if (id === 'fTitle') titleTouched = true; if (id === 'fMixer') store.set('mixer', $<HTMLInputElement>('fMixer').value); if (!exporting) dropResult(); clipDirty = true; });
  on('exportReview', () => void exportReview());
  on('exportVideo', () => void exportVideo());
  on('cancelVideo', () => exporting?.abort());
  on('peek', () => void preview());

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as Element).closest('input:not([type=range]):not([type=checkbox])')) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { if ((e.target as Element).closest('button,a,label,input')) return; e.preventDefault(); void toggle(); }
    else if (k === 'a' || k === '1') void pick('raw');
    else if (k === 'b' || k === '2') void pick('mixed');
    else if (k === 'x') void pick(player.side === 'raw' ? 'mixed' : 'raw');
  });

  // Drop anywhere: left half is RAW, right half is MIXED.
  const drop = $('drop');
  let depth = 0;
  const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const hover = (e: DragEvent) => { const right = e.clientX > innerWidth / 2; drop.querySelector('.d-raw')!.classList.toggle('on', !right); drop.querySelector('.d-mixed')!.classList.toggle('on', right); };
  addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; drop.hidden = false; hover(e); });
  addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); hover(e); });
  addEventListener('dragleave', (e) => { if (hasFiles(e) && --depth <= 0) { depth = 0; drop.hidden = true; } });
  addEventListener('drop', async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; drop.hidden = true;
    const files = [...e.dataTransfer!.files].slice(0, 2);
    if (files.length === 2) {
      // Two at once: trust the names, else first = RAW.
      const after = /mix|after|master|final|後|完成/i, before = /raw|before|dry|orig|前|原/i;
      if ((after.test(files[0].name) && !after.test(files[1].name)) || (before.test(files[1].name) && !before.test(files[0].name))) files.reverse();
      await loadFile('raw', files[0]); await loadFile('mixed', files[1]);
    } else if (files[0]) await loadFile(e.clientX > innerWidth / 2 ? 'mixed' : 'raw', files[0]);
  });
  addEventListener('resize', () => { clipDirty = true; drawZoom(); });

  // ---------------------------------------------------------------- go
  $<HTMLInputElement>('fMixer').value = store.get('mixer') ?? '';
  $('miniWave').setAttribute('d', Array.from({ length: 34 }, (_, i) => { const v = 6 + 22 * Math.abs(Math.sin(i * 1.3) * Math.cos(i * 0.31)); return `M${i * 6} ${40 - v / 2}h4v${v}h-4z`; }).join(''));
  applyLang(detectLang(store.get('lang'), navigator.languages));
  requestAnimationFrame(frame);
  void loadArt().then(async (a) => { await document.fonts.ready; art = a; stage = new Stage(a); clipStage = new Stage(a); clipDirty = true; });
  void document.fonts.load('40px "MR Poster"').then(() => { clipDirty = true; });
  void videoFormats().then((f) => { formats = f; format = f[0] ?? null; refreshExports(); });
  loadDemo().catch((e) => toast(why(e)));
}
