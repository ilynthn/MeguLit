// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Bangumi 同步自己的表，都是新加的，第一次连接时才建；原有的表一列不改。
   bangumi_collections  上次拉到的收藏（Bangumi 那边现在是什么）
   bangumi_base         每个条目上次对过之后，两边各是什么
   bangumi_journal      每次同步改了什么、改之前是什么，撤回用
   bangumi_skipped      用户说「这部不同步」的库条目
   library_ratings      我的评分（1–10）
   library_status_times 库状态最后一次是什么时候改的，由触发器记，谁改的都算 */
const NOW = "CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)";
const SCHEMA = `
CREATE TABLE IF NOT EXISTS bangumi_collections (
  subject_id INTEGER PRIMARY KEY, subject_type INTEGER NOT NULL, collect INTEGER NOT NULL, rate INTEGER NOT NULL DEFAULT 0,
  ep INTEGER NOT NULL DEFAULT 0, vol INTEGER NOT NULL DEFAULT 0, private INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL DEFAULT '', name_cn TEXT NOT NULL DEFAULT '', date TEXT NOT NULL DEFAULT '', cover TEXT NOT NULL DEFAULT '',
  eps INTEGER NOT NULL DEFAULT 0, volumes INTEGER NOT NULL DEFAULT 0, pull INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS bangumi_collections_by_type ON bangumi_collections(subject_type, updated_at);
CREATE TABLE IF NOT EXISTS bangumi_base (subject_id INTEGER PRIMARY KEY, local TEXT NOT NULL, remote TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bangumi_journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT, run INTEGER NOT NULL, subject_id INTEGER NOT NULL, side TEXT NOT NULL,
  title TEXT NOT NULL, before TEXT NOT NULL, after TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS bangumi_skipped (item_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS library_ratings (item_id TEXT PRIMARY KEY, rate INTEGER NOT NULL CHECK(rate BETWEEN 1 AND 10), at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS library_status_times (item_id TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE TRIGGER IF NOT EXISTS library_status_added AFTER INSERT ON library_item_statuses
  BEGIN INSERT INTO library_status_times VALUES (NEW.item_id, ${NOW}) ON CONFLICT(item_id) DO UPDATE SET at=excluded.at; END;
CREATE TRIGGER IF NOT EXISTS library_status_changed AFTER UPDATE OF status ON library_item_statuses WHEN OLD.status IS NOT NEW.status
  BEGIN INSERT INTO library_status_times VALUES (NEW.item_id, ${NOW}) ON CONFLICT(item_id) DO UPDATE SET at=excluded.at; END;
`;
const KEEP_RUNS = 20;

const ensure = db => { db.exec(SCHEMA); return db; };

function transaction(db, work) {
  /* 套着用时跟外面那一层一起提交 */
  if (db.isTransaction) return work();
  db.exec('BEGIN IMMEDIATE');
  try { const result = work(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}

const COLUMNS = ['subject_type', 'collect', 'rate', 'ep', 'vol', 'private', 'updated_at', 'name', 'name_cn', 'date', 'cover', 'eps', 'volumes', 'pull'];
function saveCollections(db, items, pull) {
  const put = db.prepare(`INSERT INTO bangumi_collections(subject_id,${COLUMNS}) VALUES(?${',?'.repeat(COLUMNS.length)})
    ON CONFLICT(subject_id) DO UPDATE SET ${COLUMNS.map(column => `${column}=excluded.${column}`)}`);
  transaction(db, () => { for (const c of items) put.run(c.id, c.type, c.collect, c.rate, c.ep, c.vol, c.private ? 1 : 0, c.updatedAt, c.name, c.nameCn, c.date, c.cover, c.eps, c.volumes, pull); });
}
const row = r => r && { id: r.subject_id, type: r.subject_type, collect: r.collect, rate: r.rate, ep: r.ep, vol: r.vol, private: !!r.private,
  updatedAt: r.updated_at, name: r.name, nameCn: r.name_cn, date: r.date, cover: r.cover, eps: r.eps, volumes: r.volumes };
const collection = (db, id) => row(db.prepare('SELECT * FROM bangumi_collections WHERE subject_id=?').get(id)) || null;
const forget = (db, id) => db.prepare('DELETE FROM bangumi_collections WHERE subject_id=?').run(id);
/* 整份拉完才清掉这次没见到的，中途断开不会把收藏当成删了 */
const finishPull = (db, type, pull) => db.prepare('DELETE FROM bangumi_collections WHERE subject_type=? AND pull<>?').run(type, pull);

function base(db, id) {
  const found = db.prepare('SELECT * FROM bangumi_base WHERE subject_id=?').get(id);
  return found ? { local: JSON.parse(found.local), remote: JSON.parse(found.remote), at: found.at } : null;
}
/* 记下两边已经一样的字段；还没定下来的字段保持上次的样子，下次照旧算「两边都改过」 */
function settle(db, id, fields, local, remote, { all = false } = {}) {
  const old = base(db, id) || { local: {}, remote: {}, at: 0 };
  let any = false;
  for (const field of fields) {
    const mine = local[field] ?? null, theirs = remote[field] ?? null;
    if (!all && (mine !== theirs || mine == null)) continue;
    if (old.local[field] === mine && old.remote[field] === theirs && field in old.local) continue;
    old.local[field] = mine; old.remote[field] = theirs; any = true;
  }
  if (any || all) saveBase(db, id, old.local, old.remote);
}
const saveBase = (db, id, local, remote, at = Date.now()) => db.prepare(`INSERT INTO bangumi_base VALUES (?,?,?,?)
  ON CONFLICT(subject_id) DO UPDATE SET local=excluded.local, remote=excluded.remote, at=excluded.at`).run(id, JSON.stringify(local), JSON.stringify(remote), at);

const journal = (db, run, entry) => Number(db.prepare('INSERT INTO bangumi_journal(run,subject_id,side,title,before,after) VALUES (?,?,?,?,?,?)')
  .run(run, entry.id, entry.side, entry.title, JSON.stringify(entry.before), JSON.stringify(entry.after)).lastInsertRowid);
const dropJournal = (db, id) => db.prepare('DELETE FROM bangumi_journal WHERE id=?').run(id);
function lastRun(db) {
  const run = db.prepare('SELECT MAX(run) run FROM bangumi_journal WHERE undone=0').get().run;
  if (!run) return null;
  return { run, entries: db.prepare('SELECT * FROM bangumi_journal WHERE run=? AND undone=0 ORDER BY id DESC').all(run)
    .map(r => ({ key: r.id, id: r.subject_id, side: r.side, title: r.title, before: JSON.parse(r.before), after: JSON.parse(r.after) })) };
}
const undone = (db, key) => db.prepare('UPDATE bangumi_journal SET undone=1 WHERE id=?').run(key);
const trimJournal = db => db.prepare(`DELETE FROM bangumi_journal WHERE run NOT IN (SELECT DISTINCT run FROM bangumi_journal ORDER BY run DESC LIMIT ${KEEP_RUNS})`).run();

/* 换了账号：上一个账号的收藏和对照记录不能拿来比。库的状态和我的评分是用户的，留着 */
const wipe = db => transaction(db, () => { for (const table of ['bangumi_collections', 'bangumi_base', 'bangumi_journal']) db.exec('DELETE FROM ' + table); });

module.exports = { ensure, transaction, saveCollections, collection, row, forget, finishPull, base, saveBase, settle, journal, dropJournal, lastRun, undone, trimJournal, wipe };
