// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 词典里没有的写法（馬鹿々々しい、噂さ、確に、一月ほど、五百米）注成了别的读音，或注成符号名 きごう。
   分词器用 SudachiDict Full 20261015 对这些句子的真实输出代替，词条取自 JMdict，断言读者看到的注音，不依赖本机的分词组件。
   在 611 篇青空文库文本上和书里印的注音对过；每组都带一句不该改的。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { LocalLearning } = require('../core/learning-native.cjs');
const { createReadingResolver } = require('../core/reading.cjs');
const { exampleSpans } = require('../core/example-ruby.cjs');
const { annotations } = require('../web/reader/modules/furigana.js');

/* 词/读音/GRAMMAR 的下标[/辞书形] */
const GRAMMAR = [
  "名詞,普通名詞,形状詞可能,*,*,*",
  "補助記号,一般,*,*,*,*",
  "動詞,非自立可能,*,*,サ行変格,連用形-一般",
  "名詞,普通名詞,サ変可能,*,*,*",
  "助動詞,*,*,*,助動詞-ダ,終止形-一般",
  "補助記号,句点,*,*,*,*",
  "名詞,普通名詞,副詞可能,*,*,*",
  "動詞,一般,*,*,五段-カ行,連用形-イ音便",
  "助動詞,*,*,*,助動詞-タ,終止形-一般",
  "名詞,普通名詞,一般,*,*,*",
  "動詞,一般,*,*,下一段-ア行,連用形-一般",
  "助詞,格助詞,*,*,*,*",
  "動詞,一般,*,*,五段-カ行,終止形-一般",
  "名詞,数詞,*,*,*,*",
  "名詞,普通名詞,助数詞可能,*,*,*",
  "副詞,*,*,*,*,*",
  "動詞,一般,*,*,下一段-バ行,連用形-一般",
  "動詞,一般,*,*,五段-ラ行,終止形-一般",
  "動詞,一般,*,*,下一段-ア行,終止形-一般",
  "接尾辞,名詞的,一般,*,*,*",
  "動詞,非自立可能,*,*,カ行変格,連用形-一般",
  "名詞,固有名詞,地名,一般,*,*",
  "助詞,副助詞,*,*,*,*",
  "助動詞,*,*,*,助動詞-ダ,連体形-一般",
  "動詞,一般,*,*,下一段-ラ行,連用形-一般",
  "代名詞,*,*,*,*,*",
  "助動詞,*,*,*,文語助動詞-ム,終止形-撥音便",
  "動詞,一般,*,*,五段-ワア行,終止形-一般",
  "助詞,係助詞,*,*,*,*",
  "動詞,一般,*,*,五段-ワア行,連用形-促音便",
  "助動詞,*,*,*,助動詞-ダ,連用形-ニ",
  "形状詞,タリ,*,*,*,*",
  "動詞,非自立可能,*,*,上一段-マ行,連用形-一般",
  "接頭辞,*,*,*,*,*",
  "形状詞,一般,*,*,*,*",
  "動詞,非自立可能,*,*,サ行変格,終止形-一般",
  "動詞,一般,*,*,五段-タ行,連用形-促音便",
  "動詞,非自立可能,*,*,五段-ラ行,終止形-一般",
  "動詞,一般,*,*,五段-タ行,終止形-一般",
];
const SUDACHI = {
  "馬鹿々々しい話だ。": "馬鹿/バカ/0 々/キゴウ/1 々/キゴウ/1 しい/シイ/2/する 話/ハナシ/3 だ/ダ/4 。/。/5",
  "毎日々々歩いた。": "毎日/マイニチ/6 々/キゴウ/1 々/キゴウ/1 歩い/アルイ/7/歩く た/タ/8 。/。/5",
  "途々考えた。": "途/ト/9 々/キゴウ/1 考え/カンガエ/10/考える た/タ/8 。/。/5",
  "浮々と歩く。": "浮/ウキ/9 々/キゴウ/1 と/ト/11 歩く/アルク/12 。/。/5",
  "五分々々だ。": "五/ゴ/13 分/フン/14 々/キゴウ/1 々/キゴウ/1 だ/ダ/4 。/。/5",
  "益〻増えた。": "益/マスマス/15 〻/キゴウ/1 増え/フエ/10/増える た/タ/8 。/。/5",
  "三度々々食べた。": "三/サン/13 度/ド/14 々/キゴウ/1 々/キゴウ/1 食べ/タベ/16/食べる た/タ/8 。/。/5",
  "窓々が光る。": "窓/マド/9 々/キゴウ/1 が/ガ/11 光る/ヒカル/17 。/。/5",
  "山々が見える。": "山々/ヤマヤマ/9 が/ガ/11 見える/ミエル/18 。/。/5",
  "噂さを聞いた。": "噂/ウワサ/3 さ/サ/19 を/ヲ/11 聞い/キイ/7/聞く た/タ/8 。/。/5",
  "復た来た。": "復/マタ/15 た/タ/8 来/キ/20/来る た/タ/8 。/。/5",
  "東京に於て開く。": "東京/トウキョウ/21 に/ニ/11 於/於/9 て/テ/22 開く/ヒラク/12 。/。/5",
  "皆な疲れた。": "皆/ミナ/6 な/ナ/23/だ 疲れ/ツカレ/24/疲れる た/タ/8 。/。/5",
  "何んと言う。": "何/ナン/25 ん/ン/26/む と/ト/11 言う/ユウ/27 。/。/5",
  "母は笑った。": "母/ハハ/9 は/ハ/28 笑っ/ワラッ/29/笑う た/タ/8 。/。/5",
  "国に帰る。": "国/クニ/9 に/ニ/11 帰る/カエル/17 。/。/5",
  "大に笑う。": "大/ダイ/0 に/ニ/30/だ 笑う/ワラウ/27 。/。/5",
  "確に見た。": "確/カク/31 に/ニ/11 見/ミ/32/見る た/タ/8 。/。/5",
  "頻に鳴く。": "頻/ヒン/33 に/ニ/11 鳴く/ナク/12 。/。/5",
  "頻": "頻/ヒン/33",
  "直に帰る。": "直/チョク/34 に/ニ/30/だ 帰る/カエル/17 。/。/5",
  "声を大にする。": "声/コエ/9 を/ヲ/11 大/ダイ/0 に/ニ/30/だ する/スル/35 。/。/5",
  "学徒の徒に。": "学徒/ガクト/9 の/ノ/11 徒/ト/9 に/ニ/11 。/。/5",
  "斜に構えた。": "斜/シャ/9 に/ニ/11 構え/カマエ/10/構える た/タ/8 。/。/5",
  "一月ほど経った。": "一/イチ/13 月/ガツ/14 ほど/ホド/22 経っ/タッ/36/経つ た/タ/8 。/。/5",
  "三月前に来た。": "三/サン/13 月/ガツ/14 前/マエ/6 に/ニ/11 来/キ/20/来る た/タ/8 。/。/5",
  "一月や二月で終る。": "一/イチ/13 月/ガツ/14 や/ヤ/22 二/ニ/13 月/ガツ/14 で/デ/11 終る/オワル/37 。/。/5",
  "二月に一度会う。": "二/ニ/13 月/ガツ/14 に/ニ/11 一度/イチド/6 会う/アウ/27 。/。/5",
  "去年の三月前に来た。": "去年/キョネン/6 の/ノ/11 三/サン/13 月/ガツ/14 前/マエ/6 に/ニ/11 来/キ/20/来る た/タ/8 。/。/5",
  "三月も半ばだ。": "三/サン/13 月/ガツ/14 も/モ/28 半ば/ナカバ/6 だ/ダ/4 。/。/5",
  "五百米走る。": "五百/ゴヒャク/13 米/マイ/19 走る/ハシル/17 。/。/5",
  "数米先に立つ。": "数/スウ/13 米/マイ/19 先/サキ/6 に/ニ/11 立つ/タツ/38 。/。/5",
  "一升の米を炊く。": "一/イチ/13 升/ショウ/14 の/ノ/11 米/ベイ/9 を/ヲ/11 炊く/タク/12 。/。/5",
};
/* 写法, 读音, 词性[, 常用词] */
const JMDICT = [
  ["浮き浮き", "ウキウキ うきうき ウッキウキ", ["adverb (fukushi)", "adverb taking the 'to' particle", "noun or participle which takes the aux. verb suru"], 1],
  ["五分五分 ５分５分", "ごぶごぶ", ["noun (common) (futsuumeishi)", "nouns which may take the genitive case particle 'no'"], 1],
  ["益々 益 増々 増す増す 益益 増増", "ますます", ["adverb (fukushi)"], 1],
  ["窓 窗 牖 牕", "まど", ["noun (common) (futsuumeishi)"], 1],
  ["山々 山山", "やまやま", ["adverb (fukushi)", "noun (common) (futsuumeishi)"], 1],
  ["於いて 於て 於", "おいて", ["expressions (phrases, clauses, etc.)"]],
  ["大", "おお", ["prefix"], 1],
  ["大", "だい", ["adjectival nouns or quasi-adjectives (keiyodoshi)", "noun (common) (futsuumeishi)", "noun, used as a suffix", "prefix", "suffix"], 1],
  ["大き 大", "おおき", ["adjectival nouns or quasi-adjectives (keiyodoshi)", "noun (common) (futsuumeishi)", "prefix"]],
  ["大い 大", "おおい", ["archaic/formal form of na-adjective", "prefix"]],
  ["大", "たい", ["prefix"]],
  ["大いに 多いに", "おおいに", ["adverb (fukushi)"], 1],
  ["確か 確 慥か", "たしか", ["adjectival nouns or quasi-adjectives (keiyodoshi)", "adverb (fukushi)"], 1],
  ["確", "かく", ["'taru' adjective", "adverb taking the 'to' particle"]],
  ["頻りに", "しきりに", ["adverb (fukushi)"], 1],
  ["直に", "じかに", ["adverb (fukushi)"], 1],
  ["直に", "じきに", ["adverb (fukushi)"], 1],
  ["直ぐに", "すぐに", ["adverb (fukushi)"], 1],
  ["徒", "と", ["noun (common) (futsuumeishi)"]],
  ["無駄 徒", "むだ ムダ", ["adjectival nouns or quasi-adjectives (keiyodoshi)", "noun (common) (futsuumeishi)"], 1],
  ["只 唯 徒 但 常", "ただ タダ", ["adverb (fukushi)", "conjunction", "noun (common) (futsuumeishi)", "nouns which may take the genitive case particle 'no'"], 1],
  ["徒", "あだ", ["adjectival nouns or quasi-adjectives (keiyodoshi)", "noun (common) (futsuumeishi)"], 1],
  ["徒", "ず", ["noun (common) (futsuumeishi)"]],
  ["徒 徒士 徒歩 歩 歩行", "かち", ["noun (common) (futsuumeishi)"]],
  ["徒 徒ら", "いたずら", ["adjectival nouns or quasi-adjectives (keiyodoshi)"]],
  ["徒に 徒らに", "いたずらに", ["adverb (fukushi)"]],
  ["斜め 斜 傾", "ななめ なのめ", ["adjectival nouns or quasi-adjectives (keiyodoshi)", "noun (common) (futsuumeishi)", "nouns which may take the genitive case particle 'no'"], 1],
  ["斜", "はす しゃ", ["noun (common) (futsuumeishi)", "nouns which may take the genitive case particle 'no'"]],
  ["斜に構える", "しゃにかまえる はすにかまえる ななめにかまえる", ["Ichidan verb", "expressions (phrases, clauses, etc.)"]],
  ["１月 一月", "いちがつ", ["noun (common) (futsuumeishi)"], 1],
  ["一月 ひと月", "ひとつき いちげつ", ["noun (common) (futsuumeishi)"], 1],
  ["２月 二月", "にがつ", ["noun (common) (futsuumeishi)"], 1],
  ["二月 ふた月", "ふたつき", ["noun (common) (futsuumeishi)"]],
  ["３月 三月", "さんがつ", ["noun (common) (futsuumeishi)"], 1],
  ["三月", "みつき", ["noun (common) (futsuumeishi)"]],
  ["一升", "いっしょう", ["noun (common) (futsuumeishi)"]],
  ["一升 ひと升 １ます", "ひとます", ["noun (common) (futsuumeishi)"]],
];
const raw = text => { let at = 0; assert.ok(SUDACHI[text], '没有这一句的分词输出：' + text);
  return SUDACHI[text].split(' ').map(piece => { const [surface, reading, grammar, base = surface] = piece.split('/'), parts = GRAMMAR[grammar].split(','), start = at; at += [...surface].length;
    return { surface, reading, base_form: base, normalized: base, grammar: parts, pos: parts[0], start, end: at, pitch: [] }; }); };
