// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E450 Voices a scan names but cannot open (archives whose names are hashed or whose key is not known: 千恋＊万花's
   voice.xp3) are read by the game itself, the way the cold run reads Hxv4 scenes (kirikiri-cold.cjs): MeguLit starts the
   game once in the background (minimised, no focus, muted) through native/ColdCapture<bit>.exe with the engine's capture
   DLL, hands it the wanted voice names, the DLL opens each one through the engine's own storage (its archives, its
   decryption) and saves the bytes, and the game is closed when every name was tried.
   Per engine: HOOKS says which helper and DLL read that engine, how a script's voice name becomes a storage name and where
   the DLL leaves the clips. An engine without an entry is never started. One game at a time, once per game unless a
   later scan finds more voices missing; only while the cold-run setting is on. */
const fs=require('node:fs'),path=require('node:path'),{execFile}=require('node:child_process');
const nativeDir=()=>path.join(__dirname,'..','native');
const dump=()=>require('./original-engines/scenes.cjs').ENGINES['kirikiri-dump'];
const HOOKS={
 kirikiri:{engines:/^kirikiri(?!-cg)/,helper:'ColdCapture',dll:'MeguLitScn',
  want:ref=>/\.(?:ogg|opus|wav|m4a)$/i.test(ref)?[ref]:[ref+'.ogg',ref+'.opus'],
  wantFile:dir=>path.join(dump().captureDir(dir),'want.txt'),
  report:dir=>path.join(dump().captureDir(dir),'cold-done.txt'),
  outDir:dir=>path.join(dump().captureDir(dir),'voice')},
 /* 2026-11-12 card back CGs (game-cg.cjs): pictures the game's save records as seen but MeguLit cannot open (an
    archive only the game can decrypt) are read the same way and land in cg\ */
 'kirikiri-cg':{engines:/^kirikiri-cg$/,kind:'cg',helper:'ColdCapture',dll:'MeguLitScn',
  want:ref=>[ref+'.png',ref+'.tlg',ref+'.jpg'],
  wantFile:dir=>path.join(dump().captureDir(dir),'want.txt'),
  report:dir=>path.join(dump().captureDir(dir),'cold-done.txt'),
  outDir:dir=>path.join(dump().captureDir(dir),'cg')},
};
const hookFor=engine=>Object.values(HOOKS).find(h=>h.engines.test(String(engine||'')))||null;
// Folders where a cold run left clips for a game folder (game-voice.cjs adds them to the catalog).
function outDirs(dir){const out=[];for(const h of Object.values(HOOKS)){if(h.kind)continue;try{const d=h.outDir(dir);if(fs.existsSync(d))out.push(d);}catch{}}return out;}
// AskAudio writes BaseOf(storage) and skips an existing file. Reserve each
// flat output name before publishing want.txt, including for a running game.
// A later request (or a CG capture) can replace want.txt before we rescan.
const sourceFile=out=>out+'.storage-names.json';
function sources(out){
 try{return new Map(JSON.parse(fs.readFileSync(sourceFile(out),'utf8')));}
 catch(e){if(e.code==='ENOENT')return new Map();throw e;}
}
function voiceNames(out,refs){
 const owners=sources(out),batch=new Map(),names=[];
 for(const ref of refs){
  const storage=String(ref).replace(/\\/g,'/').replace(/^(\.\/)+/,'');
  if(/[\x00-\x1f:]/.test(storage)||storage.split('/').some(s=>!s||s==='.'||s==='..'))continue;
  for(const name of HOOKS.kirikiri.want(storage)){
   const key=path.posix.basename(name).toLowerCase();
   // The capture helper cannot distinguish two source paths in one slot.
   if(!batch.has(key))batch.set(key,name);
   else if(batch.get(key)?.toLowerCase()!==name.toLowerCase())batch.set(key,null);
  }
 }
 const existing=new Set(fs.existsSync(out)?fs.readdirSync(out).map(file=>file.toLowerCase()):[]);
 for(const [key,name] of batch){
  if(!name||existing.has(key))continue;
  const source=name.toLowerCase();
  if(owners.has(key)&&owners.get(key)!==source)continue;
  owners.set(key,source);
  names.push(name);
 }
 const file=sourceFile(out);
 fs.writeFileSync(file+'.tmp',JSON.stringify([...owners]));
 fs.renameSync(file+'.tmp',file);
 return names;
}
const stateFile=root=>path.join(root,'data','voice-cache','cold.json');
function readState(root){try{return JSON.parse(fs.readFileSync(stateFile(root),'utf8'))||{};}catch{return {};}}
function writeState(root,key,value){const all=readState(root);all[key]={...value,at:Date.now()};try{fs.mkdirSync(path.dirname(stateFile(root)),{recursive:true});fs.writeFileSync(stateFile(root)+'.tmp',JSON.stringify(all,null,1));fs.renameSync(stateFile(root)+'.tmp',stateFile(root));}catch{}}
/* E580 kit.peInfo */
function bitness(exe){const i=require('./original-engines/kit.cjs').peInfo(exe);return i?(i.machine===0x14c?'32':'64'):'';}
const queue=[],listeners=new Set();let busy=false;
// Seconds the helper waits: about 50 voices a message tick, with room for start-up.
const secondsFor=n=>Math.min(1200,60+Math.ceil(n/40));
// game: {executable, dir, engine}; missing: script voice names the scan could not open.
function consider(root,game,missing,{enabled=true,force=false}={}){
 if(!enabled||!game?.executable||!missing?.length||process.platform!=='win32'&&!consider.anyPlatform)return false;
 const hook=hookFor(game.engine);if(!hook)return false;
 const key=String(path.resolve(game.dir)).toLowerCase()+(hook.kind?'|'+hook.kind:''),prior=readState(root)[key];
 if(queue.some(j=>j.key===key))return true;
 if(prior&&!force&&prior.missing<=missing.length)return false;
 const bit=bitness(game.executable),helper=path.join(nativeDir(),hook.helper+bit+'.exe'),dll=path.join(nativeDir(),hook.dll+bit+'.dll');
 if(!bit||(!consider.anyPlatform&&(!fs.existsSync(helper)||!fs.existsSync(dll))))return false;
 queue.push({root,key,game,hook,helper,dll,missing:[...missing]});next();return true;}
