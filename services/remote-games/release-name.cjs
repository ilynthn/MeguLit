// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 资源的文件名或标题读成人看的样子：长文件名要好读，每条结果标出日文原版还是中文版、年份、平台、版本。
   这是唯一一份规则：安装目录名（volumes.title）、在线搜索每条结果（aggregate.cjs、search.cjs）都用它。
   [MAGES.×Nitroplus][20100826]STEINS;GATE[v2002][Windows][KFC特创组×无节操汉化组&V1.1＋修正][20120614][CHS].rar 读成
   { title:'STEINS;GATE', group:'KFC特创组×无节操汉化组', language:'translated', year:2010, platforms:['Windows'], editions:[], version:'v1.1', vndb:'v2002' }。
   方括号【】里的片段都不进作品名（开头那段通常是品牌，后面是标签）；圆括号只拿掉读得出的标签，读不出的留着（多半是别名）。
   读不出来的就不标。keys 是作品名和别名的比较用写法，在线结果按它把同一部作品的各条结果归到一起。 */
/* volumes.cjs uses parse for its title(); this side reads its volume() at call time */
const volume = name => require('./volumes.cjs').volume(name);

/* the method (bracket groups first, each matched against keyword lists, the rest is the title) is Anitomy's
   (github.com/erengy/anitomy, MPL-2.0; THIRD-PARTY.md); the lists are our own */
/* \{original\} \{translated\}: the words the local lists add (release-marks.cjs) */
const marks = require('../release-marks.cjs');
const TRANSLATED = () => marks.pattern(/\{translated\}|汉化|漢化|中文|官中|简中|繁中|简体|簡體|繁体|繁體|简繁|中字|(?:^|[^a-z])(?:chs|cht|chn|zh|zh-hans|zh-hant)(?![a-z])/i);
const ORIGINAL = () => marks.pattern(/\{original\}|日文|日语|日語|日版|(?:^|[^a-z])(?:jp|jpn)(?![a-z])/i);
const PLATFORMS = [
  [/(?:^|[^a-z])(?:windows|win(?:dows)?\s?\d{0,2}|pc)(?![a-z])/i, 'Windows'], [/android|安卓|(?:^|[^a-z])apk(?![a-z])/i, 'Android'],
  [/(?:^|[^a-z])(?:mac\s?os|macos|mac|osx)(?![a-z])/i, 'Mac'], [/(?:^|[^a-z])ios(?![a-z])/i, 'iOS'], [/(?:^|[^a-z])linux(?![a-z])/i, 'Linux'],
  [/(?:^|[^a-z])(?:psv|ps\s?vita|vita)(?![a-z])/i, 'PSV'], [/(?:^|[^a-z])psp(?![a-z])/i, 'PSP'], [/(?:^|[^a-z])(?:ps|playstation)\s?([2-5])(?![a-z\d])/i, m => 'PS' + m[1]],
  [/(?:^|[^a-z])(?:switch|nsw|ns)(?![a-z])/i, 'Switch'], [/(?:^|[^a-z])(?:xbox\s?360|x360)(?![a-z])/i, 'Xbox 360']
];
const EDITIONS = [
  [/初回限定版/, '初回限定版'], [/初回版/, '初回版'], [/通常版/, '通常版'], [/(?<!初回)限定版/, '限定版'], [/豪華版|豪华版/, '豪华版'], [/完全版/, '完全版'],
  [/廉価版/, '廉価版'], [/(?:^|[^a-z])DL版|(?:^|[^a-z])DL(?![a-z])/i, 'DL版'], [/パッケージ版/, 'パッケージ版'], [/体[验験]版|(?:^|[^a-z])trial(?![a-z])/i, '体验版'],
  [/官中|官方中文|官方简|官方繁/, '官中'], [/原版/, '原版'], [/(?:^|[^a-z])HD(?![a-z])/i, 'HD'], [/(?:^|[^a-z\d])4K(?![a-z])/i, '4K'], [/steam/i, 'Steam'], [/(?:^|[^a-z])DMM(?![a-z])/i, 'DMM'], [/dlsite/i, 'DLsite'],
  [/硬盘版|硬碟版/, '硬盘版'], [/免安装/, '免安装版'], [/重制版|重製版|remaster(?:ed)?/i, '重制版'], [/修正版/, '修正版'], [/最终版|最終版|final(?![a-z])/i, '最终版'],
  /* what is in the archive: a disc image to mount, a patch for a game you have, a save with every CG open */
  [/(?:^|[^a-z])(?:iso|mds|mdf|ccd|cue|nrg|cdi|bin\s?\+\s?cue)(?![a-z])/i, '镜像'], [/补丁|補丁|パッチ|(?:^|[^a-z])patch(?![a-z])/i, '补丁'],
  [/全\s?cg\s?(?:存档|存檔|セーブ)|cg\s?(?:存档|存檔)|全cg/i, '全CG存档']
];
const VERSION = /(?:^|[^a-z\d])v(?:er\.?|ersion)?\s?(\d+(?:\.\d+)+[a-z]?)(?![\d.])/i;
/* 翻译的人：「…汉化组」「…小组」「…个人汉化」「…社」（科学社）这类片段 */
const GROUP = /(?:汉化|漢化|字幕|翻译|翻譯)(?:组|組|社)|小组|小組|个人汉化|個人漢化|特创组|(?:组|組|社)$/;
const GROUP_ANYWHERE = /(?:字幕|翻译|翻譯)(?:组|組|社)/;
const TAIL_WORDS = /\s+(\S+?(?:汉化|漢化|字幕|翻译|翻譯)(?:组|組|社)|全\s?cg\s?(?:存档|存檔)|cg\s?(?:存档|存檔)|补丁|補丁|パッチ|patch|(?:初回限定|初回|通常|限定|豪華|豪华|完全|廉価|パッケージ|DL)版)$/i;
const DATE8 = /^(19|20)(\d{2})(0[1-9]|1[0-2])(\d{2})$/, DATE6 = /^(\d{2})(0[1-9]|1[0-2])(\d{2})$/, YEAR = /^(?:19|20)\d{2}$/;
/* 作品名后面不带括号的说明：命运石之门0 汉化免安装版、STEINS;GATE「命运石之门」官方中文版 */
const TAIL = () => marks.pattern(/(?:^|[\s_\-·・]|(?<=[」』】)）]))((?:官方)?(?:简繁|简体|繁体)?(?:中文|汉化|漢化|\{translated\}|\{original\}|日文)?(?:硬盘|硬碟|免安装|完整|绿色)?(?:版|中文)|官中|汉化|漢化|\{translated\}|\{original\}|v(?:er\.?)?\s?\d+(?:\.\d+)+[a-z]?)\s*$/i);
const ALIAS = /[／/|｜]|[（(]|[)）]|「|」|『|』/;
/* a note in brackets that is neither a label nor another name: an index's (files) folders, 認証回避済, 全年龄 */
const NOTE = /^(?:files?|folder|認証回避済|破解版?|免dvd|全年龄|全年齢|r-?18|18\+|新汉化|新漢化)$/i;
/* bare words after the name that say how it is packed, not what it is: STEINS;GATE steam版, … for Windows PC DL版 */
const PACKING = /(?:^|\s)(?:(?:steam|dl|dmm|dlsite|pc|win(?:dows)?)版?|for)$/i;

