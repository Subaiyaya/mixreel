/** Strings for the exported client page. Kept apart so the page stays small. */
const zh = {
  raw: '修前', mixed: '修後', by: '混音', play: '播放', pause: '暫停', switchTo: '切換修前與修後', position: '播放位置',
  match: '等響', phone: '手機單聲道', notePlaceholder: '這裡想怎麼改？', add: '留言', follow: '跟著播放走',
  tagUp: '人聲大聲一點', tagDown: '人聲小聲一點', tagBright: '再亮一點', tagSib: '齒音太刺', tagVerb: '殘響太多', tagLove: '這裡很喜歡',
  empty: '點波形，挑一個時間留言。', del: '刪除', edit: '修改', save: '存好',
  approve: '這版通過', changes: '需要修改', name: '你的名字', copy: '複製文字清單', copied: '複製好了', txt: '存成文字', json: '存成 JSON',
  loading: '載入音檔', failed: '這個瀏覽器解不開音檔，請換 Chrome、Edge 或 Safari。', lang: '語言', local: '留言只存在這台裝置，不會自動傳出去。',
  step: '最後一步：存成 JSON，把檔案傳回給混音師', saved: '存好後，把這個 .json 檔傳給混音師。混音師載入就能看到每個留言的位置。',
  readOnly: '只想在聊天裡看？文字清單只能閱讀，不能載回 MixReel。', send: '文字清單複製好了，只能閱讀。要讓混音師載入留言，請傳 .json 檔。',
};
export type ReviewDict = Record<keyof typeof zh, string>;
const en: ReviewDict = {
  raw: 'Before', mixed: 'After', by: 'Mixed by', play: 'Play', pause: 'Pause', switchTo: 'Switch between before and after', position: 'Playback position',
  match: 'Same loudness', phone: 'Phone mono', notePlaceholder: 'What should change here?', add: 'Add note', follow: 'Follow playback',
  tagUp: 'Vocal up a bit', tagDown: 'Vocal down a bit', tagBright: 'Brighter', tagSib: 'Harsh S sounds', tagVerb: 'Too much reverb', tagLove: 'Love this part',
  empty: 'Tap the waveform to pick a spot.', del: 'Delete', edit: 'Edit', save: 'Save',
  approve: 'Approve', changes: 'Needs changes', name: 'Your name', copy: 'Copy text summary', copied: 'Copied', txt: 'Save as text', json: 'Save as JSON',
  loading: 'Loading audio', failed: 'This browser can’t decode the audio. Try Chrome, Edge or Safari.', lang: 'Language', local: 'Notes stay on this device. They are not sent automatically.',
  step: 'Last step: save as JSON and send the file to your engineer', saved: 'Now send that .json file to your engineer. Loading it puts every note back in place.',
  readOnly: 'Just for chat? The text summary is read-only and can’t be loaded into MixReel.', send: 'Text copied, for reading only. To let your engineer load the notes, send the .json file.',
};
const ja: ReviewDict = {
  raw: 'MIX前', mixed: 'MIX後', by: 'MIX', play: '再生', pause: '一時停止', switchTo: 'MIX前とMIX後を切り替え', position: '再生位置',
  match: '音量をそろえる', phone: 'スマホのモノラル', notePlaceholder: 'ここをどうしたいですか？', add: 'コメント', follow: '再生に合わせる',
  tagUp: '歌を少し大きく', tagDown: '歌を少し小さく', tagBright: 'もう少し明るく', tagSib: 'サ行が刺さる', tagVerb: 'リバーブが多い', tagLove: 'ここ好きです',
  empty: '波形をタップして場所を選んでください。', del: '削除', edit: '編集', save: '保存',
  approve: 'これでOK', changes: '修正をお願い', name: 'お名前', copy: '文字リストをコピー', copied: 'コピーしました', txt: 'テキストで保存', json: 'JSONで保存',
  loading: '音源を読み込み中', failed: 'このブラウザでは再生できません。Chrome・Edge・Safariをお試しください。', lang: '言語', local: 'コメントはこの端末だけに保存されます。自動では送られません。',
  step: '最後に：JSONで保存して、ファイルをMIX担当に送る', saved: '保存した .json ファイルをMIX担当に送ってください。読み込むとコメントが元の位置に表示されます。',
  readOnly: 'チャットで読むだけなら文字リスト。MixReelには読み込めません。', send: '文字リストは読む専用です。MIX担当が読み込めるように .json ファイルを送ってください。',
};
export const reviewDicts = { zh, en, ja };
