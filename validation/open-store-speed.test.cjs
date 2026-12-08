// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
/* Every service request opens the store (docs/perf-baseline.md, store.open: 8-10 ms each; the reader asks once per line).
   The schema script and the migration checks now run the first time a process opens a database file and again only when
   the file, its schema or its migration markers changed since; what a migration does is unchanged. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const store=require('../services/store.cjs');
const isSchema=sql=>/CREATE TABLE IF NOT EXISTS games/.test(String(sql));

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-open-store-'));process.env.MEGULIT_ROOT=root;
 t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5}));
 const runs={n:0},real=DatabaseSync.prototype.exec;
 t.mock.method(DatabaseSync.prototype,'exec',function(sql){if(isSchema(sql))runs.n++;return real.call(this,sql);});
 return {root,runs,file:()=>require('../services/brand-migration.cjs').databasePath(root)};
}

test('a second open in the same process skips the schema script and the migrations',t=>{
 const {root,runs}=fixture(t);
 store.openStore(root).close();assert.equal(runs.n,1,'the first open sets the database up');
 for(let i=0;i<5;i++)store.openStore(root).close();
 assert.equal(runs.n,1,'later opens find it set up');
});

test('a schema changed by another connection, a migration marker removed or a replaced file run the setup again',t=>{
 const {root,runs,file}=fixture(t);
 store.openStore(root).close();
 /* another process drops an index: the next open puts it back */
 let other=new DatabaseSync(file());other.exec('DROP INDEX examples_by_word_game');other.close();
 let db=store.openStore(root);assert.equal(runs.n,2);
 assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name='examples_by_word_game'").get(),'the index is back');db.close();
 /* a backup brings back rows a migration has to fix and no marker for it: the migration runs again */
 other=new DatabaseSync(file());other.exec("DELETE FROM meta WHERE key='kana-word-spelling-backfill-v1';INSERT INTO vocabulary(spelling,reading,definitions,created_at,original) VALUES('','ことば','[]',1,'{}')");other.close();
 db=store.openStore(root);assert.equal(runs.n,3);
 assert.equal(db.prepare("SELECT spelling FROM vocabulary WHERE reading='ことば'").get().spelling,'ことば','the kana word got its spelling');db.close();
 /* the database file replaced by a new one (a restored backup): set up again */
 fs.rmSync(file());for(const extra of ['-wal','-shm'])fs.rmSync(file()+extra,{force:true});
 db=store.openStore(root);assert.equal(runs.n,4);
 assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name='games'").get());db.close();
 store.openStore(root).close();assert.equal(runs.n,4,'and then skipped again');
});

test('a migration that failed on a locked settings file runs again at every open until it succeeds, then is skipped',t=>{
 const {root,runs,file}=fixture(t);const {FLAG}=require('../services/japanese-font-migration.cjs');
 const cfg=path.join(root,'data','config'),prefs=path.join(cfg,'gal-preferences.json'),saved=JSON.stringify({japaneseFont:'originalGothic',japaneseSize:40});
 store.openStore(root).close();assert.equal(runs.n,1);
 /* an older settings file and no marker: the Japanese font migration has work to do */
 let other=new DatabaseSync(file());other.prepare('DELETE FROM meta WHERE key=?').run(FLAG);other.close();
 fs.mkdirSync(cfg,{recursive:true});fs.writeFileSync(prefs,saved);
 const rename=fs.renameSync,warn=console.warn;console.warn=()=>{};
 fs.renameSync=(from,to)=>{if(path.resolve(to)===path.resolve(prefs))throw Object.assign(Error('locked'),{code:'EBUSY'});return rename(from,to);};
 const flag=()=>{const db=new DatabaseSync(file());try{return db.prepare('SELECT 1 FROM meta WHERE key=?').get(FLAG);}finally{db.close();}};
 try{
  store.openStore(root).close();/* 1: the file is locked, the migration fails */
  assert.equal(runs.n,2);assert.equal(flag(),undefined);assert.equal(fs.readFileSync(prefs,'utf8'),saved);
  store.openStore(root).close();/* 2: still locked: tried again, not skipped */
  assert.equal(runs.n,3,'the next open runs the setup and the migration again');assert.equal(flag(),undefined);
 }finally{fs.renameSync=rename;console.warn=warn;}
 store.openStore(root).close();/* 3: unlocked: the migration runs and leaves its marker */
 assert.equal(runs.n,4);assert.ok(flag());assert.equal(JSON.parse(fs.readFileSync(prefs,'utf8')).japaneseFont,'notoSansJP');
 store.openStore(root).close();/* 4: nothing left to do: skipped */
 assert.equal(runs.n,4,'a database with every migration done is not set up again');
});
