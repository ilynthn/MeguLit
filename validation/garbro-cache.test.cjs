// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const os=require('node:os'),path=require('node:path'),{setTimeout:delay}=require('node:timers/promises');
const g=require('../services/original-engines/garbro.cjs');
const cards=require('../services/card-wall.cjs');

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'garbro-lru-')),cache=path.join(root,'cache','garbro');
 for(const key of ['MEGULIT_ROOT','MEGULIT_WORK','MEGULIT_GARBRO_ROOT','MEGULIT_GARBRO_CACHE']){
  const previous=process.env[key];
  process.env[key]=key.endsWith('_CACHE')?cache:root;
  t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous;});
 }
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 function archive(game){
  const file=path.join(root,game,'script.pak');
  fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.alloc(20000));
  return file;
 }
 function entry(file,age,key){
  const dir=key?path.join(cache,key):g.cacheDir(file);
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'scene.txt'),'scene');
  fs.writeFileSync(path.join(dir,'done.json'),JSON.stringify({archive:file,files:['scene.txt']}));
  const date=new Date(Date.now()-age);
  fs.utimesSync(dir,date,date);
  return dir;
 }
 return {root,cache,archive,entry};
}

test('a cache hit refreshes the archive timestamp without changing its script manifest',async t=>{
 const {archive,entry}=fixture(t),file=archive('game'),dir=entry(file,100000);
 const marker=path.join(dir,'.last-used'),manifest=path.join(dir,'done.json');
 fs.writeFileSync(marker,'');const before=fs.statSync(manifest).mtimeMs;
 for(const hit of [()=>g.unpack(file),()=>g.unpackSync(file),()=>g.withCached(()=>g.engine.scenes(path.dirname(file)))]){
  fs.utimesSync(marker,1,1);
  await hit();
  assert.ok(fs.statSync(marker).mtimeMs>1000,'cache hit refreshed .last-used');
 }
 assert.equal(fs.statSync(manifest).mtimeMs,before);
});

test('publishing an archive prunes oldest entries to 2 GiB and preserves active, extracting and outside files',async t=>{
 const {root,cache,archive,entry}=fixture(t);
 const activeFile=archive('playing'),active=entry(activeFile,90000);
 cards.noteGame(root,process.pid,path.join(path.dirname(activeFile),'game.exe'));
 const extracting=entry(archive('extracting'),80000);
 fs.mkdirSync(extracting+'.part');fs.writeFileSync(path.join(extracting+'.part','partial'),'running');
 const first=entry(archive('first'),70000,'1234567890abcdef');
 const second=entry(archive('second'),60000);
 const recentFile=archive('recent'),recent=entry(recentFile,100000);
 await g.unpack(recentFile);
 const outside=path.join(root,'unrelated');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'keep'),'safe');
 fs.symlinkSync(outside,path.join(cache,'a'.repeat(24)),'junction');
 fs.symlinkSync(outside,path.join(first,'nested'),'junction');fs.utimesSync(first,1,1);
 // Five logical 480 MiB entries plus the new archive. Only the two oldest eligible entries must go.
 const lstat=fs.promises.lstat.bind(fs.promises);
 t.mock.method(fs.promises,'lstat',async(file,...args)=>{
  const st=await lstat(file,...args);
  if(path.basename(file)==='scene.txt')st.size=480*1024*1024;
  return st;
 });
 const {RuntimePacks}=require('../core/runtime-packs.cjs');
 t.mock.method(RuntimePacks.prototype,'installed',()=>true);
 t.mock.method(require('node:child_process'),'spawnSync',(_ps,args)=>{
  const out=args[args.indexOf('-Out')+1];fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'scene.txt'),'fresh');
  return {stdout:JSON.stringify({format:'ZIP',files:['scene.txt'],bytes:5})};
 });
 const fresh=archive('fresh');g.unpackSync(fresh);
 const until=Date.now()+3000;
 while(fs.existsSync(second)&&Date.now()<until)await delay(20);
 assert.equal(fs.existsSync(first),false,'old 16-digit cache removed');
 assert.equal(fs.existsSync(second),false,'next oldest removed to meet the budget');
 for(const dir of [active,extracting,recent,g.cacheDir(fresh)])assert.ok(fs.existsSync(path.join(dir,'scene.txt')),dir);
 assert.equal(fs.readFileSync(path.join(extracting+'.part','partial'),'utf8'),'running');
 assert.equal(fs.readFileSync(path.join(outside,'keep'),'utf8'),'safe');
});

test('maintenance retries a locked retired copy, keeps an under-budget entry and skips a redirected cache root',async t=>{
 const {root,cache,archive,entry}=fixture(t);
 const store=require('../services/garbro-cache.cjs');
 const keep=entry(archive('small'),5000),old=entry(archive('retired'),15000);
 const retired=store.retire(old),rm=fs.promises.rm.bind(fs.promises);
 const busy=t.mock.method(fs.promises,'rm',(dir,options)=>{
  if(dir===retired)throw Object.assign(new Error('in use'),{code:'EBUSY'});
  return rm(dir,options);
 });
 await store.schedule(root);
 assert.ok(fs.existsSync(path.join(retired,'scene.txt')));
 busy.mock.restore();
 const outside=path.join(root,'outside');
 fs.renameSync(cache,outside);fs.symlinkSync(outside,cache,'junction');
 await store.schedule(root);
 assert.ok(fs.existsSync(path.join(retired,'scene.txt')),'junction target is untouched');
 fs.unlinkSync(cache);fs.renameSync(outside,cache);
 await store.schedule(root);
 assert.equal(fs.existsSync(retired),false);
 assert.equal(fs.readFileSync(path.join(keep,'scene.txt'),'utf8'),'scene');
});

