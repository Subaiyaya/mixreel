import type { Side } from '../audio/player';
import { BANDS, FPS, PEAKS_PER_SEC, type Features } from '../dsp/features';
import type { Segment } from '../export/timeline';
import { seeded } from './paper';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Pic = HTMLCanvasElement | OffscreenCanvas | ImageBitmap | HTMLImageElement;

export interface Art { mouth: ImageBitmap; vinyl: ImageBitmap; news: ImageBitmap; grain: ImageBitmap }

export const INK = '#191815', PAPER = '#F2EDE1', CARD = '#FFFAF0', RED = '#C32B20', YELLOW = '#FFD045', NEWS = '#BDB8AC';

export interface StageState {
  /** Seconds on the MIXED timeline. */
  t: number;
  raw?: Features;
  mixed?: Features;
  /** RAW lateness, seconds. */
  offset: number;
  /** 0 = all RAW, 1 = all MIXED, between = torn in two. */
  tear: number;
  /** Seconds since the last switch (drives the stamp and the shake). */
  since: number;
  active: boolean;
  still?: boolean;
}

export interface ClipText {
  title: string; mixer: string; raw: string; mixed: string; badge: string; credit: boolean;
  segments: Segment[]; clip: number; length: number; font: string;
}

const mk = (w: number, h: number): OffscreenCanvas => new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)));
const c2 = (c: OffscreenCanvas) => c.getContext('2d')!;

function greyscale(img: Pic, w: number, h: number, lift = 0): OffscreenCanvas {
  const c = mk(w, h), x = c2(c);
  x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const v = Math.min(255, (p[i] * 0.42 + p[i + 1] * 0.5 + p[i + 2] * 0.08) * (1 - lift) + 235 * lift);
    p[i] = v; p[i + 1] = v * 0.985; p[i + 2] = v * 0.95;
  }
  x.putImageData(d, 0, 0);
  return c;
}

function dots(x: Ctx, w: number, h: number, gap: number, r: number, color: string, alpha: (px: number, py: number) => number) {
  x.fillStyle = color;
  for (let j = 0, y = 0; y < h + gap; j++, y += gap * 0.866) {
    for (let px = j % 2 ? gap / 2 : 0; px < w + gap; px += gap) {
      const s = r * alpha(px / w, y / h);
      if (s > 0.25) { x.beginPath(); x.arc(px, y, s, 0, 6.2832); x.fill(); }
    }
  }
}

export interface Layout { cx: number; cy: number; R: number; u: number; tall: boolean }

/** `u` is the drawing unit: 1 at a 1080 px short edge. */
export function layoutFor(w: number, h: number, clip: boolean): Layout {
  const tall = h > w, u = Math.min(w, h) / 1080;
  if (!clip) { const R = Math.min(h * 0.37, w * 0.27); return { cx: w / 2, cy: h * (w < 900 && h > w * 0.8 ? 0.51 : 0.47), R, u, tall }; }
  return tall ? { cx: w / 2, cy: h * 0.44, R: w * 0.315, u, tall } : { cx: w * 0.665, cy: h * 0.43, R: h * 0.31, u, tall };
}

interface World { bg: OffscreenCanvas; reel: OffscreenCanvas; mouth: OffscreenCanvas }

export class Stage {
  private key = '';
  private worlds!: Record<Side, World>;
  private wedge: { a0: number; a1: number; len: number; cut: number }[] = [];
  private edge: number[] = [];

  constructor(private art: Art) {
    const r = seeded(9);
    for (let i = 0; i < BANDS * 2; i++) {
      const w = Math.PI / BANDS / 1;
      this.wedge.push({ a0: -w * (0.36 + r() * 0.06), a1: w * (0.36 + r() * 0.06), len: 0.94 + r() * 0.12, cut: (r() - 0.5) * 0.05 });
    }
    let v = 0;
    for (let i = 0; i <= 90; i++) { v = Math.max(-1, Math.min(1, v + (r() - 0.5) * 0.95)); this.edge.push(v); }
  }

  private build(w: number, h: number, L: Layout) {
    const key = `${w}x${h}x${L.cx | 0}x${L.R | 0}`;
    if (key === this.key) return;
    this.key = key;
    this.worlds = { raw: this.world('raw', w, h, L), mixed: this.world('mixed', w, h, L) };
  }

