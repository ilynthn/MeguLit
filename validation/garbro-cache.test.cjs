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
