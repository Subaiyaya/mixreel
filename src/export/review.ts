import type { Lang } from '../i18n';

export interface ReviewMeta {
  app: 'MixReel';
  format: 1;
  id: string;
  title: string;
  mixer: string;
  version: string;
  lang: Lang;
  duration: number;
  /** ms that was removed from RAW before packing. */
  offsetMs: number;
  /** Linear gains that make both takes equally loud. */
  gains: { raw: number; mixed: number };
  lufs: { raw: number; mixed: number };
  matched: boolean;
  created: string;
}

export interface ReviewAssets { js: string; css: string; font: string }

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** JSON that is safe inside a <script> element. */
export const safeJson = (v: unknown) => JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function fileSlug(title: string): string {
  const s = title.normalize('NFKC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().replace(/\s+/g, '-').replace(/^[.\-\s]+|[.\-\s]+$/g, '');
  return s.slice(0, 60) || 'mix';
}

const HTML_LANG: Record<Lang, string> = { zh: 'zh-Hant-TW', en: 'en', ja: 'ja' };
const OPEN_ELSEWHERE: Record<Lang, string> = {
  zh: '這個預覽畫面不能執行程式（iPhone 的「檔案」預覽常會這樣）。先聽下面兩軌，或用電腦、Android 的瀏覽器打開這個檔案，就能切換與留言。',
  en: 'This previewer blocks scripts (the iPhone Files preview often does). Listen below, or open the file in a desktop or Android browser to switch and leave notes.',
  ja: 'このプレビューではスクリプトが動きません（iPhoneの「ファイル」でよく起こります）。下の2曲を聴くか、PC・Androidのブラウザで開くと切り替えとコメントが使えます。',
};

/**
 * One self-contained page. Audio lives in two <audio> elements, so even a viewer that blocks
 * scripts (mail or chat previews) still shows two working players.
 */
export function buildReview(meta: ReviewMeta, audio: { mime: string; raw: string; mixed: string }, a: ReviewAssets): string[] {
  const script = a.js.replace(/<\/(script)/gi, '<\\/$1');
  return [
    `<!doctype html>
<html lang="${HTML_LANG[meta.lang]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; media-src data: blob:; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="generator" content="MixReel">
<title>${esc(meta.title)} | MixReel</title>
<style>@font-face{font-family:"MR Poster";src:url(data:font/woff2;base64,${a.font}) format("woff2")}
${a.css.replace(/<\/(style)/gi, '<\\/$1')}</style>
</head>
<body class="is-raw">
<main id="app">
<div id="fallback"><h1>${esc(meta.title)}</h1><p>${OPEN_ELSEWHERE[meta.lang]}</p>
<p><b>RAW</b><br><audio id="audio-raw" controls preload="none" src="data:${audio.mime};base64,`, audio.raw, `"></audio></p>
<p><b>MIXED</b><br><audio id="audio-mixed" controls preload="none" src="data:${audio.mime};base64,`, audio.mixed, `"></audio></p></div>
</main>
<script id="meta" type="application/json">${safeJson(meta)}</script>
<script>${script}</script>
</body>
</html>
`];
}
