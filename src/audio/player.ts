export type Side = 'raw' | 'mixed';

const FADE = 0.01;

/**
 * Plays two takes in lockstep and switches between them without a gap.
 * Time is the MIXED timeline; RAW is shifted by `offset` seconds (positive = RAW starts late in its file).
 */
export class ABPlayer {
  readonly ctx: AudioContext;
  side: Side = 'raw';
  loop = false;
  playing = false;
  onEnd: () => void = () => {};
  private bufs: Partial<Record<Side, AudioBuffer>> = {};
  private src: AudioBufferSourceNode[] = [];
  private offset = 0;
  private gains: Record<Side, number> = { raw: 1, mixed: 1 };
  private trim: Record<Side, GainNode>;
  private gate: Record<Side, GainNode>;
  private stereo: GainNode;
  private phone: GainNode;
  private startedAt = 0;
  private startedFrom = 0;
  private pos = 0;
  private run = 0;

  constructor(ctx = new AudioContext({ latencyHint: 'interactive' })) {
    this.ctx = ctx;
    const g = (v: number) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    this.trim = { raw: g(1), mixed: g(1) };
    this.gate = { raw: g(1), mixed: g(0) };
    this.stereo = g(1);
    this.phone = g(0);
    // One speaker, no bass, no air: roughly what a phone on a desk does to a mix.
    const fold = g(1);
    fold.channelCount = 1; fold.channelCountMode = 'explicit'; fold.channelInterpretation = 'speakers';
    const eq = (type: BiquadFilterType, f: number, q: number, db = 0) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = db; return n; };
    const chain = [fold, eq('highpass', 380, 0.8), eq('highpass', 300, 0.7), eq('peaking', 2400, 0.9, 4), eq('lowpass', 9500, 0.7), this.phone];
    chain.reduce((a, b) => { a.connect(b); return b; });
    for (const s of ['raw', 'mixed'] as const) {
      this.trim[s].connect(this.gate[s]);
      this.gate[s].connect(this.stereo);
      this.gate[s].connect(fold);
    }
    this.stereo.connect(ctx.destination);
    this.phone.connect(ctx.destination);
    // Keep playing when an iPhone's ring switch is off.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
  }

  setBuffer(side: Side, buf: AudioBuffer | undefined) {
    this.pause();
    if (buf) this.bufs[side] = buf; else delete this.bufs[side];
    this.pos = 0;
  }
  has(side: Side) { return !!this.bufs[side]; }
  get duration() { return this.bufs.mixed?.duration ?? this.bufs.raw?.duration ?? 0; }

  get time() {
    if (!this.playing) return this.pos;
    const t = this.startedFrom + this.ctx.currentTime - this.startedAt - (this.ctx.outputLatency || 0);
    return Math.max(this.startedFrom, Math.min(this.duration, t));
  }

  private ramp(p: AudioParam, v: number) {
    const now = this.ctx.currentTime;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(v, now + FADE);
  }

  private stop() {
    this.run++;
    for (const s of this.src) { s.onended = null; try { s.stop(); } catch { /* never started */ } s.disconnect(); }
    this.src = [];
  }

  private start(from: number) {
    this.stop();
    const id = this.run, when = this.ctx.currentTime + 0.02;
    for (const side of ['raw', 'mixed'] as const) {
      const buffer = this.bufs[side];
      if (!buffer) continue;
      const at = from + (side === 'raw' ? this.offset : 0);
      if (at >= buffer.duration) continue;
      const n = this.ctx.createBufferSource();
      n.buffer = buffer;
      n.connect(this.trim[side]);
      n.start(when + Math.max(0, -at), Math.max(0, at));
      if (side === 'mixed' || !this.bufs.mixed) n.onended = () => { if (id === this.run) this.finish(); };
      this.src.push(n);
    }
    this.startedAt = when;
    this.startedFrom = from;
  }

  private finish() {
    this.stop();
    this.pos = 0;
    if (this.loop) this.start(0);
    else { this.playing = false; this.onEnd(); }
  }

  async play() {
    if (this.playing || !this.duration) return;
    this.playing = true;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (this.playing) this.start(this.pos >= this.duration - 0.05 ? 0 : this.pos);
  }
  pause() {
    if (!this.playing) return;
    this.pos = this.time;
    this.playing = false;
    this.stop();
  }
  seek(t: number) {
    this.pos = Math.max(0, Math.min(this.duration - 0.01, t));
    if (this.playing) this.start(this.pos);
  }
  setSide(side: Side) {
    this.side = side;
    this.ramp(this.gate.raw.gain, side === 'raw' ? 1 : 0);
    this.ramp(this.gate.mixed.gain, side === 'mixed' ? 1 : 0);
  }
  setGains(raw: number, mixed: number) {
    this.gains = { raw, mixed };
    this.ramp(this.trim.raw.gain, raw);
    this.ramp(this.trim.mixed.gain, mixed);
  }
  getGains() { return { ...this.gains }; }
  setOffset(sec: number) {
    if (sec === this.offset) return;
    const t = this.time;
    this.offset = sec;
    if (this.playing) this.start(t);
  }
  setPhone(on: boolean) {
    this.ramp(this.stereo.gain, on ? 0 : 1);
    this.ramp(this.phone.gain, on ? 1.4 : 0);
  }
}
