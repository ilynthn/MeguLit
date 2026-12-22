// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本地扩展清单：用户数据目录下的 data/site-packs/*.json。应用只内置正版商店入口；其他作品来源由用户自己放进这个目录，
   应用不附带、不下载、不改写这些文件。本模块是读取和校验扩展清单的唯一归属方，source-config.cjs 把它的结果和内置清单合并，
   其他模块只用 source-config.current。

   一份扩展清单只含数据：站名、地址、浏览目录用的路径和选择器、解析用的正则。字段按下面的表逐个校验，表外的字段（脚本、
   本机路径之类）一律拒收。一份文件有任何一处不合格就整份不用，原因记进 problems 并写一行警告；其他文件照常读取。

   {
     "version": 1,
     "name": "清单名",
     "sites":   [{ "id", "name", "group", "hosts" }],                 商店/网站按钮
     "indexes": [{ "id", "hosts", ...站点目录的读法 }],                 能像文件夹一样浏览的站
     "books":   [{ "id", "name", "kind", "api", ... }],               小说、漫画来源
     "rules":   { "<规则名>": { ...后台页面的选择器和正则 } },          indexes 里 driver 为 browser 的站引用
     "search":  "https://...",                                        聚合搜索服务的地址
     "labels":  { "title"|"note"|"entry": { "zh", "en", "ja" } },      界面上称呼这些入口的文字（三种语言都要有）
     "marks":   { "original": [...], "translated": [...] }            名字里表示日文原版 / 中文版的词（release-marks.cjs）
   }
   labels 和 marks 都是纯文字：只能有字母、数字、空格和常见标点，不能有尖括号、双引号、反引号、反斜杠、花括号、等号、& 这类能拼成
   标签或脚本的字符，超长或类型不对同样整份不用。labels 的 title 是游戏库窗口里入口按钮上方的标题，note 是它下面的一行说明，
   entry 是识别出的地址旁边的标记；没给的用界面自己的文字。
   indexes 的 driver 和 id 决定由哪一段读法处理（driver 为 browser 的由应用读，其余的由本机签名组件按 id 读），那段读法要用的字段必须有、
   用不到的字段不能有（site-index.cjs entryFields）。
   books 的 id 应用不认识的照样收下，小说漫画来源列表只列出有读法的（preset-catalog.cjs readable）。 */
const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 512 * 1024, MAX_FILES = 64, MAX_ROWS = 128;
const folder = root => path.join(root, 'data', 'site-packs');

class PackError extends Error {}
function check(condition, where) { if (!condition) throw new PackError(where); }
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);

const text = (max = 200) => (v, where) => { check(typeof v === 'string' && v.length <= max && !/[\x00-\x1f]/.test(v), where); return v; };
const id = (v, where) => { check(typeof v === 'string' && /^[a-z0-9-]{1,64}$/.test(v), where); return v; };
const host = (v, where) => {
  check(typeof v === 'string' && v.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(v), where);
  return v;
};
// https only, no account, port, query or fragment: a pack names places, it cannot smuggle credentials or local files
const address = (v, where) => {
  check(typeof v === 'string' && v.length <= 2048 && URL.canParse(v), where);
  const u = new URL(v);
  check(u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.search && !u.hash, where);
  host(u.hostname, where);
  return v;
};
/* a place on the entry's own site, read against its address where it is used (paths.cjs onSite checks the result again):
   an absolute path in printable ASCII. Nothing a URL parser would read as another host or port ('//', '\\', '@' or ':' right
   after the address when a reader glues the two), no dot segment (also written %2e) and no fragment. A folder root has no
   query and no trailing slash, because readers append to it; a page route may carry a query (?tab=…) and the {id} slot. */
