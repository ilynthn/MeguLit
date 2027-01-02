// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「添加」里选的文件和文件夹各是什么。这里只看，不写库：加进去还是走原来的 save_game、novel_import、video_open_local、disc_*。
   认引擎要同步读很多文件，放在单独的线程里（同 library-scan-thread.cjs），别的请求不等它；停下就整个线程关掉。
   看完的每一条：
   game   { exe, name }                启动文件，也可以是 .bat / .lnk
   choice { name, choices: [exe] }     几个程序一样像启动文件，要用户点一个
   disc / video / audiobook / list     光盘镜像、视频、有声书、M3U 列表
   novel / comic { name }              一本书
   many   { items }                    一个文件夹里有很多部
   none   { reason }                   MISSING | EMPTY | TYPE | LINK
   folder 是 true 的那几条是整个文件夹，认错了可以换一类再看一次（as） */
const fs = require('node:fs'), path = require('node:path');
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads');

const DISC = /\.(?:mds|mdf|cue|bin|ccd|img|nrg|iso)$/i, LIST = /\.m3u8?$/i, LIMIT = 1000;
const SIDE = /^(?:save|savedata|_commonredist|redist|directx|manual|ost|soundtrack|bonus|extra|\$recycle\.bin|system volume information)$/i;
const stat = file => fs.statSync(file, { throwIfNoEntry: false });
const stem = file => path.basename(file, path.extname(file));

