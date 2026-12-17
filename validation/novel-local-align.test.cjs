// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { openStore } = require('../services/store.cjs');
const { chapter } = require('../services/novel/bilingual.cjs');

const books = ['rashomon', 'hana', 'miura', 'chiisaki', 'osue'].map(key => require('./fixtures/novel-local-align/' + key + '.json'));
const titles = [['羅生門', '羅生門'], ['鼻', '鼻子'], ['三浦右衛門の最後', '三浦右衛門的最後'], ['小さき者へ', '與幼小者'], ['お末の死', '阿末的死']];
const originals = books.map((book, i) => [titles[i][0], book.ja]);
const translated = books.map((book, i) => [titles[i][1], book.zh]);
const preface = ['序', require('./fixtures/novel-local-align/preface.json')];

function pair(t, ja, zh, [from, to] = ['ja', 'zh']) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'local-align-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const id = 'novel-0000000000000001', target = 'novel-0000000000000002';
  for (const [book, lang, chapters] of [[id, from, ja], [target, to, zh]]) {
    db.prepare('INSERT INTO novels (id,title,author,languages,local_path,added_at) VALUES (?,?,?,?,?,?)')
      .run(book, '日本小說集', '編者', lang, book + '.epub', 1);
    const folder = path.join(root, 'data', 'novel-cache', book);
    fs.mkdirSync(folder, { recursive: true });
    chapters.forEach(([title, paragraphs, ruby], idx) => {
      db.prepare('INSERT INTO novel_chapters (novel_id,idx,title,chars) VALUES (?,?,?,?)')
        .run(book, idx, title, paragraphs.join('').length);
      fs.writeFileSync(path.join(folder, idx + '.json'), JSON.stringify({ title, paragraphs, ruby }));
    });
  }
  return (idx, correction) => chapter(db, root, id, idx, correction && { target, ...correction }, to);
}

test('1923 年译本的逐句对应不能少于改动前，错配不能增加', async t => {
  const page = pair(t, originals, translated);
  let correct = 0, wrong = 0, blank = 0;
  const complete = [];
  for (const [i, { expected, zh }] of books.entries()) {
    const { sentences, joined, perfect } = await page(i);
    if (perfect) complete.push(i);
    for (const [key, where] of Object.entries(expected)) {
      const [p, start, end] = where || [];
      const text = sentences[joined?.[key] || key];
      if (!text) blank++;
      else if (where && text === zh[p].slice(start, end)) correct++;
      else wrong++;
    }
  }
  t.diagnostic(JSON.stringify({ correct, wrong, blank, complete }));
  assert.equal(correct + wrong + blank, 1328);
  // Keep the original floor even after correcting the annotated sentence boundaries.
  assert.ok(correct >= 1084, '正确句数低于基线');
  assert.ok(wrong <= 44, '错配句数高于基线');
});

test('鼻子在热水里蒸过后，连续四句没有向前错位', async t => {
  const { sentences } = await pair(t, originals, translated)(1);
  for (const key of ['13:45', '14:0', '14:54', '14:104']) {
    const [p, start, end] = books[1].expected[key];
    assert.equal(sentences[key], books[1].zh[p].slice(start, end));
  }
});

for (const kind of ['无章名', '不同章名', '重复章名', '真实章名', '中日数字章号']) {
  test(kind + '且章数相同，插入序言并缺一篇时不能把其他篇填进缺章', async t => {
    const rename = (list, lang) => list.map(([title, body], i) => {
      if (kind === '真实章名') return [title, body];
      if (kind === '中日数字章号') return ['第' + (lang === 'ja' ? i + 1 : '一二三四五'[i]) + '章', body];
      return [kind === '无章名' ? '' : kind === '重复章名' ? '正文' : lang + i, body];
    });
    const skip = kind === '中日数字章号' ? 2 : 1;
    const zh = rename(translated, 'zh').filter((_, i) => i !== skip);
    const page = pair(t, rename(originals, 'ja'), [[kind === '无章名' ? '' : preface[0], preface[1]], ...zh]);
    const absent = await page(skip);
    assert.equal(Object.keys(absent.sentences).length, 0);
    assert.equal(absent.perfect, false);
    assert.ok(Object.keys((await page(0)).sentences).length >= 110);
  });
}

