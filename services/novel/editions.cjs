// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const { createHash } = require('node:crypto');
const { isbnOf, titleParts } = require('./identity.cjs');
const { simplify, chineseScript } = require('./forms.cjs');

const key = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const simplifiedKey = value => key(simplify(value));

function japaneseChinese(a, b) {
  return (a === 'ja' && b === 'zh') || (a === 'zh' && b === 'ja');
}

function languageOf(value) {
  const name = String(value?.language || value?.languages || '').trim().toLowerCase();
  if (/^(?:ja|jpn|japanese|日本語|日文|日语|日語)(?:[-_ ]|$)/i.test(name)) return 'ja';
  if (/^(?:zh|zho|chi|cmn|chinese|中文|简体中文|繁體中文)(?:[-_ ]|$)/i.test(name)) return 'zh';
  if (/^(?:en|eng|english|英文)(?:[-_ ]|$)/i.test(name)) return 'en';
  if (/^(?:ko|kor|korean|한국어|韩文|韓文|韩语|韓国語)(?:[-_ ]|$)/i.test(name)) return 'ko';
  return /^[a-z]{2,3}(?:[-_][a-z]+)?$/.test(name) ? name.split(/[-_]/)[0] : '';
}

/* 配双语用的语言：中文按字形分成简体（zh-Hans）和繁体（zh-Hant），其他语言同 languageOf。
   书目写了地区或字形就照写的（zh-TW、zh-HK、zh-Hant、繁體中文…），没写就看书名、作者和简介的字，
   看不出来的算简体（以前的中文书都按简体配日文）。languages 字段原样不改，旧版程序照旧读成中文 */
function variantOf(value) {
  const language = languageOf(value);
  if (language !== 'zh') return language;
  const name = String(value?.language || value?.languages || '').trim();
  if (/hant|^zh[-_](?:tw|hk|mo)\b|繁/i.test(name)) return 'zh-Hant';
  if (/hans|^zh[-_](?:cn|sg|my)\b|简|簡/i.test(name)) return 'zh-Hans';
  return chineseScript([value?.title, value?.author, value?.intro].filter(Boolean).join('')) === 'Hant' ? 'zh-Hant' : 'zh-Hans';
}

/* 作者栏里写着的译者：「芥川龙之介 著 / 鲁迅 译」「译者：楼适夷」「訳：…」，没有就空 */
function translatorOf(author) {
  const text = String(author || '').normalize('NFKC');
  const found = /(?:译者|譯者|翻译|翻譯|訳者|訳)\s*[:：]?\s*([^\s,，、;；/|]+)/u.exec(text) ||
    /([^\s,，、;；/|]+?)\s*(?:译|譯|訳)(?=$|[\s,，、;；/|])/u.exec(text);
  return found?.[1]?.trim() || '';
}

const digits = '零一二三四五六七八九';
function ordinal(value) {
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value);
  const normalized = value.replace(/〇/g, '零').replace(/[两兩]/g, '二');
  if (!/十|百/u.test(normalized)) return Number([...normalized].map(char => digits.indexOf(char)).join(''));
  let sum = 0, last = 0;
  for (const char of normalized) {
    if (char === '十' || char === '百') { sum += (last || 1) * (char === '十' ? 10 : 100); last = 0; }
    else last = digits.indexOf(char);
  }
  return sum + last;
}

const special = /合本|全集|全\s*[零〇一二三四五六七八九十\d]+\s*[巻卷册冊]|套装|套裝|合订|合訂|合集|総集編|總集編|短編集|短篇集|外伝|外傳|外传|番外|前日譚|後日譚|特別編|特别篇|特別篇|アンソロジー|omnibus|anthology|box\s*set/iu;
const range = /(?:第|vol\.?|(?<=[\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]))\s*\d+\s*[-–〜～~]\s*\d+\s*[巻卷册冊]?$|(?:[巻卷册冊]|vol\.?)\s*\d+\s*[-–〜～~]\s*\d+/iu;

