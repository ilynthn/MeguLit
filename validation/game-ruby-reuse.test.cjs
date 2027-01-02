// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-game-ruby-reuse-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
process.env.MEGULIT_ROOT = root;
process.env.MEGULIT_WORK = root;
const dictionaries = path.join(root, 'runtime', 'dictionaries');
fs.mkdirSync(dictionaries, { recursive: true });
const readings = {
  人: ['じん', 'と', 'ひと', 'にん'],
  方: ['かた', 'ほう'],
  日: ['ひ', 'にち', 'か'],
  上: ['うえ', 'うわ', 'かみ', 'じょう'],
  島: ['しま', 'とう'],
  日本人: ['にほんじん', 'にっぽんじん'],
  出来事: ['できごと'],
  運命: ['うんめい', 'さだめ'],
  焔: ['ほのお', 'ほむら'],
  草: ['くさ', 'そう'],
  十: ['じゅう', 'とお'],
  郎: ['ろう'],
};
fs.writeFileSync(path.join(dictionaries, 'jmdict.json'), JSON.stringify([
  ...Object.entries(readings).map(([spelling, readings], id) => ({ id, spellings: [spelling], readings })),
  { id: 10, spellings: ['方', '何方'], readings: ['かた', 'どなた'], re_restr: [[], ['何方']] },
  { id: 11, spellings: ['上がる'], readings: ['あがる'] },
]));

const { scriptReadings } = require('../core/game-reading.cjs');
const { GameRuby } = require('../core/game-ruby.cjs');
const { LocalLearning } = require('../core/learning-native.cjs');
const { annotations, withGameRuby } = require('../web/reader/modules/furigana.js');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch {}

// Replay the installed SudachiDict Full 20261015 surface/reading pairs.
const rows = [
  ['初めて/ハジメテ 、/、 好き/スキ な/ナ 人/ヒト が/ガ でき/デキ た/タ', [[0, 1, 'はじ'], [4, 5, 'す'], [7, 8, 'ひと']]],
  ['好き/スキ な/ナ 人/ヒト', [[0, 1, 'す'], [3, 4, 'ひと']]],
  ['あの/アノ 人/ヒト', [[2, 3, 'ひと']]],
  ['あの/アノ 方/カタ', [[2, 3, 'かた']]],
  ['その/ソノ 日/ヒ', [[2, 3, 'ひ']]],
  ['机/ツクエ の/ノ 上/ウエ', [[0, 1, 'つくえ'], [2, 3, 'うえ']]],
  ['日本人/ニホンジン', [[0, 3, 'にほんじん']]],
];
const reportedPair = ['人', 'にほんじん'];
const specialRuby = [reportedPair, ['あの人', 'はるき'], ['方', 'どなた'], ['日', 'たんじょうび'], ['上', 'てんじょう']];
const spans = list => list.map(({ start, end, reading }) => [start, end, reading]);

function input(row) {
  let end = 0;
  const tokens = row.split(' ').map(piece => {
    const [surface, reading] = piece.split('/');
    const start = end;
    end += [...surface].length;
    const pos = surface === '、' ? '補助記号' : '名詞';
    return { surface, reading, start, end, base_form: surface, normalized: surface, pos, grammar: [pos] };
  });
  return { text: tokens.map(t => t.surface).join(''), tokens };
}

async function readerRuby(row, game, learned = {}) {
  const { text, tokens } = input(row);
  const learning = new LocalLearning(root);
  learning.ready = async () => {};
  learning.raw = async () => tokens;
  learning.useGameReadings(() => game);
  const resolved = await learning.request('tokenize_text', { text }, 'zh', { names: true });
  return spans(withGameRuby(text, annotations(text, resolved), learned));
}

test('ordinary nouns retain their readings even when script ruby gives the same character a gloss', async t => {
  const script = scriptReadings([null, ...specialRuby.map(pair => [pair])]);
  for (const [row, expected] of rows) {
    const { text } = input(row);
    await t.test(text, async () => assert.deepEqual(await readerRuby(row, { script }), expected));
  }
});

