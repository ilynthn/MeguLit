// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23, two launches recorded on a cold Windows PC (game-launch.log), replayed through the real launch:
   - the locale helper started the game after 13.2 s, its window was up at 13.7 s, the launch was reported as failed at 15.3 s;
   - a RealLive game with 日文区域 on and an administrator manifest beside its program started without the Japanese locale.
   Processes and the clock are played back; nothing is started. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const readiness=require('../services/game-readiness.cjs'),{waitForVisibleGame}=readiness;
const {LocaleEmulator}=require('../core/locale-emulator.cjs');
const learningLaunch=require('./helpers/learning-launch.cjs');

/* helper: [ms, code] when the started program ends. game(ms): the game's processes at that time. */
function replay(t,{helper=[],game,library={localeMode:'japanese'},stopAt}={}){
 const f=learningLaunch(t,{library});
 fs.rmSync(f.prefs);
 t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,11,23,12,36,52)});
 const start=Date.now(),clock=()=>Date.now()-start,started=[],killed=[],shell=[];
 const runtime={bindGeneration:0,launchCancelled:false,prepareGame(){},bound:[],bindLaunched(pid){this.bound.push(pid);}};
 // One sample on that PC took about 0.55 s.
 const rows=async()=>{t.mock.timers.tick(550);if(clock()>=stopAt)runtime.launchCancelled=true;if(clock()>6e5)throw Error('still waiting after ten minutes');return game(clock());};
 f.start.mock.mockImplementation(async(file,args)=>{started.push({file:path.basename(file),args});return {pid:6336,get exit(){return helper.length&&clock()>=helper[0]?{code:helper[1],signal:null}:null;}};});
 f.wait.mock.mockImplementation((query,options)=>waitForVisibleGame(query,{...options,sleep:async ms=>t.mock.timers.tick(ms)}));
 f.mock('core/start-hold','arm',async()=>null);/* the launcher here is no real program */
 f.mock('services/game-process','gameProcesses',rows);
 f.mock('services/game-process','shellOpen',async(_root,file)=>{shell.push(file);});
 t.mock.method(process,'kill',pid=>{killed.push(pid);return true;});
 const locale=new LocaleEmulator(f.root);
 locale.status=async()=>({installed:true,dir:f.root,path:path.join(f.root,'LEProc.exe'),profile:'ja'});
 locale.processes=rows;
 runtime.library=()=>({locale});
 return {...f,runtime,started,killed,shell,clock,go:()=>f.run(false,runtime)};
}
const seen=(visible,pid=8176)=>[{pid,visible,started:'639336262256530198'}];

test('the recorded cold start: game after 13.2 s, window at 13.7 s, is launched and bound',async t=>{
 const f=replay(t,{helper:[14500,0],game:ms=>ms<13170?[]:seen(ms>=13738)});
 assert.deepEqual(await f.go(),{action:'launched',connected:false,pid:8176},'the main window puts this game in front of itself');
 assert.deepEqual(f.runtime.bound,[8176]);
 assert.equal(f.started.length,1,'started once');
});
test('a window that comes and goes while the game opens is waited for',async t=>{
 const f=replay(t,{helper:[14000,0],game:ms=>ms<13170?[]:seen(ms>=20000||Math.floor(ms/800)%2===0)});
 assert.equal((await f.go()).action,'launched');
});
test('a helper that needs 40 s and a game that needs another minute are still one start',async t=>{
 const f=replay(t,{helper:[40000,0],game:ms=>ms<40000?[]:seen(ms>=100000)});
 assert.equal((await f.go()).action,'launched');assert.equal(f.started.length,1);
});
test('a direct start waits for the window as long as the game runs',async t=>{
 const f=replay(t,{library:{localeMode:'off'},game:ms=>seen(ms>=45000,6336)});
 assert.equal((await f.go()).action,'launched');assert.deepEqual(f.runtime.bound,[6336]);
});
test('a Steam game that runs without a window for two minutes is waited for',async t=>{
 const f=replay(t,{library:{localeMode:'off'},helper:[300,0],game:ms=>ms<20000?[]:seen(ms>=140000)});
 f.appid.mock.mockImplementation(()=>'42');
 assert.equal((await f.go()).action,'launched');
});
test('a quick start works as before',async t=>{
 const f=replay(t,{helper:[900,0],game:ms=>ms<700?[]:seen(true)});
 assert.equal((await f.go()).action,'launched');assert.ok(f.clock()<5000);
});

/* 2026-12-24, a 32-bit Light.vn game with 日文区域 on: Light.exe starts Dlls\\Light-I2.exe, the game, and ends. The helper ended with
   code 0 after 3 s, nothing but Light.exe was looked for, and the start failed while the game was opening. */