function label(value) {
  const raw = String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  const decoration = raw.replace(/\.(?:epub|pdf|txt)$/iu, '')
    .replace(/(?:\s*[([](?:電子書籍版|電子版|电子版|電子書籍|文庫版|精校版?|校对版|簡體中文版?|简体中文版?|繁體中文版?|繁体中文版?|中文版|日文版|日语版|日本語版|EPUB|PDF)\s*[)\]])+$/iu, '')
    .replace(/\s+(?:简体中文|繁體中文|繁体中文|中文版|日文版|日本語版)$/u, '').trim();
  const series = /^(.+?)(?:系列|シリーズ)\s*[-:]\s*第\s*([零〇一二两兩三四五六七八九十百\d]+(?:\.\d+)?)\s*[巻卷册冊]\s+(.+)$/u.exec(decoration);
  const seriesName = series?.[1].trim() || '';
  const seriesVolume = series ? ordinal(series[2]) : null;
  const title = titleParts(series ? series[3] : decoration).title;
  const compound = special.test(decoration) || range.test(decoration) ||
    /改訂版|改订版|修訂版|修订版|新装版|完全版|増補版|增订版|增補版|特装版|特裝版|豪華版|豪华版|典藏版/u.test(decoration);
  let part = '';
  let base = title;
  const fork = /^(.*?)(?:[ (]+|第)(上|中|下|前|後|后)(?:巻|卷|册|冊|編|篇)?\)?$/u.exec(title) ||
    /^(.*?)(上|中|下|前|後|后)(?:巻|卷|册|冊|編|篇)$/u.exec(title);
  if (fork?.[1].trim()) {
    base = fork[1].trim();
    part = fork[2].replace('后', '後');
  }
  const explicit = /^(.*?)(?:[ (]*(?:第|vol(?:ume)?\.?|[巻卷])\s*([零〇一二两兩三四五六七八九十百\d]+(?:\.\d+)?)\s*[巻卷册冊]?|[ (]*(\d+(?:\.\d+)?|[零〇一二两兩三四五六七八九十百]+)\s*[巻卷册冊])\)?$/iu.exec(base);
  const simple = titleParts(base);
  const numbered = explicit?.[1].trim() ? ordinal(explicit[2] || explicit[3]) : simple.volume != null && simple.volume <= 200 ? simple.volume : null;
  base = explicit?.[1].trim() || (numbered != null ? simple.base : base);
  return { name: base, title, key: key(base), full: key(title), raw: decoration.toLowerCase(),
    volume: numbered ?? seriesVolume, seriesName, seriesVolume, part, compound };
}

const authorKey = value => key(String(value || '').normalize('NFKC').replace(/(?:著|著者|作者|原作)\s*$/u, ''));
// The shared table lacks 維, which already matched across languages in author names.
const translatedAuthorKey = value => simplifiedKey(value.replace(/維/g, '维'));

function aliases(book, title) {
  return [book.originalTitle, book.alternate, ...(book.aliases || [])].filter(Boolean).map(label).filter(alias =>
    alias.key.length > 1 && !alias.compound && (alias.volume == null || alias.volume === title.volume) &&
    (!alias.part || alias.part === title.part)).map(alias => alias.key);
}

function identifiers(value) {
  const text = String(value || '');
  const parsed = [isbnOf(text), ...text.split(/[,;，；、/]+/u).map(isbnOf)];
  return [...new Set(parsed.filter(Boolean))];
}

// Some EPUBs only name their series and volume in the package metadata.
function titleFromChapters(value, chapters) {
  const declared = label(value);
  const series = /^(.*?)(?:シリーズ|系列)$/u.exec(declared.name);
  if (declared.compound || declared.part || declared.volume == null || declared.seriesVolume != null || !series) return null;
  const headings = new Map();
  let chars = 0;
  for (const chapter of chapters()) {
    chars += chapter.chars;
    if (chapter.chars < 1000 || chapter.title.length > 80) continue;
    const heading = label(chapter.title);
    if (!heading.part || heading.compound || heading.volume != null) continue;
    const current = headings.get(heading.full) || { title: heading.title, count: 0, chars: 0 };
    current.count++;
    current.chars += chapter.chars;
    headings.set(heading.full, current);
  }
  const [match] = headings.values();
  return headings.size === 1 && match.count >= 2 && match.chars >= chars * .4
    ? { title: match.title, seriesName: series[1].trim(), seriesVolume: declared.volume } : null;
}

// TXT / EPUB 都可能装连载或出版物。先识别发行版，再去掉书名中的版本标记。
function release(book) {
  if (book.preset?.ncode || book.preset?.source === 'kakuyomu') return 'web';
  const title = String(book.declaredTitle || book.title || '').normalize('NFKC');
  if (/web\s*(?:版|novel|[)\]】])|なろう版|网[络路文]版|網[絡路文]版|小説家になろう|カクヨム版/iu.test(title)) return 'web';
  if (require('../site-code.cjs').reader('books', book.preset?.source)?.print || /文[庫库]|書籍版|书籍版|出版[版物]|MF\s*ブックス/iu.test(title) || book.isbn || book.sourceIsbn) return 'print';
  return '';
}