const ENTRIES = JMDICT.map(([spellings, readings, pos, common], id) => ({ id: 'e' + id, spellings: spellings.split(' '), readings: readings.split(' '), pos, definitions: ['x'], priority: common ? ['ichi1'] : [] }));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-written-forms-')), words = path.join(dir, 'jmdict.json');
fs.writeFileSync(words, JSON.stringify(ENTRIES));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
/* reader: 阅读页；example: 文库页的例句，只给定下来的读音 */
async function ruby(text, example = false) {
  const learning = new LocalLearning(path.join(dir, 'none')); learning.ready = async () => {}; learning.raw = async line => raw(line);
  learning.load = function () {
    if (this.index) return;
    this.index = new Map(); this.byId = new Map(); this.english = new Map();
    for (const e of ENTRIES) { this.byId.set(e.id, e); for (const k of new Set([...e.spellings, ...e.readings])) this.index.set(k, [...(this.index.get(k) || []), e.id]); }
  };
  const tokens = await learning.tokenize(text), chars = [...text];
  assert.equal(tokens.map(t => t.surface).join(''), text, '原文一个字都不改');
  const spans = example ? exampleSpans(text, createReadingResolver(words).resolve(tokens), []) : annotations(text, tokens);
  return spans.map(s => chars.slice(s.start, s.end).join('') + '=' + s.reading).join(' ');
}

