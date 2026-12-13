// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';/* the service it starts never reaches the real relay (tools/no-live-relay.cjs) */
/* 2026-11-28 (owner, 1.4.26: 现在游戏库刷新要等特别久) the refresh button waited for VNDB: the scan asked VNDB for every folder
   game one name at a time (and downloaded each cover) before it answered, so a library of 54 games on a 300 ms line took 37 s to
   refresh and 77 s to come up the first time. The scan now answers after a pass that asks nothing on the network; VNDB checks,
   names and covers follow in the background, a few at a time, and the answers are kept, so the next refresh asks only for new names.
   Runs the real service on a fake library of folder games with a gated network (validation/helpers/slow-network.cjs). */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const GAMES=24;

function service(root,signal,onProgress){
 require('./helpers/test-service-root.cjs').quietAnki(root);
 const child=spawn(process.execPath,['--require',require.resolve('./helpers/slow-network.cjs'),require.resolve('../services/server.cjs')],{
  windowsHide:true,stdio:['pipe','pipe','inherit','ipc'],signal,env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root}});
 const waits=new Map(),events=[],lookup=Promise.withResolvers();
 let next=1,closed=null,drain=null;
 function finish(error){
  closed=error;
  for(const wait of waits.values())wait.reject(error);
  waits.clear();lookup.reject(error);drain?.reject(error);
 }
 lookup.promise.catch(()=>{});
 const exited=new Promise(resolve=>child.once('close',()=>{finish(Error('SERVICE_CLOSED'));resolve();}));
 child.on('error',finish);child.stdin.on('error',finish);
 require('node:readline').createInterface({input:child.stdout}).on('line',line=>{
  let m;try{m=JSON.parse(line);}catch{return;}
  if(m.event){events.push(m);if(m.event==='library-progress')onProgress?.(m.data);return;}
  const w=waits.get(m.id);if(w){waits.delete(m.id);m.ok?w.resolve(m.data):w.reject(Error(m.error));}
 });
 child.on('message',message=>{
  if(message==='first lookup')lookup.resolve();
  else if(drain && typeof message.searches==='number')drain.resolve(message.searches);
 });
 const call=request=>{
  if(closed)return Promise.reject(closed);
  const id=next++,wait=Promise.withResolvers();waits.set(id,wait);
  child.stdin.write(JSON.stringify({id,request})+'\n');return wait.promise;
 };
 return {call,events,firstLookup:lookup.promise,release:()=>child.send('release'),async searchesAfterPass(){
  if(closed)throw closed;
  drain=Promise.withResolvers();child.send('drain');return drain.promise;
 },async stop(){
  if(child.connected)child.send('release');
  try{if(!closed)await call({action:'__shutdown'});}finally{child.stdin.end();await exited;}
 }};
}

