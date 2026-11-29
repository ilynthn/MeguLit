// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the game profile for the page that shows and edits it: bridge actions game_memory_get / game_memory_edit
   (services/game-memory-api.cjs), through the real service. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const memory=require('../core/game-memory.cjs');

test('get and edit through the service: what is shown, what the user changed, back to automatic, delete and restore, new entries, errors',async t=>{
 const {startService}=require('./library-views-perf.cjs');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-memory-api-'));require('../services/store.cjs').openStore(root).close();
 memory.save(root,'game-1',{schema:1,title:{ja:'WHITE ALBUM2'},updatedAt:5,characters:[
  {id:'c1',name:'雪菜',reading:'せつな',gender:'f',firstPerson:['わたし'],calls:{'春希':'春希くん'},lines:700,user:{style:'温柔礼貌'}},
  {id:'c2',name:'春希',firstPerson:['俺'],lines:900}],terms:[{id:'t1',ja:'峰城大付属',kind:'org',count:40}]});
 const service=startService(root);
 t.after(async()=>{await service.stop();await new Promise(r=>setTimeout(r,300));fs.rmSync(root,{recursive:true,force:true,maxRetries:8,retryDelay:300});});
 const call=request=>service.call(request);

 let v=await call({action:'game_memory_get',id:'game-1'});
 assert.equal(v.exists,true);assert.deepEqual(v.title,{ja:'WHITE ALBUM2',zh:''});
 const yuki=v.characters.find(c=>c.id==='c1');
 assert.deepEqual([yuki.name,yuki.reading,yuki.gender,yuki.style,yuki.zh,yuki.completed,yuki.edited,yuki.lines],['雪菜','せつな','f','温柔礼貌','','',true,700]);assert.deepEqual(yuki.changed,['style']);assert.equal(yuki.auto.style,'');
 assert.deepEqual(yuki.calls,{'春希':'春希くん'});
 assert.deepEqual(v.characters.find(c=>c.id==='c2').aliases,[],'every field is there, empty when unknown');

 v=await call({action:'game_memory_edit',id:'game-1',kind:'characters',entry:'c2',changes:{zh:'春希',firstPerson:['我'],note:'主角'}});
 const haruki=v.characters.find(c=>c.id==='c2');
 assert.deepEqual([haruki.zh,haruki.firstPerson,haruki.note,haruki.edited],['春希',['我'],'主角',true]);
 assert.deepEqual(haruki.changed.sort(),['firstPerson','note','zh']);assert.deepEqual(haruki.auto.firstPerson,['俺'],'the automatic value is still there to show or go back to');
 v=await call({action:'game_memory_edit',id:'game-1',kind:'characters',entry:'c2',changes:{firstPerson:null}});
 assert.deepEqual(v.characters.find(c=>c.id==='c2').firstPerson,['俺'],'null: back to automatic');

 v=await call({action:'game_memory_edit',id:'game-1',kind:'terms',entry:'t1',changes:{deleted:true}});
 assert.equal(v.terms.length,0);assert.deepEqual(v.deleted.terms,[{id:'t1',ja:'峰城大付属'}]);
 v=await call({action:'game_memory_edit',id:'game-1',kind:'terms',entry:'t1',changes:{deleted:null}});
 assert.equal(v.terms[0].ja,'峰城大付属');assert.deepEqual(v.deleted.terms,[]);

 v=await call({action:'game_memory_edit',id:'game-1',kind:'terms',changes:{ja:'軽音楽同好会',zh:'轻音乐同好会',kind:'org'}});
 const added=v.terms.find(x=>x.id===v.entry);assert.equal(added.ja,'軽音楽同好会','the id of the new entry comes back');assert.match(added.id,/^user:/);assert.equal(added.zh,'轻音乐同好会');
 /* a later rebuild keeps all of it */
 const stored=memory.load(root,'game-1');memory.save(root,'game-1',memory.merge(stored,{characters:[{id:'c1',name:'雪菜',lines:701},{id:'c2',name:'春希',firstPerson:['俺'],lines:901}],terms:[{id:'t1',ja:'峰城大付属',count:41}]}));
 v=await call({action:'game_memory_get',id:'game-1'});
 assert.equal(v.characters.find(c=>c.id==='c2').zh,'春希');assert.ok(v.terms.some(x=>x.ja==='軽音楽同好会'));assert.equal(v.characters.find(c=>c.id==='c1').style,'温柔礼貌');

 assert.equal((await call({action:'game_memory_get',id:'never-built'})).exists,false);
 const error=async(request,code)=>{const e=await call(request).then(()=>null,x=>x);assert.equal(e&&String(e.message||e),code,JSON.stringify(request));};
 await error({action:'game_memory_get',id:'../x'},'GAME_MEMORY_ID');
 await error({action:'game_memory_edit',id:'game-1',kind:'people',entry:'c1',changes:{zh:'x'}},'GAME_MEMORY_KIND');
 await error({action:'game_memory_edit',id:'game-1',kind:'characters',entry:'c1',changes:{lines:5}},'GAME_MEMORY_FIELD');
 await error({action:'game_memory_edit',id:'game-1',kind:'characters',entry:'c1',changes:{gender:'female'}},'GAME_MEMORY_VALUE');
 await error({action:'game_memory_edit',id:'game-1',kind:'characters',entry:'nope',changes:{zh:'x'}},'GAME_MEMORY_ENTRY');
 await error({action:'game_memory_edit',id:'game-1',kind:'characters',changes:{zh:'x'}},'GAME_MEMORY_NAME');
 await error({action:'game_memory_edit',id:'game-1',kind:'characters',entry:'c1',changes:{name:'  '}},'GAME_MEMORY_NAME');
 await error({action:'game_memory_edit',id:'game-1',kind:'terms',changes:{ja:'x',deleted:true}},'GAME_MEMORY_VALUE');
 await error({action:'game_memory_edit',id:'game-1',kind:'characters',entry:'c1',changes:{calls:{'':'x'}}},'GAME_MEMORY_VALUE');
 await error({action:'game_memory_edit',id:'game-1',kind:'characters',entry:'c1',changes:{firstPerson:['']}},'GAME_MEMORY_VALUE');
 await error({action:'game_memory_edit',id:'game-1',kind:'characters',entry:'c1',changes:{note:'x'.repeat(401)}},'GAME_MEMORY_VALUE');
 await error({action:'game_memory_get',id:'..'},'GAME_MEMORY_ID');await error({action:'game_memory_get',id:'CON'},'GAME_MEMORY_ID');
 /* a profile this version cannot read is shown as such and never written over */
 fs.writeFileSync(memory.file(root,'game-2'),JSON.stringify({schema:2,characters:['from a newer MeguLit']}));
 const before=fs.readFileSync(memory.file(root,'game-2'),'utf8');
 v=await call({action:'game_memory_get',id:'game-2'});assert.deepEqual([v.state,v.exists,v.characters.length],['unreadable',true,0]);
 await error({action:'game_memory_edit',id:'game-2',kind:'characters',changes:{name:'x'}},'GAME_MEMORY_UNREADABLE');
 assert.equal(fs.readFileSync(memory.file(root,'game-2'),'utf8'),before,'untouched');
});

