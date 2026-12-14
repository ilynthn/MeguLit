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
// The second screen of the patch joins two waits into one: that screen cannot pair line for line.
const japaneseScript = ['<BACKGROUND SRC="ba01me0">', '<VOICE NAME="青海" SRC="2\\000104">' + noise + '<k>',
  ...['intro', 'friend', 'past', 'table', 'hold'].map(k => '　' + ja[k] + '<k>'), '<clear>', '<box type="9">',
  '　' + ja.months + '<k>', '　' + ja.task + '<k>', '<clear>'].join('\r\n');
const chineseScript = ['<BACKGROUND SRC="ba01me0">', '<VOICE NAME="青海" SRC="2\\000104">' + noise + '<k>',
  ...['intro', 'friend', 'past', 'table', 'hold'].map(k => '　　' + zh[k] + '<k>'), '<clear>', '<box type="9">',
  '　　' + zh.months + '\r\n　　' + zh.task + '<k>', '<k>', '<clear>'].join('\r\n');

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
  const before = (await api('text_source_status', { id, passive: true })).status;
  await importer.apply(dir, dir, executable);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  importer.restore(dir);
  assert.equal(fs.existsSync(path.join(dir, importer.BACKUP_DIR)), false);
  assert.equal((await api('text_source_status', { id, passive: true })).status, before);
  assert.equal((await api('text_source_activity', { id })).active, false);
});
