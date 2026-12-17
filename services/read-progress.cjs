// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// How much of a work has really been read: the script's text lines against the lines already read.
// total: text lines of the running script, from the index services/original-text.cjs keeps, or read once with its
//   adapters and cached by the script's fingerprint (data/config/read-progress/), so it is not recounted until the game
//   files change.
// read: the game's own read marks when its save keeps them (services/save-progress.cjs readFlags: Siglus read.sav, BGI GDB 3.00);
//   then read and total are both the game's own count; on the service's main thread they come from the last background reading. Otherwise the lines this game has shown in MeguLit
//   (data/config/game-read-lines.json, kept by core/game-style-sync.cjs per executable hash), counted as the script lines whose
//   text is among them. Nothing found means null, never an estimate.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ot=require('./original-text.cjs');
const SCHEMA=1;
const prose=t=>/[^\x00-\x7f]/.test(t)&&!!String(t).trim();
const fnv=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;}; // same as core/game-style-sync.cjs readLine
const lineHash=t=>fnv(String(t).replace(/\s+/g,''));
const cacheDir=root=>path.join(root,'data/config/read-progress');
const cacheFile=(root,id)=>path.join(cacheDir(root),crypto.createHash('sha256').update(String(id)).digest('hex').slice(0,16)+'.json');
const sha256File=file=>{const hash=crypto.createHash('sha256'),fd=fs.openSync(file,'r'),buf=Buffer.alloc(1<<20);try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)hash.update(buf.subarray(0,n));}finally{fs.closeSync(fd);}return hash.digest('hex');};

function packHashes(list){const a=new Uint32Array(list);return Buffer.from(a.buffer).toString('base64');}
function unpackHashes(s){const b=Buffer.from(String(s||''),'base64');return Array.from(new Uint32Array(b.buffer,b.byteOffset,b.length>>2));}
function readJson(file){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return null;}}
function writeJson(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(value));fs.renameSync(file+'.tmp',file);}

// The script's text lines as hashes, with the engine and the fingerprint they were counted for.
function script(root,id,executable,{state}={}){
 const s=state===undefined?readJson(path.join(root,'data/config/original-text.json'))?.[id]:state,rt=s?.runtime;
 const cached=readJson(cacheFile(root,id));
 if(rt?.index&&rt.sha256&&fs.existsSync(rt.index)){
  if(cached?.schema===SCHEMA&&cached.fingerprint===rt.sha256)return cached;
  try{const idx=JSON.parse(fs.readFileSync(rt.index,'utf8'));if(Array.isArray(idx.lines))return save(root,id,{engine:rt.engine||idx.engine||'system4',fingerprint:rt.sha256,lines:idx.lines});}catch{}
 }
 if(!executable)return null;
 const dir=path.dirname(executable),loc=ot.locate(dir,path.parse(executable).name);if(!loc)return null;
 let fp;try{fp=ot.ADAPTERS[loc.engine].fingerprint(loc.target);}catch{return null;}
 if(cached?.schema===SCHEMA&&cached.fingerprint===fp)return cached;
 let lines;try{lines=ot.readScript(loc).lines;}catch{return null;}
 return save(root,id,{engine:loc.engine,fingerprint:fp,lines});
}
function save(root,id,{engine,fingerprint,lines}){
 const hashes=lines.filter(prose).map(lineHash),value={schema:SCHEMA,engine,fingerprint,total:hashes.length,hashes:packHashes(hashes),at:Date.now()};
 try{writeJson(cacheFile(root,id),value);}catch{}return value;
}

function seenSet(root,executable){
 if(!executable||!fs.existsSync(executable))return null;
 const all=readJson(path.join(root,'data/config/game-read-lines.json'))?.entries;if(!all)return null;
 let key;try{key=sha256File(executable);}catch{return null;}
 const list=all[key];return Array.isArray(list)&&list.length?new Set(list):null;
}

/* 2026-12-17 #2522 review: the game's own read marks can take seconds the first time (素晴らしき日々: 2.4 s to list the text lines of
   every script), so the service's main thread never reads them on a request. It answers from the last result (memory, then
   cache/read-flags), and has a worker read them again when there is none or it is older than RECHECK; meanwhile the answer is
   MeguLit's own record. A caller already in a worker (the account sync) reads them in place. */
