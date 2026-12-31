// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 作品库的手动状态与游戏启用状态、小说上下架和实际阅读进度互相独立。沿用收藏夹的带类型成员键。 */
const fs = require('node:fs');
const path = require('node:path');
const explorer = require('../core/explorer.cjs');
const { stat } = require('../core/request-cache.cjs');

function lookup(db, files = false) {
  const game = db.prepare('SELECT ' + (files ? 'executable' : '1') + ' FROM games WHERE id=? AND removed_at IS NULL');
  const book = db.prepare('SELECT ' + (files ? 'id,source,local_path,original' : '1') + " FROM novels WHERE id=? AND status='active' AND source!='hosted-preview'");
  return key => {
    const match = typeof key === 'string' && /^(game|book):([^\x00-\x1f]{1,300})$/.exec(key);
    if (!match) throw Error('LIBRARY_ITEM_INVALID');
    /* 视频和小说、漫画一样是 book: 开头，编号自己带 video-（services/video/store.cjs） */
    const video = match[1] === 'book' && /^video:(.+)$/.exec(match[2]);
    if (video) {
      if (!require('./video/store.cjs').exists(db, video[1])) throw Error('LIBRARY_ITEM_MISSING');
      return { source: 'video', local_path: '' };
    }
    const row = (match[1] === 'game' ? game : book).get(match[2]);
    if (!row) throw Error('LIBRARY_ITEM_MISSING');
    return row;
  };
}

function setStatus(db, { items, status }) {
  if (!require('./library-status-migration.cjs').STATUSES.includes(status) ||
      !Array.isArray(items) || !items.length || items.length > 5000) throw Error('LIBRARY_STATUS_INVALID');
  const unique = new Set(items), member = lookup(db);
  db.exec('BEGIN IMMEDIATE');
  try {
    const save = db.prepare('INSERT INTO library_item_statuses(item_id,status) VALUES(?,?) ON CONFLICT(item_id) DO UPDATE SET status=excluded.status');
    for (const key of unique) {
      member(key);
      save.run(key, status);
    }
    db.exec('COMMIT');
    return { count: unique.size, status };
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}

/* 撤回一次同步时按原样放回：原来没标过的删掉那一行 */
function restoreStatuses(db, rows) {
  const save = db.prepare('INSERT INTO library_item_statuses(item_id,status) VALUES(?,?) ON CONFLICT(item_id) DO UPDATE SET status=excluded.status');
  const clear = db.prepare('DELETE FROM library_item_statuses WHERE item_id=?');
  for (const [item, status] of rows) if (status) save.run(item, status); else clear.run(item);
}

/* 不从请求收取文件名。只认本机绝对路径，排除 UNC、设备路径、网址和相对路径。 */
function local(file) {
  return typeof file === 'string' && !/["\x00-\x1f]/.test(file) && (process.platform === 'win32'
    ? /^[A-Za-z]:[\\/]/.test(file) : file.startsWith('/') && !file.startsWith('//'));
}

function directory(root, row) {
  let file = row.executable;
  if (file === undefined) {
    if (!['', 'local', 'hosted'].includes(row.source) || (row.local_path && !local(row.local_path))) return '';
    try { file = require('./novel/library.cjs').sourceFileForRow(root, row); }
    catch { return ''; }
  }
  if (!local(file)) return '';
  const info = stat(file);
  if (row.executable === undefined && info?.isDirectory()) return file;
  return info?.isFile() ? path.dirname(file) : '';
}

async function openDirectory(db, root, { item }) {
  const folder = directory(root, lookup(db, true)(item));
  if (!folder) throw Error('LIBRARY_DIRECTORY_MISSING');
  try {
    const real = fs.realpathSync(folder);
    if (!local(real) || !fs.statSync(real).isDirectory()) throw Error();
    await explorer.open(real);
  } catch { throw Error('LIBRARY_DIRECTORY_OPEN_FAILED'); }
  return { opened: true };
}

module.exports = { setStatus, restoreStatuses, openDirectory, directory };
