// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 yuzu: each Switch game the emulator loads is its own library row; the library starts it with -g <file> or says
   to open yuzu first (services/emulator-games.cjs). Everything lives in a temp folder; no real user folder is read. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const E=require('../services/emulator-games.cjs');
const {DatabaseSync}=require('node:sqlite');

const TID='0100ABCD00010000';
/* a minimal NSP (PFS0) whose file table names the ticket <title id><key generation>.tik */
function nsp(file,titleId){
 const names=[titleId+'0000000000000005.tik','0123456789abcdef0123456789abcdef.nca'],strings=Buffer.from(names.join('\0')+'\0','latin1');
 const head=Buffer.alloc(16);head.write('PFS0',0,'latin1');head.writeUInt32LE(names.length,4);head.writeUInt32LE(strings.length,8);
 const entries=Buffer.alloc(names.length*24);let at=0;names.forEach((n,i)=>{entries.writeUInt32LE(at,i*24+16);at+=n.length+1;});
 fs.writeFileSync(file,Buffer.concat([head,entries,strings]));
}
/* a portable yuzu: user\ beside yuzu.exe with the game list cache and qt-config.ini */
function fixture(t,{cache=true,recent=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'emulator-games-'));
 t.after(()=>{assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(dir,{recursive:true,force:true});});
 const exe=path.join(dir,'yuzu','yuzu.exe'),user=path.join(dir,'yuzu','user'),games=path.join(dir,'switch'),deep=path.join(games,'more');
 for(const d of [path.join(user,'cache','game_list'),path.join(user,'config'),deep])fs.mkdirSync(d,{recursive:true});
 fs.writeFileSync(exe,'MZ');
 if(cache){fs.writeFileSync(path.join(user,'cache','game_list',TID+'.appname.txt'),'サクラノ詩');fs.writeFileSync(path.join(user,'cache','game_list','0100FFFF00020000.appname.txt'),'Other Game');}
 const game=path.join(deep,'sakura.nsp'),update=path.join(games,'sakura update.nsp'),named=path.join(games,'千恋＊万花 [v0].xci');
 nsp(game,TID);nsp(update,'0100ABCD00010800');fs.writeFileSync(named,'XCI');
 const q=p=>p.replace(/\\/g,'/');
 fs.writeFileSync(path.join(user,'config','qt-config.ini'),['[UI]',
  'Paths\\gamedirs\\1\\path=SDMC','Paths\\gamedirs\\1\\deep_scan=false',
  'Paths\\gamedirs\\2\\path='+q(games),'Paths\\gamedirs\\2\\deep_scan=true','Paths\\gamedirs\\size=2',
  'Paths\\recentFiles='+(recent?q(update)+', '+q(named):'@Invalid()'),'Paths\\recentFiles\\default=false',''].join('\r\n'));
 return {dir,exe,game,update,named,env:{APPDATA:path.join(dir,'appdata')}};
}
function library(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE games(id TEXT PRIMARY KEY,legacy_id INTEGER,title TEXT,executable TEXT,cover TEXT DEFAULT \'\',source TEXT,status TEXT,original TEXT,removed_at INTEGER,hidden_at INTEGER)');
 return db;
}

test('the yuzu window title names the loaded game; the idle title and other programs name none',()=>{
 assert.deepEqual(E.gameFromCaption('yuzu 1734 | サクラノ詩 | 1.0.0 | 64-bit | Vulkan | NVIDIA','yuzu'),{name:'サクラノ詩'});
 assert.deepEqual(E.gameFromCaption('yuzu | master-1a2b3c4 | 千恋＊万花 (64-bit) | v1.0.2 | Vulkan','yuzu'),{name:'千恋＊万花'});
 assert.deepEqual(E.gameFromCaption('sudachi 1.0.15 | サクラノ詩 | 1.0.0','sudachi'),{name:'サクラノ詩'});
 assert.equal(E.gameFromCaption('yuzu 1734','yuzu'),null);
 assert.equal(E.gameFromCaption('Notepad | サクラノ詩 | 1.0.0','yuzu'),null);
 assert.equal(E.emulatorOf('D:/emu/Yuzu.exe'),'yuzu');assert.equal(E.emulatorOf('D:/emu/suyu.exe'),'suyu');assert.equal(E.emulatorOf('D:/game/game.exe'),null);
});

