// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'launch-options-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
const {dispatch}=require('../services/bridge.cjs'),{Runtime}=require('../services/runtime.cjs');
const store=require('../services/store.cjs'),options=require('../services/launch-options.cjs');
test.after(()=>fs.rmSync(root,{force:true,recursive:true,maxRetries:5}));
function insert(db,id,exe='',library={}){
 db.prepare('INSERT INTO games(id,title,executable,original) VALUES (?,?,?,?)').run(id,id,exe,JSON.stringify({library}));
}
function service(events=[]){
 return Object.assign(Object.create(Runtime.prototype),{
  root,folder:path.join(root,'data','config'),emit(name,data){events.push([name,data]);},
  ankiProcess(){events.push(['anki']);return {auto(){}};}
 });
}
test('untouched upgrades launch immediately, new games ask, and the per-game default survives reopening',async t=>{
 const dir=fs.mkdtempSync(path.join(root,'old-'));
 fs.mkdirSync(path.join(dir,'data','config'),{recursive:true});
 const oldFile=path.join(dir,'data','config','library.json'),data='{"libraryOnly":false,"coldTest":true}';
 fs.writeFileSync(oldFile,data);
 const old=new(require('node:sqlite').DatabaseSync)(require('../services/brand-migration.cjs').databasePath(dir));
 old.exec(store.SCHEMA);insert(old,'old');old.close();
 let db=store.openStore(dir);
 t.after(()=>db.close());
 insert(db,'new');
 assert.equal(options.get(db,dir,'old').mode,'learn');
 assert.equal(options.get(db,dir,'old').ask,false);
 assert.equal(options.get(db,dir,'new').ask,true);
 options.save(db,dir,'new',{mode:'learn'});
 await options.setDefault(dir,null,false);
 db.close();db=store.openStore(dir);
 assert.equal(options.get(db,dir,'old').ask,false);
 assert.equal(options.get(db,dir,'old').mode,'play');
 assert.equal(options.get(db,dir,'new').mode,'play');
 assert.equal(options.get(db,dir,'new').ask,false);
 assert.equal(options.resolve(db,dir,'new',{mode:'play'}).mode,'play');
 assert.equal(options.get(db,dir,'new').saved.mode,'learn','one launch cannot overwrite the saved override');
 options.save(db,dir,'new',{mode:'ask'});
 assert.equal(options.get(db,dir,'new').ask,false);
 options.save(db,dir,'new',{mode:'play',languages:['fr']});
 assert.deepEqual(options.resolve(db,dir,'new',{}),{mode:'play'});
 await options.setDefault(dir,null,true);
 assert.deepEqual(options.resolve(db,dir,'new',{}),{mode:'play',languages:['fr']});
 assert.equal(options.get(db,dir,'new').mode,'play');
 assert.equal(options.mayStudy(dir,'new'),false);
 const reset=options.save(db,dir,'new',{mode:'ask'});
 assert.equal(reset.ask,true);assert.equal(reset.mode,'learn');
 assert.equal(fs.readFileSync(oldFile,'utf8'),data);
 fs.writeFileSync(oldFile,'{"libraryOnly":true}');
 assert.equal(options.resolve(db,dir,'new',{mode:'learn'}).mode,'play');
 assert.throws(()=>options.save(db,dir,'new',{mode:'learn'}),/LIBRARY_ONLY/);
 assert.throws(()=>options.save(db,dir,'new',{mode:'bogus'}),/LAUNCH_MODE_INVALID/);
});
test('play-only service launch stops existing reading first, never injects or starts Anki, and uses the configured executable',async t=>{
 const log=[],runtime=service(log),started=[],dir=path.join(root,'fixture');
 fs.mkdirSync(dir);
 const exe=path.join(dir,'story.exe');
 fs.writeFileSync(exe,'not a PE');
 const db=store.openStore(root);
 insert(db,'plain',exe);
 db.close();
 const record=(what,result)=>()=>{log.push([what]);return result;};
 const forbidden=['prepare','bind','anki','earlyStart','earlyLocale','wanted','prepareText','restore','component','shared','japanese','fontDot'];
 runtime.prepareGame=record('prepare');runtime.bindLaunched=record('bind');
 runtime.reader={stop:record('detach')};
 runtime.trackTextPath({session:{stop:record('detachText')}});
 const mock=(file,method,fn)=>t.mock.method(require('../'+file+'.cjs'),method,fn);
 mock('core/directplay','prepare',()=>({missing:[],declined:[],copied:[]}));
 mock('core/windows-features','prepareDotnet',()=>[]);
 mock('core/windows-features','watch',()=>null);
 mock('core/drm-wrap','plan',()=>null);
 mock('services/locale-launch','requiresAdministrator',()=>false);
 mock('services/game-process','gameProcess',async()=>'absent');
 mock('services/game-process','shellOpen',async(_,file)=>started.push({file,shell:true}));
 mock('services/game-readiness','startProcess',async(file,args,cwd,code,_,env)=>{
  started.push({file,args,cwd,env});log.push(['spawn']);return {pid:42};
 });
 mock('services/game-readiness','waitForVisibleGame',async()=>({pid:42,started:1}));
 mock('services/background-games','unmute',async()=>{});
 mock('core/steam-owned','installPrograms',()=>[]);
 mock('core/steam-owned','partOf',()=>null);
 mock('services/steam-companion','launchArgs',()=>null);
 mock('core/explorer','elevated',async()=>false);
 let appid='';
 mock('core/steam-owned','launchAppid',()=>appid);
 for(const name of ['earlyStart','earlyLocale','wanted'])mock('core/glyph-dots',name,record(name));
 mock('core/text-paths-launch','prepare',record('prepareText'));
 mock('core/text-paths-launch','fontDot',record('fontDot'));
 mock('core/japanese-restore','repairNameColumns',record('restore',{}));
 mock('core/japanese-restore','repairShared',record('restore',{}));
 mock('services/adapt-components','start',record('component'));
 mock('services/shared-adaptation','importFor',record('shared'));
 mock('services/japanese-auto-run','beforeLaunch',record('japanese'));
 const launch=(extra={})=>dispatch({action:'launch',id:'plain',...extra},runtime);
 const off=await dispatch({action:'learning_mode',enabled:false},runtime);
 assert.equal(off.learningMode,false);
 assert.equal(service().libraryOnly(),true,'a restarted service must not open a reader');
 runtime.autoAnki();
 assert.equal((await runtime.call({action:'reader_attach'})).attached,false);
 assert.equal((await launch()).action,'launched');
 assert.deepEqual(started[0],{file:exe,args:[],cwd:dir,env:null});
 assert.deepEqual(log.filter(([s])=>['detach','detachText','spawn'].includes(s)),[['detach'],['detachText'],['spawn']]);
 await launch({windowsLaunch:true});
 assert.deepEqual(started[1],{file:exe,shell:true});
 appid='42';await launch();
 assert.equal(started[2].file,'explorer.exe');assert.deepEqual(started[2].args,['steam://rungameid/42']);
 appid='';
 mock('core/locale-emulator','x86',()=>true);
 mock('core/locale-emulator','steamApi',()=>false);
 const edit=store.openStore(root);
 edit.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify({library:{localeMode:'japanese'}}),'plain');
 edit.close();
 let helper=true;
 runtime.library=()=>({locale:{async ensure(){if(!helper)throw Error('LOCALE_EMULATOR_DOWNLOAD_FAILED');},async launch(file,settings){started.push({file,playOnly:settings.playOnly});return {gamePid:42};}}});
 await dispatch({action:'launch_options_save',id:'plain',mode:'play'},runtime);
 await dispatch({action:'learning_mode',enabled:true},runtime);
 assert.equal(log.filter(([s])=>s==='anki').length,1);
 log.length=0;
 await launch();
 assert.deepEqual(started[3],{file:exe,playOnly:true});
 runtime.autoAnki();
 assert.deepEqual(log.filter(([s])=>forbidden.includes(s)),[]);
 assert.deepEqual(fs.readdirSync(dir),['story.exe']);
 // The library shows a scanned game as 转区 on. Its launch must start that way before the user ever touches the switch.
 const scanned=store.openStore(root);
 scanned.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify({library:{localeJapanese:true}}),'plain');
 scanned.close();
 {const shown=store.openStore(root);try{assert.equal(store.games(shown,root).find(g=>g.id==='plain').localeMode,'japanese');}finally{shown.close();}}
 const before=started.length;
 await launch();
 assert.deepEqual(started.slice(before),[{file:exe,playOnly:true}],'a scanned Japanese game starts in the Japanese environment');
 // The recommendation never stops a launch: without the locale helper the game starts as it did before, and a copy
 // switched to its Chinese version does not take the recommendation at all.
 helper=false;await launch();helper=true;
 assert.deepEqual(started.at(-1),{file:exe,args:[],cwd:dir,env:null},'no helper: the scanned game still starts');
 {const zh=store.openStore(root);zh.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify({library:{localeJapanese:true,localeMode:'',contentLanguage:'zh'}}),'plain');
  try{assert.equal(store.games(zh,root).find(g=>g.id==='plain').localeMode,'auto');}finally{zh.close();}}
 await launch();
 assert.deepEqual(started.at(-1),{file:exe,args:[],cwd:dir,env:null},'the Chinese version starts directly');
 const direct=store.openStore(root);
 direct.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify({library:{localeJapanese:true,localeMode:'off'}}),'plain');
 direct.close();
 await launch();
 assert.deepEqual(started.at(-1),{file:exe,args:[],cwd:dir,env:null},'the user switched it off');
 const again=store.openStore(root);
 again.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify({library:{localeMode:'japanese'}}),'plain');
 again.close();
 await dispatch({action:'launch_prepare',id:'plain',mode:'learn'},runtime);
 assert.equal(runtime.libraryOnly(),false);
 runtime.autoAnki();
 assert.equal(log.filter(([s])=>s==='anki').length,1);
 assert.equal((await dispatch({action:'launch_options',id:'plain'},runtime)).mode,'play');
 await t.test('locale launch and retry preserve the mode for hidden launchers and scripts',async()=>{
  // The language launcher may stay hidden. Both attempts must watch the engine window.
  const engine=path.join(dir,'fata.exe'),launcher=path.join(dir,'fata_jp.exe'),launchScript=path.join(dir,'story.cmd');
  for(const name of ['data.xp3','data_jp.xp3','fata.exe'])fs.writeFileSync(path.join(dir,name),'fixture');
  fs.writeFileSync(launcher,'MZfata.exe\0');
  fs.writeFileSync(launchScript,'@echo off\r\nset STORY_MODE=window\r\nstory.exe -windowed\r\n');
  for(const script of [false,true]){
   const scripts=store.openStore(root),library={localeMode:'japanese',...(script?{launchScript}:{})};
   try{scripts.prepare('UPDATE games SET executable=?,original=? WHERE id=?').run(script?exe:launcher,JSON.stringify({library}),'plain');}
   finally{scripts.close();}
   for(const mode of ['play','learn']){
    const attempts=[];
    runtime.library=()=>({locale:{async ensure(){},async launch(file,{trace,alsoExe,args,env,playOnly}){
     attempts.push({file,alsoExe,args,env:env?.STORY_MODE,playOnly,trace:typeof trace});
     return attempts.length===1?{needLocaleEmulator:true}:{gamePid:42};
    }}});
    log.length=0;
    assert.equal((await launch({mode})).action,'launched');
    const expected={file:script?exe:launcher,alsoExe:script?undefined:engine,args:script?['-windowed']:undefined,
     env:script?'window':undefined,playOnly:mode==='play',trace:'function'};
    assert.deepEqual(attempts,[expected,expected]);
    if(mode==='play')assert.deepEqual(log.filter(([s])=>forbidden.includes(s)),[]);
    else assert.ok(log.some(([s])=>s==='bind'));
   }
  }
  // First script discovery replaces the placeholder path with the executable. Only learning requires an original.
  const pending=store.openStore(root);
  try{pending.prepare('UPDATE games SET executable=?,original=? WHERE id=?').run(launchScript,
   JSON.stringify({library:{launchScript,localeMode:'japanese',contentLanguage:'zh'}}),'plain');}
  finally{pending.close();}
  const discovered=[];
  runtime.library=()=>({locale:{async launch(file,settings){discovered.push([file,settings.playOnly]);return {gamePid:42};}}});
  assert.equal((await launch({mode:'play'})).action,'launched');
  await assert.rejects(launch({mode:'learn'}),/JAPANESE_EXECUTABLE_REQUIRED/);
  assert.deepEqual(discovered,[[exe,true]]);
 });
});
test('language codes keep non-Japanese scripts, regions and order with no assumed fallback',()=>{
 assert.deepEqual(['ko','en','pt_BR','fr','zh-Hant','sr_latn_rs','fil'].map(options.normalizeLanguage),
  ['ko','en','pt-BR','fr','zh-Hant','sr-Latn-RS','fil']);
 for(const value of ['',null,'und','mis','mul','zxx','unknown','?',{},'en/ja'])assert.equal(options.normalizeLanguage(value),'');
});
test('one launch, a saved launch, a legacy launch and an error each replace the previous language order',async()=>{
 const runtime=service(),db=store.openStore(root);
 try{
  insert(db,'order');
  options.save(db,root,'order',{mode:'learn',languages:['ko','en']});
  const launch=()=>({...runtime.launchChoice});
  assert.deepEqual(await options.run(db,root,runtime,'order',{mode:'play',languages:['zh-Hans']},launch),
   {id:'order',mode:'play',languages:['zh-Hans']});
  assert.deepEqual(await options.run(db,root,runtime,'order',{},launch),{id:'order',mode:'learn',languages:['ko','en']});
  assert.deepEqual(await options.run(db,root,runtime,'order',{mode:'learn'},launch),{id:'order',mode:'learn'});
  /* what a main window loaded again asks: which start is on, and how it ended */
  let open;const held=options.run(db,root,runtime,'order',{mode:'play'},()=>new Promise(resolve=>{open=resolve;}));
  while(!open)await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(options.running(runtime),{id:'order',mode:'play',running:true,action:'',error:''});
  open({action:'launched'});await held;
  assert.deepEqual(options.running(runtime),{id:'order',mode:'play',running:false,action:'launched',error:''});
  await assert.rejects(options.run(db,root,runtime,'order',{},()=>{throw Error('FAILED');}),/FAILED/);
  assert.equal(options.running(runtime).running,false);assert.equal(options.running(runtime).error,'FAILED');
  assert.equal(runtime.launchChoice,null);
  assert.throws(()=>options.save(db,root,'order',{mode:'play',languages:['en','ko']}),/LAUNCH_MODE_INVALID/);
 }finally{db.close();}
});
test('saved learning stays dormant until the global switch is enabled',async()=>{
 const log=[],runtime=service(log),db=store.openStore(root);
 try{
  insert(db,'study');
  await options.setDefault(root,runtime,false);
  await runtime.autoAnki();
  assert.equal(log.filter(([s])=>s==='anki').length,0);
  options.save(db,root,'study',{mode:'learn'});
  for(const request of [{},{mode:'learn'}]){
   await options.run(db,root,runtime,'study',request,(_db,_id,_runtime,_windows,{playOnly})=>assert.equal(playOnly,true));
   assert.equal(runtime.readerStatus().libraryOnly,true,'the reader window hosting the island and Alt+T must stay closed');
  }
  assert.equal(log.filter(([s])=>s==='anki').length,0);
  await options.setDefault(root,runtime,true);
  await options.run(db,root,runtime,'study',{},(_db,_id,_runtime,_windows,{playOnly})=>assert.equal(playOnly,false));
  await runtime.autoAnki();
  assert.equal(runtime.backgroundLearning(),true);
  assert.equal(log.filter(([s])=>s==='anki').length,1,'only one auto-start per enabled session');
  await runtime.setLaunchMode('play');
  await runtime.autoAnki();
  assert.equal(log.filter(([s])=>s==='anki').length,1);
 }finally{db.close();}
});
test('learning mode switched off and on again while a game runs reads that game at once',async t=>{
 const db=store.openStore(root),runtime=service(),bound=[],exe=path.join(root,'running.exe');
 t.after(()=>db.close());
 insert(db,'running',exe);insert(db,'only-play',exe);options.save(db,root,'running',{mode:'learn'});
 runtime.prepareGame=file=>bound.push(['prepare',file]);runtime.bindLaunched=(pid,started)=>bound.push(['bind',pid,started]);
 const read=()=>{runtime.reader={gamePid:process.pid,gameBirth:'77',gameId:'running',gameExe:exe,stop(){}};};
 const both=[['prepare',exe],['bind',process.pid,'77']];
 await options.setDefault(root,runtime,true,db);read();
 const chosen=runtime.launchChoice={id:'running',mode:'learn',languages:['ko']};
 await options.setDefault(root,runtime,false,db);
 assert.equal(runtime.libraryOnly(),true);assert.deepEqual(bound,[],'off: nothing is read');
 await options.setDefault(root,runtime,true,db);
 assert.deepEqual(bound,both,'on: the running game, no new start from the library');
 assert.equal(runtime.launchChoice,chosen,'with the languages chosen for it');
 bound.length=0;
 await options.setDefault(root,runtime,true,db);
 assert.deepEqual(bound,[],'already on: nothing changes');
 /* started while learning mode was off (services/bridge.cjs bindReady) */
 runtime.launchChoice=null;await options.setDefault(root,runtime,false,db);
 runtime.playing={id:'running',executable:exe,pid:process.pid,started:'77'};
 await options.setDefault(root,runtime,true,db);
 assert.deepEqual(bound,both);assert.equal(runtime.launchChoice.mode,'learn');
 /* a work kept as play only stays so; a game that has ended is not looked for */
 options.save(db,root,'only-play',{mode:'play'});
 for(const playing of [{id:'only-play',executable:exe,pid:process.pid,started:'77'},{id:'running',executable:exe,pid:2**30,started:'77'}]){
  bound.length=0;runtime.launchChoice=null;await options.setDefault(root,runtime,false,db);
  runtime.playing=playing;await options.setDefault(root,runtime,true,db);
  assert.deepEqual(bound,[]);
 }
});
test('elevation keeps this game’s one-off learning override without changing its saved play-only mode',async t=>{
 const E=require('../services/elevation.cjs'),before=service(),db=store.openStore(root);
 const id='elevated',languages=['pt','ko'];
 insert(db,id);db.close();
 await dispatch({action:'learning_mode',enabled:false},before);
 await dispatch({action:'launch_options_save',id,mode:'play'},before);
 before.readerStatusRaw=()=>({hookPermission:{gameId:id}});
 const {relaunchForGame,takePendingAttach}=E;
 t.mock.method(E,'ensureDefault',async()=>{});
 t.mock.method(E,'relaunchForGame',(root,id,_,choice)=>relaunchForGame(root,id,async()=>({started:true}),choice));
 t.mock.method(E,'takePendingAttach',root=>takePendingAttach(root,async()=>true));
 before.launchChoice={id,mode:'learn',languages};
 await dispatch({action:'elevation_relaunch'},before);
 const after=service();
 assert.equal(after.libraryOnly(),true);
 assert.equal((await dispatch({action:'elevation_resume'},after)).gameId,id);
 assert.equal(after.libraryOnly(),true);
 assert.ok(!after.launchChoice);
 await dispatch({action:'learning_mode',enabled:true},after);
 await dispatch({action:'elevation_relaunch'},before);
 await dispatch({action:'elevation_resume'},after);
 assert.equal(after.libraryOnly(),false);
 assert.deepEqual(after.launchChoice,{id,mode:'learn',languages});
 assert.equal((await dispatch({action:'launch_options',id},after)).mode,'play');
 assert.equal(await dispatch({action:'elevation_resume'},after),null);
 before.launchChoice={id:'other',mode:'learn'};
 await dispatch({action:'elevation_relaunch'},before);
 await dispatch({action:'learning_mode',enabled:false},after);
 const other=service();
 await dispatch({action:'elevation_resume'},other);
 assert.equal(other.libraryOnly(),true,'a different game cannot inherit the override');
});
test('an incomplete reader shutdown prevents a play-only launch',async()=>{
 const runtime=service(),db=store.openStore(root);
 try{
  insert(db,'stop');
  runtime.reader={stop(){throw Error('DETACH_FAILED');}};
  let ran=false;
  await assert.rejects(options.run(db,root,runtime,'stop',{mode:'play'},()=>{ran=true;}),/DETACH_FAILED/);
  assert.equal(ran,false);
  assert.equal(runtime.launchBusy,false);
 }finally{db.close();}
});
