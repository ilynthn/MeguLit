-- SPDX-License-Identifier: GPL-3.0-or-later
-- Derive the bucket from the document, including previously signed documents.
CREATE TABLE auto_profile_picks_new (
  layer TEXT NOT NULL,
  game_key TEXT NOT NULL,
  stamp TEXT NOT NULL,
  body TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  signed_stamp TEXT NOT NULL DEFAULT '',
  engine TEXT GENERATED ALWAYS AS (CASE WHEN layer='game' THEN lower(trim(coalesce(json_extract(body,'$.engine'),''))) ELSE '' END) VIRTUAL,
  UNIQUE (layer, game_key, engine)
);
INSERT INTO auto_profile_picks_new (layer, game_key, stamp, body, rev, updated_at, signed_stamp)
  SELECT layer, game_key, stamp, body, rev, updated_at, signed_stamp FROM auto_profile_picks;
DROP TABLE auto_profile_picks;
ALTER TABLE auto_profile_picks_new RENAME TO auto_profile_picks;

CREATE TABLE game_diffs_new (
  layer TEXT NOT NULL,
  game_key TEXT NOT NULL,
  source TEXT NOT NULL,
  body TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  withdrawn_at INTEGER,
  engine TEXT GENERATED ALWAYS AS (CASE WHEN layer='game' THEN lower(trim(coalesce(json_extract(body,'$.engine'),''))) ELSE '' END) VIRTUAL,
  UNIQUE (layer, game_key, source, engine)
);
INSERT INTO game_diffs_new (layer, game_key, source, body, rev, updated_at, withdrawn_at)
  SELECT layer, game_key, source, body, rev, updated_at, withdrawn_at FROM game_diffs;
DROP TABLE game_diffs;
ALTER TABLE game_diffs_new RENAME TO game_diffs;

CREATE TRIGGER ordinary_pause_insert BEFORE INSERT ON game_diffs
WHEN NEW.withdrawn_at IS NULL AND json_extract(NEW.body,'$.signature.keyId') GLOB 'ordinary-*'
 AND (SELECT enabled FROM ordinary_publish_policy WHERE id=1)=0 BEGIN
 SELECT RAISE(ABORT,'ORDINARY_PUBLISH_PAUSED');
END;
CREATE TRIGGER ordinary_pause_update BEFORE UPDATE ON game_diffs
WHEN NEW.withdrawn_at IS NULL AND json_extract(NEW.body,'$.signature.keyId') GLOB 'ordinary-*'
 AND (SELECT enabled FROM ordinary_publish_policy WHERE id=1)=0 BEGIN
 SELECT RAISE(ABORT,'ORDINARY_PUBLISH_PAUSED');
END;
