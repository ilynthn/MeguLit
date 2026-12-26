// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 HookBridge chooses the KiriKiri package rule (draw.krkrAnyPackage) and the stdcall hand-over (draw.krkrStdcall) once, when it
   loads MeguLitKrkr<bit>.dll, and keeps them for the game's life. The reader's first profile has no exe hash (it is hashed in the
   background on a first launch, services/self-check-live.cjs), so a game a seed knows only by that hash first looks uncalibrated and
   would have been held to the advice. The bridge now waits for a settled profile: set for this game, and, when it carries the advice,
   made with the exe hash (core/hook-native.cjs profileSettled). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const EXE='D:/g/renamed.exe',RUN='4242|1234567890123';
function rig(t){
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);hook.trace=()=>{};t.after(()=>{hook.process=null;hook.stop();});
 const sent=[];hook.process={};hook.send=m=>sent.push(m);hook.target={pid:4242,hwnd:'1',name:'renamed.exe',started:'1234567890123'};
 return {hook,sent};
}
const krkr=m=>({settled:m.profileSettled===true,anyPackage:m.krkrAnyPackage===true,stdcall:m.krkrStdcall===true});

test('a seed known only by the exe hash: the bridge gets no KiriKiri choice before the hash, then the seed\'s (main\'s)',t=>{
 const version=[...require('../core/profiles/seed.cjs').seeds().versions.keys()][0];assert.ok(version);
 const {hook,sent}=rig(t),input={engine:'kirikiri',exe:EXE,title:'x'};
 const early=Profiles.profileFor(input);assert.match(early.layers,/engine-uncalibrated/,'before the hash it looks uncalibrated');
 hook.setProfile(early,input);
 assert.deepEqual(krkr(hook.bridgeProfile()),{settled:false,anyPackage:true,stdcall:true},'not settled: HookBridge waits');
 /* the hash arrives: the profile set without it is made again with it (core/hook-native.cjs catchUp) */
 hook.exeHashed(version,RUN);assert.doesNotMatch(hook.profile.layers,/engine-uncalibrated/);assert.equal(hook.profile.exeSha256,version);
 assert.deepEqual(krkr(sent.at(-1)),{settled:true,anyPackage:false,stdcall:false},'the message that settles it carries main\'s choice');
 assert.equal(sent.filter(m=>m.profileSettled===true).length,1);
});

test('a game no seed knows: settled with the advice once hashed; a seed found by name also waits for the hash step',t=>{
 {const {hook}=rig(t),input={engine:'kirikiri',exe:EXE};
  hook.exeHashed('12'.repeat(32),RUN);hook.setProfile(Profiles.profileFor({...input,exeSha256:'12'.repeat(32)}),input);
  assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:true,stdcall:true});}
 /* a seed found by its program name: its keys are main's; a seed version the hash names could still differ, so it waits too */
 {const {hook}=rig(t),senren={engine:'KiriKiri',exe:'D:/g/SenrenBanka.exe'};hook.setProfile(Profiles.profileFor(senren),senren);
  assert.deepEqual(krkr(hook.bridgeProfile()),{settled:false,anyPackage:false,stdcall:false});
  hook.exeHashed('',RUN);assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:false,stdcall:false});}
});

test('a profile set for the previous game does not settle the next one',t=>{
 const {hook}=rig(t),input={engine:'kirikiri',exe:EXE};
 hook.exeHashed('12'.repeat(32),RUN);hook.setProfile(Profiles.profileFor({...input,exeSha256:'12'.repeat(32)}),input);assert.equal(hook.bridgeProfile().profileSettled,true);
 hook.target={...hook.target,pid:4343,started:'1234567890999'};
 assert.equal(hook.bridgeProfile().profileSettled,undefined);
 hook.target=null;assert.equal(hook.bridgeProfile().profileSettled,undefined);
});

