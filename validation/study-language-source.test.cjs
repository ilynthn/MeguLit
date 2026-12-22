// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'study-source-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
const {LanguageSource}=require('../services/language-source.cjs');
const {dispatch}=require('../services/bridge.cjs'),store=require('../services/store.cjs');
const launch=require('../services/launch-language.cjs'),options=require('../services/launch-options.cjs');
const {zip}=require('./helpers/engine-fixtures.cjs');
const dbs=require('./helpers/siglus-dbs-table.cjs');
const {ScriptLineSync}=require('../core/script-line-sync.cjs');
const study=require('../services/study-dialogue.cjs');
const {text:texts,story,commands}=require('./helpers/study-rpg-script.cjs');
test.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}));
function rpg(code,edit=()=>{}){
 const list=commands(code,'王子');
 const data={'System.json':{locale:'ja',gameTitle:'日本語',versionId:7},'MapInfos.json':[null,{id:1,name:'森'}],
  'Map001.json':{events:[null,{id:7,pages:[{list}]}]}};
 edit(data,list);
 return Object.fromEntries(Object.entries(data).map(([name,value])=>['data/'+name,JSON.stringify(value)]));
}
function response(data,headers){
 const range=/bytes=(\d+)-(\d*)/.exec(headers.Range||'');
 const start=range?Number(range[1]):0,end=Math.min(Number(range?.[2]||data.length-1),data.length-1);
 return new Response(data.subarray(start,end+1),{status:range?206:200,headers:{
  'Content-Length':end-start+1,...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+data.length}:{})
 }});
}
function demo(t,local=rpg('en')){
 const dir=fs.mkdtempSync(path.join(root,'story-')),id=path.basename(dir),exe=path.join(dir,'Story.exe');
 fs.writeFileSync(exe,'never run');
 for(const [name,data] of Object.entries(local)){
  fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});fs.writeFileSync(path.join(dir,name),data);
 }
 const save=path.join(dir,'slot.sav');fs.writeFileSync(save,'prior progress');
 const db=store.openStore(root),ctx={root,db,id};
 db.prepare('INSERT INTO games(id,title,executable,original) VALUES (?,?,?,?)').run(id,'Private caption',exe,
  JSON.stringify({vndbManual:'v999',library:{appid:'31234'},vndbTitle:'Local rename'}));
 const queries=[],transfers=[],events=[],catalogs=[];
 const runtime={root,emit:(type,value)=>events.push([type,value])};
 const source=runtime.languageSource=new LanguageSource(root,runtime,{catalogs});
 const request=(operation,extra={})=>dispatch({action:'language_source',id,operation,language:'ko',...extra},runtime);
 function site(patch,files,extra={}){
  const bytes=zip(files),name='Steam Windows '+(patch?'patch':'edition')+'.zip';
  const row={name,path:'/'+name,dir:false,vndbId:'v999',language:'ko',size:bytes.length,modified:'abc',...extra};
  catalogs.push({id:patch?'patch':'full',open:()=>({patch,
   async *search(_,query){queries.push(query);yield row;},async *list(){yield row;},
   async file(){return {size:bytes.length,url:'https://example.invalid/catalog',
    fetch:async(_,options)=>{transfers.push(name);return response(bytes,options.headers);}};}
  })});
 }
 async function obtain(mode='learn',extra={}){
  source.sites.consent(true);
  const found=await request('search',{mode});
  assert.equal(found.status,'available',JSON.stringify(found));
  const task=await request('download',{mode,token:found.candidates[0].token,confirmed:true,...extra});
  assert.equal(task.status,'downloading',JSON.stringify(task));
  await source.jobs.get(task.token).work;
  return request('status',{mode,token:task.token});
 }
 t.after(async()=>{await source.stop();db.close();assert.equal(fs.readFileSync(save,'utf8'),'prior progress');
  assert.equal(fs.readFileSync(exe,'utf8'),'never run');});
 return {dir,id,ctx,db,runtime,source,request,site,obtain,transfers,queries,events,catalogs};
}

