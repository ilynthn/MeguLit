// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 给词表里的一个词挑词性和释义。释义的文字全部来自词典，这里只决定用哪几条、按什么顺序：
   词表自带的英文解释说的是哪个意思、几本词典是不是都这么写、例句的译文里用没用到。没有就空着，不自己编。 */
const POS = { n: 'n', noun: 'n', v: 'v', verb: 'v', a: 'adj', s: 'adj', adj: 'adj', adjective: 'adj', r: 'adv', adv: 'adv', adverb: 'adv',
  prep: 'prep', preposition: 'prep', conj: 'conj', conjunction: 'conj', pron: 'pron', pronoun: 'pron', det: 'det', determiner: 'det', article: 'det',
  num: 'num', number: 'num', prefix: 'pref', 'n pl': 'n', numeral: 'num', intj: 'int', interjection: 'int', particle: 'part', abbreviation: 'abbr', abbrev: 'abbr', aux: 'v', 'modal verb': 'v' };
const posOf = text => POS[String(text || '').trim().toLowerCase().replace(/[.。]$/, '')] || '';

const STOP = new Set('a an the of to in on for with or and by from as at is are be been being it its that this which who whom something someone one somebody thing things person people used use using very etc esp especially usually often when where you your his her their any some such into not e g ex do doing done make made making have having has'.split(' '));
const stems = text => new Set((String(text || '').toLowerCase().match(/[a-z]+/g) || []).filter(word => word.length > 1 && !STOP.has(word)).map(word => word.replace(/(?:ing|ed|es|s|e|ly)$/, '').slice(0, 6)));
/* 两段英文解释像不像：共有的词根占短的那段多少 */
function overlap(a, b) {
  const one = stems(a), two = stems(b);
  if (!one.size || !two.size) return 0;
  let shared = 0;
  for (const stem of one) if (two.has(stem)) shared++;
  return Math.min(1, shared / Math.min(one.size, two.size, 4));
}

/* 词表的英文解释看得出词性的就加重那个词性 */
function posHint(word, definition) {
  const text = String(definition || '').trim().toLowerCase(), hint = {};
  if (/ly$/.test(word)) hint.adv = 2;
  if (/^(?:to|when you|if you) /.test(text)) hint.v = 2.5;
  else if (/^(?:an?|the|one|someone|somebody|something|person|people|place|state|process|act|action|amount|group|money|area|piece|part|type|kind|sudden|information|document|building|small|large) /.test(text)) hint.n = 2.2;
  else if (/^(?:able|unable|having|relating|related|being|feeling|not|full|very|in a|more|happening|existing) /.test(text)) { hint.adj = 1.8; hint.adv = (hint.adv || 1) * (/^in a/.test(text) ? 1.8 : 1); }
  return hint;
}

const CJK = /[\u3400-\u9fff]/;
/* 词典里的一条中文：去掉括号里的说明，按顿号、分号拆开 */
const splitChinese = text => String(text || '').replace(/（[^）]*）|\([^)]*\)|〔[^〕]*〕|\[[^\]]*\]|【[^】]*】|《[^》]*》/g, '').split(/[，、；;,。/：:]/).map(item => item.trim().replace(/^[.…~～\s]+|[.…~～\s]+$/g, ''))
  .filter(item => CJK.test(item) && !/[A-Za-z\u{20000}-\u{3ffff}]/u.test(item) && [...item].length <= 8);
const chineseStem = text => [...text].length > 2 ? text.replace(/[的地]$/, '') : text;

/* rows：[{pos, gloss, terms:[…], order, weight}]。同一个中文词从几处来就加在一起 */
function chooseChinese(word, definition, rows, { given = '', used = () => 0 } = {}) {
  const hint = posHint(word, definition), groups = new Map();
  for (const row of rows) {
    if (!row.pos) continue;
    const near = definition && row.gloss ? overlap(definition, row.gloss) : 0;
    const sense = row.weight * (1 + 2.8 * near) / (1 + 0.4 * row.order), plain = row.weight * (1 + near) / (1 + 0.4 * row.order);
    const group = groups.get(row.pos) || groups.set(row.pos, new Map()).get(row.pos);
    row.terms.forEach((term, i) => {
      const key = chineseStem(term), old = group.get(key) || { text: term, score: 0, plain: 0, from: new Set() };
      old.score += sense / (1 + 0.15 * i) * (old.from.has(row.source) ? 0.5 : 1);
      /* 选词性时少看英文解释像不像：名词、动词的解释常常用同几个字 */
      old.plain += plain / (1 + 0.15 * i) * (old.from.has(row.source) ? 0.5 : 1);
      old.from.add(row.source);
      if ((row.pos === 'adj' || row.pos === 'adv') === term.length > old.text.length) old.text = term;
      group.set(key, old);
    });
  }
  /* 单字多半只在复合词里用（「佑」「幸」），太长的多半是解释不是译词，都往后放 */
  return rank(groups, { hint, given, used, most: 3, join: '，', stem: chineseStem, fit: (text, pos) => [...text].length === 1 ? (pos === 'v' ? 0.7 : 0.4) : [...text].length > 5 ? 0.5 : 1 });
}