  private world(side: Side, w: number, h: number, L: Layout): World {
    const raw = side === 'raw', unit = Math.max(w, h);
    const bg = mk(w, h), x = c2(bg);
    if (raw) {
      const n = this.art.news, s = Math.max((w * 1.04) / n.width, (h * 1.04) / n.height, (unit / 1500) * 1.1);
      x.fillStyle = NEWS; x.fillRect(0, 0, w, h);
      x.save(); x.translate(w / 2, h / 2); x.rotate(-0.035);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) x.drawImage(n, (i - 0.5) * n.width * s, (j - 0.5) * n.height * s, n.width * s + 1, n.height * s + 1);
      x.restore();
      x.fillStyle = 'rgba(178,173,161,.62)'; x.fillRect(0, 0, w, h);
      dots(x, w, h, Math.max(7, unit / 150), Math.max(3, unit / 330), 'rgba(25,24,21,.34)', (px, py) => Math.max(0, Math.hypot((px - L.cx / w) * (w / unit) * 1.5, (py - L.cy / h) * (h / unit) * 1.5) - 0.3));
    } else {
      x.fillStyle = YELLOW; x.fillRect(0, 0, w, h);
      dots(x, w, h, Math.max(7, unit / 150), Math.max(1.1, unit / 1000), 'rgba(25,24,21,.2)', () => 1);
      dots(x, w, h, Math.max(9, unit / 110), Math.max(3.4, unit / 260), 'rgba(225,120,20,.5)', (px, py) => Math.max(0, Math.hypot((px - L.cx / w) * (w / unit) * 1.5, (py - L.cy / h) * (h / unit) * 1.5) - 0.42));
    }
    x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.6;
    for (let gy = 0; gy < h; gy += 192) for (let gx = 0; gx < w; gx += 192) x.drawImage(this.art.grain, gx, gy);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    return { bg, reel: this.reel(raw, L.R), mouth: this.mouth(raw, L.R * 1.3) };
  }

  private mouth(raw: boolean, w: number): OffscreenCanvas {
    const m = this.art.mouth, h = (w * m.height) / m.width;
    if (raw) return greyscale(m, w, h, 0.12);
    const c = mk(w, h);
    c2(c).drawImage(m, 0, 0, c.width, c.height);
    return c;
  }

  /** Paper tape reel: halftone tape pack with a three-window flange. */
  private reel(raw: boolean, R: number): OffscreenCanvas {
    const pad = R * 0.06, s = (R + pad) * 2, c = mk(s, s), x = c2(c), m = s / 2;
    x.translate(m, m);
    x.beginPath(); x.arc(0, 0, R, 0, 6.2832); x.fillStyle = INK; x.fill();
    const v = raw ? greyscale(this.art.vinyl, R * 2, R * 2, 0.16) : this.art.vinyl;
    x.save(); x.clip(); x.drawImage(v, -R, -R, R * 2, R * 2); x.restore();
    const flange = new Path2D();
    const r = seeded(raw ? 4 : 6);
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * 6.2832, q = R * (0.985 + (r() - 0.5) * 0.02);
      if (i) flange.lineTo(Math.cos(a) * q, Math.sin(a) * q); else flange.moveTo(q, 0);
    }
    flange.closePath();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * 6.2832 - 1.5708, half = 0.72, r0 = R * 0.36, r1 = R * 0.86;
      const P = (rr: number, d: number): [number, number] => [Math.cos(a + d) * rr, Math.sin(a + d) * rr];
      flange.moveTo(...P(r0, -half * 0.55));
      flange.quadraticCurveTo(...P(r0 * 0.86, 0), ...P(r0, half * 0.55));
      for (let i = 0; i <= 14; i++) { const d = half - (i / 14) * half * 2; flange.lineTo(...P(r1 * (1 + (r() - 0.5) * 0.012), d)); }
      flange.closePath();
    }
    x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = R * 0.03; x.shadowOffsetX = R * 0.012; x.shadowOffsetY = R * 0.02;
    x.fillStyle = raw ? '#D6D1C4' : CARD; x.fill(flange, 'evenodd'); x.restore();
    x.save(); x.clip(flange, 'evenodd');
    x.translate(-R, -R);
    dots(x, R * 2, R * 2, R / 26, R / 46, raw ? 'rgba(25,24,21,.42)' : 'rgba(195,43,32,.55)', (px, py) => Math.max(0, (px + py - 0.95) * 0.95));
    x.restore();
    x.lineWidth = Math.max(1.5, R * 0.012); x.strokeStyle = INK; x.beginPath(); x.arc(0, 0, R * 0.985, 0, 6.2832); x.stroke();
    return c;
  }

  private value(f: Features | undefined, time: number, band: number): number {
    if (!f) return 0;
    const at = Math.round(time * FPS);
    let v = 0;
    for (let k = 0, g = 1; k < 5; k++, g *= 0.82) { const i = at - k; if (i >= 0 && i < f.frames) v = Math.max(v, f.spectrum[i * BANDS + band] * g); }
    return v / 255;
  }
  private level(f: Features | undefined, time: number): number {
    const i = Math.round(time * FPS);
    return f && i >= 0 && i < f.frames ? f.level[i] / 255 : 0;
  }

  private paint(x: Ctx, side: Side, w: number, h: number, L: Layout, s: StageState) {
    const W = this.worlds[side], raw = side === 'raw', f = raw ? s.raw : s.mixed, time = s.t + (raw ? s.offset : 0);
    x.drawImage(W.bg, 0, 0);
    const { cx, cy, R } = L, reach = Math.max(w, h) * 0.6;
    const idle = (b: number) => (raw ? Math.max(0.03, 0.3 - Math.abs(b - 9) * 0.03) : 0.36 + 0.3 * Math.abs(Math.sin(b * 1.9 + 0.6)));
    const poly = (i: number, r1: number, dx: number, dy: number) => {
      const g = this.wedge[i], b = i < BANDS ? i : BANDS * 2 - 1 - i;
      const base = Math.PI / 2 + (i < BANDS ? 1 : -1) * ((b + 0.5) / BANDS) * Math.PI;
      const r0 = R * 0.6, k0 = 0.62;
      x.beginPath();
      x.moveTo(cx + dx + Math.cos(base + g.a0 * k0) * r0, cy + dy + Math.sin(base + g.a0 * k0) * r0);
      x.lineTo(cx + dx + Math.cos(base + g.a0) * r1 * (1 + g.cut), cy + dy + Math.sin(base + g.a0) * r1 * (1 + g.cut));
      x.lineTo(cx + dx + Math.cos(base + g.a1) * r1 * (1 - g.cut), cy + dy + Math.sin(base + g.a1) * r1 * (1 - g.cut));
      x.lineTo(cx + dx + Math.cos(base + g.a1 * k0) * r0, cy + dy + Math.sin(base + g.a1 * k0) * r0);
      x.closePath(); x.fill();
    };
    const lens = this.wedge.map((g, i) => {
      const b = i < BANDS ? i : BANDS * 2 - 1 - i;
      const v = s.active ? this.value(f, time, b) : idle(b);
      return R * 1.06 + Math.max(0, v) ** 1.7 * reach * 1.12 * g.len;
    });
    const d = Math.max(2, R * 0.022);
    x.fillStyle = 'rgba(25,24,21,.34)';
    for (let i = 0; i < lens.length; i++) poly(i, lens[i], d, d * 1.4);
    for (let i = 0; i < lens.length; i++) {
      const b = i < BANDS ? i : BANDS * 2 - 1 - i;
      x.fillStyle = raw ? (b % 2 ? '#6F6B62' : '#35322D') : b % 2 ? CARD : RED;
      poly(i, lens[i], 0, 0);
    }
    const lv = s.active ? this.level(f, time) : 0.35;
    const spin = s.still ? 0.3 : s.t * 1.7, pop = 1 + (raw ? 0.01 : 0.035) * lv;
    x.save(); x.translate(cx, cy);
    x.fillStyle = 'rgba(25,24,21,.36)'; x.beginPath(); x.arc(d * 1.4, d * 2.2, R * pop, 0, 6.2832); x.fill();
    x.save(); x.rotate(spin); x.scale(pop, pop); x.drawImage(W.reel, -W.reel.width / 2, -W.reel.height / 2); x.restore();
    x.rotate(-0.06 + Math.sin(s.t * 3.1) * 0.02 * (s.active ? 1 : 0));
    const sx = 1 - lv * 0.05, sy = (raw ? 0.8 : 0.82) + lv * (raw ? 0.2 : 0.34);
    x.scale(sx, sy);
    x.globalAlpha = 0.4; x.filter = 'none';
    x.drawImage(this.shadow(W.mouth), -W.mouth.width / 2 + d * 1.5, -W.mouth.height / 2 + d * 2.4);
    x.globalAlpha = 1;
    x.drawImage(W.mouth, -W.mouth.width / 2, -W.mouth.height / 2);
    x.restore();
  }

  private shadows = new WeakMap<OffscreenCanvas, OffscreenCanvas>();
  private shadow(c: OffscreenCanvas): OffscreenCanvas {
    let s = this.shadows.get(c);
    if (!s) {
      s = mk(c.width, c.height);
      const x = c2(s); x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = INK; x.fillRect(0, 0, c.width, c.height);
      this.shadows.set(c, s);
    }
    return s;
  }

  draw(x: Ctx, w: number, h: number, s: StageState, clip?: ClipText) {
    const L = layoutFor(w, h, !!clip);
    this.build(w, h, L);
    x.save();
    if (!s.still && s.since < 0.3) {
      const k = (1 - s.since / 0.3) ** 2 * 12 * L.u;
      x.translate(Math.sin(s.since * 95) * k, Math.cos(s.since * 78) * k * 0.6);
      x.translate(w / 2, h / 2); x.scale(1.025, 1.025); x.translate(-w / 2, -h / 2);
    }
    const tear = Math.max(0, Math.min(1, s.tear));
    if (tear < 1) this.paint(x, 'raw', w, h, L, s);
    if (tear > 0) {
      const rough = Math.max(6, Math.min(w, h) * 0.022), lean = h * 0.07, margin = lean + rough * 4;
      const mid = w + margin - tear * (w + margin * 2);
      const path = (extra: number, jag: number) => {
        x.beginPath();
        x.moveTo(w + 40, -20);
        for (let i = 0; i <= 90; i++) {
          const y = -20 + ((h + 40) * i) / 90;
          x.lineTo(mid + lean * (1 - (2 * i) / 90) - extra + this.edge[(i * jag) % 91] * rough, y);
        }
        x.lineTo(w + 40, h + 20); x.closePath();
      };
      if (tear < 1) {
        x.save(); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = rough * 1.6; x.shadowOffsetX = -rough * 0.4;
        path(rough * 1.1, 7); x.fillStyle = '#FBF7EC'; x.fill(); x.restore();
        x.save(); path(0, 1); x.clip(); this.paint(x, 'mixed', w, h, L, s); x.restore();
      } else this.paint(x, 'mixed', w, h, L, s);
    }
    x.restore();
    if (clip) this.overlay(x, w, h, L, s, clip);
  }

  // ---- text and tape for the exported clip -------------------------------------------------

  private slip(x: Ctx, cx: number, cy: number, w: number, h: number, rot: number, fill: string, seed: number, u: number) {
    const r = seeded(seed), j = () => (r() - 0.5) * 9 * u;
    x.translate(cx, cy); x.rotate(rot);
    const p = new Path2D(), n = Math.max(6, Math.round(w / (34 * u)));
    for (let i = 0; i <= n; i++) p.lineTo(-w / 2 + (w * i) / n, -h / 2 + j());
    p.lineTo(w / 2 + j(), 0);
    for (let i = n; i >= 0; i--) p.lineTo(-w / 2 + (w * i) / n, h / 2 + j());
    p.lineTo(-w / 2 + j(), 0); p.closePath();
    x.save(); x.translate(7 * u, 10 * u); x.fillStyle = 'rgba(25,24,21,.42)'; x.fill(p); x.restore();
    x.fillStyle = fill; x.fill(p);
  }

  private fit(x: Ctx, text: string, font: string, weight: number, size: number, max: number, min = 0.5): { lines: string[]; size: number } {
    const set = (s: number) => { x.font = `${weight} ${s}px ${font}`; };
    set(size);
    let k = Math.min(1, max / Math.max(1, x.measureText(text).width));
    if (k >= 0.72 || text.length < 6) { size *= Math.max(min, k); set(size); return { lines: [text], size }; }
    // Two lines: break near the middle, at a space when there is one.
    const mid = text.length / 2;
    let cut = Math.round(mid), best = Infinity;
    for (let i = 1; i < text.length; i++) if (/\s/.test(text[i]) && Math.abs(i - mid) < best && Math.abs(i - mid) < mid * 0.6) { best = Math.abs(i - mid); cut = i; }
    const lines = [text.slice(0, cut).trim(), text.slice(cut).trim()];
    k = Math.min(1, max / Math.max(...lines.map((l) => x.measureText(l).width)));
    size *= Math.max(min, k); set(size);
    return { lines, size };
  }

  private overlay(x: Ctx, w: number, h: number, L: Layout, s: StageState, c: ClipText) {
    const { u, tall } = L, clipT = c.clip;
    const mixed = (c.segments.find((g) => clipT < g.end) ?? c.segments[c.segments.length - 1])?.side === 'mixed';
    x.textBaseline = 'middle';

    // Title
    const tx = tall ? w / 2 : w * 0.215, tw = tall ? w * 0.8 : w * 0.33, ty = tall ? h * 0.145 : h * 0.2;
    const big = this.fit(x, c.title, c.font, 900, (tall ? 150 : 112) * u, tw);
    x.textAlign = 'center';
    big.lines.forEach((line, i) => {
      x.save();
      x.font = `900 ${big.size}px ${c.font}`;
      const lw = x.measureText(line).width + big.size * 0.55, lh = big.size * 1.28;
      this.slip(x, tx + (i ? 14 * u : 0), ty + (i - (big.lines.length - 1) / 2) * lh * 1.0, lw, lh, i ? 0.018 : -0.022, i ? CARD : INK, 60 + i, u);
      x.fillStyle = i ? INK : CARD; x.fillText(line, 0, big.size * 0.04);
      x.restore();
    });
    if (c.mixer) {
      x.save();
      const m = this.fit(x, c.mixer, c.font, 700, 50 * u, tw * 0.9, 0.4).size, mw = x.measureText(c.mixer).width + 48 * u;
      this.slip(x, tx + (tall ? 0 : -12 * u), ty + (big.lines.length * big.size * 1.28) / 2 + 52 * u, mw, m * 1.7, 0.012, big.lines.length > 1 ? YELLOW : CARD, 71, u);
      x.fillStyle = INK; x.font = `700 ${m}px ${c.font}`; x.fillText(c.mixer, 0, m * 0.05); x.restore();
    }

    // Stamp: slams in on every switch.
    const sx = tall ? w / 2 : w * 0.215, sy = tall ? h * 0.692 : h * 0.6;
    const k = s.still ? 1 : Math.min(1, s.since / 0.14), slam = 1 + (1 - k) ** 2 * 0.6;
    const word = mixed ? 'MIXED' : 'RAW', sub = mixed ? c.mixed : c.raw, size = (tall ? 178 : 150) * u;
    x.save();
    x.translate(sx, sy); x.scale(slam, slam);
    x.font = `400 ${size}px "MR Poster", Impact, sans-serif`;
    const ww = x.measureText(word).width, bw = ww + size * 0.62, bh = size * 1.86;
    this.slip(x, 0, 0, bw, bh, mixed ? -0.05 : 0.035, mixed ? RED : '#E6E2D6', mixed ? 82 : 83, u);
    x.strokeStyle = mixed ? CARD : INK; x.lineWidth = 7 * u; x.strokeRect(-bw / 2 + 20 * u, -bh / 2 + 20 * u, bw - 40 * u, bh - 40 * u);
    x.lineWidth = 2.5 * u; x.strokeRect(-bw / 2 + 32 * u, -bh / 2 + 32 * u, bw - 64 * u, bh - 64 * u);
    x.fillStyle = mixed ? CARD : INK; x.fillText(word, 0, -size * 0.12);
    x.font = `800 ${size * 0.25}px ${c.font}`; x.fillText(sub, 0, size * 0.52);
    x.restore();

    // Tape: the next few seconds slide under a fixed playhead.
    const span = tall ? 5 : 8, ph = 0.36, th = (tall ? 200 : 180) * u, top = tall ? h * 0.79 : h - th;
    x.fillStyle = INK; x.fillRect(0, top, w, th);
    x.fillStyle = 'rgba(255,250,240,.16)';
    const tick = w / span;
    for (let n = Math.ceil(clipT - span * ph); n < clipT + span; n++) x.fillRect((n - clipT) * tick + w * ph, top, 2 * u, th);
    const bar = 11 * u, stepT = (15 * u * span) / w;
    for (let i = Math.floor((clipT - span * ph) / stepT); i * stepT < clipT + span * (1 - ph) + stepT; i++) {
      const bt = i * stepT;
      if (bt < 0 || bt > c.length) continue;
      const side = c.segments.find((g) => bt < g.end)?.side ?? 'raw', f = side === 'raw' ? s.raw : s.mixed;
      let v = 0.03;
      if (f) {
        const at = Math.round((s.t - clipT + bt + (side === 'raw' ? s.offset : 0)) * PEAKS_PER_SEC), n = Math.max(1, Math.round(stepT * PEAKS_PER_SEC));
        for (let q = at; q < at + n; q++) if (q >= 0 && q * 2 + 1 < f.peaks.length) v = Math.max(v, f.peaks[q * 2 + 1], -f.peaks[q * 2]);
      }
      v = Math.min(1, v * (side === 'raw' ? this.rawScale(s) : this.mixScale(s)));
      x.fillStyle = side === 'raw' ? (bt < clipT ? '#8C877A' : '#5E5A51') : bt < clipT ? YELLOW : '#B08A1D';
      const bh2 = Math.max(6 * u, v * th * 0.76);
      x.fillRect((bt - clipT) * tick + w * ph, top + th / 2 - bh2 / 2, bar, bh2);
    }
    x.fillStyle = RED; x.fillRect(w * ph - 3 * u, top - 14 * u, 7 * u, th + 28 * u);
    x.beginPath(); x.moveTo(w * ph - 20 * u, top - 22 * u); x.lineTo(w * ph + 21 * u, top - 22 * u); x.lineTo(w * ph, top + 8 * u); x.fill();

    // Small print
    const chip = (text: string, px: number, py: number, fill: string, ink: string, sz: number, align: 'l' | 'r', rot: number, seed: number) => {
      x.save(); x.font = `800 ${sz}px ${c.font}`;
      const cw = x.measureText(text).width + sz * 1.1;
      this.slip(x, align === 'l' ? px + cw / 2 : px - cw / 2, py, cw, sz * 1.75, rot, fill, seed, u * 0.6);
      x.fillStyle = ink; x.fillText(text, 0, sz * 0.05); x.restore();
    };
    const cy = tall ? top + th + 78 * u : top - 58 * u;
    if (c.badge) chip(c.badge, tall ? w * 0.09 : w * 0.415, cy, CARD, INK, 44 * u, 'l', -0.012, 91);
    if (c.credit) chip('MixReel', tall ? w * 0.91 : w * 0.965, cy, INK, CARD, 44 * u, 'r', 0.014, 92);
  }

  private rawScale(s: StageState) { return this.norm(s.raw); }
  private mixScale(s: StageState) { return this.norm(s.mixed); }
  private norms = new WeakMap<Features, number>();
  private norm(f?: Features) {
    if (!f) return 1;
    let v = this.norms.get(f);
    if (!v) { let m = 0.05; for (const p of f.peaks) m = Math.max(m, Math.abs(p)); v = 1 / m; this.norms.set(f, v); }
    return v;
  }
}

/** Tear position during a clip: a quick rip at every cut. */
export function clipTear(segs: Segment[], t: number): { tear: number; since: number } {
  const i = Math.max(0, segs.findIndex((s) => t < s.end)), s = segs[i < 0 ? segs.length - 1 : i] ?? segs[segs.length - 1];
  const since = t - s.start, to = s.side === 'mixed' ? 1 : 0;
  if (i <= 0) return { tear: to, since: 9 };
  const k = Math.min(1, since / 0.22), e = 1 - (1 - k) ** 3;
  return { tear: to ? e : 1 - e, since };
}
