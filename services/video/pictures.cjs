// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 图：封面（跟作品走，data/assets/video-covers）和翻目录时的海报缓存（data/cache/video-posters，有总量上限，旧的自动清）。
   外来的图先看文件头和尺寸，太大的不收；页面缩小以后再交回来存。 */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');

const PIXELS = 24e6, CACHE = 64 * 1024 * 1024;
function size(bytes) {
  if (bytes.toString('latin1', 1, 4) === 'PNG' && bytes.length > 24) return { kind: 'png', mime: 'image/png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP' && bytes.length > 30) {
    const type = bytes.toString('latin1', 12, 16), at = type === 'VP8X' ? [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1] : type === 'VP8 ' ? [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff] : [(bytes.readUInt32LE(21) & 0x3fff) + 1, (bytes.readUInt32LE(21) >> 14 & 0x3fff) + 1];
    return { kind: 'webp', mime: 'image/webp', width: at[0], height: at[1] };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff;) {
    const mark = bytes[at + 1];
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { kind: 'jpg', mime: 'image/jpeg', width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}
function picture(bytes) { const one = bytes && size(bytes); return one && one.width > 0 && one.height > 0 && one.width * one.height <= PIXELS ? one : null; }
const dataUrl = bytes => { const one = picture(bytes); return one ? `data:${one.mime};base64,${bytes.toString('base64')}` : ''; };
function fromPage(data, max = 400000) {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''));
  if (!match || match[1].length > max) throw Error('VIDEO_COVER_INVALID');
  return Buffer.from(match[1], 'base64');
}
const write = (file, bytes) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', bytes); fs.renameSync(file + '.tmp', file); };

const folder = root => path.join(root, 'data', 'assets', 'video-covers');
function readCover(root, name) {
  if (!/^video-[a-f0-9]{16}(-ep-[a-f0-9]{16})?\.(jpg|png|webp)$/.test(name || '')) return '';
  try { return dataUrl(fs.readFileSync(path.join(folder(root), name))); } catch { return ''; }
}
function writeCover(root, id, bytes) { const one = picture(bytes); if (!one) return ''; const name = id + '.' + one.kind; write(path.join(folder(root), name), bytes); return name; }

const posters = root => path.join(root, 'data', 'cache', 'video-posters');
const posterFile = (root, key) => path.join(posters(root), crypto.createHash('sha256').update(key).digest('hex').slice(0, 32) + '.jpg');
function readPoster(root, key) { try { const file = posterFile(root, key), bytes = fs.readFileSync(file); fs.utimesSync(file, new Date(), new Date()); return dataUrl(bytes); } catch { return ''; } }
const written = new Map();
function writePoster(root, key, bytes, limit = CACHE) {
  if (picture(bytes)?.kind !== 'jpg') return;
  write(posterFile(root, key), bytes);
  const total = (written.get(root) ?? Infinity) + bytes.length;
  written.set(root, total);
  if (total > limit) written.set(root, prune(root, limit * 0.8));
}
function prune(root, limit) {
  const files = fs.readdirSync(posters(root)).map(name => { const file = path.join(posters(root), name); try { const info = fs.statSync(file); return { file, size: info.size, at: info.mtimeMs }; } catch { return null; } }).filter(Boolean).sort((a, b) => b.at - a.at);
  let total = 0;
  for (const one of files) { if (total + one.size > limit) { fs.rmSync(one.file, { force: true }); continue; } total += one.size; }
  return total;
}
module.exports = { picture, dataUrl, fromPage, readCover, writeCover, readPoster, writePoster, posters };