/* HookBridge --self-test ProfileSelfTest runs the wait and the hand-over */
test('HookBridge: only a game with a KiriKiri package waits; it names the engine, and the message that settles the profile starts KrkrText',()=>{
 const hb=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8'),hook=fs.readFileSync(path.join(__dirname,'..','core','hook-native.cjs'),'utf8');
 /* a game that is not KiriKiri (no package by either rule) is skipped before the wait: it never depends on profileSettled */
 assert.match(hb,/string exe=BoundExe\(\);\s*\/\*[^*]*\*\/\s*if\(exe==""\|\|!KrkrPackage\(exe\)\)\{[^}]*return;\}[\s\S]{0,400}?if\(KrkrWaitForProfile\(bit,loader,args\)\)\{Emit\(new\{type="hookEnginePackage",engine="krkr"\}\);return;\}\s*\/\* draw\.krkrAnyPackage/,'package check, then the wait that names the engine, then the choice');
 assert.match(hook,/if\(m\.type==='hookEnginePackage'\)\{this\.learnEngine\(String\(m\.engine\|\|''\)\);return;\}/,'MeguLit learns the engine from it');
 assert.match(hb,/ProfileSettled=d!=null&&d\.TryGetValue\("profileSettled",out av\)&&true\.Equals\(av\);[^\n]*if\(ProfileSettled\)KrkrSettled\(\);/);
 assert.match(hb,/if\(ProfileSettled\|\|!KrkrWaitForProfile\("32"/,'self-test');
});

/* 2026-12-22 the hash step that fails (the exe cannot be read) is a result too: no seed or calibration can know the game by its hash, so
   the profile it was waiting for is settled as it is, and HookBridge gets the message that starts KrkrText */
test('the exe hash cannot be made: the waiting profile is settled with the advice, in one message',async t=>{
 const os=require('node:os'),root=fs.mkdtempSync(path.join(os.tmpdir(),'krkr-settled-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const {hook,sent}=rig(t),live=require('../services/self-check-live.cjs'),exe=path.join(root,'missing','game.exe'),input={engine:'kirikiri',exe,title:'x'};
 t.after(()=>live.stop());
 const early=Profiles.profileFor(input);assert.match(early.layers,/engine-uncalibrated/);
 const reader={root,gamePid:4242,gameBirth:'1234567890123',gal:{hooks:hook,setGameProfile:(p,i)=>hook.setProfile(p,i)},logVisibility(){}};
 hook.setProfile(early,input);assert.equal(hook.bridgeProfile().profileSettled,undefined,'before the hash step: waiting');
 live.start(reader,exe,early,input);
 await new Promise(r=>setTimeout(r,50));
 const settled=sent.filter(m=>m.profileSettled===true);
 assert.equal(settled.length,1,'one message settles it');
 assert.deepEqual(krkr(settled[0]),{settled:true,anyPackage:true,stdcall:true},'the advice, as no hash can change it');
});

/* a library row without an engine: the hook names the engine later (learnEngine) and the profile is made again; it keeps this run's
   hash result, so a profile that waits for the hash is not left waiting for one that never comes again */
test('learnEngine after the hash: the remade profile is settled (hash found, or hash failed)',t=>{
 const version=[...require('../core/profiles/seed.cjs').seeds().versions.keys()][0];
 /* the way a run gets there: the self-check binds the known hash, then the hook names the engine */
 {const os=require('node:os'),root=fs.mkdtempSync(path.join(os.tmpdir(),'krkr-learn-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const {hook}=rig(t),live=require('../services/self-check-live.cjs'),input={engine:'',exe:EXE,title:'x'};t.after(()=>live.stop());
  const reader={root,gamePid:4242,gameBirth:'1234567890123',gal:{hooks:hook,setGameProfile:(p,i)=>hook.setProfile(p,i)},logVisibility(){}};
  const s=live.start(reader,EXE,Profiles.profileFor(input),input,{key:'34'.repeat(32),skipFeed:true});
  hook.setProfile(Profiles.profileFor(live.inputOf(s)),input);hook.learnEngine('KiriKiri');
  assert.match(hook.profile.layers,/engine-uncalibrated/);assert.equal(hook.profile.exeSha256,'34'.repeat(32));
  assert.equal(hook.bridgeProfile().profileSettled,true,'settled after the engine is learned');}
 {const {hook}=rig(t),input={engine:'',exe:EXE,title:'x'};
  hook.setProfile(Profiles.profileFor(input),input);assert.equal(hook.profile.engine,'unknown');
  hook.exeHashed('12'.repeat(32),RUN);hook.learnEngine('KiriKiri');
  assert.match(hook.profile.layers,/engine-uncalibrated/);assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:true,stdcall:true});}
 {const {hook}=rig(t),input={engine:'',exe:EXE,title:'x'};
  hook.setProfile(Profiles.profileFor(input),input);hook.exeHashed(version,RUN);hook.learnEngine('KiriKiri');
  assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:false,stdcall:false},'the seed the hash names');}
 {const {hook}=rig(t),input={engine:'',exe:EXE,title:'x'};
  hook.setProfile(Profiles.profileFor(input),input);hook.exeHashed('',RUN);hook.learnEngine('KiriKiri');
  assert.match(hook.profile.layers,/engine-uncalibrated/);assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:true,stdcall:true},'hash failed');}
 /* a hash result of the previous game does not count */
 {const {hook}=rig(t),input={engine:'',exe:EXE,title:'x'};
  hook.setProfile(Profiles.profileFor(input),input);hook.exeHashed('',RUN);hook.target={...hook.target,pid:4343,started:'1234567890999'};
  hook.setProfile(Profiles.profileFor(input),input);hook.learnEngine('KiriKiri');assert.equal(hook.bridgeProfile().profileSettled,undefined);}
});

