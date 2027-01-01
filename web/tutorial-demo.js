/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 the animated demo beside a tutorial's steps (owner: the old pictures were 「几乎是一块空的黑框」).
   A small drawn copy of the screen the step happens on, the game with MeguLit's line, capsule, Alt+T menu and look-up card, or a page
   of the main window, with a pointer that moves to the control of the step and clicks it, or the key to press. Drawn from markup
   and CSS only, in the interface language, so it never goes stale like a screenshot of one release. What each step shows is its
   demo field in web/tutorial-catalog.js: scene, page, tab / section, focus (the data-d name the pointer goes to), state, key. */

const T = {
  zh: { game: '桜の約束', name: '春香', menuTabs: { translate: '翻译', text: '文字', calibrate: '校准', embed: '内嵌', study: '学习', voice: '语音', log: '记录', hotkeys: '热键' },
    sync: '校准当前句', drag: '拖动文本框', save: '保存本作品设置', back: '回到原字位置', jpSize: '原文字号', shrink: '译文放不下时自动缩小', sub: ['原文', '译文', '注音', '颜色', '间距'],
    engine: '翻译引擎', zero: '零延迟翻译（汉化脚本）', prompt: '自定义提示词', hotkeyRows: ['开关菜单', '隐藏 / 显示', '绑定窗口'], tour: '教程',
    pos: '名词', mean: '天气', saveWord: '收藏', saveLine: '整句', anki: 'Anki', added: '已加入', cn: '今天天气真好呢。', human: '✦ 汉化', start: 'はじめから', cont: 'つづきから',
    tabs: ['首页', '库', '小说', '学习'], util: ['教程', '设置', '遇到问题？点这里反馈'], search: '搜索游戏', add: '添加游戏', exe: '选择游戏程序', exeSub: '游戏文件夹里的 .exe', remote: '外部网站 / NAS / 网盘', remoteSub: '正版商店、网页目录、网盘',
    name2: '游戏名称', cancel: '取消', ok: '保存', sites: '正版商店', conns: '我的连接', paste: '粘贴网址、网盘分享链接或 NAS 地址', resource: '添加资源', pasteAny: '网址或 NAS 地址', test: '测试连接', launch: '启动游戏', jpOrig: '日文原版', jpOk: '日文数据完整', jpMissing: '这一版没有日文',
    importJp: '从日文原版导入', paired: '汉化脚本 · 已配对', nav: { general: '界面与常规', text: '文字与注音', embedding: '读取与显示', position: '阅读框位置', hotkeys: '热键', translation: '翻译', lookup: '查词与单词高亮', speech: '朗读语音', anki: 'Anki 制卡', library: '库', data: '备份与重置' },
    free: '免费在线机翻', freeSub: 'Google · Microsoft Edge', api: 'API · 自带密钥', apiSub: 'DeepSeek · Gemini · GPT', key: 'API 密钥', tryIt: '试译', tried: '今日はいい天気 → 今天天气真好 · 0.8 秒', local: '本地模型', localSub: 'Sakura · Ollama · LM Studio',
    model: '本地翻译模型', rec: '推荐', install: '一键安装并使用', mirror: '下载来源', check: '检查 Anki 连接', connected: 'Anki 已连接', deck: '卡组', row: '设置项',
    learn: { review: '复习', kana: '五十音', grammar: '语法', words: '单词', sentences: '句子', readwords: '读过的词', dictionary: '词典', trash: '回收站', statistics: '学习统计' },
    levels: ['入门', 'N5', 'N4', 'N3'], due: '今天到期 12', ankiSet: 'Anki 设置', show: '显示答案', grade: ['重来', '困难', '良好', '简单'], level: '等级', exp: '经验',
    importBtn: '导入本地文件', discover: '搜书名、作者，库和在线来源一起找', sources: ['图书目录', '成为小说家吧', '我的书库'], addShelf: '加入库', srcSet: '来源设置', drop: '把书或文件夹拖到这里', watch: '监视文件夹', manage: '管理连接', online: '在线阅读',
    comicMode: '原图点读', report: '问题反馈', extract: '提取日志', upload: '上传', problem: '遇到什么问题了？', zip: 'MeguLit日志.zip', chat: ['魔女之旅 第二章 没有字', '[截图]', 'MeguLit日志.zip'], want: '想玩的游戏', submit: '提交',
    ankiDl: '下载 Anki', addon: '获取插件', code: '代码', restart: '重启 Anki', study: '学习', tool: '换成日文', blackHint: '画面黑了，声音还在', mojibake: '縺薙ｓ縺ｫ縺｡縺ｯ', backTitle: 'タイトルに戻りますか？', ime: '输入法：全屏下不能组字，可以粘贴' },
  en: { game: 'Sakura no Yakusoku', name: 'Haruka', menuTabs: { translate: 'Translate', text: 'Text', calibrate: 'Calibration', embed: 'Embedding', study: 'Study', voice: 'Voice', log: 'Log', hotkeys: 'Hotkeys' },
    sync: 'Calibrate current line', drag: 'Drag text box', save: 'Save for this game', back: 'Back to game position', jpSize: 'Original text size', shrink: 'Shrink translation to fit', sub: ['Original', 'Translation', 'Furigana', 'Colours', 'Spacing'],
    engine: 'Translator', zero: 'Zero-latency translation', prompt: 'Custom prompt', hotkeyRows: ['Menu', 'Hide / show', 'Bind window'], tour: 'Tutorial',
    pos: 'noun', mean: 'weather', saveWord: 'Save', saveLine: 'Line', anki: 'Anki', added: 'Added', cn: 'Nice weather today, isn’t it?', human: '✦ Fan translation', start: 'はじめから', cont: 'つづきから',
    tabs: ['Home', 'Library', 'Novels', 'Learn'], util: ['Tutorial', 'Settings', 'Send feedback'], search: 'Search games', add: 'Add game', exe: 'Choose the game program', exeSub: 'The .exe in the game folder', remote: 'Websites / NAS / Cloud drive', remoteSub: 'Official stores, web folders, drives',
    name2: 'Game name', cancel: 'Cancel', ok: 'Save', sites: 'Official stores', conns: 'My connections', paste: 'Paste an address, share link or NAS address', resource: 'Add a resource', pasteAny: 'Web or NAS address', test: 'Test connection', launch: 'Launch game', jpOrig: 'Japanese original', jpOk: 'Japanese data complete', jpMissing: 'No Japanese in this release',
    importJp: 'Import from the Japanese original', paired: 'Fan translation · paired', nav: { general: 'Interface', text: 'Text and furigana', embedding: 'Capture and display', position: 'Reader position', hotkeys: 'Hotkeys', translation: 'Translation', lookup: 'Lookup and highlights', speech: 'Read-aloud voice', anki: 'Anki cards', library: 'Library', data: 'Backup and reset' },
    free: 'Free online machine translation', freeSub: 'Google · Microsoft Edge', api: 'API · your own key', apiSub: 'DeepSeek · Gemini · GPT', key: 'API key', tryIt: 'Try', tried: 'いい天気 → nice weather · 0.8 s', local: 'Local model', localSub: 'Sakura · Ollama · LM Studio',
    model: 'Local translation model', rec: 'Recommended', install: 'Install and use', mirror: 'Download source', check: 'Check the Anki connection', connected: 'Anki connected', deck: 'Deck', row: 'Setting',
    learn: { review: 'Review', kana: 'Kana', grammar: 'Grammar', words: 'Words', sentences: 'Sentences', readwords: 'From reading', dictionary: 'Dictionary', trash: 'Recycle bin', statistics: 'Statistics' },
    levels: ['Beginner', 'N5', 'N4', 'N3'], due: '12 due today', ankiSet: 'Anki settings', show: 'Show answer', grade: ['Again', 'Hard', 'Good', 'Easy'], level: 'Level', exp: 'XP',
    importBtn: 'Import files', discover: 'Search your library and online', sources: ['Book catalog', 'Syosetu', 'My libraries'], addShelf: 'Add to library', srcSet: 'Source settings', drop: 'Drop books or folders here', watch: 'Watch folder', manage: 'Manage connections', online: 'Read online',
    comicMode: 'Look up on image', report: 'Report a problem', extract: 'Extract logs', upload: 'Upload', problem: 'What went wrong?', zip: 'MeguLit-logs.zip', chat: ['No text in chapter 2', '[screenshot]', 'MeguLit-logs.zip'], want: 'Request a game', submit: 'Submit',
    ankiDl: 'Download Anki', addon: 'Get Add-ons', code: 'Code', restart: 'Restart Anki', study: 'Study now', tool: 'Switch to Japanese', blackHint: 'Black picture, the sound still plays', mojibake: '縺薙ｓ縺ｫ縺｡縺ｯ', backTitle: 'タイトルに戻りますか？', ime: 'Full screen: no IME composing, paste works' },
  ja: { game: '桜の約束', name: '春香', menuTabs: { translate: '翻訳', text: '文字', calibrate: '調整', embed: '埋め込み', study: '学習', voice: '音声', log: 'ログ', hotkeys: 'ホットキー' },
    sync: '現在の文を調整', drag: 'テキスト枠をドラッグ', save: 'この作品の設定を保存', back: '元の位置に戻す', jpSize: '原文の文字サイズ', shrink: '収まらない訳文を自動で縮小', sub: ['原文', '訳文', 'ふりがな', '色', '間隔'],
    engine: '翻訳エンジン', zero: 'ゼロ遅延翻訳', prompt: 'カスタムプロンプト', hotkeyRows: ['メニュー', '隠す / 出す', 'ウィンドウを紐付け'], tour: 'チュートリアル',
    pos: '名詞', mean: 'weather', saveWord: '保存', saveLine: '文', anki: 'Anki', added: '追加済み', cn: 'Nice weather today, isn’t it?', human: '✦ 翻訳パッチ', start: 'はじめから', cont: 'つづきから',
    tabs: ['ホーム', 'ライブラリ', '小説', '学習'], util: ['チュートリアル', '設定', '困ったときはこちら'], search: 'ゲームを検索', add: 'ゲームを追加', exe: 'ゲームのプログラムを選ぶ', exeSub: 'ゲームフォルダーの .exe', remote: '外部サイト / NAS / クラウド', remoteSub: '公式ストア・Web フォルダー・クラウド',
    name2: 'ゲーム名', cancel: 'キャンセル', ok: '保存', sites: '公式ストア', conns: '接続', paste: 'アドレス・共有リンク・NAS のアドレスを貼り付け', resource: 'リソースを追加', pasteAny: 'URL か NAS のアドレス', test: '接続テスト', launch: 'ゲームを起動', jpOrig: '日本語版', jpOk: '日本語データあり', jpMissing: 'この版には日本語がない',
    importJp: '日本語版から取り込む', paired: '翻訳スクリプト · ペア済み', nav: { general: '画面と一般', text: '文字とふりがな', embedding: '取得と表示', position: '字幕の位置', hotkeys: 'ホットキー', translation: '翻訳', lookup: '辞書引きと色分け', speech: '読み上げ音声', anki: 'Anki カード', library: 'ライブラリ', data: 'バックアップとリセット' },
    free: '無料オンライン機械翻訳', freeSub: 'Google · Microsoft Edge', api: 'API・自分のキー', apiSub: 'DeepSeek · Gemini · GPT', key: 'API キー', tryIt: '試訳', tried: 'いい天気 → nice weather · 0.8 秒', local: 'ローカル', localSub: 'Sakura · Ollama · LM Studio',
    model: 'ローカル翻訳モデル', rec: 'おすすめ', install: 'インストールして使う', mirror: 'ダウンロード元', check: 'Anki との接続を確認', connected: 'Anki に接続済み', deck: 'デッキ', row: '設定項目',
    learn: { review: '復習', kana: '五十音', grammar: '文法', words: '単語', sentences: '例文', readwords: '読んだ語彙', dictionary: '辞書', trash: 'ごみ箱', statistics: '学習統計' },
    levels: ['入門', 'N5', 'N4', 'N3'], due: '今日の期限 12', ankiSet: 'Anki 設定', show: '答えを表示', grade: ['もう一度', '難しい', '正解', '簡単'], level: 'レベル', exp: '経験値',
    importBtn: 'ファイルを読み込む', discover: '書名・著者で検索（ライブラリとオンライン）', sources: ['書籍カタログ', '小説家になろう', 'マイライブラリ'], addShelf: 'ライブラリに追加', srcSet: '取得元の設定', drop: '本やフォルダーをここへ', watch: 'フォルダーを監視', manage: '接続を管理', online: 'オンラインで読む',
    comicMode: '原画で辞書引き', report: '不具合の報告', extract: 'ログを取り出す', upload: '送信', problem: 'どんな問題がありましたか？', zip: 'MeguLitログ.zip', chat: ['2 章で文字が出ない', '[スクショ]', 'MeguLitログ.zip'], want: '遊びたいゲーム', submit: '送信',
    ankiDl: 'Anki をダウンロード', addon: 'アドオンを取得', code: 'コード', restart: 'Anki を再起動', study: '勉強する', tool: '日本語版へ', blackHint: '画面が真っ黒、音は鳴っている', mojibake: '縺薙ｓ縺ｫ縺｡縺ｯ', backTitle: 'タイトルに戻りますか？', ime: '全画面では IME 変換不可・貼り付けは可' },
};
const tr = locale => T[locale] || T.zh;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const keyName = key => key === 'fullscreen' ? 'Alt+Enter' : key === 'paste' ? 'Ctrl+V' : (globalThis.MeguLitOnboarding?.hotkey?.(key) || ({ menu: 'Alt+T', cover: 'Alt+H', bind: 'Alt+M', log: 'Alt+L' })[key] || key);
const d = (name, focus) => ` data-d="${name}"${name === focus ? ' data-focus' : ''}`;

