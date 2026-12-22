// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 HookBridge chooses the KiriKiri package rule (draw.krkrAnyPackage) and the stdcall hand-over (draw.krkrStdcall) once, when it
   loads MeguLitKrkr<bit>.dll, and keeps them for the game's life. The reader's first profile has no exe hash (it is hashed in the
   background on a first launch, services/self-check-live.cjs), so a game a seed knows only by that hash first looks uncalibrated and
   would have been held to the advice. The bridge now waits for a settled profile: set for this game, and, when it carries the advice,
   made with the exe hash (core/hook-native.cjs profileSettled). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const EXE='D:/g/renamed.exe';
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
 hook.exeHashed(version);assert.equal(hook.bridgeProfile().profileSettled,undefined,'the hash alone does not settle a profile made without it');
 const hashed=Profiles.profileFor({...input,exeSha256:version});assert.doesNotMatch(hashed.layers,/engine-uncalibrated/);
 hook.setProfile(hashed,input);
 assert.deepEqual(krkr(sent.at(-1)),{settled:true,anyPackage:false,stdcall:false},'the message that settles it carries main\'s choice');
});

test('a game no seed knows: settled with the advice once hashed; a seed found by name also waits for the hash step',t=>{
 {const {hook}=rig(t),input={engine:'kirikiri',exe:EXE};
  hook.exeHashed('12'.repeat(32));hook.setProfile(Profiles.profileFor({...input,exeSha256:'12'.repeat(32)}),input);
  assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:true,stdcall:true});}
 /* a seed found by its program name: its keys are main's; a seed version the hash names could still differ, so it waits too */
 {const {hook}=rig(t),senren={engine:'KiriKiri',exe:'D:/g/SenrenBanka.exe'};hook.setProfile(Profiles.profileFor(senren),senren);
  assert.deepEqual(krkr(hook.bridgeProfile()),{settled:false,anyPackage:false,stdcall:false});
  hook.exeHashed('');assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:false,stdcall:false});}
});

test('a profile set for the previous game does not settle the next one',t=>{
 const {hook}=rig(t),input={engine:'kirikiri',exe:EXE};
 hook.exeHashed('12'.repeat(32));hook.setProfile(Profiles.profileFor({...input,exeSha256:'12'.repeat(32)}),input);assert.equal(hook.bridgeProfile().profileSettled,true);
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
  hook.exeHashed('12'.repeat(32));hook.learnEngine('KiriKiri');
  assert.match(hook.profile.layers,/engine-uncalibrated/);assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:true,stdcall:true});}
 {const {hook}=rig(t),input={engine:'',exe:EXE,title:'x'};
  hook.setProfile(Profiles.profileFor(input),input);hook.exeHashed(version);hook.learnEngine('KiriKiri');
  assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:false,stdcall:false},'the seed the hash names');}
 {const {hook}=rig(t),input={engine:'',exe:EXE,title:'x'};
  hook.setProfile(Profiles.profileFor(input),input);hook.exeHashed('');hook.learnEngine('KiriKiri');
  assert.match(hook.profile.layers,/engine-uncalibrated/);assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:true,stdcall:true},'hash failed');}
 /* a hash result of the previous game does not count */
 {const {hook}=rig(t),input={engine:'',exe:EXE,title:'x'};
  hook.setProfile(Profiles.profileFor(input),input);hook.exeHashed('');hook.target={...hook.target,pid:4343,started:'1234567890999'};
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
const NSCR={name:'nscripter',id:'nscripter',keys:p=>p.draw.nscripterBody===true&&p.hide.drawsHidden===true};
test('NScripter, library without an engine: engine named first, then the hash arrives',t=>firstLaunch(t,'engine first',NSCR));
test('NScripter, library without an engine: the hash arrives first, then the engine is named',t=>firstLaunch(t,'hash first',NSCR));