/* 每个词性排好自己的释义，再决定留哪几个词性 */
function rank(groups, { hint, given, used, most, join, stem, fit = () => 1 }) {
  const ranked = [];
  /* 词表说的是前缀（sub、ex），词典里同形的名词就不是它 */
  if (given === 'pref' && !groups.has('pref')) return [];
  /* 「退款」「退款额」算一个意思；日文一个汉字的词（劇）和它开头的词（劇的）不算 */
  const same = (a, b) => { const [short, long] = [stem(a), stem(b)].sort((x, y) => x.length - y.length); return long === short || long.includes(short) && (join === '，' || [...short].length > 1); };
  for (const [pos, group] of groups) {
    const items = [...group.values()].map(item => ({ ...item, raw: item.score, score: item.score * fit(item.text, pos) * (1 + 3 * used(stem(item.text))) * (1 + 0.35 * (item.from.size - 1)) })).sort((a, b) => b.score - a.score || (a.text < b.text ? -1 : 1));
    const kept = [];
    for (const item of items) {
      if (kept.length >= most || item.score < items[0].score * (item.from.size > 1 ? 0.35 : 0.45)) break;
      if (!kept.some(one => same(one.text, item.text))) kept.push(item);
    }
    ranked.push({ pos, text: kept.map(item => item.text).join(join), terms: kept.map(item => item.text), score: items.slice(0, 4).reduce((sum, item, i) => sum + item.score * (item.plain ? item.plain / item.raw : 1) / (i + 1), 0) * (hint[pos] || 1) * (pos === given ? 6 : 1) });
  }
  ranked.sort((a, b) => b.score - a.score || (a.pos < b.pos ? -1 : 1));
  return ranked.filter((item, i) => i < 2 && item.score >= ranked[0].score * (given ? 0.12 : 0.4));
}