test('the 64-bit mark is read in the language of the emulator, so the name, the title ID and the game file are found (#2822)',t=>{
 for(const mark of ['(64 位)','(64 位元)','(64位)','（64 位）','(64-бит)','(64-Bit)','(64비트)'])
  assert.deepEqual(E.gameFromCaption('Eden | v0.2.1 | Clang 22.1.4 | サクラノ詩 '+mark+' | 1.0.0 | NVIDIA','eden'),{name:'サクラノ詩'},mark);
 assert.deepEqual(E.gameFromCaption('yuzu 1734 | サクラノ詩 (体験版) | 1.0.0','yuzu'),{name:'サクラノ詩 (体験版)'});
 const f=fixture(t),now=E.identify(f.exe,'yuzu 1734 | サクラノ詩 (64 位) | 1.0.0 | NVIDIA',{env:f.env});
 assert.deepEqual([now.name,now.titleId,now.file],['サクラノ詩',TID,f.game]);
 // the row saved with the mark in its name is found again and gets the game's name
 const db=library(),marked={emulator:'yuzu',name:'サクラノ詩 (64 位)',titleId:'',file:'',key:'nx:サクラノ詩64位'};
 const old=E.ensureEntry(db,f.exe,marked),again=E.ensureEntry(db,f.exe,now);
 assert.equal(again.added,false);assert.equal(again.row.id,old.row.id);assert.equal(again.row.title,'サクラノ詩');
 // a title the player typed stays
 db.prepare('UPDATE games SET title=? WHERE id=?').run('My title',old.row.id);
 assert.equal(E.ensureEntry(db,f.exe,{...now,file:''}).row.title,'My title');
});
test('the probe leaves an emulator row alone: its folder holds the emulator, not the game',()=>{
 const rows=[{id:'1',title:'サクラノ詩',executable:'D:\\yuzu\\yuzu.exe'},{id:'2',title:'x',executable:'D:\\game\\game.exe'}];
 assert.deepEqual(require('../services/adapter-probe.cjs').libraryGames({prepare:()=>({all:()=>rows})}).map(g=>g.id),['2']);
});

test('a loaded game gets its title ID from the game list cache and its file from yuzu\'s game folders',t=>{
 const f=fixture(t);
 const id=E.identify(f.exe,'yuzu 1734 | サクラノ詩 | 1.0.0 | 64-bit',{env:f.env});
 assert.deepEqual(id,{emulator:'yuzu',name:'サクラノ詩',titleId:TID,file:f.game,key:'nx:'+TID});
 /* no cache entry: the name decides, recent files first */
 const named=E.identify(f.exe,'yuzu 1734 | 千恋＊万花 | 1.0.0',{env:f.env});
 assert.equal(named.titleId,'');assert.equal(named.file,f.named);assert.equal(named.key,'nx:千恋万花');
 /* the update file (title ID …800) is never the game */
 assert.equal(E.titleIdOf(f.update),'0100ABCD00010800');
 assert.equal(E.identify(f.exe,'yuzu 1734 | 未知のゲーム | 1.0.0',{env:f.env}).file,'');
});

