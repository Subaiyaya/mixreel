import { ABPlayer, type Side } from '../audio/player';
import { reviewDicts, type ReviewDict } from '../i18n/review';
import type { Lang } from '../i18n';
import type { ReviewMeta } from '../export/review';
import { installPaper } from '../stage/paper';
import { clock, toFile, toText, type Note, type Verdict } from './notes';

const meta: ReviewMeta = JSON.parse(document.getElementById('meta')!.textContent!);
const app = document.getElementById('app')!;
const SIDES = ['raw', 'mixed'] as const;
const KEY = `mixreel.review.${meta.id}`;

type Attrs = Record<string, string | boolean | ((e: never) => void)>;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') e.addEventListener(k, v as EventListener);
    else if (typeof v === 'boolean') { if (v) e.setAttribute(k, ''); } else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
}

function bytes(id: string): ArrayBuffer {
  const src = document.getElementById(id)!.getAttribute('src')!, b = atob(src.slice(src.indexOf(',') + 1)), out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out.buffer;
}

let saved: { notes?: Note[]; verdict?: Verdict; client?: string; lang?: Lang } = {};
try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* storage blocked */ }
let lang: Lang = saved.lang && reviewDicts[saved.lang] ? saved.lang : meta.lang;
let d: ReviewDict = reviewDicts[lang];
let notes: Note[] = Array.isArray(saved.notes) ? saved.notes : [];
let verdict: Verdict = saved.verdict ?? null, client = saved.client ?? '';
let matched = meta.matched, phone = false, locked: number | null = null, editing = '', draft = '';
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify({ notes, verdict, client, lang })); } catch { /* storage blocked */ } };

installPaper(document.documentElement);

