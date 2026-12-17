// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A clear landscape picture for the head of a work's page when no store art is on this PC (2026-12-17, owner: 详情页不垫封面模糊，
   有合格横图就用清晰横图). Only a VNDB screenshot both of whose ratings are 0 (sexual and violence) and that is wider than tall;
   the first such one is kept on disk so the page asks VNDB once per work. A work without one is remembered for a week. */
const fs = require('node:fs');
const path = require('node:path');

const VNDB = 'https://api.vndb.org/kana/vn', USER_AGENT = 'MeguLit detail page';
const IMAGE = /^https:\/\/(?:[a-z0-9-]+\.)*vndb\.org\/[^\s?#]+$/;
const MISS = 7 * 864e5, TIMEOUT = 8000, MAX_BYTES = 8 * 1024 * 1024;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const folder = root => path.join(root, 'data', 'cache', 'detail-cg');
const vid = value => { const text = String(value || '').trim().toLowerCase(); return /^v\d{1,7}$/.test(text) ? 'v' + Number(text.slice(1)) : ''; };

/* the first screenshot VNDB rates 0 for both sex and violence, landscape, on VNDB's own image host */
function pick(vn) {
  const shots = Array.isArray(vn?.screenshots) ? vn.screenshots : [];
  return shots.find(shot => shot && shot.sexual === 0 && shot.violence === 0 && Array.isArray(shot.dims)
    && shot.dims[0] > shot.dims[1] && typeof shot.url === 'string' && IMAGE.test(shot.url)) || null;
}

function stored(root, id) {
  for (const ext of Object.keys(MIME)) {
    const file = path.join(folder(root), id + '.' + ext);
    try { if (fs.statSync(file).size) return { source: 'vndb', mime: MIME[ext], data: fs.readFileSync(file).toString('base64') }; } catch {}
  }
  return null;
}
const missFile = (root, id) => path.join(folder(root), id + '.miss');
const missed = (root, id, now) => { try { return now - fs.statSync(missFile(root, id)).mtimeMs < MISS; } catch { return false; } };
const remember = (root, id) => { try { fs.mkdirSync(folder(root), { recursive: true }); fs.writeFileSync(missFile(root, id), ''); } catch {} return null; };

async function screenshot(root, vndbId, { fetch: fetcher = globalThis.fetch, now = Date.now() } = {}) {
  const id = vid(vndbId);
  if (!id) return null;
  const have = stored(root, id);
  if (have || missed(root, id, now) || process.env.MEGULIT_OFFLINE === '1') return have;
  try {
    const answer = await fetcher(VNDB, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body: JSON.stringify({ filters: ['id', '=', id], fields: 'screenshots.url,screenshots.sexual,screenshots.violence,screenshots.dims' }), signal: AbortSignal.timeout(TIMEOUT) });
    if (!answer.ok) return null;
    const shot = pick((await answer.json())?.results?.[0]);
    if (!shot) return remember(root, id);
    const image = await fetcher(shot.url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!image.ok) return null;
    const bytes = Buffer.from(await image.arrayBuffer()), ext = require('./seed-catalog.cjs').imageType(bytes);
    if (!ext || bytes.length > MAX_BYTES) return remember(root, id);
    fs.mkdirSync(folder(root), { recursive: true });
    fs.writeFileSync(path.join(folder(root), id + '.' + ext), bytes);
    return { source: 'vndb', mime: MIME[ext], data: bytes.toString('base64') };
  } catch { return null; }
}

module.exports = { screenshot, pick };
