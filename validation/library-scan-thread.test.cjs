'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-13 (owner, 1.4.40: 「撤回设置什么的无法切到别的窗口了」「游戏内面板预览直接消失了」) the library scan held the service thread:
   telling the engine of a folder full of web-project files walked it synchronously, and every page request (a settings save, the panel
   preview's ui_state) waited until the scan was done. Here a library folder holds such a folder (about 12 000 small .js files under
   build/) and the real service answers ui_state within a second all through a library scan, which still finishes and reports. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startService}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('the service answers page requests while the library scan reads a large folder',{timeout:600000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-scan-thread-'));const root=path.join(temp,'root'),games=path.join(temp,'games');
 const work=path.join(games,'workspace','build');
 for(let i=0;i<3000;i++){const dir=path.join(work,'p'+(i%40),'q'+(i%7),'r'+i);fs.mkdirSync(dir,{recursive:true});for(let k=0;k<4;k++)fs.writeFileSync(path.join(dir,'m'+k+'.js'),'x');}
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
 fs.writeFileSync(path.join(root,'data','config','library.json'),JSON.stringify({setupDone:true,steamPath:'',folders:[games],games:[]}));
 const service=startService(root);
 t.after(async()=>{await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 await service.call({action:'ui_state'});
 let done=false,slowest=0,asked=0;const scan=service.call({action:'library_scan'},300000).finally(()=>{done=true;});
 const started=Date.now();
 while(!done){const t0=Date.now();await service.call({action:'ui_state'});slowest=Math.max(slowest,Date.now()-t0);asked++;await sleep(50);}
 const result=await scan,took=Date.now()-started;
 t.diagnostic(`${asked} ui_state requests in ${took} ms, slowest ${slowest} ms`);
 assert.ok(result&&typeof result==='object','the scan finished and reported');
 assert.ok(slowest<1000,`the slowest ui_state during a ${took} ms library scan took ${slowest} ms`);
 assert.ok(asked>=3,`ui_state was asked during the scan (${asked} times in ${took} ms)`);
});

test('a cold scan leaves engine detection and per-game work off the request path',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megu-scan-cold-')),config=path.join(root,'data','config');
 const previous=process.env.MEGULIT_ROOT;
 process.env.MEGULIT_ROOT=root;
 let runtime;
 t.after(async()=>{
  try{await runtime?.stop();}finally{
   if(previous===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=previous;
   fs.rmSync(root,{recursive:true,force:true});
  }
 });
 fs.mkdirSync(config,{recursive:true});
 const folder=path.join(root,'games');
 fs.mkdirSync(folder);
 fs.writeFileSync(path.join(config,'library.json'),JSON.stringify({setupDone:true,folders:[folder],games:[]}));
 const {Runtime}=require('../services/runtime.cjs'),{dispatch}=require('../services/bridge.cjs');
 runtime=new Runtime(root);
 // The first ui_state also prepares old installation data. If that work slips
 // into the scan, a slow migration blocks every request on the service thread.
 const migrations=require('../services/series-migration.cjs'),migrate=migrations.migrateSeries;
 let migrated=false;
 t.mock.method(migrations,'migrateSeries',function(...args){
  if(!migrated)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,1100);
  migrated=true;
  return migrate.apply(this,args);
 });
 const ui=()=>dispatch({action:'ui_state'},runtime),before=await ui();
 // The empty scan used to load both the engine table and the background jobs on the
 // service thread. Simulate a cold disk for just those inputs, never the worker's I/O.
 const cold=new Set(['../services/original-engines/registry.cjs','../core/locale-emulator.cjs','../services/game-enrichment.cjs','../services/kirikiri-cold.cjs'].map(file=>require.resolve(file)));
 const read=fs.readFileSync,blocked=[];
 t.mock.method(fs,'readFileSync',function(file,...args){
  if(cold.has(file)){
   if(!blocked.length)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,1100);
   blocked.push(path.basename(file));
  }
  return read.call(this,file,...args);
 });
 const migratedBeforeScan=migrated,started=performance.now();
 const scan=dispatch({action:'library_scan',startup:true},runtime);
 const state=await ui(),elapsed=performance.now()-started;
 const result=await scan;
 assert.deepEqual(state,before);
 assert.deepEqual(result.games,[]);
 t.diagnostic(`ui_state after the scan request took ${Math.round(elapsed)} ms`);
 assert.ok(elapsed<1000,`ui_state waited ${Math.round(elapsed)} ms for ${migratedBeforeScan?blocked.join(', '):'initial migration'}`);
 assert.ok(migratedBeforeScan,'the initial settings read completed migration before the scan');
 assert.deepEqual(blocked,[],'empty libraries need no on-thread engine or per-game setup, even at scan completion');

 // A manual game retained by the scan needs a playable entry for the page
 // but the derived locale flag must not leak into library.json.
 const library=runtime.library(),dir=path.join(root,'manual'),exe=path.join(dir,'test.exe');
 fs.mkdirSync(dir);
 fs.writeFileSync(exe,'fixture');
 library.state.games.push({source:'manual',key:'test',title:'test',dir,exe,variants:[]});
 const games=await require('../services/library-scan-thread.cjs').scanLibrary(library,()=>{},{network:false});
 assert.equal(games[0].exe,exe);
 assert.equal(games[0].localeJapanese,false);
 assert.equal(Object.hasOwn(library.read().games[0],'localeJapanese'),false);
 assert.deepEqual(blocked,[],'the worker resolved the executable and locale');
});
