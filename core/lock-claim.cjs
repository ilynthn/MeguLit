// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Removing a lock file that another process made (its owner died, or the lock went stale), without two removers both winning.

   The old pattern was "read the lock, decide it is dead, unlink it, create my own with O_EXCL". Two takers that both read the dead
   lock could interleave so that the slow one unlinked the lock the fast one had just made, and both held the lock. Guarding the
   read+unlink with a mkdir mutex that is stolen after N seconds only moves the problem: a taker stalled longer than N (machine under
   load, process suspended, antivirus scan) is overtaken by the next one and then unlinks the new lock.

   Here every removal of a lock that the remover did not create runs under a claim on that one lock instance:
   - instance(file) names one lock instance: the file's own id on its volume, its creation time and its content. A lock made again
     at the same path is a different instance (new file id), so an instance, once gone, never comes back.
   - the claim is a file <base>.<instance>.claim created atomically (hard link from a written temp file: it exists only with its
     full content, and only one creator succeeds). Inside the claim the caller reads the lock again and removes it only when it is
     still the same instance. Nobody else can remove that instance meanwhile: every remover needs the same claim.
   - the claim holder's death is detected by its pid (same host), never by time. A claim whose maker is dead is never deleted while
     its instance is still there; the next taker claims one level deeper, <claim>.<that claim's instance>.claim, which again only
     one creator gets. Claim files are cleaned up only once the lock instance they are about is gone, when they no longer matter.
   So two live processes never hold claims on the same live instance at once, and a lock instance is removed at most once.

   createExclusive(file, body) makes a lock file that is never seen half written (same hard-link trick); on a volume without hard
   links it falls back to O_EXCL create + write. */
const fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto');

const HOST=os.hostname(),MAX_DEPTH=8,UNREADABLE_MS=5000;
const alive=pid=>{pid=Number(pid);if(!Number.isInteger(pid)||pid<=0)return false;try{process.kill(pid,0);return true;}catch(e){return e.code==='EPERM';}};
const sleepSync=ms=>{try{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);}catch{}};
const token=()=>crypto.randomBytes(8).toString('hex');
const NO_LINK=new Set(['EPERM','ENOTSUP','ENOSYS','EINVAL','EXDEV','EACCES']);

/* Windows: a file another process is deleting stays visible for a moment and opening it fails with EPERM ("delete pending"); creating
   a file of that name fails the same way. Such calls are retried briefly; a real permission error is still thrown. */
const PENDING=new Set(['EPERM','EACCES','EBUSY']);
function retryPending(fn){for(let i=0;;i++){try{return fn();}catch(e){if(!PENDING.has(e.code)||i>=40)throw e;sleepSync(1+(i>>3));}}}

/* One lock instance: {id, raw, mtimeMs} or null when there is none. raw is '' for a folder. */
function snapshot(file){return retryPending(()=>{let st;try{st=fs.statSync(file,{bigint:true});}catch(e){if(e.code==='ENOENT'||e.code==='ENOTDIR')return null;throw e;}
 let raw='';if(st.isFile()){try{raw=fs.readFileSync(file,'utf8');}catch(e){if(e.code==='ENOENT')return null;throw e;}}
 const id=crypto.createHash('sha1').update(st.dev+'|'+st.ino+'|'+st.birthtimeNs+'|'+st.isDirectory()+'|').update(raw).digest('hex').slice(0,16);
 return {id,raw,mtimeMs:Number(st.mtimeMs)};});}

/* Creates file with body, failing with EEXIST when it is already there. Readers never see it empty or half written. */
function createExclusive(file,body){const tmp=file+'.'+process.pid+'-'+token()+'.tmp';fs.writeFileSync(tmp,body,{flag:'wx'});
 try{retryPending(()=>{try{fs.linkSync(tmp,file);}
  catch(e){if(e.code==='EEXIST'||!NO_LINK.has(e.code))throw e;
   /* refused: either the name is still being deleted (then it is there: retried) or this volume has no hard links */
   let seen='EEXIST';try{fs.statSync(file);}catch(s){seen=s.code==='ENOENT'?'':s.code;}
   if(seen==='EEXIST'){const x=Error('EEXIST: file already exists, '+file);x.code='EEXIST';throw x;}
   if(seen)throw e;fs.writeFileSync(file,body,{flag:'wx'});}});}
 finally{try{fs.unlinkSync(tmp);}catch{}}}

/* A claim nobody is working under any more: its maker (same host) is dead. null when the claim file is gone. */
function claimDead(snap){if(!snap)return null;let c;try{c=JSON.parse(snap.raw);}catch{return Date.now()-snap.mtimeMs>UNREADABLE_MS;}
 return (c.host||HOST)===HOST&&!alive(c.pid);}

/* Runs fn() while holding the one claim on lock instance id at base. fn must read the lock again and only change it when it is still
   that instance. current() names the instance there now (default: snapshot(base)). Returns {ok:true,value}, or {ok:false} when a live
   process holds the claim (or MAX_DEPTH dead claimers are stacked up). */
function withClaim(base,id,fn,{current=()=>snapshot(base)?.id}={}){
 const body=JSON.stringify({pid:process.pid,host:HOST,at:new Date().toISOString(),token:token()})+'\n';
 const chain=[];let top=base+'.'+id+'.claim';
 for(let tries=0;;tries++){if(tries>50)return {ok:false};
  try{createExclusive(top,body);break;}catch(e){if(e.code!=='EEXIST')throw e;}
  const held=snapshot(top),dead=claimDead(held);
  if(dead===null)continue;/* it was just removed: try that name again */
  if(!dead)return {ok:false};
  /* its maker is dead. Make sure it is still that claim file (a live maker removes its own claim before it exits); a dead maker's claim
     then stays until the lock instance is gone, so the deeper name below is the only way on and only one creator gets it. */
  if(snapshot(top)?.id!==held.id)continue;
  if(chain.length>=MAX_DEPTH)return {ok:false};
  chain.push(top);top=top+'.'+held.id+'.claim';}
 let value;
 try{value=fn();}
 finally{let gone=true;try{gone=current()!==id;}catch{gone=false;}
  if(gone)for(const p of chain)try{fs.unlinkSync(p);}catch{}
  try{fs.unlinkSync(top);}catch{}}
 return {ok:true,value};}

/* Removes the lock at file when it is still instance id (and test(snapshot) agrees). true when this call removed it. */
function removeIf(file,id,test=()=>true){
 const r=withClaim(file,id,()=>{const now=snapshot(file);if(!now||now.id!==id||!test(now))return false;fs.unlinkSync(file);return true;});
 return r.ok&&r.value===true;}

module.exports={snapshot,createExclusive,withClaim,removeIf,retryPending,alive,sleepSync,UNREADABLE_MS};