/* 2026-12-22 a library row without an engine, first launch: the self-check hashes the exe in the background while the hook names the
   engine (HookBridge's package check, hookEnginePackage -> learnEngine). Whichever comes first, the profile the bridge is settled with
   is KiriKiri's, with the advice for an uncalibrated game and the hash, and it is settled once: no remade profile drops what the other
   path learned (core/hook-native.cjs runInput). */
const KRKR={name:'krkr',id:'kirikiri',keys:p=>p.draw.krkrAnyPackage===true&&p.draw.krkrStdcall===true};
async function firstLaunch(t,order,e=KRKR){
 const os=require('node:os'),crypto=require('node:crypto'),root=fs.mkdtempSync(path.join(os.tmpdir(),'krkr-order-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'game','renamed.exe'),bytes=Buffer.from('MZ not a seeded program '+e.id+' '+order);fs.mkdirSync(path.dirname(exe));fs.writeFileSync(exe,bytes);
 const sha=crypto.createHash('sha256').update(bytes).digest('hex');
 const {hook,sent}=rig(t),live=require('../services/self-check-live.cjs'),input={engine:'',exe,title:'x',folder:path.dirname(exe)};t.after(()=>live.stop());
 const reader={root,gamePid:4242,gameBirth:'1234567890123',gal:{hooks:hook,setGameProfile:(p,i)=>hook.setProfile(p,i)},logVisibility(){}};
 /* services/reader.cjs applyGameProfile */
 const s=live.start(reader,exe,Profiles.profileFor(input),input,{skipFeed:true});hook.setProfile(Profiles.profileFor(live.inputOf(s)),input);
 assert.equal(hook.profile.engine,'unknown');assert.equal(hook.profile.exeSha256,'','the hash is still being made');
 const hashed=async()=>{for(let i=0;i<200&&!s.key;i++)await new Promise(r=>setTimeout(r,10));assert.equal(s.key,sha);};
 if(order==='engine first'){hook.learnEngine(e.name);assert.equal(hook.bridgeProfile().profileSettled,undefined,'engine known, hash not yet');await hashed();}
 else{await hashed();assert.equal(hook.bridgeProfile().profileSettled,undefined,'hash known, engine not yet');hook.learnEngine(e.name);}
 const p=hook.profile;
 assert.equal(p.engine,e.id);assert.match(p.layers,/engine-uncalibrated/);assert.equal(p.exeSha256,sha);
 assert.ok(e.keys(p),'the advice for an uncalibrated '+e.id+' game');
 const settled=sent.filter(m=>m.profileSettled===true);
 assert.equal(settled.length,1,'settled once');
 assert.deepEqual(settled[0],{type:'profile',...hook.bridgeProfile()},'with this profile');
 assert.equal(s.profile.engine,e.id,'the self-check measures over the same profile (calibration base)');
}
test('library without an engine: engine named first, then the hash arrives',t=>firstLaunch(t,'engine first'));
test('library without an engine: the hash arrives first, then the engine is named',t=>firstLaunch(t,'hash first'));
/* the same for every engine with advice for an uncalibrated game: NScripter's is read by MeguLit itself, not chosen once by the bridge,
   but the hash arriving no longer takes the engine away from it either */
const NSCR={name:'nscripter',id:'nscripter',keys:p=>p.draw.nscripterBody===true&&p.draw.engineBody===true};
test('NScripter, library without an engine: engine named first, then the hash arrives',t=>firstLaunch(t,'engine first',NSCR));
test('NScripter, library without an engine: the hash arrives first, then the engine is named',t=>firstLaunch(t,'hash first',NSCR));

/* 2026-12-22 review of #2677: any order, any step that fails, the run's profile still settles. A fact belongs to the run (pid + start
   time) its producer saw: the bridge's run for the engine it names, the reader's run for the exe hash and the profile it sets. */
const RUN_B={pid:4343,hwnd:'2',name:'renamed.exe',started:'1234567890999'};
function readerFor(hook,root,run){return {root,gamePid:run.pid,gameBirth:run.started,gal:{hooks:hook,setGameProfile:(p,i,r)=>hook.setProfile(p,i,r)},logVisibility(){}};}
function exeIn(t,tag){const os=require('node:os'),crypto=require('node:crypto'),root=fs.mkdtempSync(path.join(os.tmpdir(),'krkr-run-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'game','renamed.exe'),bytes=Buffer.from('MZ not a seeded program '+tag);fs.mkdirSync(path.dirname(exe));fs.writeFileSync(exe,bytes);
 return {root,exe,sha:crypto.createHash('sha256').update(bytes).digest('hex')};}
const until=async(ok)=>{for(let i=0;i<300&&!ok();i++)await new Promise(r=>setTimeout(r,10));};
/* services/reader.cjs applyGameProfile, as it runs for a run */
function applyGameProfile(live,reader,exe,input){let profile=Profiles.profileFor(input);try{const s=live.start(reader,exe,profile,input,{skipFeed:true});if(s)profile=Profiles.profileFor(live.inputOf(s));}catch{}
 reader.gal.setGameProfile(profile,input,reader.gamePid+'|'+reader.gameBirth);}

test('review 1: the bridge names KiriKiri before the reader sets the new game\'s profile (the last game\'s still on): it settles',async t=>{
 const {hook,sent}=rig(t),live=require('../services/self-check-live.cjs');t.after(()=>live.stop());
 /* the last game of this MeguLit run: engine known, settled */
 hook.exeHashed('12'.repeat(32),'4242|1234567890123');hook.setProfile(Profiles.profileFor({engine:'kirikiri',exe:EXE,exeSha256:'12'.repeat(32)}),{engine:'kirikiri',exe:EXE});
 assert.equal(hook.bridgeProfile().profileSettled,true);
 /* the next game: the bridge for it starts and names the engine at once (hookEnginePackage -> learnEngine), before the reader's profile */
 const {root,exe,sha}=exeIn(t,'review 1');hook.target=RUN_B;hook.identity=RUN_B.pid+'|'+RUN_B.started;sent.length=0;
 hook.learnEngine('krkr');
 applyGameProfile(live,readerFor(hook,root,RUN_B),exe,{engine:'',exe,title:'x',folder:path.dirname(exe)});
 await until(()=>hook.profile.exeSha256===sha);
 assert.equal(hook.profile.engine,'kirikiri');assert.match(hook.profile.layers,/engine-uncalibrated/);assert.equal(hook.profile.exeSha256,sha);
 assert.equal(sent.filter(m=>m.profileSettled===true).length,1,'settled once');
});

test('review 2: the self-check fails to start (thrown and swallowed by the reader): the hash step still ends, the run settles',async t=>{
 const {hook,sent}=rig(t),live=require('../services/self-check-live.cjs');t.after(()=>live.stop());
 const {root,exe,sha}=exeIn(t,'review 2'),reader=readerFor(hook,root,{pid:4242,started:'1234567890123'}),input={engine:'kirikiri',exe,title:'x'};
 const boom=Object.defineProperty({...Profiles.profileFor(input)},'selfCheck',{get(){throw Error('self-check cannot start');}});
 assert.throws(()=>live.start(reader,exe,boom,input,{skipFeed:true}),/cannot start/);
 reader.gal.setGameProfile(Profiles.profileFor(input),input,'4242|1234567890123');
 await until(()=>sent.some(m=>m.profileSettled===true));
 assert.equal(sent.filter(m=>m.profileSettled===true).length,1,'the hash step ended: settled once');
 assert.equal(sha.length,64);
});

test('review 2b: the session is replaced before its hash returns: the hash is still this run\'s',async t=>{
 const {hook,sent}=rig(t),live=require('../services/self-check-live.cjs');t.after(()=>live.stop());
 const {root,exe}=exeIn(t,'review 2b'),reader=readerFor(hook,root,{pid:4242,started:'1234567890123'}),input={engine:'kirikiri',exe,title:'x'};
 live.start(reader,exe,Profiles.profileFor(input),input,{skipFeed:true});reader.gal.setGameProfile(Profiles.profileFor(input),input,'4242|1234567890123');
 live.stop();
 await until(()=>sent.some(m=>m.profileSettled===true));
 assert.equal(sent.filter(m=>m.profileSettled===true).length,1);
});

test('review 3: the hash and the profile come before the hook has bound the game window: they are the run\'s once it binds',async t=>{
 const {hook}=rig(t),live=require('../services/self-check-live.cjs');t.after(()=>live.stop());
 hook.target=null;
 const {root,exe,sha}=exeIn(t,'review 3'),reader=readerFor(hook,root,{pid:4242,started:'1234567890123'});
 applyGameProfile(live,reader,exe,{engine:'kirikiri',exe,title:'x'});
 await until(()=>hook.profile.exeSha256===sha);assert.equal(hook.profile.exeSha256,sha);
 assert.equal(hook.bridgeProfile().profileSettled,undefined,'no game window bound: nothing to settle');
 hook.target={pid:4242,hwnd:'1',name:'renamed.exe',started:'1234567890123'};
 assert.equal(hook.bridgeProfile().profileSettled,true,'bound: the run\'s facts and profile count');
 /* the previous run's facts never count for the next one */
 hook.target=RUN_B;assert.equal(hook.bridgeProfile().profileSettled,undefined);
});

/* 2026-12-26 the hooks every string of a program goes through (native/HookBridge.cs ProgramStringCopy) wait for profileMade: every bound
   game gets it, whatever is known of it */
test('every bound game is told that its profile is made: seeded, uncalibrated, engine unknown, no engine file, failed hash, no path',t=>{
 const seeded=[...require('../core/profiles/seed.cjs').seeds().versions.keys()][0],sha='12'.repeat(32);
 for(const [what,input,hash] of [['seeded',{engine:'kirikiri',exe:EXE},seeded],['uncalibrated',{engine:'renpy',exe:EXE},sha],['engine unknown',{engine:'',exe:EXE},sha],
  ['no engine file',{engine:'Unicorn',exe:EXE},sha],['failed hash',{engine:'',exe:EXE},''],['no path',{engine:'',exe:''},'']])
  for(const order of ['profile first','hash first']){
   const {hook,sent}=rig(t),profile=()=>hook.setProfile(Profiles.profileFor(input),input);
   if(order==='profile first'){profile();assert.equal(hook.bridgeProfile().profileMade,undefined,what+': waiting');hook.exeHashed(hash,RUN);}
   else{hook.exeHashed(hash,RUN);profile();}
   assert.equal(hook.bridgeProfile().profileMade,true,what+', '+order);assert.equal(sent.filter(m=>m.profileMade===true).length>0,true,what+', '+order+': sent');
  }
 /* the self-check's remake failed: the run still gets it */
 {const {hook}=rig(t),input={engine:'',exe:EXE};hook.reprofile=()=>true;hook.setProfile(Profiles.profileFor(input),input);hook.exeHashed(sha,RUN);assert.equal(hook.bridgeProfile().profileMade,true);}
});