test('an edit made while a build runs is kept: the build only computes in its worker, the write happens on the service thread',()=>{
 const job=require('../services/game-memory-job.cjs'),api=require('../services/game-memory-api.cjs');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-memory-race-'));
 memory.save(root,'game-1',{schema:1,characters:[{id:'c1',name:'雪菜',lines:1}],terms:[],sources:{build:{index:'old'}},updatedAt:1});
 const computed={auto:{characters:[{id:'c1',name:'雪菜',lines:99}],terms:[],sources:{}},want:{builder:job.BUILDER,index:'new',vndb:':'},vndb:{id:'',characters:0}};
 api.edit(root,{id:'game-1',kind:'characters',entry:'c1',changes:{zh:'雪菜（我的）'}});/* while the worker was building */
 job.commitNow({root,key:'game-1'},computed);
 const v=api.get(root,{id:'game-1'});assert.equal(v.characters[0].zh,'雪菜（我的）');assert.equal(v.characters[0].lines,99);
 fs.writeFileSync(memory.file(root,'game-1'),'{broken');fs.rmSync(memory.file(root,'game-1')+'.bak',{force:true});
 assert.throws(()=>job.commitNow({root,key:'game-1'},computed),/GAME_MEMORY_UNREADABLE/);assert.equal(fs.readFileSync(memory.file(root,'game-1'),'utf8'),'{broken','a build never writes over it');
 fs.rmSync(root,{recursive:true,force:true});
});
