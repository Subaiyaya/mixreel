import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGS, detectLang, dicts } from '../src/i18n';
import { reviewDicts } from '../src/i18n/review';

const root = new URL('..', import.meta.url), read = (p: string) => readFileSync(new URL(p, root), 'utf8');
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

for (const [name, set] of Object.entries({ app: dicts, 'client page': reviewDicts })) describe(`${name} translations`, () => {
  const keys = Object.keys(set.zh).sort();
  for (const l of LANGS) it(`${l} has every key, none empty, same placeholders`, () => {
    const d = set[l] as Record<string, string>, zh = set.zh as Record<string, string>;
    expect(Object.keys(d).sort()).toEqual(keys);
    for (const k of keys) { expect(d[k].trim(), k).not.toBe(''); expect(holes(d[k]), k).toEqual(holes(zh[k])); }
  });
  it('no language was left untranslated', () => {
    for (const k of keys) { expect((set.en as Record<string, string>)[k], k).not.toMatch(/[\u3040-\u30ff\u4e00-\u9fff]/); }
    const same = keys.filter((k) => (set.ja as Record<string, string>)[k] === (set.zh as Record<string, string>)[k]); expect(same.length).toBeLessThan(10); // short shared words such as 再生
  });
});

it('every key used in the page and the code exists, and none is dead', () => {
  const src = ['index.html', ...readdirSync(new URL('src/ui', root)).filter((f) => f.endsWith('.ts')).map((f) => `src/ui/${f}`)].map(read).join('\n');
  const html = [...src.matchAll(/data-i18n(?:-label|-ph)?="(\w+)"/g)].map((m) => m[1]);
  for (const k of html) expect(dicts.zh, k).toHaveProperty(k);
  const dead = Object.keys(dicts.zh).filter((k) => !html.includes(k) && !['approved', 'changes'].includes(k) /* looked up by verdict */ && !new RegExp(`['"]${k}['"]`).test(src)); expect(dead).toEqual([]);
});
it('picks a sensible first language', () => {
  expect(detectLang(null, ['zh-TW'])).toBe('zh'); expect(detectLang(null, ['ja-JP', 'en'])).toBe('ja'); expect(detectLang(null, ['fr', 'de'])).toBe('en'); expect(detectLang('en', ['zh'])).toBe('en'); expect(detectLang('xx', ['ja'])).toBe('ja');
});
it('every language says that only the .json file loads back', () => {
  for (const l of LANGS) {
    expect(reviewDicts[l].step, l).toContain('JSON');
    for (const s of [reviewDicts[l].saved, reviewDicts[l].send, dicts[l].tipJson, dicts[l].errNotes]) expect(s, l).toContain('.json');
    for (const s of [dicts[l].tipJson, dicts[l].errNotes]) expect(s, l).toContain(reviewDicts[l].json); // names the button the client really sees
    expect(reviewDicts[l].readOnly, l).toContain('MixReel'); expect(dicts[l].tipPhone, l).toContain('iPhone');
  }
});
