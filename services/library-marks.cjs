// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The user's own marks on a work in the library (2026-12-14, owner): 收藏 (favorite) now; 笔记 and 我的评价 join this file.
   A work is {kind, id}: kind 'game' (games.id) or 'book' (novels.id). Everything stays in this PC's megulit.sqlite: nothing
   is uploaded or shared. The tables are new and only ever added to, so there is nothing to migrate; a failed write throws
   to the one control that asked and leaves the rest of the page alone. */
const KINDS = new Set(['game', 'book']);

function ensure(db) {
  db.exec('CREATE TABLE IF NOT EXISTS library_favorites(kind TEXT NOT NULL,item_id TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(kind,item_id))');
}

function work(request) {
  const kind = String(request?.kind || ''), id = String(request?.id || '');
  if (!KINDS.has(kind) || !id || id.length > 200) throw Error('INVALID_WORK');
  return { kind, id };
}

/* library_favorite {kind,id} → {favorite, at} */
function favorite(db, request) {
  const { kind, id } = work(request);
  ensure(db);
  const row = db.prepare('SELECT at FROM library_favorites WHERE kind=? AND item_id=?').get(kind, id);
  return { favorite: Boolean(row), at: row ? row.at : 0 };
}

/* library_favorite_set {kind,id,on} → the new state */
function setFavorite(db, request) {
  const { kind, id } = work(request);
  ensure(db);
  if (request.on) db.prepare('INSERT OR IGNORE INTO library_favorites(kind,item_id,at) VALUES(?,?,?)').run(kind, id, Math.floor(Date.now() / 1000));
  else db.prepare('DELETE FROM library_favorites WHERE kind=? AND item_id=?').run(kind, id);
  return favorite(db, { kind, id });
}

module.exports = { ensure, favorite, setFavorite };
