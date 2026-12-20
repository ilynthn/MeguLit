// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Regular detail lookups stay local. Lead and download slots can also resolve a public store header by ID. */
const fs = require('node:fs');
const path = require('node:path');

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const MAX_BYTES = 8 * 1024 * 1024;

/* One inventory covers both flat and per-app caches, including the client's hash subfolders.
   A list capsule has its own lettering. Only a library hero takes a separate transparent logo. */
function heroFiles(steamRoot, appid, kind = 'library_hero', files = require('../core/library.cjs').steamArtFiles(steamRoot, appid)) {
  const cache = path.join(steamRoot, 'appcache', 'librarycache');
  const pattern = new RegExp('^' + kind + '(?:_[a-z]+)?[.](?:jpe?g|png|webp)$', 'i');
  const name = f => path.basename(f).toLowerCase();
  const local = files.filter(f => pattern.test(name(f)) && !name(f).includes('_blur'));
  return local.sort((a, b) => name(a).length - name(b).length || name(a).localeCompare(name(b)))
    .concat(['jpg', 'png'].map(ext => path.join(cache, appid + '_' + kind + '.' + ext)));
}

function readArt(files, verify = false) {
  for (const file of files) {
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || !stat.size || stat.size > MAX_BYTES) continue;
      const mime = MIME[path.extname(file).toLowerCase()];
      const bytes = fs.readFileSync(file);
      if (verify && !(mime === 'image/jpeg' && bytes.readUIntBE(0,3) === 0xffd8ff ||
        mime === 'image/png' && bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a' ||
        mime === 'image/webp' && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP')) continue;
      return { mime, data:bytes.toString('base64') };
    } catch { /* Steam can evict a file between listing and reading it. */ }
  }
  return null;
}

/* Only look beside the registered executable, never in saves or galleries.
   Bound each directory scan even for an unpacked game with thousands of sprites. */
function bundledArt(executable, lead) {
  if (!executable || !path.isAbsolute(executable) || /^[\\/]{2}/.test(executable)) return null;
  const root = path.dirname(executable);
  if (root === path.parse(root).root || !fs.lstatSync(executable,{throwIfNoEntry:false})?.isFile()) return null;
  const names = ['library_hero','banner','header','keyart','title','title_bg','titlebg','title1','cover'];
  const marks = ['title_logo','titlelogo','game_logo','library_logo'];
  const choices = [], logos = [];
  for (const folder of ['', 'images', 'game/images', 'img/titles1', 'www/img/titles1']) {
    let here = root, dir;
    try {
      for (const part of ['', ...folder.split('/').filter(Boolean)]) {
        here = path.join(here,part);
        if (!fs.lstatSync(here).isDirectory()) { here = ''; break; }
      }
      if (!here) continue;
      dir = fs.opendirSync(here);
      for (let i = 0; i < 256; i++) {
        const entry = dir.readSync();
        if (!entry) break;
        if (!entry.isFile()) continue;
        const { name, ext } = path.parse(entry.name.toLowerCase());
        if (lead && marks.includes(name) && MIME[ext]) logos.push(path.join(here,entry.name));
        const rank = names.indexOf(name);
        if (rank >= 0 && MIME[ext]) choices.push({ rank, file:path.join(here,entry.name) });
      }
    } catch { /* Optional asset directory. */ } finally { dir?.closeSync(); }
  }
  choices.sort((a,b) => a.rank-b.rank);
  const hero = lead && readArt(choices.filter(c=>c.rank===0).map(c=>c.file),true);
  const image = hero || readArt(choices.map(c => c.file),true);
  // A finished title screen may already include lettering.
  const logo = !image || hero ? readArt(logos,true) : null;
  return (image || logo) && {source:'game',...image,...(hero ? {hero:true} : {}),...(logo ? {logo} : {})};
}

/* The client's folder is asked once per service run: findSteam reads the registry through a child process. */
const clientFolders = new Map();
function clientFolder(findSteam) {
  if (!clientFolders.has(findSteam)) clientFolders.set(findSteam, Promise.resolve().then(findSteam).catch(() => ''));
  return clientFolders.get(findSteam);
}

/* The Steam folders to look in: the one the game sits under first (its steamapps\..), then the client's own folder. */
async function steamRoots(owned, findSteam) {
  const roots = [];
  if (owned?.steamapps) roots.push(path.dirname(owned.steamapps));
  try { const main = await clientFolder(findSteam); if (main) roots.push(main); } catch {}
  return [...new Set(roots.map(root => path.normalize(root).toLowerCase()))].map(key => roots.find(root => path.normalize(root).toLowerCase() === key));
}

