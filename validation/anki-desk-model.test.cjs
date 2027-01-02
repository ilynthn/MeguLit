// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 背词页分行和勾选（web/anki-desk-model.js），以及哪副牌组是哪部作品（services/anki-works.cjs）。不碰 Anki */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const model = import('../web/anki-desk-model.js');

const counts = { MeguLit: [33, 8, 4], 'MeguLit::游戏': [20, 6, 0], 'MeguLit::游戏::A': [12, 4, 30], 'MeguLit::游戏::B': [8, 2, 20], 'MeguLit::小说': [9, 2, 3], 'MeguLit::小说::C': [6, 2, 9], TOEIC: [5, 5, 0], 'TOEIC::1': [3, 5, 40], 'TOEIC::2': [2, 0, 40], Empty: [0, 0, 0], Default: [0, 0, 0] };
const work = (kind, title) => ({ language: 'ja', kind, ...(title && { title, work: kind + ':' + title }) });
const places = { 'MeguLit::游戏': work('game'), 'MeguLit::游戏::A': work('game', 'A'), 'MeguLit::游戏::B': work('game', 'B'), 'MeguLit::小说': work('novel'), 'MeguLit::小说::C': work('novel', 'C') };
const status = { decks: Object.keys(counts), mining: 'MeguLit', languages: { MeguLit: 'ja' }, counts: Object.fromEntries(Object.entries(counts).map(([k, [due, fresh, total]]) => [k, { due, new: fresh, total }])) };

test('用户自己的牌组排第一行，MeguLit 的按大类分行，没分作品的卡单独一行', async () => {
  const { deskOf } = await model, desk = deskOf(status, places);
  assert.deepEqual(desk.rows.map(row => [row.id, row.items.map(item => item.pick), row.due, row.new]), [
    ['decks', ['TOEIC', 'Empty'], 5, 5],
    ['MeguLit::游戏', ['MeguLit::游戏::A', 'MeguLit::游戏::B'], 20, 6],
    ['MeguLit::小说', ['MeguLit::小说::C', 'MeguLit::小说::'], 9, 2],
    ['loose', ['MeguLit::'], 4, 0]
  ]);
  assert.equal(desk.first, 'MeguLit', '什么都没勾时背 MeguLit 制卡用的那副');
  assert.equal(desk.untidy, true);
  assert.deepEqual(deskOf(status, { ...places, 'MeguLit::游戏::B': { ...places['MeguLit::游戏::B'], hidden: true } }).rows[1].items.map(item => item.pick), ['MeguLit::游戏::A'], '隐藏的作品不出现');
});

test('一整类一起勾，再去掉其中一部，其余的还勾着', async () => {
  const { deskOf, toggle, toggleRow, rowState, isPicked } = await model, desk = deskOf(status, places), novels = desk.rows[2], list = picks => [...picks].sort();
  let picks = toggleRow(new Set(['MeguLit::小说::C', 'TOEIC']), novels);
  assert.deepEqual(list(picks), ['MeguLit::小说', 'TOEIC']);
  assert.equal(rowState(picks, novels), 'all');
  assert.ok(isPicked(picks, 'MeguLit::小说::'), '没分作品的也在这一类里');
  picks = toggle(desk, picks, 'MeguLit::小说::C');
  assert.deepEqual([list(picks), rowState(picks, novels)], [['MeguLit::小说::', 'TOEIC'], 'some']);
  assert.deepEqual(list(toggleRow(new Set(['MeguLit::小说']), novels)), [], '再点一次整类取消');
  /* 自己的牌组：勾上面那副就是连下面的一起，去掉其中一副剩另一副；没有自己的卡就不留空的一项 */
  picks = toggle(desk, new Set(['TOEIC::1']), 'TOEIC');
  assert.deepEqual(list(picks), ['TOEIC']);
  assert.deepEqual(list(toggle(desk, picks, 'TOEIC::1')), ['TOEIC::2']);
  assert.equal(rowState(new Set(['TOEIC::2']), desk.rows[0]), 'some', '只勾了里面的一副，这一行是半勾');
});

test('每天新词按比例算，今天的量少也有词可背', async () => {
  const { paceNumber } = await model;
  assert.deepEqual([paceNumber(4, 102), paceNumber(3, 102), paceNumber(2, 102), paceNumber(0, 102), paceNumber(3, 0)], [26, 34, 51, 0, 13]);
});

test('牌组对回库里的作品：认记下的名字，也认更早的牌组；换过界面语言、隐藏的作品都算对', t => {
  const { openStore } = require('../services/store.cjs'), { places: find, covers } = require('../services/anki-works.cjs'), { place } = require('../core/anki-deck.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-anki-works-')), db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
  db.prepare("INSERT INTO games(id,title,cover) VALUES('g1','白い::夜','one.png'),('g2','古い作品',''),('gh','隠し','')").run();
  db.prepare("UPDATE games SET hidden_at=1 WHERE id='gh'").run();
  for (const n of [1, 2]) db.prepare('INSERT INTO novels(id,title,added_at) VALUES(?,?,1)').run('n' + n, `長い話 第${n}巻`);
  const config = { ankiDeck: '日本語' }, deckOf = (source, locale) => place({ root, config, source, locale }).deck;
  const made = deckOf({ kind: 'game', workId: 'g1', title: '白い::夜' }, 'en'), hidden = deckOf({ kind: 'game', workId: 'gh', title: '隠し' }), series = deckOf(require('../services/learning-books.cjs').cardSource(db, root, 'n2'));
  db.prepare("UPDATE games SET title='改名' WHERE id='g1'").run();
  const decks = ['日本語', '日本語::Games', made, hidden, '日本語::Games::古い作品', '日本語::Games::知らない', series, 'MeguLit · English', 'MeguLit · English::影视', '日本語::自分で作った', 'TOEIC::Games'];
  const found = find(db, root, config, decks);
  assert.equal(made, '日本語::Games::白い：夜');
  assert.deepEqual(found[made], { language: 'ja', kind: 'game', title: '白い：夜', work: 'game:g1' });
  assert.equal(found[hidden].hidden, true);
  assert.equal(found['日本語::Games::古い作品'].work, 'game:g2');
  assert.equal(found['日本語::Games::知らない'].work, '');
  assert.match(found[series].work, /^novel:series:/);
  assert.deepEqual(found['MeguLit · English::影视'], { language: 'en', kind: 'video' });
  assert.ok(!found['日本語::自分で作った'] && !found['TOEIC::Games'] && !found['日本語'], '用户自己的牌组不算作品');
  const folder = path.join(root, 'data', 'assets', 'covers');
  fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'one.png'), 'x');
  assert.deepEqual(Object.entries(covers(db, root, ['game:g1', 'game:g2', 'nothing'])).map(([key, image]) => [key, image.slice(0, 22)]), [['game:g1', 'data:image/png;base64,'], ['game:g2', ''], ['nothing', '']]);
});