function compatibleRelease(a, b) {
  const left = release(a), right = release(b);
  if (!left || !right) return true;
  if (left !== right || a.preset?.first !== b.preset?.first) return false;
  if (a.preset?.ncode && b.preset?.ncode) return a.preset.ncode === b.preset.ncode;
  return !((a.preset?.ncode || b.preset?.ncode) && [a, b].some(book => book.preset?.source === 'kakuyomu'));
}

function descriptor(book) {
  const title = label(book.title);
  title.seriesName ||= book.seriesName || '';
  title.seriesVolume ??= book.seriesVolume ?? null;
  title.volume ??= title.seriesVolume;
  const lang = languageOf(book);
  const names = [title.key, ...aliases(book, title)];
  const translatedNames = (lang === 'ja' || lang === 'zh') ? names.map(simplifiedKey) : [];
  return { title, book, lang, subjectId: book.subjectId, position: book.series?.position,
    isbns: identifiers(book.isbn), sourceIsbn: isbnOf(book.sourceIsbn),
    author: authorKey(book.author), names, translatedNames };
}

function sameEdition(a, b) {
  if (!a.title.key || !b.title.key) return false;
  if (a.subjectId && b.subjectId && a.subjectId !== b.subjectId) return false;
  if (a.position != null && b.position != null && a.position !== b.position) return false;
  const exactIsbn = a.isbns.some(isbn => b.isbns.includes(isbn));
  if (a.title.volume !== b.title.volume || a.title.part !== b.title.part) return false;
  if (a.title.seriesVolume != null && b.title.seriesVolume != null && a.title.seriesVolume !== b.title.seriesVolume) return false;
  const translated = japaneseChinese(a.lang, b.lang);
  const seriesKey = translated ? simplifiedKey : key;
  if (a.title.seriesName && b.title.seriesName && seriesKey(a.title.seriesName) !== seriesKey(b.title.seriesName)) return false;
  if (a.title.compound || b.title.compound) return exactIsbn && a.title.raw === b.title.raw;
  if (exactIsbn) return true;
  if (!a.lang || !b.lang) return false;
  if (a.sourceIsbn && b.isbns.includes(a.sourceIsbn) || b.sourceIsbn && a.isbns.includes(b.sourceIsbn)) return true;
  if (!a.author || !b.author || (translated
    ? translatedAuthorKey(a.author) !== translatedAuthorKey(b.author)
    : a.author !== b.author)) return false;
  if (a.lang === b.lang) return a.title.full === b.title.full && !(a.isbns.length && b.isbns.length);
  const left = translated ? a.translatedNames : a.names;
  const right = translated ? b.translatedNames : b.names;
  return left.some(name => right.includes(name));
}

/* 能做双语的语言：任意两种不同的语言都能配成一对（2026-12-17 起不只日中）。加一种语言只改这里和界面的语言名。
   简体和繁体中文算两种语言（2026-12-17），一组里能同时有简体版和繁体版 */
const LANGUAGES = ['ja', 'zh-Hans', 'zh-Hant', 'en', 'ko'];

function pairable(book) {
  return ['txt', 'epub'].includes(book?.format) && LANGUAGES.includes(variantOf(book));
}