/* ---------- the game ---------- */
function line(t, s, f) {
  const sel = s === 'select' ? ' data-sel' : '';
  return `<p class="td-line"${d('line', f)}${sel}><span><ruby>今日<rt>きょう</rt></ruby>は</span><span${d('word', f)}><ruby>天気<rt>てんき</rt></ruby></span><span>がいいですね。</span></p>`;
}
function card(t, s, f) {
  return `<div class="td-card"${d('card', f)}><div class="td-card-row"><button${d('save-word', f)}>☆ ${esc(t.saveWord)}</button><button>❝ ${esc(t.saveLine)}</button><button class="td-anki"${d('anki', f)}>${esc(s === 'added' ? '✓ ' + t.added : t.anki)}</button></div>
<p class="td-card-head"><b>天気</b><span>てんき</span><button class="td-speaker"${d('speaker', f)} aria-hidden="true">🔊</button></p><p class="td-card-pos">${esc(t.pos)}</p><p class="td-card-mean">${esc(t.mean)}</p></div>`;
}
function menu(t, tab, f, s) {
  const tabs = ['translate', 'text', 'calibrate', 'embed', 'study', 'voice', 'log', 'hotkeys'];
  let pane = '';
  if (tab === 'calibrate') pane = `<button class="td-btn td-primary"${d('sync', f)}>✦ ${esc(t.sync)}</button><button class="td-btn">${esc(t.drag)}</button>
<div class="td-sliders"${d('sliders', f)}>${['X', 'Y', 'W'].map((k, i) => `<label><span>${k}</span><i style="--v:${[42, 70, 58][i]}%"></i></label>`).join('')}</div>
<div class="td-row-btns"><button class="td-btn">${esc(t.back)}</button><button class="td-btn"${d('save', f)}>${esc(t.save)}</button></div>`;
  else if (tab === 'text') pane = `<div class="td-subtabs">${t.sub.map((x, i) => `<span${i === 2 ? d('ruby', f) : i === 3 ? d('colours', f) : ''}${i === 0 ? ' aria-current="true"' : ''}>${esc(x)}</span>`).join('')}</div>
<label class="td-slider"${d('size', f)}><span>${esc(t.jpSize)}</span><i style="--v:62%"></i></label><div class="td-swatches"><i></i><i></i><i></i><i></i></div>
<label class="td-switch"${d('shrink', f)}><span>${esc(t.shrink)}</span><b data-on></b></label>`;
  else if (tab === 'translate') pane = `<label class="td-select"><span>${esc(t.engine)}</span><b>DeepSeek</b></label><label class="td-switch"><span>${esc(t.zero)}</span><b data-on></b></label>
<label class="td-input"${d('input', f)}><span>${esc(t.prompt)}</span><b>${s === 'paste' ? 'ハルカは主人公の幼なじみ' : '<i class="td-caret"></i>'}</b>${s === 'paste' || f === 'input' ? `<em>${esc(t.ime)}</em>` : ''}</label>`;
  else if (tab === 'hotkeys') pane = t.hotkeyRows.map((x, i) => `<label class="td-select"><span>${esc(x)}</span><b>${esc(keyName(['menu', 'cover', 'bind'][i]))}</b></label>`).join('');
  else pane = `<label class="td-select"><span>${esc(t.engine)}</span><b>DeepSeek</b></label><label class="td-switch"><span>${esc(t.shrink)}</span><b data-on></b></label>`;
  return `<div class="td-menu"${d('menu', f)}><div class="td-menu-head"><b>◆ MeguLit</b><button${d('tour', f)}>${esc(t.tour)}</button><span>×</span></div>
<nav class="td-menu-tabs"${d('tabs', f)}>${tabs.map(k => `<span${k === tab ? ` aria-current="true"${d('tab', f)}` : ''}>${esc(t.menuTabs[k])}</span>`).join('')}</nav><div class="td-pane">${pane}</div></div>`;
}
function game(t, demo) {
  const s = demo.state || '', f = demo.focus || '', tab = demo.tab || (s === 'menu' || f === 'input' ? 'translate' : '');
  const unbound = s === 'unbound', blank = s === 'black' || s === 'locale' || s === 'windowed' && false;
  const showMenu = s === 'menu' || s === 'paste' || !!demo.tab, showCard = s === 'card' || s === 'added' && f === 'anki';
  /* a black or garbled game: its own window (title bar with the game's name) around it, so the picture is a game window, not an empty frame */
  const bar = `<div class="td-gbar"><i class="td-gicon"></i><span>${esc(t.game)}</span><em></em><i></i><i></i><i></i></div>`;
  const scene = s === 'black' ? `${bar}<div class="td-black"><i class="td-spin"></i><span class="td-bhint">🔊 ${esc(t.blackHint)}</span></div>`
    : s === 'locale' ? `${bar}<div class="td-black"><p class="td-moji">${esc(t.mojibake)}</p><span class="td-le">Locale Emulator ✓</span></div>`
    : s === 'title' ? `<div class="td-sky"></div><div class="td-hill"></div><div class="td-titlecard"><b>${esc(t.game)}</b><span${d('line', f)}>${esc(t.start)}</span><span>${esc(t.cont)}</span></div>`
    : `<div class="td-sky"></div><div class="td-hill"></div><div class="td-figure"></div>
<div class="td-box"><span class="td-name">${esc(t.name)}</span>${unbound || s === 'original' || s === 'overlap' ? '<p class="td-orig">今日は天気がいいですね。</p>' : ''}
${unbound || s === 'original' ? '' : line(t, s, f)}${unbound || s === 'original' ? '' : `<p class="td-cn">${s === 'human' ? `<em>${esc(t.human)}</em> ` : ''}${esc(t.cn)}</p>`}${s === 'drag' ? '<i class="td-drag" aria-hidden="true">✥</i>' : ''}</div>`;
  const cap = unbound || blank ? '' : `<div class="td-cap"${d('capsule', f)}><span>${esc(t.menuTabs.translate)}</span><span>${esc(t.menuTabs.text)}</span><b>◆ MeguLit</b><kbd>${esc(keyName('menu'))}</kbd><span>${esc(t.menuTabs.log)}</span></div>`;
  const dialog = s === 'conflict' ? `<div class="td-gamedlg">${esc(t.backTitle)}<span>はい　いいえ</span></div>` : '';
  const windowed = s === 'windowed';
  return `<div class="td-game${windowed ? ' td-windowed' : ''}" data-state="${esc(s)}"${d('window', f)}>${windowed ? '<div class="td-chrome"><i></i><i></i><i></i></div>' : ''}${scene}${cap}${dialog}${showMenu ? menu(t, tab || 'translate', f, s) : ''}${showCard ? card(t, s, f) : ''}</div>`;
}

