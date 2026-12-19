// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// A work has many releases. Cache its public candidates, never the edition chosen by a player.
const { cleanTitle } = require('./game-enrichment.cjs');
const catalogues = new WeakMap();
const norm = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
function editionName(title) {
  let name = norm(title);
  // Preserve e.g. "V3" and bracketed edition names. Only clean explicit patch and translation tags.
  if (!/^[[(【]/.test(name)) {
    for (let n = 0; n < 2 && /(?:\s(?:v(?:er(?:sion)?\.?\s*)?\d+\.\d+(?:\.\d+)*[a-z]?)|[[(【](?:汉化|漢化|中文|简体|繁體|繁体|完全汉化)[^\])】]*[\])】])$/i.test(name); n++) {
      name = cleanTitle(name);
    }
  }
  return name;
}

function seedIdentity(title) {
  const key = editionName(title);
  if (!key || key.length > 240) return null;
  const games = require('../core/profiles/seed.cjs').seeds().games;
  const matches = games.filter(g => g.match?.titles?.some(t => norm(t) === key));
  const exact = matches.length > 0;
  // A longer edition title may identify the parent catalogue. It must match a release there.
  const pool = exact ? matches : games.filter(g => g.match?.titles?.some(t =>
    norm(t).length >= 4 && key.startsWith(norm(t)+' ')));
  const works = new Set(pool.map(g => g.prints?.vndb));
  const ids = new Set(pool.map(g => g.prints?.steam));
  const vndbId = works.size === 1 ? [...works][0] : '';
  const appid = exact && ids.size === 1 ? [...ids][0] : '';
  return appid || vndbId ? { appid, vndbId, exactOnly:!exact } : null;
}

async function catalogue(id, fetcher, request) {
  const results = [];
  for (let page = 1; page <= 4; page++) {
    const url = 'https://api.vndb.org/kana/release';
    const options = {method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({
      filters:['vn','=', ['id','=',id]], fields:'title,official,patch,vns.id,vns.rtype,extlinks.url', results:100,page
    })};
    const data = request ? await request(url,options,'json') : await (async()=>{
      const r = await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(3500)});
      if (!r.ok) throw Error('METADATA_NETWORK');
      return r.json();
    })();
    for (const row of data.results || []) {
      if (row.patch || row.official === false || (row.vns && !row.vns.some(v=>v.id===id && v.rtype==='complete'))) continue;
      for (const link of row.extlinks || []) {
        const appid = /^https?:\/\/store\.steampowered\.com\/app\/([1-9]\d{0,9})(?:\/|$)/i.exec(link.url)?.[1];
        if (appid) results.push({appid, name:norm(row.title), rid:row.id});
      }
    }
    if (!data.more) return results;
  }
  return []; // Never infer uniqueness from a truncated list.
}