test('两句原文合译，只显示一次，原句都有对应', async t => {
  const page = pair(t, [['第一章', [books[1].ja[13]]]], [['第一章', [books[1].zh[13]]]]);
  const result = await page(0);
  assert.equal(result.perfect, true);
  assert.deepEqual(result.missing, []);
  assert.equal(Object.values(result.sentences).join(''), books[1].zh[13]);
  assert.equal(result.joined['0:0'], '0:8');
});

test('只有插图的零句章节不需要翻译或补译', async t => {
  const result = await pair(t, [['封面', []]], [['封面', []]])(0);
  assert.equal(result.perfect, true);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.sentences, {});
});

test('罗生门正文全部有对应，单独加上的日文落款不算缺译', async t => {
  const { ja, zh } = books[0];
  const body = await pair(t, [['羅生門', ja.slice(0, -1)]], [['羅生門', zh]])(0);
  assert.equal(body.perfect, true);
  assert.equal(Object.keys(body.sentences).length + Object.keys(body.joined).length, 137);
  const full = await pair(t, [['羅生門', ja]], [['羅生門', zh]])(0);
  assert.equal(full.perfect, true);
  assert.deepEqual(full.missing, []);
  assert.deepEqual(full.sentences, body.sentences);
});

test('第一句正文对上之前的题名、作者不算缺译，第一句正文对第一句', async t => {
  const { ja, zh } = books[0];
  const body = ja.slice(0, -1);
  /* 译本没有译者序：题名、作者两行找不到对应，也不提示补译 */
  const bare = await pair(t, [['羅生門', ['羅生門', '芥川龍之介', ...body]]], [['羅生門', zh.slice(2)]])(0);
  assert.deepEqual(bare.missing, []);
  assert.equal(bare.perfect, true);
  assert.equal(bare.sentences['2:0'], '是一日的傍晚的事。');
  /* 译本开头有译者序（「芥川氏的作品…」「二一年六月八日記。」）：原文第一句仍对译文正文第一句 */
  const prefaced = await pair(t, [['羅生門', ['羅生門', '芥川龍之介', ...body]]], [['羅生門', zh]])(0);
  assert.deepEqual(prefaced.missing, []);
  assert.equal(prefaced.sentences['2:0'], '是一日的傍晚的事。');
  assert.equal(prefaced.sentences['2:12'], '有一個家將，在羅生門下待著雨住。');
});

test('译本正文中间插的「【註：…】」整段注释不拿来对齐，从中文版读时也不挂日文、不提示补译', async t => {
  const { ja, zh } = books[0];
  const note = '【註：羅生門，日本平安時代，京都中央大道──朱雀大路的南端正門。】';
  const noted = [...zh.slice(0, 3), note, ...zh.slice(3)];
  const fromJa = await pair(t, [['羅生門', ja.slice(0, -1)]], [['羅生門', noted]])(0);
  assert.ok(fromJa.sentences['0:0'].startsWith('是一日的傍晚的事。'), fromJa.sentences['0:0']);
  assert.ok(!Object.values(fromJa.sentences).some(text => text.includes('註')));
  const fromZh = await pair(t, [['羅生門', noted]], [['羅生門', ja.slice(0, -1)]], ['zh', 'ja'])(0);
  assert.ok(!Object.hasOwn(fromZh.sentences, '3:0') && !fromZh.missing.includes('3:0'), JSON.stringify(fromZh.sentences['3:0'] || fromZh.missing));
  assert.ok(fromZh.sentences['2:0'] || fromZh.joined['2:0']);
});