test('every game in one yuzu is its own library row and the running one gets the reading',t=>{
 const f=fixture(t),db=library(),{activeGameForProgram}=require('../services/library.cjs');
 db.prepare('INSERT INTO games(id,title,executable,source,original) VALUES (?,?,?,?,?)').run('game-yuzu','yuzu',f.exe,'manual',JSON.stringify({library:{source:'manual',exe:f.exe}}));
 t.after(()=>E.setCurrent(f.exe,null));
 E.setCurrent(f.exe,null);
 assert.equal(activeGameForProgram(db,f.exe).id,'game-yuzu','no game loaded: the emulator\'s own row');
 const a=E.identify(f.exe,'yuzu 1734 | サクラノ詩 | 1.0.0',{env:f.env}),b=E.identify(f.exe,'yuzu 1734 | 千恋＊万花 | 1.0.0',{env:f.env});
 const rowA=E.ensureEntry(db,f.exe,a),rowB=E.ensureEntry(db,f.exe,b);
 assert.equal(rowA.added,true);assert.equal(rowB.added,true);assert.notEqual(rowA.row.id,rowB.row.id);
 assert.equal(rowA.row.title,'サクラノ詩');assert.equal(rowA.row.executable,f.exe);
 assert.deepEqual(JSON.parse(rowA.row.original).library.emulator,{kind:'yuzu',key:'nx:'+TID,name:'サクラノ詩',titleId:TID,file:f.game});
 assert.equal(E.ensureEntry(db,f.exe,a).added,false,'the same game again is the same row');
 assert.equal(db.prepare('SELECT COUNT(*) n FROM games').get().n,3);
 E.setCurrent(f.exe,a);assert.equal(activeGameForProgram(db,f.exe).id,rowA.row.id);
 E.setCurrent(f.exe,b);assert.equal(activeGameForProgram(db,f.exe).id,rowB.row.id);
 /* library dedupe keeps them apart (same program, different games) */
 assert.equal(require('../services/library-dedupe.cjs').plan(db).installs.length,0);
});

test('the caption watch follows game changes, keeps a launched game through the idle title and forgets it when yuzu ends',async t=>{
 const f=fixture(t);t.after(()=>E.setCurrent(f.exe,null));
 const launched={emulator:'yuzu',name:'サクラノ詩',titleId:TID,file:f.game,key:'nx:'+TID};E.setCurrent(f.exe,launched);
 const captions=['yuzu 1734','yuzu 1734 | サクラノ詩 | 1.0.0','yuzu 1734 | 千恋＊万花 | 1.0.0','yuzu 1734'];let alive=true,seen=[];
 const caption=async()=>captions.length?captions.shift():null;
 const stop=E.watch({exe:f.exe,pid:1,alive:()=>alive,caption,interval:1,options:{env:f.env},onGame:id=>{seen.push(id?.key||null);}});
 for(let i=0;i<200&&captions.length;i++)await new Promise(r=>setTimeout(r,5));await new Promise(r=>setTimeout(r,30));
 assert.deepEqual(seen,['nx:千恋万花',null],'the idle title before the game keeps the launched game; after a game it means none');
 assert.equal(E.current(f.exe),null);
 E.setCurrent(f.exe,launched);alive=false;captions.push('yuzu 1734 | サクラノ詩 | 1.0.0');stop();
 const again=E.watch({exe:f.exe,pid:1,alive:()=>alive,caption:async()=>'x',options:{env:f.env},onGame(){}});await new Promise(r=>setTimeout(r,30));again();
 assert.equal(E.current(f.exe),null,'yuzu ended: the game this watch started with is forgotten');
});

