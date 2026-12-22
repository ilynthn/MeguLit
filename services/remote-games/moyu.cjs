// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {error}=require('../remote-connections.cjs');
const {entry,remotePath,onSite}=require('./paths.cjs');
const clean=s=>String(s||'').replace(/&amp;/g,'&').replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').trim().slice(0,150);
/* the site's own resource fields, as its search API returns them: language (its list: zh-Hans zh-Hant ja en other) and type
   (manual ai machine_polishing machine save crack fix mod r18 decensor image other). Each known value becomes a tag the window
   names in three languages; other and anything new is left out. A Chinese resource is translated, a Japanese one raw. */
const LANGUAGES={'zh-Hans':'translated','zh-Hant':'translated',ja:'raw',en:null};
const TYPES=['manual','ai','machine_polishing','machine','save','crack','fix','mod','r18','decensor','image'];
const tags=r=>[
  ...(Array.isArray(r.language)?r.language:[]).filter(l=>Object.hasOwn(LANGUAGES,l)).map(code=>({group:'language',code,...(LANGUAGES[code]?{kind:LANGUAGES[code]}:{})})),
  ...(Array.isArray(r.type)?r.type:[]).filter(x=>TYPES.includes(x)).map(code=>({group:'type',code}))];
function open({site,base,root,get,network,httpFile,signal}) {
  const urlFor=key=>{
    const id=base||remotePath(key).split('/')[1];
    if (!/^\d{1,10}$/.test(id)) throw error('PATH');
    return root+'/'+id;
  };
  async function files(key) {
    const html=await get(urlFor(key));
    const title=clean(html.match(/<title>([^<]+)<\/title>/i)?.[1]);
    const cover=html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    const rows=[],seen=new Set();
    for (const m of html.matchAll(/<a\s[^>]*?href="([^"]+)"/gi)) {
      const url=m[1];
      if (!url.startsWith(site.downloads.prefix) || !/^[a-f0-9-]+\.(?:zip|7z|rar)$/i.test(url.slice(site.downloads.prefix.length)) || seen.has(url)) continue;
      seen.add(url);
      const name=(title||'Patch')+'-'+(rows.length+1)+url.slice(url.lastIndexOf('.'));
      const row=entry(key,name,false);
      if (row) rows.push({...row,url,title,version:'patch',cover:cover?.startsWith(site.cover)?cover:null});
    }
    if (!rows.length) throw error('SITEINDEX');
    return rows;
  }
  return {
    site:site.id,singleFile:true,urlFor,patch:true,
    async *list(key) {
      if (base || key!=='/') {yield* await files(key);return;}
      const html=await get(new URL('/',root).href),seen=new Set();
      for (const match of html.matchAll(/<a href="\/resource\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g)) {
        const name=clean(match[2].match(/<h2[^>]*>([^<]+)/)?.[1]);
        if (name && !seen.has(match[1])) {
          seen.add(match[1]);yield {path:'/'+match[1],name,dir:true,size:null};
        }
      }
      if (!seen.size) throw error('FORMAT');
    },
    async *search(parent,query) {
      if (base || parent!=='/') {
        for (const row of await files(parent)) if (row.name.toLowerCase().includes(query.toLowerCase())) yield row;
        return;
      }
      const url=onSite(root,site.search.route);
      url.search=new URLSearchParams({[site.search.query]:query,...site.search.params});
      const data=JSON.parse(await get(url.href,'application/json'));
      if (data.code!==0||!Array.isArray(data.data?.items)) throw error('FORMAT');
      for (const r of data.data.items) {
        if (!Number.isSafeInteger(r.id)||r.storage!==site.listing.storage||r.awaiting_password||r.status!==0) continue;
        const title=clean(r.patch?.name?.display_name||r.name);
        if (!title) continue;
        const hash=r.patch?.effective_banner_hash,vndbId=r.patch?.vndb_id;
        const size=/^([\d.]+)\s*(B|KB|MB|GB)$/i.exec(r.size||'');
        yield {path:'/'+r.id,name:clean(r.name)||title,title,dir:true,version:['patch',...r.type||[]].join(' '),
          language:r.language?.[0]||null,platform:r.platform||[],tags:tags(r),vndbId:/^v\d+$/.test(vndbId)?vndbId:null,
          cover:/^[a-f0-9]{64}$/.test(hash)?site.cover+hash.slice(0,2)+'/'+hash.slice(2,4)+'/'+hash+'.webp':null,
          size:size?Math.round(Number(size[1])*1024**['B','KB','MB','GB'].indexOf(size[2].toUpperCase())):null};
      }
    },
    async file(row) {
      return row.transfer??=await httpFile(network(new URL(row.url).origin),row.url,{website:true,credentials:false},signal);
    }
  };
}
module.exports={open};
