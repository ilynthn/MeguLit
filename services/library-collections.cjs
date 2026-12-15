// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 作品库的合集（统一库阶段 3）：用户自己建的合集，成员可以是游戏也可以是书，一部作品可以同时在几个合集里（Steam 的收藏夹）。
   动态合集也存在这里：rules 存筛选条件，成员由页面按条件现算，items 不用。

   两张新表，纯新增：不改、不读、不搬任何旧表。游戏的系列 / 版本合集仍归 services/series.cjs（series 表），书架的分组仍归
   书架自己（megulit-novel-shelf-layout）；作品库把它们照旧显示成一张叠起来的卡，不复制进这里，免得同一份分组有两个主人。

   成员 id 带类型前缀：game:<游戏 id>、book:<书架的书 id>。游戏或书删掉以后这里的行不删，页面只是不显示它（同一部作品再加回库里时
   还在原来的合集里）；用户把它移出合集时才删行。

   library_collection_import：把页面里存的旧数据（阶段 1 存在 localStorage 的动态合集）一次搬进来。key 记在 meta 表里，
   同一个 key 只搬一次；整批在一个事务里，失败时一行都不写、meta 也不记，页面继续用 localStorage 里的原数据，下次打开再试。
   localStorage 里的原数据不删。 */
const crypto = require('node:crypto');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS library_collections (id TEXT PRIMARY KEY, name TEXT NOT NULL, rules TEXT, position INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS library_collection_items (collection_id TEXT NOT NULL, item_id TEXT NOT NULL, position INTEGER NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (collection_id, item_id));
CREATE INDEX IF NOT EXISTS library_collection_items_by_item ON library_collection_items(item_id);
`;
const MAX_COLLECTIONS = 500, MAX_ITEMS = 5000;
const ITEM = /^(game|book):[^\x00-\x1f]{1,300}$/;

function ensure(db) { db.exec(SCHEMA); }
function name(value) {
  if (typeof value !== 'string') throw Error('COLLECTION_INVALID');
  const clean = value.trim();
  if (!clean || clean.length > 60 || /[\x00-\x1f]/.test(clean)) throw Error('COLLECTION_INVALID');
  return clean;
}
function items(list, { empty = false } = {}) {
  if (list == null && empty) return [];
  if (!Array.isArray(list) || list.length > MAX_ITEMS || (!empty && !list.length)) throw Error('COLLECTION_INVALID');
  const unique = [...new Set(list.map(String))];
  if (unique.some(id => !ITEM.test(id))) throw Error('COLLECTION_INVALID');
  return unique;
}
function rules(value) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw Error('COLLECTION_INVALID');
  const text = JSON.stringify(value);
  if (text.length > 20000) throw Error('COLLECTION_INVALID');
  return text;
}
function row(db, id) {
  const found = db.prepare('SELECT * FROM library_collections WHERE id=?').get(String(id));
  if (!found) throw Error('COLLECTION_NOT_FOUND');
  return found;
}
function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const value = fn(); db.exec('COMMIT'); return value; } catch (error) { try { db.exec('ROLLBACK'); } catch {} throw error; }
}
function add(db, id, list, at = Date.now()) {
  let position = db.prepare('SELECT COALESCE(MAX(position),0) n FROM library_collection_items WHERE collection_id=?').get(id).n;
  const insert = db.prepare('INSERT OR IGNORE INTO library_collection_items(collection_id,item_id,position,added_at) VALUES(?,?,?,?)');
  let added = 0;
  for (const item of list) added += Number(insert.run(id, item, ++position, at).changes);
  return added;
}
function create(db, value, at = Date.now()) {
  if (db.prepare('SELECT COUNT(*) n FROM library_collections').get().n >= MAX_COLLECTIONS) throw Error('COLLECTION_LIMIT');
  const id = 'lc-' + crypto.randomUUID();
  const position = db.prepare('SELECT COALESCE(MAX(position),0) n FROM library_collections').get().n + 1;
  const ruleText = rules(value.rules);
  const members = ruleText ? [] : items(value.items, { empty: true });
  db.prepare('INSERT INTO library_collections(id,name,rules,position,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(id, name(value.name), ruleText, position, at, at);
  add(db, id, members, at);
  return id;
}

function snapshot(db) {
  const members = new Map();
  for (const item of db.prepare('SELECT collection_id,item_id FROM library_collection_items ORDER BY collection_id,position').all()) {
    if (!members.has(item.collection_id)) members.set(item.collection_id, []);
    members.get(item.collection_id).push(item.item_id);
  }
  const imports = db.prepare("SELECT key FROM meta WHERE key LIKE 'library-collections-import:%'").all().map(one => one.key.slice('library-collections-import:'.length));
  return {
    collections: db.prepare('SELECT * FROM library_collections ORDER BY position,created_at').all().map(one => {
      let parsed = null;
      try { parsed = one.rules ? JSON.parse(one.rules) : null; } catch {}
      return { id: one.id, name: one.name, rules: parsed, dynamic: !!one.rules, items: parsed ? [] : (members.get(one.id) || []), createdAt: one.created_at, updatedAt: one.updated_at };
    }),
    imports
  };
}

function handle(db, root, request) {
  ensure(db);
  const r = request || {};
  if (r.action === 'library_collections') return snapshot(db);
  return transaction(db, () => {
    const at = Date.now();
    if (r.action === 'library_collection_create') return { id: create(db, r, at) };
    if (r.action === 'library_collection_rename') {
      row(db, r.id);
      db.prepare('UPDATE library_collections SET name=?,updated_at=? WHERE id=?').run(name(r.name), at, String(r.id));
      return { id: String(r.id) };
    }
    if (r.action === 'library_collection_delete') {
      const found = row(db, r.id);
      const gone = db.prepare('SELECT item_id FROM library_collection_items WHERE collection_id=? ORDER BY position').all(found.id).map(one => one.item_id);
      db.prepare('DELETE FROM library_collection_items WHERE collection_id=?').run(found.id);
      db.prepare('DELETE FROM library_collections WHERE id=?').run(found.id);
      /* 页面拿它做「撤销」：原样再建一个 */
      let parsed = null;
      try { parsed = found.rules ? JSON.parse(found.rules) : null; } catch {}
      return { deleted: found.id, collection: { name: found.name, rules: parsed, items: gone } };
    }
    if (r.action === 'library_collection_add') {
      const found = row(db, r.id);
      if (found.rules) throw Error('COLLECTION_DYNAMIC');
      const added = add(db, found.id, items(r.items), at);
      db.prepare('UPDATE library_collections SET updated_at=? WHERE id=?').run(at, found.id);
      return { id: found.id, added };
    }
    if (r.action === 'library_collection_remove') {
      const found = row(db, r.id);
      const remove = db.prepare('DELETE FROM library_collection_items WHERE collection_id=? AND item_id=?');
      let removed = 0;
      for (const item of items(r.items)) removed += Number(remove.run(found.id, item).changes);
      db.prepare('UPDATE library_collections SET updated_at=? WHERE id=?').run(at, found.id);
      return { id: found.id, removed };
    }
    if (r.action === 'library_collection_import') {
      const key = String(r.key || '');
      if (!/^[a-z0-9-]{1,40}$/.test(key) || !Array.isArray(r.collections) || r.collections.length > MAX_COLLECTIONS) throw Error('COLLECTION_INVALID');
      const marker = 'library-collections-import:' + key;
      if (db.prepare('SELECT 1 FROM meta WHERE key=?').get(marker)) return { imported: 0, skipped: true };
      const ids = r.collections.map(value => create(db, value || {}, at));
      db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run(marker, String(at));
      return { imported: ids.length, ids };
    }
    throw Error('UNKNOWN_LIBRARY_COLLECTION_ACTION');
  });
}

module.exports = { handle, snapshot, ensure };
