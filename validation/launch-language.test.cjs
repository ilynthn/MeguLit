// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'launch-languages-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
const {dispatch}=require('../services/bridge.cjs'),store=require('../services/store.cjs');
const options=require('../services/launch-options.cjs'),jobs=require('../services/embedded-japanese-jobs.cjs');
const jr=require('../core/japanese-restore.cjs'),embedded=require('../services/embedded-japanese.cjs');
const {install}=require('./helpers/utage-embedded-fixture.cjs'),dbs=require('./helpers/siglus-dbs-table.cjs');
const idle={running:()=>false,atomic:embedded._internal.atomic};
test.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}));
function fixture(t,exeName='entry.exe',running=idle.running){
 const dir=fs.mkdtempSync(path.join(root,'story-')),id=path.basename(dir),exe=path.join(dir,exeName);
 fs.writeFileSync(exe,'an inert entry, never run');
 fs.mkdirSync(path.join(dir,'Save'));fs.writeFileSync(path.join(dir,'Save','slot1.sav'),'old progress');
 const db=store.openStore(root);
 db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id,'Story',exe);
 t.after(()=>{db.close();assert.equal(fs.readFileSync(path.join(dir,'Save','slot1.sav'),'utf8'),'old progress');});
 t.mock.method(jr._internal,'gameRunning',running);
 const ctx={root,db,id};
 const inspect=async runtime=>(await dispatch({action:'launch_options',id,includeScripts:true},runtime)).inventory;
 const begin=async (language,extra)=>require('../services/launch-language.cjs').begin({...ctx,language,...extra},dir,idle);
 return {dir,exe,id,db,ctx,inspect,begin};
}
const text={
 en:['Where are you going?','Go to the gate','Stay here'],
 fr:['Où est le village ?','Nous devons partir maintenant.','Nous ne pouvons pas rester ici.'],
 ko:['지금 떠날까요?','지금 떠난다','마을로 돌아간다'],
 es:['¿Dónde está la salida?','¿Dónde está el pueblo?','No podemos quedarnos aquí.']
};
function pack(dir,code,change=()=>{}){
 const [body,...choices]=text[code],data=path.join(dir,'data');
 const cmd=(code,...parameters)=>({code,parameters,indent:0});
 const list=[cmd(250,{name:'日本語の音声'}),cmd(101,'勇者',0,0,2,'役名'),cmd(401,body),cmd(102,choices,0),
  cmd(402,0,choices[0]),cmd(121,1,1,true),cmd(402,1,choices[1]),cmd(404),cmd(0)];
 const files={'System.json':{locale:'ja',gameTitle:'日本語タイトル',versionId:123},'MapInfos.json':[null,{id:1,name:'森'}],
  'Map001.json':{events:[null,{id:1,pages:[{list}]}]}};
 change(files,list);
 fs.mkdirSync(data,{recursive:true});
 for(const [name,value] of Object.entries(files))fs.writeFileSync(path.join(data,name),JSON.stringify(value));
 const file=path.join(data,'Map001.json'),read=()=>JSON.parse(fs.readFileSync(file)).events[1].pages[0].list;
 return {data,file,read};
}
test('turning learning off restores a one-time play language without losing the saved choice',async t=>{
 const f=fixture(t),data=pack(f.dir,'en'),before=fs.readFileSync(data.file);
 pack(path.join(f.dir,'translations','fr'),'fr');
 options.save(f.db,root,f.id,{mode:'play',languages:['fr']});
 (await f.begin('fr')).commit();
 assert.equal(data.read()[2].parameters[0],text.fr[0]);
 await dispatch({action:'learning_mode',enabled:false});
 assert.deepEqual(fs.readFileSync(data.file),before);
 assert.deepEqual(options.get(f.db,root,f.id).saved.languages,['fr']);
 await dispatch({action:'learning_mode',enabled:true});
});
test('one Korean, English or French RPG script never offers a language prompt despite Japanese UI and audio',async t=>{
 for(const language of ['ko','en','fr']){
  const f=fixture(t);pack(f.dir,language);
  const state=await f.inspect();
  assert.deepEqual(state?.languages,[]);
  assert.deepEqual(state.scriptLanguages,[language]);
  assert.equal(state.current,language);
  assert.equal(fs.existsSync(path.join(f.dir,'.megulit-japanese')),false);
 }
});
test('the saved language reopens on the same executable, updates choices and their branches, and can be cleared',async t=>{
 const f=fixture(t),active=pack(f.dir,'en');
 for(const code of ['ko','fr','es'])pack(path.join(f.dir,'translations',code),code);
 const runtime={async setLaunchMode(mode){assert.equal(mode,'play');}};
 const state=await f.inspect(runtime);
 assert.deepEqual(state?.languages,['en','es','fr','ko']);
 assert.equal(state.current,'en');assert.ok(!JSON.stringify(state).includes('Map001'));
 const saved=await dispatch({action:'launch_options_save',id:f.id,mode:'play',languages:['fr']},runtime);
 assert.equal(saved.saved.edition,state.edition);
 const entry=fs.readFileSync(f.exe),resetDb=store.openStore(root);
 try{
  const launch=async(db,id,instance,windows,{playOnly,prepareScripts})=>{
   assert.equal(playOnly,true);assert.equal(db.prepare('SELECT executable FROM games WHERE id=?').get(id).executable,f.exe);
   const lease=jobs.reserveLaunch(f.dir);
   try{await prepareScripts(f.dir);return {action:'launched'};}finally{lease.release();}
  };
  const run=request=>options.run(resetDb,root,{setLaunchMode:runtime.setLaunchMode},f.id,request,launch);
  await run({});
  assert.equal(active.read()[2].parameters[0],text.fr[0]);
  assert.deepEqual(active.read()[3].parameters[0],text.fr.slice(1));
  assert.equal(active.read()[4].parameters[1],text.fr[1]);assert.equal(active.read()[5].code,121);
  assert.equal((await f.inspect()).current,'fr');
  await run({mode:'play',languages:['ko']});
  assert.equal(active.read()[2].parameters[0],text.ko[0]);
  assert.deepEqual(options.get(resetDb,root,f.id).saved.languages,['fr']);
  await run({});assert.equal(active.read()[2].parameters[0],text.fr[0]);
  options.save(resetDb,root,f.id,{mode:'ask'});assert.equal(options.get(resetDb,root,f.id).ask,true);
  const lease=jobs.reserveLaunch(f.dir,undefined,true);lease.release();
  assert.equal(active.read()[2].parameters[0],text.en[0]);assert.deepEqual(fs.readFileSync(f.exe),entry);
 }finally{resetDb.close();}
});
test('wrong editions, changed branches, controls, missing script IDs and mixed evidence cannot enable a switch',async t=>{
 const f=fixture(t),active=pack(f.dir,'en');
 [
  files=>files['System.json'].versionId++,
  (_,list)=>list[5].parameters[1]++,
  (_,list)=>list[2].parameters[0]+='\\V[42]',
  files=>files['Map001.json'].events[1].id++,
  (_,list)=>list[2].parameters[0]=text.ko[0],
  (_,list)=>list[4].parameters[1]='mismatch'
 ].forEach((change,i)=>pack(path.join(f.dir,'other'+i),'fr',change));
 const state=await f.inspect();assert.deepEqual(state?.languages,[]);
 assert.equal(await f.begin('fr'),null);
 pack(path.join(f.dir,'valid'),'fr');
 assert.equal(await f.begin('fr',{edition:'rpgmaker:'+'0'.repeat(64)}),null);
 assert.equal(active.read()[2].parameters[0],text.en[0]);
});
function mockLaunch(t){
 const mock=(file,name,fn)=>t.mock.method(require('../'+file+'.cjs'),name,fn);
 mock('core/directplay','prepare',()=>({missing:[],declined:[],copied:[]}));
 mock('core/windows-features','prepareDotnet',()=>[]);
 mock('core/windows-features','watch',()=>null);
 mock('core/drm-wrap','plan',()=>null);
 mock('services/locale-launch','requiresAdministrator',()=>false);
 mock('services/game-process','gameProcess',async()=>'absent');
 mock('services/background-games','unmute',async()=>{});
 mock('core/steam-owned','launchAppid',()=>'');
 mock('core/steam-owned','installPrograms',()=>[]);
 mock('core/steam-owned','partOf',()=>null);
 mock('services/steam-companion','launchArgs',()=>null);
 mock('services/game-readiness','waitForVisibleGame',async()=>({pid:42,started:1}));
 return mock;
}
test('dynamic launcher discovery sees the selected script before it starts the process',async t=>{
 let running=false,seen;
 const f=fixture(t,'entry.exe',()=>running),mock=mockLaunch(t),data=pack(f.dir,'en');
 pack(path.join(f.dir,'translations','fr'),'fr');
 const script=path.join(f.dir,'play.bat');
 fs.writeFileSync(script,'@echo off\r\nstart "" "!GAME!.exe"\r\n');
 f.db.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify({library:{launchScript:script}}),f.id);
 mock('services/game-process','gameProcesses',async()=>[]);
 mock('services/launch-script','discover',async()=>{
  seen=data.read()[2].parameters[0];running=true;
  return {exe:f.exe,child:{pid:42}};
 });
 mock('services/game-readiness','startProcess',async()=>assert.fail('second start'));
 const result=await dispatch({action:'launch',id:f.id,mode:'play',languages:['fr']},{async setLaunchMode(){}});
 assert.equal(result.action,'launched');assert.equal(seen,text.fr[0]);
 assert.equal(data.read()[2].parameters[0],text.fr[0]);
});
test('a plain game with no reader or a failed language scan starts normally and leaves all files alone',async t=>{
 const f=fixture(t),mock=mockLaunch(t),started=[];
 mock('services/game-readiness','startProcess',async file=>{started.push(file);return {pid:42};});
 const runtime={async setLaunchMode(mode){assert.equal(mode,'play');},prepareGame(){assert.fail('reader touched');}};
 const run=async()=>{
  const before=fs.readdirSync(f.dir,{recursive:true}).sort();
  const info=await f.inspect(runtime);
  assert.deepEqual(info.languages,[]);assert.deepEqual(info.scriptLanguages,[]);assert.equal(info.current,'');
  assert.equal((await dispatch({action:'launch',id:f.id,mode:'play',languages:['fr']},runtime)).action,'launched');
  assert.deepEqual(fs.readdirSync(f.dir,{recursive:true}).sort(),before);
 };
 await run();
 const data=pack(f.dir,'en');
 fs.writeFileSync(data.file,'broken script');
 await run();
 assert.equal(fs.readFileSync(data.file,'utf8'),'broken script');
 assert.deepEqual(started,[f.exe,f.exe]);assert.equal(fs.existsSync(path.join(f.dir,'.megulit-japanese')),false);
});
test('the real launch route applies the selected script before starting the configured program and rolls back a failed start',async t=>{
 const f=fixture(t),active=pack(f.dir,'en');
 pack(path.join(f.dir,'language','fr'),'fr');
 const calls=[],runtime={async setLaunchMode(mode){calls.push(mode);},prepareGame(){assert.fail('reader touched');}};
 const mock=mockLaunch(t);
 let fail=true;
 mock('services/game-readiness','startProcess',async file=>{
  calls.push([file,active.read()[2].parameters[0]]);
  if(fail)throw Error('GAME_LAUNCH_FAILED');
  return {pid:42};
 });
 const state=await f.inspect(runtime);
 assert.deepEqual(state?.languages,['en','fr']);
 await dispatch({action:'launch_options_save',id:f.id,mode:'play',languages:['fr']},runtime);
 const start=()=>dispatch({action:'launch',id:f.id},runtime);
 await assert.rejects(start(),/GAME_LAUNCH_FAILED/);
 assert.equal(active.read()[2].parameters[0],text.en[0]);
 assert.equal(runtime.launchChoice,null);
 fail=false;assert.equal((await start()).action,'launched');
 assert.deepEqual(calls,['play',[f.exe,text.fr[0]],'play',[f.exe,text.fr[0]]]);
 assert.equal(active.read()[2].parameters[0],text.fr[0]);
 assert.equal(runtime.launchChoice.inventory.current,'fr');
});
test('an updated installation cannot receive the previous release on reset',async t=>{
 const f=fixture(t),active=pack(f.dir,'en');pack(path.join(f.dir,'fr'),'fr');
 const transaction=await f.begin('fr');transaction.commit();
 fs.writeFileSync(path.join(active.data,'System.json'),JSON.stringify({versionId:456}));
 assert.deepEqual((await f.inspect()).languages,[]);
 assert.throws(()=>jobs.restoreLaunchScripts(f.dir),/LAUNCH_SCRIPT_CONFLICT/);
 const lease=jobs.reserveLaunch(f.dir,undefined,true);lease.release();
 assert.equal(active.read()[2].parameters[0],text.fr[0]);
});
function complete(rows){rows[5][3]='完整的一句台词。';}
test('Utage exposes complete named script columns beyond the restore pair while leaving voice and unrelated assets alone',async t=>{
 const f=fixture(t,'Game.exe');
 const add=rows=>{
  complete(rows);
  rows.forEach((r,i)=>r.push(...(r[0]==='Jump'?['keep-alias','script-id','ignored']:
   i?[text.ko[i%3],text.en[i%3],text.fr[i%3]]:['Korean','English','fr'])));
 };
 const g=install(f.dir,{mutateBase:add,mutatePatch:add});
 const state=await f.inspect();
 assert.deepEqual(state.languages,['en','fr','ja','ko','zh']);
 const switched=await f.begin('ko');switched.commit();
 const out=fs.readFileSync(g.baseFile);
 assert.ok(out.includes(Buffer.from(text.ko[1])));
 assert.ok(out.includes(Buffer.from('voice/a.ogg'))&&out.includes(Buffer.from('script-id'))&&out.includes(g.tail));
 assert.ok(!out.includes(Buffer.from(text.en[1]))&&!out.includes(Buffer.from(text.fr[1])));
 assert.equal((await f.inspect()).current,'ko');
});
test('Utage assets unchanged by Japanese restore can switch to English, roll back and reset',async t=>{
 const f=fixture(t,'Game.exe'),tx=require('../core/launch-script-transaction.cjs');
 const add=rows=>rows.forEach((r,i)=>{
  if(i&&r[0]!=='Jump')r[3]=r[2];
  r.push(i?text.en[i%3]:'English');
 });
 const g=install(f.dir,{mutateBase:add,mutatePatch:add});
 const images=()=>[fs.readFileSync(g.baseFile),fs.readFileSync(g.patchFile)],before=images();
 const attempt=await f.begin('en');
 assert.notDeepEqual(images(),before);
 attempt.rollback();assert.deepEqual(images(),before);
 (await f.begin('en')).commit();
 assert.equal(tx.snapshot(f.dir).active.language,'en');
 tx.reset(f.dir,idle);assert.deepEqual(images(),before);assert.equal(tx.hasJournal(f.dir),false);
});
test('Utage switch works after restore, rollback keeps old data and re-entering learning preserves the original undo',async t=>{
 const f=fixture(t,'Game.exe'),g=install(f.dir,{mutateBase:complete,mutatePatch:complete});
 const images=()=>[fs.readFileSync(g.baseFile),fs.readFileSync(g.patchFile)];
 const initial=images();
 embedded.apply(f.dir,{scanToken:embedded.scan(f.dir).scanToken,_io:idle});
 const old=images(),state=await f.inspect();
 assert.deepEqual(state?.languages,['ja','zh']);assert.equal(state.current,'ja');
 const child=await f.begin('zh');assert.equal(child.changed,2);
 assert.ok(!images()[0].includes(Buffer.from('これから最初の旅に出ます。')));
 assert.ok(images()[0].includes(Buffer.from('一起走吧')));
 child.rollback();assert.deepEqual(images(),old);
 const second=await f.begin('zh');second.commit();
 assert.equal((await f.inspect()).current,'zh');
 const lease=jobs.reserveLaunch(f.dir,undefined,true);lease.release();
 assert.deepEqual(images(),old);assert.equal(embedded.scan(f.dir).state,'applied');
 assert.equal(embedded.undo(f.dir,{_io:idle}).restored,2);assert.deepEqual(images(),initial);
});
test('a missing translation or a corrupt previous backup hides language options and leaves the game playable',async t=>{
 const f=fixture(t,'Game.exe');install(f.dir);
 assert.deepEqual((await f.inspect())?.languages,[]);
 const g=fixture(t,'Game.exe'),p=install(g.dir,{mutateBase:complete,mutatePatch:complete});
 embedded.apply(g.dir,{scanToken:embedded.scan(g.dir).scanToken,_io:idle});
 const old=fs.readFileSync(p.baseFile);
 fs.writeFileSync(path.join(g.dir,'.megulit-japanese','embedded-0.bak'),'corrupt');
 assert.deepEqual((await g.inspect()).languages,[]);assert.equal(await g.begin('zh'),null);
 assert.deepEqual(fs.readFileSync(p.baseFile),old);
});
function tableFixture(t,{mirror=false,repeated=false,missing=false}={}){
 const f=fixture(t,'any-name.exe'),dir=path.join(f.dir,'dat');
 fs.mkdirSync(dir);fs.writeFileSync(path.join(f.dir,'SceneEN.pck'),'release-one');
 const say='Where are you going?',choice='Stay here';
 const rows=[['Name',say,mirror?say:text.fr[0],20],['',choice,mirror?choice:text.fr[1],24]];
 if(repeated)rows.push(rows[1]);
 const file=path.join(dir,'text01.dbs'),bytes=dbs(rows,[50,1,6,500]);
 fs.writeFileSync(file,bytes);fs.writeFileSync(path.join(dir,'config.dbs'),dbs([['UI','日本語']]));
 t.mock.method(require('../services/original-engines/siglus-source.cjs'),'sources',()=>[
  {name:'_system_language.inc',raw:Buffer.from('#define $lang_en 1\n#define $lang_fr 6')},
  {name:'seen01.ss',raw:Buffer.from(['@mes(20, ,'+say+')','@mes_sel(24, ,'+choice+')',
   ...(missing?['@mes_sel(26, ,Leave)']:[])].join('\n'))}
 ]);
 const cells=()=>require('../services/original-engines/scenes.cjs').ENGINES.siglus.readDbs(fs.readFileSync(file),'text01.dbs').table.cells;
 return {...f,file,bytes,cells};
}
test('Siglus binds script slots to the data pack and can switch a non-Japanese work without editing names, UI or the executable',async t=>{
 const f=tableFixture(t),service=require('../services/launch-language.cjs');
 const local=service.inventory(f.ctx);
 assert.deepEqual(local.languages,['en','fr']);assert.equal(local.current,'en');
 const config=path.join(f.dir,'dat','config.dbs'),before=fs.readFileSync(config);
 const tx=await f.begin('fr');tx.commit();
 assert.deepEqual(f.cells(),[['Name',text.fr[0],text.fr[0],20],['',text.fr[1],text.fr[1],24]]);
 assert.deepEqual(fs.readFileSync(config),before);
 assert.equal(fs.readFileSync(f.exe,'utf8'),'an inert entry, never run');
 const release=jobs.reserveLegacyWrite(f.dir);release();
 assert.deepEqual(fs.readFileSync(f.file),f.bytes);
 fs.writeFileSync(path.join(f.dir,'SceneEN.pck'),'release-two');
 assert.equal(await f.begin('fr',{edition:local.edition}),null);
 assert.deepEqual(fs.readFileSync(f.file),f.bytes);
});
test('external scripts must match the release, unique branch and serial coverage, and may not introduce script controls',async t=>{
 const f=tableFixture(t),service=require('../services/launch-language.cjs');
 const {edition,lines}=service.sourceBinding(f.ctx);
 assert.deepEqual(lines.map(({id,branch,role})=>[id,branch,role]),[['20','text01.dbs','b'],['24','text01.dbs','c']]);
 const [a,b]=lines.map(({id,branch},index)=>({id,branch,text:text.ko[index]}));
 const check=installed=>service.validateInstalled({...f.ctx,language:'ko',installed});
 const installed={language:'ko',edition,lines:[b,a]};
 assert.equal(check(installed),true);
 for(const entry of [{edition:'siglus:'+'0'.repeat(64)},{language:'es'},{lines:[a]},{lines:[a,a]},
  {lines:[a,{...b,branch:'text02.dbs'}]},{lines:[b,{...a,text:'\\V[5]'}]},{lines:[a,{...b,text:''}]}]){
  assert.equal(check({...installed,...entry}),false);
 }
 const transaction=await f.begin('ko',{edition,source:{installed:async()=>installed}});
 transaction.commit();assert.equal(f.cells()[0][1],text.ko[0]);assert.equal(f.cells()[1][2],text.ko[1]);
});
for(const reason of ['mirror','repeated','missing'])test('Siglus rejects '+reason+' dialogue or choices',async t=>{
 const f=tableFixture(t,{[reason]:true}),service=require('../services/launch-language.cjs');
 assert.deepEqual(service.inventory(f.ctx).languages,[]);
 assert.equal(await f.begin('fr'),null);assert.deepEqual(fs.readFileSync(f.file),f.bytes);
});
