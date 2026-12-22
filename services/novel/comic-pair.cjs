// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 漫画日文原版和汉化版配对：自动找同一作品同一卷的另一个语言版本，或者用用户指定的那本。
   这里只决定「哪两本是一对」；逐页匹配在阅读器里用图像特征做（web/comic-pair-match.js），图片不出本机。 */
const fs = require('node:fs');
const path = require('node:path');
const { similarity } = require('./identity.cjs');
const { simplify } = require('./forms.cjs');
const editions = require('./editions.cjs');

const pairFile = root => path.join(root, 'data', 'novel-comic-pairs.json');
const comicFormats = new Set(['comic', 'pdf']);

/* \{original\} \{translated\}: the words the local lists add (release-marks.cjs) */
const marks = require('../release-marks.cjs');
const zhMark = () => marks.pattern(/\{translated\}|汉化|漢化|中文|中国翻訳|中國翻譯|中国语|中國語|中译|中譯|翻译|翻譯|简体|簡體|繁体|繁體|chinese|\b(?:chs|cht|cn|zh)\b/iu);
const jaMark = () => marks.pattern(/\{original\}|日文|日語|日语|日本語|\bjp\b|\bjpn\b/iu);

function languageOf(record) {
  const declared = editions.languageOf(record);
  if (declared === 'ja' || declared === 'zh') return declared;
  const title = String(record.declaredTitle || record.title || '');
  if (zhMark().test(title)) return 'zh';
  if (jaMark().test(title)) return 'ja';
  return '';
}

const chineseDigits = '零一二三四五六七八九';
function number(text) {
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  let sum = 0, last = 0;
  for (const char of text.replace(/〇/g, '零').replace(/[两兩]/g, '二')) {
    if (char === '十' || char === '百') { sum += (last || 1) * (char === '十' ? 10 : 100); last = 0; }
    else last = chineseDigits.indexOf(char);
  }
  return sum + last;
}

/* 文件名里的书名、卷号、话数：去掉汉化组、扫图组、语言标记等方括号标签 */
function comicTitle(value, { keepName = false, traditional = false } = {}) {
  let text = String(value || '').normalize('NFKC').replace(/\.(?:zip|cbz|rar|cbr|7z|pdf|epub)$/iu, '');
  // 「書名 (3)」的括号是卷号，先留下数字，其余方括号、圆括号里的汉化组、语言、版本标签都去掉
  text = text.replace(/[(（]\s*(\d{1,3})\s*[)）]/gu, ' $1 ').replace(/[[【(（{][^\]】)）}]*[\]】)）}]/gu, ' ').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  let volume = null, chapter = null;
  const unit = '[零〇一二两兩三四五六七八九十百\\d]+(?:\\.\\d+)?';
  const vol = new RegExp(`(?:第\\s*(${unit})\\s*[巻卷册冊集]|(?:vol(?:ume)?\\.?|[巻卷])\\s*(${unit})|\\bv(\\d+)\\b)`, 'iu').exec(text);
  if (vol) { volume = number(vol[1] || vol[2] || vol[3]); text = text.replace(vol[0], ' '); }
  const ch = new RegExp(`(?:第\\s*(${unit})\\s*[話话回章]|(?:ch(?:apter)?\\.?|#)\\s*(\\d+(?:\\.\\d+)?))`, 'iu').exec(text);
  if (ch) { chapter = number(ch[1] || ch[2]); text = text.replace(ch[0], ' '); }
  if (volume == null && chapter == null) {
    const tail = /^(.*?\S)\s*[-–]?\s*(\d{1,3})\s*$/u.exec(text);
    if (tail) { volume = Number(tail[2]); text = tail[1]; }
  }
  text = text.replace(zhMark(), ' ').replace(jaMark(), ' ');
  // 只替换两个汉字词之间的并列助词，保留假名词中的「と」。
  const joined = text.replace(/(\p{Script=Han})と(?=\p{Script=Han})/gu, '$1與');
  const key = simplify(joined).toLowerCase().replace(/の/g, '的').replace(/[^\p{L}\p{N}]/gu, '');
  if (traditional) text = joined;
  return { key, volume, chapter, ...(keepName ? { name: text.trim().replace(/\s+/g, ' ') } : {}) };
}