let checking=false,retry=null;
function next(){
 if(!next.allowed){if(checking)return;checking=true;const job=queue[0];if(!job){checking=false;return;}require('./background-games.cjs').idle(job.root).then(ok=>{checking=false;if(ok){next.allowed=true;next();next.allowed=false;}else{clearTimeout(retry);retry=setTimeout(next,30000);retry.unref?.();}});return;}
 if(busy||!queue.length)return;const job=queue.shift();busy=true;
 const finish=result=>{let saved=0;try{saved=fs.readdirSync(job.hook.outDir(job.game.dir)).length;}catch{}writeState(job.root,job.key,{result,missing:job.missing.length,saved});busy=false;for(const f of listeners)try{f(job,result);}catch{}next();};
 try{
  const file=job.hook.wantFile(job.game.dir),out=job.hook.outDir(job.game.dir);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const names=job.hook.kind?job.missing.flatMap(job.hook.want):voiceNames(out,job.missing);
  if(!names.length)return finish('empty');
  fs.writeFileSync(file,names.join('\n')+'\n');
 }catch{return finish('failed');}
 // The player has the game open: the capture DLL already in it reads want.txt, nothing to start.
 if(isRunning(job.game.executable))return finish('running');
 try{runner(job,secondsFor(job.missing.length),word=>finish(word||'failed'));}catch{finish('failed');}/* the helper did not start */}
let isRunning=exe=>require('./game-process.cjs').imageRunning(exe);
let runner=(job,seconds,done)=>require('./background-games.cjs').capture(job,[job.game.executable,job.dll,job.hook.report(job.game.dir),String(seconds)],done);
function onDone(f){listeners.add(f);return ()=>listeners.delete(f);}
module.exports={HOOKS,hookFor,outDirs,sources,consider,onDone,secondsFor,_setRunner:(f,r)=>{runner=f;next.allowed=true;if(r)isRunning=r;},_queue:queue,_state:readState};
