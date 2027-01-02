// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本地视频和有声书：一个文件，或一个文件夹（每个视频算一集，按文件名里的数字排；没有视频时才算里面的音频）。字幕找同一文件夹和常见的字幕子文件夹里同名的。 */
const fs = require('node:fs'), path = require('node:path');
const names = require('./names.cjs');

const TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mov': 'video/mp4', '.ts': 'video/mp2t', '.m2ts': 'video/mp2t', '.avi': 'video/x-msvideo' };
/* 有声书：和视频同一个播放器放，不需要转换 */
const SOUNDS = { '.m4b': 'audio/mp4', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav' };
const SUBTITLES = new Set(['.srt', '.vtt', '.ass', '.ssa']);
const FOLDERS = new Set(['sub', 'subs', 'subtitle', 'subtitles', '字幕']);
const natural = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
const isVideo = name => Object.hasOwn(TYPES, path.extname(name).toLowerCase());
const isAudio = name => Object.hasOwn(SOUNDS, path.extname(name).toLowerCase());
const stem = name => path.basename(name, path.extname(name));

function absolute(file) {
  const value = String(file || '');
  if (!path.isAbsolute(value) || value.includes('\0') || /^\\\\[?.]\\/.test(value)) throw Error('VIDEO_PATH_INVALID');
  return path.normalize(value);
}
/* 文件夹里的视频；一季一个子文件夹的再往下看一层 */
function videos(folder, wanted = isVideo) {
  const out = [];
  const walk = (dir, depth) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => natural.compare(a.name, b.name))) {
      if (item.isFile() && wanted(item.name)) out.push(path.join(dir, item.name));
      else if (item.isDirectory() && depth && !item.name.startsWith('.')) { try { walk(path.join(dir, item.name), depth - 1); } catch { /* 没有权限的子文件夹跳过 */ } }
      if (out.length >= 3000) return;
    }
  };
  walk(folder, 1);
  return out;
}
function describe(input) {
  const target = absolute(input), info = fs.statSync(target, { throwIfNoEntry: false });
  if (!info) throw Error('VIDEO_FILE_MISSING');
  if (info.isFile()) {
    if (!isVideo(target) && !isAudio(target)) throw Error('VIDEO_FORMAT_UNSUPPORTED');
    const known = names.parse(path.basename(target));
    return { work: { key: target.toLowerCase(), title: known.title || stem(target), guess: known.title, season: known.season, form: known.season ? 'series' : '', source: 'local', ref: { path: target } }, episodes: [{ key: target.toLowerCase(), title: stem(target), number: known.episode, ref: { path: target } }] };
  }
  const pictures = videos(target), files = pictures.length ? pictures : videos(target, isAudio);
  if (!files.length) throw Error('VIDEO_FOLDER_EMPTY');
  /* 片名先看文件夹，文件夹叫「动画」这种认不出的再看里面的文件：大多数文件认出同一个名字才算 */
  const folder = names.parse(path.basename(target)), inside = files.slice(0, 50).map(file => names.parse(path.basename(file))), voted = inside.map(one => one.title).filter(Boolean).sort((a, b) => inside.filter(one => one.title === b).length - inside.filter(one => one.title === a).length)[0];
  const guess = voted && inside.filter(one => one.title === voted).length * 2 > inside.length ? voted : folder.title;
  return { work: { key: target.toLowerCase(), title: folder.title || guess || path.basename(target) || target, guess, season: folder.season, source: 'local', ref: { path: target } },
    episodes: files.map(file => ({ key: path.relative(target, file).toLowerCase(), title: path.relative(target, file).slice(0, -path.extname(file).length).split(path.sep).join(' / '), number: names.parse(path.basename(file)).episode, ref: { path: file } })) };
}

/* 同名字幕：第1話.mp4 认 第1話.srt、第1話.ja.srt、第1話.中文.ass */
function belongs(video, one) { const name = stem(video).toLowerCase(), own = stem(one).toLowerCase(); return SUBTITLES.has(path.extname(one).toLowerCase()) && (own === name || own.startsWith(name + '.')); }
function sidecars(file) {
  const dir = path.dirname(file), places = [dir];
  try { for (const item of fs.readdirSync(dir, { withFileTypes: true })) if (item.isDirectory() && FOLDERS.has(item.name.toLowerCase())) places.push(path.join(dir, item.name)); } catch { return []; }
  return places.flatMap(place => {
    let names = [];
    try { names = fs.readdirSync(place); } catch {}
    return names.filter(one => belongs(path.basename(file), one))
      .sort(natural.compare).map(one => path.join(place, one));
  }).slice(0, 40);
}
function readSubtitle(file) {
  const target = absolute(file), info = fs.statSync(target, { throwIfNoEntry: false });
  if (!info?.isFile()) throw Error('VIDEO_FILE_MISSING');
  if (!SUBTITLES.has(path.extname(target).toLowerCase())) throw Error('VIDEO_SUBTITLE_FORMAT');
  if (info.size > require('./subtitles.cjs').MAX_BYTES) throw Error('VIDEO_SUBTITLE_SIZE');
  return { name: path.basename(target), bytes: fs.readFileSync(target) };
}
function play(ref) {
  const file = absolute(ref.path);
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw Error('VIDEO_FILE_MISSING');
  return { streams: [{ label: '', kind: 'file', file, type: { ...TYPES, ...SOUNDS }[path.extname(file).toLowerCase()] || 'video/mp4' }],
    subtitles: sidecars(file).map(one => ({ label: path.basename(one), language: '', read: () => readSubtitle(one).bytes })) };
}

module.exports = { FOLDERS, belongs, stem, describe, play, readSubtitle, isVideo, isAudio, videos };
