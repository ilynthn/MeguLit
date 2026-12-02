// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const path = require('node:path');
const { readJSON } = require('../store.cjs');
const { languageOf } = require('./editions.cjs');

const { READ_RATE } = require('../reading-statistics.cjs');
const MAX_PASSAGES = 12;
const MAX_TEXT = 800;

function enabled(root) {
  return readJSON(path.join(root, 'data', 'config', 'native-preferences.json'))?.history_enabled !== false;
}

function boundedText(value) {
  if (typeof value !== 'string') return '';
  return value.slice(0, MAX_TEXT).replace(/[\uD800-\uDBFF]$/, '').replace(/\0/g, '').trim();
}

function number(value, maximum = 0x7fffffff) {
  return Math.max(0, Math.min(maximum, Math.round(Number(value) || 0)));
}

function recordBatch(db, root, request) {
  const { history } = request;
  const { sessionId, sequence } = history;
  const id = String(request.id || '');
  if (typeof sessionId !== 'string' || !/^[a-f0-9-]{32,36}$/.test(sessionId) ||
      !Number.isSafeInteger(sequence) || sequence < 1) throw Error('NOVEL_HISTORY_BATCH');
  const book = db.prepare("SELECT title, local_path, languages FROM novels WHERE id=? AND status='active'").get(id);
  if (!book) throw Error('NOVEL_NOT_FOUND');
  const saveHistory = enabled(root);
  const measured = history.measured === true;
  let seconds = number(request.seconds, 21600);
  let characters = measured ? 0 : number(request.characters, 500000);
  const passages = saveHistory && Array.isArray(history.passages) ? history.passages.slice(0, MAX_PASSAGES) : [];
  if (!seconds && !characters && !passages.length) return { recorded: false, historyEnabled: saveHistory };
  const now = Math.floor(Date.now() / 1000);
  const ended = Math.max(1, Math.min(now, Number(history.endedAt) || now));
  const started = Math.max(1, Math.min(ended, Number(history.startedAt) || ended - seconds));
  const format = path.extname(book.local_path || '').slice(1).toLowerCase();
  const bilingual = history.bilingual === true && format !== 'pdf' && languageOf(book) === 'ja';

  db.exec('BEGIN IMMEDIATE');
  try {
    const prior = db.prepare('SELECT novel_id FROM novel_reading_batches WHERE session_id=? LIMIT 1').get(sessionId);
    if (prior && prior.novel_id !== id) throw Error('NOVEL_HISTORY_BATCH');
    const claimed = db.prepare('INSERT OR IGNORE INTO novel_reading_batches(session_id,sequence,novel_id) VALUES (?,?,?)')
      .run(sessionId, sequence, id);
    if (!claimed.changes) {
      db.exec('COMMIT');
      return { recorded: false, duplicate: true, historyEnabled: saveHistory };
    }
    if (saveHistory) {
      const session = db.prepare(`INSERT INTO novel_reading_sessions(id,novel_id,title,format,started_at,ended_at,bilingual,measured)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).run(sessionId, id, book.title, format, started, ended, Number(bilingual), Number(measured));
      const insert = db.prepare(`INSERT INTO novel_reading_dialogue
        (session_id,locator,text,translation,read_at,chapter_idx,char_offset,page) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(session_id,locator) DO NOTHING`);
      const fillTranslation = db.prepare(`UPDATE novel_reading_dialogue SET translation=?
        WHERE session_id=? AND locator=? AND translation=''`);
      // Store only counters in the sync projection. Group the observation timestamps before the transaction commits.
      const days = new Map();
      function daily(at) {
        const d = new Date(at * 1000);
        const day = [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
        if (!days.has(day)) days.set(day, { seconds: 0, characters: 0, sentences: 0, sessions: 0 });
        return days.get(day);
      }
      if (measured && session.changes) daily(started).sessions++;
      let inserted = 0;
      for (const passage of passages) {
        const locator = passage?.key;
        const text = boundedText(passage?.text);
        const translation = boundedText(passage?.translation);
        if (typeof locator !== 'string' || !/^[\d:]{1,64}$/.test(locator) || !/[\p{L}\p{N}]/u.test(text)) continue;
        const { chapterIdx, charOffset, page } = passage;
        const readAt = Math.max(started, Math.min(ended, Number(passage.readAt) || ended));
        const row = insert.run(sessionId, locator, text, translation, readAt,
          number(chapterIdx), number(charOffset), number(page));
        inserted += row.changes;
        if (measured && row.changes) {
          daily(readAt).sentences++;
          characters += [...text.replace(/\s+/gu, '')].length;
        }
        if (!row.changes && translation) fillTranslation.run(translation, sessionId, locator);
      }
      if (measured) {
        const previous = db.prepare('SELECT started_at,active_seconds,characters,measured FROM novel_reading_sessions WHERE id=?').get(sessionId);
        if (!previous.measured) throw Error('NOVEL_HISTORY_BATCH');
        seconds = Math.min(seconds, Math.max(0, ended - previous.started_at - previous.active_seconds));
        characters = Math.min(characters, Math.max(0, (previous.active_seconds + seconds) * READ_RATE - previous.characters));
        const totals = daily(ended);
        totals.seconds += seconds;
        totals.characters += characters;
        const add = db.prepare(`INSERT INTO novel_reading_days(device,book_id,day,title,seconds,characters,sentences,sessions)
          VALUES('',?,?,?,?,?,?,?) ON CONFLICT(device,book_id,day) DO UPDATE SET title=excluded.title,
          seconds=seconds+excluded.seconds,characters=characters+excluded.characters,
          sentences=sentences+excluded.sentences,sessions=sessions+excluded.sessions`);
        for (const [day, r] of days) {
          if (r.seconds || r.characters || r.sentences || r.sessions) add.run(id,day,book.title,r.seconds,r.characters,r.sentences,r.sessions);
        }
      }
      const progress = history.progress;
      db.prepare(`UPDATE novel_reading_sessions SET
        active_seconds=active_seconds+?,characters=characters+?,
        sentences=sentences+?,
        ended_at=MAX(ended_at,?),
        chapter_idx=CASE WHEN ? IS NOT NULL AND ended_at<=? THEN ? ELSE chapter_idx END,
        char_offset=CASE WHEN ? IS NOT NULL AND ended_at<=? THEN ? ELSE char_offset END,
        page=CASE WHEN ? IS NOT NULL AND ended_at<=? THEN ? ELSE page END,
        percent=CASE WHEN ? IS NOT NULL AND ended_at<=? THEN ? ELSE percent END
        WHERE id=?`).run(seconds, characters, inserted, ended,
          progress ? 1 : null, ended, number(progress?.chapterIdx),
          progress ? 1 : null, ended, number(progress?.charOffset),
          progress ? 1 : null, ended, number(progress?.page),
          progress ? 1 : null, ended, Math.max(0, Math.min(1, Number(progress?.percent) || 0)), sessionId);
    }
    if (seconds || characters) {
      const row = db.prepare('INSERT INTO novel_events(novel_id,seconds,characters,occurred_at) VALUES (?,?,?,?)')
        .run(id, seconds, characters, ended);
      db.prepare('UPDATE novel_reading_batches SET event_id=? WHERE session_id=? AND sequence=?')
        .run(row.lastInsertRowid, sessionId, sequence);
    }
    db.exec('COMMIT');
    return { recorded: true, historyEnabled: saveHistory };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

module.exports = { enabled, recordBatch };