test("々、〻 重复前面的词，不读成符号名", async () => {
  assert.equal(await ruby("馬鹿々々しい話だ。"), "馬鹿=ばか 々々=ばか 話=はなし");
  assert.equal(await ruby("毎日々々歩いた。"), "毎日=まいにち 々々=まいにち 歩=ある");
  assert.equal(await ruby("途々考えた。"), "途=と 考=かんが");
  assert.equal(await ruby("浮々と歩く。"), "浮々=うきうき 歩=ある");
  assert.equal(await ruby("五分々々だ。"), "五分=ごぶ 々々=ごぶ");
  assert.equal(await ruby("益〻増えた。"), "益〻=ますます 増=ふ");
  assert.equal(await ruby("三度々々食べた。"), "三度=さんど 々々=さんど 食=た");
  assert.equal(await ruby("窓々が光る。"), "窓=まど 々=まど 光=ひか");
  assert.equal(await ruby("山々が見える。"), "山々=やまやま 見=み");
});

test("旧式送假名多写的那一个假名归在词里", async () => {
  assert.equal(await ruby("噂さを聞いた。"), "噂=うわ 聞=き");
  assert.equal(await ruby("復た来た。"), "復=ま 来=き");
  assert.equal(await ruby("東京に於て開く。"), "東京=とうきょう 於=おい 開=ひら");
  assert.equal(await ruby("皆な疲れた。"), "皆=みん 疲=つか");
  assert.equal(await ruby("何んと言う。"), "何=な 言=い");
  assert.equal(await ruby("母は笑った。"), "母=はは 笑=わら");
  assert.equal(await ruby("国に帰る。"), "国=くに 帰=かえ");
});

