// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 能像文件夹一样浏览的入口（作品来源清单 indexes）。这里只认地址、限速，再交给读取器：driver 为 browser 的按清单里的页面规则
   读（site-rules.cjs），其余的读法由本机签名组件提供（site-code.cjs reader('indexes', id)），没装组件的入口打不开。 */
const sites = require('../source-config.cjs').current.indexes;
const { setTimeout: delay } = require('node:timers/promises');
const { remotePath } = require('./paths.cjs');
const { error, client } = require('../remote-connections.cjs');
const siteCode = require('../site-code.cjs');

function resolve(address) {
  const url = new URL(address);
  const site = sites.find(s => s.hosts.includes(url.hostname));
  if (!site || url.protocol !== 'https:' || url.port || url.search || url.hash || url.username || url.password) throw error('ADDRESS');
  url.hostname = site.hosts[0];
  /* a site read through the built-in browser (site-rules.cjs) is connected at its root */
  if (site.driver === 'browser') {
    if (url.pathname.replace(/\/$/,'')) throw error('ADDRESS');
    return { site, base:'', root:url.origin };
  }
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
  return { site, base, root:url.origin+site.root };
}

const next = new Map();
async function throttle(site,signal) {
  const at=Math.max(Date.now(),next.get(site.id)||0);
  if (at-Date.now()>15000) throw error('LIMIT');
  next.set(site.id,at+site.intervalMs);
  if (at>Date.now()) await delay(at-Date.now(),null,{signal});
  signal?.throwIfAborted();
}
function open(config,signal,httpFile,transport) {
  const {site,base,root}=resolve(config.address);
  if (site.driver==='browser') return require('./site-rules.cjs').open({site,root,browser:config.browser,signal});
  const reader=siteCode.reader('indexes',site.id);
  if (!reader?.open) throw error('ADDRESS');
  const network=address=>transport || client({address,auth:'none',protocol:'site-index',publicOnly:true},s=>throttle(site,s||signal));
  const get=async (url,accept='text/html')=>(await network(root).request(url,{signal,accept})).bytes.toString('utf8');
  return reader.open({site,base,root,get,network,httpFile,signal});
}
module.exports={open,resolve};