test('a saved ruby gloss cannot leak via the reader overlay or be relearned as a word reading', async () => {
  const config = path.join(root, 'data', 'config');
  const key = 'a'.repeat(64);
  fs.writeFileSync(path.join(config, 'game-ruby.json'), JSON.stringify({ version: 1, works: {
    [key]: Object.fromEntries(specialRuby),
  } }));
  const store = new GameRuby(config);
  const learned = store.learn(key, [reportedPair]);
  assert.deepEqual(await readerRuby('あの/アノ 人/ヒト', { learned }, learned), [[2, 3, 'ひと']]);
  const fresh = new GameRuby(null);
  const seen = fresh.learn(key, specialRuby);
  assert.deepEqual(await readerRuby('その/ソノ 日/ヒ', { learned: seen }, seen), [[2, 3, 'ひ']]);
});

test('current-line glosses, dictionary-attested alternatives and whole words retain game ruby; a gloss on an unlisted word does not', async () => {
  const script = scriptReadings([[reportedPair, ['島', 'シマ'], ['焔', 'ほむら'], ['空港', 'ここ'], ['上がる', 'あがる']]]);
  assert.deepEqual(await readerRuby('人/ヒト たち/タチ', { script, line: [reportedPair] }), [[0, 1, 'にほんじん']]);
  assert.deepEqual(await readerRuby('島/トウ', { script }), [[0, 1, 'しま']]);
  assert.deepEqual(await readerRuby('焔/ホノオ', { script }), [[0, 1, 'ほむら']]);
  assert.deepEqual(await readerRuby('空港/クウコウ', { script }), [[0, 2, 'くうこう']], 'here, written beside airport once');
  assert.deepEqual(await readerRuby('空港/クウコウ', { script, line: [['空港', 'ここ']] }), [[0, 2, 'ここ']]);
  assert.deepEqual(await readerRuby('上がる/ウエガル', { script }), [[0, 1, 'あ']]);
  assert.deepEqual(await readerRuby('島/トウ へ/ヘ', { script: scriptReadings([[['島へ', 'しまへ']]]) }), [[0, 1, 'しま']]);
});

/* 2026-12-23 装甲悪鬼村正（装甲恶鬼村正）: the script stresses 武装 once with ・・ as its ruby; every later 武装 showed two dots for a reading */
test('emphasis dots stay on the line that prints them and never become how a word is read', async () => {
  const dots = ['武装', '・・'], script = scriptReadings([null, [dots]]);
  assert.deepEqual(await readerRuby('武装/ブソウ', { script }), [[0, 2, 'ぶそう']]);
  const learned = new GameRuby(null).learn('b'.repeat(64), [dots]);
  assert.deepEqual(await readerRuby('武装/ブソウ', { learned }, learned), [[0, 2, 'ぶそう']]);
  assert.deepEqual(await readerRuby('武装/ブソウ', { line: [dots] }), [[0, 2, '・・']]);
});

/* 2027-01-01 魔法使いの夜（魔法使之夜）: one line glosses 出来事 as ばらえてぃー; every other 出来事 of the game showed it */
test('a gloss on a compound the dictionary reads otherwise stays on its line', async () => {
  const gloss = ['出来事', 'ばらえてぃー'], script = scriptReadings([null, [gloss], [['運命', 'さだめ']], [['草十郎', 'そうじゅうろう']]]);
  assert.deepEqual(await readerRuby('出来事/デキゴト', { script }), [[0, 3, 'できごと']]);
  const learned = new GameRuby(null).learn('c'.repeat(64), [gloss]);
  assert.deepEqual(await readerRuby('出来事/デキゴト', { learned }, learned), [[0, 3, 'できごと']]);
  assert.deepEqual(await readerRuby('出来事/デキゴト', { script, line: [gloss] }), [[0, 3, 'ばらえてぃー']]);
  assert.deepEqual(await readerRuby('運命/ウンメイ', { script }), [[0, 2, 'さだめ']]);
  assert.deepEqual(await readerRuby('草/クサ 十郎/ジュウロウ', { script }), [[0, 3, 'そうじゅうろう']]);
});