const DOTS = /(?:^|\/)(?:\.|%2e){1,2}(?=\/|$)/i;
const sitePath = ({ query = false, slash = true } = {}) => (v, where) => {
  text(200)(v, where);
  const [route, search] = v.split(/\?(.*)/s);
  check(/^\/(?![/\\])[!-~]*$/.test(v) && !/[\\#]/.test(v) && !DOTS.test(route) && (query || search === undefined) && (slash || !route.endsWith('/')), where);
  return v;
};
const pattern = (v, where) => { text(500)(v, where); try { new RegExp(v); } catch { check(false, where); } return v; };
const flag = (v, where) => { check(typeof v === 'boolean', where); return v; };
const integer = (min, max) => (v, where) => { check(Number.isInteger(v) && v >= min && v <= max, where); return v; };
const oneOf = (...values) => (v, where) => { check(values.includes(v), where); return v; };
const list = (item, max = 32) => (v, where) => {
  check(Array.isArray(v) && v.length && v.length <= max, where);
  return v.map((x, i) => item(x, where + '[' + i + ']'));
};
const map = (value, max = 32) => (v, where) => {
  check(plain(v) && Object.keys(v).length <= max, where);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [text(200)(k, where), value(x, where + '.' + k)]));
};
const shape = (fields, required = []) => (v, where) => {
  check(plain(v), where);
  for (const key of Object.keys(v)) check(Object.hasOwn(fields, key), where + '.' + key);
  for (const key of required) check(v[key] !== undefined, where + '.' + key);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fields[k](x, where + '.' + k)]));
};
/* the words a list shows in the window or matches in names: letters, digits, spaces and plain punctuation only */
const WORDS = /^[\p{L}\p{N}\p{M} \u3000·・、，。,.:：;；!！?？()（）「」『』【】\-–—…'’/／+＋_~～]+$/u;
const words = max => (v, where) => { check(typeof v === 'string' && v.trim() !== '' && v.length <= max && WORDS.test(v), where); return v; };
const languages = max => shape({ zh:words(max), en:words(max), ja:words(max) }, ['zh','en','ja']);
const LABELS = shape({ title:languages(40), note:languages(120), entry:languages(40) });
const MARKS = shape({ original:list(words(16), 16), translated:list(words(16), 16) });
/* the list format's name for the section of Japanese originals: a key of rules.tags, and the tag kind index readers give
   (site-index.cjs turns it into 'original' for everything past the reader) */
const ORIGINAL_TAG = 'raw';
const name = (v, where) => typeof v === 'string' ? text(100)(v, where) : shape({ zh:text(100), en:text(100), ja:text(100) }, ['zh','en','ja'])(v, where);

const SITE = shape({ id, name, group:oneOf('galgame','otome'), hosts:list(host, 16) }, ['id','name','group','hosts']);

const INDEX = shape({
  id, hosts:list(host, 16), root:sitePath({ slash:false }), directories:list(text(200), 64), intervalMs:integer(0, 60000),
  listing:map(text(100), 8),
  search:shape({ route:sitePath(), query:text(100), field:text(100), paths:map(text(200), 32), params:map(text(200), 16) }, ['route','query']),
  signed:map(shape({ route:sitePath(), hosts:list(host, 8) }, ['route','hosts']), 8),
  downloads:map(address, 8), cover:address, driver:oneOf('browser'), rules:text(64),
  overrides:(v, where) => shape(RULE_FIELDS)(v, where), archivePassword:text(100)
}, ['id','hosts']);

const BOOK = shape({
  id, name, kind:oneOf('novel','comic'), language:text(16), languages:list(text(16), 16), format:oneOf('epub'),
  api:address, images:host, files:address, reader:address, redirect:host, sections:list(text(64), 32),
  machine:flag, rendered:flag, classic:flag, category:text(100)
}, ['id','name','kind','api']);

// the page rules a browser-read site uses (site-rules.cjs): selectors, paths, regular expressions and two small groups
/* an entry's overrides replace single rules of the set it names, so they are checked by the same table (no other key) */
const RULE_FIELDS = {
  work:pattern, id:pattern, title:text(500), list:sitePath({ query:true }), detail:sitePath({ query:true }), card:text(500), name:text(500), label:text(500),
  reveal:text(200), redirect:text(100), size:pattern, code:pattern, password:pattern,
  search:shape({ path:sitePath({ query:true }), input:text(500), submit:text(100) }, ['path','input']),
  tags:shape({ [ORIGINAL_TAG]:pattern, translated:pattern })
};
const RULE = shape(RULE_FIELDS, ['work','id','list','detail','card']);

const rows = (item, key) => (v, where) => {
  check(Array.isArray(v) && v.length <= MAX_ROWS, where);
  const out = v.map((x, i) => item(x, where + '[' + i + ']'));
  check(new Set(out.map(x => x.id)).size === out.length, where + ' (' + key + ' 重复)');
  return out;
};
const PACK = shape({
  version:oneOf(1), name:text(100), sites:rows(SITE, 'id'), indexes:rows(INDEX, 'id'), books:rows(BOOK, 'id'),
  rules:map(RULE, 32), search:v => v === '' ? '' : address(v, 'search'), labels:LABELS, marks:MARKS
}, ['version']);

/* one pack: the parsed data, or a PackError naming the first field that is wrong. code: the loaded local signed component
   (site-code.cjs read), whose readers say which fields their index entries need */
function parse(input, code = null) {
  const pack = PACK(input, 'pack');
  for (const [i, site] of (pack.indexes || []).entries()) {
    const { needs, unused } = require('./remote-games/site-index.cjs').entryFields(site, code), where = 'pack.indexes[' + i + '].';
    for (const key of needs) check(site[key] !== undefined, where + key);
    for (const key of unused) check(site[key] === undefined, where + key);
    check(!site.rules || Object.hasOwn(pack.rules || {}, site.rules), where + 'rules');
  }
  // a source with no language never matches a book, so it would be listed and never used
  for (const [i, book] of (pack.books || []).entries()) check(book.language || book.languages, 'pack.books[' + i + '].language');
  return pack;
}

/* every pack in the user's data folder, in file name order; a file that fails is left out whole and named in problems */
function read(root, code = null) {
  const dir = folder(root), packs = [], problems = [];
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes:true }).filter(e => e.isFile() && /\.json$/i.test(e.name)).map(e => e.name).sort(); }
  catch (error) { if (error.code !== 'ENOENT') problems.push({ file:'', error:error.code || 'READ' }); }
  for (const file of names.slice(0, MAX_FILES)) {
    try {
      const size = fs.statSync(path.join(dir, file)).size;
      check(size <= MAX_BYTES, 'size');
      packs.push({ file, ...parse(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8').replace(/^﻿/, '')), code) });
    } catch (error) {
      problems.push({ file, error:error instanceof PackError ? 'FORMAT ' + error.message : error instanceof SyntaxError ? 'JSON' : error.code || 'READ' });
    }
  }
  for (const file of names.slice(MAX_FILES)) problems.push({ file, error:'LIMIT' });
  for (const p of problems) console.warn('[site-packs] ignored ' + (p.file || 'data/site-packs') + ': ' + p.error);
  return { packs, problems };
}

module.exports = { read, parse, folder, ORIGINAL_TAG };
