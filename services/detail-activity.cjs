// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「动态」 on a work's detail page (2026-12-15, owner): what happened with this work, newest day first, read from records
   this PC already keeps. Nothing new is recorded and nothing goes online. A work is {kind:'game'|'book', id}.
   Each day (local YYYY-MM-DD, the day as the user lived it) holds at most one event of each type, newest first:
     read       the day's reading: sessions, seconds, characters, lines; a book adds the furthest chapter reached
     words      a game's words met for the first time that day: count, how many are N1–N2, four of them and a line
     sentences  sentences saved that day: count and up to three (text, translation; a game's kept scene file)
     first      a game's first session / a book's day on the shelf (its chapter count and where it came from)
   released is the work's release or publication day as already recorded (VNDB for a game, Bangumi for a book). */
const DAYS = 40, SHOWN = 4, SENTENCES = 3;
const pad = n => String(n).padStart(2, '0');
const dayOf = at => { const d = new Date(at * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const isoDay = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '';

function collector() {
  const days = new Map();
  const slot = (at, type, start) => {
    const day = dayOf(at);
    if (!days.has(day)) days.set(day, new Map());
    const events = days.get(day);
    if (!events.has(type)) events.set(type, { type, at, ...start() });
    const event = events.get(type);
    if (at > event.at) event.at = at;
    return event;
  };
  const list = () => {
    const ordered = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    return { days: ordered.slice(0, DAYS).map(([day, events]) => ({ day, events: [...events.values()].sort((a, b) => b.at - a.at) })), more: ordered.length > DAYS };
  };
  return { slot, list };
}

function reading(slot, sessions, chapterOf) {
  for (const s of sessions) {
    const event = slot(s.started_at, 'read', () => ({ count: 0, seconds: 0, characters: 0, lines: 0 }));
    event.count++;
    event.seconds += Number(s.active_seconds) || 0;
    event.characters += Number(s.characters) || 0;
    event.lines += Number(s.sentences) || 0;
    const chapter = chapterOf?.(s);
    if (Number.isInteger(chapter) && chapter >= 0) event.chapter = Math.max(event.chapter ?? -1, chapter);
  }
}

function saved(slot, rows, extra) {
  for (const row of rows) {
    const event = slot(row.created_at, 'sentences', () => ({ count: 0, items: [] }));
    event.count++;
    if (event.items.length < SENTENCES) event.items.push({ id: row.id, text: row.text, translation: row.translation || '', ...extra(row) });
  }
}

function gameActivity(db, id) {
  const { original } = require('./game-detail.cjs').record(db, id);
  const { slot, list } = collector();
  const sessions = db.prepare('SELECT started_at,active_seconds,characters,sentences FROM reading_sessions WHERE game_id=? AND started_at>0 ORDER BY started_at').all(id);
  reading(slot, sessions);
  if (sessions.length) slot(sessions[0].started_at, 'first', () => ({}));

  let jlpt = null;
  try { jlpt = require('./learning-insights.cjs').loadJlpt(); } catch { /* no level table: the hard-word count is left out */ }
  /* JLPT levels are for Japanese words: an English one never counts as hard */
  const { recorded } = require('./learning-language.cjs');
  const level = w => jlpt && (recorded(w.original) || 'ja') === 'ja' ? (jlpt.byForm.get(w.spelling) || jlpt.byForm.get(w.reading) || null)?.level || '' : '';
  const firstLine = db.prepare('SELECT text,translation FROM examples WHERE word_id=? AND game_id=? AND length(trim(text))>0 ORDER BY created_at,id LIMIT 1');
  const words = db.prepare(`SELECT v.id,v.spelling,v.reading,v.definitions,v.original,MIN(e.created_at) first_at FROM examples e JOIN vocabulary v ON v.id=e.word_id
    WHERE e.game_id=? GROUP BY v.id ORDER BY first_at,v.id`).all(id);
  for (const w of words) {
    const event = slot(w.first_at, 'words', () => ({ count: 0, hard: jlpt ? 0 : null, words: [] }));
    event.count++;
    if (event.hard !== null && /^N[12]$/.test(level(w))) event.hard++;
    if (event.words.length < SHOWN) {
      event.words.push({ spelling: w.spelling, reading: w.reading || '', definitions: w.definitions || '' });
      if (!event.line) { const line = firstLine.get(w.id, id); if (line) event.line = { text: line.text, translation: line.translation || '' }; }
    }
  }

  const { sceneOf } = require('./sentence-scenes.cjs');
  saved(slot, db.prepare('SELECT id,text,translation,created_at,original FROM saved_sentences WHERE game_id=? ORDER BY created_at,id').all(id),
    row => { const scene = sceneOf(row.original); return scene ? { scene: scene.file } : {}; });

  const media = original.media || {}, library = original.library || {};
  return { ...list(), released: isoDay(media.release_date || library.release_date) };
}

function bookActivity(db, root, id) {
  const book = db.prepare("SELECT id,source,chapter_count,added_at FROM novels WHERE id=? AND status='active'").get(id);
  if (!book) throw Error('NOVEL_NOT_FOUND');
  const { slot, list } = collector();
  reading(slot, db.prepare('SELECT started_at,active_seconds,characters,sentences,chapter_idx FROM novel_reading_sessions WHERE novel_id=? AND started_at>0 ORDER BY started_at').all(id),
    s => s.chapter_idx == null ? null : Number(s.chapter_idx));
  saved(slot, db.prepare('SELECT id,text,translation,chapter_title,created_at FROM novel_excerpts WHERE novel_id=? ORDER BY created_at,id').all(id),
    row => row.chapter_title ? { chapter: row.chapter_title } : {});
  /* where the reader stands now is kept apart from the sessions (novel_progress): it lands on the day it was saved */
  const progress = db.prepare('SELECT chapter_idx,updated_at FROM novel_progress WHERE novel_id=?').get(id);
  if (progress?.updated_at > 0) {
    const event = slot(progress.updated_at, 'read', () => ({ count: 0, seconds: 0, characters: 0, lines: 0 }));
    event.chapter = Math.max(event.chapter ?? -1, Number(progress.chapter_idx) || 0);
  }
  const chapters = Number(book.chapter_count) || 0;
  if (book.added_at > 0) slot(book.added_at, 'first', () => ({ chapters, source: book.source || '' }));
  const online = require('./novel/library.cjs').readOnlineInfo(root, id);
  return { ...list(), chapters, released: isoDay(online?.date) };
}

/* detail_activity {kind,id} → {days:[{day, events}], more, released} */
function activity(db, root, request) {
  const kind = String(request?.kind || ''), id = String(request?.id || '');
  if (!id) throw Error('INVALID_WORK');
  if (kind === 'game') return gameActivity(db, id);
  if (kind === 'book') return bookActivity(db, root, id);
  throw Error('INVALID_WORK');
}

module.exports = { activity, dayOf };
