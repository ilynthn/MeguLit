// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 (owner: the fans spun up as soon as MeguLit opened). Every start queues the library's online details twice:
   once after the startup scan and once after the network scan pass. A game VNDB and Steam know nothing about (a doujin
   game, a test copy) has no cover, and the details cache was skipped for every game without a cover, so each queue ran all
   of its requests again. Each run then told every window the library had changed, and the windows reloaded it, though the
   run had found exactly what it found last time. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const store=require('../services/store.cjs'),{GameEnrichment}=require('../services/game-enrichment.cjs');

const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});

test('a game nothing online knows is looked up once, and an unchanged lookup does not reload the library',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-enrich-idle-')),exe=path.join(root,'Unknown Work','game.exe');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ');
 const db=store.openStore(root);
 try{db.prepare('INSERT INTO games(id,title,executable,cover,source,original) VALUES(?,?,?,?,?,?)').run('game-1','Unknown Work',exe,'','folder',JSON.stringify({library:{source:'folder',names:['Unknown Work'],dir:path.dirname(exe),exe}}));}finally{db.close();}
 let requests=0;
 const network=async url=>{requests++;return String(url).startsWith('https://api.vndb.org/')?json({results:[]}):new Response('',{status:404});};
 const realFetch=globalThis.fetch;globalThis.fetch=network;t.after(()=>{globalThis.fetch=realFetch;});
 const events=[],enrichment=new GameEnrichment(root,(name,payload)=>events.push(name),network,async()=>'');
 t.after(()=>enrichment.stop());
 const pass=async()=>{
  requests=0;events.length=0;
  enrichment.enqueue(['game-1']);
  while(enrichment.pumping)await new Promise(resolve=>setTimeout(resolve,5));
  return {requests,events:[...events]};
 };
 const first=await pass();
 assert.ok(first.requests>0,'the first pass looks the game up');
 /* the startup queue and the network-pass queue of one start, then the next start */
 for(const label of ['network pass','next start']){
  assert.deepEqual(await pass(),{requests:0,events:[]},`${label}: the lookup is not repeated and no window reloads the library`);
 }
});

test('a lookup that runs again and finds what it found last time does not reload the library',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-enrich-same-')),exe=path.join(root,'Known Work','game.exe');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ');
 const db=store.openStore(root);
 try{db.prepare('INSERT INTO games(id,title,executable,cover,source,original) VALUES(?,?,?,?,?,?)').run('game-1','Known Work',exe,'','folder',JSON.stringify({library:{source:'folder',names:['Known Work'],dir:path.dirname(exe),exe,vndbId:'v1'}}));}finally{db.close();}
 /* VNDB knows the work, but its cover does not download: every queue tries the cover again */
 let requests=0;
 const network=async url=>{requests++;url=String(url);
  if(url==='https://api.vndb.org/kana/vn')return json({results:[{id:'v1',title:'Known Work',alttitle:'',titles:[],image:{url:'https://t.vndb.org/cv/00/1.jpg'},developers:[]}]});
  if(url.startsWith('https://api.vndb.org/'))return json({results:[]});
  return new Response('',{status:404});};
 const realFetch=globalThis.fetch;globalThis.fetch=network;t.after(()=>{globalThis.fetch=realFetch;});
 const events=[],enrichment=new GameEnrichment(root,name=>events.push(name),network,async()=>'');
 t.after(()=>enrichment.stop());
 const pass=async()=>{requests=0;events.length=0;enrichment.enqueue(['game-1']);while(enrichment.pumping)await new Promise(resolve=>setTimeout(resolve,5));return {requests,events:[...events]};};
 assert.deepEqual((await pass()).events,['library-updated'],'the first lookup records the work and tells the library');
 const again=await pass();
 assert.ok(again.requests>0,'the missing cover is tried again');
 assert.deepEqual(again.events,[],'the same answer again does not reload the library');
});
