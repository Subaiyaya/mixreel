<p align="center"><img src="docs/images/hero.png" alt="MixReel: a singing mouth torn in half, newsprint on the RAW side, colour on the MIXED side" width="100%"></p>

<h1 align="center">MixReel</h1>
<p align="center"><b>Hear what the mix did.</b><br>Before/after for mixing engineers. Free, open source, 100% in your browser.</p>
<p align="center"><a href="https://subaiyaya.github.io/mixreel/"><b>▶ Open MixReel</b></a> · <a href="https://github.com/Subaiyaya/mixreel">GitHub</a> · <a href="https://subaiyaya.github.io/scissorsound/">ScissorSound</a></p>
<p align="center"><a href="#english">English</a> · <a href="#繁體中文">繁體中文</a> · <a href="#日本語">日本語</a></p>

<p align="center"><img src="docs/images/clip.webp" alt="A before/after clip made with MixReel" width="720"></p>

## English

You spent three days on a mix. Your client hears "it's louder". MixReel lets them hear the rest.

**Press play and it works.** There is a demo song built in, so you can try it before touching your own files.

### What you get

| | |
|---|---|
| **A fair A/B** | Both versions play at the same loudness (ITU-R BS.1770 LUFS) and switch without a gap. |
| **Automatic timing** | Finds how late one file is, down to the sample, and lines them up. Nudge it by 0.1 ms if you disagree. |
| **Phone check** | Shows what disappears on a mono phone speaker, and lets you listen to it. |
| **One file for your client** | Exports a single `client-review.html`. They open it, switch, pin notes on the waveform and approve. Then they press **Save as JSON** and send you that file, and you load the pins back into MixReel. No account, no monthly fee. |
| **A clip to post** | 9:16 or 16:9 with real waveform, spectrum and cuts. MP4 or WebM, rendered on your machine. |

<img src="docs/images/client-page.png" alt="The exported client page with two notes pinned on the waveform" width="100%">

### Your audio stays with you

There is no server. The page's own security policy blocks requests to other sites, and the exported client page blocks every network request.

### Good to know

- Video export needs WebCodecs. Chrome and Edge are tested. Other browsers may offer only one format, or none.
- Use MP4 for social apps. WebM is there if you prefer it.
- Notes are not sent automatically. Only the `.json` file loads back into MixReel. **Copy text summary** is for reading in chat and can't be imported.
- The client page needs a real browser. The iPhone Files preview may block scripts; your client then sees two plain players. A computer or Android browser works, or put the file on any web host.
- True peak uses 4x oversampling. Loudness matches ffmpeg's `ebur128` to 0.1 LU on the demo song.

### Run it yourself

```bash
git clone https://github.com/Subaiyaya/mixreel.git && cd mixreel
npm ci
npm run dev      # http://localhost:5173
npm test         # DSP, export and translation tests
npm run build    # static files in dist/
npm run e2e      # full walk-through in a muted, headless Edge
```

Keys: `Space` play, `A` before, `B` after, `X` switch.

## 繁體中文

混了三天，客戶只說「有比較大聲」。MixReel 讓他聽到其他的部分。

**按下播放就能玩。** 裡面有一首示範曲，不用先準備檔案。

### 可以做什麼

| | |
|---|---|
| **公平比較** | 修前、修後用一樣的響度播放（ITU-R BS.1770 LUFS），切換不斷音。 |
| **自動對齊** | 自己找出兩個檔案差幾毫秒並對好，不滿意還能一次微調 0.1 毫秒。 |
| **手機檢查** | 看得到、也聽得到手機單聲道外放時哪些聲音會不見。 |
| **給客戶一個檔案** | 匯出單一個 `client-review.html`。客戶打開就能切換、在波形上留言、按通過，再按**存成 JSON**，把檔案傳回給你。你載入後，留言就會釘回波形上。不用帳號，也沒有月費。 |
| **直接發的短片** | 9:16 或 16:9，波形、頻譜、切換都來自真正的聲音。MP4 或 WebM，在你的電腦上產生。 |

### 音檔不會離開你的電腦

沒有伺服器。網頁本身的安全規則就擋掉了對其他網站的連線，匯出的驗收包則完全不能連網。

### 先知道這幾件事

- 匯出短片需要 WebCodecs，Chrome 和 Edge 測過。其他瀏覽器可能只有一種格式，或不能匯出。
- 發社群請選 MP4。
- 留言不會自動傳出去。只有 `.json` 檔能載回 MixReel，**複製文字清單**只方便在聊天裡看，不能匯入。
- 驗收包要用瀏覽器打開。iPhone「檔案」的預覽可能會擋程式，這時客戶會看到兩個普通播放器。用電腦、Android 瀏覽器，或把檔案放到任何網頁空間就能完整使用。

### 自己跑

`npm ci` 之後 `npm run dev`。快捷鍵：`空白鍵` 播放、`A` 修前、`B` 修後、`X` 切換。

## 日本語

MIXに三日かけても、依頼者には「音が大きくなった」としか伝わらない。MixReelなら、それ以外の違いも伝わります。

**再生を押すだけで試せます。** デモ曲が入っているので、音源の用意はいりません。

### できること

| | |
|---|---|
| **公平な比較** | MIX前とMIX後を同じ音量（ITU-R BS.1770 LUFS）で再生し、途切れずに切り替えます。 |
| **自動で頭合わせ** | 2つのファイルのずれを見つけてそろえます。0.1ミリ秒ずつ手直しもできます。 |
| **スマホ確認** | スマホのモノラルスピーカーで消える音を、目と耳で確かめられます。 |
| **依頼者には1ファイル** | `client-review.html` を1つ書き出します。開いて切り替え、波形にコメントを付け、OKを押したら、**JSONで保存**してファイルを返してもらいます。読み込むとコメントが波形に戻ります。アカウントも月額料金もいりません。 |
| **投稿用の動画** | 9:16と16:9。波形もスペクトルも切り替えも実際の音から作ります。MP4かWebMを端末の中で書き出します。 |

### 音源は端末の外に出ません

サーバーはありません。ページ自体のセキュリティ設定で外部サイトへの通信を止めていて、書き出した確認ページは一切通信できません。

### 先に知っておいてほしいこと

- 動画の書き出しにはWebCodecsが必要です。ChromeとEdgeで動作を確認しています。ほかのブラウザでは形式が限られたり、使えないことがあります。
- SNSにはMP4をお使いください。
- コメントは自動では送られません。MixReelに読み込めるのは `.json` ファイルだけです。**文字リストをコピー**は読むためのもので、読み込めません。
- 確認ページはブラウザで開いてください。iPhoneの「ファイル」のプレビューではスクリプトが止まり、普通のプレーヤーが2つ表示されることがあります。PCかAndroidのブラウザなら、すべての機能が使えます。

### 自分で動かす

`npm ci` のあと `npm run dev`。キー操作：`スペース` 再生、`A` MIX前、`B` MIX後、`X` 切り替え。

## License

Apache-2.0 © 2026 蘇白 (Subaiyaya). Artwork CC BY 4.0. Third-party notices: [public/licenses.txt](public/licenses.txt).
Part of [ScissorSound](https://subaiyaya.github.io/scissorsound/), a family of free vocal tools.
