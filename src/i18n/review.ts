/** Strings for the exported client page. Kept apart so the page stays small. */
const zh = {
  raw: '修前', mixed: '修後', by: '混音', play: '播放', pause: '暫停', switchTo: '切換修前與修後', position: '播放位置',
  match: '等響', phone: '手機單聲道', notePlaceholder: '這裡想怎麼改？', add: '留言', follow: '跟著播放走',
  tagUp: '人聲大聲一點', tagDown: '人聲小聲一點', tagBright: '再亮一點', tagSib: '齒音太刺', tagVerb: '殘響太多', tagLove: '這裡很喜歡',
  empty: '點波形，挑一個時間留言。', del: '刪除', edit: '修改', save: '存好',
  approve: '這版通過', changes: '需要修改', name: '你的名字', copy: '複製清單', copied: '複製好了', txt: '存成文字', json: '存成 JSON',
  loading: '載入音檔', failed: '這個瀏覽器解不開音檔，請換 Chrome、Edge 或 Safari。', send: '貼回給混音師就好', lang: '語言', local: '留言只存在這台裝置',
};
export type ReviewDict = Record<keyof typeof zh, string>;
const en: ReviewDict = {
  raw: 'Before', mixed: 'After', by: 'Mixed by', play: 'Play', pause: 'Pause', switchTo: 'Switch between before and after', position: 'Playback position',
  match: 'Same loudness', phone: 'Phone mono', notePlaceholder: 'What should change here?', add: 'Add note', follow: 'Follow playback',
  tagUp: 'Vocal up a bit', tagDown: 'Vocal down a bit', tagBright: 'Brighter', tagSib: 'Harsh S sounds', tagVerb: 'Too much reverb', tagLove: 'Love this part',
  empty: 'Tap the waveform to pick a spot.', del: 'Delete', edit: 'Edit', save: 'Save',
  approve: 'Approve', changes: 'Needs changes', name: 'Your name', copy: 'Copy the list', copied: 'Copied', txt: 'Save as text', json: 'Save as JSON',
  loading: 'Loading audio', failed: 'This browser can’t decode the audio. Try Chrome, Edge or Safari.', send: 'Paste it back to your engineer', lang: 'Language', local: 'Notes stay on this device',
};
const ja: ReviewDict = {
  raw: 'MIX前', mixed: 'MIX後', by: 'MIX', play: '再生', pause: '一時停止', switchTo: 'MIX前とMIX後を切り替え', position: '再生位置',
  match: '音量をそろえる', phone: 'スマホのモノラル', notePlaceholder: 'ここをどうしたいですか？', add: 'コメント', follow: '再生に合わせる',
  tagUp: '歌を少し大きく', tagDown: '歌を少し小さく', tagBright: 'もう少し明るく', tagSib: 'サ行が刺さる', tagVerb: 'リバーブが多い', tagLove: 'ここ好きです',
  empty: '波形をタップして場所を選んでください。', del: '削除', edit: '編集', save: '保存',
  approve: 'これでOK', changes: '修正をお願い', name: 'お名前', copy: 'リストをコピー', copied: 'コピーしました', txt: 'テキストで保存', json: 'JSONで保存',
  loading: '音源を読み込み中', failed: 'このブラウザでは再生できません。Chrome・Edge・Safariをお試しください。', send: 'MIX担当にそのまま貼り付けてください', lang: '言語', local: 'コメントはこの端末に保存されます',
};
export const reviewDicts = { zh, en, ja };
