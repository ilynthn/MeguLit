// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 自造词汇卡组的规则：词性和义项挑得对、读音跟着词性、卡片上带得到音标、例句和逐句署名；同样的输入写出同样的文件，MeguLit 自己读得进。 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createHash } = require('node:crypto'), { DatabaseSync } = require('node:sqlite');
const pick = require('../tools/word-deck-meanings.cjs'), { table } = require('../tools/word-deck-tables.cjs'), { writePackage } = require('../tools/build-word-decks.cjs'), { read } = require('../services/anki-package.cjs');

test('中文释义：跟词表的英文解释对得上的意思在前，几本词典都有的在前；别的词性排后', () => {
  const rows = [
    { pos: 'n', gloss: 'a type of tinned meat', terms: ['午餐肉'], order: 0, weight: 1, source: 'wiktionary' },
    { pos: 'n', gloss: 'unwanted electronic mail sent in bulk', terms: ['垃圾邮件', '垃圾信'], order: 1, weight: 1, source: 'wiktionary' },
    { pos: 'n', gloss: 'unwanted e-mail (usually of a commercial nature sent out in bulk)', terms: ['垃圾邮件'], order: 0, weight: 0.6, source: 'cow' },
    { pos: 'v', gloss: 'send unwanted or junk e-mail', terms: ['发垃圾邮件'], order: 0, weight: 0.6, source: 'cow' }];
  const found = pick.chooseChinese('spam', 'unwanted e-mail, usually of a commercial nature', rows);
  assert.equal(found[0].pos, 'n'); assert.equal(found[0].terms[0], '垃圾邮件');
  const verb = pick.chooseChinese('refund', 'to give money back', [{ pos: 'n', gloss: 'amount of money returned', terms: ['退款'], order: 0, weight: 1, source: 'wiktionary' }, { pos: 'v', gloss: 'to return money to someone', terms: ['退款', '退钱'], order: 0, weight: 1, source: 'wiktionary' }]);
  assert.equal(verb[0].pos, 'v');
  assert.deepEqual(pick.chooseChinese('sub', "a prefix meaning 'under'", [{ pos: 'n', gloss: 'submarine', terms: ['潜艇'], order: 0, weight: 1, source: 'wiktionary' }], { given: 'pref' }), [], '前缀不拿同形的名词充数');
  assert.deepEqual(pick.chooseChinese('nothing', 'x', []), [], '词典里没有就空着');
  assert.deepEqual(pick.splitChinese('（法律）合同，合约；~契约'), ['合同', '合约', '契约']);
});

test('日文释义：词性、多个义项、宾语标记读得对，注音和用法说明不进卡片；词表给了日文就用词表的', () => {
  const rows = pick.readJapanese('《他》【rifʌ́nd】〈金など〉を返済する,払い戻す / 《名》【ríːfənd】(金などの)返済,払い戻し;返済金 / refundの過去形');
  assert.deepEqual(rows.map(row => [row.pos, row.terms]), [['v', ['(金など)を返済する', '払い戻す']], ['n', ['(金などの)返済', '払い戻し', '返済金']]]);
  assert.deepEqual(pick.readJapanese('《C》卒業(《英》では大学の卒業に限る)')[0].terms, ['卒業']);
  const found = pick.chooseJapanese('transplant', 'a medical operation', [{ pos: 'v', terms: ['(植物)を移植する'], order: 0, weight: 1, source: 'ejdict' }], { given: 'n', translated: ['移植', '移植する'] });
  assert.deepEqual(found.map(item => [item.pos, item.text]), [['n', '移植'], ['v', '(植物)を移植する']]);
  assert.deepEqual(pick.chooseJapanese('decay', 'to be slowly broken down', [], { given: 'v', translated: ['腐敗', '腐敗する'] })[0].terms, ['腐敗する']);
  assert.deepEqual(pick.chooseJapanese('crude', 'basic', [], { given: 'adj', translated: ['原油', '自然の', '粗雑な'] })[0].terms, ['自然の', '粗雑な']);
  assert.equal(pick.chooseJapanese('trail', 'a path through the countryside', pick.readJapanese('《他》…を引きずる / 《他》…の後を追う / 《自》引きずる / 《C》小道,踏みならされた道'))[0].pos, 'n');
  assert.deepEqual(pick.readJapanese('《他》〈生涯・労力・時間・お金など〉を『ささげる』')[0].terms, ['…をささげる'], '宾语太长省掉时留个「…」');
  assert.deepEqual(pick.knownPos('landlord', [{ pos: 'n' }, { pos: 'v' }, { pos: 'prep' }], new Set(['n'])).map(row => row.pos), ['n', 'prep'], 'landlord 没有动词');
  assert.deepEqual(pick.knownPos('poorly', [{ pos: 'adj' }], new Set(['adj', 'adv'])), [], 'poorly 不拿形容词的意思充数');
  assert.equal(pick.guessPos('synthetic', 'not natural; made from artificial materials', new Set(['n', 'adj']), 'adj'), 'adj');
  assert.equal(pick.japaneseStem('断言する'), '断言'); assert.equal(pick.japaneseStem('強い'), '強');
});

