// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path'),readline=require('node:readline');
const {dispatch}=require('./bridge.cjs'),{Runtime}=require('./runtime.cjs'),{MAX_IMAGES,IMAGES_BYTES}=require('./feedback.cjs');
const root=(process.env.MEGULIT_ROOT||process.env.TOME_FINAL_ROOT)?path.resolve(process.env.MEGULIT_ROOT||process.env.TOME_FINAL_ROOT):path.resolve(__dirname,'..');
const reply=value=>process.stdout.write(JSON.stringify(value)+'\n');
const runtime=new Runtime(root,(event,data)=>reply({event,data}));let closing=false,active=0,maintenance=false;
runtime.stopSeedLive=require('./seed-live.cjs').subscribe(root,{
 onRenew:signal=>require('./adapt-component-feed.cjs').refresh(root,signal)
});
/* how long a request may be. A page picture for OCR and the feedback window's screenshots (#2841: some above 512 KB took the whole
   log package with them) come as base64 inside the request; everything else is small. */
const LINE=512*1024,PAGE_LINE=1536*1024,SHOTS_LINE=Math.ceil(IMAGES_BYTES/3)*4+LINE;
/* + Anki with a voice piece cut by hand carries that piece (web/reader/modules/voice-cut.js keeps it under this) */
const withVoice=request=>request?.action==='reader_message'&&request.message?.action==='anki'&&typeof request.message.args?.voiceCut?.data==='string';
const lineLimit=request=>withVoice(request)?PAGE_LINE:request?.action==='novel_comic_ocr'&&Number.isSafeInteger(request.page)&&typeof request.data==='string'?PAGE_LINE:
 request?.action==='diagnostics_build_all'&&Array.isArray(request.images)&&request.images.length<=MAX_IMAGES?SHOTS_LINE:LINE;
/* a line too long to be read still gets its answer: the host writes the id first, and a caller without one waits for minutes */
const lineId=line=>{const id=Number(/^\{"id":(\d{1,16}),/.exec(line.slice(0,64))?.[1]);return Number.isSafeInteger(id)?id:null;};
const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
async function handle(line){
 let id=null,counted=false,exclusive=false;
 try{if(line.length>SHOTS_LINE){id=lineId(line);throw Error('REQUEST_TOO_LARGE');}const envelope=JSON.parse(line);id=envelope.id;const request=envelope.request;
  if(line.length>LINE&&line.length>lineLimit(request))throw Error('REQUEST_TOO_LARGE');
  if(!Number.isSafeInteger(id)||!request||typeof request.action!=='string')throw Error('INVALID_REQUEST');
  if(request.action==='__shutdown'){closing=true;await runtime.stop();reply({id,ok:true,data:{stopped:true}});input.close();return;}
  if(closing)throw Error('RUNTIME_STOPPED');if(maintenance)throw Error('BACKUP_BUSY');if(request.action==='backup_apply'){if(active||runtime.remoteGames?.downloads.running||require('./novel/source/downloads.cjs').busy(root))throw Error('BACKUP_BUSY');maintenance=true;exclusive=true;}active++;counted=true;const data=await dispatch(request,runtime);reply({id,ok:true,data});
 }catch(error){/* a speech start failure carries its reason as error.code (core/services.cjs) so the page can name it */
  const code=/^[A-Z_]+$/.test(error?.message)?error.message:/^SPEECH_[A-Z_]+$/.test(error?.code||'')?error.code:'SERVICE_FAILED';
  /* E405 an unexpected exception used to vanish behind SERVICE_FAILED; its action, message and first stack lines go to
     logs/service-errors.log (request data never does) */
  if(code==='SERVICE_FAILED')try{const fs=require('node:fs'),file=path.join(root,'logs','service-errors.log');fs.mkdirSync(path.dirname(file),{recursive:true});if((fs.statSync(file,{throwIfNoEntry:false})?.size||0)>512*1024)fs.renameSync(file,file+'.previous');let action='';try{action=String(JSON.parse(line)?.request?.action||'').slice(0,60);}catch{}fs.appendFileSync(file,new Date().toISOString()+' '+action+' '+String(error?.stack||error).split(/\r?\n/).slice(0,6).join(' | ')+'\n');}catch{}
  reply({id,ok:false,error:code});}finally{if(counted)active--;if(exclusive)maintenance=false;}
}
setTimeout(async()=>{if(!closing)try{await runtime.autoAnki();}catch{}},1500).unref();
/* cards made while Anki was closed go to it once it answers (services/card-queue.cjs) */
try{require('./card-queue.cjs').of(root).start(runtime);}catch{}
/* 2026-12-25 the Windows font files the reader draws with, read once before a game needs them (services/font-files.cjs) */
try{require('./font-files.cjs').read(root,{stopped:()=>closing}).catch(()=>{});}catch{}
/* E361 read library games' scripts in a worker thread, a while after start */
try{require('./script-prewarm.cjs').start(root,{onDone:()=>{/* E545 scripts read by the prewarm reach a running game */try{runtime.reader?.refreshTextSource?.({force:false});}catch{}if(!closing)reply({event:'library-updated',data:{}});}});}catch{}
/* E562 adapter packs between releases (feed sync in a worker thread, 3 min after start, then every 6 h); E560 a library
   probe the app was closed in the middle of goes on later */
try{require('./adapter-feed.cjs').start(root);}catch{}
/* 2026-12-08 (perf) the dictionary index (core/jmdict-index.cjs) for the installed dictionary, built in a worker thread a while
   after start when it is missing (a new install or a new dictionary); until it is there, lookups read jmdict.json as before */
setTimeout(()=>{if(!closing&&runtime.backgroundLearning())try{require('../core/jmdict-index.cjs').ensure();}catch{}},20000).unref();
try{require('./adapter-probe.cjs').resumeLater(root,()=>require('./store.cjs').openStore(root));}catch{}
/* 2026-11-14 games that do not read well: probed and their desensitized structure uploaded quietly, one probe per game
   on the relay (probe-auto.cjs; Settings library.probeUpload) */
try{require('./probe-auto.cjs').start(root,()=>require('./store.cjs').openStore(root));}catch{}
/* 2026-11-21 (owner: 闲时冷测试，默认开) idle-time cold test of library games for The Seed (services/cold-test.cjs; Settings
   library.coldTest); never while MeguLit has a game bound */
require('./background-games.cjs').configure(()=>!runtime.backgroundLearning()||!!runtime.reader?.gamePid);
try{require('./background-budget.cjs').schedule(root,()=>require('./garbro-cache.cjs').schedule(root));}catch{}
try{require('./cold-test.cjs').start(root,()=>require('./store.cjs').openStore(root),{isPlaying:()=>!runtime.backgroundLearning()||!!runtime.reader?.gamePid});}catch{}
require('./yui.cjs').start(root);
/* 2026-11-27 favourites, study counts and reading progress upload by themselves for the website (services/account-auto.cjs) */
try{require('./account-auto.cjs').start(root);}catch{}
/* the user's Bangumi collection: only once a token is saved (services/bangumi-sync) */
setTimeout(()=>{try{if(!closing)runtime.bangumi().start();}catch{}},60000).unref();
input.on('line',line=>{handle(line).catch(()=>{});});
/* E426 the host is gone once stdin closes: a stop that never settles must not leave node.exe and its bridges behind */
input.on('close',()=>{closing=true;setTimeout(()=>process.exit(0),6000).unref();try{require('./cold-test.cjs').stop();}catch{}runtime.stop().finally(()=>process.exit(0));});
