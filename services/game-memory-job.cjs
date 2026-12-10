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

/* one build: returns the stored profile, or null when there was nothing to build from. The work (reading the script, building)
   is computeNow, in the worker; the write (load, merge, save) is commitNow, on the service thread, where the page's edits
   (services/game-memory-api.cjs) are written too: the two never interleave, so an edit made while a build runs is kept. */
function runNow(job){return commitNow(job,computeNow(job));}
function computeNow({root,key,exe,gameId,vndbId='',titles=[],title={}}){
 const memory=require('../core/game-memory.cjs'),ot=require('./original-text.cjs');
 const indexFile=exe?ot.scriptIndexFile(root,exe,gameId):null;
 const vn=require('../core/name-reading.cjs').cachedCharacters(path.join(root,'cache','vndb-names'),vndbId,titles);
 /* 2026-12-10 the Chinese names Bangumi gives the characters, fetched at binding (schedule below) */
 const bangumi=require('../core/bangumi.cjs'),cast=bangumi.cachedCast(path.join(root,'cache','bangumi-names'),bangumi.castKey(vn.id||vndbId,titles))?.characters||[];
 let stamp='';try{if(indexFile){const st=fs.statSync(indexFile);stamp=[path.basename(indexFile),st.size,Math.floor(st.mtimeMs)].join('|');}}catch{}
 /* the VNDB part changes with any edit there (aliases and sex added to an old cache keep the count), so it is a hash */
 const want={builder:BUILDER,index:stamp,vndb:vn.id+':'+crypto.createHash('sha1').update(JSON.stringify(vn.characters)).digest('hex').slice(0,16),
  ...(cast.length?{bangumi:crypto.createHash('sha1').update(JSON.stringify(cast)).digest('hex').slice(0,16)}:{})};
 const before=memory.load(root,key),had=before.sources?.build||{};
 if(before.updatedAt&&had.builder===want.builder&&had.index===want.index&&had.vndb===want.vndb&&(had.bangumi||'')===(want.bangumi||''))return {same:true};
 let index=null;if(indexFile)try{index=ot.readIndex(indexFile);if(!Array.isArray(index.lines))index=null;}catch{index=null;}
 if(!index&&!vn.characters.length)return {nothing:true};
 const auto=require('../core/game-memory-build.cjs').build({lines:index?.lines||[],who:index?.who,sizes:index?.sizes,ruby:index?.ruby,vndbCharacters:vn.characters,bangumiCharacters:cast,title,engine:index?.engine||'',vndb:vn.id});
 return {auto,want,vndb:{id:vn.id,characters:vn.characters.length}};
}
function commitNow({root,key,now=Date.now()},computed){
 const memory=require('../core/game-memory.cjs');
 if(!computed||computed.nothing)return null;
 if(computed.same)return memory.load(root,key);
 /* a profile that exists but cannot be read (damaged, or from a newer MeguLit) is never written over */
 if(memory.state(root,key)==='unreadable')throw Error('GAME_MEMORY_UNREADABLE');
 const {auto,want,vndb}=computed,stored=memory.load(root,key);
 const next=memory.merge(stored,{...auto,key,updatedAt:now,sources:{...stored.sources,...auto.sources,build:want,vndb}});
 return memory.save(root,key,next);
}

/* the build in a worker thread; resolves to the stored profile or null; a failure is logged */
function run(job,{log=()=>{}}={}){
 return new Promise(resolve=>{
  let worker;try{worker=new Worker(__filename,{workerData:job});}catch(error){log('game memory: worker did not start: '+error.message);return resolve(null);}
  let done=false;const finish=v=>{if(!done){done=true;resolve(v);}};
  worker.once('message',m=>{if(!m?.ok){log('game memory: build failed: '+m?.error);return finish(null);}
   if(job.mode)return finish(m.value);
   try{finish(commitNow(job,m.value));}catch(error){log('game memory: not saved: '+error.message);finish(null);}});
  worker.once('error',error=>{log('game memory: worker error: '+error.message);finish(null);});worker.once('exit',()=>finish(null));
 });
}

