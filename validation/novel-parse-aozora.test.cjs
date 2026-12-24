// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 青空文庫の TXT を本棚に入れたとき、正文だけが残り、注音は本物の ruby になる（services/novel/parse-aozora.cjs）。
   样本是公有领域的芥川龍之介『羅生門』开头，按青空文庫的实际排版写。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../services/store.cjs');
const library = require('../services/novel/library.cjs');
const aozora = require('../services/novel/parse-aozora.cjs');

const SAMPLE = [
  '羅生門',
  '芥川龍之介',
  '',
  '-------------------------------------------------------',
  '【テキスト中に現れる記号について】',
  '',
  '《》：ルビ',
  '（例）下人《げにん》',
  '',
  '｜：ルビの付く文字列の始まりを特定する記号',
  '（例）丹塗｜《にぬり》',
  '',
  '［＃］：入力者注　主に外字の説明や、傍点の位置の指定',
  '-------------------------------------------------------',
  '',
  '［＃３字下げ］一［＃「一」は中見出し］',
  '',
  '　ある日の暮方の事である。一人の下人《げにん》が、羅生門の下で雨やみを待っていた。',
  '　広い門の下には、この男のほかに誰もいない。ただ、所々｜丹塗《にぬり》の剥《は》げた、大きな円柱《まるばしら》に、蟋蟀《きりぎりす》が一匹とまっている。',
  '［＃改ページ］',
  '　下人は［＃「下人は」に傍点］、雨のふる中を、ゆっくり［＃「ゆっくり」は底本では「ゆつくり」］歩いた。',
  '',
  '［＃地から１字上げ］（大正四年九月）',
  '',
  '',
  '',
  '底本：「芥川龍之介全集１」ちくま文庫、筑摩書房',
  '　　　1986（昭和61）年9月24日第1刷発行',
  '入力：j.utiyama',
  '校正：earthian',
  '青空文庫作成ファイル：',
  'このファイルは、インターネットの図書館、青空文庫（http://www.aozora.gr.jp/）で作られました。',
].join('\r\n');

test('青空文庫：头部记号说明、末尾书志去掉，注音转成 ruby，入力者注不进正文', () => {
  assert.equal(aozora.detect(SAMPLE), true);
  assert.equal(aozora.detect('第一章\n普通のテキストです。\n'), false);
  const book = aozora.parse(SAMPLE, 'fallback');
  assert.equal(book.title, '羅生門');
  assert.equal(book.author, '芥川龍之介');
  const text = book.chapters.flatMap(chapter => chapter.paragraphs).join('\n');
  for (const leaked of ['テキスト中に現れる記号', '-----', '底本', '入力：', '青空文庫', '［＃', '《', '｜']) assert.ok(!text.includes(leaked), leaked);
  const [chapter] = book.chapters;
  assert.equal(chapter.title, '一');
  assert.deepEqual(chapter.paragraphs, [
    'ある日の暮方の事である。一人の下人（げにん）が、羅生門の下で雨やみを待っていた。',
    '広い門の下には、この男のほかに誰もいない。ただ、所々丹塗（にぬり）の剥（は）げた、大きな円柱（まるばしら）に、蟋蟀（きりぎりす）が一匹とまっている。',
    '下人は、雨のふる中を、ゆっくり歩いた。',
    '（大正四年九月）',
  ]);
  /* ruby：[起, 止, 读音, 连括号止]，按码位数 */
  const [first] = chapter.ruby[0];
  assert.deepEqual(first, [15, 17, 'げにん', 22]);
  assert.equal([...chapter.paragraphs[0]].slice(first[0], first[1]).join(''), '下人');
  assert.deepEqual(chapter.ruby[1].map(span => span[2]), ['にぬり', 'は', 'まるばしら', 'きりぎりす']);
});

test('青空文庫：大見出し下面的中見出し带上部名，部名不丢', () => {
  const big = name => `［＃２字下げ］${name}［＃「${name}」は大見出し］`, mid = name => `［＃５字下げ］${name}［＃「${name}」は中見出し］`;
  const titles = (title, ...body) => aozora.parse([title, '作者', '-'.repeat(55), '【テキスト中に現れる記号について】', '-'.repeat(55), ...body, '底本：「本」'].join('\n'))
    .chapters.map(chapter => chapter.title + '/' + chapter.paragraphs.join(''));
  /* 『こころ』的排法 */
  assert.deepEqual(titles('こころ', big('上　先生と私'), '', mid('一'), 'ア', mid('二'), 'イ', big('中　両親と私'), mid('一'), 'ウ'),
    ['上　先生と私　一/ア', '上　先生と私　二/イ', '中　両親と私　一/ウ']);
  /* 『人間失格』：有的部不分章 */
  assert.deepEqual(titles('人間失格', big('第二の手記'), 'ア', big('第三の手記'), mid('一'), 'イ', '［＃中見出し］二［＃中見出し終わり］', 'ウ', '［＃大見出し］あとがき［＃大見出し終わり］', 'エ'),
    ['第二の手記/ア', '第三の手記　一/イ', '第三の手記　二/ウ', 'あとがき/エ']);
  /* 书名写成大見出し，和只有中見出し的书 */
  assert.deepEqual(titles('河童', big('河童'), mid('序'), 'ア', mid('一'), 'イ'), ['序/ア', '一/イ']);
  assert.deepEqual(titles('坊っちゃん', mid('一'), 'ア', mid('二'), 'イ'), ['一/ア', '二/イ']);
  /* 『三国志』：部名里有「」 */
  assert.deepEqual(titles('三国志', big('春園走獣'), mid('一'), 'ア', big('白面郎「曹操」'), mid('一'), 'イ', big('牛と「いなご」'), mid('一'), 'ウ'),
    ['春園走獣　一/ア', '白面郎「曹操」　一/イ', '牛と「いなご」　一/ウ']);
  /* 『遠野物語』：認不出的大見出し后面，不再挂前一个部名 */
  for (const note of ['一一九［＃「一一九」は同行大見出し］　遠野郷の', '［＃窓大見出し］一一九［＃窓大見出し終わり］　遠野郷の', '［＃ここから大見出し］\n一一九\n［＃ここで大見出し終わり］'])
    assert.deepEqual(titles('遠野物語', big('題目'), mid('地勢'), 'ア', note, mid('橋ほめ'), 'イ').map(name => name.split('/')[0]), ['題目　地勢', '橋ほめ']);
});

test('导入书架：青空文庫 TXT 的第一段就是正文第一句', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-aozora-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
  const file = path.join(root, 'rashomon.txt');
  fs.writeFileSync(file, SAMPLE);
  const result = await library.importFiles(root, db, [file]);
  const [book] = result.imported;
  assert.ok(book, JSON.stringify(result.failed));
  const detail = library.detail(db, root, book.id);
  assert.equal(detail.book.title, '羅生門');
  assert.equal(detail.book.author, '芥川龍之介');
  const chapter = library.chapter(db, root, book.id, 0);
  assert.equal(chapter.paragraphs[0], 'ある日の暮方の事である。一人の下人（げにん）が、羅生門の下で雨やみを待っていた。');
  assert.ok(!chapter.paragraphs.some(p => /テキスト中|底本|［＃|《/.test(p)));
});