test('中日：日文对照不带注音括号；换语言时的位置按日文版里带注音的原文算', async t => {
  const { ja, zh } = books[0];
  const first = ja[0].replace('下人', '下人（げにん）');
  const at = [...first].indexOf('下');
  const ruby = [[[at, at + 2, 'げにん', at + 7]]];
  const result = await pair(t, [['羅生門', zh]], [['羅生門', [first, ...ja.slice(1, -1)], ruby]], ['zh', 'ja'])(0);
  const text = Object.values(result.sentences).join('');
  assert.ok(text.includes('一人の下人が、羅生門の下で雨やみを待っていた。'), text.slice(0, 80));
  assert.ok(!text.includes('げにん'));
  /* 译者序之后第一段对日文第一段，下一段从日文第二段开头（带读音的第一段之后）起 */
  assert.equal(result.place.offsets[2], 0);
  assert.equal(result.place.offsets[3], first.length);
});

test('合集对单篇：只配对应的那一篇，其余各篇不提示缺译', async t => {
  const page = pair(t, originals, [translated[0]]);
  assert.ok(Object.keys((await page(0)).sentences).length >= 110);
  for (const i of [1, 2, 3, 4]) {
    const other = await page(i);
    assert.deepEqual([other.missing, other.sentences], [undefined, {}], titles[i][0]);
  }
});

test('用户能校订已有译文，撤销后恢复版本原文', async t => {
  const page = pair(t, [['第一章', [books[1].ja[13]]]], [['第一章', [books[1].zh[13]]]]);
  const key = '0:8';
  const initial = await page(0);
  await page(0, { key, text: '他苦笑了一下，觉得这样别人就听不出是在说鼻子了。' });
  const corrected = await page(0);
  assert.deepEqual(corrected.corrected, [key]);
  assert.ok(corrected.sentences[key].startsWith('他苦笑'));
  assert.equal((await page(0, { key, text: '' })).sentences[key], initial.sentences[key]);
  await assert.rejects(page(0, { key: '7:0', text: '不存在的句子' }), /NOVEL_CORRECTION_INVALID/);
});

test('中文把序言编为第一章，章号相同也要按内容还原前四篇，末篇留空', async t => {
  const ja = originals.map(([, body], i) => ['第' + (i + 1) + '章', body]);
  const zh = [preface, ...translated.slice(0, 4)].map(([, body], i) => ['第' + '一二三四五'[i] + '章', body]);
  const page = pair(t, ja, zh);
  let correct = 0, wrong = 0;
  for (let i = 0; i < books.length; i++) {
    const { sentences, joined } = await page(i);
    for (const [key, where] of Object.entries(books[i].expected)) {
      const text = sentences[joined?.[key] || key];
      if (!text) continue;
      const [p, start, end] = where || [];
      if (where && text === books[i].zh[p].slice(start, end)) correct++;
      else wrong++;
    }
  }
  t.diagnostic(JSON.stringify({ correct, wrong }));
  assert.ok(correct >= 815);
  assert.ok(wrong <= 15);
  assert.equal(Object.keys((await page(4)).sentences).length, 0);
});

test('单章书没有足够共同内容时不展示其他作品的译文', async t => {
  for (const [i, j] of [[1, 4], [4, 0]]) {
    for (const title of ['', '第一章']) {
      const result = await pair(t, [[title, books[i].ja]], [[title, books[j].zh]])(0);
      assert.equal(Object.keys(result.sentences).length, 0);
      assert.equal(result.perfect, false);
    }
  }
});

test('分隔线、节号、纯标点和日期不提示补译，正文中的数字与日期不被过滤', async t => {
  const decorations = ['△▼△▼△▼△', '二', '一一', '第３節', '「――――」', '……', '（大正四年九月）', '2026年12月15日'];
  const page = pair(t, [['第一章', [...decorations, '夕凪図書館の扉を開けた。']], ['第二章', ['十二月に帰った。', '一人だった。']]],
    [['第一章', ['我推开了夕凪图书馆的大门。']], ['第二章', []]]);
  const result = await page(0);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.sentences, { '8:0': '我推开了夕凪图书馆的大门。' });
  assert.equal(result.perfect, true);
  assert.deepEqual((await page(1)).missing, ['0:0', '1:0']);
});