test('a terminated extraction worker releases its stage and stops pinning the completed archive',async t=>{
 const {root,archive}=fixture(t),file=archive('interrupted'),dir=g.cacheDir(file);
 const {Worker}=require('node:worker_threads'),{once}=require('node:events');
 const store=require('../services/garbro-cache.cjs');
 async function startWorker(){
  const worker=new Worker(`
   const {workerData,parentPort}=require('node:worker_threads'),fs=require('node:fs'),path=require('node:path');
   require(workerData.packs).RuntimePacks.prototype.installed=()=>true;
   require('node:child_process').spawnSync=(_ps,args)=>{
    const tmp=args[args.indexOf('-Out')+1];
    fs.mkdirSync(tmp,{recursive:true});
    const partial=path.join(tmp,'partial');fs.writeFileSync(partial,'unfinished');
    parentPort.postMessage({partial,host:args[args.indexOf('-StageLock')+1]});Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);
   };
   require(workerData.reader).unpackSync(workerData.file);
  `,{eval:true,workerData:{file,packs:require.resolve('../core/runtime-packs.cjs'),reader:require.resolve('../services/original-engines/garbro.cjs')}});
  t.after(()=>worker.terminate());
  const [stage]=await once(worker,'message');
  return {worker,...stage};
 }
 const abandoned=await startWorker(),active=await startWorker();
 await abandoned.worker.terminate();
 const lstat=fs.promises.lstat.bind(fs.promises);
 let oversized=abandoned.partial;
 t.mock.method(fs.promises,'lstat',async(file,...args)=>{
  const stat=await lstat(file,...args);
  if(file===oversized)stat.size=2*1024**3+1;
  return stat;
 });
 t.mock.method(require('../core/runtime-packs.cjs').RuntimePacks.prototype,'installed',()=>true);
 t.mock.method(require('node:child_process'),'spawnSync',(_ps,args)=>{
  const tmp=args[args.indexOf('-Out')+1];fs.mkdirSync(tmp,{recursive:true});fs.writeFileSync(path.join(tmp,'scene.txt'),'finished');
  return {stdout:JSON.stringify({format:'ZIP',files:['scene.txt'],bytes:8})};
 });
 g.unpackSync(file);
 await store.schedule(root);
 assert.equal(fs.existsSync(abandoned.partial),false,'abandoned extraction was reclaimed');
 assert.equal(fs.readFileSync(active.partial,'utf8'),'unfinished','the concurrent worker keeps its stage');
 oversized=path.join(dir,'scene.txt');
 await store.schedule(root);
 assert.equal(fs.readFileSync(oversized,'utf8'),'finished','the live worker pins the published entry');
 await active.worker.terminate();
 fs.utimesSync(path.join(dir,'.last-used'),1,1);
 await store.schedule(root);
 assert.equal(fs.existsSync(dir),false,'a dead worker no longer pins the oldest entry');
 assert.ok(fs.existsSync(active.partial),'small newer orphan is below budget');
 oversized=active.partial;
 if(process.platform==='win32'){
  // A surviving PowerShell writer holds the same exclusive handle as garbro-host.ps1.
  const ps=require('node:child_process').spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',
   "$ErrorActionPreference='Stop'; $h=[IO.File]::Open($env:TEST_GARBRO_LOCK,'Open','Read','None'); [Console]::WriteLine('ready'); [Console]::ReadLine() | Out-Null; $h.Dispose()"],
   {env:{...process.env,TEST_GARBRO_LOCK:active.host},windowsHide:true,stdio:['pipe','pipe','inherit']});
  const exited=once(ps,'exit');t.after(()=>{if(ps.exitCode===null)ps.kill();});
  const output=await Promise.race([once(ps.stdout,'data'),exited]);
  assert.match(String(output[0]),/ready/);
  await store.schedule(root);
  assert.ok(fs.existsSync(active.partial),'a host that outlives its JS worker still owns the stage');
  ps.stdin.end('\n');await exited;
 }
 await store.schedule(root);
 assert.equal(fs.existsSync(dir+'.part'),false,'a standalone oversized stage and its empty parent are reclaimed');
});

test('unlabelled legacy stages from before boot can be reclaimed alongside a current legacy extraction',async t=>{
 const {root,archive}=fixture(t),parent=g.cacheDir(archive('legacy'))+'.part';
 const old=path.join(parent,'extract-aBc345'),recent=path.join(parent,'extract-aBc678');
 for(const dir of [old,recent]){
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'partial'),'data');
 }
 fs.utimesSync(old,1,1);
 const lstat=fs.promises.lstat.bind(fs.promises);
 t.mock.method(fs.promises,'lstat',async(file,...args)=>{
  const stat=await lstat(file,...args);stat.size=2*1024**3+1;return stat;
 });
 await require('../services/garbro-cache.cjs').schedule(root);
 assert.equal(fs.existsSync(old),false);
 assert.equal(fs.readFileSync(path.join(recent,'partial'),'utf8'),'data');
});