/* 2026-11-29 the profile completed by the user's own language model (core/game-memory-complete.cjs), unless the user turned it off
   (用翻译模型完善游戏档案, on by default since 2026-12-08: a saved false stays off), sends the profile with each line (memoryTokens above 0) and translates with a hosted chat
   model: once per script version and engine. A model on this computer is left out for now: the request (up to about 14 000 tokens)
   does not fit the window MeguLit's own server runs with, and it would hold a one-slot server away from the game's lines.
   Every attempt is written down: an answer that could not be used is not paid for again on every launch (two tries per script
   version and engine, then not before a day has passed). One completion at a time per game. */
const RETRY_MS=24*60*60*1000,TRIES=2,inFlight=new Map();
function attempts(stored,by,stamp){const list=Array.isArray(stored.sources?.modelTries)?stored.sources.modelTries:[];return list.find(x=>x&&x.by===by&&x.stamp===stamp)||null;}
function noteTry(root,key,{by,stamp,ok,why,now=Date.now()}){
 const memory=require('../core/game-memory.cjs'),stored=memory.load(root,key);
 const list=(Array.isArray(stored.sources?.modelTries)?stored.sources.modelTries:[]).filter(x=>x&&!(x.by===by&&x.stamp===stamp));
 const before=attempts(stored,by,stamp);
 list.push({by,stamp,ok:!!ok,tries:(before?.tries||0)+1,at:now,...(why?{why:String(why).slice(0,80)}:{})});
 stored.sources={...stored.sources,modelTries:list.slice(-20)};memory.save(root,key,stored);
}
async function complete(reader,target,options={}){
 const key=target?.key;if(!key)return null;if(inFlight.has(key))return inFlight.get(key);
 const p=completeOnce(reader,target,options).finally(()=>inFlight.delete(key));inFlight.set(key,p);return p;
}
async function completeOnce(reader,{key,exe,gameId},{log=()=>{},prepareWith=prepareInWorker,now=()=>Date.now(),shared=require('./game-memory-share.cjs')}={}){
 const prefs=reader.prefs?.()||{};
 if(prefs.memoryTokens!==undefined&&!(Number(prefs.memoryTokens)>0))return null;
 /* 2026-12-10 a game someone's model already completed, reviewed and signed by us (services/game-memory-share.cjs): its profile
    comes from there and no model is asked. Applied once per document revision. */
 const memory=require('../core/game-memory.cjs');let skey='';
 try{skey=await shared.shareKey(reader.root,{vndb:memory.load(reader.root,key).vndb,exe});}catch{}
 if(skey&&reader.workKey===key){let doc=null;try{doc=await shared.lookup(reader.root,skey);}catch(error){log('game memory: shared profile: '+error.message);}
  if(doc){const had=memory.load(reader.root,key).sources?.shared;if(had?.key===doc.key&&had.rev===doc.rev)return null;
   const n=shared.apply(reader.root,key,doc,{now:now()});log('game memory: shared profile '+doc.key+' rev '+doc.rev+' applied to '+n+' entries, no model asked');return memory.load(reader.root,key);}}
 if(prefs.memoryComplete===false)return null;
 const providers=require('../core/providers.cjs');let options;try{options=providers.resolveOptions(prefs);}catch{return null;}
 if(!providers.sendsMemory(options.provider)||providers.localEngine(options.provider,options.baseUrl)||reader.workKey!==key)return null;
 const done=require('../core/game-memory-complete.cjs');
 const stored=memory.load(reader.root,key),by=options.provider+':'+(options.model||''),stamp=[stored.sources?.build?.index||'',stored.sources?.build?.vndb||''].join('|');
 const tried=attempts(stored,by,stamp);
 if(tried&&(tried.ok||(tried.tries>=TRIES&&now()-tried.at<RETRY_MS)))return null;
 /* the script index is read and sampled off the service thread */
 const prep=await prepareWith({root:reader.root,key,exe,gameId});if(!prep||reader.workKey!==key)return null;
 const started=now();let reply;
 try{reply=await reader.translator().chat(done.messages(prep,{lang:prefs.learnerLanguage==='en'?'en':'zh'}),options,{maxTokens:done.LIMITS.maxTokens});}
 catch(error){noteTry(reader.root,key,{by,stamp,ok:false,why:error.message,now:now()});log('game memory: completion by '+by+' failed: '+error.message);return null;}
 const result=done.parse(reply.text,prep);
 if(!result){noteTry(reader.root,key,{by,stamp,ok:false,why:'unusable answer',now:now()});log('game memory: completion by '+by+' gave no usable answer');return null;}
 done.apply(reader.root,key,result,{by,stamp});noteTry(reader.root,key,{by,stamp,ok:true,now:now()});
 /* what the model filled in goes to the review queue for everyone else, when 共享适配 is on (submit checks it) */
 if(skey)Promise.resolve().then(()=>shared.submit(reader.root,skey,memory.view(memory.load(reader.root,key)))).then(r=>log('game memory: shared to the review queue: '+(r?.sent?'sent':r?.reason||'no'))).catch(()=>{});
 log('game memory: completed by '+by+' in '+(now()-started)+' ms'+(reply.usage?' tokens in '+(reply.usage.prompt_tokens??'?')+' out '+(reply.usage.completion_tokens??'?'):''));
 return memory.load(reader.root,key);
}
/* in a worker: read the script index and pick the samples (core/game-memory-complete.cjs prepare) */
function prepareNow({root,key,exe,gameId}){
 const memory=require('../core/game-memory.cjs'),ot=require('./original-text.cjs');
 let index=null;try{const file=exe?ot.scriptIndexFile(root,exe,gameId):null;if(file)index=ot.readIndex(file);}catch{}
 return require('../core/game-memory-complete.cjs').prepare(memory.view(memory.load(root,key)),index);
}
function prepareInWorker(job){return run({...job,mode:'prepare'});}