for (const [description, i, keys] of [
  ['分号两侧的短句与长句分别落回各自的原句', 2, ['14:279', '14:298']],
  ['节号不能吸走上段译文', 4, ['180:37', '180:76']],
  ['同段拆分短句仍跟随正确的原句', 3, ['7:0', '7:22', '38:45', '38:77', '26:311']],
  ['引语与旁白换序后分别落回各自原句', 4, ['135:0', '136:0', '194:0', '195:0']],
  ['相邻两句合译与长句拆译各自保留完整范围', 4, ['127:12', '127:30']]
]) {
  test(description, async t => {
    const { sentences, joined } = await pair(t, [originals[i]], [translated[i]])(0);
    for (const key of keys) {
      const [p, start, end] = books[i].expected[key];
      assert.equal(sentences[joined?.[key] || key], books[i].zh[p].slice(start, end), key);
    }
    if (keys.includes('180:37')) assert.equal(sentences['181:0'], undefined);
  });
}

test('同段译文调换语序时，点读仍取到各自的译文', async t => {
  const result = await pair(t, [['夜', ['銀色の羅針盤が回った。夕凪図書館の扉を開けた。']]],
    [['夜', ['我推开了夕凪图书馆的大门。银色的罗盘转动了。']]])(0);
  assert.deepEqual(result.sentences, { '0:0': '银色的罗盘转动了。', '0:11': '我推开了夕凪图书馆的大门。' });
});

test('中文截掉末段时，不把上一段的译文移到末句，也不判为完整', async t => {
  const { zh } = books[3];
  const result = await pair(t, [originals[3]], [[titles[3][1], zh.slice(0, -1)]])(0);
  assert.equal(result.perfect, false);
  for (const key of ['40:0', '40:3', '40:7']) assert.ok(result.missing.includes(key), key);
  assert.equal(result.sentences['39:67'], '在無畏者的面前就有路。');
  assert.equal(result.sentences['40:7'], undefined);
});

test('原译本漏掉的一句不能借相邻句的单字判完整，后文六句合译仍能对上', async t => {
  const { sentences, joined, missing, perfect } = await pair(t, [originals[3]], [translated[3]])(0);
  assert.equal(perfect, false);
  assert.deepEqual(missing, ['26:136']);
  const [p, start, end] = books[3].expected['30:303'];
  for (const key of ['30:303', '30:322', '30:339', '30:354', '30:407', '30:436']) {
    assert.equal(sentences[joined?.[key] || key], books[3].zh[p].slice(start, end));
  }
});

test('同段删去一句中文时，保留相邻译文并让原句可以补译', async t => {
  const { zh, expected } = books[0];
  const key = '1:21';
  const [p, start, end] = expected[key];
  const shortened = zh.slice();
  shortened[p] = zh[p].slice(0, start) + zh[p].slice(end);
  const page = pair(t, [originals[0]], [[titles[0][1], shortened]]);
  const result = await page(0);
  assert.equal(result.perfect, false);
  assert.deepEqual(result.missing, [key]);
  assert.equal(result.sentences['1:0'], zh[p].slice(0, start));
  assert.equal((await page(0, { key, text: zh[p].slice(start, end) })).perfect, true);
});

test('两侧章号都错开时，中间无锚点的短对白不能套用同号章译文', async t => {
  const numbered = list => list.map((body, i) => ['第' + (i + 1) + '章', body]);
  const ja = numbered([books[0].ja, ['「はい。」', '「そう。」'], ['「おはよう。」', '「ありがとう。」'], books[1].ja]);
  const zh = numbered([preface[1], books[0].zh, ['「是的。」', '「这样啊。」'], ['「早上好。」', '「谢谢你。」'], books[1].zh]);
  const result = await pair(t, ja, zh)(2);
  assert.deepEqual(result.sentences, { '0:0': '「早上好。」', '1:0': '「谢谢你。」' });
});
