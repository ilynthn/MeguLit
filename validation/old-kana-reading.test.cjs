// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 历史假名的小说（云はれた、答へた、笑つた、用ゐる、思ひ出した）没有注音，或注成别的词（彼は立ち上つた 的 上 注成 かみ）。
   分词器用 SudachiDict Full 20261015 对这些句子的真实输出代替，断言读者看到的注音，不依赖本机的分词组件。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { LocalLearning } = require('../core/learning-native.cjs');
const { createReadingResolver } = require('../core/reading.cjs');
const { exampleSpans } = require('../core/example-ruby.cjs');
const { splitReading } = require('../core/furigana.js');

const V = '動詞,一般,*,*,', AUX = '助動詞,*,*,*,', END = ['。', '。', '補助記号,句点,*,*,*,*'], TA = ['た', 'タ', AUX + '助動詞-タ,終止形-一般'];
const KARE = ['彼', 'カレ', '代名詞,*,*,*,*,*'], WA = ['は', 'ハ', '助詞,係助詞,*,*,*,*'], GA = ['が', 'ガ', '助詞,格助詞,*,*,*,*'], NOUN = '名詞,普通名詞,一般,*,*,*';
const TSU = ['つ', 'ツ', AUX + '五段-ワア行,連体形-一般', 'つう'], WO = ['を', 'ヲ', '助詞,格助詞,*,*,*,*'], SORE = ['それ', 'ソレ', '代名詞,*,*,*,*,*'];
const RETA = [['れ', 'レ', AUX + '助動詞-レル,連用形-一般', 'れる'], TA, END], SOU = ['そう', 'ソウ', '副詞,*,*,*,*,*'];
const ROSE = ['立ち上っ', 'タチノボッ', V + '五段-ラ行,連用形-促音便', '立ち上る'];
const SUDACHI = {
  'そう云はれた。': [SOU, ['云は', 'イハ', V + '文語四段-ハ行,未然形-一般', '云ふ'], ...RETA],
  'そう云われた。': [SOU, ['云わ', 'イワ', V + '五段-ワア行,未然形-一般', '云う'], ...RETA],
  '彼は答へた。': [KARE, WA, ['答へ', 'コタヘ', V + '文語下二段-ハ行,連用形-一般', '答ふ'], TA, END],
  '彼は答えた。': [KARE, WA, ['答え', 'コタエ', V + '下一段-ア行,連用形-一般', '答える'], TA, END],
  '彼は笑つた。': [KARE, WA, ['笑', 'ワライ', NOUN], TSU, TA, END],
  '彼は笑った。': [KARE, WA, ['笑っ', 'ワラッ', V + '五段-ワア行,連用形-促音便', '笑う'], TA, END],
  'それを用ゐる。': [SORE, WO, ['用ゐる', 'モチイル', V + '文語上一段-ワ行,連体形-一般'], END],
  'それを用いる。': [SORE, WO, ['用いる', 'モチイル', V + '上一段-ア行,終止形-一般'], END],
  '思ひ出した。': [['思ひ出', 'オモイデ', NOUN], ['し', 'シ', '動詞,非自立可能,*,*,サ行変格,連用形-一般', 'する'], TA, END],
  '思い出した。': [['思い出し', 'オモイダシ', V + '五段-サ行,連用形-一般', '思い出す'], TA, END],
  '彼は立ち上つた。': [KARE, WA, ['立ち', 'タチ', V + '五段-タ行,連用形-一般', '立つ'], ['上', 'カミ', NOUN], TSU, TA, END],
  '彼は立ち上った。': [KARE, WA, ROSE, TA, END],
  '煙が立ち上った。': [['煙', 'ケムリ', NOUN], GA, ROSE, TA, END],
  '或いは彼だ。': [['或いは', 'アルイワ', '接続詞,*,*,*,*,*'], KARE, ['だ', 'ダ', AUX + '助動詞-ダ,終止形-一般'], END],
 '学校で会った': [['学校', 'ガッコウ', NOUN], ['で', 'デ', '助詞,格助詞,*,*,*,*'], ['会っ', 'アッ', V + '五段-ワア行,連用形-促音便', '会う'], TA],
  '保つために': [['保つ', 'タモツ', V + '五段-タ行,連体形-一般'], ['ため', 'タメ', '名詞,普通名詞,副詞可能,*,*,*'], ['に', 'ニ', '助詞,格助詞,*,*,*,*']]
};
const raw = text => { let at = 0; assert.ok(SUDACHI[text], '没有这一句的分词输出：' + text);
  return SUDACHI[text].map(([surface, reading, grammar, base = surface]) => { const start = at; at += [...surface].length;
    return { surface, reading, base_form: base, normalized: base, grammar: grammar.split(','), pos: grammar.split(',')[0], start, end: at, pitch: [] }; }); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-old-kana-')), words = path.join(dir, 'jmdict.json');
const entry = (spellings, readings, pos, freq_rank) => ({ id: (spellings[0] || pos) + readings[0], spellings, readings, pos: [pos], definitions: ['x'], priority: [], freq_rank });
const VERB = 'Godan verb', ENTRIES = [
  entry(['云う'], ['いう'], VERB), entry(['答える'], ['こたえる'], VERB), entry(['笑う'], ['わらう'], VERB), entry(['用いる'], ['もちいる'], VERB),
  entry(['思い出す'], ['おもいだす'], VERB), entry(['立ち上る'], ['たちのぼる'], VERB), entry(['立ち上がる', '立ち上る'], ['たちあがる'], VERB),
  entry(['保つ'], ['たもつ'], VERB), entry(['彼'], ['かれ'], 'pronoun'), entry(['煙'], ['けむり'], 'noun (common) (futsuumeishi)'), entry(['或いは'], ['あるいは'], 'conjunction'), entry(['出'], ['で'], 'noun (common) (futsuumeishi)', 8), entry([], ['で'], 'particle', 8)];
fs.writeFileSync(words, JSON.stringify(ENTRIES));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

function dictionary() {
  const learning = new LocalLearning(path.join(dir, 'none')); learning.ready = async () => {}; learning.raw = async line => raw(line);
  learning.load = function () {
    if (this.index) return;
    this.index = new Map(); this.byId = new Map(); this.english = new Map();
    for (const e of ENTRIES) { this.byId.set(e.id, e); for (const k of new Set([...e.spellings, ...e.readings])) this.index.set(k, [...(this.index.get(k) || []), e.id]); }
  };
  return learning;
}
async function ruby(text) {
  const learning = dictionary();
  const tokens = createReadingResolver(words).resolve(await learning.tokenize(text));
  const chars = [...text];
  assert.equal(tokens.map(t => t.surface).join(''), text, '原文一个字都不改');
  return exampleSpans(text, tokens, []).map(s => chars.slice(s.start, s.end).join('') + '=' + s.reading).join(' ');
}

test('历史假名的动词注现代读音，只注在汉字上', async () => {
  assert.equal(await ruby('そう云はれた。'), '云=い');
  assert.equal(await ruby('彼は答へた。'), '彼=かれ 答=こた');
  assert.equal(await ruby('彼は笑つた。'), '彼=かれ 笑=わら');
  assert.equal(await ruby('それを用ゐる。'), '用=もち');
  assert.equal(await ruby('思ひ出した。'), '思=おも 出=だ');
});

test('现代写法不受影响：或いは 和 保つため 照旧', async () => {
  assert.equal(await ruby('或いは彼だ。'), '或=ある 彼=かれ');
  assert.equal(await ruby('保つために'), '保=たも');
});

test('立ち上る：人站起来读 たちあがる，烟升起来读 たちのぼる', async () => {
  assert.equal(await ruby('彼は立ち上った。'), '彼=かれ 立=た 上=あが');
  assert.equal(await ruby('彼は立ち上つた。'), '彼=かれ 立=た 上=あが');
  assert.equal(await ruby('煙が立ち上った。'), '煙=けむり 立=た 上=のぼ');
});

test('点助词 で，先给助词的词条，不是同音的名词 出', async () => {
  const found = await dictionary().request('lookup_exact', { text: '学校で会った', start: 2, end: 3 }, 'zh', {});
  assert.notEqual(found.entries[0].spellings?.[0], '出');
  assert.match(String(found.entries[0].pos), /助词|particle/);
});

test('原文是历史假名、读音是现代假名时也能分到每个汉字上', () => {
  const at = (surface, reading) => splitReading(surface, reading).map(p => [...surface].slice(p.start, p.end).join('') + '=' + p.reading).join(' ');
  assert.equal(at('答へる', 'こたえる'), '答=こた');
  assert.equal(at('思ひ出す', 'おもいだす'), '思=おも 出=だ');
  assert.equal(at('食べ物', 'たべもの'), '食=た 物=もの');
});
