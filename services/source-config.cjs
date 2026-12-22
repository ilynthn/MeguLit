// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 作品来源清单的唯一归属：内置的正版商店（remote-games/stores.json）＋本地扩展清单（site-packs.cjs）＋用户在
   游戏库里导入的本机配置（data/config/reader-sources.json）。各来源的读取代码来自本机签名组件（site-code.cjs，结果在 current.code，
   组件的问题并入 packProblems），扩展清单里入口要带哪些字段也由它的读取器决定。合并结果 current 是所有使用方读的那一份；没有任何扩展清单时，
   只有内置商店、没有可浏览的站、没有小说漫画来源、不配置聚合搜索。 */
const fs = require('node:fs');
const path = require('node:path');
const sitePacks = require('./site-packs.cjs');
const siteCode = require('./site-code.cjs');
const stores = require('./remote-games/stores.json').sites;
const file = root => path.join(root, 'data', 'config', 'reader-sources.json');
function check(condition) { if (!condition) throw Error('HOSTED_FORMAT'); }
function host(value) {
  check(typeof value === 'string' && value.length <= 253 && /^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$/.test(value));
  return value;
}
function address(value) {
  check(typeof value === 'string' && URL.canParse(value));
  const u = new URL(value);
  check(u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.search && !u.hash);
  host(u.hostname);
  return value;
}
function fields(value, allowed) {
  check(value && typeof value === 'object' && !Array.isArray(value));
  check(Object.keys(value).every(key => allowed.includes(key)));
}
const byId = rows => new Map(rows.map(row => [row.id, row]));
/* The local configuration carries addresses only. What an entry is (paths, selectors, which reader handles it) comes from the
   index or book of the same id in an installed pack; an id no pack provides is refused.
   Saving (no problems list) refuses the whole file for any wrong entry. Reading (a problems list) leaves out only what is wrong
   and names it there ('indexes[1]', 'search'), so the rest of the user's file still applies; an index or book whose pack is not
   installed (any more) is left out without a word, it is not wrong. */
function parse(input, templates = current, problems = null) {
  check(input && typeof input === 'object' && !Array.isArray(input) && input.version === 1);
  const skip = (where, run, fallback) => {
    try { return run(); } catch (error) { if (!problems) throw error; problems.push(where); return fallback; }
  };
  for (const key of Object.keys(input)) skip(key, () => check(['version','sites','indexes','books','search'].includes(key)));
  const indexBases = byId(templates.indexes), bookBases = byId(templates.books);
  const each = (key, rows, one, known = () => true) => skip(key, () => {
    check(Array.isArray(rows) && rows.length <= 128);
    const seen = new Set(), out = [];
    for (const [i, entry] of rows.entries()) {
      if (problems && !known(entry?.id)) continue;
      const row = skip(key + '[' + i + ']', () => { check(!seen.has(entry?.id)); return one(entry); }, null);
      if (row) { seen.add(row.id); out.push(row); }
    }
    return out;
  }, []);
  const sites = each('sites', input.sites ?? stores, entry => {
    fields(entry,['id','name','group','hosts']);
    const {id,name,group,hosts}=entry;
    if (typeof name !== 'string') fields(name,['zh','en','ja']);
    check(typeof id === 'string' && /^[a-z0-9-]{1,64}$/.test(id) && ['galgame','otome'].includes(group));
    check(Array.isArray(hosts) && hosts.length && hosts.length <= 16);
    check(typeof name === 'string' || (name && ['zh','en','ja'].every(k=>typeof name[k]==='string')));
    return {id,name,group,hosts:hosts.map(host)};
  });
  const indexes = each('indexes', input.indexes ?? [], entry => {
    fields(entry,['id','hosts','downloads','cover']);
    const base = indexBases.get(entry.id);
    check(base && Array.isArray(entry.hosts) && entry.hosts.length && entry.hosts.length <= 16);
    const site = {...base,hosts:entry.hosts.map(host)};
    if (entry.downloads !== undefined) fields(entry.downloads,Object.keys(base.downloads || {}));
    if (entry.cover !== undefined) check('cover' in base);
    if (base.downloads) site.downloads = Object.fromEntries(Object.keys(base.downloads).map(key=>[key,address(entry.downloads?.[key] ?? base.downloads[key])]));
    if ('cover' in base) site.cover = address(entry.cover ?? base.cover);
    return site;
  }, id => indexBases.has(id));
  const books = each('books', input.books ?? [], entry => {
    fields(entry,['id','api','images','files','reader','name']);
    if (entry.name !== undefined) check(typeof entry.name === 'string' && entry.name.trim() && entry.name.length <= 100);
    const base = bookBases.get(entry.id);
    check(base);
    for (const key of ['files','reader']) if (entry[key] !== undefined) check(key in base);
    const api = address(entry.api);
    const site = {...base,api,name:entry.name?.trim() || new URL(api).hostname};
    if (entry.images !== undefined || 'images' in base) site.images = host(entry.images ?? base.images);
    for (const key of ['files','reader']) if (key in base) site[key] = address(entry[key] ?? base[key]);
    return site;
  }, id => bookBases.has(id));
  const search = skip('search', () => input.search === undefined || input.search === '' ? '' : address(input.search), '');
  return { sites, indexes, books, search };
}
/* built-in stores, then each pack in turn (an id an earlier pack already used is skipped), then the local configuration,
   whose entries replace the pack entries of the same id. labels: each text from the first pack that gives it; marks: the words
   of every pack together. */
