// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (perf, docs/perf-baseline.md): the dictionary index. jmdict.json (68 MB) and jmdict.english.json (76 MB) had to be
   parsed whole before the first line could be read (learn.first-line 3.5-9 s cold, ~600 MB of heap). This file builds, once
   per dictionary version, a read-only SQLite index next to them that answers the same questions key by key:

     keys      lookup key (spelling or reading) -> entry ids, in jmdict.json order   (LocalLearning.index)
     entries   id -> the entry as in jmdict.json, and as in jmdict.english.json      (LocalLearning.byId / englishEntries)
     readings  kanji spelling -> its readings, headed, attested                       (core/reading.cjs readingIndex)

   The rows are made by the same code the JSON path runs (lookupKeys here, readingIndex in core/reading.cjs), so a get() returns
   what the Map built from the JSON returned. The index is used only when it was built from the very files on disk (size and a
   SHA-256 of their first and last 64 KB, stored in the index); otherwise, or when it cannot be opened or a query fails, the
   callers read jmdict.json as before. A missing index is built in a worker thread (ensure(), started by services/server.cjs
   a while after start), never on the service's main thread; tools/build-jmdict.cjs also writes one beside the JSON so a
   runtime pack can carry it. Built files are never replaced in place: a new dictionary gets a new file name. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const FORMAT=1,SHIPPED='jmdict-index.sqlite';

/* the lookup keys of an entry, in the order LocalLearning.index lists them */
const lookupKeys=entry=>[...entry.spellings,...entry.readings];

function sourceFiles(dir=require('./paths.cjs').resources){return {zh:path.join(dir,'jmdict.json'),en:path.join(dir,'jmdict.english.json')};}
function fileStamp(file){
 let fd;try{fd=fs.openSync(file,'r');const size=fs.fstatSync(fd).size,n=Math.min(65536,size),a=Buffer.alloc(n),b=Buffer.alloc(n);
  fs.readSync(fd,a,0,n,0);fs.readSync(fd,b,0,n,Math.max(0,size-n));return size+':'+crypto.createHash('sha256').update(a).update(b).digest('hex');}
 catch{return 'none';}finally{if(fd!==undefined)try{fs.closeSync(fd);}catch{}}
}
/* what an index must have been built from to answer for these files */
function stampOf(files){return 'jmdict-index/'+FORMAT+'|'+fileStamp(files.zh)+'|'+fileStamp(files.en);}
function cacheFile(stamp){return path.join(require('./layout.cjs').cache,'jmdict-index-'+crypto.createHash('sha256').update(stamp).digest('hex').slice(0,16)+'.sqlite');}

/* builds the index of files into out (written under a temporary name, then renamed) */
function build(files,out){
 const {DatabaseSync}=require('node:sqlite'),stamp=stampOf(files),tmp=out+'.'+process.pid+'-'+Date.now()+'.tmp';
 fs.mkdirSync(path.dirname(out),{recursive:true});
 const db=new DatabaseSync(tmp);
 try{
  db.exec(`PRAGMA journal_mode=OFF;PRAGMA synchronous=OFF;
   CREATE TABLE meta(k TEXT PRIMARY KEY,v TEXT NOT NULL);
   CREATE TABLE entries(id INTEGER PRIMARY KEY,json TEXT NOT NULL);
   CREATE TABLE english(id INTEGER PRIMARY KEY,json TEXT NOT NULL);
   CREATE TABLE keys(seq INTEGER PRIMARY KEY,key TEXT NOT NULL,id INTEGER NOT NULL);
   CREATE TABLE readings(spelling TEXT PRIMARY KEY,list TEXT NOT NULL,headed TEXT NOT NULL,attested TEXT);BEGIN`);
  const entries=JSON.parse(fs.readFileSync(files.zh,'utf8'));
  const putEntry=db.prepare('INSERT OR REPLACE INTO entries(id,json) VALUES(?,?)'),putKey=db.prepare('INSERT INTO keys(seq,key,id) VALUES(?,?,?)');
  let seq=0;
  for(const entry of entries){putEntry.run(entry.id,JSON.stringify(entry));for(const key of lookupKeys(entry))putKey.run(++seq,JSON.stringify(key),entry.id);}
  const putReading=db.prepare('INSERT INTO readings(spelling,list,headed,attested) VALUES(?,?,?,?)');
  for(const [spelling,list] of require('./reading.cjs').readingIndex(entries))putReading.run(spelling,JSON.stringify([...list]),JSON.stringify([...list.headed]),list.attested?JSON.stringify([...list.attested]):null);
  if(fs.existsSync(files.en)){const putEnglish=db.prepare('INSERT OR REPLACE INTO english(id,json) VALUES(?,?)');for(const entry of JSON.parse(fs.readFileSync(files.en,'utf8')))putEnglish.run(entry.id,JSON.stringify(entry));}
  db.prepare('INSERT INTO meta(k,v) VALUES(?,?)').run('stamp',stamp);
  db.exec('COMMIT;CREATE INDEX keys_by_key ON keys(key,seq);ANALYZE;');
  db.close();
 }catch(error){try{db.close();}catch{}fs.rmSync(tmp,{force:true});throw error;}
 fs.renameSync(tmp,out);return out;
}

/* a read-only Map-like view (get/has) over one query; answers are kept, and a failing query hands the rest of the process over
   to the JSON path (fallback() builds the Map the JSON path would have) */
