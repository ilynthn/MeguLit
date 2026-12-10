// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The library probe unpacks GARbro archives in a worker process, and the service kills that worker as soon as it answers.
   The cache must still end up within its 2 GiB budget. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const os=require('node:os'),path=require('node:path'),{fork}=require('node:child_process');

const SERVICES=path.join(__dirname,'..','services');
const ENTRY=480*1024*1024,LIMIT=2*1024**3;

// Runs inside the worker before it loads: GARbro itself is replaced, the probe unpacks the given archives.
const PRELOAD=`'use strict';
const fs=require('node:fs'),path=require('node:path'),services=process.env.TEST_SERVICES;
const lstat=fs.promises.lstat.bind(fs.promises);
fs.promises.lstat=async(file,...args)=>{const st=await lstat(file,...args);if(path.basename(file)==='scene.txt')st.size=${ENTRY};return st;};
require(path.join(services,'..','core','runtime-packs.cjs')).RuntimePacks.prototype.installed=()=>true;
require('node:child_process').spawnSync=(_ps,args)=>{
 const out=args[args.indexOf('-Out')+1];fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'scene.txt'),'fresh');
 return {stdout:JSON.stringify({format:'ZIP',files:['scene.txt'],bytes:5})};
};
const g=require(path.join(services,'original-engines','garbro.cjs'));
require(path.join(services,'adapter-probe-core.cjs')).probeGame=({dir})=>{
 for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.pak')))g.unpackSync(path.join(dir,name));
 return {schema:'megulit.probe-result',version:1,step:'no-script',engines:[],inventory:{files:0,bytes:0,ext:{},archives:[]},lines:0,japaneseLines:0};
};
`;

test('a probe worker killed right after its answer leaves the GARbro cache within 2 GiB',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'garbro-probe-')),cache=path.join(root,'cache','garbro');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 // Ten earlier unpacks, 4.7 GiB counted, all a week old and from games that are not running.
 for(let i=0;i<10;i++){
  const dir=path.join(cache,i.toString(16).padStart(24,'a'));
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'scene.txt'),'scene');
  fs.writeFileSync(path.join(dir,'done.json'),JSON.stringify({archive:path.join(root,'old'+i,'script.pak'),files:['scene.txt']}));
  const date=new Date(Date.now()-7*86400000+i*1000);fs.utimesSync(dir,date,date);
 }
 const game=path.join(root,'game');fs.mkdirSync(game);
 fs.writeFileSync(path.join(game,'script.pak'),Buffer.alloc(20000));fs.writeFileSync(path.join(game,'game.exe'),'');
 const preload=path.join(root,'preload.cjs');fs.writeFileSync(preload,PRELOAD);

 const child=fork(path.join(SERVICES,'adapter-probe-worker.cjs'),[],{execArgv:['--require',preload],stdio:['ignore','ignore','pipe','ipc'],windowsHide:true,
  env:{...process.env,TEST_SERVICES:SERVICES,MEGULIT_ROOT:root,MEGULIT_WORK:root,MEGULIT_GARBRO_ROOT:root,MEGULIT_GARBRO_CACHE:cache,MEGULIT_PROBE_WORKER:'1',MEGULIT_NO_PREWARM:'1'}});
 let stderr='';child.stderr.on('data',d=>stderr+=d);
 const exited=new Promise(resolve=>child.once('exit',resolve));
 const result=await new Promise((resolve,reject)=>{
  child.on('message',m=>{
   if(m?.type!=='result')return;
   // What adapter-probe.cjs does when its queue ends: ask the worker to exit and kill it.
   try{child.send({type:'exit'});}catch{}child.kill();resolve(m.result);
  });
  child.once('exit',()=>reject(Error('worker exited before answering: '+stderr)));
  child.send({type:'probe',id:'1',dir:game,executable:path.join(game,'game.exe'),title:'game',budgetMs:60000});
 });
 await exited;
 assert.equal(result.step,'no-script');

 const entries=fs.readdirSync(cache).filter(name=>fs.existsSync(path.join(cache,name,'scene.txt')));
 assert.ok(entries.length*ENTRY<=LIMIT,`cache holds ${entries.length} entries of 480 MiB after the probe: ${entries.join(', ')}`);
 const fresh=require(path.join(SERVICES,'original-engines','garbro.cjs')).cacheDir;
 const saved={MEGULIT_GARBRO_CACHE:process.env.MEGULIT_GARBRO_CACHE,MEGULIT_GARBRO_ROOT:process.env.MEGULIT_GARBRO_ROOT};
 Object.assign(process.env,{MEGULIT_GARBRO_CACHE:cache,MEGULIT_GARBRO_ROOT:root});
 try{assert.ok(entries.includes(path.basename(fresh(path.join(game,'script.pak')))),'the archive just unpacked is kept');}
 finally{for(const [key,value] of Object.entries(saved)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