function compose({ packs = [], local = null, problems = [], code = null } = {}) {
  const out = { sites:[...stores], indexes:[], books:[], rules:{}, search:'', labels:{}, marks:{ original:[], translated:[] }, packs:packs.map(p => p.file || p.name || ''),
    packProblems:[...problems, ...(code?.problems || [])], configProblems:[], configUnread:false, code };
  const add = (rows, more) => { for (const row of more || []) if (!rows.some(r => r.id === row.id)) rows.push(row); };
  /* a rule name belongs to its pack: two packs may use the same name for different rules, so each is filed under its pack */
  for (const [n, pack] of packs.entries()) {
    const own = name => n + '/' + name;
    add(out.sites, pack.sites); add(out.books, pack.books);
    add(out.indexes, (pack.indexes || []).map(site => site.rules ? { ...site, rules:own(site.rules) } : site));
    for (const [name, rule] of Object.entries(pack.rules || {})) out.rules[own(name)] = rule;
    out.search ||= pack.search || '';
    for (const [key, text] of Object.entries(pack.labels || {})) out.labels[key] ??= text;
    for (const kind of ['original','translated']) for (const word of pack.marks?.[kind] || []) if (!out.marks[kind].includes(word)) out.marks[kind].push(word);
  }
  if (!local) return out;
  /* a wrong entry is left out and named in configProblems (shown in the game library window), the rest of the file still
     applies; a file that is not a version 1 object at all sets configUnread instead (a flag of its own: any name in the list
     could also be a key the user wrote). The file is never rewritten. */
  let mine;
  const configProblems = [];
  try { mine = parse(local, out, configProblems); }
  catch { return { ...out, configUnread:true }; }
  const replace = (rows, more) => [...more, ...rows.filter(r => !more.some(m => m.id === r.id))];
  /* the user's own site list takes the place of the built-in stores only when it is a list the app could use: an empty list they
     wrote on purpose, or one with at least one right entry. A sites field that is not a list, or whose every entry is wrong,
     is named in configProblems and the stores stay. */
  const ownSites = Array.isArray(local.sites) && (!local.sites.length || mine.sites.length > 0);
  return { ...out, sites:ownSites ? replace(out.sites.filter(s => !stores.some(b => b.id === s.id)), mine.sites) : out.sites,
    indexes:replace(out.indexes, mine.indexes), books:replace(out.books, mine.books), search:mine.search || out.search, configProblems };
}
/* options.keys: the signing keys site-code.cjs trusts (tests pass their own). options.code: the components already loaded,
   to read the lists again without running the components' code a second time. */
function read(root, options) {
  const code = options?.code || siteCode.read(root, options), { packs, problems } = sitePacks.read(root, code);
  let local = null, unreadable = false;
  try { local = JSON.parse(fs.readFileSync(file(root),'utf8')); } catch (error) { unreadable = error.code !== 'ENOENT'; }
  const out = compose({ packs, local, problems, code });
  return unreadable ? { ...out, configUnread:true } : out;
}
function save(root, text) {
  check(typeof text==='string' && Buffer.byteLength(text) <= 128*1024);
  /* checked against the lists as they are now and the components this run already loaded: saving runs no component code */
  try { parse(JSON.parse(text), read(root, { code: current.code })); } catch { throw Error('HOSTED_FORMAT'); }
  const dest=file(root);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest+'.tmp',text,{mode:0o600});
  fs.renameSync(dest+'.tmp',dest);
  return {saved:true};
}
// The bridge and its workers read the same immutable snapshot on startup.
let current = read(process.env.MEGULIT_ROOT || process.env.TOME_FINAL_ROOT || path.resolve(__dirname,'..'));
module.exports={read,save,parse,compose,get current(){return current;},set current(value){current=value;}};
