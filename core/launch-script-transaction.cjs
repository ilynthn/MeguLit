// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The restore owner's .megulit-japanese/launch journal is independent of its original
   manifest and backups. Keep both the first image (for learning) and the exact last
   image (for rollback). A launch never consumes a saved game's data or a user path. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const restore=require('./japanese-restore.cjs')._internal;
const embedded=require('../services/embedded-japanese.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const HOME='.megulit-japanese',SUB='launch',MAX=128<<20,MAX_TOTAL=256<<20;
const conflict=()=>{throw Error('LAUNCH_SCRIPT_CONFLICT');};
const digest=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
function safe(dir,...parts){
 dir=path.resolve(dir);
 const file=restore.safeFile(dir,...parts);
 for(let p=file;p!==dir;p=path.dirname(p)){
  if(path.dirname(p)===p)conflict();
  const s=fs.lstatSync(p,{throwIfNoEntry:false});
  if(s?.isSymbolicLink()||p===file&&s&&s.nlink!==1)conflict();
 }
 return file;
}
function target(dir,file){
 if(typeof file!=='string'||/[\\:\0]/.test(file)||file.split('/').some(s=>!s||s.startsWith('.')||/[. ]$/.test(s)))conflict();
 if(!/^(?:dat\/text\d+\.dbs|(?:www\/)?data\/(?:Map\d+|CommonEvents|Troops)\.json|[^/]+_Data\/(?:(?:resources|sharedassets\d+)\.assets|level\d+|StreamingAssets\/(?:[^/]+\/){0,4}[^/]+\.scenarios\.asset))$/i.test(file))conflict();
 return safe(dir,file);
}
// A game update may leave a previously selected script in place while replacing
// its release metadata. Do not carry an old script across that boundary on reset.
function matchesRelease(dir,anchors=[]){
 if(!Array.isArray(anchors)||anchors.length>2048)conflict();
 for(const a of anchors){
  if(!digest(a.sha256)||typeof a.file!=='string'||/[\\:\0]/.test(a.file)||a.file.split('/').some(p=>!p||p.startsWith('.')||/[. ]$/.test(p)))conflict();
  if(!/^(?:scene[^/]*\.pck|(?:www\/)?data\/(?:System|MapInfos|Map\d+|CommonEvents|Troops)\.json|[^/]+_Data\/globalgamemanagers\.assets)$/i.test(a.file))target(dir,a.file);
  const file=safe(dir,a.file);
  if(!fs.existsSync(file)||require('./game-print.cjs').exeHash(file)!==a.sha256)return false;
 }
 return true;
}
function read(file,limit=MAX){
 const s=fs.lstatSync(file);
 if(!s.isFile()||s.nlink!==1||s.size>limit)conflict();
 return fs.readFileSync(file);
}
function backup(dir,hash){
 if(!digest(hash))conflict();
 const bytes=read(safe(dir,HOME,SUB,hash+'.bak'));
 if(sha(bytes)!==hash)conflict();
 return bytes;
}
function journal(dir){return safe(dir,HOME,SUB,'manifest.json');}
function hasJournal(dir){return fs.existsSync(path.join(dir,HOME,SUB,'manifest.json'));}
function state(dir){
 if(!hasJournal(dir))return {version:1,active:null};
 const m=JSON.parse(read(journal(dir),1<<20));
 if(m?.version!==1)conflict();
 for(const list of [m.active?.files,m.preparing,m.pending]){
  if(list==null)continue;
  if(!Array.isArray(list)||!list.length||list.length>2048)conflict();
  const seen=new Set();let total=0;
  for(const e of list){
   const file=target(dir,e.file),id=file.toLowerCase();
   if(seen.has(id)||!digest(e.from)||!digest(e.to)||(total+=fs.statSync(file).size)>MAX_TOTAL)conflict();
   seen.add(id);
  }
 }
 if(m.active&&(!m.active.files||!m.active.edition||!m.active.language))conflict();
 return m;
}
function publish(dir,value){
 const file=journal(dir),bytes=Buffer.from(JSON.stringify(value));
 if(bytes.length>1<<20)conflict();
 restore.writeAtomic(file,bytes);
 if(!read(file,1<<20).equals(bytes))conflict();
}
function discard(dir){
 const file=journal(dir),folder=path.dirname(file);
 if(fs.existsSync(file))fs.unlinkSync(file);
 for(const d of [folder,path.dirname(folder)]){
  try{if(!fs.readdirSync(d).length)fs.rmdirSync(d);}catch{}
 }
}
/* Delete only images referenced by our previous journal, never another restore's files. */
function retire(dir,old,next){
 const keep=new Set(next?.files.map(e=>e.from));
 for(const e of [...old.active?.files||[],...old.preparing||[],...old.pending||[]]){
  if(!keep.has(e.from))try{fs.unlinkSync(safe(dir,HOME,SUB,e.from+'.bak'));}catch{}
 }
 if(!next){
  try{embedded.refreshAfterLaunch(dir);}catch{} // Only a cache. The restore manifest is never discarded here.
  try{discard(dir);}catch{}
 }
}
function snapshot(dir){
 const {active,preparing,pending}=state(dir);if(preparing||pending)throw Error('LAUNCH_SCRIPT_RECOVERY');
 if(active&&!matchesRelease(dir,active.anchors))conflict();
 const originals=new Map();
 for(const e of active?.files||[]){
  const file=target(dir,e.file);
  if(sha(read(file))!==e.to)conflict();
  originals.set(file,backup(dir,e.from));
 }
 return {active,originals};
}
function ensureIdle(dir,io){if((io.running||restore.gameRunning)(dir))throw Error('GAME_RUNNING');}
function replace(dir,name,expected,bytes,io,write){
 const file=target(dir,name);
 // The backup and the temp file can take seconds. Repeat the process and
 // identity checks immediately before each rename, including retries and undo.
 const check=()=>{
  if(sha(read(target(dir,name)))!==expected)conflict();
  ensureIdle(dir,io);
 };
 if(write){check();write(file,bytes);}
 else restore.writeAtomic(file,bytes,check);
}
function rollBack(dir,m,io){
 if(!matchesRelease(dir,m.anchors))conflict();
 // Validate every before-image and both allowed on-disk states before writing the first one.
 const entries=m.pending.map(e=>{
  const file=target(dir,e.file),bytes=backup(dir,e.from),live=sha(read(file));
  if(live!==e.from&&live!==e.to)conflict();
  return {...e,bytes,filePath:file};
 });
 for(const e of entries.reverse()){
  const actual=sha(read(e.filePath));
  if(actual===e.from)continue;
  if(actual!==e.to)conflict();
  replace(dir,e.file,e.to,e.bytes,io);
  if(sha(read(e.filePath))!==e.from)conflict();
 }
 publish(dir,{version:1,active:m.active});
 retire(dir,m,m.active);
}
function recover(dir,io={}){
 const stale=embedded.lockState(dir)==='stale';
 if(!hasJournal(dir)){
  if(!stale||JSON.parse(read(safe(dir,'.megulit-embedded-lock','owner.json'),4096)).operation!=='launch')return false;
 }
 const prior=state(dir);
 if(!stale&&!prior.preparing&&!prior.pending)return false;
 const release=embedded._internal.acquireLock(dir,true,'launch');
 try{
  const current=state(dir);
  if(current.pending)rollBack(dir,current,io);
  else if(current.preparing)cancelBackup(dir,current);
  return true;
 }catch{throw Error('LAUNCH_SCRIPT_RECOVERY');}
 finally{release();}
}
function cancelBackup(dir,stage){
 publish(dir,{version:1,active:stage.active});
 retire(dir,stage,stage.active);
}
function readLocal(dir,relative,limit){
 return read(safe(dir,relative),limit);
}
function begin(dir,plan,io={}){
 const release=embedded._internal.acquireLock(dir,true,'launch');
 let preparing=null,pending=null,handedOff=false;
 try{
  const {active,originals}=snapshot(dir);
  if(active&&plan&&plan.edition!==active.edition)conflict();
  const anchors=plan?.anchors||active?.anchors||[];
  if(!matchesRelease(dir,anchors))conflict();
  const next=new Map(),writes=[],files=[];
  for(const w of plan?.writes||[]){
   const file=target(dir,w.file);
   if(next.size>=2048||next.has(file)||!Buffer.isBuffer(w.next)||w.next.length>MAX||!digest(w.originalSha256))conflict();
   next.set(file,w);
  }
  for(const e of active?.files||[]){
   const file=target(dir,e.file);
   if(!next.has(file))next.set(file,{file:e.file,originalSha256:e.from,next:originals.get(file)});
  }
  let total=0;
  for(const [file,w] of next){
   const bytes=read(file),from=sha(bytes),to=sha(w.next),base=originals.get(file)||bytes;
   if((total+=Math.max(bytes.length,w.next.length))>MAX_TOTAL||sha(base)!==w.originalSha256)conflict();
   if(w.originalSha256!==to)files.push({file:w.file,from:w.originalSha256,to});
   if(from!==to)writes.push({file:w.file,from,to,bytes,next:w.next});
  }
  if(!writes.length)return null;
  ensureIdle(dir,io);
  const folder=path.dirname(journal(dir));
  fs.mkdirSync(folder,{recursive:true});
  const changes=writes.map(({file,from,to})=>({file,from,to}));
  preparing={version:1,active,preparing:changes};
  publish(dir,preparing);
  for(const e of writes){
   const keep=safe(dir,HOME,SUB,e.from+'.bak');
   if(!fs.existsSync(keep))restore.writeAtomic(keep,e.bytes);
   backup(dir,e.from);
  }
  const record={version:1,active,anchors,pending:changes};
  publish(dir,record);pending=record;
  for(const e of writes){
   replace(dir,e.file,e.from,e.next,io,io.write);
   if(sha(read(target(dir,e.file)))!==e.to)conflict();
  }
  const selected=files.length?{edition:plan.edition,language:plan.language,files,anchors}:null;
  handedOff=true;
  function finish(commit){
   if(!pending)return;
   pending=null;
   try{
    if(commit){
     publish(dir,{version:1,active:selected});
     retire(dir,record,selected);
    }else rollBack(dir,record,io);
   }catch{throw Error('LAUNCH_SCRIPT_RECOVERY');}
   finally{release();}
  }
  return {changed:writes.length,commit:()=>finish(true),rollback:()=>finish(false)};
 }catch(error){
  try{if(pending)rollBack(dir,pending,io);else if(preparing)cancelBackup(dir,preparing);}catch{throw Error('LAUNCH_SCRIPT_RECOVERY');}
  throw error;
 }finally{if(!handedOff)release();}
}
function switchTo(dir,plan,io={}){
 const tx=begin(dir,plan,io);
 tx?.commit();
 return tx?.changed||0;
}
function reset(dir,io={}){
 recover(dir,io);
 if(hasJournal(dir)){
  const {active}=state(dir);
  if(active&&!matchesRelease(dir,active.anchors))return;
  switchTo(dir,null,io);
 }
}
module.exports={sha,readLocal,hasJournal,snapshot,recover,reset,begin,switchTo,target};