/* Bridge.launch with its real flow; only OS and game side effects are replaced (as validation/helpers/rgss-launch-replay.cjs) */
async function launchFrom(t,row,{running=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'emulator-launch-'));fs.mkdirSync(path.join(root,'logs'));
 const saved=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;
 t.after(()=>{if(saved===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=saved;fs.rmSync(root,{recursive:true,force:true});E.setCurrent(row.executable,null);});
 const started=[],waits=[],file=path.join(__dirname,'../services/bridge.cjs'),req=require('node:module').createRequire(file),mod={exports:{}};
 const modules={
  './relay-gate.cjs':{install(){}},'./import-source.cjs':{backfill(){},targetOf:()=>''},'./background-games.cjs':{foreground:async()=>{},unmute:async()=>{}},'../core/steam-owned.cjs':{launchAppid:()=>null,installPrograms:()=>[]},'./patch-swap.cjs':{replacedProgram:()=>false},'./game-language.cjs':{originalExecutable:()=>({blocked:false})},'../core/drm-wrap.cjs':{plan:()=>null},'./locale-launch.cjs':{...require('../services/locale-launch.cjs'),requiresAdministrator:()=>false,josouOriginal:()=>false},'./shared-adaptation.cjs':{importFor(){}},'./japanese-restore-options.cjs':{forExecutable:()=>({})},'../core/japanese-restore.cjs':{repairNameColumns:()=>({}),repairShared:()=>({}),_internal:{yurisPlan:()=>null}},'./japanese-auto-run.cjs':{beforeLaunch(){}},'../core/directplay.cjs':{prepare:()=>({copied:[],declined:[],missing:[]})},'../core/windows-features.cjs':{prepareDotnet:()=>[],watch:()=>({stop(){},found:[]})},'../core/japanese-auto.cjs':{launchResult(){}},
  './adapt-components.cjs':{start:()=>null,bindAlias(){}},'../core/glyph-dots.cjs':{wanted:()=>false,earlyStart:()=>null},'../core/text-paths-launch.cjs':{prepare:async()=>null,steamDirect:()=>null,fontDot:()=>null},
  './game-process.cjs':{gameProcess:async()=>running?'running':'absent',gameProcesses:async()=>running||started.length?[{pid:process.pid,visible:true}]:[]},
  './game-readiness.cjs':{startProcess:async(exe,args,cwd)=>{started.push({exe,args,cwd});return {pid:process.pid,exit:null};},waitForVisibleGame:async(query,options)=>{waits.push(options);return (await query())[0];}}
 };
 new Function('require','module','exports','__dirname','__filename',fs.readFileSync(file,'utf8'))(name=>name in modules?modules[name]:req(name),mod,mod.exports,path.dirname(file),file);
 const db={prepare:()=>({get:()=>row,run(){}})},runtime={prepareGame(){},bindLaunched(){}};
 let result,error;try{result=await mod.exports.launch(db,row.id,runtime);}catch(e){error=e;}
 return {result,error,started,waits};
}

test('the library starts a yuzu game with -g <file> and waits for yuzu\'s window',async t=>{
 const f=fixture(t),game={kind:'yuzu',key:'nx:'+TID,name:'サクラノ詩',titleId:TID,file:f.game};
 const row={id:'game-sakura',title:'サクラノ詩',executable:f.exe,original:JSON.stringify({library:{source:'emulator',exe:f.exe,emulator:game}})};
 const {result,error,started,waits}=await launchFrom(t,row);
 assert.equal(error,undefined,error?.stack);assert.equal(result.action,'launched');
 assert.deepEqual(started,[{exe:f.exe,args:['-g',f.game],cwd:path.dirname(f.exe)}]);
 assert.equal(waits[0].timeout,60000);
 assert.equal(E.current(f.exe).key,'nx:'+TID,'the reader binds the launched game before yuzu\'s title shows it');
});

test('a yuzu game whose file is unknown is not started; the library says to open yuzu first, in three languages',async t=>{
 const f=fixture(t);fs.rmSync(f.named);
 const row={id:'game-senren',title:'千恋＊万花',executable:f.exe,original:JSON.stringify({library:{source:'emulator',exe:f.exe,emulator:{kind:'yuzu',key:'nx:千恋万花',name:'千恋＊万花',titleId:'',file:''}}})};
 const {error,started}=await launchFrom(t,row);
 assert.equal(error?.message,'EMULATOR_GAME_FILE_UNKNOWN');assert.deepEqual(started,[]);
 const {launchReason}=await import('../web/launch-feedback.js');
 assert.match(launchReason('EMULATOR_GAME_FILE_UNKNOWN','zh'),/先打开 yuzu/);
 assert.match(launchReason('EMULATOR_GAME_FILE_UNKNOWN','en'),/Open yuzu/);
 assert.match(launchReason('EMULATOR_GAME_FILE_UNKNOWN','ja'),/先に yuzu を開いて/);
});

