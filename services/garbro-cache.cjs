// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const KEY=/^(?:[0-9a-f]{16}|[0-9a-f]{24})$/i;
const RETIRED=/^(?:[0-9a-f]{16}|[0-9a-f]{24})\.evict-[0-9a-f-]{36}$/i;
const LIMIT=2*1024**3; // Four full GARbro script extractions.
const STAGE=/^extract-([1-9]\d*)-[A-Za-z0-9]{6}$/;
const LEGACY_STAGE=/^extract-[A-Za-z0-9]{6}$/;
const marker=dir=>path.join(dir,'.last-used');
const rootOf=root=>path.resolve(process.env.MEGULIT_GARBRO_CACHE||path.join(root,'cache','garbro'));

function ownedDirectory(dir){
 try{return fs.lstatSync(dir).isDirectory()&&path.relative(dir,fs.realpathSync.native(dir))==='';}catch{return false;}
}
function touch(dir){
 if(!ownedDirectory(dir))return;
 const file=marker(dir);
 try{
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if(!stat){fs.closeSync(fs.openSync(file,'wx'));return;}
  if(!stat.isFile()||stat.nlink!==1)return;
  const now=new Date();fs.lutimesSync(file,now,now);
 }catch{} // Read-only caches can still serve their scripts.
}
function accessed(dir){
 return (fs.lstatSync(marker(dir),{throwIfNoEntry:false})||fs.lstatSync(dir)).mtimeMs;
}
function retire(dir){
 if(!KEY.test(path.basename(dir))||!ownedDirectory(dir))throw Error('GARBRO_CACHE_PATH');
 const destination=dir+'.evict-'+randomUUID();
 fs.renameSync(dir,destination);
 return destination;
}
async function bytes(dir){
 let total=0;
 for(const entry of await fs.promises.readdir(dir,{withFileTypes:true})){
  const file=path.join(dir,entry.name);
  if(entry.isDirectory())total+=await bytes(file);
  else if(entry.isFile())total+=(await fs.promises.lstat(file)).size;
 }
 return total;
}
// A worker thread shares its PID with the service. SQLite releases this worker's private
// lock on termination, even if JS finally never runs. The PID covers the short setup window.
function leaseStage(dir){
 const lease=new (require('node:sqlite').DatabaseSync)(path.join(dir,'owner.sqlite'));
 try{
  lease.exec('PRAGMA locking_mode=EXCLUSIVE; PRAGMA user_version=1');
  const tmp=path.join(dir,'data'),host=path.join(dir,'host.lock');
  fs.writeFileSync(host,'',{flag:'wx'});
  return {tmp,host,lease};
 }catch(error){lease.close();throw error;}
}
function workerOwns(dir){
 const match=STAGE.exec(path.basename(dir));
 // Older builds gave each unpack a fresh anonymous directory. A reboot ends all of its writers.
 if(!match)return fs.lstatSync(dir).mtimeMs>=Date.now()-require('node:os').uptime()*1000;
 const pid=Number(match[1]);
 try{process.kill(pid,0);}catch(error){if(error.code==='ESRCH')return false;}
 let db;
 try{
  const file=path.join(dir,'owner.sqlite');
  if(fs.lstatSync(file,{throwIfNoEntry:false})?.isFile()){
   db=new (require('node:sqlite').DatabaseSync)(file,{readOnly:true});
   if(db.prepare('PRAGMA user_version').get().user_version===1)return false;
  }
 }catch{return true;}finally{db?.close();}
 return true;
}
const stageName=name=>STAGE.test(name)||LEGACY_STAGE.test(name);
function hostOwns(dir){
 try{fs.closeSync(fs.openSync(path.join(dir,'host.lock'),'r'));return false;}
 catch(error){return error.code!=='ENOENT';}
}
function extracting(parent){
 try{
  if(!ownedDirectory(parent))return fs.existsSync(parent);
  return fs.readdirSync(parent,{withFileTypes:true}).some(entry=>{
   const dir=path.join(parent,entry.name);
   return !entry.isDirectory()||!stageName(entry.name)||!ownedDirectory(dir)||workerOwns(dir)||hostOwns(dir);
  });
 }catch(error){return error.code!=='ENOENT';}
}
function detachHost(dir){
 // The PowerShell child can outlive the JS worker. Its exclusive handle prevents unlink,
 // and Open (not OpenOrCreate) prevents a late-starting child entering a reclaimed stage.
 try{fs.unlinkSync(path.join(dir,'host.lock'));return true;}
 catch(error){return error.code==='ENOENT';}
}
function dropEmptyParent(dir){
 try{fs.rmdirSync(path.dirname(dir));}catch{} // Another worker may still own a sibling.
}
function inUse(root,dir){
 if(extracting(dir+'.part'))return true;
 const game=require('./card-wall.cjs').playingGame(root);
 if(!game)return false;
 if(!game.executable)return true; // The reader is still resolving the bound process.
 for(const manifest of ['done.json','failed.json']){
  try{
   const {archive}=JSON.parse(fs.readFileSync(path.join(dir,manifest),'utf8'));
   if(!path.isAbsolute(archive))continue;
   const rel=path.relative(path.dirname(game.executable),archive);
   return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);
  }catch{}
 }
 return true; // An old entry with unknown ownership can wait until the game exits.
}
async function prune(root,cache){
 if(!ownedDirectory(cache))return;
 const rows=[];
 for(const entry of await fs.promises.readdir(cache,{withFileTypes:true})){
  const retired=RETIRED.test(entry.name);
  const stages=entry.name.endsWith('.part')&&KEY.test(entry.name.slice(0,-5));
  if(!entry.isDirectory()||(!retired&&!stages&&!KEY.test(entry.name)))continue;
  const dir=path.resolve(cache,entry.name);
  if(path.dirname(dir)!==cache||!ownedDirectory(dir))continue;
  try{
   if(stages){
    for(const stage of await fs.promises.readdir(dir,{withFileTypes:true})){
     const child=path.join(dir,stage.name);
     if(stage.isDirectory()&&stageName(stage.name)&&ownedDirectory(child)){
      try{rows.push({dir:child,stage:true,at:fs.lstatSync(child).mtimeMs,size:await bytes(child)});}catch{}
     }
    }
   }else rows.push({dir,retired,at:retired?0:accessed(dir),size:await bytes(dir)});
  }catch{}
 }
 rows.sort((a,b)=>a.at-b.at||a.dir.localeCompare(b.dir));
 let total=rows.reduce((n,row)=>n+row.size,0);
 for(const row of rows){
  if(!row.retired&&total<=LIMIT)break;
  try{
   let dir=row.dir;
   if(!fs.existsSync(dir)){total-=row.size;continue;} // Another worker already retired it.
   if(!ownedDirectory(dir))continue;
   if(row.stage){
    if(workerOwns(dir)||!detachHost(dir))continue;
   }else if(!row.retired){
    if(accessed(dir)!==row.at||inUse(root,dir))continue;
    // Detach this generation before recursive removal. A concurrent unpack may publish the same key.
    dir=retire(row.dir);
   }
   await fs.promises.rm(dir,{recursive:true});
   if(row.stage)dropEmptyParent(dir);
   total-=row.size;
  }catch{} // A locked directory (including a partially removed one) is retried on the next pass.
 }
}

const pending=new Map();
function schedule(root){
 const cache=rootOf(root),existing=pending.get(cache);
 if(existing){existing.again=true;return existing.done;}
 const job={again:false};
 pending.set(cache,job);
 job.done=(async()=>{
  try{do{job.again=false;await prune(root,cache);}while(job.again);}
  catch{}finally{pending.delete(cache);}
 })();
 return job.done;
}
// Eviction runs after an unpack returns. A process that exits right after unpacking (the probe worker is killed once it
// answers) waits here first, or the cache keeps growing past LIMIT.
function settled(){return Promise.all([...pending.values()].map(job=>job.done));}
module.exports={rootOf,ownedDirectory,touch,schedule,settled,retire,leaseStage,detachHost,dropEmptyParent};
