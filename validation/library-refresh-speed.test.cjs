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

function service(root,signal){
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
  if(m.event){events.push(m);return;}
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