function cancel(reader){if(reader?.gameMemoryTimer){clearTimeout(reader.gameMemoryTimer);reader.gameMemoryTimer=null;}}
/* 2026-12-10 the characters' Chinese names from Bangumi (core/bangumi.cjs workCast), fetched or taken from the cache before the build */
async function castNow({root,vndbId,titles}){
 const bangumi=require('../core/bangumi.cjs'),vn=require('../core/name-reading.cjs').cachedCharacters(path.join(root,'cache','vndb-names'),vndbId,titles);
 await bangumi.workCast(titles,{folder:path.join(root,'cache','bangumi-names'),key:bangumi.castKey(vn.id||vndbId,titles)});
}
/* called when a game is bound (services/reader.cjs): one build per binding, dropped when the game changes or the reader stops first */
function schedule(reader,{key,exe,game},{delay=DELAY,build=run,completeWith=complete,castWith=castNow}={}){
 cancel(reader);if(!key||!reader?.root)return;
 const {vndbId,titles}=require('../core/name-reading.cjs').gameVndb(game);
 const log=line=>{try{reader.runtime?.log?.(line);}catch{}};
 reader.gameMemoryTimer=setTimeout(()=>{reader.gameMemoryTimer=null;if(reader.workKey!==key)return;
  Promise.resolve().then(()=>castWith({root:reader.root,vndbId,titles})).catch(error=>log('game memory: Bangumi names: '+error.message))
  .then(()=>reader.workKey===key?build({root:reader.root,key,exe,gameId:game?.id||null,vndbId,titles,title:{ja:String(game?.title||'')}},{log}):null).then(async value=>{if(value&&reader.workKey===key)try{reader.emit?.('reader-event',{type:'gameMemory',key,characters:value.characters.length,terms:value.terms.length});}catch{}
   /* the per-game prompt written from it, or offered (core/game-prompt.cjs) */
   try{reader.applyGamePrompt?.(key);}catch(error){log('game prompt: '+error.message);}
   /* then the user's model, when turned on (the per-game prompt, when written from the profile, follows it) */
   try{if(value&&reader.workKey===key&&await completeWith(reader,{key,exe,gameId:game?.id||null},{log}))reader.applyGamePrompt?.(key);}catch(error){log('game memory: completion failed: '+error.message);}});
 },delay);
 reader.gameMemoryTimer.unref?.();
}

if(!isMainThread&&workerData&&parentPort){
 try{parentPort.postMessage({ok:true,value:workerData.mode==='prepare'?prepareNow(workerData):computeNow(workerData)});}catch(error){parentPort.postMessage({ok:false,error:String(error?.message||error)});}
}

module.exports={schedule,cancel,run,runNow,computeNow,commitNow,complete,prepareNow,castNow,BUILDER,DELAY};