const fold = text => String(text || '').normalize('NFKC').toLowerCase().replace(/[\s　・·～〜~\-_:：;；!！?？'"`’“”.,，。、+＋&＆*＊☆★♪【】[\]()（）「」『』/／|｜]/g, '');

function features(text, into, { group = true } = {}) {
  let known = false;
  if (TRANSLATED().test(text)) { into.language = 'translated'; known = true; }
  else if (ORIGINAL().test(text)) { into.language ??= 'original'; known = true; }
  for (const [pattern, name] of PLATFORMS) {
    const m = pattern.exec(text);
    if (!m) continue;
    const label = typeof name === 'function' ? name(m) : name;
    if (!into.platforms.includes(label)) into.platforms.push(label);
    known = true;
  }
  for (const [pattern, name] of EDITIONS) if (pattern.test(text)) { if (!into.editions.includes(name)) into.editions.push(name); known = true; }
  const version = VERSION.exec(text);
  if (version) { into.version ??= 'v' + version[1]; known = true; }
  if (group && !into.group) {
    const part = text.split(/[&＆+＋]/).map(s => s.trim()).find(s => GROUP.test(s) && !/^(?:汉化|漢化)?(?:版|硬盘版)?$/.test(s));
    /* a translator named means it is translated */
    if (part) { into.group = part.replace(/(?:汉化|漢化)?(?:硬盘|免安装)?版$/, '').trim() || part; into.language = 'translated'; known = true; }
  }
  return known;
}
/* 2026-12-19 店主：每条结果都要标日文原版或汉化版。有的站条目只有一个作品名，什么标记也没有。
   A name written in Chinese is a Chinese release: no kana, and a function word only Chinese uses or a character Japanese
   does not write (审, 们 …; Japanese writes what Shift_JIS holds, read once from the decoder, a few ms). Anything else
   with no mark is the Japanese original, as the owner put it. */
let jis = null;
function japaneseKanji() {
  if (jis) return jis;
  jis = new Set();
  const decoder = new TextDecoder('shift_jis'), pair = new Uint8Array(2);
  for (let lead = 0x88; lead <= 0xfc; lead++) {
    if (lead > 0x9f && lead < 0xe0) continue;
    for (let trail = 0x40; trail <= 0xfc; trail++) {
      if (trail === 0x7f) continue;
      pair[0] = lead; pair[1] = trail;
      const char = decoder.decode(pair);
      if (char.length === 1 && /\p{Script=Han}/u.test(char)) jis.add(char);
    }
  }
  return jis;
}
function writtenInChinese(title) {
  const text = String(title || '').normalize('NFKC');
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return false;
  const han = [...text].filter(char => /\p{Script=Han}/u.test(char));
  if (han.length < 2) return false;
  return /[的们們这這吗嗎么麼着著]/.test(text) || han.some(char => !japaneseKanji().has(char));
}
function dated(text, into) {
  let m = DATE8.exec(text), year = m && Number(m[1] + m[2]);
  if (!year && (m = DATE6.exec(text))) year = Number(m[1]) >= 80 ? 1900 + Number(m[1]) : 2000 + Number(m[1]);
  if (!year && YEAR.test(text)) year = Number(text);
  if (!year) return false;
  into.year ??= year;
  return true;
}

/* name: a file name or a page title. Returns the parts above; title is never empty (falls back to the stem).
   folder: the folder the file sits in, when known. Some sites cut the first characters off a file name
   (e.g. 命运石之门(STEINS;GATE)/运石之门(STEINS;GATE)(Steam官中).7z); when the folder's title is the file's title
   with one or two characters more in front, the folder's title is the right one. */
function parse(name, { folder, inferLanguage = true } = {}) {
  const out = read(name);
  if (folder) {
    const whole = read(folder), cut = fold(out.title), full = fold(whole.title);
    if (cut.length >= 2 && full.length - cut.length >= 1 && full.length - cut.length <= 2 && full.endsWith(cut))
      Object.assign(out, { title:whole.title, names:whole.names, keys:whole.keys });
  }
  if (!out.language && inferLanguage) out.language = out.names.some(writtenInChinese) ? 'translated' : 'original';
  return out;
}
function read(name) {
  const raw = String(name || '').trim();
  const stem = volume(raw)?.stem || raw.replace(/\.(?:7z|rar|zip|exe|iso|mds|mdf)$/i, '');
  const out = { title:'', group:'', language:null, year:null, platforms:[], editions:[], version:null, vndb:null };
  if (/\.(?:iso|mds|mdf|ccd|cue|nrg|cdi)$/i.test(raw)) out.editions.push('镜像');
  let lead = true;
  /* bracket segments in order; text outside brackets builds the title */
  const title = stem.replace(/\[([^[\]]*)\]|【([^【】]*)】|[(（]([^()（）]*)[)）]|([^[\]【】()（）]+)/g, (whole, square, lenticular, round, text) => {
    if (text != null) { if (text.trim()) lead = false; return text; }
    const inner = (square ?? lenticular ?? round).trim();
    if (/^v\d{1,6}$/i.test(inner)) { out.vndb ??= inner.toLowerCase(); return ' '; }
    if (dated(inner, out)) return ' ';
    if (NOTE.test(inner)) return ' ';
    const known = features(inner, out, { group:!lead });
    if (round != null) return known ? ' ' : whole;
    /* a leading square segment that tells nothing is the brand or a genre ([AVG]); later ones are notes */
    return ' ';
  });
  let clean = title.replace(/\s+/g, ' ').trim();
  for (let m; ((m = TAIL().exec(clean)) && m[1].length < clean.length) || ((m = PACKING.exec(clean)) && m[0].trim().length < clean.length);) {
    features(m[1] ?? m[0], out, { group:false }); clean = clean.slice(0, m.index).trim();
  }
  /* words after the name, outside brackets: 白色相簿2 萌你妹汉化组, 魔女裁判 全CG存档, … 补丁 */
  for (let m; (m = TAIL_WORDS.exec(clean)) && m.index > 0;) {
    if (/(?:汉化|漢化|字幕|翻译|翻譯)(?:组|組|社)$/.test(m[1])) { out.group ||= m[1]; out.language = 'translated'; }
    else features(m[1], out, { group:false });
    clean = clean.slice(0, m.index).trim();
  }
  clean = clean.replace(/^[\s·・/／|｜]+|[\s·・/／|｜&＆+＋]+$/g, '').trim();
  out.title = clean || stem.trim() || raw;
  /* the other names it goes by (命运石之门／Steins;Gate 0); a long line (a site that put a synopsis in the title) gives none */
  const parts = out.title.length <= 60 ? out.title.split(ALIAS).map(part => part.trim()).filter(part => fold(part).length >= 2) : [];
  out.names = [...new Set(parts.length > 1 ? parts : [out.title])];
  out.keys = [...new Set([fold(out.title), ...out.names.map(fold)])].filter(Boolean);
  /* Outside brackets the explicit marker remains useful even when a title alone is not evidence. */
  if (!out.language && (TRANSLATED().test(out.title) || GROUP_ANYWHERE.test(out.title))) out.language = 'translated';
  return out;
}

module.exports = { parse, fold };
