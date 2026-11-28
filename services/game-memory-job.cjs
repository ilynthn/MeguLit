// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 builds the game profile (core/game-memory.cjs) in the background after a game is bound: 30 s later, when the reader,
   the hooks and the VNDB names (core/name-reading.cjs, fetched at binding) have settled, in a worker thread so a large script never
   holds up the service or the game. Rebuilt only when the script index, the VNDB characters or the builder changed. Nothing leaves
   this computer.
   Not behind services/background-budget.cjs: that waits until no game runs, and the profile is wanted for the game being played.
   One build per binding and script change, about 3 s for 160 000 lines, off the service thread. */
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const BUILDER=2,DELAY=30000;

/* one build: returns the stored profile, or null when there was nothing to build from */
function runNow({root,key,exe,gameId,vndbId='',titles=[],title={},now=Date.now()}){
 const memory=require('../core/game-memory.cjs'),ot=require('./original-text.cjs');
 const indexFile=exe?ot.scriptIndexFile(root,exe,gameId):null;
 const vn=require('../core/name-reading.cjs').cachedCharacters(path.join(root,'cache','vndb-names'),vndbId,titles);
 let stamp='';try{if(indexFile){const st=fs.statSync(indexFile);stamp=[path.basename(indexFile),st.size,Math.floor(st.mtimeMs)].join('|');}}catch{}
 /* the VNDB part changes with any edit there (aliases and sex added to an old cache keep the count), so it is a hash */
 const want={builder:BUILDER,index:stamp,vndb:vn.id+':'+crypto.createHash('sha1').update(JSON.stringify(vn.characters)).digest('hex').slice(0,16)};
 const before=memory.load(root,key),had=before.sources?.build||{};
 if(before.updatedAt&&had.builder===want.builder&&had.index===want.index&&had.vndb===want.vndb)return before;
 let index=null;if(indexFile)try{index=ot.readIndex(indexFile);if(!Array.isArray(index.lines))index=null;}catch{index=null;}
 if(!index&&!vn.characters.length)return null;
 const auto=require('../core/game-memory-build.cjs').build({lines:index?.lines||[],who:index?.who,sizes:index?.sizes,ruby:index?.ruby,vndbCharacters:vn.characters,title,engine:index?.engine||'',vndb:vn.id});
 /* read again right before merging: an edit the user made while the build ran is kept */
 const stored=memory.load(root,key);
 const next=memory.merge(stored,{...auto,key,updatedAt:now,sources:{...stored.sources,...auto.sources,build:want,vndb:{id:vn.id,characters:vn.characters.length}}});
 return memory.save(root,key,next);
}

/* the build in a worker thread; resolves to the stored profile or null; a failure is logged */
function run(job,{log=()=>{}}={}){
 return new Promise(resolve=>{
  let worker;try{worker=new Worker(__filename,{workerData:job});}catch(error){log('game memory: worker did not start: '+error.message);return resolve(null);}
  let done=false;const finish=v=>{if(!done){done=true;resolve(v);}};
  worker.once('message',m=>{if(!m?.ok)log('game memory: build failed: '+m?.error);finish(m?.ok?m.value:null);});
  worker.once('error',error=>{log('game memory: worker error: '+error.message);finish(null);});worker.once('exit',()=>finish(null));
 });
}

function cancel(reader){if(reader?.gameMemoryTimer){clearTimeout(reader.gameMemoryTimer);reader.gameMemoryTimer=null;}}
/* called when a game is bound (services/reader.cjs): one build per binding, dropped when the game changes or the reader stops first */
function schedule(reader,{key,exe,game},{delay=DELAY,build=run}={}){
 cancel(reader);if(!key||!reader?.root)return;
 const {vndbId,titles}=require('../core/name-reading.cjs').gameVndb(game);
 const log=line=>{try{reader.runtime?.log?.(line);}catch{}};
 reader.gameMemoryTimer=setTimeout(()=>{reader.gameMemoryTimer=null;if(reader.workKey!==key)return;
  build({root:reader.root,key,exe,gameId:game?.id||null,vndbId,titles,title:{ja:String(game?.title||'')}},{log}).then(value=>{if(value&&reader.workKey===key)try{reader.emit?.('reader-event',{type:'gameMemory',key,characters:value.characters.length,terms:value.terms.length});}catch{}
   /* the per-game prompt written from it, or offered (core/game-prompt.cjs) */
   try{reader.applyGamePrompt?.(key);}catch(error){log('game prompt: '+error.message);}});
 },delay);
 reader.gameMemoryTimer.unref?.();
}

if(!isMainThread&&workerData&&parentPort){
 try{parentPort.postMessage({ok:true,value:runNow(workerData)});}catch(error){parentPort.postMessage({ok:false,error:String(error?.message||error)});}
}

module.exports={schedule,cancel,run,runNow,BUILDER,DELAY};