test('a single special gloss in the script does not rename a known character in dialogue or the log', async () => {
  const { text, tokens } = input('「/「 …/… 春希/ハルキ 」/」');
  const learning = new LocalLearning(root);
  learning.ready = async () => {};
  learning.raw = async () => tokens;
  learning.useNames(new Map([['春希', 'はるき']]));
  const line = [['春希', 'もの']], script = scriptReadings([null, line]);
  const read = async game => {
    learning.useGameReadings(() => game);
    const resolved = await learning.request('tokenize_text', { text }, 'zh', { names: true });
    return spans(annotations(text, resolved));
  };
  assert.deepEqual(await read({ script }), [[2, 4, 'はるき']]);
  assert.deepEqual(await read({ script, learned: Object.fromEntries(line) }), [[2, 4, 'はるき']]);
  assert.deepEqual(await read({ script, line }), [[2, 4, 'もの']]);
});

test('script and learned ruby restore a long vowel omitted in a romanized name, never shorten it', async () => {
  const { text, tokens } = input('瑛/エイ 三/サン');
  const learning = new LocalLearning(root);
  learning.ready = async () => {};
  learning.raw = async () => tokens;
  const read = async (known, game) => {
    learning.useNames(new Map([['瑛三', known]]));
    learning.useGameReadings(() => game);
    const resolved = await learning.request('tokenize_text', { text }, 'zh', { names: true });
    return spans(annotations(text, resolved));
  };
  const script = scriptReadings([[['瑛三', 'えいぞう']]]);
  const full = [[0, 2, 'えいぞう']];
  assert.deepEqual(await read('えいぞ', { script }), full);
  assert.deepEqual(await read('えいぞ', { learned: { 瑛三: 'エイゾウ' } }), full);
  assert.deepEqual(await read('えいぞう', { learned: { 瑛三: 'えいぞ' } }), full);
  assert.deepEqual(await read('えいぞ', { script, line: [['瑛三', 'もの']] }), [[0, 2, 'もの']]);
});

test('reader markup shows the explicit gloss only on its own line', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage();
    await page.route('http://reader.test/', route => route.fulfill({ contentType: 'text/html', body:
      '<main style="padding:80px 120px;font-size:32px"><div class="sentence-window"><div class="sentence-text"></div></div></main>' }));
    await page.goto('http://reader.test/');
    const ordinary = input(rows[0][0]);
    const explicit = input('人/ヒト たち/タチ');
    const name = input('春希/はるき');
    name.tokens[0].readingSource = 'name';
    await page.evaluate(({ ordinary, explicit, name }) => {
      const byText = new Map([ordinary, explicit, name].map(({ text, tokens }) =>
        [text, tokens.map(token => ({ ...token, source: 'SudachiDict Full' }))]));
      window.__megulitChinese = { setTranslationVisible() {}, localTokenize: async text => byText.get(text) };
      window.__megulitTranslateRequest = () => {};
    }, { ordinary, explicit, name });
    for (const file of ['game-style.js', 'furigana.js', 'ruby-layout.js', 'gal.js'])
      await page.addScriptTag({ path: path.join(__dirname, '../web/reader/modules', file) });
    const store = new GameRuby(null);
    const key = 'a'.repeat(64);
    const show = (text, pairs) => page.evaluate(async ({ text, pairs, learned }) => {
      const bridge = window.__megulitChinese;
      bridge.galStatus({ hookActive: true, hookSource: text, hookSourceRuby: pairs, hookRubyDict: learned });
      const sentence = document.querySelector('.sentence-text');
      sentence.replaceChildren(...[...text].map(character => {
        const node = document.createElement('span');
        node.className = 'char-token';
        node.textContent = character;
        return node;
      }));
      await bridge.prepareRuby(sentence);
      return [...sentence.querySelectorAll('[data-megulit-reading]')].map(node => node.dataset.megulitReading);
    }, { text, pairs, learned: store.learn(key, pairs) });
    assert.deepEqual(await show(explicit.text, [reportedPair]), ['にほんじん']);
    assert.deepEqual(await show(ordinary.text, []), ['はじ', 'す', 'ひと']);
    assert.deepEqual(await show('春希', [['春希', 'もの']]), ['もの']);
    await show(ordinary.text, []);
    assert.deepEqual(spans(await page.evaluate(() => window.__megulitChinese.rubyAnnotations('春希'))), [[0, 2, 'はるき']]);
  } finally {
    await browser.close();
  }
});
