// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 沙耶の唄（沙耶之歌）汉化版: after「换成日文」put the Japanese script.pak back (the Chinese one moved into
   MeguLit's restore backup), the zero-latency dialog said no Chinese translation matched the Japanese script. The
   patch's script is GBK and moves a few waits inside a screen; it has to pair screen by screen. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-saya-restore-'));
process.env.MEGULIT_ROOT = process.env.MEGULIT_WORK = root;
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const { dispatch } = require('../services/bridge.cjs');
const { openStore } = require('../services/store.cjs');
const { createPak } = require('../core/nitroplus-npk.cjs');
const importer = require('../core/japanese-import-original.cjs');
const api = (action, payload) => dispatch({ action, ...payload });

const encoder = label => {
  const decoder = new TextDecoder(label), map = new Map();
  for (let a = 0x81; a <= 0xfe; a++) for (let b = 0x40; b <= 0xfe; b++) {
    const c = decoder.decode(Buffer.from([a, b]));
    if (c.length === 1 && c !== '�' && !map.has(c)) map.set(c, [a, b]);
  }
  return text => Buffer.from([...text].flatMap(c => c.charCodeAt(0) < 0x80 ? [c.charCodeAt(0)] : map.get(c) || [0x3f]));
};
const sjis = encoder('shift_jis'), gbk = encoder('gbk');

// The monsters' speech is deliberate noise in the game's own script; the Chinese patch keeps it as it is.
const noise = '『ネェネェ、今度ノ休ミハ、ドッカ遊ビニ行カナイ？』';
const ja = {
  intro: 'ぶよぶよと蠢く肉塊が、暗く粘ついた声でそう言った。',
  friend: '耕司――親友だった。この場にいる皆がそうだ。',
  past: '今はもうその面影さえない。その寂しさに、悲しみに泣いた夜は数知れない。',
  table: '似たような肉塊があと三つ、目の前に並んでいる。',
  hold: '僕に抱き留められたまま、沙耶は上目遣いに僕を見つめ返す。',
  months: 'そうやって三ヶ月。泣いて、泣きはらして、今は嫌悪だけが残った。',
  task: 'それが課題だ。こいつをこなせなければ僕はまた病院に送り込まれるだろう。',
};
const zh = {
  intro: '柔软的蠕动着的肉块，用粘糊糊的声音这样说道。',
  friend: '耕司——是我的好友。在场的大家都是。',
  past: '现在已经没有那些相貌了。这种在寂寞，悲伤中哭泣的夜数不胜数。',
  table: '同样的肉块还有三个，排列在眼前。',
  hold: '被抱住的缘故，沙耶用眼珠向上凝视着我。',
  months: '这样度过了三个月。哭啊哭得，现在只有厌恶留了下来。',
  task: '这是个难题。若不能解决的话我会被再一次送回医院里吧。',
};
// The second screen of the patch joins two waits into one: that screen cannot pair line for line. The later screens are the
// rest of the night, one line each (a Japanese backup is taken for one only with 50 Japanese lines or more).
const nights = Array.from({ length: 60 }, (_, i) => [`第${i + 1}夜、僕は${i + 1}個の肉塊を数えて、また眠れなかった。`, `第${i + 1}夜，我数了${i + 1}个肉块，又没能睡着。`]);
const japaneseScript = ['<BACKGROUND SRC="ba01me0">', '<VOICE NAME="青海" SRC="2\\000104">' + noise + '<k>',
  ...['intro', 'friend', 'past', 'table', 'hold'].map(k => '　' + ja[k] + '<k>'), '<clear>', '<box type="9">',
  '　' + ja.months + '<k>', '　' + ja.task + '<k>', '<clear>', ...nights.map(([line]) => '　' + line + '<k>\r\n<clear>')].join('\r\n');
const chineseScript = ['<BACKGROUND SRC="ba01me0">', '<VOICE NAME="青海" SRC="2\\000104">' + noise + '<k>',
  ...['intro', 'friend', 'past', 'table', 'hold'].map(k => '　　' + zh[k] + '<k>'), '<clear>', '<box type="9">',
  '　　' + zh.months + '\r\n　　' + zh.task + '<k>', '<k>', '<clear>', ...nights.map(([, line]) => '　　' + line + '<k>\r\n<clear>')].join('\r\n');

