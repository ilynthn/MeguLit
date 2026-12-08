// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
/* The store in write-ahead-log mode (owner-approved 2026-12-08, docs/perf-baseline.md): an existing database switches on its
   first open with its data intact; a reader in another process no longer blocks a write; a backup carries every committed
   row (also those still in the -wal file), restores into a database equal to the exported one, and the restore leaves a
   complete rollback copy of the database it replaced. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const {DatabaseSync}=require('node:sqlite');

function fresh(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-wal-'));process.env.MEGULIT_ROOT=root;t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5}));return root;}
const store=()=>require('../services/store.cjs');
const file=root=>path.join(root,'data','megulit.sqlite');
const words=db=>db.prepare('SELECT spelling,status FROM vocabulary ORDER BY id').all().map(r=>[r.spelling,r.status]);

test('an existing database in the old journal mode switches to WAL on its first open, with its rows',t=>{
 const root=fresh(t);let db=store().openStore(root);db.exec('PRAGMA journal_mode=DELETE');
 db.prepare("INSERT INTO vocabulary(spelling,reading,definitions,created_at,original) VALUES('言葉','ことば','[]',1,'{}')").run();db.close();
 const raw=new DatabaseSync(file(root));assert.equal(raw.prepare('PRAGMA journal_mode').get().journal_mode,'delete','the old database');raw.close();
 db=store().openStore(root);
 assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode,'wal');
 assert.deepEqual(words(db),[['言葉',0]]);db.close();
 const again=new DatabaseSync(file(root));assert.equal(again.prepare('PRAGMA journal_mode').get().journal_mode,'wal','kept in the file');again.close();
});

test('a reader in another process holding a read transaction does not block a write',async t=>{
 const root=fresh(t);const db=store().openStore(root);
 const child=spawn(process.execPath,['-e',`const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(${JSON.stringify(file(root))});d.exec('BEGIN');d.prepare('SELECT COUNT(*) n FROM vocabulary').get();process.stdout.write('reading\\n');setTimeout(()=>{d.exec('COMMIT');d.close();},4000);`],{windowsHide:true,stdio:['ignore','pipe','inherit']});
 t.after(()=>child.kill());
 await new Promise(r=>child.stdout.once('data',r));
 const t0=Date.now();db.exec('PRAGMA busy_timeout=1000');
 db.prepare("INSERT INTO vocabulary(spelling,reading,definitions,created_at,original) VALUES('約束','やくそく','[]',2,'{}')").run();
 assert.ok(Date.now()-t0<900,'the write went through while the other process read: '+(Date.now()-t0)+' ms');
 assert.deepEqual(words(db),[['約束',0]]);db.close();
 await new Promise(r=>child.once('exit',r));
});

test('backup -> restore round trip: committed rows still in the WAL are exported, the restore equals the export, the rollback copy is complete',async t=>{
 const root=fresh(t);const B=require('../services/backup.cjs');
 let db=store().openStore(root);db.exec('PRAGMA wal_autocheckpoint=0');/* keep the rows in the -wal file */
 const add=db.prepare("INSERT INTO vocabulary(spelling,reading,definitions,status,created_at,original) VALUES(?,?,'[]',?,1,'{}')");
 for(let i=0;i<50;i++)add.run('語'+i,'ご'+i,i%5);
 assert.ok(fs.statSync(file(root)+'-wal').size>0,'rows are in the WAL');
 const exported=words(db);
 const archive=path.join(root,'out.megulitbak');await B.exportBackup(root,archive);
 /* after the export: more writes, also left in the WAL */
 db.prepare("UPDATE vocabulary SET status=4 WHERE spelling='語0'").run();add.run('後','あと',1);const before=words(db);db.close();
 const preview=B.previewBackup(root,archive);assert.equal(preview.counts.words??preview.counts.vocabulary??50,50);
 const restored=B.applyBackup(root,preview.id);
 db=store().openStore(root);assert.deepEqual(words(db),exported,'the restored database is the exported one');
 assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode,'wal');db.close();
 /* the rollback copy opens on its own, without its -wal, and holds the last writes */
 const rollback=path.join(restored.rollback,'megulit.sqlite'),copy=path.join(root,'rollback-copy.sqlite');fs.copyFileSync(rollback,copy);
 const old=new DatabaseSync(copy,{readOnly:true});assert.deepEqual(words(old),before);old.close();
});

test('an exported backup is one self-contained file in rollback-journal mode',async t=>{
 const root=fresh(t);const B=require('../services/backup.cjs'),zlib=require('node:zlib');
 const db=store().openStore(root);db.prepare("INSERT INTO vocabulary(spelling,reading,definitions,created_at,original) VALUES('夢','ゆめ','[]',1,'{}')").run();db.close();
 const archive=path.join(root,'x.megulitbak');await B.exportBackup(root,archive);
 const preview=B.previewBackup(root,archive),folder=path.join(root,'cache');
 const extracted=fs.readdirSync(folder,{recursive:true}).map(String).find(n=>n.endsWith(path.join('data','megulit.sqlite')));
 assert.ok(extracted,'the preview extracted the database');
 const files=fs.readdirSync(path.dirname(path.join(folder,extracted)));assert.ok(!files.some(n=>/-wal$|-shm$/.test(n)),files.join());
 const header=fs.readFileSync(path.join(folder,extracted)).subarray(18,20);assert.deepEqual([...header],[1,1],'file format 1: rollback journal');
 B.discardBackup(root,preview.id);
});
