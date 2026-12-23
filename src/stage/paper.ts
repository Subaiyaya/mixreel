/** Deterministic "cut by hand" geometry shared by CSS, the stage and the client page. */
export function seeded(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** CSS polygon() with torn edges. `depth` in px. */
export function tornCss(seed: number, nx: number, ny: number, depth: number, sides = 'trbl'): string {
  const r = seeded(seed), p: string[] = [];
  let w = 0;
  const j = (on: boolean) => { w = Math.max(0, Math.min(depth, w + (r() - 0.5) * depth * 1.3)); return on ? w.toFixed(1) : '0'; };
  const has = (s: string) => sides.includes(s);
  for (let i = 0; i <= nx; i++) p.push(`${((i / nx) * 100).toFixed(1)}% ${j(has('t'))}px`);
  for (let i = 1; i < ny; i++) p.push(`calc(100% - ${j(has('r'))}px) ${((i / ny) * 100).toFixed(1)}%`);
  for (let i = nx; i >= 0; i--) p.push(`${((i / nx) * 100).toFixed(1)}% calc(100% - ${j(has('b'))}px)`);
  for (let i = ny - 1; i > 0; i--) p.push(`${j(has('l'))}px ${((i / ny) * 100).toFixed(1)}%`);
  return `polygon(${p.join(',')})`;
}

export function installPaper(root: HTMLElement) {
  const set = (k: string, v: string) => root.style.setProperty(k, v);
  set('--torn-a', tornCss(3, 26, 12, 5));
  set('--torn-b', tornCss(8, 22, 10, 5));
  set('--torn-c', tornCss(14, 30, 14, 4));
  set('--strip-a', tornCss(21, 14, 4, 3));
  set('--strip-b', tornCss(34, 12, 4, 3));
  set('--edge-t', tornCss(55, 60, 2, 12, 't'));
}