async function main() {
  const raw = bytes('audio-raw'), mixed = bytes('audio-mixed');
  const loading = el('div', { class: 'load' }, `${d.loading}…`);
  app.replaceChildren(loading);
  await new Promise((r) => setTimeout(r, 30));
  let player: ABPlayer;
  const peaks = {} as Record<Side, Float32Array>;
  try {
    player = new ABPlayer();
    const [a, b] = await Promise.all([raw, mixed].map((x) => player.ctx.decodeAudioData(x)));
    player.setBuffer('raw', a); player.setBuffer('mixed', b);
    for (const [s, buf] of [['raw', a], ['mixed', b]] as const) {
      const n = 1200, p = new Float32Array(n), l = buf.getChannelData(0), r = buf.getChannelData(buf.numberOfChannels - 1), per = l.length / n;
      for (let i = 0; i < n; i++) for (let k = Math.floor(i * per); k < (i + 1) * per && k < l.length; k += 3) p[i] = Math.max(p[i], Math.abs(l[k]), Math.abs(r[k]));
      peaks[s] = p;
    }
  } catch { loading.textContent = d.failed; return; }
  const setGains = () => (matched ? player.setGains(meta.gains.raw, meta.gains.mixed) : player.setGains(1, 1));
  setGains();

  let canvas: HTMLCanvasElement, clockEl: HTMLElement, atBtn: HTMLButtonElement, text: HTMLTextAreaElement, addBtn: HTMLButtonElement, waveBox: HTMLElement, hint: HTMLElement;
  const file = () => toFile(meta, client, verdict, notes);
  const now = () => locked ?? player.time;

  function setSide(s: Side) {
    player.setSide(s);
    document.body.className = `is-${s}${player.playing ? ' playing' : ''}`;
    for (const b of app.querySelectorAll('.side')) b.setAttribute('aria-pressed', String(b.classList.contains(s)));
  }
  async function toggle() {
    if (player.playing) player.pause(); else await player.play();
    setSide(player.side);
    app.querySelector('.go')!.setAttribute('aria-label', player.playing ? d.pause : d.play);
  }
  player.onEnd = () => setSide(player.side);

  function add() {
    const v = text.value.trim();
    if (!v) { text.focus(); return; }
    notes.push({ id: `${Date.now()}${Math.random()}`, t: Math.round(now() * 100) / 100, side: player.side, text: v });
    notes.sort((a, b) => a.t - b.t);
    draft = ''; locked = null; persist(); render();
  }
  function save(name: string, body: string, type: string) {
    const url = URL.createObjectURL(new Blob([body], { type })), a = el('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  async function copy(btn: HTMLButtonElement) {
    const v = toText(file(), lang);
    let ok = false;
    try { await navigator.clipboard.writeText(v); ok = true; } catch {
      const a = el('textarea'); a.value = v; document.body.append(a); a.select(); ok = document.execCommand('copy'); a.remove();
    }
    if (ok) { btn.textContent = d.copied; hint.textContent = d.send; setTimeout(() => { btn.textContent = d.copy; }, 2200); }
  }
  const slug = (meta.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().replace(/\s+/g, '-') || 'mix').slice(0, 60);
  const lock = () => { if (locked === null) { locked = player.time; tick(); } };

  function render() {
    document.documentElement.lang = { zh: 'zh-Hant-TW', en: 'en', ja: 'ja' }[lang];
    d = reviewDicts[lang];
    const flip = (label: string, on: boolean, f: () => void) => el('button', { type: 'button', class: 'flip', role: 'switch', 'aria-checked': String(on), click: f }, el('i'), label);
    const sideBtn = (s: Side) => el('button', { type: 'button', class: `side ${s}`, 'aria-pressed': String(player.side === s), click: () => setSide(s) }, el('b', {}, s.toUpperCase()), el('span', {}, d[s]));
    const go = el('button', { type: 'button', class: 'go', 'aria-label': player.playing ? d.pause : d.play, click: () => void toggle() });
    go.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="p1" d="M15 8 41 24 15 40Z"/><path class="p2" d="M12 8h9v32h-9zM27 8h9v32h-9z"/></svg>';
    canvas = el('canvas'); clockEl = el('span', { class: 'clock' });
    waveBox = el('div', { class: 'wave', role: 'slider', tabindex: '0', 'aria-label': d.position, 'aria-valuemin': '0', 'aria-valuemax': player.duration.toFixed(1) }, canvas,
      ...notes.map((n, i) => { const p = el('button', { type: 'button', class: 'pin', 'data-id': n.id, 'aria-label': `${clock(n.t)} ${n.text}`, title: n.text, pointerdown: (e: Event) => e.stopPropagation(), click: () => player.seek(n.t) }, String(i + 1)); p.style.left = `${(n.t / player.duration) * 100}%`; return p; }));
    const seek = (e: PointerEvent) => { const r = waveBox.getBoundingClientRect(); player.seek(((e.clientX - r.left) / r.width) * player.duration); locked = null; };
    waveBox.addEventListener('pointerdown', (e) => { waveBox.setPointerCapture(e.pointerId); seek(e); });
    waveBox.addEventListener('pointermove', (e) => { if (waveBox.hasPointerCapture(e.pointerId)) seek(e); });
    waveBox.addEventListener('keydown', (e) => { const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (s) { e.preventDefault(); player.seek(player.time + s); locked = null; } });

    atBtn = el('button', { type: 'button', class: 'at', title: d.follow, 'aria-label': d.follow, click: () => { locked = null; } });
    text = el('textarea', { placeholder: d.notePlaceholder, 'aria-label': d.notePlaceholder, maxlength: '600', id: 'note' });
    text.value = draft;
    text.addEventListener('focus', lock);
    text.addEventListener('input', () => { draft = text.value; lock(); });
    text.addEventListener('blur', () => { if (!text.value.trim()) locked = null; });
    text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); add(); } });
    addBtn = el('button', { type: 'button', class: 'btn', id: 'add', click: add }, d.add);
    const tag = (s: string) => el('button', { type: 'button', click: () => { lock(); text.value = draft = text.value.trim() ? `${text.value.trim()} ${s}` : s; text.focus(); } }, s);

    const item = (n: Note) => {
      if (editing === n.id) {
        const box = el('textarea', { maxlength: '600', 'aria-label': d.edit }); box.value = n.text;
        const ok = () => { n.text = box.value.trim() || n.text; editing = ''; persist(); render(); };
        box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ok(); } });
        setTimeout(() => box.focus());
        return el('li', {}, el('span', { class: 't' }, clock(n.t)), box, el('span', { class: 'x' }, el('button', { type: 'button', click: ok }, d.save)));
      }
      return el('li', { 'data-id': n.id }, el('button', { type: 'button', class: 't', click: () => player.seek(n.t) }, clock(n.t)),
        el('p', {}, n.text, ...(n.side === 'raw' ? [el('small', {}, 'RAW')] : [])),
        el('span', { class: 'x' }, el('button', { type: 'button', click: () => { editing = n.id; render(); } }, d.edit), el('button', { type: 'button', click: () => { notes = notes.filter((o) => o !== n); persist(); render(); } }, d.del)));
    };
    const vote = (v: Exclude<Verdict, null>, label: string, cls: string) => el('button', { type: 'button', class: cls, 'aria-pressed': String(verdict === v), click: () => { verdict = verdict === v ? null : v; persist(); render(); } }, label);
    const who = el('input', { placeholder: d.name, 'aria-label': d.name, maxlength: '60', autocomplete: 'name' }); who.value = client;
    who.addEventListener('input', () => { client = who.value; persist(); });
    const copyBtn: HTMLButtonElement = el('button', { type: 'button', class: 'btn line', id: 'copy', click: () => void copy(copyBtn) }, d.copy);
    hint = el('p', { class: 'hint', role: 'status' }, d.local);

    app.replaceChildren(
      el('div', { class: 'top' },
        el('div', {}, el('h1', {}, el('span', {}, meta.title)), el('p', { class: 'by' }, ...(meta.mixer ? [el('span', {}, `${d.by} ${meta.mixer}`)] : []), ...(meta.version ? [el('span', {}, meta.version)] : []))),
        el('div', { class: 'lang', role: 'group', 'aria-label': d.lang }, ...(['zh', 'en', 'ja'] as const).map((l) => el('button', { type: 'button', 'data-lang': l, 'aria-pressed': String(l === lang), click: () => { lang = l; persist(); render(); } }, { zh: '中', en: 'EN', ja: '日' }[l])))),
      el('div', { class: 'ab', role: 'group', 'aria-label': d.switchTo }, sideBtn('raw'), go, sideBtn('mixed')),
      el('div', { class: 'deck' }, waveBox, el('div', { class: 'row' }, clockEl,
        flip(d.match, matched, () => { matched = !matched; setGains(); render(); }), flip(d.phone, phone, () => { phone = !phone; player.setPhone(phone); render(); }))),
      el('div', { class: 'lift' }, el('section', { class: 'sheet' }, el('div', { class: 'compose' }, atBtn, text, addBtn),
        el('div', { class: 'tags' }, ...[d.tagUp, d.tagDown, d.tagBright, d.tagSib, d.tagVerb, d.tagLove].map(tag)),
        notes.length ? el('ol', {}, ...notes.map(item)) : el('p', { class: 'none' }, d.empty))),
      el('div', { class: 'lift' }, el('section', { class: 'sheet end' }, el('div', { class: 'verdict' }, vote('approved', d.approve, 'ok'), vote('changes', d.changes, 'no')), who,
        el('div', { class: 'send' }, el('p', { class: 'step' }, d.step),
          el('button', { type: 'button', class: 'btn', id: 'json', click: () => { save(`${slug}_notes.json`, JSON.stringify(file(), null, 2), 'application/json'); hint.textContent = d.saved; } }, d.json), hint),
        el('div', { class: 'acts' }, el('p', { class: 'hint' }, d.readOnly), copyBtn,
          el('button', { type: 'button', class: 'btn line', id: 'txt', click: () => save(`${slug}_notes.txt`, toText(file(), lang), 'text/plain;charset=utf-8') }, d.txt)))),
      el('div', { class: 'foot' }, el('span', {}, 'MixReel'), el('span', {}, 'Apache-2.0 · Subaiyaya')),
    );
    tick();
  }

  function tick() {
    const r = canvas.getBoundingClientRect(), q = Math.min(2, devicePixelRatio || 1), w = Math.max(1, Math.round(r.width * q)), h = Math.max(1, Math.round(r.height * q));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const x = canvas.getContext('2d')!, p = peaks[player.side], g = matched ? meta.gains[player.side] : 1, bar = 3 * q, step = 4.5 * q, head = (player.time / player.duration) * w;
    let top = 0.02;
    for (const s of SIDES) { const k = matched ? meta.gains[s] : 1; for (let i = 0; i < p.length; i += 2) top = Math.max(top, peaks[s][i] * k); }
    x.clearRect(0, 0, w, h);
    for (let i = 0; i < w; i += step) {
      let v = 0;
      for (let k = Math.floor((i / w) * p.length); k <= ((i + step) / w) * p.length && k < p.length; k++) v = Math.max(v, p[k]);
      const bh = Math.max(2 * q, ((v * g) / top) * h * 0.94);
      x.fillStyle = i < head ? (player.side === 'raw' ? '#E9E5DA' : '#FFD045') : player.side === 'raw' ? '#5E5A51' : '#7A6223';
      x.fillRect(i, (h - bh) / 2, bar, bh);
    }
    x.fillStyle = '#E2382B'; x.fillRect(head - q, 0, 2.5 * q, h);
    const t = player.time;
    clockEl.replaceChildren(clock(t), el('i', {}, clock(player.duration)));
    waveBox.setAttribute('aria-valuenow', t.toFixed(1)); waveBox.setAttribute('aria-valuetext', clock(t));
    atBtn.textContent = clock(now()); atBtn.classList.toggle('lock', locked !== null);
    const near = notes.find((n) => t >= n.t - 0.15 && t < n.t + 2.5)?.id;
    for (const e of app.querySelectorAll<HTMLElement>('[data-id]')) e.classList.toggle('on', e.dataset.id === near);
  }
  const loop = () => { requestAnimationFrame(loop); tick(); };

  addEventListener('keydown', (e) => {
    if ((e.target as Element).closest('input,textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === ' ' && !(e.target as Element).closest('button')) { e.preventDefault(); void toggle(); }
    else if (k === 'a' || k === '1') setSide('raw'); else if (k === 'b' || k === '2') setSide('mixed');
    else if (k === 'x') setSide(player.side === 'raw' ? 'mixed' : 'raw');
  });
  render(); setSide('mixed'); loop();
}
void main();