/* 带引号的、file:// 的都认；不是本机路径给 '' */
function localPath(value) {
  let text = String(value || '').trim().replace(/^["'“”「]+|["'“”」]+$/g, '').trim();
  if (/^file:/i.test(text)) { try { text = require('node:url').fileURLToPath(text); } catch { return ''; } }
  return path.isAbsolute(text) && !/[\0\r\n]/.test(text) && !/^\\\\[?.]\\/.test(text) ? path.normalize(text) : '';
}

function gameOf(folder) {
  const library = require('../core/library.cjs'), own = library.folderProgram(folder);
  if (own?.exe) return { ...own, name: library.label(folder) };
  const inner = library.findGame(folder);
  const found = inner && library.folderProgram(inner.dir);
  return found?.exe ? { ...found, name: library.label(folder) } : null;
}
const game = (at, found) => found.choices.length ? { kind: 'choice', path: at, name: found.name, choices: found.choices } : { kind: 'game', path: at, exe: found.exe, name: found.name };

async function books(root, inputs, loose) {
  const found = await require('./novel/import-folders.cjs').scan(root, inputs);
  /* 和视频、游戏放在一起的图片文件夹和 txt 多半是附带的说明和截图 */
  return found.filter(one => loose || !(one.kind === 'txt' || one.kind === 'comic' && stat(one.path)?.isDirectory()))
    .map(one => ({ kind: one.kind === 'comic' ? 'comic' : 'novel', path: one.path, name: stat(one.path)?.isDirectory() ? one.name : stem(one.name) }));
}
function films(folder) {
  const local = require('./video/local.cjs'), names = require('./video/names.cjs');
  const inside = local.videos(folder), sounds = inside.length ? [] : local.videos(folder, local.isAudio), files = inside.length ? inside : sounds;
  if (!files.length) return [];
  const kind = inside.length ? 'video' : 'audiobook', one = at => ({ kind, path: at, name: path.basename(at) || at });
  /* 每个子文件夹写着不同的片名，就是很多部；「第 1 季、第 2 季」还是一部 */
  const places = [...new Set(files.map(path.dirname))], 
    called = at => { const name = path.basename(at); return names.seasonName(name, 1, 'zh') === name ? names.fold(names.parse(name).title) : ''; }, titles = new Set(places.map(called));
  return places.length > 1 && !places.includes(path.resolve(folder)) && titles.size === places.length && !titles.has('') ? places.map(one) : [one(folder)];
}
/* 认错了，用户说它是哪一类：只按那一类看 */
async function lookAs(root, folder, as) {
  let items = [];
  if (as === 'game') { const found = gameOf(folder); if (found) items = [game(folder, found)]; }
  else if (as === 'video') { const found = films(folder); if (found.length) items = [{ ...found[0], path: folder, name: path.basename(folder) }]; }
  else items = (await books(root, [folder], true)).map(one => ({ ...one, ...(one.kind === as ? {} : { kind: as, forced: true }) }));
  return !items.length ? { kind: 'none', path: folder, reason: 'EMPTY' } : items.length === 1 ? items[0] : { kind: 'many', path: folder, name: path.basename(folder), items: items.slice(0, LIMIT) };
}
async function lookFolder(root, folder) {
  const library = require('../core/library.cjs'), own = library.folderProgram(folder);
  let entries;
  try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return { kind: 'none', path: folder, reason: 'MISSING' }; }
  const inside = entries.filter(one => one.isDirectory() && !SIDE.test(one.name)).map(one => path.join(folder, one.name));
  if (own?.exe && own.engine) return game(folder, { ...own, name: library.label(folder) });
  const games = new Map(), rest = [];
  for (const at of inside) { if (games.size >= LIMIT) break; const found = gameOf(at); if (found) games.set(at, found); else rest.push(at); }
  /* 文件夹自己有个程序、里面又放着好几部游戏：那个程序多半是工具 */
  if (own?.exe && [...games.values()].filter(one => one.engine).length < 2) return game(folder, { ...own, name: library.label(folder) });
  if (games.size === 1 && !rest.length) { const [[, found]] = games; return game(folder, { ...found, name: library.label(folder) }); }
  const plain = entries.filter(one => one.isFile()).map(one => path.join(folder, one.name));
  const items = [...games].map(([at, found]) => ({ kind: 'game', path: at, exe: found.exe, name: found.name }));
  const shown = items.length ? rest.flatMap(films) : films(folder);
  items.push(...shown, ...await books(root, items.length ? [...rest, ...plain] : [folder], !items.length && !shown.length));
  if (!items.length) { const disc = plain.filter(file => DISC.test(file)); if (disc.length) return { kind: 'disc', path: folder, name: path.basename(folder), paths: disc }; }
  return !items.length ? { kind: 'none', path: folder, reason: 'EMPTY' } : items.length === 1 ? items[0] : { kind: 'many', path: folder, name: path.basename(folder) || folder, items: items.slice(0, LIMIT) };
}
async function lookOne(root, value) {
  const file = localPath(value), info = file && stat(file);
  if (!info) return { kind: 'none', path: file || String(value), reason: 'MISSING' };
  if (info.isDirectory()) return lookFolder(root, file);
  const ext = path.extname(file).toLowerCase(), scripts = require('./launch-script.cjs'), local = require('./video/local.cjs');
  if (ext === '.exe' || scripts.isScript(file)) {
    const { target, folder } = ext === '.lnk' && scripts.readLink(file) || {};
    if (folder) return lookFolder(root, folder);
    /* 指着书或视频的快捷方式，按它指的那个来 */
    if (target && !/\.exe$/i.test(target) && !scripts.isScript(target)) return lookOne(root, target);
    if (ext === '.lnk' && !scripts.plan(file)) return { kind: 'none', path: file, reason: 'LINK' };
    return { kind: 'game', path: file, exe: file, name: ext === '.exe' ? path.basename(path.dirname(file)) : stem(file) };
  }
  if (DISC.test(file)) return { kind: 'disc', path: file, name: path.basename(file), paths: [file] };
  if (LIST.test(file)) return { kind: 'list', path: file, name: stem(file) };
  if (local.isVideo(file)) return { kind: 'video', path: file, name: stem(file) };
  if (local.isAudio(file)) return { kind: 'audiobook', path: file, name: stem(file) };
  return (await books(root, [file], true))[0] || { kind: 'none', path: file, name: path.basename(file), reason: 'TYPE' };
}
async function look(root, paths, as = '') {
  const items = [], seen = new Set();
  for (const value of paths) {
    const one = as && stat(value)?.isDirectory() ? await lookAs(root, value, as) : await lookOne(root, value), key = String(one.exe || one.path).toLowerCase();
    if (!seen.has(key)) { seen.add(key); items.push({ ...one, ...(one.kind !== 'none' && stat(one.path)?.isDirectory() ? { folder: true } : {}) }); }
  }
  /* 一张光盘常常是 .mds + .mdf 两个文件，一起选了算一张 */
  const discs = items.filter(one => one.kind === 'disc');
  if (discs.length > 1) { discs[0].paths = discs.flatMap(one => one.paths); return items.filter(one => one.kind !== 'disc' || one === discs[0]); }
  return items;
}

/* 已经在库里的补上 id：页面直接说「已经在库里了」，点得过去 */
function known(db, item) {
  if (item.kind === 'many') return { ...item, items: item.items.map(one => known(db, one)) };
  let have = '';
  if (item.kind === 'game') {
    const exe = require('./launch-script.cjs').gameExecutable(item.exe) || item.exe;
    have = require('./library.cjs').activeGameForProgram(db, exe)?.id || '';
  } else if (['video', 'audiobook'].includes(item.kind)) have = require('./video/store.cjs').known(db, 'local', item.path.toLowerCase());
  else if (['novel', 'comic'].includes(item.kind)) have = db.prepare("SELECT id FROM novels WHERE lower(local_path)=lower(?) AND source<>'hosted-preview'").get(item.path)?.id || '';
  return have ? { ...item, have } : item;
}

if (!isMainThread && workerData?.job === 'local-look') look(workerData.root, workerData.paths, workerData.as).then(items => parentPort.postMessage({ items }), error => parentPort.postMessage({ error: String(error?.message || error) }));

const running = new Map();
function stop(view) { running.get(view)?.terminate(); running.delete(view); return { stopped: true }; }
async function handle(request, { db, root }) {
  const view = String(request.view || '');
  if (request.operation === 'stop') return stop(view);
  const paths = (Array.isArray(request.paths) ? request.paths : []).filter(one => typeof one === 'string').slice(0, 2000);
  stop(view);
  const items = await new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: { job: 'local-look', root, paths, as: ['game', 'novel', 'comic', 'video'].includes(request.as) ? request.as : '' } });
    running.set(view, worker);
    worker.on('message', message => { if (message.error) reject(Error(message.error)); else resolve(message.items); });
    worker.on('error', reject);
    worker.on('exit', () => { if (running.get(view) === worker) running.delete(view); reject(Error('LOCAL_LOOK_STOPPED')); });
  });
  return { items: items.map(one => known(db, one)) };
}
module.exports = { handle, look, localPath };
