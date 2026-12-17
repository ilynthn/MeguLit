// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库主页大卡的 CG 横幅：VNDB 上这部作品的截图里，第一张色情、暴力评级都是 0 的横图。
   只按 VNDB 作品号查（不发标题、路径），结果存在 data/cache/work-cg/v1/<作品号>.json：
   找到的图存进去以后不再联网；没有合格截图的记一笔，一周后再问。拿不到就返回 null，库主页退回清晰封面的版式。 */
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const VNDB = 'https://api.vndb.org/kana/vn';
const MAX_IMAGE = 4 * 1024 * 1024;
const MISS_DAYS = 7;
const headers = { 'User-Agent': 'MeguLit (https://github.com/ilynthn/MeguLit)' };

function cacheFile(root, vid) {
  if (!root || !/^v[1-9]\d{0,15}$/.test(vid)) return '';
  return path.join(root, 'data', 'cache', 'work-cg', 'v1', vid + '.json');
}
function read(file) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > MAX_IMAGE * 1.5) return null;
    const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Number.isFinite(entry.at)) return null;
    if (entry.image && !(/^image\/(jpeg|png|webp)$/.test(entry.image.mime) && typeof entry.image.data === 'string')) return null;
    return entry;
  } catch { return null; }
}
function save(file, entry) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(entry));
    fs.renameSync(tmp, file);
  } catch {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

/* 横图（宽 ≥ 高的 1.3 倍）且两项评级都是 0。VNDB 的评级是投票平均，0 就是所有人都认为没有 */
const safe = shot => shot && typeof shot.url === 'string' && /^https:\/\/t\.vndb\.org\//.test(shot.url)
  && Number(shot.sexual) === 0 && Number(shot.violence) === 0
  && Array.isArray(shot.dims) && shot.dims[0] >= shot.dims[1] * 1.3;

async function download(url, fetcher) {
  const r = await fetcher(url, { headers, redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!r.ok || !r.body) { await r.body?.cancel(); return null; }
  const chunks = [];
  let total = 0;
  for await (const part of r.body) {
    total += part.length;
    if (total > MAX_IMAGE) return null;
    chunks.push(part);
  }
  const bytes = Buffer.concat(chunks);
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', data: bytes.toString('base64') };
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return { mime: 'image/png', data: bytes.toString('base64') };
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', data: bytes.toString('base64') };
  return null;
}

async function resolve(root, vid, { fetch: fetcher = globalThis.fetch, now = Date.now() } = {}) {
  const file = cacheFile(root, vid);
  if (!file) return null;
  const cached = read(file);
  if (cached?.image) return { source: 'vndb', ...cached.image };
  if (cached && now - cached.at < MISS_DAYS * 86400000) return null;
  try {
    const r = await fetcher(VNDB, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ filters: ['id', '=', vid], fields: 'screenshots.url,screenshots.sexual,screenshots.violence,screenshots.dims', results: 1 }) });
    if (!r.ok) return null;
    const shots = (await r.json())?.results?.[0]?.screenshots || [];
    const shot = shots.find(safe);
    const image = shot ? await download(shot.url, fetcher) : null;
    save(file, image ? { at: now, url: shot.url, image } : { at: now, miss: true });
    return image ? { source: 'vndb', ...image } : null;
  } catch { return null; }
}

module.exports = { resolve, cacheFile };
