-- SPDX-License-Identifier: GPL-3.0-or-later
-- 2026-12-10 shared game profiles (relay/src/game-memory.js, core/game-memory-share.cjs). Applies after 0045.
-- game_memory_submissions: what players' models filled in, waiting for our review; one row per game and reporter (a salted hash
-- of the IP, as the other report tables), a newer one replaces it. Only characters and terms, no lines of any script.
-- game_memory_signed: the one document per game we checked and signed offline; the relay holds no signing key.
CREATE TABLE IF NOT EXISTS game_memory_submissions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  game_key   TEXT NOT NULL,
  reporter   TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(game_key, reporter)
);
CREATE INDEX IF NOT EXISTS game_memory_submissions_key ON game_memory_submissions(game_key, created_at);
CREATE TABLE IF NOT EXISTS game_memory_signed (
  game_key   TEXT PRIMARY KEY,
  rev        INTEGER NOT NULL,
  body       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