const TAGS = { 名: 'n', U: 'n', C: 'n', 固: 'n', 動: 'v', 自: 'v', 他: 'v', 形: 'adj', 副: 'adv', 前: 'prep', 接: 'conj', 代: 'pron', 間: 'int', 助: 'v', 冠: 'det' };
/* EJDict 的一行：「《他》【発音】訳 / 《C》…」。没写词性的接着前一条 */
function readJapanese(line) {
  const rows = [], places = new Map();
  let pos = '';
  line.split(' / ').forEach(part => {
    const tag = [...part.matchAll(/《([^》]+)》/g)].map(found => TAGS[found[1]]).find(Boolean);
    if (tag) pos = tag;
    const rare = /《(?:[^》]*(?:古|まれ|俗|差別)[^》]*)》/.test(part), key = /『[^』]*[\u3040-\u9fff][^』]*』/.test(part.replace(/《[^》]*》/g, ''));
    let text = part.replace(/[(（][^()（）]*《[^()（）]*[)）]/g, '').replace(/〈([^〉]*)〉/g, '($1)').replace(/《[^》]*》|【[^】]*】|〔[^〕]*〕|\{[^}]*\}/g, '').replace(/[『』]/g, '').replace(/\([^()]*[A-Za-z][^()]*\)/g, '').trim();
    if (!/[\u3040-\u9fff]/.test(text) || /の(?:過去|複数|現在分詞|三人称|短縮|変形|略)|^=/.test(text)) return;
    const pieces = [];
    let depth = 0, piece = '';
    for (const mark of text) {
      if (mark === '(' || mark === '（') depth++;
      if (mark === ')' || mark === '）') depth = Math.max(0, depth - 1);
      if (!depth && /[,;，、；]/.test(mark)) { pieces.push(piece); piece = ''; } else piece += mark;
    }
    pieces.push(piece);
    const terms = pieces.map(item => item.trim().replace(/^[\s:：]+/, '')).filter(item => /[\u3040-\u9fff]/.test(item) && !/[A-Za-z]{2}/.test(item))
      .map(item => [...item].length > 16 ? item.replace(/[(（][^()（）]*[)）]/g, '').trim() : item).map(item => /^[をにのへが][^\s]/.test(item) ? '…' + item : item).filter(item => item && [...item].length <= 22);
    if (!terms.length || !pos) return;
    /* 先后按各自的词性数；词性本身排得靠后的稍微往后放 */
    if (!places.has(pos)) places.set(pos, places.size * 0.8);
    const order = places.get(pos);
    places.set(pos, order + 1);
    rows.push({ pos, terms, order, weight: (key ? 1.6 : 1) * (rare ? 0.3 : 1), source: 'ejdict' });
  });
  return rows;
}
/* 「断言する」「たくましい」在译文里会变形，只拿不变的那一截去找 */
const japaneseStem = text => {
  const plain = text.replace(/[(（][^()（）]*[)）]/g, '').replace(/^[…を]+|…/g, '');
  const cut = plain.replace(/(?:する|させる|される|である|的な|的に|な|に|の|と)$/, '').replace(/(?<=[\u4e00-\u9fff][\u3040-\u309f]?)[\u3040-\u309f]$/, '');
  return [...cut].length > 1 || CJK.test(cut) ? cut : plain;
};
function chooseJapanese(word, definition, rows, { given = '', used = () => 0, known = new Set(), translated = [] } = {}) {
  const hint = posHint(word, definition), groups = new Map();
  for (const row of rows) {
    const group = groups.get(row.pos) || groups.set(row.pos, new Map()).get(row.pos);
    row.terms.forEach((term, i) => {
      const plain = term.replace(/[(（][^()（）]*[)）]/g, ''), agreed = [...known].some(text => plain.includes(text) && text.length > 1 || plain === text);
      const key = japaneseStem(term), score = row.weight / (1 + 0.3 * row.order) / (1 + 0.2 * i) * (agreed ? 1.7 : 1), old = group.get(key);
      if (old) { old.score += score * 0.5; old.from.add(row.source); } else group.set(key, { text: term, score, from: new Set([row.source]) });
    });
  }
  const ranked = rank(groups, { hint, given, used, most: 3, join: '、', stem: japaneseStem });
  if (!translated.length || !given) return ranked;
  /* 词表作者自己给了日文：那个词性就用作者的。有的把名词和动词写在一起（「移植；移植する」），只留对得上词性的 */
  const verb = text => /[うくぐすつぬぶむる]$/.test(text), fitting = translated.filter(text => given === 'n' ? !verb(text) : given === 'v' ? verb(text) : given === 'adj' ? /[いなのたるぬ]$|的$/.test(text) : true), own = fitting.length ? fitting : translated;
  return [{ pos: given, text: own.join('、'), terms: own, score: 9 }, ...ranked.filter(item => item.pos !== given).slice(0, 1)];
}

/* 名词、动词重音不同的词（refund、record）：两个读音都有时，名词重音在前，动词在后 */
function pronunciation(list, pos) {
  if (list.length < 2) return list[0] || '';
  const first = list.find(phones => /^[^\d]*1/.test(phones)), later = list.find(phones => /^[^\d]*[02][^1]*1/.test(phones));
  if (first && later && list.every(phones => (phones.match(/\d/g) || []).length === 2)) return pos === 'v' ? later : first;
  return list[0];
}
/* 维基词典偶尔把名词标成动词（landlord）：WordNet 收了这个词，却没有这个词性，就不用。介词、代词这些 WordNet 不收，照旧 */
function knownPos(word, rows, kinds) {
  const known = kinds.size ? rows.filter(row => !['n', 'v', 'adj', 'adv'].includes(row.pos) || kinds.has(row.pos)) : rows;
  /* poorly 是副词，词典的中文那边却只有形容词「患病的」：那不是词表要教的词 */
  return /ly$/.test(word) && kinds.has('adv') && !known.some(row => row.pos === 'adv') ? [] : known;
}
/* CC-CEDICT 不写词性：词尾看不出来时，先信词表，再信英文解释，最后当名词 */
const guessPos = (word, definition, kinds, given) => kinds.has(given) ? given : Object.entries(posHint(word, definition)).sort((a, b) => b[1] - a[1]).map(([pos]) => pos).find(pos => pos !== 'v' && kinds.has(pos)) || ['n', 'adj', 'adv'].find(pos => kinds.has(pos));
module.exports = { knownPos, guessPos, posOf, posHint, overlap, splitChinese, chooseChinese, readJapanese, chooseJapanese, japaneseStem, chineseStem, pronunciation };