test('reader_status responds within two seconds throughout a large startup library scan',{timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-large-scan-'));
 const root=path.join(temp,'root'),folder=path.join(temp,'games'),config=path.join(root,'data','config');
 let svc;
 t.after(async()=>{try{await svc?.stop();}finally{fs.rmSync(temp,{recursive:true,force:true});}});
 fs.mkdirSync(config,{recursive:true});
 fs.writeFileSync(path.join(config,'v4-preferences.json'),JSON.stringify({ankiAutoStart:false}));
 fs.writeFileSync(path.join(config,'preferences.json'),JSON.stringify({scriptColdRun:false}));

 // Model existing installations on disk and their saved scan entries. Share the dummy binary
 // between directories so the fixture occupies the space of just one game executable.
 const count=576,program=path.join(temp,'program'),games=[];
 fs.writeFileSync(program,'MZ');
 fs.truncateSync(program,16*1024*1024);
 for(let i=0;i<count;i++){
  const title='作品'+String(i).padStart(3,'0'),dir=path.join(folder,title),exe=path.join(dir,'game.exe');
  fs.mkdirSync(dir,{recursive:true});
  fs.linkSync(program,exe);
  fs.writeFileSync(path.join(dir,'data.xp3'),'x');
  for(const name of ['plugins','data','system'])fs.mkdirSync(path.join(dir,name));
  games.push({key:title,source:'folder',title,dir,exe,engine:'KiriKiri',hook:'verified',variants:[]});
 }
 fs.writeFileSync(path.join(config,'library.json'),JSON.stringify({folders:[folder],setupDone:true,games,scanVersion:5}));

 const probes=[],progress=[];
 let scanFinished=false,polling;
 function probe(){
  const done=progress.at(-1).done,start=performance.now();
  const reply=svc.call({action:'reader_status'}).then(status=>({
   done,ms:Math.round(performance.now()-start),phase:status.phase,during:!scanFinished
  }));
  probes.push(reply);
  return reply;
 }
 svc=service(root,t.signal,event=>{
  progress.push(event);
  if(event.done===0){
   polling=(async()=>{
    do{
     await probe();
     await new Promise(resolve=>setTimeout(resolve,100));
    }while(!scanFinished);
   })();
  }
  if(event.done===event.total)probe();
 });
 const before=await svc.call({action:'reader_status'});
 let result;
 try{result=await svc.call({action:'library_scan',startup:true});}finally{scanFinished=true;await polling;}
 const replies=await Promise.all(probes);
 const worst=Math.max(...replies.map(r=>r.ms));
 t.diagnostic(`reader_status (ms): first progress ${replies[0]?.ms}, last progress ${replies.find(r=>r.done===count)?.ms}, worst ${worst}`);
 assert.equal(progress.length,count+1);
 assert.deepEqual(progress.map(p=>p.done),Array.from({length:count+1},(_,i)=>i));
 assert.deepEqual(progress.at(-1),{done:count,total:count,title:''});
 assert.deepEqual(result.games.map(g=>[g.title,g.exe,g.hook]).sort(),games.map(g=>[g.title,g.exe,g.hook]).sort());
 assert.deepEqual([result.added,result.updated,result.unconfirmed.length],[count,0,0]);
 for(const r of replies){
  assert.equal(r.phase,before.phase);
  assert.ok(r.ms<2000,`reader_status at ${r.done}/${count} took ${r.ms} ms`);
 }
 assert.ok(replies[0].during,'reader_status answered while the scan was in progress');
});

test('a refresh answers before the VNDB lookups, which then fill in names and covers and are not asked again',{timeout:240000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-refresh-speed-')),root=path.join(temp,'root'),games=path.join(temp,'games');
 let svc;
 t.after(async()=>{
  await svc?.stop();
  fs.rmSync(temp,{recursive:true,force:true});
 });
 /* folders as people keep them: "[date][brand] title DL版", three engines, and a tool folder that is no game */
 const exe=n=>{const b=Buffer.alloc(400000+n);b.write('MZ');return b;},kinds=[['data.xp3','game.exe'],['Scene.pck','SiglusEngine.exe'],['sysgrp.arc','BGI.exe']];
 for(let n=0;n<GAMES;n++){const dir=path.join(games,`[2020${String(n).padStart(2,'0')}][brand] 作品${n} DL版`);fs.mkdirSync(dir,{recursive:true});const [data,program]=kinds[n%3];fs.writeFileSync(path.join(dir,data),'x');fs.writeFileSync(path.join(dir,program),exe(n));}
 fs.mkdirSync(path.join(games,'tools'));fs.writeFileSync(path.join(games,'tools','Tool.exe'),exe(1));
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});fs.writeFileSync(path.join(root,'data','config','library.json'),JSON.stringify({folders:[games],steamPath:'',setupDone:true}));
 svc=service(root,t.signal);
 const refresh=async(startup=false)=>{
  await svc.call({action:'library_scan',startup});
  return svc.call({action:'home'});
 };
 // Withhold every network reply across *both* refreshes, including a manual
 // refresh after the background scan has actually asked VNDB for a name.
 const initial=await refresh(true);
 assert.equal(initial.games.length,GAMES);
 await svc.firstLookup;
 const during=await refresh();
 assert.equal(during.games.length,GAMES);
 assert.ok(during.games.every(g=>!g.cover),'no cover has arrived yet');

 svc.release();
 const before=await svc.searchesAfterPass();
 assert.ok(before>=GAMES,'the background scan looked up the games');
 const home=await svc.call({action:'home'});
 assert.equal(home.games.filter(g=>/^作品\d+$/.test(g.title)&&g.cover).length,GAMES,'VNDB names and covers');
 assert.ok(svc.events.some(e=>e.event==='library-updated'&&e.data?.scan),'the page is told the library changed');
 assert.ok(!home.games.some(g=>/tools/.test(g.title)),'a folder VNDB does not know is not listed');

 const cached=await refresh();
 assert.equal(await svc.searchesAfterPass(),before,'the scan looks up no name it found before');
 assert.equal(cached.games.filter(g=>/^作品\d+$/.test(g.title)).length,GAMES,'the list keeps the work names');
});