test('resolution stays local, consent precedes search, and a download needs a fresh offer bound to the game and language',async t=>{
 const f=demo(t);f.site(false,rpg('ko'));f.site(true,rpg('ko'));
 f.source.sites.consent(false);
 assert.equal((await f.request('search',{language:'en'})).status,'local');
 assert.equal((await f.request('resolve')).status,'unverified');
 assert.equal((await f.request('search')).status,'consent');
 assert.deepEqual(f.queries,[]);
 f.source.sites.consent(true);
 const result=await f.request('search');
 assert.deepEqual(f.queries,['v999','v999']);
 assert.equal(result.status,'available');
 assert.deepEqual(result.candidates.map(c=>[c.source,c.verified]),[['patch',false]]);
 assert.doesNotMatch(JSON.stringify(result),/private|https:|\.zip|Local rename|\.exe/i);
 const {token}=result.candidates[0];
 assert.equal((await f.request('download',{token})).reason,'confirmation');
 assert.equal((await f.request('download',{token,language:'fr',confirmed:true})).reason,'changed');
 assert.equal((await f.request('download',{token,mode:'play',confirmed:true})).reason,'changed');
 assert.deepEqual(f.transfers,[]);
 assert.equal(fs.existsSync(path.join(f.dir,'.megulit-scripts')),false);
});
test('a newer empty search retires an earlier offer even if its download can still be opened',async t=>{
 const f=demo(t);f.site(true,rpg('ko'));f.source.sites.consent(true);
 const {token}=(await f.request('search')).candidates[0];
 f.catalogs.length=0;
 assert.equal((await f.request('search')).status,'no-match');
 const stale=await f.request('download',{token,confirmed:true});
 assert.deepEqual([stale.status,stale.reason],['unverified','changed']);
 assert.deepEqual(f.transfers,[]);
});
test('a slow catalog answer cannot replace the newer result or return an offer after consent was revoked',async t=>{
 const f=demo(t);f.site(true,rpg('ko'));f.source.sites.consent(true);
 const {open}=f.catalogs[0];
 const pause=()=>{
  const entered=Promise.withResolvers(),resume=Promise.withResolvers();
  f.catalogs[0].open=async()=>{entered.resolve();await resume.promise;return open();};
  return {entered:entered.promise,resume:resume.resolve};
 };
 const first=pause(),late=f.request('search');
 await first.entered;
 f.catalogs[0].open=open;
 const recent=await f.request('search');
 first.resume();
 const stale=await late;
 assert.deepEqual([stale.status,stale.reason],['unverified','changed']);
 assert.equal((await f.request('download',{token:recent.candidates[0].token})).reason,'confirmation');
 const next=pause(),pending=f.request('search');
 await next.entered;
 const before=f.queries.length;
 f.site(false,rpg('ko'));
 f.source.sites.consent(false);next.resume();
 assert.equal((await pending).status,'consent');
 assert.equal(f.queries.length,before);
 assert.deepEqual(f.transfers,[]);
});
test('a script that disappears at confirmation invalidates the offer without starting a transfer',async t=>{
 const f=demo(t);f.site(true,rpg('ko'));f.source.sites.consent(true);
 const {token}=(await f.request('search')).candidates[0];
 t.mock.method(launch,'studySource',()=>null);
 const stale=await f.request('download',{token,confirmed:true});
 assert.deepEqual([stale.status,stale.reason],['unverified','changed']);
 assert.deepEqual(f.transfers,[]);
});
test('task tokens isolate progress, competing downloads and cancellation from search confirmations',async t=>{
 const f=demo(t);f.site(true,rpg('ko'));f.source.sites.consent(true);
 const {open}=f.catalogs[0],held=Promise.withResolvers();
 f.catalogs[0].open=signal=>{
  const remote=open();
  return {...remote,file:async()=>{
   held.resolve();
   signal.throwIfAborted();
   await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
   signal.throwIfAborted();
  }};
 };
 const offer=(await f.request('search')).candidates[0];
 const task=await f.request('download',{token:offer.token,confirmed:true});
 assert.equal(task.status,'downloading');assert.notEqual(task.token,offer.token);
 await held.promise;
 const {token}=task;
 assert.equal((await f.request('cancel',{token,mode:'play'})).reason,'changed');
 assert.equal((await f.request('cancel',{token:offer.token})).reason,'changed');
 assert.equal((await f.request('status',{token})).status,'downloading');
 const newer=(await f.request('search')).candidates[0];
 const busy=await f.request('download',{token:newer.token,confirmed:true});
 assert.deepEqual([busy.status,busy.reason],['failed','busy']);
 await f.request('cancel',{token});
 await f.source.jobs.get(token).work;
 const final=await f.request('status',{token});
 assert.deepEqual([final.status,final.reason,final.canDelete],['kept','cancelled',false]);
 assert.deepEqual(f.events.at(-1),['language-source',final]);
 assert.equal((await f.request('delete',{token,confirmed:true})).status,'kept');
 assert.deepEqual(f.transfers,[]);
 assert.equal(fs.existsSync(path.join(f.dir,'.megulit-scripts')),false);
});
test('verified RPG dialogue and choices survive a restart and a separate cleanup confirmation without switching the game',async t=>{
 const f=demo(t);f.site(true,{...rpg('ko'),'setup.exe':'never run','save/slot.sav':'never overwrite'});
 const task=await f.obtain();
 assert.equal(task.status,'installed',JSON.stringify(task));
 assert.ok(task.canDelete);
 const {token}=task,stage=path.join(root,'data','study-scripts','downloads',token);
 assert.deepEqual(fs.readdirSync(stage),['payload.zip']);
 assert.equal(fs.existsSync(path.join(f.dir,'setup.exe')),false);
 assert.equal(fs.readFileSync(path.join(f.dir,'data/Map001.json'),'utf8'),rpg('en')['data/Map001.json']);
 const states=f.events.filter(([name])=>name==='language-source').map(([,r])=>r.status);
 assert.ok(states.includes('checking')&&states.includes('verifying')&&states.includes('installed'));
 const runtime=f.runtime;
 runtime.languageSource=new LanguageSource(root,runtime,{catalogs:[]});
 assert.equal((await f.request('resolve')).status,'installed');
 const {inventory}=await options.details(f.db,root,runtime,f.id);
 assert.deepEqual(inventory.scriptLanguages,['en','ko']);
 assert.deepEqual(inventory.languages,[]);
 assert.doesNotMatch(JSON.stringify(inventory),/지금|going|\.json/);
 const local=require('../services/original-engines/rpgmaker.cjs').launchPlan(f.dir,{originals:new Map()});
 const hooks={scriptSync:new ScriptLineSync(local.studyModels())};
 const reader={runtime,gameId:f.id,gal:{hooks},active:()=>true,prefs:()=>({}),emit(){}};
 for(const languages of [['ko','en'],['en','ko']]){
  await options.run(f.db,root,runtime,f.id,{mode:'learn',languages},async()=>{
   study.present(reader,{hookSource:texts.en[0],hookSequence:1},study.choice(reader));
   assert.equal(reader.studyLine.text,texts[languages[0]][0]);
   assert.equal(reader.studyLine.assist.text,texts[languages[1]][0]);
   const result=await study.choices(reader,study.choice(reader),texts.en.slice(1));
   assert.deepEqual(result.rows.map(r=>r.study.text),texts[languages[0]].slice(1));
   assert.deepEqual(result.rows.map(r=>r.assist.text),texts[languages[1]].slice(1));
   return {action:'launched'};
  });
 }
 assert.equal((await f.request('delete',{token})).reason,'confirmation');
 assert.equal(fs.existsSync(stage),true);
 assert.equal((await f.request('delete',{token,confirmed:true})).status,'cleaned');
 assert.equal(fs.existsSync(stage),false);
 assert.equal((await f.request('resolve')).status,'installed');
 assert.equal((await f.request('resolve')).canDelete,false);
 assert.equal(fs.readdirSync(path.join(f.dir,'.megulit-scripts')).length,1);
});
test('a changed branch rejects the patch, then the verified edition is offered, without retaining a second game',async t=>{
 const f=demo(t);
 f.site(true,rpg('ko',(_,list)=>{list[5].parameters[0]=28;}));
 f.site(false,{...rpg('ko'),'steam_appid.txt':'31234','Story.exe':'not the active game'});
 const rejected=await f.obtain();
 assert.equal(rejected.status,'failed',JSON.stringify(rejected));
 assert.equal(rejected.reason,'coverage');
 assert.equal(fs.existsSync(path.join(f.dir,'.megulit-scripts')),false);
 const valid=await f.obtain();
 assert.equal(valid.status,'installed');
 assert.equal(valid.source,'edition');
 assert.equal(fs.existsSync(path.join(f.dir,'data','System.json')),true);
 assert.equal((await f.request('delete',{token:rejected.token,confirmed:true})).status,'kept');
 assert.equal((await f.request('delete',{token:valid.token,confirmed:true})).status,'cleaned');
 assert.ok(fs.existsSync(path.join(root,'data','study-scripts','downloads',rejected.token,'payload.zip')));
});
test('installing over a pending translation refreshes this dialogue and menu and rejects late answers for the old menu',async t=>{
 const f=demo(t),{runtime}=f;
 f.site(true,rpg('ko'));
 const local=require('../services/original-engines/rpgmaker.cjs').launchPlan(f.dir,{originals:new Map()});
 const state={hookSource:texts.en[0],hookSequence:11,hookChoices:{items:texts.en.slice(1).map(text=>({text}))}};
 const hooks={scriptSync:new ScriptLineSync(local.studyModels()),state};
 const calls=[],events=[];
 const reader=runtime.reader={runtime,gameId:f.id,gal:{hooks},active:()=>true,prefs:()=>({provider:'gpt'}),
  loadKeys(){},translator:()=>({translate:()=>new Promise(resolve=>calls.push(resolve))}),
  emit:(type,value)=>events.push([type,value])};
 await options.run(f.db,root,runtime,f.id,{mode:'learn',languages:['ko','en']},async()=>{
  const selected=study.choice(reader),buttons=texts.en.slice(1);
  study.present(reader,state,selected);
  const first=reader.studyMenu.serial;
  const old=study.choices(reader,selected,buttons,{studyMenu:first});
  assert.equal(reader.studyLine.state,'pending');
  assert.equal(calls.length,1+buttons.length);
  assert.equal((await f.obtain()).status,'installed');
  assert.equal(reader.studyLine.text,texts.ko[0]);
  assert.equal(reader.studyLine.hookSequence,11);
  assert.equal(reader.studyLine.original,state.hookSource);
  const next=events.filter(([event,r])=>event==='reader-event'&&r.hookChoices).at(-1)[1].hookChoices.studyMenu;
  assert.notEqual(next,first);
  const current=await study.choices(reader,selected,buttons,{studyMenu:next});
  assert.deepEqual(current.rows.map(r=>r.study.text),texts.ko.slice(1));
  assert.equal(calls.length,1+buttons.length);
  for(const reply of calls)reply('late answer');
  assert.deepEqual((await old).rows,[]);
  assert.equal(reader.studyLine.text,texts.ko[0]);
  assert.equal(reader.studyLine.assist.text,texts.en[0]);
  return {action:'launched'};
 });
});
test('an unknown release, catalog failure or unsupported language is never called a worldwide single-language work',async t=>{
 const f=demo(t);
 f.source.sites.consent(true);
 f.site(true,rpg('ko'),{vndbId:'v998'});
 assert.equal((await f.request('search')).status,'no-match');
 f.catalogs.push({id:'failure',open(){throw Error('connection unavailable');}});
 const result=await f.request('search');
 assert.deepEqual([result.status,result.reason],['failed','catalog']);
 assert.doesNotMatch(JSON.stringify(result),/raw|single.language|untranslated|日文原版/i);
 f.db.prepare("UPDATE games SET original='{}' WHERE id=?").run(f.id);
 const searches=f.queries.length;
 assert.equal((await f.request('search')).reason,'identity');
 assert.equal(f.queries.length,searches);
 assert.deepEqual(f.transfers,[]);
});
test('an unrecognized local script can be looked up but never becomes a downloadable offer without binding',async t=>{
 const f=demo(t,{});
 f.source.sites.consent(true);
 f.site(true,rpg('ko'));
 assert.equal((await f.request('resolve')).status,'unverified');
 assert.deepEqual(f.queries,[]);
 const result=await f.request('search');
 assert.deepEqual(f.queries,['v999']);
 assert.deepEqual([result.status,result.reason],['unverified','coverage']);
 assert.equal(result.candidates,undefined);
 assert.deepEqual(f.transfers,[]);
});
test('short Latin rows do not establish a source for a download even with a known release and branch IDs',async t=>{
 const f=demo(t,rpg('en',(_,list)=>{
  for(const row of list)if(row.code===405)row.parameters[0]='Where are you going?';
 }));
 const inventory=launch.inventory(f.ctx);
 assert.equal(inventory.current,'');
 assert.deepEqual(inventory.scriptLanguages,[]);
 assert.equal(launch.studySource(f.ctx),null);
 f.site(true,rpg('ko'));f.source.sites.consent(true);
 const result=await f.request('search');
 assert.deepEqual([result.status,result.reason],['unverified','coverage']);
 assert.equal(result.candidates,undefined);
 assert.deepEqual(f.transfers,[]);
});
test('modified rows, missing choices and another publisher build cannot fill a missing language',t=>{
 const f=demo(t),local=launch.studySource(f.ctx);
 const members=files=>new Map(Object.entries(files).map(([name,value])=>[name.split('/').at(-1),Buffer.from(value)]));
 for(const bad of [
  rpg('fr'),rpg('en'),rpg('ko',files=>files['System.json'].versionId++),
  rpg('ko',(_,list)=>{list.find(c=>c.code===405).parameters[0]=story.fr;}),
  rpg('ko',(_,list)=>list[1].parameters[4]='別人'),rpg('ko',(_,list)=>list.splice(6,1)),
  rpg('ko',(_,list)=>list[3].parameters[0].pop()),rpg('ko',(_,list)=>list[4].parameters[0]=1),
  rpg('ko',(_,list)=>list.push({...list[2]}))
 ])assert.throws(()=>local.extract(members(bad),'ko'));
 const lines=local.extract(members(rpg('ko')),'ko');
 assert.deepEqual(lines.map(line=>line.text),[...texts.ko,story.ko]);
});
test('cleanup refuses a replaced file, an extra file or a sidecar altered after verification',async t=>{
 const f=demo(t);f.site(true,rpg('ko'));
 const {token}=await f.obtain(),stage=path.join(root,'data','study-scripts','downloads',token);
 const part=path.join(stage,'payload.zip'),other=path.join(stage,'unrelated.txt');
 const erase=()=>f.request('delete',{token,confirmed:true});
 fs.writeFileSync(other,'not part of this download');
 assert.equal((await erase()).status,'kept');assert.ok(fs.existsSync(part)&&fs.existsSync(other));
 fs.unlinkSync(other);
 const sidecar=path.join(f.dir,'.megulit-scripts',token+'.json');
 const source=fs.readFileSync(sidecar,'utf8');
 fs.writeFileSync(sidecar,source.replace(texts.ko[0],texts.fr[0]));
 assert.equal((await f.request('resolve')).status,'unverified');
 assert.equal((await erase()).status,'kept');assert.ok(fs.existsSync(part));
 fs.writeFileSync(sidecar,source);
 fs.renameSync(part,path.join(f.dir,'original.zip'));
 fs.copyFileSync(path.join(f.dir,'original.zip'),part);
 assert.equal((await erase()).status,'kept');
 assert.deepEqual(fs.readFileSync(part),fs.readFileSync(path.join(f.dir,'original.zip')));
});