for(const [name,seenAt] of [['seen by MeguLit',2500],['gone between two looks',Infinity]])test('a program that starts the real one is followed with 日文区域 on too ('+name+')',async t=>{
 const f=replay(t,{helper:[3300,0],game:()=>[]}),engine=path.join(f.dir,'Dlls','Light-I2.exe');fs.mkdirSync(path.dirname(engine));fs.writeFileSync(engine,'x');
 const base=Date.now(),processes=require('../services/game-process.cjs'),list=processes.processList;t.after(()=>{processes.processList=list;});
 const table=()=>{const ms=f.clock();return [...(ms>=seenAt&&ms<3000?[{pid:700,ppid:6336,started:base+2400,image:f.exe}]:[]),...(ms>=2900?[{pid:701,ppid:700,started:base+2900,image:engine,visible:ms>=9000}]:[])];};
 const rows=async exe=>{t.mock.timers.tick(550);return table().filter(p=>p.image===exe).map(p=>({pid:p.pid,visible:!!p.visible,started:String(p.started)}));};
 f.runtime.library().locale.processes=rows;f.mock('services/game-process','gameProcesses',(_root,exe)=>rows(exe));processes.processList=async()=>table();
 const kept=f.mock('core/game-handoff','remember',()=>{});
 assert.equal((await f.go()).action,'launched');assert.deepEqual(f.runtime.bound,[701]);assert.equal(f.started.length,1);
 assert.deepEqual(kept.mock.calls[0].arguments.slice(1),[engine,f.exe],'it stays the work on record');
});

test('the start fails once the game has ended',async t=>{
 const f=replay(t,{helper:[14000,0],game:ms=>ms>=13170&&ms<30000?seen(false):[]});
 await assert.rejects(f.go(),/GAME_PROCESS_EXITED/);
 assert.ok(f.clock()>=30000&&f.clock()<32000,'reported when it ended, at '+f.clock());
});
test('a helper that ended without starting a game is not waited for forever',async t=>{
 const f=replay(t,{helper:[20000,0],game:()=>[]});
 await assert.rejects(f.go(),/GAME_WINDOW_NOT_READY/);
 assert.ok(f.clock()>=20000&&f.clock()<37000,String(f.clock()));
});

test('cancelling before the game appeared ends the wait and the helper',async t=>{
 const f=replay(t,{game:()=>[],stopAt:20000});
 await assert.rejects(f.go(),/^Error: LAUNCH_CANCELLED$/);
 assert.ok(f.clock()<22000);assert.deepEqual(f.killed,[6336]);assert.equal(f.started.length,1);
});
test('cancelling leaves a game that is already running alone',async t=>{
 const f=replay(t,{helper:[14000,0],game:ms=>ms<13170?[]:seen(false),stopAt:20000});
 await assert.rejects(f.go(),/^Error: LAUNCH_CANCELLED$/);
 assert.deepEqual(f.killed,[]);assert.deepEqual(f.runtime.bound,[]);
});

test('a copy that began moments ago is still starting; an old one without a window is a leftover',async t=>{
 const ticks=ms=>String(BigInt(ms+62135596800000)*10000n);
 for(const [age,expected] of [[3000,'focused'],[3600000,/GAME_RUNNING_HIDDEN/]])await t.test(String(age),async t=>{
  let born;const f=replay(t,{game:ms=>[{pid:9,visible:ms>=30000,started:born}]});
  born=ticks(Date.now()-age);
  f.mock('services/game-process','gameProcess',async()=>'focused');
  if(expected instanceof RegExp)await assert.rejects(f.go(),expected);else{assert.equal((await f.go()).action,expected);assert.deepEqual(f.runtime.bound,[9]);}
  assert.equal(f.started.length,0);
 });
});

const manifest='<assembly><requestedExecutionLevel level="requireAdministrator"/></assembly>';
for(const [localeMode,helper] of [['japanese',true],['off',false]])test('a program with an administrator manifest, 日文区域 '+localeMode,async t=>{
 const f=replay(t,{library:{localeMode},game:()=>seen(true)});
 require('../services/locale-launch.cjs').requiresAdministrator.mock.restore();
 fs.writeFileSync(f.exe+'.manifest',manifest);
 assert.equal((await f.go()).action,'launched');
 if(helper){assert.deepEqual(f.shell,[],'Windows would start it without the Japanese locale');assert.deepEqual(f.started,[{file:'LEProc.exe',args:['-runas','ja',f.exe]}]);}
 else{assert.deepEqual(f.shell,[f.exe]);assert.deepEqual(f.started,[]);}
});

/* 2026-12-25, 穢翼のユースティア（秽翼的尤斯蒂娅）on a PC that is not Japanese: the program ends itself (code 0) 2.3 s after its start. One launch went on with
   the Japanese locale, the next failed with GAME_PROCESS_EXITED: the program was still in the list of processes when its end was seen */
for(const [name,listed] of [['gone from the list at once',2240],['still in the list for one look',3100],['ended late, held at its start',4600]])test('a game that ends itself outside Japanese Windows is started again with 日文区域 ('+name+')',async t=>{
 const f=replay(t,{library:{localeMode:'auto'},helper:[listed===4600?4500:2240,0],game:ms=>ms<listed?seen(false,6336):[]});
 fs.writeFileSync(f.exe,Buffer.from('MZ'));const LE=require('../core/locale-emulator.cjs');t.mock.method(LE,'x86',()=>true);t.mock.method(LE,'steamApi',()=>false);
 const locale=f.runtime.library().locale,asked=[];locale.launch=async exe=>{asked.push(exe);return {gamePid:900,started:'1'};};
 assert.equal((await f.go()).action,'launched');assert.deepEqual(asked,[f.exe]);assert.deepEqual(f.runtime.bound,[900]);
});
