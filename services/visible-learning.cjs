// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// These views are the display side of the local learning store. Sync, backups,
// Anki updates and game management continue to use the original tables.
const sourceTables = ['examples', 'saved_sentences', 'reading_sessions', 'reading_events', 'lookup_events'];

const sourceIsVisible = `NOT EXISTS (
      SELECT 1 FROM games g WHERE g.hidden_at IS NOT NULL AND g.id=r.game_id
    ) AND (r.game_id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM games g WHERE g.hidden_at IS NOT NULL AND g.title=(
        CASE WHEN json_valid(r.original) AND json_extract(r.original,'$.bookId') IS NULL
        THEN COALESCE(json_extract(r.original,'$.game'),json_extract(r.original,'$.sync.game')) END
      ) COLLATE NOCASE
    ))`;

function install(db) {
  const views = sourceTables.map(table => `
    CREATE VIEW IF NOT EXISTS visible_${table} AS
    SELECT r.* FROM ${table} r WHERE ${sourceIsVisible};`);
  db.exec(views.join('\n') + `
    CREATE INDEX IF NOT EXISTS examples_by_word_game ON examples(word_id,game_id);
    /* store.games counts each game's learned words with a subquery by game_id: without this index it scanned every example
       once per game (2000 games x 5000 examples: 0.9 s of every home request) */
    CREATE INDEX IF NOT EXISTS examples_by_game ON examples(game_id,word_id);
    CREATE VIEW IF NOT EXISTS visible_vocabulary AS
    SELECT v.* FROM vocabulary v WHERE NOT EXISTS (SELECT 1 FROM examples e WHERE e.word_id=v.id)
      OR EXISTS (SELECT 1 FROM visible_examples e WHERE e.word_id=v.id);
    CREATE VIEW IF NOT EXISTS visible_word_trash AS
    WITH sources AS (
      SELECT t.id AS trash_id, json_extract(e.value,'$.game_id') AS game_id,
             COALESCE(json_extract(e.value,'$.original'),e.value) AS original
      FROM word_trash t, json_each(t.snapshot,'$.examples') e WHERE e.type='object'
    )
    SELECT t.* FROM word_trash t
    WHERE NOT EXISTS (SELECT 1 FROM sources r WHERE r.trash_id=t.id)
      OR EXISTS (SELECT 1 FROM sources r WHERE r.trash_id=t.id AND ${sourceIsVisible});
  `);
}

module.exports = { install };