function chineseGame(id) {
  const dir = path.join(root, 'games', id);
  fs.mkdirSync(path.join(dir, 'bakup'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'saya.exe'), 'MZ');
  fs.writeFileSync(path.join(dir, 'script.pak'), createPak({ 'script\\沙耶の唄.txt': gbk(chineseScript) }));
  fs.writeFileSync(path.join(dir, 'bakup', 'script.pak'), createPak({ 'script\\沙耶の唄.txt': sjis(japaneseScript) }));
  fs.writeFileSync(path.join(dir, '汉化说明.txt'), Buffer.from('沙耶之歌 汉化补丁 说明', 'utf8'));
  const executable = path.join(dir, 'saya.exe');
  const db = openStore(root);
  try { db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id, id, executable); }
  finally { db.close(); }
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data', 'config', 'preferences.json'), JSON.stringify({ scriptTranslation: true }));
  return { dir, executable };
}

async function openDialog(t, id) {
  const { openGameLanguage } = await import(pathToFileURL(path.join(__dirname, '../web/game-language.js')).href);
  const nodes = new Map();
  let onClose;
  const dialog = {
    addEventListener(event, handler) { if (event === 'close') onClose = handler; },
    remove() {}, setAttribute() {},
    showModal() { this.open = true; },
    close() { this.open = false; onClose(); },
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, { dataset: {}, removeAttribute() {} });
      return nodes.get(selector);
    },
  };
  const oldDocument = global.document;
  global.document = { createElement: () => dialog, body: { append() {} } };
  t.after(() => { if (dialog.open) dialog.close(); global.document = oldDocument; });
  let sawActivity;
  const opened = new Promise(resolve => { sawActivity = resolve; });
  openGameLanguage({ id, title: id, api, locale: 'zh', esc: String, onActivity: sawActivity });
  await opened;
  return dialog.querySelector.bind(dialog);
}

test('after restoring the Japanese files, zero-latency translation pairs the Chinese script the restore moved aside', async t => {
  const id = 'saya-restored';
  const { dir, executable } = chineseGame(id);
  const restored = await importer.apply(dir, dir, executable);
  assert.equal(restored.replaced, 1);
  assert.ok(fs.existsSync(path.join(dir, importer.BACKUP_DIR, 'files', 'script.pak')), 'the Chinese script sits in the restore backup');

  const query = await openDialog(t, id);
  assert.equal(query('[data-ts-activity]').textContent, '已开启，使用本地配对译文');
  assert.doesNotMatch(query('[data-ts-status]').textContent, /未能配出/);
  assert.match(query('[data-ts-status]').textContent, /已配对本地正文译文/);

  const reader = require('../services/original-text.cjs').provider(root, executable);
  assert.equal(reader.resolve(ja.intro).translation, zh.intro);
  assert.equal(reader.resolve(ja.hold).translation, zh.hold);
  assert.notEqual(reader.resolve(ja.months).translation, zh.months, 'a screen the patch reflowed is not paired line by line');
  assert.equal(reader.resolve(noise).translation, undefined, 'the monsters\' noise stays the script\'s own line');
});

test('undoing the restore brings the Chinese build back as it was', async () => {
  const id = 'saya-undo';
  const { dir, executable } = chineseGame(id);
  const { hookCodepage } = require('../core/hook-codepage.cjs');
  const active = (await api('text_source_activity', { id, discover: true })).active;
  const before = (await api('text_source_status', { id, passive: true }));
  assert.equal(hookCodepage(executable), 936);
  await importer.apply(dir, dir, executable);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  assert.equal(hookCodepage(executable), 932, 'the Japanese files are read as Shift-JIS');
  importer.restore(dir);
  assert.equal(hookCodepage(executable), 936, 'the Chinese files back, GBK again');
  assert.equal(fs.existsSync(path.join(dir, importer.BACKUP_DIR)), false);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, active);
  const after = await api('text_source_status', { id, passive: true });
  assert.deepEqual([after.status, after.mode], [before.status, before.mode]);
});

/* 2026-12-14 the restored game in the owner's run (hook log 09:31-09:34): the bridge picked MultiByteToWideChar, which only ever
   carries the font name 「ＭＳ Ｐゴシック」; each line of the story came on lstrlenA, CharNextA and GetGlyphOutlineA beside it,
   so Alt+T said 「尚未读到正文」 and the reader showed nothing. Replay of those streams: the reader must get the story. */