function readPairs(root) {
  try {
    const value = JSON.parse(fs.readFileSync(pairFile(root), 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

function writePairs(root, pairs) {
  const file = pairFile(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(pairs));
  fs.renameSync(temporary, file);
}

function pageCount(db, id) {
  try {
    const row = db.prepare("SELECT original FROM novels WHERE id=? AND status='active'").get(id);
    const count = JSON.parse(row?.original || '{}').pageCount;
    return Number.isSafeInteger(count) ? count : null;
  } catch { return null; }
}

/* 同一作品同一卷的可能性：书名（含联网资料里的别名）、卷号/话数、页数相近、语言不同 */
function score(self, other) {
  const names = record => [record.title, record.declaredTitle, record.alternate, ...(record.aliases || [])]
    .filter(Boolean).map(comicTitle).filter(item => item.key.length >= 2);
  const mine = names(self.record), theirs = names(other.record);
  let title = 0;
  for (const a of mine) for (const b of theirs) title = Math.max(title, a.key === b.key ? 1 : similarity(a.key, b.key));
  const left = comicTitle(self.record.title), right = comicTitle(other.record.title);
  if (left.volume != null && right.volume != null && left.volume !== right.volume) return 0;
  if (left.chapter != null && right.chapter != null && left.chapter !== right.chapter) return 0;
  if (self.language && other.language && self.language === other.language) return 0;
  let value = title;
  if (self.pages && other.pages) {
    const ratio = Math.min(self.pages, other.pages) / Math.max(self.pages, other.pages);
    if (ratio < .6) return 0;
    value *= .8 + .2 * ratio;
  }
  if (self.language !== other.language && (self.language === 'zh' || other.language === 'zh')) value += .05;
  return Math.min(1, value);
}

function summary(entry, extra = {}) {
  return { id: entry.record.id, title: entry.record.title, format: entry.record.format,
    language: entry.language, pages: entry.pages, hash: entry.record.hash || '',
    // 远程书库（NAS 等）的书：阅读器不会自动整本读取它来匹配
    remote: entry.record.source === 'hosted', ...extra };
}

function entries(db, root) {
  return require('./library.cjs').searchEditionRecords(db, root)
    .filter(record => comicFormats.has(record.format))
    .map(record => ({ record, language: languageOf(record), pages: record.format === 'comic' ? pageCount(db, record.id) : null }));
}

function get(db, root, id) {
  const all = entries(db, root);
  const self = all.find(entry => entry.record.id === id);
  if (!self) throw Error('NOVEL_NOT_FOUND');
  const others = all.filter(entry => entry.record.id !== id);
  const ranked = others.map(entry => ({ entry, score: score(self, entry) })).sort((a, b) => b.score - a.score);
  const saved = readPairs(root)[id];
  let pair = null;
  if (saved && typeof saved === 'object' && 'other' in saved) {
    const chosen = saved.other && others.find(entry => entry.record.id === saved.other);
    if (chosen) pair = summary(chosen, { manual: true });
  } else {
    // 自动配对只认唯一的高分候选；两本分数接近就不猜，让用户自己选
    const [best, second] = ranked;
    if (best && best.score >= .72 && (!second || best.score - second.score >= .1)) pair = summary(best.entry, { manual: false });
  }
  const candidates = ranked.slice(0, 40).map(({ entry, score: value }) => summary(entry, { score: Math.round(value * 100) / 100 }));
  return { self: summary(self), pair, candidates, disabled: !!saved && saved.other === null };
}

function set(db, root, id, other) {
  const all = entries(db, root);
  if (!all.some(entry => entry.record.id === id)) throw Error('NOVEL_NOT_FOUND');
  if (other && (other === id || !all.some(entry => entry.record.id === other))) throw Error('NOVEL_NOT_FOUND');
  const pairs = readPairs(root);
  // 解开两边原来的配对，再写新的；other 为空表示「这本不用对照」（也挡住自动配对）
  for (const book of [id, other].filter(Boolean)) {
    const previous = pairs[book]?.other;
    if (previous && previous !== id && previous !== other && pairs[previous]?.other === book) delete pairs[previous];
  }
  pairs[id] = { other: other || null };
  if (other) pairs[other] = { other: id };
  writePairs(root, pairs);
  return get(db, root, id);
}

function reset(db, root, id) {
  const pairs = readPairs(root);
  const previous = pairs[id]?.other;
  delete pairs[id];
  if (previous && pairs[previous]?.other === id) delete pairs[previous];
  writePairs(root, pairs);
  return get(db, root, id);
}

function dispatch(db, root, request) {
  const id = String(request.id || '');
  if (request.operation === 'set') return set(db, root, id, request.other ? String(request.other) : '');
  if (request.operation === 'auto') return reset(db, root, id);
  return get(db, root, id);
}

module.exports = { dispatch, comicTitle, languageOf, score };
