// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const templates = require('./source-templates.json');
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
// Only address data is imported. Selectors, scripts, file paths and protocol rules belong to the application.
function parse(input) {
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
  const indexes = unique(input.indexes ?? []).map(entry => {
    fields(entry,['id','hosts','downloads','cover']);
    const base = templates.indexes.find(s=>s.id===entry.id);
    check(base && Array.isArray(entry.hosts) && entry.hosts.length && entry.hosts.length <= 16);
    const site = {...base,hosts:entry.hosts.map(host)};
    if (entry.downloads !== undefined) fields(entry.downloads,Object.keys(base.downloads || {}));
    if (entry.cover !== undefined) check('cover' in base);
    if (base.downloads) site.downloads = Object.fromEntries(Object.keys(base.downloads).map(key=>[key,address(entry.downloads?.[key])]));
    if ('cover' in base) site.cover = address(entry.cover);
    return site;
  });
  const books = unique(input.books ?? []).map(entry => {
    fields(entry,['id','api','images','files','reader','name']);
    if (entry.name !== undefined) check(typeof entry.name === 'string' && entry.name.trim() && entry.name.length <= 100);
    const base = templates.books.find(s=>s.id===entry.id);
    check(base);
    for (const key of ['images','files','reader']) {
      if (entry[key] !== undefined) check(key in base || (key === 'images' && entry.id === 'linovelib'));
    }
    const api = address(entry.api);
    const site = {...base,api,name:entry.name?.trim() || new URL(api).hostname};
    if (entry.id==='linovelib' && entry.images) site.images=host(entry.images);
    for (const key of ['images','files','reader']) if (key in base) site[key]=key==='images'?host(entry[key]):address(entry[key]);
    return site;
  });
  const search = input.search ?? '';
  return { sites, indexes, books, search:search === '' ? '' : address(search) };
}
function read(root) {
  try { return parse(JSON.parse(fs.readFileSync(file(root),'utf8'))); }
  catch { return parse({version:1}); }
}
function save(root, text) {
  check(typeof text==='string' && Buffer.byteLength(text) <= 128*1024);
  try { parse(JSON.parse(text)); } catch { throw Error('HOSTED_FORMAT'); }
  const dest=file(root);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest+'.tmp',text,{mode:0o600});
  fs.renameSync(dest+'.tmp',dest);
  return {saved:true};
}
// The bridge and its workers read the same immutable snapshot on startup.
const current = read(process.env.MEGULIT_ROOT || process.env.TOME_FINAL_ROOT || path.resolve(__dirname,'..'));
module.exports={read,save,parse,current};