test('after restoring the Japanese files, the reader gets the story from the stream that carries the script, not the font name', async t => {
  const id = 'saya-streams';
  const { dir, executable } = chineseGame(id);
  await importer.apply(dir, dir, executable);
  // the game's script is read when its zero-latency source is found, as on launch
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  const { HookNative } = require('../core/hook-native.cjs');
  const { profileFor } = require('../core/profiles/index.cjs');
  const profile = profileFor({ engine: 'nitropak', exeSha256: require('../The Seed/nitropak/saya-no-uta-jp/game.json').builds[0] });
  const events = [], sent = [], timers = [];
  // a clock the replay moves: one page every three seconds, the reader's timers run on it
  let now = 1000;
  const realSet = global.setTimeout, realClear = global.clearTimeout;
  global.setTimeout = (fn, ms) => { const t = { at: now + (ms || 0), fn, unref() {} }; timers.push(t); return t; };
  global.clearTimeout = t => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
  t.after(() => { global.setTimeout = realSet; global.clearTimeout = realClear; });
  const wait = ms => { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); const next = timers[0]; if (!next || next.at > end) break; timers.shift(); now = next.at; next.fn(); } now = end; };
  const h = new HookNative({ native: __dirname, hook: __dirname, logs: path.join(root, 'no-log') }, m => events.push(m), () => {}, () => now);
  h.trace = () => {}; h.setProfile(profile); h.process = {}; h.send = m => sent.push(m); h.target = { name: 'saya.exe' };
  h.originalText = require('../services/original-text.cjs').provider(root, executable);
  const font = 'ＭＳ Ｐゴシック';
  let selected = 'mbtwc';
  for (const key of ['intro', 'friend', 'past', 'table', 'hold']) {
    const line = '　　' + ja[key];
    // as the bridge lists them: the selected stream first, the latest text of each as its sample
    h.state.hookThreads = [
      { id: 'mbtwc', name: 'UserHook45', sample: font, selected: selected === 'mbtwc' },
      { id: 'lstrlenA', name: 'UserHook25', sample: line + line, selected: selected === 'lstrlenA' },
      { id: 'lstrlenA2', name: 'UserHook25', sample: line, selected: selected === 'lstrlenA2' },
      { id: 'charNext', name: 'UserHook18', sample: line.slice(2, -1), selected: selected === 'charNext' },
      { id: 'paths', name: 'UserHook48', sample: 'C:\\Windows\\Fonts\\msgothic.ttc', selected: selected === 'paths' },
    ];
    // the bridge message handler: the stream picks run after each thread list
    if (!h.foreignPick()) h.scriptStreamPick?.();
    const pick = sent.filter(m => m.type === 'select').at(-1);
    if (pick) selected = pick.id;
    h.sourcePage({ type: 'hookSource', sourceName: selected, text: selected === 'mbtwc' ? font : h.state.hookThreads.find(t => t.id === selected).sample }, 'saya.exe');
    wait(3000);
  }
  const sources = events.filter(e => typeof e.hookSource === 'string' && e.hookSource).map(e => e.hookSource.trim());
  assert.ok(sources.includes(ja.table) && sources.includes(ja.hold), 'the story reaches the reader: ' + JSON.stringify(sources));
  assert.ok(!sources.includes(font), 'the font name is never a line');
  const paired = events.filter(e => e.type === 'hookPatchTranslation').map(e => [String(e.japanese).trim(), String(e.chinese).trim()]);
  assert.ok(paired.some(([j, c]) => j === ja.hold && c === zh.hold), 'shown with the patch\'s Chinese: ' + JSON.stringify(paired));
});

/* 2026-12-14 the Chinese build itself (owner, 12-13 17:01): its Japanese script.pak sat in bakup/, but a whole-file pairing drifted
   after the first moved wait and was refused (unrelated text), so the reader had no Japanese line and passed the raw script
   chunks the hook read as Shift-JIS. Screen by screen, each Chinese line the game shows reaches the reader as its Japanese line. */
