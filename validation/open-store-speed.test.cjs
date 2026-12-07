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
