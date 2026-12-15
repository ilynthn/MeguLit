// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-13 (owner, 1.4.40: 「撤回设置什么的无法切到别的窗口了」「游戏内面板预览直接消失了」) the library scan runs in a worker thread.
   Telling a folder's engine (services/original-engines/registry.cjs, webbundle.cjs) lists, stats and reads files synchronously, down to
   six levels under a folder that looks like a web game; a game folder full of projects held the service thread for 34 s on one folder,
   minutes in all. Every page request waited behind it: a settings save never came back, so no other settings page or top tab opened
   (both wait for the save), and the 游戏内面板 preview never drew (it waits for ui_state and the game picture).
   The scan itself is unchanged (core/library.cjs Library.scan); only the thread is another one. Its network requests (VNDB, covers) are
   still made by the service thread's fetch, so they go where they always went and stop when the scan is stopped. library.json has one
   writer, the service thread (review of #2210): the worker does not write it, it sends the scanned games back and the caller's Library
   writes them, on the same thread as a settings save, so a setting saved while the scan finishes is kept. */
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');

if(!isMainThread&&workerData?.job==='library-scan'){
 const abort=new AbortController(),fetches=new Map();let nextFetch=0;
 const aborted=signal=>signal.reason??new DOMException('This operation was aborted','AbortError');
 globalThis.fetch=(url,init={})=>new Promise((resolve,reject)=>{
  const {signal,...rest}=init||{},id=++nextFetch;if(signal?.aborted)return reject(aborted(signal));
  const stop=()=>{fetches.delete(id);parentPort.postMessage({fetchAbort:id});reject(aborted(signal));};signal?.addEventListener('abort',stop,{once:true});
  fetches.set(id,{resolve:value=>{signal?.removeEventListener('abort',stop);resolve(value);},reject:error=>{signal?.removeEventListener('abort',stop);reject(error);}});
  const headers=rest.headers instanceof Headers?Object.fromEntries(rest.headers):rest.headers;
  parentPort.postMessage({fetch:{id,url:String(url),init:{...rest,...(headers?{headers}:{})}}});});
 parentPort.on('message',message=>{
  if(message==='abort'){abort.abort();return;}
  const reply=message?.fetchReply,waiting=reply&&fetches.get(reply.id);if(!waiting)return;fetches.delete(reply.id);
  if(reply.error)waiting.reject(Object.assign(Error(reply.error.message),{name:reply.error.name}));
  else waiting.resolve(new Response([101,204,205,304].includes(reply.status)?null:reply.body,{status:reply.status,statusText:reply.statusText,headers:reply.headers}));});
 (async()=>{
  const {Library,libraryScanFields}=require('../core/library.cjs'),library=new Library(require('../core/layout.cjs'));
  if(workerData.state)library.state=workerData.state;let wrote=false;library.write=()=>wrote=true;
  await library.scan(progress=>parentPort.postMessage({progress}),{...workerData.options,signal:abort.signal});
  // Resolving the playable program and locale can itself list game folders,
  // inspect executables and refresh an unknown engine. Keep that work here too.
  const games=wrote?await library.scanGames(library.state.games,abort.signal):[];
  parentPort.postMessage({done:{games,state:wrote?Object.fromEntries([...libraryScanFields].map(key=>[key,library.state[key]])):undefined,lookups:library.lookups||0,unconfirmed:library.unconfirmed||[],confirmedFolderMatches:[...(library.confirmedFolderMatches||[])]}});
 })().catch(error=>parentPort.postMessage({error:String(error?.message||error)}));
}

/* the worker's fetch, made here */
function relayFetch(worker,pending,{id,url,init}){
 const control=new AbortController();pending.set(id,control);
 const reply=(value,transfer)=>{pending.delete(id);try{worker.postMessage({fetchReply:{id,...value}},transfer);}catch{}};
 Promise.resolve().then(()=>globalThis.fetch(url,{...init,signal:control.signal}))
  .then(async response=>{const body=await response.arrayBuffer();reply({status:response.status,statusText:response.statusText,headers:[...response.headers],body},[body]);})
  .catch(error=>reply({error:{name:error?.name||'Error',message:String(error?.message||error)}}));
}

/* runs library.scan(progress,options) off this thread and leaves `library` as the scan in this thread would have */
function scanLibrary(library,progress=()=>{},{signal,...options}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return resolve();
  const worker=new Worker(__filename,{workerData:{job:'library-scan',state:library.state,options}}),pending=new Map();
  const stop=()=>worker.postMessage('abort');signal?.addEventListener('abort',stop,{once:true});
  let settled=false;const finish=(fn,value)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',stop);for(const control of pending.values())control.abort();pending.clear();worker.terminate().catch(()=>{});fn(value);};
  worker.on('message',message=>{
   if(message.fetch){relayFetch(worker,pending,message.fetch);return;}
   if(message.fetchAbort){pending.get(message.fetchAbort)?.abort();pending.delete(message.fetchAbort);return;}
   if(message.progress){progress(message.progress);return;}
   if(message.error){finish(reject,Error(message.error));return;}
   const done=message.done;if(!done)return;
   if(done.state){Object.assign(library.state,done.state);library.write();}
   library.lookups=done.lookups;library.unconfirmed=done.unconfirmed;library.confirmedFolderMatches=new Set(done.confirmedFolderMatches);
   finish(resolve,done.games);});
  worker.on('error',error=>finish(reject,error));
  worker.on('exit',code=>finish(code?reject:resolve,code?Error('LIBRARY_SCAN_EXIT '+code):undefined));
 });
}
module.exports={scanLibrary};
