// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 能像文件夹一样浏览的入口（作品来源清单 indexes）。这里只认地址、限速，再交给读取器：driver 为 browser 的按清单里的页面规则
   读（site-rules.cjs），其余的读法由本机签名组件提供（site-code.cjs reader('indexes', id)），没装组件的入口打不开。 */
const { setTimeout: delay } = require('node:timers/promises');
const { remotePath, onSite } = require('./paths.cjs');
const { error, client } = require('../remote-connections.cjs');
const siteCode = require('../site-code.cjs');

/* the fields the reader of an index entry reads from it: site-packs.cjs refuses an entry that lacks a field its reader needs or
   carries one its reader does not use. A browser-driven entry is read by site-rules.cjs; the others by the reader the local
   signed component gives for the id (its `fields`); an entry no reader takes only may not carry the browser fields. */
const BROWSER = ['rules','overrides','archivePassword'];
function entryFields(site, code) {
  if (site.driver === 'browser') return { needs:['rules'], unused:['root','directories','listing','search','signed','downloads','cover'] };
  return code?.registry?.indexes.get(site.id)?.fields || { needs:[], unused:BROWSER };
}

function resolve(address) {
  const url = new URL(address);
  const site = require('../source-config.cjs').current.indexes.find(s => s.hosts.includes(url.hostname));
  if (!site || url.protocol !== 'https:' || url.port || url.search || url.hash || url.username || url.password) throw error('ADDRESS');
  url.hostname = site.hosts[0];
  /* a site read through the built-in browser (site-rules.cjs) is connected at its root */
  if (site.driver === 'browser') {
    if (url.pathname.replace(/\/$/,'')) throw error('ADDRESS');
    return { site, base:'', root:url.origin };
  }
  /* the folder root, read against the site's address: exactly that path on that origin */
  const top = onSite(url.origin, site.root);
  if (top.pathname !== site.root || top.search) throw error('ADDRESS');
  let base = '';
  try {
    const path = url.pathname.replace(/\/$/,'') || site.root;
    if (path !== site.root && !path.startsWith(site.root+'/')) throw error('ADDRESS');
    base = path.slice(site.root.length+1).split('/').map(p=> {
      const segment=decodeURIComponent(p);
      if (segment.includes('/')) throw error('ADDRESS');
      return segment;
    }).join('/');
    if (base) remotePath('/'+base);
  } catch { throw error('ADDRESS'); }
  // a reader may say which sub-paths it reads (reader.base); otherwise a sub-path must lie in one of the index's directories
  const reader=siteCode.reader('indexes',site.id);
  if (base && (reader?.base ? !reader.base(base) : !site.directories?.some(d=>d===base || base.startsWith(d+'/') || d.startsWith(base+'/')))) throw error('ADDRESS');
  return { site, base, root:top.origin+top.pathname };
}

const next = new Map();
async function throttle(site,signal) {
  const at=Math.max(Date.now(),next.get(site.id)||0);
  if (at-Date.now()>15000) throw error('LIMIT');
  next.set(site.id,at+site.intervalMs);
  if (at>Date.now()) await delay(at-Date.now(),null,{signal});
  signal?.throwIfAborted();
}
/* rows the readers tag with the list format's section name for Japanese originals carry kind 'original' from here on */
const { ORIGINAL_TAG } = require('../site-packs.cjs');
const tagged = row => row?.tags?.some(t => t.kind === ORIGINAL_TAG) ? { ...row, tags:row.tags.map(t => t.kind === ORIGINAL_TAG ? { ...t, kind:'original' } : t) } : row;
function named(source) {
  const out = Object.create(source);
  for (const key of ['list','search']) if (typeof source[key] === 'function')
    out[key] = async function* (...args) { for await (const row of source[key](...args)) yield tagged(row); };
  return out;
}
function open(config,signal,httpFile,transport) {
  const {site,base,root}=resolve(config.address);
  if (site.driver==='browser') return named(require('./site-rules.cjs').open({site,root,browser:config.browser,signal}));
  const reader=siteCode.reader('indexes',site.id);
  if (!reader?.open) throw error('ADDRESS');
  const network=address=>transport || client({address,auth:'none',protocol:'site-index',publicOnly:true},s=>throttle(site,s||signal));
  const get=async (url,accept='text/html')=>(await network(root).request(url,{signal,accept})).bytes.toString('utf8');
  return named(reader.open({site,base,root,get,network,httpFile,signal}));
}
module.exports={open,resolve,entryFields,BROWSER};
