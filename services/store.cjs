// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS library_item_statuses (
  item_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('unplayed','playing','finished','onhold','dropped'))
);
CREATE TABLE IF NOT EXISTS novels (
  id TEXT PRIMARY KEY, source TEXT NOT NULL DEFAULT 'local', remote_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL, author TEXT NOT NULL DEFAULT '', cover TEXT NOT NULL DEFAULT '',
  intro TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', languages TEXT NOT NULL DEFAULT '',
  word_count INTEGER NOT NULL DEFAULT 0, chapter_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active', local_path TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL DEFAULT '', added_at INTEGER NOT NULL, last_opened_at INTEGER,
  original TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS novel_edition_pairs (
  novel_id TEXT PRIMARY KEY, partner_id TEXT UNIQUE, CHECK (novel_id <> partner_id)
);
-- 多语言组：同一部作品的几种语言版本（ja/zh/en/ko…）共用一个 group_id。只有日中两本的旧配对仍留在 novel_edition_pairs，两张表一起读
CREATE TABLE IF NOT EXISTS novel_language_links (
  novel_id TEXT PRIMARY KEY, group_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS novel_chapters (
  novel_id TEXT NOT NULL, idx INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '',
  chars INTEGER NOT NULL DEFAULT 0, cached_at INTEGER, PRIMARY KEY(novel_id,idx)
);
CREATE TABLE IF NOT EXISTS novel_progress (
  novel_id TEXT PRIMARY KEY, chapter_idx INTEGER NOT NULL DEFAULT 0,
  char_offset INTEGER NOT NULL DEFAULT 0, page INTEGER NOT NULL DEFAULT 0,
  percent REAL NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS novel_bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, novel_id TEXT NOT NULL, chapter_idx INTEGER NOT NULL DEFAULT 0,
  char_offset INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS novel_excerpts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, novel_id TEXT NOT NULL, chapter_idx INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL, chapter_title TEXT NOT NULL DEFAULT '', translation TEXT NOT NULL DEFAULT '',
  anki_note_id TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS novel_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, novel_id TEXT NOT NULL, seconds INTEGER NOT NULL DEFAULT 0,
  characters INTEGER NOT NULL DEFAULT 0, occurred_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS novel_reading_sessions (
  id TEXT PRIMARY KEY, novel_id TEXT NOT NULL, title TEXT NOT NULL, format TEXT NOT NULL,
  started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL, active_seconds INTEGER NOT NULL DEFAULT 0,
  characters INTEGER NOT NULL DEFAULT 0, sentences INTEGER NOT NULL DEFAULT 0,
  chapter_idx INTEGER, char_offset INTEGER, page INTEGER, percent REAL, bilingual INTEGER,
  measured INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS novel_reading_days (
  device TEXT NOT NULL, book_id TEXT NOT NULL, day TEXT NOT NULL, title TEXT NOT NULL,
  seconds INTEGER NOT NULL, characters INTEGER NOT NULL, sentences INTEGER NOT NULL, sessions INTEGER NOT NULL,
  PRIMARY KEY(device,book_id,day)
);
CREATE INDEX IF NOT EXISTS novel_reading_days_by_day ON novel_reading_days(day);
CREATE TABLE IF NOT EXISTS novel_reading_batches (
  session_id TEXT NOT NULL, sequence INTEGER NOT NULL, novel_id TEXT NOT NULL, event_id INTEGER UNIQUE,
  PRIMARY KEY(session_id, sequence)
);
CREATE TABLE IF NOT EXISTS novel_reading_dialogue (
  id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL REFERENCES novel_reading_sessions(id),
  locator TEXT NOT NULL, text TEXT NOT NULL, translation TEXT NOT NULL DEFAULT '',
  read_at INTEGER NOT NULL, chapter_idx INTEGER NOT NULL, char_offset INTEGER NOT NULL, page INTEGER NOT NULL,
  UNIQUE(session_id, locator)
);
CREATE INDEX IF NOT EXISTS novel_reading_sessions_by_time ON novel_reading_sessions(started_at);
CREATE INDEX IF NOT EXISTS novel_reading_dialogue_by_time ON novel_reading_dialogue(read_at);
CREATE TRIGGER IF NOT EXISTS grammar_book_translation_edit AFTER UPDATE OF translation ON novel_reading_dialogue
 WHEN OLD.translation IS NOT NEW.translation
 BEGIN INSERT INTO meta(key,value) VALUES('grammar-book-reading-revision',1)
 ON CONFLICT(key) DO UPDATE SET value=value+1; END;
CREATE TABLE IF NOT EXISTS novel_sources (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'wenku', base_url TEXT NOT NULL DEFAULT '',
  cookie TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 0, checked_at INTEGER
);
${require('./game-metadata.cjs').SCHEMA}
CREATE TABLE IF NOT EXISTS novel_classification (
  novel_id TEXT PRIMARY KEY, manual_kind TEXT NOT NULL DEFAULT '', authority_kind TEXT NOT NULL DEFAULT '',
  authority_source TEXT NOT NULL DEFAULT '', file_kind TEXT NOT NULL DEFAULT '', facets TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS novel_events_by_time ON novel_events(occurred_at);
CREATE INDEX IF NOT EXISTS novel_chapters_by_book ON novel_chapters(novel_id,idx);
CREATE TABLE IF NOT EXISTS games (
 id TEXT PRIMARY KEY, legacy_id INTEGER UNIQUE, title TEXT NOT NULL,
 executable TEXT NOT NULL DEFAULT '', cover TEXT NOT NULL DEFAULT '',
 source TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active',
 last_launched_at INTEGER, original TEXT NOT NULL DEFAULT '{}', removed_at INTEGER, hidden_at INTEGER
);
CREATE TABLE IF NOT EXISTS vocabulary (
 id INTEGER PRIMARY KEY, spelling TEXT NOT NULL, reading TEXT NOT NULL,
 definitions TEXT NOT NULL, status INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL, image TEXT, original TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS examples (
 id INTEGER PRIMARY KEY, word_id INTEGER NOT NULL, game_id TEXT,
 text TEXT NOT NULL, translation TEXT, highlight_start INTEGER, highlight_end INTEGER,
 created_at INTEGER, original TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saved_sentences (
 id INTEGER PRIMARY KEY, game_id TEXT, text TEXT NOT NULL,
 translation TEXT, created_at INTEGER NOT NULL, original TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reading_sessions (
 id INTEGER PRIMARY KEY, game_id TEXT, started_at INTEGER NOT NULL,
 ended_at INTEGER, active_seconds INTEGER NOT NULL DEFAULT 0,
 characters INTEGER NOT NULL DEFAULT 0, sentences INTEGER NOT NULL DEFAULT 0,
 original TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS reading_events (
 id INTEGER PRIMARY KEY, session_id INTEGER, game_id TEXT, text TEXT NOT NULL,
 read_at INTEGER NOT NULL, active_seconds INTEGER, original TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS lookup_events (
 id INTEGER PRIMARY KEY, game_id TEXT, word_id INTEGER, surface TEXT NOT NULL,
 occurred_at INTEGER NOT NULL, operation_id TEXT UNIQUE, original TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS preserved_records (
 collection TEXT NOT NULL, record_key TEXT NOT NULL, payload TEXT NOT NULL,
 PRIMARY KEY(collection,record_key)
);
CREATE TABLE IF NOT EXISTS word_trash (
 id INTEGER PRIMARY KEY AUTOINCREMENT, word_id INTEGER NOT NULL, deleted_at INTEGER NOT NULL,
 snapshot TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reading_by_game ON reading_sessions(game_id,started_at);
CREATE INDEX IF NOT EXISTS events_by_time ON reading_events(read_at);
CREATE TRIGGER IF NOT EXISTS grammar_reading_edit AFTER UPDATE OF text,game_id,original,read_at ON reading_events
 WHEN OLD.text IS NOT NEW.text OR OLD.game_id IS NOT NEW.game_id OR OLD.original IS NOT NEW.original OR OLD.read_at IS NOT NEW.read_at
 BEGIN INSERT INTO meta(key,value) VALUES('grammar-reading-revision',1)
 ON CONFLICT(key) DO UPDATE SET value=value+1; END;
CREATE INDEX IF NOT EXISTS lookups_by_time ON lookup_events(occurred_at);
CREATE TABLE IF NOT EXISTS dictionary_entries (id INTEGER PRIMARY KEY, spelling TEXT NOT NULL, reading TEXT NOT NULL, definition TEXT NOT NULL, frequency INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dictionary_forms (form TEXT NOT NULL, entry_id INTEGER NOT NULL, PRIMARY KEY(form,entry_id));
CREATE TABLE IF NOT EXISTS review_events (id INTEGER PRIMARY KEY, word_id INTEGER NOT NULL, reviewed_at INTEGER NOT NULL);
`;
const jsonify = value => JSON.stringify(value, (_, item) => typeof item === 'bigint' ? item.toString() : item instanceof Uint8Array ? { base64: Buffer.from(item).toString('base64') } : item);
const readJSON = (filename, fallback = {}) => require('../core/json-file.cjs').read(filename, fallback);
const safeBasename = filename => path.win32.basename(String(filename || ''));
const gameId = id => id == null ? null : 'game-' + id;

const dedupeMark = new Map();
function openStore(root) {
  const folder = path.join(root, 'data');
  fs.mkdirSync(folder, { recursive: true });
  const brand=require('./brand-migration.cjs');brand.relocateConfig(root);
  const file=brand.databasePath(root),db = new DatabaseSync(file);
  /* 2026-12-08 (owner-approved, docs/perf-baseline.md): write-ahead log. In the old rollback-journal mode every statement outside
     a transaction locked the file again and looked for a hot journal (~90 µs on Windows), and a writer waited for every reader
     (the service, its worker threads, a second process). The mode is stored in the file, so an existing database switches on
     its first open here; it stays a single megulit.sqlite plus -wal/-shm beside it (backup.cjs exports through the SQLite
     backup API and checkpoints before a restore). Commits stay synchronous=FULL, as before. */
  db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  if(migrated.get(file)!==migrationState(db,file)){if(migrateStore(db,root))migrated.set(file,migrationState(db,file));else migrated.delete(file);}
  reconcileRemovedGames(db);
  /* 2026-11-15 the store is opened for every service request, and the duplicate scan reads every game row and its files:
     a CPU profile of the host (沙耶の唄, in-place drawing) showed 25 of 48 s inside dedupe, single stalls up to 3.2 s, which
     held every message behind it (the page's characters arrived in bursts). It runs on the first open of a process and
     again only when the games table changed (rows added, removed or hidden). */
  try{const g=db.prepare('SELECT COUNT(*) c,COALESCE(MAX(id),0) m,COALESCE(SUM(removed_at IS NOT NULL),0) r,COALESCE(SUM(hidden_at IS NOT NULL),0) h FROM games').get(),mark=[g.c,g.m,g.r,g.h].join('/');
   if(dedupeMark.get(root)!==mark){require('./library-dedupe.cjs').dedupe(db,root);const d=db.prepare('SELECT COUNT(*) c,COALESCE(MAX(id),0) m,COALESCE(SUM(removed_at IS NOT NULL),0) r,COALESCE(SUM(hidden_at IS NOT NULL),0) h FROM games').get();dedupeMark.set(root,[d.c,d.m,d.r,d.h].join('/'));}
  }catch(error){console.warn('library dedupe',error.message);}
  return db;
}
/* 2026-12-08 (perf, docs/perf-baseline.md): every service request opens the store, and running the whole schema script and every
   migration check took 5-8 ms of each (the reader asks once per line). They run the first time a process opens a database
   file, and again whenever that file, its schema (PRAGMA schema_version) or its migration markers (the keys of meta) are not
   what they were when they last ran here: another process changing the schema, a restored backup (a new file) or a marker
   written or removed all bring the full run back. Every migration is gated by a meta marker, so a skipped run would have
   done nothing; a migration that failed (a locked settings file) leaves nothing recorded, so the next open tries again. */
const migrated=new Map();
// First settings read must see relocated data and finish the initial migration
// before a library scan can put that synchronous work on the request thread.
function initializeForSettings(root) {
  const file=path.join(root,'data',require('./brand-migration.cjs').databaseName);
  if(!migrated.has(file))openStore(root).close();
}
function migrationState(db,file){
  try{const ino=fs.statSync(file).ino,version=db.prepare('PRAGMA schema_version').get().schema_version,meta=db.prepare("SELECT COUNT(*) n,COALESCE(group_concat(key,char(1)),'') k FROM (SELECT key FROM meta ORDER BY key)").get();
   return [ino,version,meta.n,meta.k].join('|');}catch{return '';}
}
function migrateStore(db,root){
  const brand=require('./brand-migration.cjs');let ok=true;
  db.exec(SCHEMA);
  /* Snapshot existing IDs once. New games ask on launch, an untouched upgrade keeps one-click launch. */
  if(!db.prepare("SELECT 1 FROM meta WHERE key='launch-existing-games'").get())
    db.exec("INSERT OR IGNORE INTO meta(key,value) SELECT 'launch-existing-games',json_group_array(id) FROM games");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('novel_reading_sessions') WHERE name='bilingual'").get()) {
    db.exec('ALTER TABLE novel_reading_sessions ADD COLUMN bilingual INTEGER');
  }
  if (!db.prepare("SELECT 1 FROM pragma_table_info('novel_reading_sessions') WHERE name='measured'").get()) {
    db.exec('ALTER TABLE novel_reading_sessions ADD COLUMN measured INTEGER NOT NULL DEFAULT 0');
  }
  if(!db.prepare("SELECT value FROM meta WHERE key='megulit-path-migration'").get()){
    const update=db.prepare('UPDATE games SET executable=?,cover=? WHERE id=?');
    for(const row of db.prepare('SELECT id,executable,cover FROM games').all())update.run(brand.relocated(row.executable,root),brand.relocated(row.cover,root),row.id);
    const images=db.prepare('UPDATE vocabulary SET image=? WHERE id=?');for(const row of db.prepare('SELECT id,image FROM vocabulary WHERE image IS NOT NULL').all())images.run(brand.relocated(row.image,root),row.id);
    db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('megulit-path-migration',root);
  }
  // Merge before the old backfill erases the distinction between a blank and its canonical spelling.
  try{require('./learning-data-migration.cjs').migrate(db);}
  catch(error){console.warn('learning data migration',error.message);ok=false;}
  if(ok&&!db.prepare("SELECT value FROM meta WHERE key='kana-word-spelling-backfill-v1'").get()){
    db.exec("UPDATE vocabulary SET spelling=reading WHERE spelling='' AND reading!=''");
    db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('kana-word-spelling-backfill-v1','1');
  }
  /* 2026-12-12 经验: a reading session's time for experience, each line counting at most 90 s (services/xp-rules.cjs);
     NULL on older sessions, which then count their recorded active_seconds */
  if(!db.prepare("SELECT 1 FROM pragma_table_info('reading_sessions') WHERE name='xp_seconds'").get())db.exec('ALTER TABLE reading_sessions ADD COLUMN xp_seconds INTEGER');
  if(!db.prepare('PRAGMA table_info(games)').all().some(column=>column.name==='removed_at'))db.exec('ALTER TABLE games ADD COLUMN removed_at INTEGER');
  if(!db.prepare('PRAGMA table_info(games)').all().some(column=>column.name==='hidden_at'))db.exec('ALTER TABLE games ADD COLUMN hidden_at INTEGER');
  try{require('./library-status-migration.cjs').migrateLibraryStatuses(db);}catch(error){console.warn('library status migration',error.message);ok=false;}
  require('./saved-sentences.cjs').migrate(db);
  require('./visible-learning.cjs').install(db);
  require('./series-migration.cjs').migrateSeries(db,root);
  try{require('./wait-marker-migration.cjs').migrateWaitMarker(db,root);}catch(error){console.warn('wait marker migration',error.message);ok=false;}
  try{require('./font-follow-migration.cjs').migrateFontFollow(db,root);}catch(error){console.warn('font follow migration',error.message);ok=false;}
  try{require('./ruby-font-migration.cjs').migrateRubyFont(db,root);}catch(error){console.warn('ruby font migration',error.message);ok=false;}
  try{require('./japanese-font-migration.cjs').migrateJapaneseFont(db,root);}catch(error){console.warn('japanese font migration',error.message);ok=false;}
  try{require('./hook-profile-migration.cjs').migrateHookProfile(db,root);}catch(error){console.warn('hook profile migration',error.message);ok=false;}
  try{require('./text-renderer-migration.cjs').migrateTextRenderer(db,root);}catch(error){console.warn('text renderer migration',error.message);ok=false;}
  try{require('./text-renderer-migration.cjs').migrateTranslationFit(db,root);}catch(error){console.warn('translation fit migration',error.message);ok=false;}
  return ok;
}

function reconcileRemovedGames(db){
  if(!db.prepare("SELECT value FROM meta WHERE key='migration-complete'").get()||db.prepare("SELECT value FROM meta WHERE key='reconciled-library-deletions-v1'").get())return;
  const counts=JSON.parse(db.prepare("SELECT value FROM meta WHERE key='migration-counts'").get()?.value||'{}');
  if(Object.hasOwn(counts,'media')){
    db.prepare(`UPDATE games SET removed_at=? WHERE removed_at IS NULL AND legacy_id IS NOT NULL
      AND json_type(original,'$.library')='object'
      AND NOT EXISTS (SELECT 1 FROM preserved_records p WHERE p.collection='media' AND CAST(json_extract(p.payload,'$.id') AS INTEGER)=games.legacy_id)`).run(Math.floor(Date.now()/1000));
  }
  db.prepare('INSERT INTO meta VALUES (?,?)').run('reconciled-library-deletions-v1',new Date().toISOString());
}

function finalizeMigration(root,snapshot,db,counts){
  const assets=path.join(root,'data','assets');fs.mkdirSync(assets,{recursive:true});
  for(const dir of ['covers','profile','word-images'])if(fs.existsSync(path.join(snapshot,dir)))fs.cpSync(path.join(snapshot,dir),path.join(assets,dir),{recursive:true});
  const prefsFile=path.join(root,'data','preferences.json');
  if(!fs.existsSync(prefsFile)){
    const native=readJSON(path.join(snapshot,'config','native-preferences.json'));
    const translation=readJSON(path.join(snapshot,'config','preferences.json'));
    const ui=readJSON(path.join(snapshot,'config','ui-state.json'));
    const uiLanguage=['megulit-ui-language',...require('./ui-state-keys.cjs').legacyUiPrefixes.map(p=>p+'ui-language')]
      .map(k=>ui[k]).find(v=>['zh','ja','en'].includes(v));
    const language=uiLanguage?uiLanguage:['zh','ja','en'].includes(native.uiLanguage)?native.uiLanguage:'zh';
    fs.writeFileSync(prefsFile,JSON.stringify({schema:1,language,accent:translation.themeColor||'#ad1539',closeToTray:typeof native.closeToTray==='boolean'?native.closeToTray:true,username:typeof native.username==='string'?native.username:'',fontFamily:'',homeBackground:'',backgroundDim:.78},null,2));
  }
  fs.writeFileSync(path.join(root,'migration','migration-report.json'),JSON.stringify({schema:1,createdAt:db.prepare("SELECT value FROM meta WHERE key='migration-complete'").get().value,counts,games:db.prepare('SELECT COUNT(*) AS n FROM games').get().n,independentSchema:true,legacyRuntimeRequired:false,localStorage:'Checkpoint preserved; restored values require WebView verification',inheritedGameTests:'235 reported in source handoff; not rerun in a game'},null,2));
}

function migrate(root, snapshot = path.join(root, 'migration', 'baseline-20261103')) {
  const db = openStore(root);
  try {
    if(db.prepare("SELECT value FROM meta WHERE key='migration-complete'").get()){
      const counts=JSON.parse(db.prepare("SELECT value FROM meta WHERE key='migration-counts'").get().value);
      finalizeMigration(root,snapshot,db,counts);return {alreadyMigrated:true};
    }
    const sourceFile = path.join(snapshot, 'legacy.sqlite');
    if (!fs.existsSync(sourceFile)) throw Error('MIGRATION_SOURCE_MISSING');
    const source = new DatabaseSync(sourceFile, { readOnly: true });
    const tables = new Set(source.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name));
    const rows = table => tables.has(table) ? source.prepare('SELECT * FROM "' + table + '"').all() : [];
    const library = readJSON(path.join(snapshot, 'config', 'library.json'));
    const media = new Map(rows('media').map(g => [g.id, g]));
    const archive = db.prepare('INSERT INTO preserved_records VALUES (?,?,?)');
    const counts = {};
    db.exec('BEGIN IMMEDIATE');
    try {
      const addGame = db.prepare('INSERT INTO games(id,legacy_id,title,executable,cover,source,status,original) VALUES (?,?,?,?,?,?,?,?)');
      const seen = new Set();
      for (const g of library.games || []) {
        const old = media.get(g.mediaId) || {};
        const id = g.mediaId == null ? 'library-' + (g.key || seen.size) : gameId(g.mediaId);
        if (seen.has(id)) continue;
        seen.add(id);
        addGame.run(id, g.mediaId ?? null, old.title || g.title || '', g.exe || '', safeBasename(g.cover || old.cover_path), g.source || '', old.status || 'active', jsonify({ library: g, media: old }));
      }
      for (const old of media.values()) if (!seen.has(gameId(old.id))) {
        addGame.run(gameId(old.id), old.id, old.title, '', safeBasename(old.cover_path), '', old.status, jsonify({ media: old }));
      }
      const word = db.prepare('INSERT INTO vocabulary VALUES (?,?,?,?,?,?,?,?)');
      for (const w of rows('words')) word.run(w.id,w.spelling===''?w.reading:w.spelling,w.reading,w.definitions,w.status || 0,w.created_at,w.image_path || null,jsonify(w));
      const example = db.prepare('INSERT INTO examples VALUES (?,?,?,?,?,?,?,?,?)');
      for (const e of rows('word_sentences')) example.run(e.id,e.word_id,gameId(e.media_id),e.sentence_text,e.translation,e.highlight_start,e.highlight_end,e.created_at,jsonify(e));
      const sentence = db.prepare('INSERT INTO saved_sentences(id,game_id,text,translation,created_at,original) VALUES (?,?,?,?,?,?)');
      for (const s of rows('sentences')) sentence.run(s.id,gameId(s.media_id),s.sentence_text,s.translation,s.created_at,jsonify(s));
      const session = db.prepare('INSERT INTO reading_sessions(id,game_id,started_at,ended_at,active_seconds,characters,sentences,original) VALUES (?,?,?,?,?,?,?,?)');
      for (const s of rows('sessions')) session.run(s.id,gameId(s.media_id),s.started_at,s.ended_at,Math.max(0,(s.ended_at ?? s.started_at)-s.started_at),s.moji_read,s.sentences_read,jsonify(s));
      const event = db.prepare('INSERT INTO reading_events VALUES (?,?,?,?,?,?,?)');
      for (const e of rows('sentence_read_events')) event.run(e.id,e.session_id,gameId(e.media_id),e.sentence_text,e.read_at,null,jsonify(e));
      const lookup = db.prepare('INSERT INTO lookup_events(id,game_id,word_id,surface,occurred_at,original) VALUES (?,?,?,?,?,?)');
      for (const e of rows('lookup_events')) lookup.run(e.id,gameId(e.media_id),e.word_id,e.surface_text,e.looked_up_at,jsonify(e));
      const trash = db.prepare('INSERT INTO word_trash(id,word_id,deleted_at,snapshot) VALUES (?,?,?,?)');
      for (const e of rows('tome_word_trash')) trash.run(e.id,e.word_id,e.deleted_at,e.snapshot);
      // Preserve every original record for verification and later feature adapters.
      // No upstream migration SQL or executable application code is used.
      for (const table of tables) if (!table.startsWith('sqlite_') && table !== '_sqlx_migrations') {
        const items = rows(table); counts[table] = items.length;
        items.forEach((item,index) => archive.run(table,String(index),jsonify(item)));
      }
      db.prepare('INSERT INTO meta VALUES (?,?)').run('migration-counts',jsonify(counts));
      db.prepare('INSERT INTO meta VALUES (?,?)').run('migration-complete',new Date().toISOString());
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    finally { source.close(); }
    finalizeMigration(root,snapshot,db,counts);
    reconcileRemovedGames(db);
    return { counts, games:db.prepare('SELECT COUNT(*) AS n FROM games').get().n };
  } finally { db.close(); }
}

function dayBounds(now = new Date()) {
  const start = new Date(now); start.setHours(0,0,0,0);
  const end = new Date(start); end.setDate(end.getDate()+1);
  return { start:Math.floor(start.getTime()/1000), end:Math.floor(end.getTime()/1000) };
}
function activeOnDay(session, start, end) {
  const finish = session.ended_at ?? session.started_at;
  const overlap = Math.max(0,Math.min(finish,end)-Math.max(session.started_at,start));
  const span = Math.max(0,finish-session.started_at);
  return span ? Math.min(session.active_seconds,Math.round(session.active_seconds*overlap/span)) : 0;
}
/* E-home: games the user picked for the home screen; ids only, bounded */
function cleanHomeShowcase(value){const v=value&&typeof value==='object'?value:{},ids=list=>Array.isArray(list)?[...new Set(list.filter(x=>typeof x==='string'&&x.length<200))].slice(0,500):[];return {mode:v.mode==='pick'?'pick':'auto',order:ids(v.order),pinned:ids(v.pinned),hidden:ids(v.hidden)};}
/* defaults for each page's veil (web/page-veils.js lists the same pages) */
const PAGE_VEILS={home:{a:.35,s:0,b:14},detail:{a:.25,s:0,b:8},leaderboard:{a:.3,s:0,b:10},history:{a:.3,s:0,b:10}};
/* 2026-12-06 one global look for the page glass (a preset or the user's own values); a page listed in pageVeilOwn keeps its own
   pageVeils values. Preferences from before this have no pageVeilOwn: every page whose stored values differ from its
   default was set by hand, so it keeps them as its own and the rest follow the global look (标准 = the old defaults). */
const VEIL_PRESETS=['clear','standard','rich','custom'],VEIL_CUSTOM={a:.3,s:0,b:10};
function cleanVeil(v,d){const n=(x,f,max)=>Number.isFinite(x)?Math.max(0,Math.min(max,x)):f;const o=v&&typeof v==='object'?v:{};return {a:n(o.a,d.a,1),s:n(o.s,d.s,1),b:n(o.b,d.b,40)};}
function cleanVeilOwn(p){
  if(Array.isArray(p.pageVeilOwn))return Object.keys(PAGE_VEILS).filter(k=>p.pageVeilOwn.includes(k));
  const stored=p.pageVeils&&typeof p.pageVeils==='object'?p.pageVeils:{};
  return Object.entries(PAGE_VEILS).filter(([k,d])=>{if(!stored[k]||typeof stored[k]!=='object')return false;const v=cleanVeil(stored[k],d);return v.a!==d.a||v.s!==d.s||v.b!==d.b;}).map(([k])=>k);
}
/* 2026-12-08 the fine horizontal lines on the page glass are one setting for every page (glassLines, 0-1), set in 主页背景 →
   所有页面的背景细线; the glass presets and per-page values no longer carry their own stripe. Preferences from before this take
   the home page's own stripe when home was set on its own (where #1962's slider wrote it), else what the global look gave
   (浓郁 .12, 自定义 its own value, 标准 / 清透 none). */
function cleanGlassLines(p,own){
  if(Number.isFinite(p.glassLines))return Math.max(0,Math.min(1,p.glassLines));
  if(own.includes('home'))return cleanVeil(p.pageVeils&&p.pageVeils.home,PAGE_VEILS.home).s;
  const preset=VEIL_PRESETS.includes(p.pageVeilPreset)?p.pageVeilPreset:'standard';
  return preset==='custom'?cleanVeil(p.pageVeilCustom,VEIL_CUSTOM).s:preset==='rich'?.12:0;
}
function normalizeHomeFontScale(value) {
  if (!Number.isFinite(value)) return 1;
  const clamped = Math.max(0.85, Math.min(1.3, value));
  const levels = [0.85, 1, 1.15, 1.3];
  return levels[Math.round((clamped * 100 - 85) / 15)];
}

function publicPreferences(root) {
  const p=readJSON(path.join(root,'data','preferences.json'));
  const veil=(v,d,max)=>Number.isFinite(v)?Math.max(0,Math.min(max,v)):d;
  return { homeShowcase:cleanHomeShowcase(p.homeShowcase), pageVeils:Object.fromEntries(Object.entries(PAGE_VEILS).map(([k,d])=>{const v=p.pageVeils&&typeof p.pageVeils==='object'&&p.pageVeils[k]||{};return [k,{a:veil(v.a,d.a,1),s:veil(v.s,d.s,1),b:veil(v.b,d.b,40)}];})), pageVeilPreset:VEIL_PRESETS.includes(p.pageVeilPreset)?p.pageVeilPreset:'standard', pageVeilCustom:cleanVeil(p.pageVeilCustom,VEIL_CUSTOM), pageVeilOwn:cleanVeilOwn(p), glassLines:cleanGlassLines(p,cleanVeilOwn(p)), language:['zh','ja','en'].includes(p.language)?p.language:'zh', accent:/^#[0-9a-f]{6}$/i.test(p.accent)?p.accent:'#ad1539',closeToTray:p.closeToTray!==false,closeAsk:p.closeAsk!==false,glow:p.glow!==false,homeFontScale:normalizeHomeFontScale(p.homeFontScale),glowSpeed:Number.isFinite(p.glowSpeed)?Math.max(.25,Math.min(3,p.glowSpeed)):1,goldColor:/^#[0-9a-f]{6}$/i.test(p.goldColor)?p.goldColor:'',barColor:/^#[0-9a-f]{6}$/i.test(p.barColor)?p.barColor:'#1a1110',glassColor:/^#[0-9a-f]{6}$/i.test(p.glassColor)?p.glassColor:'',username:typeof p.username==='string'?p.username.slice(0,80):'',themeMode:['dark','black','light'].includes(p.themeMode)?p.themeMode:'dark',fontFamily:typeof p.fontFamily==='string'?p.fontFamily.slice(0,120):'',homeBackground:typeof p.homeBackground==='string'&&(p.homeBackground||p.defaultBackground110)?p.homeBackground:'background.jpg',backgroundDim:Math.max(0,Math.min(1,Number(p.backgroundDim ?? .78))),defaultBackground110:p.defaultBackground110===true,accentPresets:cleanAccentPresets(p.accentPresets) };
}
// User-saved accent colours, newest first; the oldest drops off past eight.
function cleanAccentPresets(list){return [...new Set((Array.isArray(list)?list:[]).filter(v=>/^#[0-9a-f]{6}$/i.test(v)).map(v=>v.toLowerCase()))].slice(0,8);
}
function imageData(root,folder,name) {
  if(!name || name!==safeBasename(name))return '';
  const file=path.join(root,'data','assets',folder,name);
  if(!fs.existsSync(file)||fs.statSync(file).size>12*1024*1024)return '';
  const type={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'}[path.extname(file).toLowerCase()];
  if(!type)return '';
  /* a cover VNDB rates adult is tagged (#r18, ignored by the browser): web/nsfw.js veils it while the NSFW setting is off */
  return 'data:'+type+';base64,'+fs.readFileSync(file).toString('base64')+(folder==='covers'&&require('./nsfw.cjs').isFlagged(root,name)?'#r18':'');
}
/* the games of the library: their files and works are asked once for the whole list (core/request-cache.cjs) */
function games(db,root,options={}) {return require('../core/request-cache.cjs').within(()=>listGames(db,root,options));}
function game(db,root,id) {return games(db,root,{gameId:String(id)})[0];}
function listGames(db,root,{includeRemoved=false,gameId=null}={}) {
  const {directory}=require('./library-item-actions.cjs');
  /* the readonly verdict of another build is shown as untested (services/hook-verdict.cjs) */let version;const build=()=>version??=require('./hook-verdict.cjs').appVersion(root);
  /* brand, genres, themes, length, year and Chinese release of each work, for the library filters (services/game-metadata.cjs) */const releases=new Map(require('../core/profiles/index.cjs').games().map(seed=>[seed.key,String(seed.ext?.adapter?.release||'')])),seedRelease=profile=>profile?.gameKey&&releases.get(profile.gameKey)||'';
  const single=gameId!==null;
  const conditions=[];
  if(!includeRemoved)conditions.push('g.removed_at IS NULL');
  if(single)conditions.push('g.id=?');
  const {views,workId}=require('./game-metadata.cjs');
  const works=single?null:views(db,root);
  const profiles=require('./library-profile.cjs'),verdict=require('./hook-verdict.cjs'),tick=require('../core/request-cache.cjs');
  const rows=db.prepare(`SELECT g.*, ls.status AS library_status, g.rowid AS added_order, m.source AS entry_membership, m.edition AS entry_edition, COUNT(s.id) AS reading_session_count, MAX(s.started_at) AS last_read_at, COALESCE(SUM(s.active_seconds),0) AS reading_seconds, COALESCE(SUM(s.characters),0) AS characters,(SELECT COUNT(DISTINCT e.word_id) FROM examples e JOIN vocabulary v ON v.id=e.word_id WHERE e.game_id=g.id) AS learned_words FROM games g LEFT JOIN library_item_statuses ls ON ls.item_id='game:'||g.id LEFT JOIN series_memberships m ON m.game_id=g.id LEFT JOIN reading_sessions s ON g.id=s.game_id ${conditions.length?'WHERE '+conditions.join(' AND '):''} GROUP BY g.id ORDER BY MAX(COALESCE(g.last_launched_at,0),COALESCE(MAX(s.started_at),0)) DESC,g.title`).all(...(single?[gameId]:[]));
  // A missing install may point to another visible record for the same executable.
  // Resolve only that link on a detail request. Lists already have all visible paths.
  const entryKey=require('./library-entry-key.cjs').entryKeys(rows,single?key=>
    db.prepare('SELECT executable FROM games WHERE id=? AND hidden_at IS NULL AND removed_at IS NULL').get(key)?.executable:null);
  return rows.map(g=>{let catalog={},launchEntryKey='',vndbManual='',titleAliases=[],runtimeProfile,work=null,workKey='';try{const original=JSON.parse(g.original||'{}');workKey=workId(root,g,original)||'';work=works?.get(workKey)||null;catalog=original.library||{};runtimeProfile=profiles.forGame(g,original);vndbManual=original.vndbManual||'';if(Array.isArray(original.titleAliases))titleAliases=original.titleAliases;launchEntryKey=entryKey(g,original);}catch{}
    if(single&&workKey)work=views(db,root,workKey).get(workKey)||null;
    return({id:g.id,title:g.title,vndbId:String(vndbManual||catalog.vndbId||''),/* the work this install is a version of (services/game-detail.cjs workIdentity: manual pick, Steam, The Seed): the library shows one entry per work */workId:workKey,/* the release name The Seed records for this install (ext.adapter.release): the library names its versions with it */release:seedRelease(runtimeProfile),/* the script language its data package was found to carry, and whether it is the Japanese program restored in place of a translated one (services/library-entry-key.cjs reads the same marks) */contentLanguage:String(catalog.contentLanguage||''),restoredJapanese:!!(catalog.originalExecutableVerified&&catalog.contentLanguage==='ja'&&!catalog.languageExecutables),executable:g.executable,launchScript:String(catalog.launchScript||''),launchEntryKey,edition:String(catalog.edition||catalog.version||''),readingSessionCount:g.reading_session_count,source:g.source,aliases:[...new Set([...(Array.isArray(catalog.names)?catalog.names:[]),...titleAliases])],status:g.status,libraryStatus:g.library_status,canOpenDirectory:g.removed_at==null&&!!directory(root,g),removed:g.removed_at!=null,hidden:g.hidden_at!=null,lastLaunchedAt:g.last_launched_at||null,/* the order games joined the library (rowid): the library sorts by it */addedOrder:g.added_order||0,lastPlayedAt:Math.max(g.last_launched_at||0,g.last_read_at||0)||null,readingSeconds:g.reading_seconds,characters:g.characters,learnedWords:g.learned_words,engine:String(runtimeProfile?.engine||catalog.engine||''),localeMode:require('./locale-launch.cjs').mode(catalog),hookSupport:verdict.shown(catalog,build()),cover:imageData(root,'covers',g.cover),work,available:!!g.executable&&(!!tick.stat(g.executable)||require('../core/mapped-drive.cjs').outOfSight(catalog,g.executable,tick.stat)),/* Steam achievements and later CG / endings: the first progress source with data (services/game-progress.cjs) */progress:require('./game-progress.cjs').summary(root,g)});});
}
function home(db,root,now = new Date()) {return require('../core/request-cache.cjs').within(()=>homeModel(db,root,now));}
function homeModel(db,root,now) {
  const {start,end}=dayBounds(now);
  const sessions=db.prepare('SELECT * FROM visible_reading_sessions WHERE started_at<? AND COALESCE(ended_at,started_at)>=?').all(end,start);
  let background={};try{background=JSON.parse(require('./ui-state-keys.cjs').upgradeUiState(readJSON(path.join(root,'data','ui-state.json')))['megulit-background']||'{}');}catch{}
  return {games:games(db,root).filter(game=>!game.hidden),collections:require('./series.cjs').snapshot(db,root),workLabels:require('./game-metadata.cjs').labels,workPending:require('./game-metadata.cjs').pending(db,root),preferences:publicPreferences(root),background,historyAppearance:{...require('./native-defaults.cjs'),...readJSON(path.join(root,'data','config','native-preferences.json'))},stats:{readingSeconds:sessions.reduce((n,s)=>n+activeOnDay(s,start,end),0),words:db.prepare('SELECT COUNT(*) AS n FROM visible_vocabulary').get().n,lookups:db.prepare('SELECT COUNT(*) AS n FROM visible_lookup_events WHERE occurred_at>=? AND occurred_at<?').get(start,end).n,total:require('./leaderboard.cjs').journeyTotals(db,now)},capabilities:{launcher:true,library:true,history:true,vocabulary:true,overlay:false,advancedSettings:true},migration:readJSON(path.join(root,'migration','migration-report.json'))};
}
module.exports={SCHEMA,openStore,initializeForSettings,migrate,dayBounds,activeOnDay,publicPreferences,normalizeHomeFontScale,cleanHomeShowcase,imageData,games,game,home,readJSON,jsonify,gameId,reconcileRemovedGames};
