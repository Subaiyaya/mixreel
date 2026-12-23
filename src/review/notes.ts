import type { Lang } from '../i18n';
import type { Side } from '../audio/player';

export interface Note { id: string; t: number; side: Side; text: string }
export type Verdict = 'approved' | 'changes' | null;
export interface NotesFile {
  app: 'MixReel'; kind: 'review-notes'; format: 1;
  reviewId: string; title: string; version: string; client: string; verdict: Verdict; exported: string;
  notes: { time: string; seconds: number; heard: Side; text: string }[];
}

export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec + 1e-6));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function toFile(meta: { id: string; title: string; version: string }, client: string, verdict: Verdict, notes: Note[], now = new Date()): NotesFile {
  return {
    app: 'MixReel', kind: 'review-notes', format: 1, reviewId: meta.id, title: meta.title, version: meta.version,
    client: client.trim(), verdict, exported: now.toISOString(),
    notes: [...notes].sort((a, b) => a.t - b.t).map((n) => ({ time: clock(n.t), seconds: Math.round(n.t * 100) / 100, heard: n.side, text: n.text })),
  };
}

const WORDS: Record<Lang, { approved: string; changes: string; from: string; none: string }> = {
  zh: { approved: '這版通過', changes: '需要修改', from: '來自', none: '沒有留言' },
  en: { approved: 'Approved', changes: 'Changes requested', from: 'From', none: 'No notes' },
  ja: { approved: 'このバージョンでOK', changes: '修正をお願いします', from: '送信者', none: 'コメントなし' },
};

export function toText(f: NotesFile, lang: Lang): string {
  const w = WORDS[lang];
  const lines = [`${f.title}${f.version ? ` (${f.version})` : ''}`];
  if (f.client) lines.push(`${w.from}: ${f.client}`);
  if (f.verdict) lines.push(`${f.verdict === 'approved' ? '✔' : '✎'} ${w[f.verdict]}`);
  lines.push('');
  if (f.notes.length) for (const n of f.notes) lines.push(`${n.time} ${n.text.replace(/\s*\n\s*/g, ' / ')}${n.heard === 'raw' ? ' (RAW)' : ''}`);
  else lines.push(w.none);
  return lines.join('\n') + '\n';
}

/** Accepts only files this app wrote; everything is re-typed because the file came from outside. */
export function parseNotes(json: string): NotesFile | null {
  try {
    const f = JSON.parse(json);
    if (f?.app !== 'MixReel' || f.kind !== 'review-notes' || !Array.isArray(f.notes)) return null;
    const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 2000) : '');
    return {
      app: 'MixReel', kind: 'review-notes', format: 1, reviewId: str(f.reviewId), title: str(f.title), version: str(f.version), client: str(f.client),
      verdict: f.verdict === 'approved' || f.verdict === 'changes' ? f.verdict : null, exported: str(f.exported),
      notes: f.notes.slice(0, 1000).filter((n: { seconds?: unknown }) => Number.isFinite(n?.seconds) && (n.seconds as number) >= 0)
        .map((n: { seconds: number; heard?: string; text?: unknown }) => ({ time: clock(n.seconds), seconds: n.seconds, heard: n.heard === 'raw' ? 'raw' : 'mixed', text: str(n.text) })),
    };
  } catch { return null; }
}