function siglus(t,{changed=false,repeat=false}={}){
 const sentence=texts.en[0],button=texts.en[1],actor='Name',live=changed?'Where will you go?':sentence;
 const source=[[actor,live,'',20],['',button,'',24]];
 if(repeat)source.push(source[1].slice());
 const make=rows=>dbs(rows,[50,1,6,500]);
 const packageFiles={'SceneEN.pck':'release-A','dat/text01.dbs':make(source),
  'dat/text20.dbs':make([['','UI','',200]]),'dat/text22.dbs':dbs([['設定','各種設定']],[0,6])};
 const f=demo(t,packageFiles);
 t.mock.method(require('../services/original-engines/siglus-source.cjs'),'sources',()=>[
  {name:'_system_language.inc',raw:Buffer.from('#define $lang_en 1\n#define $lang_ko 6')},
  {name:'seen01.ss',raw:Buffer.from('@mes(20, ,'+sentence+')\n@mes_sel(24, ,'+button+')')}
 ]);
 // The binary fixture replaces only the source decoder. The launcher normally
 // forks here, so run the very same inventory in-process with that fixture.
 t.mock.method(launch,'query',async ctx=>launch.inventory(ctx));
 const translated=[[actor,live,texts.ko[0],20],['',button,texts.ko[1],24]];
 const target={'dat/text01.dbs':make(translated),'dat/text20.dbs':make([['','UI','버튼',200]]),
  'dat/text22.dbs':dbs([['設定','화면']],[0,6])};
 return {...f,sentence,button,live,translated,make,target,packageFiles};
}
test('read-only Siglus comparisons verify the shipped cell as well as the instruction, without permitting a writable switch',async t=>{
 const f=siglus(t,{changed:true});
 assert.equal(launch.sourceBinding(f.ctx),null);
 const local=launch.studySource(f.ctx);
 assert.equal(local.lines.length,2);
 assert.notEqual(local.lines[0].sourceHash,local.lines[0].cellHash);
 const members=rows=>new Map([['text01.dbs',f.make(rows)]]);
 const accepted=local.extract(members(f.translated.slice().reverse()),'ko','patch');
 assert.deepEqual(accepted.map(row=>row.text),texts.ko.slice(0,2));
 assert.equal(launch.validateInstalled({...f.ctx,language:'ko',installed:{language:'ko',edition:local.edition,lines:accepted}}),false);
 for(const edit of [
  rows=>{rows[0][0]='another speaker';},rows=>{rows[0][1]=f.sentence;},rows=>{rows[1][3]=20;},
  rows=>{rows[0][2]='\\V[4]';},rows=>rows.pop(),rows=>rows.push(['','Other','다른 문장',28])
 ]){
  const rows=structuredClone(f.translated);edit(rows);
  assert.throws(()=>local.extract(members(rows),'ko','patch'));
 }
 const extras=new Map([...members(f.translated),['text20.dbs',f.make([['','UI','버튼',20]])]]);
 assert.throws(()=>local.extract(extras,'ko','patch'));
 assert.throws(()=>local.extract(members(f.translated),'ko','edition'));
 assert.throws(()=>local.extract(new Map([['text01.dbs',f.make(f.translated)],['SceneEN.pck',Buffer.from('another edition')]]),'ko','edition'));
 assert.throws(()=>local.extract(new Map([['text02.dbs',f.make(f.translated)]]),'ko','patch'));
 f.site(true,f.target);
 const task=await f.obtain();
 assert.equal(task.status,'installed',JSON.stringify(task));
 const state=await options.details(f.db,root,f.runtime,f.id);
 assert.deepEqual(state.inventory.languages,[]);
 assert.deepEqual(state.inventory.scriptLanguages,['en','ko']);
 assert.equal((await f.request('resolve',{mode:'play'})).reason,'read-only');
 assert.equal(await launch.begin({...f.ctx,language:'ko',source:require('../services/language-source.cjs')},f.dir),null);
 await options.run(f.db,root,f.runtime,f.id,{mode:'learn',languages:['ko','en']},async()=>{
  const reader={runtime:f.runtime,gameId:f.id,gal:{hooks:{}},prefs:()=>({}),active:()=>true,emit(){}};
  study.present(reader,{hookSource:f.live,hookSequence:10},study.choice(reader));
  assert.equal(reader.studyLine.text,texts.ko[0]);
  assert.equal(reader.studyLine.original,f.live);
  const choice=await study.choices(reader,study.choice(reader),[f.button]);
  assert.equal(choice.rows[0].study.text,texts.ko[1]);
  assert.equal(choice.rows[0].assist.displayed,true);
  assert.equal(study.authored(reader,study.choice(reader),f.live,'body',{branch:'other.dbs',id:'20'}).tracks.has('ko'),false);
   for(const fields of [{id:24},{messageSerial:24},{id:'20',serial:24},{id:'24',serial:20},{speaker:'Other'}])
    assert.equal(study.authored(reader,study.choice(reader),f.live,'body',fields).tracks.has('ko'),false,JSON.stringify(fields));
   assert.equal(study.authored(reader,study.choice(reader),f.live,'body',{id:'20',messageSerial:20,speaker:'Name'}).tracks.get('ko').text,texts.ko[0]);
  return {action:'launched'};
 });
 assert.deepEqual(fs.readFileSync(path.join(f.dir,'dat/text01.dbs')),f.packageFiles['dat/text01.dbs']);
});
test('a Siglus column name and a translated button cannot certify unknown, conflicting or ambiguous dialogue',t=>{
 const f=siglus(t),local=launch.studySource(f.ctx);
 for(const body of [texts.fr[0],texts.fr[1],texts.ko[0]+' '+texts.fr[1]]){
  const rows=structuredClone(f.translated);rows[0][2]=body;
  const members=new Map([['text01.dbs',f.make(rows)]]);
  assert.throws(()=>local.extract(members,'ko','patch'),/LAUNCH_SCRIPT_CONFLICT/,body);
 }
});
test('repeated local serials never produce a binding, even when the set of unique serials has the correct size',t=>{
 const f=siglus(t,{repeat:true});
 assert.equal(launch.sourceBinding(f.ctx),null);
 assert.equal(launch.studySource(f.ctx),null);
});
test('a complete matching table is revalidated by play-only begin and restored on a failed launch',async t=>{
 const f=siglus(t);
 t.mock.method(require('../core/japanese-restore.cjs')._internal,'gameRunning',()=>false);
 f.site(true,f.target);
 const task=await f.obtain('play');
 assert.equal(task.status,'installed',JSON.stringify(task));
 const state=await options.details(f.db,root,f.runtime,f.id);
 assert.deepEqual(state.inventory.languages,['ko']);
 await options.run(f.db,root,f.runtime,f.id,{mode:'learn',languages:['ko','en']},async()=>{
  const reader={runtime:f.runtime,gameId:f.id,gal:{hooks:{}},prefs:()=>({}),active:()=>true,emit(){}};
  study.present(reader,{hookSource:f.live,hookSequence:10},study.choice(reader));
  assert.equal(reader.studyLine.text,texts.ko[0]);
  assert.equal((await study.choices(reader,study.choice(reader),[f.button])).rows[0].study.text,texts.ko[1]);
  return {action:'cancelled'};
 });
 const read=()=>fs.readFileSync(path.join(f.dir,'dat/text01.dbs'));
 const frame=await options.run(f.db,root,f.runtime,f.id,{mode:'play',languages:['ko']},async(_,id,runtime,win,options)=>{
  await options.prepareScripts(f.dir);
  const text=require('../services/original-engines/scenes.cjs').ENGINES.siglus.readDbs(read(),'text01.dbs').table.cells;
  assert.deepEqual(text.map(row=>row[1]),texts.ko.slice(0,2));
  return {action:'cancelled'};
 });
 assert.equal(frame.action,'cancelled');
 assert.deepEqual(read(),f.packageFiles['dat/text01.dbs']);
});
