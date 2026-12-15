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

/* The client has used two layouts: librarycache\<appid>\library_hero.jpg (2024 and later) and the older flat
   librarycache\<appid>_library_hero.jpg. Both are looked for, newest first. */
function heroFiles(steamRoot, appid) {
  const cache = path.join(steamRoot, 'appcache', 'librarycache');
  return ['library_hero.jpg', 'library_hero.png'].flatMap(name => [path.join(cache, appid, name), path.join(cache, `${appid}_${name}`)]);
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

async function steamHero(executable, { appid: known = '', findSteam = require('../core/library.cjs').findSteam } = {}) {
  let owned = null;
  try { owned = require('../core/steam-owned.cjs').steamOf(executable); } catch {}
  const appid = String(known || owned?.appid || '');
  if (!/^\d+$/.test(String(appid || ''))) return null;
  for (const root of await steamRoots(owned, findSteam)) {
    for (const file of heroFiles(root, String(appid))) {
      let stat;
      try { stat = fs.statSync(file); } catch { continue; }
      if (!stat.isFile() || !stat.size || stat.size > MAX_BYTES) continue;
      return { source: 'steam', mime: MIME[path.extname(file).toLowerCase()] || 'image/jpeg', data: fs.readFileSync(file).toString('base64') };
    }
  }
  return null;
}

/* detail_banner {id}: a game's Steam hero, or null when there is none on this PC. */
async function banner(db, root, request, options = {}) {
  const detail = require('./game-detail.cjs');
  const { row, original } = detail.record(db, String(request?.id || ''));
  return steamHero(row.executable, { ...options, appid: detail.workIdentity(root, row, original).appid });
}

module.exports = { banner, steamHero, heroFiles };
