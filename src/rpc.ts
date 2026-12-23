import type { Jobs } from './worker';

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let next = 1;
const waiting = new Map<number, { ok: (v: never) => void; no: (e: Error) => void; progress?: (p: number) => void }>();
worker.onmessage = (e) => {
  const { id, ok, out, error, progress } = e.data, w = waiting.get(id);
  if (!w) return;
  if (progress !== undefined) { w.progress?.(progress); return; }
  waiting.delete(id);
  if (ok) w.ok(out as never); else w.no(new Error(error));
};
worker.onerror = (e) => { for (const w of waiting.values()) w.no(new Error(e.message)); waiting.clear(); };

export function call<K extends keyof Jobs>(job: K, data: Jobs[K]['in'], transfer: Transferable[] = [], progress?: (p: number) => void): Promise<Jobs[K]['out']> {
  return new Promise((ok, no) => {
    const id = next++;
    waiting.set(id, { ok, no, progress });
    worker.postMessage({ id, job, data }, transfer);
  });
}
