// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The wide picture at the top of a work's page (2026-12-14, owner: Steam 式横幅). For a Steam game it is the library hero
   the Steam client already keeps on this PC (<Steam>\appcache\librarycache): read only, never fetched, nothing written.
   The page falls back to an unlocked CG (game_cgs) and then to the cover itself, so an answer of null is normal.
   Where Steam lives belongs to core/library.cjs (findSteam) and core/steam-owned.cjs; which Steam app a game is belongs to
   services/game-detail.cjs (workIdentity, the same appid the page's reception and VNDB match use). */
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

function readArt(files) {
  for (const file of files) {
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || !stat.size || stat.size > MAX_BYTES) continue;
      return { mime:MIME[path.extname(file).toLowerCase()], data:fs.readFileSync(file).toString('base64') };
    } catch { /* Steam can evict a file between listing and reading it. */ }
  }
  return null;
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
      return { source:'steam', ...image, ...(logo ? { logo } : {}) };
    }
  }
  return null;
}

/* A queue may precede installation. Match exact built-in titles locally. Neither archive
   names nor paths leave the service. Only public IDs go to the existing artwork sources. */
function seedIdentity(title) {
  const key = String(title || '').normalize('NFKC').trim().toLowerCase();
  if (!key || key.length > 240) return null;
  const matches = require('../core/profiles/seed.cjs').seeds().games.filter(g =>
    g.match?.titles?.some(t => t.normalize('NFKC').trim().toLowerCase() === key));
  return matches.length === 1 ? { appid:matches[0].prints?.steam, vndbId:matches[0].prints?.vndb } : null;
}

async function storeHeader(appid, fetcher) {
  const url = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/' + appid + '/header.jpg';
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
  return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    ? { source:'steam', mime:'image/jpeg', data:bytes.toString('base64') } : null;
}

async function banner(db, root, request, options = {}) {
  const detail = require('./game-detail.cjs');
  const { format, id, title } = request || {};
  const download = format === 'download' || format === 'lead';
  let identity, executable = '';
  if (id || !download) {
    const { row, original } = detail.record(db, String(id || ''));
    identity = detail.workIdentity(root, row, original);
    executable = row.executable;
    if (download && identity.rejectLegacy) identity = { vndbId:identity.vndbId };
  } else identity = seedIdentity(title);
  if (!identity) return null;
  let { appid, vndbId } = identity;
  if (!download) return steamHero(executable, { ...options, format, appid });
  try {
    if (!appid && /^v?\d+$/.test(vndbId)) {
      const releases = options.releases || require('./game-enrichment.cjs').vndbReleases;
      const work = await releases({ vnid:vndbId }, options.fetch, { timeoutMs:3500 });
      const ids = new Set(work?.releases.filter(r => r.official && !r.patch).map(r => r.ext?.steam).filter(Boolean));
      if (ids.size === 1) [appid] = ids;
    }
    if (!/^\d+$/.test(appid)) return null;
    return await steamHero(executable, { ...options, format, appid }) || await storeHeader(appid, options.fetch || globalThis.fetch);
  } catch { return null; }
}

module.exports = { banner, steamHero, heroFiles };