test('名词、动词重音不同的词：读音跟着卡片上的第一个词性', () => {
  const both = ['R IH0 K AO1 R D', 'R EH1 K ER0 D'];
  assert.equal(pick.pronunciation(both, 'n'), 'R EH1 K ER0 D'); assert.equal(pick.pronunciation(both, 'v'), 'R IH0 K AO1 R D');
  assert.equal(pick.pronunciation(['T AH0 M EY1 T OW2', 'T AH0 M AA1 T OW2'], 'n'), 'T AH0 M EY1 T OW2'); assert.equal(pick.pronunciation([], 'n'), '');
});

test('词表的 CSV：引号里的逗号和引号不拆开', () => assert.deepEqual(table('a,"b, ""c""",d\r\ne,f,\n'), [['a', 'b, "c"', 'd'], ['e', 'f', '']]));

test('写出的卡组：一个词一张新卡，带音标、词性、例句和两句各自的作者；没有例句和发音的那几栏空着；两次写出一样的文件', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-word-decks-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const phones = 'R IY1 F AH2 N D', sound = createHash('sha256').update(phones).digest('hex').slice(0, 16) + '.mp3', audio = path.join(folder, 'audio');
  fs.mkdirSync(audio); fs.writeFileSync(path.join(audio, sound), 'mp3');
  const deck = { id: 'sample-zh', name: '示例', lang: 'zh', missing: [], words: [
    { word: 'refund', forms: ['refunds', 'refund'], part: '甲', list: 'TSL', phones, ipa: 'ˈɹiˌfʌnd', definition: 'money <given> back', meanings: [{ pos: 'n', text: '退款' }], example: { en: 'I want refunds.', text: '我要退款。', ids: [[1, 'ann'], [2, 'b&b']] } },
    { word: 'waive', forms: ['waive'], part: '乙', list: 'NGSL', phones: '', ipa: '', definition: '', meanings: [{ pos: 'v', text: '放弃' }], example: null }] };
  const first = writePackage(deck, path.join(folder, 'a.apkg'), audio), second = writePackage(deck, path.join(folder, 'b.apkg'), audio);
  assert.equal(first.sha256, second.sha256); assert.deepEqual([first.words, first.examples, first.sounds], [2, 1, 1]);
  const pack = read(path.join(folder, 'a.apkg'), folder);
  assert.ok(pack, 'MeguLit 读得进');
  const bytes = fs.readFileSync(path.join(folder, 'a.apkg')), size = bytes.readUInt32LE(18), at = 30 + bytes.readUInt16LE(26), file = path.join(folder, 'c.db');
  fs.writeFileSync(file, bytes.subarray(at, at + size));
  const db = new DatabaseSync(file), rows = db.prepare('SELECT flds FROM notes ORDER BY id').all().map(row => row.flds.split('\x1f')), cards = db.prepare('SELECT type, queue, reps, did FROM cards ORDER BY id').all(), decks = Object.values(JSON.parse(db.prepare('SELECT decks FROM col').get().decks));
  db.close();
  assert.deepEqual(rows[0].slice(0, 7), ['refund', `[sound:megulit-${sound}]`, '/ˈɹiˌfʌnd/', '<div><i>n.</i>退款</div>', 'money &lt;given&gt; back', 'I want <b>refunds</b>.', '我要退款。']);
  assert.match(rows[0][7], /sentences\/show\/1">#1<\/a> ann · .*sentences\/show\/2">#2<\/a> b&amp;b · CC BY 2\.0 FR/);
  assert.deepEqual(rows[1], ['waive', '', '', '<div><i>v.</i>放弃</div>', '', '', '', '']);
  assert.ok(cards.every(card => !card.type && !card.queue && !card.reps)); assert.equal(new Set(cards.map(card => card.did)).size, 2);
  assert.deepEqual(decks.map(one => one.name).sort(), ['Default', '示例', '示例::1 甲', '示例::2 乙'].sort());
  const about = decks.find(one => one.name === '示例').desc;
  for (const text of ['CC BY-SA 4.0', 'Not affiliated', 'Browne word lists', 'CMUdict', 'Tatoeba', 'Chinese Open Wordnet', 'LJ Speech']) assert.ok(about.includes(text), text);
});
