// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 作品来源清单的唯一归属：内置的正版商店（remote-games/download-sites.json）＋本地扩展清单（site-packs.cjs）＋用户在
   游戏库里导入的本机配置（data/config/reader-sources.json）。各来源的读取代码来自本机签名组件（site-code.cjs，结果在 current.code，
   组件的问题并入 packProblems），扩展清单里入口要带哪些字段也由它的读取器决定。合并结果 current 是所有使用方读的那一份；没有任何扩展清单时，
   只有内置商店、没有可浏览的站、没有小说漫画来源、不配置聚合搜索。 */
const fs = require('node:fs');
const path = require('node:path');
const sitePacks = require('./site-packs.cjs');
const siteCode = require('./site-code.cjs');
const stores = require('./remote-games/download-sites.json').sites;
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
function unique(rows) {
  check(Array.isArray(rows) && rows.length <= 128 && new Set(rows.map(x => x.id)).size === rows.length);
  return rows;
}
const byId = rows => new Map(rows.map(row => [row.id, row]));
/* The local configuration carries addresses only. What an entry is (paths, selectors, which reader handles it) comes from the
   index or book of the same id in an installed pack; an id no pack provides is refused. */
function parse(input, templates = current) {
  fields(input,['version','sites','indexes','books','search']);
  check(input.version === 1);
  const sites = unique(input.sites ?? stores).map(entry => {
    fields(entry,['id','name','group','hosts']);
    const {id,name,group,hosts}=entry;
    if (typeof name !== 'string') fields(name,['zh','en','ja']);
    check(typeof id === 'string' && /^[a-z0-9-]{1,64}$/.test(id) && ['galgame','otome'].includes(group));
    check(Array.isArray(hosts) && hosts.length && hosts.length <= 16);
    check(typeof name === 'string' || (name && ['zh','en','ja'].every(k=>typeof name[k]==='string')));
    return {id,name,group,hosts:hosts.map(host)};
  });
  const indexBases = byId(templates.indexes), bookBases = byId(templates.books);
  const indexes = unique(input.indexes ?? []).map(entry => {
    fields(entry,['id','hosts','downloads','cover']);
    const base = indexBases.get(entry.id);
    check(base && Array.isArray(entry.hosts) && entry.hosts.length && entry.hosts.length <= 16);
    const site = {...base,hosts:entry.hosts.map(host)};
    if (entry.downloads !== undefined) fields(entry.downloads,Object.keys(base.downloads || {}));
    if (entry.cover !== undefined) check('cover' in base);
    if (base.downloads) site.downloads = Object.fromEntries(Object.keys(base.downloads).map(key=>[key,address(entry.downloads?.[key] ?? base.downloads[key])]));
    if ('cover' in base) site.cover = address(entry.cover ?? base.cover);
    return site;
  });
  const books = unique(input.books ?? []).map(entry => {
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
  });
  const search = input.search ?? '';
  return { sites, indexes, books, search:search === '' ? '' : address(search) };
}
/* built-in stores, then each pack in turn (an id an earlier pack already used is skipped), then the local configuration,
   whose entries replace the pack entries of the same id */
function compose({ packs = [], local = null, problems = [], code = null } = {}) {
  const out = { sites:[...stores], indexes:[], books:[], rules:{}, search:'', packs:packs.map(p => p.file || p.name || ''),
    packProblems:[...problems, ...(code?.problems || [])], code };
  const add = (rows, more) => { for (const row of more || []) if (!rows.some(r => r.id === row.id)) rows.push(row); };
  /* a rule name belongs to its pack: two packs may use the same name for different rules, so each is filed under its pack */
  for (const [n, pack] of packs.entries()) {
    const own = name => n + '/' + name;
    add(out.sites, pack.sites); add(out.books, pack.books);
    add(out.indexes, (pack.indexes || []).map(site => site.rules ? { ...site, rules:own(site.rules) } : site));
    for (const [name, rule] of Object.entries(pack.rules || {})) out.rules[own(name)] = rule;
    out.search ||= pack.search || '';
  }
  if (!local) return out;
  let mine;
  // an entry whose pack is not installed (any more) is left out, the rest of the file still applies; the file is not rewritten
  try { mine = parse({...local, indexes:local.indexes?.filter(e => out.indexes.some(s => s.id === e?.id)), books:local.books?.filter(e => out.books.some(s => s.id === e?.id))}, out); }
  catch { return out; }
  const replace = (rows, more) => [...more, ...rows.filter(r => !more.some(m => m.id === r.id))];
  return { ...out, sites:local.sites ? replace(out.sites.filter(s => !stores.some(b => b.id === s.id)), mine.sites) : out.sites,
    indexes:replace(out.indexes, mine.indexes), books:replace(out.books, mine.books), search:mine.search || out.search };
}
/* options.keys: the signing keys site-code.cjs trusts (tests pass their own) */
function read(root, options) {
  const code = siteCode.read(root, options), { packs, problems } = sitePacks.read(root, code);
  let local = null;
  try { local = JSON.parse(fs.readFileSync(file(root),'utf8')); } catch {}
  return compose({ packs, local, problems, code });
}
function save(root, text) {
  check(typeof text==='string' && Buffer.byteLength(text) <= 128*1024);
  try { parse(JSON.parse(text), read(root)); } catch { throw Error('HOSTED_FORMAT'); }
  const dest=file(root);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest+'.tmp',text,{mode:0o600});
  fs.renameSync(dest+'.tmp',dest);
  return {saved:true};
}
// The bridge and its workers read the same immutable snapshot on startup.
let current = read(process.env.MEGULIT_ROOT || process.env.TOME_FINAL_ROOT || path.resolve(__dirname,'..'));
module.exports={read,save,parse,compose,get current(){return current;},set current(value){current=value;}};
