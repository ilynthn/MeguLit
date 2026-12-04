// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// These views are the display side of the local learning store. Sync, backups,
// Anki updates and game management continue to use the original tables.
const sourceTables = ['examples', 'saved_sentences', 'reading_sessions', 'reading_events', 'lookup_events'];

function install(db) {
  const views = sourceTables.map(table => `
    CREATE VIEW IF NOT EXISTS visible_${table} AS
    SELECT r.* FROM ${table} r WHERE NOT EXISTS (
      SELECT 1 FROM games g WHERE g.hidden_at IS NOT NULL AND g.id=r.game_id
    ) AND (r.game_id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM games g WHERE g.hidden_at IS NOT NULL AND g.title=(
        CASE WHEN json_valid(r.original) AND json_extract(r.original,'$.bookId') IS NULL
        THEN COALESCE(json_extract(r.original,'$.game'),json_extract(r.original,'$.sync.game')) END
      ) COLLATE NOCASE
    ));`);
  db.exec(views.join('\n') + `
    CREATE INDEX IF NOT EXISTS examples_by_word_game ON examples(word_id,game_id);
    CREATE VIEW IF NOT EXISTS visible_vocabulary AS
    SELECT v.* FROM vocabulary v WHERE NOT EXISTS (SELECT 1 FROM examples e WHERE e.word_id=v.id)
      OR EXISTS (SELECT 1 FROM visible_examples e WHERE e.word_id=v.id);
  `);
}

module.exports = { install };