/* Keep at most two batches per query. Promote hits from the preceding batch so frequent words survive
   a long chapter. Spelling probes (including misses) are much more numerous than full dictionary entries. */
function view(lookup,fallback,batch=2048){
 let recent=new Map(),previous=new Map(),broken=null;
 const get=key=>{
  if(broken)return broken.get(key);
  if(recent.has(key))return recent.get(key);
  let value;
  try{value=previous.has(key)?previous.get(key):lookup(key);}catch{broken=fallback();return broken.get(key);}
  if(recent.size>=batch){previous=recent;recent=new Map();}
  recent.set(key,value);return value;
 };
 return {get,has:key=>get(key)!==undefined};
}

let opened=null,openedStamp,openedDb=null;
/* the index for the dictionary in the runtime, or null: {keys, entries, english, readings} views. Asked again while there is
   none (an index can appear later: built by ensure() or shipped with a runtime pack) */
function open(){
 const files=sourceFiles();if(!fs.existsSync(files.zh))return null;
 const stamp=stampOf(files);if(opened&&openedStamp===stamp)return opened;
 close();openedStamp=stamp;
 for(const file of [path.join(path.dirname(files.zh),SHIPPED),cacheFile(stamp)]){
  if(!fs.existsSync(file))continue;
  let db;try{
   const {DatabaseSync}=require('node:sqlite');db=new DatabaseSync(file,{readOnly:true});
   if(db.prepare("SELECT v FROM meta WHERE k='stamp'").get()?.v!==stamp){db.close();continue;}
   /* the read lock is taken once and kept: no other connection writes this file */
   db.exec('PRAGMA locking_mode=EXCLUSIVE');
   opened=views(db,files);openedDb=db;break;
  }catch{try{db?.close();}catch{}}
 }
 return opened;
}
function views(db,files){
 const ids=db.prepare('SELECT id FROM keys WHERE key=? ORDER BY seq'),entry=db.prepare('SELECT json FROM entries WHERE id=?'),english=db.prepare('SELECT json FROM english WHERE id=?'),reading=db.prepare('SELECT list,headed,attested FROM readings WHERE spelling=?');
 const parsed=()=>require('./jmdict-file.cjs').entries(files.zh);
 const byIdOf=list=>{const m=new Map();for(const e of list)m.set(e.id,e);return m;};
 return {
  keys:view(key=>{if(key===undefined)return undefined;const rows=ids.all(JSON.stringify(key));return rows.length?rows.map(r=>r.id):undefined;},
   ()=>{const m=new Map();for(const e of parsed())for(const key of lookupKeys(e)){const list=m.get(key)||[];list.push(e.id);m.set(key,list);}return m;},8192),
  entries:view(id=>{if(!Number.isSafeInteger(id))return undefined;const row=entry.get(id);return row?JSON.parse(row.json):undefined;},()=>byIdOf(parsed())),
  english:view(id=>{if(!Number.isSafeInteger(id))return undefined;const row=english.get(id);return row?JSON.parse(row.json):undefined;},
   ()=>fs.existsSync(files.en)?byIdOf(JSON.parse(fs.readFileSync(files.en,'utf8'))):new Map()),
  readings:view(spelling=>{if(typeof spelling!=='string')return undefined;const row=reading.get(spelling);if(!row)return undefined;
    const list=JSON.parse(row.list);list.headed=new Set(JSON.parse(row.headed));if(row.attested!==null)list.attested=new Set(JSON.parse(row.attested));return list;},
   ()=>require('./reading.cjs').readingIndex(parsed())),
 };
}

let building=null;
/* builds the index of the runtime's dictionary in a worker thread when there is none for it; resolves to its file or null */
function ensure(){
 if(building)return building;
 const files=sourceFiles();if(!fs.existsSync(files.zh)||open())return Promise.resolve(null);
 const out=cacheFile(stampOf(files));
 building=new Promise(resolve=>{
  const {Worker}=require('node:worker_threads');
  const worker=new Worker(__filename,{workerData:{jmdictIndex:{files,out}},env:{...process.env}});worker.unref();
  worker.once('message',m=>resolve(m?.built?out:null));worker.once('error',()=>resolve(null));worker.once('exit',()=>resolve(null));
 }).then(file=>{building=null;if(file)prune(file);return file;});
 return building;
}
/* older built indexes in the cache go (one still open elsewhere stays until next time) */
function prune(keep){const dir=path.dirname(keep);let names=[];try{names=fs.readdirSync(dir);}catch{}
 for(const name of names)if(/^jmdict-index-[0-9a-f]{16}\.sqlite(\..*\.tmp)?$/.test(name)&&path.join(dir,name)!==keep)try{fs.rmSync(path.join(dir,name),{force:true});}catch{}}

const {isMainThread,workerData,parentPort}=require('node:worker_threads');
if(!isMainThread&&workerData?.jmdictIndex){
 const {files,out}=workerData.jmdictIndex;let built=false;
 try{build(files,out);built=true;}catch{}
 parentPort.postMessage({built});
}
/* the opened index lets go of its file (service stop, dictionary repair, tests) */
function close(){const db=openedDb;opened=null;openedDb=null;try{db?.close();}catch{}}
/* tools and tests: the views of one index file built for files */
function openFile(file,files){const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(file,{readOnly:true});db.exec('PRAGMA locking_mode=EXCLUSIVE');return {...views(db,files),close:()=>db.close()};}
module.exports={FORMAT,SHIPPED,lookupKeys,sourceFiles,stampOf,cacheFile,build,open,openFile,close,ensure};