/* ---------- the main window ---------- */
const covers = ['夏の終わりに', '星降る夜', '桜の約束', '白い季節', '雨音の街', '月の庭'];
function frame(t, body, f, active = 1) {
  return `<div class="td-app"><header class="td-top"><i class="td-logo"></i>${t.tabs.map((x, i) => `<span${i === active ? ' aria-current="true"' : ''}>${esc(x)}</span>`).join('')}<em></em>
<span${d('guide', f)}>${esc(t.util[0])}</span><span>${esc(t.util[1])}</span><span class="td-feedback"${d('top', f)}>${esc(t.util[2])}</span><i class="td-me"${d('me', f)}></i></header><div class="td-body">${body}</div></div>`;
}
function library(t, s, f) {
  return `<div class="td-toolbar"><span class="td-search">⌕ ${esc(t.search)}</span><em></em><button class="td-icon"${d('remote', f)} title="${esc(t.remote)}">☁</button><button class="td-icon td-plus"${d('add', f)} title="${esc(t.add)}">＋</button></div>
<div class="td-grid">${covers.slice(0, 5).map((c, i) => `<div class="td-cover" style="--td-h:${[340, 210, 350, 190, 20][i]}"${i === 2 ? d('card', f) : ''}${i === 2 && s === 'added' ? ' data-new' : ''}><b>${esc(c)}</b></div>`).join('')}</div>`;
}
function settings(t, section, s, f) {
  const nav = Object.entries(t.nav).map(([k, v]) => `<span${k === section ? ` aria-current="true"${d('nav', f)}` : ''}>${esc(v)}</span>`).join('');
  let body = '';
  if (section === 'translation') body = `<div class="td-groups"><div class="td-group"${d('free', f)}><b>${esc(t.free)}</b><small>${esc(t.freeSub)}</small></div><div class="td-group"${d('api', f)}><b>${esc(t.api)}</b><small>${esc(t.apiSub)}</small></div><div class="td-group"${d('runtime', f)}><b>${esc(t.local)}</b><small>${esc(t.localSub)}</small></div></div>
${f === 'model' || f === 'mirror' ? `<div class="td-models"${d('model', f)}><b>${esc(t.model)}</b><div class="td-modelrow"><span>GalTransl 4B <em>${esc(t.rec)}</em></span><button class="td-btn td-primary">${esc(t.install)}</button></div><div class="td-modelrow"><span>Sakura-GalTransl 7B</span><button class="td-btn">${esc(t.install)}</button></div><label class="td-select"${d('mirror', f)}><span>${esc(t.mirror)}</span><b>hf-mirror.com</b></label></div>`
  : `<label class="td-input"><span>${esc(t.key)}</span><b>sk-••••••••••••</b></label><div class="td-row-btns"><button class="td-btn"${d('try', f)}>${esc(t.tryIt)}</button>${s === 'tried' ? `<em class="td-ok">${esc(t.tried)}</em>` : ''}</div><label class="td-switch"${d('zero', f)}><span>${esc(t.zero)}</span><b data-on></b></label>`}`;
  else if (section === 'anki') body = `<div class="td-row-btns"><button class="td-btn td-primary"${d('check', f)}>${esc(t.check)}</button>${s === 'ok' ? `<em class="td-ok">✓ ${esc(t.connected)}</em>` : ''}</div><label class="td-select"${d('deck', f)}><span>${esc(t.deck)}</span><b>MeguLit</b></label><label class="td-switch"><span>${esc(t.anki)} · 🖼 · 🔊</span><b data-on></b></label>`;
  else body = [0, 1, 2].map(i => `<label class="td-switch"${i === 0 ? d('row', f) : ''}><span>${esc(t.nav[section] || t.row)} · ${esc(t.row)} ${i + 1}</span><b${i !== 1 ? ' data-on' : ''}></b></label>`).join('');
  return `<div class="td-settings"><nav>${nav}</nav><div class="td-panel"><h4>${esc(t.nav[section] || '')}</h4>${body}</div></div>`;
}
function learning(t, tab, s, f) {
  const tabs = Object.entries(t.learn).map(([k, v]) => `<span${k === tab ? ` aria-current="true"${d('tab', f)}` : ''}>${esc(v)}</span>`).join('');
  let body = '';
  if (tab === 'kana') body = `<div class="td-kana"${d('grid', f)}>${'あいうえおかきくけこさしすせそ'.split('').map((k, i) => `<span${i === 6 ? ' data-hot' : ''}>${k}</span>`).join('')}</div><button class="td-btn td-primary"${d('play', f)}>▶ ${esc(t.study)}</button>`;
  else if (tab === 'grammar') body = `<div class="td-chips"${d('level', f)}>${t.levels.map((x, i) => `<span${i === 1 ? ' aria-current="true"' : ''}>${esc(x)}</span>`).join('')}</div><div class="td-gcards"><div${d('card', f)}><b>は</b><small>今日<u>は</u>天気がいい</small></div><div><b>が</b><small>雨<u>が</u>降る</small></div><div${d('stage', f)}><b>て</b><small>見<u>て</u>ください</small></div></div>`;
  else if (tab === 'review') body = `<p class="td-due"${d('count', f)}>${esc(t.due)}</p><button class="td-btn td-ghost"${d('settings', f)}>${esc(t.ankiSet)}</button><div class="td-flash"${d('card', f)}><b>天気</b><small>今日は天気がいいですね。</small><button class="td-btn">${esc(t.show)}</button></div>`;
  else if (tab === 'statistics') body = `<div class="td-levelbox"${d('level', f)}><b>${esc(t.level)} ${s === 'up' ? '6 ↑' : '5'}</b><i style="--v:${s === 'up' ? 12 : 78}%"></i><small>${esc(t.exp)}</small></div><div class="td-chart"${d('chart', f)}>${[30, 52, 41, 66, 58, 80, 72].map(h => `<i style="--td-h:${h}%"></i>`).join('')}</div>`;
  else if (tab === 'dictionary') body = `<label class="td-input"${d('search', f)}><span>⌕</span><b>天気</b></label><div class="td-entry"><b>天気 <small>てんき</small></b><p>${esc(t.mean)} · ${esc(t.pos)}</p></div>`;
  else body = `<div class="td-list"${d('list', f)}>${[['天気', 'てんき'], ['約束', 'やくそく'], ['季節', 'きせつ'], ['夜空', 'よぞら']].map(([w, r], i) => `<div${i === 0 ? d('source', f) : ''}><b>${w}</b><small>${r}</small>${tab === 'sentences' ? `<button${i === 0 ? d('play', f) : ''}>▶</button>` : `<em>${esc(covers[i])}</em>`}</div>`).join('')}</div>`;
  return `<nav class="td-tabs">${tabs}</nav><div class="td-learn">${body}</div>`;
}
function novel(t, s, f) {
  if (s === 'discover') return `<nav class="td-tabs"${d('sources', f)}>${t.sources.map((x, i) => `<span${i === 1 ? ' aria-current="true"' : ''}${i === t.sources.length - 1 ? d('connect', f) : ''}>${esc(x)}</span>`).join('')}<em></em><span${d('settings', f)}>${esc(t.srcSet)}</span></nav>
<div class="td-results">${['転生したら魔女だった件', '星降る夜の図書館', '雨音の街で'].map((x, i) => `<div><i style="--td-h:${[350, 200, 20][i]}"></i><b>${esc(x)}</b><button class="td-btn"${i === 0 ? d('add', f) : i === 1 ? d('online', f) : ''}>${esc(i === 1 ? t.online : t.addShelf)}</button></div>`).join('')}</div>`;
  if (s === 'import') return `<div class="td-drop"${d('drop', f)}>⇣ ${esc(t.drop)}<small>EPUB · PDF · CBZ · ZIP · TXT</small></div><button class="td-btn"${d('watch', f)}>${esc(t.watch)}</button>`;
  return `<div class="td-toolbar"><span class="td-search"${d('discover', f)}>⌕ ${esc(t.discover)}</span><em></em><button class="td-btn"${d('import', f)}>${esc(t.importBtn)}</button></div>
<div class="td-grid td-books">${covers.slice(1).map((c, i) => `<div class="td-cover" style="--td-h:${[30, 200, 330, 260, 120][i]}"><b>${esc(c)}</b></div>`).join('')}</div>`;
}
function reader(t, s, f) {
  return `<div class="td-book"${d('page', f)}><p>　<ruby>桜<rt>さくら</rt></ruby>の<ruby>花<rt>はな</rt></ruby>が<ruby>散<rt>ち</rt></ruby>るころ、</p><p${d('line', f)}${s === 'select' ? ' data-sel' : ''}>　わたしたちは<span${d('word', f)}><ruby>約束<rt>やくそく</rt></ruby></span>をした。</p><p>　<ruby>来年<rt>らいねん</rt></ruby>もまた、ここで。</p></div>${s === 'card' ? card(t, '', '') : ''}`;
}
function comic(t, s, f) {
  return `<div class="td-comic"${d('page', f)}><div class="td-panel1"><span class="td-balloon"${d('balloon', f)}>約束だよ！</span></div><div class="td-panel2"><span class="td-balloon">うん…</span></div></div><label class="td-switch td-mode"${d('mode', f)}><span>${esc(t.comicMode)}</span><b data-on></b></label>${s === 'card' ? card(t, '', '') : ''}`;
}
function detail(t, s, f) {
  const missing = s === 'missing';
  return `<div class="td-detail"><div class="td-cover td-big" style="--td-h:350"><b>${esc(t.game)}</b></div><div class="td-detail-side"><h4>${esc(t.game)}</h4><button class="td-btn td-launch"${d('launch', f)}>✦ ${esc(t.launch)}</button>
<div class="td-jp"${d('japanese', f)}><b>${esc(t.jpOrig)}</b><small${missing ? ' data-bad' : ''}>${esc(missing ? t.jpMissing : t.jpOk)}</small>${missing ? `<div class="td-row-btns"><button class="td-btn"${d('import', f)}>${esc(t.importJp)}</button></div>` : `<small class="td-ok"${d('paired', f)}>✓ ${esc(t.paired)}</small>`}</div></div></div>`;
}
function dialogPage(t, page, s, f) {
  if (page === 'add') return `${library(t, '', '')}<div class="td-dim"></div><div class="td-dialog"><h4>${esc(t.add)}</h4><div class="td-exe"${d('exe', f)}><b>${esc(t.exe)}</b><small>${esc(t.exeSub)}</small><em>…</em></div><div class="td-exe"><b>${esc(t.remote)}</b><small>${esc(t.remoteSub)}</small></div>
<label class="td-input"${d('name', f)}><span>${esc(t.name2)}</span><b>${s === 'filled' ? esc(t.game) : ''}</b></label><div class="td-row-btns td-end"><button class="td-btn">${esc(t.cancel)}</button><button class="td-btn td-primary"${d('save', f)}>${esc(t.ok)}</button></div></div>`;
  if (page === 'remote') return `${library(t, '', '')}<div class="td-dim"></div><div class="td-dialog td-wide"><h4>${esc(t.remote)}</h4><div class="td-split"><nav><small>${esc(t.sites)}</small><span${d('sites', f)}>store.steampowered.com</span><span>…</span><small>${esc(t.conns)}</small><span aria-current="true">NAS · WebDAV</span></nav><div>
${s === 'browse' ? `<div class="td-files"${d('connections', f)}>${['Documents', 'Backup', 'Archive'].map(x => `<div><span>${esc(x)}</span><span>›</span></div>`).join('')}</div>`
  : `<label class="td-input"${d('paste', f)}><span>${esc(t.paste)}</span><b>https://…</b></label><div class="td-row-btns"><button class="td-btn td-primary">${esc(t.test)}</button></div>`}</div></div></div>`;
  if (page === 'resources') return `${library(t, '', '')}<div class="td-dim"></div><div class="td-dialog td-wide"><h4>${esc(t.resource)}</h4><label class="td-input"${d('paste', f)}><span>${esc(t.pasteAny)}</span><b>https://…</b></label>
${s === 'added' ? `<div class="td-files"${d('connections', f)}>${['NAS', 'OPDS'].map(x => `<div><span>${x}</span><span>›</span></div>`).join('')}</div>` : ''}</div>`;
  if (page === 'feedback') {
    if (f === 'request') return `<div class="td-dialog td-wide"><nav class="td-tabs"><span>${esc(t.util[0])}</span><span aria-current="true">${esc(t.want)}</span></nav><label class="td-input"${d('request', f)}><span>${esc(t.want)}</span><b>${s === 'typed' ? '魔法使いの夜' : ''}</b></label><div class="td-row-btns td-end"><button class="td-btn td-primary">${esc(t.submit)}</button></div></div>`;
    if (f === 'chat') return `<div class="td-chat"${d('chat', f)}>${t.chat.map((x, i) => `<p${i === 2 ? ' class="td-file"' : ''}>${esc(x)}</p>`).join('')}</div>`;
    return `<div class="td-dim"></div><div class="td-dialog"><h4>${esc(t.problem)}</h4><label class="td-input td-area"><b></b></label><div class="td-row-btns"><button class="td-btn"${d('extract', f)}>${esc(t.extract)}</button><em></em><button class="td-btn td-primary"${d('upload', f)}>${esc(t.upload)}</button></div></div>${s === 'saved' ? `<div class="td-zip"${d('zip', f)}><i>ZIP</i><small>${esc(t.zip)}</small></div>` : ''}`;
  }
  if (page === 'anki') {
    if (f === 'download') return `<div class="td-web"><div class="td-url">apps.ankiweb.net</div><b>Anki</b><button class="td-btn td-primary"${d('download', f)}>⇣ ${esc(t.ankiDl)}</button></div>`;
    if (f === 'addon' || f === 'restart') return `<div class="td-ankiwin"><div class="td-chrome"><i></i><i></i><i></i></div><div class="td-dialog td-small"><h4>${esc(t.addon)}</h4><label class="td-input"${d('addon', f)}><span>${esc(t.code)}</span><b>2055492159</b></label></div><button class="td-btn"${d('restart', f)}>↻ ${esc(t.restart)}</button></div>`;
    if (f === 'study') return `<div class="td-ankiwin"><div class="td-flash"><b>天気</b><small>てんき · ${esc(t.mean)}</small></div><div class="td-row-btns td-grades"${d('study', f)}>${t.grade.map(x => `<button class="td-btn">${esc(x)}</button>`).join('')}</div></div>`;
    return `<div class="td-ankiwin"><div class="td-decks"${d('deck', f)}><span>MeguLit</span><b>12</b><b>30</b></div><div class="td-flash"${d('card', f)}><b>天気</b><small>今日は天気がいいですね。</small><i class="td-shot"></i></div></div>`;
  }
  if (page === 'tools') return `<div class="td-grid td-tools"><div class="td-tool"${d('tool', f)}><b>${esc(t.tool)}</b></div><div class="td-tool"><b>…</b></div></div>`;
  return '';
}
function main(t, demo) {
  const f = demo.focus || '', s = demo.state || '', page = demo.page || 'library';
  const active = { library: 1, add: 1, remote: 1, detail: 1, novel: 2, reader: 2, comic: 2, learning: 3, anki: 3 }[page] ?? -1;
  let body;
  if (page === 'library') body = library(t, s, f);
  else if (page === 'settings') body = settings(t, demo.section || 'general', s, f);
  else if (page === 'learning') body = learning(t, demo.tab || 'words', s, f);
  else if (page === 'novel') body = novel(t, s, f);
  else if (page === 'reader') body = reader(t, s, f);
  else if (page === 'comic') body = comic(t, s, f);
  else if (page === 'detail') body = detail(t, s, f);
  else body = dialogPage(t, page, s, f);
  if (page === 'anki' || (page === 'feedback' && f === 'chat')) return `<div class="td-app td-bare">${body}</div>`;
  return frame(t, body, f, active);
}

