// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const configFile = root => path.join(root, 'data', 'novel-import-folders.json');
function config(root) {
  try { return JSON.parse(fs.readFileSync(configFile(root), 'utf8')); }
  catch (err) { if (err.code !== 'ENOENT') throw Error('NOVEL_FOLDER_SETTINGS'); return { lastDirectory: '', watched: [] }; }
}
function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + randomUUID() + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, file); }
  finally { fs.rmSync(tmp, { force: true }); }
}
function remember(root, folder) {
  if (!path.isAbsolute(folder)) return;
  const previous = config(root);
  if (previous.lastDirectory !== folder) write(configFile(root), { ...previous, lastDirectory: folder });
}
async function scan(root, inputs) {
  const library = require('./library.cjs');
  const pictures = require('./picture-pages.cjs');
  const files = [], seen = new Set();
  const ignored = ['data/novel-assets', 'data/novel-cache', 'cache/novel-acquisitions'].map(folder => path.resolve(root, folder));
  async function walk(input) {
    if (typeof input !== 'string' || !path.isAbsolute(input)) return;
    const file = path.resolve(input);
    if (seen.has(file) || ignored.some(dir => dir === file || file.startsWith(dir + path.sep))) return;
    seen.add(file);
    let stat;
    try { stat = await fs.promises.lstat(file); } catch { return; }
    if (stat.isSymbolicLink()) return;
    const name = path.basename(file);
    if (stat.isDirectory()) {
      let items;
      try { items = await fs.promises.readdir(file, { withFileTypes: true }); } catch { return; }
      const images = pictures.folderImages(items);
      if (images.length) {
        const signature = createHash('sha256');
        let size = 0;
        for (const image of images) {
          const s = await fs.promises.lstat(path.join(file, image.name)).catch(() => null);
          if (!s?.isFile()) continue;
          size += s.size;
          signature.update(JSON.stringify([image.name, s.size, s.mtimeMs]));
        }
        files.push({ path: file, name, kind: 'comic', size, stamp: signature.digest('hex') });
      }
      for (const item of items) {
        /* 点开头的是隐藏文件和临时链接（如解压时的 .megulit-tar-*），不当成书 */
        if (item.name.startsWith('.')) continue;
        if (item.isDirectory() || (item.isFile() && library.kindOf(path.extname(item.name).toLowerCase()))) await walk(path.join(file, item.name));
      }
    } else if (stat.isFile()) {
      const kind = library.kindOf(path.extname(file).toLowerCase());
      if (kind) files.push({ path: file, name, kind, size: stat.size, stamp: stat.size + ':' + stat.mtimeMs });
    }
  }
  for (const input of inputs) await walk(input);
  return files;
}

async function scanSelection(root, { folder, paths }) {
  const inputs = folder ? [folder] : Array.isArray(paths) ? paths : [];
  const files = await scan(root, inputs);
  if (!files.length) throw Error('NOVEL_SCAN_EMPTY');
  const first = inputs.find(input => typeof input === 'string' && path.isAbsolute(input) && fs.existsSync(input));
  const directory = (await fs.promises.stat(first)).isDirectory() ? first : path.dirname(first);
  remember(root, directory);
  return { folder: directory, files };
}

async function importBooks(ctx, paths, options) {
  const library = require('./library.cjs');
  const { root, db, runtime } = ctx;
  const result = await library.importFiles(root, db, paths, { ...options, runtime });
  const ids = result.imported.map(book => book.id);
  require('./online.cjs').schedule(root, runtime, ids);
  const incoming = new Set(ids);
  if (incoming.size) for (const group of library.editionGroups(db, root)) {
    if (group.length < 2 || !group.some(book => incoming.has(book.id))) continue;
    const original = group.find(book => /^(?:ja|jpn)/i.test(book.languages));
    if (original) void require('./bilingual.cjs').prepare(db, root, original.id, group);
  }
  return result;
}

const controllers = new WeakMap();
function watch(root, runtime) {
  if (!runtime || controllers.has(runtime)) return controllers.get(runtime);
  const watchers = new Map();
  let timer, running, dirty, closed, enabled;
  function schedule() {
    if (closed) return;
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(run, 750);
    timer.unref();
  }
  async function reconcile() {
    const watched = config(root).watched;
    enabled = watched.length > 0;
    for (const [dir, watcher] of watchers) if (!watched.includes(dir)) { watcher.close(); watchers.delete(dir); }
    for (const dir of watched) {
      if (closed) break;
      if (!watchers.has(dir)) {
        try {
          const watcher = fs.watch(dir, { recursive: true, persistent: false }, schedule);
          watcher.on('error', () => { watcher.close(); watchers.delete(dir); });
          watchers.set(dir, watcher);
        } catch { /* The next scheduled scan also covers unavailable watch handles. */ }
      }
      const file = path.join(root, 'cache', 'novel-folder-index', createHash('sha256').update(dir).digest('hex') + '.json');
      let prior = {};
      try { prior = JSON.parse(await fs.promises.readFile(file)); } catch { /* First scan. */ }
      if (!fs.existsSync(dir)) continue;
      const items = await scan(root, [dir]);
      const pending = items.filter(item => prior[item.path] !== item.stamp);
      if (!pending.length && Object.keys(prior).length === items.length) continue;
      if (closed || !config(root).watched.includes(dir)) continue;
      const db = require('../store.cjs').openStore(root);
      try {
        const result = await importBooks({ root, db, runtime }, pending.map(item => item.path));
        const failed = new Set(result.failed.map(item => item.path));
        write(file, Object.fromEntries(items.filter(item => !failed.has(item.path)).map(item => [item.path, item.stamp])));
        if (result.imported.length) runtime.emit?.('novel-shelf-updated', { ids: result.imported.map(book => book.id) });
      } finally { db.close(); }
    }
  }
  function run() {
    if (closed || running) return running;
    dirty = false;
    running = reconcile().catch(() => {}).finally(() => {
      running = null;
      if (!closed && (dirty || enabled)) {
        clearTimeout(timer);
        timer = setTimeout(run, dirty ? 750 : 60000);
        timer.unref();
      }
    });
    return running;
  }
  const controller = { schedule, async stop() {
    closed = true; clearTimeout(timer);
    for (const watcher of watchers.values()) watcher.close();
    await running;
    controllers.delete(runtime);
  } };
  controllers.set(runtime, controller);
  schedule();
  return controller;
}
async function manage(request, { root, runtime }) {
  const op = request.operation;
  if (!op || op === 'list') return config(root);
  if (!['watch', 'unwatch'].includes(op) || !path.isAbsolute(String(request.folder || ''))) throw Error('NOVEL_FOLDER_SETTINGS');
  const dir = path.resolve(request.folder);
  if (op === 'watch' && !(await fs.promises.lstat(dir).catch(() => null))?.isDirectory()) throw Error('NOVEL_FOLDER_SETTINGS');
  const options = config(root);
  options.watched = op === 'watch' ? [...new Set([...options.watched, dir])] : options.watched.filter(f => f !== dir);
  if (op === 'watch') options.lastDirectory = dir;
  write(configFile(root), options);
  watch(root, runtime)?.schedule();
  return options;
}
function resume(root, runtime) {
  // A damaged library preference must not prevent the desktop service from starting.
  try { if (fs.existsSync(configFile(root)) && config(root).watched.length) watch(root, runtime); }
  catch { /* The folder settings action reports the error to the user. */ }
}
module.exports = { scanSelection, importBooks, manage, resume, stop: runtime => controllers.get(runtime)?.stop() };