test('the reader puts a game yuzu loads into the library and reads it under that game',async t=>{
 const f=fixture(t),{Reader}=require('../services/reader.cjs'),{openStore}=require('../services/store.cjs'),{activeGameForProgram}=require('../services/library.cjs');
 const root=path.join(f.dir,'megulit');fs.mkdirSync(path.join(root,'logs'),{recursive:true});
 const realWatch=E.watch;let watched;E.watch=options=>{watched=options;return ()=>{};};
 t.after(()=>{E.watch=realWatch;E.setCurrent(f.exe,null);});
 const enqueued=[],events=[],bound=[];let resets=0,cleared=0;
 const reader={root,gamePid:7,gameBirth:'b',active:()=>true,stats:{reset:()=>{resets++;}},translation:{clearContext:()=>{cleared++;}},runtime:{metadata:()=>({enqueue:ids=>enqueued.push(...ids)})},emit:(type,event)=>events.push(event.type),
  bindLibraryGame(exe){const db=openStore(root);try{bound.push(activeGameForProgram(db,exe)?.title||null);}finally{db.close();}}};
 Reader.prototype.followEmulator.call(reader,f.exe,7,'b');
 assert.equal(watched.exe,f.exe);assert.equal(watched.alive(),true);reader.gamePid=8;assert.equal(watched.alive(),false,'another process: the watch ends');reader.gamePid=7;
 const identity=E.identify(f.exe,'yuzu 1734 | サクラノ詩 | 1.0.0',{env:f.env});E.setCurrent(f.exe,identity);await watched.onGame(identity);
 const db=openStore(root);let rows;try{rows=db.prepare("SELECT id,title FROM games WHERE removed_at IS NULL").all();}finally{db.close();}
 assert.deepEqual(rows.map(r=>r.title),['サクラノ詩']);assert.deepEqual(enqueued,[rows[0].id]);assert.deepEqual(events,['libraryChanged']);
 assert.deepEqual(bound,['サクラノ詩']);assert.equal(resets,1);assert.equal(cleared,1,'another game: the last game\'s translation context is dropped');
 await watched.onGame(identity);assert.deepEqual(enqueued,[rows[0].id],'the same game is not added twice');
 /* a program that is no emulator is never watched */
 watched=null;Reader.prototype.followEmulator.call(reader,path.join(f.dir,'game.exe'),7,'b');assert.equal(watched,null);
});

test('by name an update or another game\'s package never stands in for a game whose own file is gone',t=>{
 const f=fixture(t),sakura=path.join(path.dirname(f.update),'sakura.nsp');fs.renameSync(f.game,sakura);
 /* no ID known: the base package (…000) by name, never the update (…800) listed first in recent files */
 assert.equal(E.gameFile(f.exe,{name:'sakura',titleId:''},{env:f.env}),sakura);
 fs.rmSync(sakura);
 assert.equal(E.gameFile(f.exe,{name:'sakura',titleId:TID},{env:f.env}),'','the ID is known and only its update is left');
 assert.equal(E.gameFile(f.exe,{name:'sakura',titleId:''},{env:f.env}),'','no ID known and only an update is left');
});