/* the markup of one demo frame; the pointer is drawn by mountDemo */
export function demoHTML(demo, locale = 'zh') {
  const t = tr(locale), x = demo || {};
  const inner = x.scene === 'game' ? game(t, x) : main(t, x);
  const key = x.focus === 'key' && x.key ? `<div class="td-key" data-d="key" data-focus><kbd>${keyName(x.key).split('+').map(esc).join('</kbd><span>+</span><kbd>')}</kbd></div>` : '';
  return `<div class="td-scene" data-scene="${x.scene === 'game' ? 'game' : 'main'}" data-page="${esc(x.page || '')}">${inner}${key}</div>`;
}

/* draw a demo frame into stage and move the pointer to its control; the pointer keeps its place between frames, so it travels */
export function showDemo(stage, demo, locale = 'zh') {
  if (!stage) return;
  const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let pointer = stage.querySelector('.td-pointer'), view = stage.querySelector('.td-view');
  if (!view) { stage.innerHTML = '<div class="td-canvas"><div class="td-view"></div><div class="td-pointer" aria-hidden="true"><svg viewBox="0 0 20 24"><path d="M2 1.5v18.2l4.6-4.3 3 6.6 3.3-1.5-3-6.4 6.3-.4Z"/></svg><i></i></div></div>'; view = stage.querySelector('.td-view'); pointer = stage.querySelector('.td-pointer'); }
  view.innerHTML = demoHTML(demo, locale);
  stage.dataset.scene = demo?.scene === 'game' ? 'game' : 'main';
  fit(stage);
  const target = view.querySelector('[data-focus]');
  pointer.classList.remove('td-click');
  pointer.hidden = !target || demo?.focus === 'key';
  if (!target || pointer.hidden) return;
  const s = stage.querySelector('.td-canvas').getBoundingClientRect(), r = target.getBoundingClientRect(), k = Number(stage.style.getPropertyValue('--td-k')) || 1;
  const x = (r.left - s.left + r.width * 0.55) / k, y = (r.top - s.top + r.height * 0.6) / k;
  pointer.style.transition = reduce ? 'none' : '';
  pointer.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  clearTimeout(stage._click);
  stage._click = setTimeout(() => { pointer.classList.add('td-click'); target.classList.add('td-pressed'); }, reduce ? 0 : 620);
}

/* the frame is drawn at 640x360 and scaled to the width it is given */
export function fit(stage) {
  const w = stage.clientWidth || 640;
  stage.style.setProperty('--td-k', String(w / 640));
}
