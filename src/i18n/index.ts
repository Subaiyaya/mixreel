import { zh, type Dict } from './zh';
import { en } from './en';
import { ja } from './ja';

export type Lang = 'zh' | 'en' | 'ja';
export type Key = keyof Dict;
export const LANGS: Lang[] = ['zh', 'en', 'ja'];
export const dicts: Record<Lang, Dict> = { zh, en, ja };
export const HTML_LANG: Record<Lang, string> = { zh: 'zh-Hant-TW', en: 'en', ja: 'ja' };

let current: Lang = 'zh';
export const lang = () => current;
export function setLang(l: Lang) { current = l; }
export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return dicts[current][key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}
export function detectLang(saved: string | null, langs: readonly string[]): Lang {
  if (saved && (LANGS as string[]).includes(saved)) return saved as Lang;
  for (const l of langs) {
    if (/^zh/i.test(l)) return 'zh';
    if (/^ja/i.test(l)) return 'ja';
    if (/^en/i.test(l)) return 'en';
  }
  return 'en';
}
