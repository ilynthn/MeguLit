// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { setTimeout: delay } = require('node:timers/promises');
const { entry, remotePath, relativeURL, onSite } = require('./paths.cjs');
const { error, client, refusal } = require('../remote-connections.cjs');

/* what the reader open() picks for an index entry reads from it: site-packs.cjs refuses an entry that lacks a field its reader
   needs or carries one its reader does not use */
const BROWSER = ['rules','overrides','archivePassword'];
function entryFields(site) {
  if (site.driver === 'browser') return { needs:['rules'], unused:['root','directories','listing','search','signed','downloads','cover'] };
  if (site.id === 'moyu') return { needs:['root','listing','search','downloads'], unused:[...BROWSER,'directories','signed'] };
  return { needs:['root','directories','listing','downloads'], unused:[...BROWSER,'cover'] };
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
  if (site.id==='moyu') {
    if (base && !/^\d{1,10}$/.test(base)) throw error('ADDRESS');
  } else if (base && !site.directories.some(d=>d===base || base.startsWith(d+'/') || d.startsWith(base+'/'))) throw error('ADDRESS');
  return { site, base, root:top.origin+top.pathname };
}

// Decode only the public JSON records embedded in SSR HTML. The link list itself is paged client-side.
function records(html,field) {
  const chunks=[];
  for (const m of html.matchAll(/<script[^>]*>self\.__next_f\.push\((\[1,.*?\])\)<\/script>/gs)) {
    try { chunks.push(JSON.parse(m[1])[1]); } catch {}
  }
  let rows, slug;
  for (const line of chunks.join('').split('\n')) {
    if (!line.includes('"'+field+'":')) continue;
    try {
      JSON.parse(line.slice(line.indexOf(':')+1),(key,value)=>{
        if (value && Array.isArray(value[field])) { rows=value[field]; slug=value.slug; }
        return value;
      });
    } catch {}
  }
  if (!rows) throw error('FORMAT');
  return { rows,slug };
}
/* The site's own name for each section is the link text of that directory on its root page (shinnku: 前win汉化, 新win汉化, 生肉硬盘集合…).
   A row carries that name as its tag, and the name says whether the section is raw (生肉) or translated (汉化). A section the page
   does not name has no tag: nothing is inferred from file names here. Names are read once an hour per site. */
