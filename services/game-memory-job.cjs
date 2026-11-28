// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 builds the game profile (core/game-memory.cjs) in the background after a game is bound: 30 s later, when the reader,
   the hooks and the VNDB names (core/name-reading.cjs, fetched at binding) have settled, in a worker thread so a large script never
   holds up the service or the game. Rebuilt only when the script index or the builder changed. Nothing leaves this computer. */
const path=require('node:path'),fs=require('node:fs');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const BUILDER=1,DELAY=30000;

function vndbOf(game){try{const lib=JSON.parse(game?.original||'{}').library||{};return {vndbId:/^v?\d+$/i.test(lib.vndbId||'')?'v'+String(lib.vndbId).replace(/^v/i,''):'',titles:[game?.title,...(Array.isArray(lib.names)?lib.names:[])].filter(Boolean)};}catch{return {vndbId:'',titles:[game?.title].filter(Boolean)};}}

/* the VNDB characters core/name-reading.cjs keeps in cache/vndb-names; read only (that module owns the fetch) */
function vndbCharacters(root,vndbId,titles){
 const dir=path.join(root,'cache','vndb-names');let id=vndbId;
 if(!id)try{const known=JSON.parse(fs.readFileSync(path.join(dir,'titles.json'),'utf8'));for(const t of titles||[])if(known[t]?.id){id=known[t].id;break;}}catch{}
 if(!id)return {id:'',characters:[]};
 try{const v=JSON.parse(fs.readFileSync(path.join(dir,id+'.json'),'utf8'));return {id,characters:Array.isArray(v.characters)?v.characters:[]};}catch{return {id,characters:[]};}
}

/* one build: returns the stored profile, or null when there was nothing to build from */
function runNow({root,key,exe,gameId,vndbId='',titles=[],title={},now=Date.now()}){
 const memory=require('../core/game-memory.cjs'),stored=memory.load(root,key);
 const indexFile=exe?require('./original-text.cjs').scriptIndexFile(root,exe,gameId):null;
 const vn=vndbCharacters(root,vndbId,titles);
 let stamp='';try{if(indexFile){const st=fs.statSync(indexFile);stamp=[path.basename(indexFile),st.size,Math.floor(st.mtimeMs)].join('|');}}catch{}
 const want={builder:BUILDER,index:stamp,vndb:vn.id+':'+vn.characters.length};
 const had=stored.sources?.build||{};
 if(stored.updatedAt&&had.builder===want.builder&&had.index===want.index&&had.vndb===want.vndb)return stored;
 let index=null;
 if(indexFile)try{index=JSON.parse(fs.readFileSync(indexFile,'utf8'));if(index.schema!==require('./original-text.cjs').SCHEMA||!Array.isArray(index.lines))index=null;}catch{index=null;}
 if(!index&&!vn.characters.length)return null;
 const auto=require('../core/game-memory-build.cjs').build({lines:index?.lines||[],who:index?.who,sizes:index?.sizes,ruby:index?.ruby,vndbCharacters:vn.characters,title,engine:index?.engine||'',vndb:vn.id});
 const next=memory.merge(stored,{...auto,key,updatedAt:now,sources:{...stored.sources,...auto.sources,build:want,vndb:{id:vn.id,characters:vn.characters.length}}});
 return memory.save(root,key,next);
}

/* the build in a worker thread; resolves to the stored profile or null */
function run(job){
 return new Promise(resolve=>{
  let worker;try{worker=new Worker(__filename,{workerData:job});}catch{return resolve(null);}
  let done=false;const finish=v=>{if(!done){done=true;resolve(v);}};
  worker.once('message',m=>finish(m?.ok?m.value:null));worker.once('error',()=>finish(null));worker.once('exit',()=>finish(null));
 });
}

function cancel(reader){if(reader?.gameMemoryTimer){clearTimeout(reader.gameMemoryTimer);reader.gameMemoryTimer=null;}}
/* called when a game is bound (services/reader.cjs): one build per binding, dropped when the game changes before it starts */
function schedule(reader,{key,exe,game},{delay=DELAY}={}){
 cancel(reader);if(!key||!reader?.root)return;
 const {vndbId,titles}=vndbOf(game);
 reader.gameMemoryTimer=setTimeout(()=>{reader.gameMemoryTimer=null;if(reader.workKey!==key)return;
  run({root:reader.root,key,exe,gameId:game?.id||null,vndbId,titles,title:{ja:String(game?.title||'')}}).then(value=>{if(value&&reader.workKey===key)try{reader.emit?.('reader-event',{type:'gameMemory',key,characters:value.characters.length,terms:value.terms.length});}catch{}});
 },delay);
 reader.gameMemoryTimer.unref?.();
}

if(!isMainThread&&workerData&&parentPort){
 try{parentPort.postMessage({ok:true,value:runNow(workerData)});}catch(error){parentPort.postMessage({ok:false,error:String(error?.message||error)});}
}

module.exports={schedule,cancel,run,runNow,vndbCharacters,BUILDER,DELAY};