async function steamHero(executable, { appid: known = '', format = '', findSteam = require('../core/library.cjs').findSteam } = {}) {
  let owned = null;
  try { owned = require('../core/steam-owned.cjs').steamOf(executable); } catch {}
  const appid = String(known || owned?.appid || '');
  if (!/^\d+$/.test(String(appid || ''))) return null;
  for (const root of await steamRoots(owned, findSteam)) {
    const files = require('../core/library.cjs').steamArtFiles(root, appid);
    const kinds = format === 'download' ? ['library_header', 'header', 'library_hero']
      : format === 'lead' ? ['library_hero', 'library_header', 'header'] : ['library_hero'];
    for (const kind of kinds) {
      const image = readArt(heroFiles(root, appid, kind, files));
      if (!image) continue;
      const logo = format === 'lead' && kind === 'library_hero' && readArt(heroFiles(root, appid, 'logo', files));
      return { source:'steam', ...image, ...(format==='lead' ? { hero:kind==='library_hero' } : {}), ...(logo ? { logo } : {}) };
    }
  }
  return null;
}

/* A queue may precede installation. Match exact built-in titles locally. Neither archive
   names nor paths leave the service. Public catalogue titles can also resolve to a unique VNDB work. */
const { seedIdentity, steamForWork, publicIdentity } = require('./work-store.cjs');

async function storeArt(appid, fetcher, file) {
  const url = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/' + appid + '/' + file;
  const r = await fetcher(url, { redirect:'error', signal:AbortSignal.timeout(4500) });
  if (!r.ok || !r.body || Number(r.headers.get('content-length')) > MAX_BYTES) { await r.body?.cancel(); return null; }
  const chunks = [];
  let total = 0;
  for await (const part of r.body) {
    total += part.length;
    if (total > MAX_BYTES) return null;
    chunks.push(part);
  }
  const bytes = Buffer.concat(chunks);
  if (file === 'logo.png') return bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a'
    ? { mime:'image/png', data:bytes.toString('base64') } : null;
  return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    ? { source:'steam', mime:'image/jpeg', data:bytes.toString('base64') } : null;
}

// A capsule already contains its lettering. Pair only matching library art, never overlay a capsule.
async function leadArt(appid, cached, fetcher) {
  if (cached?.logo) return cached;
  const get = file => storeArt(appid, fetcher, file).catch(() => null);
  const [hero,logo] = await Promise.all([cached?.hero ? cached : get('library_hero.jpg'), get('logo.png')]);
  if (hero) return { ...hero,hero:true,...(logo ? {logo} : {}) };
  return cached || get('header.jpg');
}

async function banner(db, root, request, options = {}) {
  const detail = require('./game-detail.cjs');
  const { format, id, title } = request || {};
  const marks = require('./work-logo.cjs');
  const fallback = async (key,art=null) => {
    if (!id || (art && (!art.hero || art.logo))) return art;
    const logo = await marks.resolve(root,key,options);
    return logo ? { ...art,source:'wikimedia',logo } : art;
  };
  if (format === 'book-mark') return fallback(marks.bookKey(root,id));
  const download = format === 'download' || format === 'lead';
  let identity, executable = '', workTitle = title, releaseId;
  if (id || !download) {
    const { row, original } = detail.record(db, String(id || ''));
    identity = detail.workIdentity(root, row, original);
    executable = row.executable;
    workTitle = row.title;
    releaseId = original.library?.releaseId;
    if (download && identity.rejectLegacy) identity = { vndbId:identity.vndbId };
  } else identity = seedIdentity(title) || await publicIdentity(title, options);
  if (!identity) return null;
  /* a work's page with no store art: a VNDB screenshot rated 0 for sex and violence (services/detail-cg.cjs) */
  if (format === 'cg') return require('./detail-cg.cjs').screenshot(root, identity.vndbId, options);
  let { appid } = identity;
  if (!download) return steamHero(executable, { ...options, format, appid });
  const withMark = art => fallback(marks.workKey(identity.vndbId),art);
  /* a work with no Steam release (WHITE ALBUM2, 白光のヴァルーシア): the VNDB cover the Seed catalog keeps, safe-rated only */
  const jacket = async () => {
    if (format !== 'download' || !identity.vndbId) return null;
    const id = String(identity.vndbId).replace(/^(\d+)$/,'v$1');
    const url = await require('./seed-catalog.cjs').cover(root, id, { resolveMissing:true, ...(options.fetch ? { fetch:options.fetch } : {}) }).catch(() => null);
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)/.exec(url || '');
    return m ? { source:'vndb', mime:m[1], data:m[2] } : null;
  };
  try {
    if (appid) {
      const cached = await steamHero(executable, { ...options, format, appid });
      if (cached) return format === 'lead' ? withMark(await leadArt(appid,cached,options.fetch || globalThis.fetch)) : cached;
    }
    const local = bundledArt(executable,format === 'lead');
    if (local) return format === 'lead' ? withMark(local) : local;
    const known = appid;
    if (!appid) appid = await steamForWork({ ...identity, title:workTitle, releaseId }, options);
    if (!/^\d+$/.test(appid)) return format === 'lead' ? withMark(null) : jacket();
    const cached = !known && await steamHero(executable, { ...options, format, appid });
    const fetcher = options.fetch || globalThis.fetch;
    if (format === 'lead') return withMark(await leadArt(appid,cached,fetcher));
    return cached || await storeArt(appid,fetcher,'header.jpg').catch(() => null) || await jacket();
  } catch { return format === 'lead' ? withMark(null) : jacket(); }
}

module.exports = { banner, steamHero, heroFiles };