const sectionNames = new Map();
const kindOf = text => /生肉/.test(text) ? 'raw' : /[汉漢]化|熟肉/.test(text) ? 'translated' : null;
function sections(html,site) {
  const names=new Map();
  for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (!m[1].startsWith(site.root+'/')) continue;
    let dir;
    try { dir=decodeURIComponent(m[1].slice(site.root.length+1)); } catch { continue; }
    const text=m[2].replace(/<!--[\s\S]*?-->/g,'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
    if (site.directories.includes(dir) && text && text.length<=40) names.set(dir,text);
  }
  return names;
}
function sectionTags(names,full) {
  const dir=[...names.keys()].filter(d=>full===d || full.startsWith(d+'/')).sort((a,b)=>b.length-a.length)[0];
  if (!dir) return [];
  const text=names.get(dir),kind=kindOf(text);
  return kind ? [{kind},{text}] : [{text}];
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
  const absolute=key=>[base,remotePath(key).slice(1)].filter(Boolean).join('/');
  /* a link is under a download address when it is on that address's own host and inside its folder: comparing the two as text
     also let https://files.example.evil.test/ pass for https://files.example, and /public for /pub */
  const under=(url,address)=>{const at=new URL(address),dir=at.pathname.endsWith('/')?at.pathname:at.pathname+'/';return url.origin===at.origin&&url.pathname.startsWith(dir);};
  const urlFor=key=>relativeURL(root,'/'+absolute(key)).href;
  const network=address=>transport || client({address,auth:'none',protocol:'site-index',publicOnly:true},s=>throttle(site,s||signal));
  const get=async (url,accept='text/html')=>(await network(root).request(url,{signal,accept})).bytes.toString('utf8');
  // The site's own signing route answers with a redirect to a presigned storage link (shinnku: Backblaze B2, valid 4 hours).
  async function signedLink(rule,key,name,s) {
    const res=await network(root).stream(onSite(root,rule.route+key.split('/').map(encodeURIComponent).join('/')).href,{credentials:false,follow:false,signal:s});
    res.body.destroy();
    if (![301,302,303,307,308].includes(res.status)) throw error(res.ok?'FORMAT':refusal(res.status,true));
    let url;
    try { url=new URL(res.headers.get('location')); } catch { throw error('FORMAT'); }
    if (url.protocol!=='https:' || url.username || url.password || url.hash || !url.searchParams.has('X-Amz-Signature') ||
        !rule.hosts.some(h=>url.hostname===h || url.hostname.endsWith('.'+h)) || decodeURIComponent(url.pathname.split('/').pop())!==name) throw error('FORMAT');
    return url.href;
  }
  if (site.id==='moyu') return require('./moyu.cjs').open({site,base,root,get,network,httpFile,signal});
  const named=html=>{ const names=sections(html,site); sectionNames.set(root,{at:Date.now(),names}); return names; };
  const names=async()=>{ const hit=sectionNames.get(root); return hit && Date.now()-hit.at<3600000 ? hit.names : named(await get(root)); };
  const item=(key,name,dir,info,names)=>{
    const row=entry(key,name,dir,info?.file_size,info?.upload_timestamp,info?.upload_timestamp);
    return row && {...row,tags:sectionTags(names,absolute(row.path))};
  };
  /* an entry with no search of its own is searched folder by folder (providers.cjs browse), like any listing without an index */
  return {
    site:site.id, urlFor, singleFile:true,
    async *list(key) {
      const dir=absolute(key), prefix=dir?dir+'/':'';
      const children=site.directories.filter(d=>d.startsWith(prefix));
      if (children.length) {
        const html=await get(root), seen=new Set(), sectioned=named(html);
        for (const d of children) {
          if (!html.includes('href="'+site.root+'/'+d+'"')) continue;
          const name=d.slice(prefix.length).split('/')[0];
          if (!seen.has(name)) yield item(key,name,true,null,sectioned);
          seen.add(name);
        }
        if (!seen.size) throw error('FORMAT');
        return;
      }
      if (!site.directories.some(d=>dir===d || dir.startsWith(d+'/'))) throw error('PATH');
      const {rows,slug}=records(await get(urlFor(key)),site.listing.field), sectioned=await names();
      if (!Array.isArray(slug) || slug.join('/')!==dir) throw error('FORMAT');
      for (const row of rows) {
        if (![site.listing.folder,site.listing.file].includes(row?.type)) continue;
        const value=item(key,row.name,row.type===site.listing.folder,row.info,sectioned);
        if (value) yield value;
      }
    },
    ...site.search && { async *search(parent,query) {
      const rule=site.search,url=onSite(root,rule.route);
      url.searchParams.set(rule.query,query);
      const folder=absolute(parent), prefix=folder?folder+'/':'', sectioned=await names();
      for (const row of records(await get(url.href),rule.field).rows) {
        const p=row?.info?.file_path;
        if (typeof p!=='string') continue;
        const mapping=Object.entries(rule.paths).find(([from])=>p.startsWith(from));
        if (!mapping) continue;
        const full=mapping[1]+p.slice(mapping[0].length);
        if (!full.startsWith(prefix) || !site.directories.some(d=>full.startsWith(d+'/'))) continue;
        const key='/'+full.slice(base?base.length+1:0);
        try { remotePath(key); } catch { continue; }
        const i=key.lastIndexOf('/');
        yield item(key.slice(0,i)||'/',key.slice(i+1),false,row.info,sectioned);
      }
    } },
    async file(row) {
      const full=absolute(row.path), rule=Object.entries(site.signed||{}).find(([dir])=>full.startsWith(dir))?.[1];
      if (rule) {
        const sign=s=>signedLink(rule,full,row.name,s||signal);
        const net={stream:(href,options)=>network(new URL(href).origin).stream(href,options)};
        return httpFile(net,await sign(),{...row,website:true,credentials:false,sign},signal);
      }
      const page=await get(urlFor(row.path));
      const allowed=Object.entries(site.downloads).find(([dir])=>absolute(row.path).startsWith(dir))?.[1];
      for (const m of page.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/gi)) {
        let url;
        try {
          url=new URL(m[1].replaceAll('&amp;','&'));
          if (!allowed || !under(url,allowed) || url.hash || decodeURIComponent(url.pathname.split('/').pop())!==row.name) continue;
        } catch { continue; }
        return httpFile(network(url.origin),url.href,{...row,website:true,credentials:false},signal);
      }
      throw error('FORMAT');
    }
  };
}
module.exports={open,resolve,entryFields};
