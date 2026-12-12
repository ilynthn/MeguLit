'use strict';
const fs=require('node:fs'),path=require('node:path');
function migrateSeries(db,root){
 migrateV1(db,root);
 /* 2026-12-12 v2, additive: series.name_locked = the user renamed this 合集, so automatic naming leaves it; vndb_works.title, alttitle
    and relations (game-metadata.cjs, which works form a series). Rows that exist keep every value (0: not locked, NULL: relations not
    asked yet). One transaction: a failed run rolls back all of it and leaves both tables as they were, and the next open tries again. */
 const works=require('./game-metadata.cjs');
 if(db.prepare("SELECT value FROM meta WHERE key='series-schema-v2'").get()&&!works.missingColumns(db).length)return;
 try{db.exec('BEGIN IMMEDIATE');
  if(!db.prepare('PRAGMA table_info(series)').all().some(c=>c.name==='name_locked'))db.exec('ALTER TABLE series ADD COLUMN name_locked INTEGER NOT NULL DEFAULT 0');
  works.migrate(db);
  db.exec("INSERT OR REPLACE INTO meta VALUES('series-schema-v2','1');COMMIT;");}catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
function migrateV1(db,root){
 if(db.prepare("SELECT value FROM meta WHERE key='series-schema-v1'").get())return;
 // Only additive tables. Preserve a consistent SQLite checkpoint before touching a populated library.
 if(db.prepare('SELECT COUNT(*) n FROM games').get().n){const folder=path.join(root,'migration','checkpoints');fs.mkdirSync(folder,{recursive:true});const file=path.join(folder,'before-series-'+Date.now()+'.sqlite');db.exec("VACUUM INTO '"+file.replace(/'/g,"''")+"'");}
 try{db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS series(id TEXT PRIMARY KEY,name TEXT NOT NULL,original_name TEXT NOT NULL DEFAULT '',aliases TEXT NOT NULL DEFAULT '[]',developer TEXT NOT NULL DEFAULT '',cover TEXT NOT NULL DEFAULT '',recognition_key TEXT UNIQUE,sort_mode TEXT NOT NULL DEFAULT 'custom',source TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS series_memberships(game_id TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE,story_order REAL,release_order REAL,released_on TEXT NOT NULL DEFAULT '',edition TEXT NOT NULL DEFAULT '',custom_order REAL NOT NULL,source TEXT NOT NULL,evidence TEXT NOT NULL DEFAULT '');
 CREATE INDEX IF NOT EXISTS series_members ON series_memberships(series_id,custom_order);
 CREATE TABLE IF NOT EXISTS series_overrides(game_id TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,blocked INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS series_suggestions(game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,series_key TEXT NOT NULL,evidence TEXT NOT NULL,confidence REAL NOT NULL,PRIMARY KEY(game_id,series_key));
 CREATE TABLE IF NOT EXISTS series_ignored(game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,series_key TEXT NOT NULL,PRIMARY KEY(game_id,series_key));
 INSERT OR REPLACE INTO meta VALUES('series-schema-v1','1');COMMIT;`);}catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
module.exports={migrateSeries};
