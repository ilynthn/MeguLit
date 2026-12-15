// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The user's own marks on a work in the library (2026-12-14, owner): 收藏 (favorite), 我的评价 (one review) and 笔记 (notes).
   A work is {kind, id}: kind 'game' (games.id) or 'book' (novels.id). Everything stays in this PC's megulit.sqlite: nothing
   is uploaded or shared. The tables are new and only ever added to, so there is nothing to migrate; a failed write throws
   to the one control that asked and leaves the rest of the page alone. */
const KINDS = new Set(['game', 'book']);

function ensure(db) {
  db.exec('CREATE TABLE IF NOT EXISTS library_favorites(kind TEXT NOT NULL,item_id TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(kind,item_id))');
  db.exec('CREATE TABLE IF NOT EXISTS library_reviews(kind TEXT NOT NULL,item_id TEXT NOT NULL,text TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(kind,item_id))');
  db.exec('CREATE TABLE IF NOT EXISTS library_notes(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,item_id TEXT NOT NULL,text TEXT NOT NULL,at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS library_notes_work ON library_notes(kind,item_id)');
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

const REVIEW_MAX = 4000, NOTE_MAX = 2000;
const now = () => Math.floor(Date.now() / 1000);
function body(request, max) {
  const text = String(request?.text ?? '').replace(/\r\n?/g, '\n').trim();
  if (text.length > max) throw Error('TEXT_TOO_LONG');
  return text;
}

/* library_marks {kind,id} → {favorite, review:{text,at}|null, notes:[{id,text,at}] newest first} */
function marks(db, request) {
  const { kind, id } = work(request);
  ensure(db);
  const review = db.prepare('SELECT text,at FROM library_reviews WHERE kind=? AND item_id=?').get(kind, id);
  const notes = db.prepare('SELECT id,text,at FROM library_notes WHERE kind=? AND item_id=? ORDER BY at DESC,id DESC').all(kind, id);
  return { ...favorite(db, { kind, id }), review: review ? { text: review.text, at: review.at } : null, notes: notes.map(n => ({ id: n.id, text: n.text, at: n.at })) };
}

/* library_review_set {kind,id,text} → marks; an empty text takes the review away */
function setReview(db, request) {
  const { kind, id } = work(request), text = body(request, REVIEW_MAX);
  ensure(db);
  if (text) db.prepare('INSERT INTO library_reviews(kind,item_id,text,at) VALUES(?,?,?,?) ON CONFLICT(kind,item_id) DO UPDATE SET text=excluded.text,at=excluded.at').run(kind, id, text, now());
  else db.prepare('DELETE FROM library_reviews WHERE kind=? AND item_id=?').run(kind, id);
  return marks(db, { kind, id });
}

/* library_note_add {kind,id,text} → marks */
function addNote(db, request) {
  const { kind, id } = work(request), text = body(request, NOTE_MAX);
  if (!text) throw Error('EMPTY_NOTE');
  ensure(db);
  db.prepare('INSERT INTO library_notes(kind,item_id,text,at) VALUES(?,?,?,?)').run(kind, id, text, now());
  return marks(db, { kind, id });
}

/* library_note_delete {kind,id,note} → marks; only a note of that work */
function deleteNote(db, request) {
  const { kind, id } = work(request);
  ensure(db);
  db.prepare('DELETE FROM library_notes WHERE id=? AND kind=? AND item_id=?').run(Number(request.note) || 0, kind, id);
  return marks(db, { kind, id });
}

module.exports = { ensure, favorite, setFavorite, marks, setReview, addNote, deleteNote };