function canPair(a, b) {
  return pairable(a) && pairable(b) && variantOf(a) !== variantOf(b);
}

function groups(books, preferences = new Map()) {
  const index = new Map();
  const output = [];
  const manual = new Map();
  for (const book of books) {
    const identity = descriptor(book);
    // 手选的两版只进自己的组，明确取消的那本单列，都不进入自动匹配索引
    if (preferences.has(book.id)) {
      const partner = preferences.get(book.id);
      const group = manual.get(partner) || { entries: [] };
      if (!group.entries.length) output.push(group);
      group.entries.push({ book, identity });
      manual.set(book.id, group);
      /* 多语言组里每本都指向同一个组号，组号本身可能是组里的一本 */
      if (partner !== null) manual.set(partner, group);
      continue;
    }
    /* 网文连载和书籍版章节对不上，不并进同名书的版本里 */
    if (book.format === 'pdf' || book.extension === 'pdf' || book.format === 'web' || book.format === 'comic') {
      output.push({ entries: [{ book, identity }] });
      continue;
    }
    const keys = new Set([...identity.names, ...identity.translatedNames.map(name => '@' + name),
      ...[...identity.isbns, identity.sourceIsbn].filter(Boolean).map(isbn => '#' + isbn)].filter(Boolean));
    const candidates = new Set([...keys].flatMap(value => [...(index.get(value) || [])]));
    const matches = [...candidates].filter(group => group.entries.every(entry =>
      compatibleRelease(book, entry.book) && sameEdition(identity, entry.identity)));
    const group = matches.length === 1 ? matches[0] : { entries: [] };
    if (!group.entries.length) output.push(group);
    group.entries.push({ book, identity });
    for (const value of keys) {
      if (!index.has(value)) index.set(value, new Set());
      index.get(value).add(group);
    }
  }
  return output.map(group => [...group.entries].sort((a, b) => Number(b.identity.lang === 'ja') - Number(a.identity.lang === 'ja'))
    .map(entry => entry.book));
}

function withSharedAliases(books) {
  const titles = books.map(book => book.title);
  const originalTitle = books.find(book => languageOf(book) === 'ja')?.title;
  return books.map(book => ({ ...book, originalTitle: languageOf(book) !== 'ja' ? originalTitle : book.originalTitle,
    aliases: [...new Set([...(book.aliases || []), ...titles])].slice(0, 12) }));
}

function canonicalTitle(book) {
  // 章名推断、原名和别名仅用于识别，展示始终取导入时的题名
  return book.declaredTitle || book.title;
}

function collections(books, metadata) {
  const candidates = new Map();
  for (const book of books) {
    const record = metadata.get(book.id);
    if (book.format === 'pdf' || record?.format === 'pdf') continue;
    const identity = label(record ? canonicalTitle(record) : book.title);
    const author = authorKey(book.author || record?.author);
    if (!author || identity.compound || identity.part) continue;
    const series = record?.series || {};
    const title = series.title || identity.name;
    const volume = series.position ?? identity.volume;
    if (!title || volume == null || !Number.isFinite(volume)) continue;
    const seriesKey = [author, key(title)].join(':');
    if (!candidates.has(seriesKey)) candidates.set(seriesKey, { title, entries: [] });
    candidates.get(seriesKey).entries.push({ id: book.id, volume });
  }
  return [...candidates].flatMap(([identity, value]) => {
    if (new Set(value.entries.map(entry => entry.volume)).size < 2) return [];
    const id = 'collection-' + createHash('sha256').update(identity).digest('hex').slice(0, 16);
    return [{ id, title: value.title, books: value.entries.sort((a, b) => a.volume - b.volume).map(entry => entry.id) }];
  });
}

function attachEditionAliases(books) {
  const mapped = new Map(groups(books).filter(group => group.length > 1).flatMap(group => withSharedAliases(group))
    .map(book => [book.id, book]));
  return books.map(book => mapped.get(book.id) || book);
}

module.exports = { LANGUAGES, groups, languageOf, variantOf, translatorOf, label, canonicalTitle, collections, identifiers, attachEditionAliases, withSharedAliases, titleFromChapters, pairable, canPair, release, compatibleRelease };