async function steamForWork({appid,vndbId,title,releaseId,exactOnly}, {fetch:fetcher=globalThis.fetch,request}={}) {
  if (/^[1-9]\d{0,9}$/.test(appid)) return String(appid);
  const seed = seedIdentity(title);
  const id = String(vndbId || seed?.vndbId || '').replace(/^(\d+)$/,'v$1');
  if (seed?.appid && (!id || id===seed.vndbId) && !releaseId) return String(seed.appid);
  if (!/^v[1-9]\d*$/.test(id)) return '';
  let cache = catalogues.get(fetcher);
  if (!cache) catalogues.set(fetcher,cache=new Map());
  let hit = cache.get(id);
  if (!hit || Date.now()-hit.at >= 3600000) {
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    hit = {at:Date.now(),value:catalogue(id,fetcher,request)};
    cache.set(id,hit);
    hit.value.catch(()=>{ if (cache.get(id)===hit) cache.delete(id); });
  }
  const all = await hit.value, name = editionName(title);
  const exact = all.filter(r => releaseId ? r.rid===releaseId :
    name && (r.name===name || r.name.startsWith(name+' + ') || r.name===name+' - download edition'));
  const candidates = exact.length || releaseId || exactOnly || (seed?.exactOnly && seed.vndbId===id) ? exact : all;
  const ids = new Set(candidates.map(r=>r.appid));
  return ids.size===1 ? [...ids][0] : '';
}
// Never use a local archive, filesystem path or arbitrary renderer input for online discovery.
const publicWorks = new Map();
function rememberPublicWork(title) {
  if (typeof title !== 'string' || !title.trim() || title.length > 160 || /[\\/:\x00-\x1f@?#]|\.(?:rar|7z|zip|exe)\b/i.test(title)) return;
  if (publicWorks.has(title)) return;
  if (publicWorks.size >= 128) publicWorks.delete(publicWorks.keys().next().value);
  publicWorks.set(title, null);
}

async function publicIdentity(title, {fetch:fetcher=globalThis.fetch}={}) {
  if (!publicWorks.has(title)) return null;
  const pending = publicWorks.get(title);
  if (pending && pending.until > Date.now()) return pending.lookup;
  const lookup = (async () => {
    const response = await fetcher('https://api.vndb.org/kana/vn', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(4500), headers:{'Content-Type':'application/json'},
      body:JSON.stringify({filters:['search','=',title],fields:'title,alttitle,titles.title,aliases',results:12,sort:'searchrank'})
    });
    if (!response.ok) return null;
    const {results,more} = await response.json();
    if (more || !Array.isArray(results)) return null;
    /* two works of the same name stay unknown; with no exact name, the library's own matcher also takes the name followed by
       its subtitle (白光のヴァルーシア ～What a beautiful hopes～) */
    const exact = results.filter(v => [v.title,v.alttitle,...(v.titles || []).map(t => t.title),...(v.aliases || [])]
      .some(t => t && norm(t) === norm(title)));
    const vn = exact.length ? (exact.length === 1 ? exact[0] : null) : require('./game-enrichment.cjs').pickVn(results, title);
    return /^v\d+$/.test(vn?.id || '') ? {vndbId:vn.id} : null;
  })().catch(() => null);
  publicWorks.set(title, { lookup, until:Date.now() + 60000 });
  return lookup;
}

/* 人气 for the online results (web/result-rank.js): how many people rated each work on VNDB. Only names the online results gave
   (rememberPublicWork) are asked, 25 to a request, matched the way the library matches (pickVn); an answer is kept a day. */
const popular = new Map(), DAY = 864e5;
async function popularity(titles, {fetch:fetcher=globalThis.fetch}={}) {
  const out = {}, ask = [];
  for (const title of new Set(Array.isArray(titles) ? titles.slice(0, 200) : [])) {
    if (typeof title !== 'string' || !publicWorks.has(title)) continue;
    const hit = popular.get(title);
    if (hit && hit.until > Date.now()) { if (hit.votes !== null) out[title] = hit.votes; }
    else ask.push(title);
  }
  const { pickVn } = require('./game-enrichment.cjs');
  for (let i = 0; i < ask.length; i += 25) {
    const part = ask.slice(i, i + 25), search = part.map(title => ['search','=',title]);
    let results = null;
    try {
      const response = await fetcher('https://api.vndb.org/kana/vn', {
        method:'POST', redirect:'error', signal:AbortSignal.timeout(6000), headers:{'Content-Type':'application/json'},
        body:JSON.stringify({filters:search.length > 1 ? ['or',...search] : search[0],fields:'title,alttitle,titles.title,aliases,votecount',results:100,sort:'votecount',reverse:true})
      });
      if (response.ok) results = (await response.json())?.results;
    } catch { /* asked again next time */ }
    if (!Array.isArray(results)) continue;
    for (const title of part) {
      const vn = pickVn(results, title), votes = vn ? Math.max(0, Math.trunc(Number(vn.votecount) || 0)) : null;
      if (popular.size >= 2000) popular.delete(popular.keys().next().value);
      popular.set(title, { votes, until:Date.now() + DAY });
      if (votes !== null) out[title] = votes;
    }
  }
  return out;
}

module.exports={steamForWork,seedIdentity,rememberPublicWork,publicIdentity,popularity};
