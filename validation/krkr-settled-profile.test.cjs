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
 const hashed=Profiles.profileFor({...input,exeSha256:version});assert.doesNotMatch(hashed.layers,/engine-uncalibrated/);
 hook.setProfile(hashed,input);
 assert.deepEqual(krkr(sent.at(-1)),{settled:true,anyPackage:false,stdcall:false},'the message that settles it carries main\'s choice');
});

test('a game no seed knows: settled with the advice once hashed; a seeded game is settled at once',t=>{
 const {hook}=rig(t),input={engine:'kirikiri',exe:EXE};
 hook.setProfile(Profiles.profileFor({...input,exeSha256:'12'.repeat(32)}),input);
 assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:true,stdcall:true});
 /* a seed found by its program name: no advice, nothing the hash could change */
 const senren={engine:'KiriKiri',exe:'D:/g/SenrenBanka.exe'};hook.setProfile(Profiles.profileFor(senren),senren);
 assert.deepEqual(krkr(hook.bridgeProfile()),{settled:true,anyPackage:false,stdcall:false});
});

test('a profile set for the previous game does not settle the next one',t=>{
 const {hook}=rig(t),input={engine:'kirikiri',exe:EXE};
 hook.setProfile(Profiles.profileFor({...input,exeSha256:'12'.repeat(32)}),input);assert.equal(hook.bridgeProfile().profileSettled,true);
 hook.target={...hook.target,pid:4343,started:'1234567890999'};
 assert.equal(hook.bridgeProfile().profileSettled,undefined);
 hook.target=null;assert.equal(hook.bridgeProfile().profileSettled,undefined);
});

/* HookBridge --self-test ProfileSelfTest runs the wait and the hand-over */
test('HookBridge: KrkrText waits for a settled profile, and the profile message that settles it starts it',()=>{
 const hb=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
 assert.match(hb,/string exe=BoundExe\(\);\s*if\(KrkrWaitForProfile\(bit,loader,args\)\)return;\s*\/\* draw\.krkrAnyPackage/,'the choice is made after the wait');
 assert.match(hb,/ProfileSettled=d!=null&&d\.TryGetValue\("profileSettled",out av\)&&true\.Equals\(av\);[^\n]*if\(ProfileSettled\)KrkrSettled\(\);/);
 assert.match(hb,/if\(ProfileSettled\|\|!KrkrWaitForProfile\("32"/,'self-test');
});