test("单个汉字加「に」是副词时读训读", async () => {
  assert.equal(await ruby("大に笑う。"), "大=おおい 笑=わら");
  assert.equal(await ruby("確に見た。"), "確=たしか 見=み");
  assert.equal(await ruby("頻に鳴く。"), "頻=しきり 鳴=な");
  assert.equal(await ruby("直に帰る。"), "直=すぐ 帰=かえ");
  assert.equal(await ruby("声を大にする。"), "声=こえ 大=だい");
  assert.equal(await ruby("学徒の徒に。"), "学徒=がくと 徒=と");
  assert.equal(await ruby("斜に構えた。"), "斜=しゃ 構=かま");
});

test("一月、二月明显是月数时读 ひとつき、ふたつき", async () => {
  assert.equal(await ruby("一月ほど経った。"), "一月=ひとつき 経=た");
  assert.equal(await ruby("三月前に来た。"), "三月=みつき 前=まえ 来=き");
  assert.equal(await ruby("一月や二月で終る。"), "一月=ひとつき 二月=ふたつき 終=おわ");
  assert.equal(await ruby("二月に一度会う。"), "二月=ふたつき 一度=いちど 会=あ");
  assert.equal(await ruby("去年の三月前に来た。"), "去年=きょねん 三月=さんがつ 前=まえ 来=き");
  assert.equal(await ruby("三月も半ばだ。"), "三月=さんがつ 半=なか");
});

test("数字后的「米」是米（长度）", async () => {
  assert.equal(await ruby("五百米走る。"), "五百=ごひゃく 米=めーとる 走=はし");
  assert.equal(await ruby("数米先に立つ。"), "数=すう 米=めーとる 先=さき 立=た");
  assert.equal(await ruby("一升の米を炊く。"), "一=いち 升=しょう 米=べい 炊=た");
});

test('文库页的例句用同样的读音', async () => {
  assert.match(await ruby('毎日々々歩いた。', true), /々々=まいにち/);
  assert.match(await ruby('噂さを聞いた。', true), /^噂=うわ/);
  assert.match(await ruby('一月ほど経った。', true), /^一月=ひとつき/);
  assert.match(await ruby('五百米走る。', true), /米=めーとる/);
});
