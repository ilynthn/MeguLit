// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Shared by the library and the batch script. Neither titles nor local ids are cache keys.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const MAX_IMAGE = 2 * 1024 * 1024;
function workKey(vndbId) {
  const match = /^v?([1-9]\d{0,8})$/.exec(String(vndbId || ''));
  return match ? 'v' + match[1] : '';
}
function bookKey(root,id) {
  const subject = require('./novel/library.cjs').readOnlineInfo(root,id)?.subjectId;
  return subject ? 'b' + subject : '';
}

function markFile(root,key) {
  if (!root || !/^[bv][1-9]\d{0,15}$/.test(key)) return '';
  return path.join(root,'data','cache','work-logos','v1',key+'.json');
}
function read(root,key) {
  const file = markFile(root,key);
  if (!file) return;
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > MAX_IMAGE*1.5) return;
    const entry = JSON.parse(fs.readFileSync(file,'utf8'));
    if (entry.key === key && Number.isFinite(entry.at) &&
        (!entry.logo || /^(image\/png|image\/jpeg)$/.test(entry.logo.mime) && typeof entry.logo.data === 'string')) return entry;
  } catch { /* A cache miss should never prevent opening a work. */ }
}
function save(root,entry) {
  const file = markFile(root,entry.key);
  if (!file) return;
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(tmp,JSON.stringify(entry));
    fs.renameSync(tmp,file);
  } catch {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

const headers = {'User-Agent':'MeguLit (https://github.com/ilynthn/MeguLit)'};
const pending = new Map();
const DAY = 86400000;
async function bytes(url,limit,fetcher,signal) {
  const response = await fetcher(url,{headers,signal,redirect:'error'});
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw Error('MARK_FETCH');
  }
  let size = 0;
  const chunks = [];
  for await (const part of response.body) {
    size += part.length;
    if (size > limit) throw Error('MARK_LIMIT');
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}

// Use one exact external identifier. No names, executable paths or local identifiers in queries.
async function discover(key,fetcher) {
  const signal = AbortSignal.timeout(10500);
  const json = async url => JSON.parse((await bytes(url,512*1024,fetcher,signal)).toString('utf8'));
  const property = key.startsWith('v') ? 'P3180' : 'P5732';
  const id = property === 'P3180' ? key : key.slice(1);
  const query = 'SELECT ?item ?logo ?en ?ja WHERE { ?item wdt:'+property+' "' + id + '"; wdt:P154 ?logo . ' +
    'OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en)="en") } OPTIONAL { ?item rdfs:label ?ja FILTER(LANG(?ja)="ja") } } LIMIT 5';
  const data = await json('https://query.wikidata.org/sparql?'+new URLSearchParams({format:'json',query}));
  const rows = data.results.bindings;
  if (!rows.length || rows.length >= 5 || new Set(rows.map(r=>r.item.value)).size !== 1) return null;
  const qid = /^https?:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/.exec(rows[0].item.value)?.[1];
  if (!qid) return null;
  const direct = rows.map(row=>decodeURIComponent(row.logo.value.split('/').pop()).replace(/_/g,' '))
    .filter(n=>!/\b(international|english|romanized)\b/i.test(n));
  if (direct.length > 1) return null;
  // Some records list only a translated mark. An alternative must credit the exact Japanese title.
  const stem = rows[0].en?.value?.split(':')[0], ja = rows[0].ja?.value;
  if (!direct.length && (!stem || !ja || rows.length !== 1)) return null;
  const names = direct.length ? direct : [stem+' logo.png',stem+' logo.svg'];
  if (names.some(n=>!/^([^|/#\\\x00-\x1f]{1,200})\.(?:png|svg|jpe?g)$/i.test(n))) return null;
  const params = new URLSearchParams({action:'query',titles:names.map(n=>'File:'+n).join('|'),format:'json',
    formatversion:2,prop:'imageinfo',iiprop:'url|mime|size|extmetadata',iiextmetadatafilter:'ImageDescription',iiurlwidth:960});
  const commons = await json('https://commons.wikimedia.org/w/api.php?'+params);
  for (const page of commons.query.pages) {
    const file = page.title.replace(/^File:/,'');
    const info = page.imageinfo?.[0];
    if (!info || !names.includes(file) || !['image/svg+xml','image/jpeg','image/png'].includes(info.mime)) continue;
    if (!direct.length && !info.extmetadata?.ImageDescription?.value?.includes(ja+'のロゴ')) continue;
    // Only accept the raster rendition, never insert a remote SVG in the webview.
    const url = new URL(info.thumburl || info.url);
    if (!/^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//.test(url.href)) continue;
    const w = info.thumbwidth || info.width, h = info.thumbheight || info.height;
    if (!(w >= 120 && h >= 24 && w*h <= 4000000)) continue;
    const image = await bytes(url.href,MAX_IMAGE,fetcher,signal);
    const mime = image.subarray(0,8).toString('hex') === '89504e470d0a1a0a' ? 'image/png' :
      image.subarray(0,3).toString('hex') === 'ffd8ff' ? 'image/jpeg' : '';
    if (mime) return {qid,file,logo:{mime,data:image.toString('base64')}};
  }
  return null;
}

async function resolve(root,key,{fetch:fetcher=globalThis.fetch,now=Date.now(),refresh=false}={}) {
  const file = markFile(root,key);
  if (!file) return null;
  const old = read(root,key);
  if (!refresh && old && now-old.at < (old.retry ? 600000 : old.logo ? 30*DAY : 7*DAY)) return old.logo || null;
  if (pending.has(file)) return pending.get(file);
  const lookup = (async()=>{
    try {
      const result = await discover(key,fetcher);
      save(root,{key,at:now,...result});
      return result?.logo || null;
    } catch {
      save(root,{...old,key,at:now,retry:true});
      return old?.logo || null;
    }
  })();
  pending.set(file,lookup);
  try { return await lookup; } finally { pending.delete(file); }
}
module.exports = {workKey,bookKey,resolve};