const {isMainThread,workerData,parentPort}=require('node:worker_threads');
if(!isMainThread&&workerData?.job==='read-flags'){let value=null;try{value=require('./save-progress.cjs').readFlags(workerData.executable,{root:workerData.root});}catch{}parentPort.postMessage(value);}
let RECHECK=10*6e4;const marks=new Map(),jobs=[];let running=null;
const marksFile=(root,executable)=>path.join(root,'cache','read-flags',crypto.createHash('sha256').update(path.resolve(String(executable)).toLowerCase()).digest('hex').slice(0,24)+'.json');
function keptMarks(root,executable){
 const file=marksFile(root,executable);if(!marks.has(file)){marks.set(file,readJson(file));if(marks.size>4096)marks.delete(marks.keys().next().value);}
 const kept=marks.get(file);if(!kept||Date.now()-kept.at>=RECHECK)queueMarks(root,executable,file);
 return kept?.value||null;
}
/* a background result is kept only under a data folder that is still there: a finished worker never makes the folder again */
function keepMarks(root,file,value){try{for(const dir of [path.join(root,'cache'),path.dirname(file)])try{fs.mkdirSync(dir);}catch(e){if(e.code!=='EEXIST')throw e;}
 fs.writeFileSync(file+'.tmp',JSON.stringify(value));fs.renameSync(file+'.tmp',file);}catch{}}
function queueMarks(root,executable,file){if(jobs.some(j=>j.file===file)||running?.file===file)return;jobs.push({root,executable,file});pumpMarks();}
function pumpMarks(){
 if(running||!jobs.length)return;const job=running=jobs.shift();
 const done=value=>{if(running!==job)return;running=null;const kept={value:value&&Number.isSafeInteger(value.read)&&Number.isSafeInteger(value.total)?value:null,at:Date.now()};
  marks.set(job.file,kept);keepMarks(job.root,job.file,kept);pumpMarks();};
 let worker;try{worker=new (require('node:worker_threads').Worker)(__filename,{workerData:{job:'read-flags',root:job.root,executable:job.executable}});}catch{return done(null);}
 job.worker=worker;worker.unref?.();worker.once('message',value=>{done(value);worker.terminate().catch(()=>{});});worker.once('error',()=>done(null));worker.once('exit',()=>done(null));
}
function ownMarks(root,executable){
 if(!isMainThread){try{return require('./save-progress.cjs').readFlags(executable,{root});}catch{return null;}}
 return keptMarks(root,executable);
}
function progress(root,db,id){
 id=String(id);const row=db.prepare('SELECT id,executable FROM games WHERE id=? AND removed_at IS NULL').get(id);if(!row)throw Error('GAME_NOT_FOUND');
 const sc=script(root,id,row.executable);let total=sc?.total||null,engine=sc?.engine||null,read=null,source=null;
 const own=row.executable?ownMarks(root,row.executable):null;
 if(own){read=own.read;total=own.total;engine=own.engine;source='save';}
 else if(total){const seen=seenSet(root,row.executable);if(seen){read=0;for(const h of unpackHashes(sc.hashes))if(seen.has(h))read++;source='megulit-seen';}}
 return {id,engine,total,read,ratio:total&&read!==null?Math.min(1,read/total):null,source};
}

/* 2026-12-12 the share of the script MeguLit itself saw read (game-read-lines), whatever the game's save says: what a
   game finish is judged on for experience (services/xp.cjs gameReadEnough). null when the script is unknown. */
function seenRatio(root,db,id){
 id=String(id);const row=db.prepare('SELECT id,executable FROM games WHERE id=? AND removed_at IS NULL').get(id);if(!row)return null;
 const sc=script(root,id,row.executable);if(!sc?.total)return null;const seen=seenSet(root,row.executable);if(!seen)return 0;
 let n=0;for(const h of unpackHashes(sc.hashes))if(seen.has(h))n++;return Math.min(1,n/sc.total);
}

module.exports={progress,seenRatio,script,lineHash,seenSet,_internal:{packHashes,unpackHashes,cacheFile,recheckEvery:ms=>{RECHECK=ms;},stop:async()=>{jobs.length=0;const worker=running?.worker;running=null;if(worker)await worker.terminate().catch(()=>{});},settled:()=>new Promise(resolve=>{const wait=()=>running||jobs.length?setTimeout(wait,20):resolve();wait();})}};