test('the Chinese build pairs its Japanese backup screen by screen and the reader shows the Japanese line', async t => {
  const id = 'saya-chinese';
  const { executable } = chineseGame(id);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  const status = await api('text_source_status', { id, passive: true });
  assert.equal(status.status, 'ready');
  assert.equal(status.mode, 'original');
  const reader = require('../services/original-text.cjs').provider(root, executable);
  assert.equal(reader.resolve(zh.intro).japanese, ja.intro);
  assert.equal(reader.resolve(zh.months).japanese, undefined, 'a screen the patch reflowed has no line-for-line original');

  const { HookNative } = require('../core/hook-native.cjs');
  const { profileFor } = require('../core/profiles/index.cjs');
  const events = [], timers = [];
  let now = 1000;
  const realSet = global.setTimeout, realClear = global.clearTimeout;
  global.setTimeout = (fn, ms) => { const x = { at: now + (ms || 0), fn, unref() {} }; timers.push(x); return x; };
  global.clearTimeout = x => { const i = timers.indexOf(x); if (i >= 0) timers.splice(i, 1); };
  t.after(() => { global.setTimeout = realSet; global.clearTimeout = realClear; });
  const wait = ms => { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); const next = timers[0]; if (!next || next.at > end) break; timers.shift(); now = next.at; next.fn(); } now = end; };
  const h = new HookNative({ native: __dirname, hook: __dirname, logs: path.join(root, 'no-log') }, m => events.push(m), () => {}, () => now);
  h.trace = () => {}; h.target = { name: 'saya.exe' };
  h.setProfile(profileFor({ engine: 'nitropak', exeSha256: require('../The Seed/nitropak/saya-no-uta-jp/game.json').builds[0] }));
  h.originalText = reader;
  // the hook reads the game's ANSI text calls as GBK, the code page of its script (read as Shift-JIS they were lost)
  assert.equal(require('../core/hook-codepage.cjs').hookCodepage(executable), 936);
  // lstrlenA in the Chinese build: the whole script block first, then each line
  h.sourcePage({ type: 'hookSource', sourceName: 'lstrlenA', text: chineseScript.slice(0, 200) }, 'saya.exe');
  wait(3000);
  for (const key of ['intro', 'friend', 'past', 'table', 'hold']) {
    h.sourcePage({ type: 'hookSource', sourceName: 'lstrlenA', text: '　　' + zh[key] }, 'saya.exe');
    wait(3000);
  }
  const sources = events.filter(e => typeof e.hookSource === 'string' && e.hookSource).map(e => e.hookSource.trim());
  assert.ok(sources.includes(ja.table) && sources.includes(ja.hold), 'the Japanese lines reach the reader: ' + JSON.stringify(sources));
  assert.ok(!sources.some(s => /<|BACKGROUND/.test(s)), 'no raw script markup is a line');
  const paired = events.filter(e => e.type === 'hookPatchTranslation').map(e => [String(e.japanese).trim(), String(e.chinese).trim()]);
  assert.ok(paired.some(([j, c]) => j === ja.hold && c === zh.hold), 'shown with the patch\'s Chinese: ' + JSON.stringify(paired));
});

test('in the Chinese build the page read by OCR is shown as its Japanese line, with the patch\'s Chinese', async () => {
  // Live (hidden desktop, 2026-12-14): the patched system.dll hands no whole line to any hooked call, so the reader's only
  // source in this build is the bound window's OCR page (core/saya-page-ocr.cjs); that page is the patch's Chinese.
  const id = 'saya-chinese-ocr';
  const { executable } = chineseGame(id);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  const reader = require('../services/original-text.cjs').provider(root, executable);
  const { HookNative } = require('../core/hook-native.cjs');
  const events = [];
  const h = new HookNative({ native: __dirname, hook: __dirname, logs: path.join(root, 'no-log') }, m => events.push(m), () => {}, () => 100000);
  h.trace = () => {}; h.target = { name: 'saya.exe' }; h.windowState = { bound: true };
  h.originalText = reader;
  // what OCR made of the box: the last line, wrapped into two rows, with two characters misread
  const rows = [{ text: '被抱住的缘故，沙耶用眼', x: 40, y: 420, w: 700, h: 24 }, { text: '珠向上凝視着我。', x: 40, y: 450, w: 400, h: 24 }];
  h.sayaOcrGroup({ source: 'ocr', id: 1, visible: true, text: rows.map(r => r.text).join(''), rows, sh: 600 });
  h.sayaOcr.flush();
  const sources = events.filter(e => typeof e.hookSource === 'string' && e.hookSource);
  assert.deepEqual(sources.map(e => e.hookSource.trim()), [ja.hold], 'the reader shows the Japanese line, not the Chinese read');
  assert.equal(sources[0].hookSourceEngine, 'saya-page-ocr');
  const paired = events.filter(e => e.type === 'hookPatchTranslation').map(e => [String(e.japanese).trim(), String(e.chinese).trim()]);
  assert.deepEqual(paired, [[ja.hold, zh.hold]], 'with the patch\'s Chinese as its translation');
});