test('an open yuzu that is not running the chosen game is not just brought to the front',async t=>{
 const f=fixture(t),game={kind:'yuzu',key:'nx:'+TID,name:'サクラノ詩',titleId:TID,file:f.game};
 const row={id:'game-sakura',title:'サクラノ詩',executable:f.exe,original:JSON.stringify({library:{source:'emulator',exe:f.exe,emulator:game}})};
 E.setCurrent(f.exe,{emulator:'yuzu',name:'千恋＊万花',titleId:'',file:'',key:'nx:千恋万花'});
 const other=await launchFrom(t,row,{running:true});
 assert.equal(other.error?.message,'EMULATOR_RUNNING_OTHER');assert.deepEqual(other.started,[]);
 E.setCurrent(f.exe,null);
 assert.equal((await launchFrom(t,row,{running:true})).error?.message,'EMULATOR_RUNNING_OTHER','yuzu idle on its game list');
 E.setCurrent(f.exe,{...game,emulator:'yuzu'});
 const same=await launchFrom(t,row,{running:true});
 assert.equal(same.error,undefined,same.error?.stack);assert.equal(same.result.action,'running');assert.deepEqual(same.started,[]);
 const {launchReason}=await import('../web/launch-feedback.js');
 for(const [l,re] of [['zh',/在 yuzu 里打开这部游戏/],['en',/Start this game in yuzu/],['ja',/yuzu でこのゲームを起動/]])assert.match(launchReason('EMULATOR_RUNNING_OTHER',l),re);
});

/* live Eden v0.2.1 (2026-12-08): the titles it showed, the launched.json and recentFiles it wrote for a -g start */
test('Eden: its idle title names no game, its game title does, and a -g start is found by the title ID in launched.json',t=>{
 const idle='Eden | v0.2.1 | Clang 22.1.4',running='Eden | v0.2.1 | Clang 22.1.4 | OZMAFIA!! VIVACE (64-bit) | 1.0.0 | Nvidia';
 assert.equal(E.gameFromCaption(idle,'eden'),null);
 assert.deepEqual(E.gameFromCaption(running,'eden'),{name:'OZMAFIA!! VIVACE'});
 assert.deepEqual(E.gameFromCaption('yuzu 1734 | 9-nine- | 1.0.0','yuzu'),{name:'9-nine-'},'a name that starts with a digit is still a name');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'emulator-eden-'));t.after(()=>{E.setCurrent(exe,null);fs.rmSync(dir,{recursive:true,force:true});});
 const exe=path.join(dir,'emu','eden.exe'),user=path.join(dir,'emu','user'),game=path.join(dir,'games','[01002BE0118AE000] [JPN].xci');
 for(const d of [path.join(user,'cache'),path.join(user,'config'),path.dirname(game)])fs.mkdirSync(d,{recursive:true});
 fs.writeFileSync(exe,'MZ');fs.writeFileSync(game,'XCI');
 const now=Date.UTC(2026,11,7,22,47,30);
 fs.writeFileSync(path.join(user,'cache','launched.json'),JSON.stringify({'01002BE0118AE000':{launch_count:1,timestamp:Math.floor(now/1000)-25},'0100AAAA00010000':{launch_count:3,timestamp:Math.floor(now/1000)-86400}},null,4));
 fs.writeFileSync(path.join(user,'config','qt-config.ini'),['[UI]','Paths\\gamedirs\\1\\path=SDMC','Paths\\gamedirs\\1\\deep_scan\\default=true','Paths\\gamedirs\\1\\deep_scan=false','Paths\\gamedirs\\size=3','Paths\\recentFiles='+game.replace(/\\/g,'/'),''].join('\r\n'));
 const id=E.identify(exe,running,{now});
 assert.deepEqual(id,{emulator:'eden',name:'OZMAFIA!! VIVACE',titleId:'01002BE0118AE000',file:game,key:'nx:01002BE0118AE000'});
 assert.equal(E.identify(exe,running,{now:now+3600e3}).titleId,'','an old boot is not this one');
 /* seen first without its ID (MeguLit attached late), later with it: one row, upgraded to the ID */
 const db=library(),late=E.identify(exe,running,{now:now+3600e3}),first=E.ensureEntry(db,exe,late),again=E.ensureEntry(db,exe,id);
 assert.equal(again.added,false);assert.equal(again.row.id,first.row.id);
 assert.equal(JSON.parse(again.row.original).library.emulator.key,'nx:01002BE0118AE000');
 E.setCurrent(exe,late);assert.equal(require('../services/library.cjs').activeGameForProgram(db,exe).id,first.row.id);
});
