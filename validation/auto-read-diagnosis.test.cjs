// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 read mode is the player's own switch: an automatic judgement only records its diagnosis and shows the hint (AGENTS.md).
   The first-play calibration of a game stores "read" when no hide combination is over the line (core/auto-profile.cjs calibrate), and
   the players' agreed diff says "read" when most of them failed. Both were laid on the game's profile as settings; once a later window
   passed, this PC's record came back as the verified-local layer, which ends the engine file's advice for an uncalibrated game: a
   TyranoScript game calibrated "read" on its first play showed its own text only from the third play on, and stayed there. Such a verdict
   is a diagnosis now: stored with its reason, shown as the hint, no layer. A record already on disk is read the same way and its file is
   left as it is. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const Profiles=require('../core/profiles/index.cjs'),auto=require('../core/auto-profile.cjs');
const live=require('../services/self-check-live.cjs');
const HASH='ef'.repeat(32),SCRIPT='cd'.repeat(32),EXE='D:/g/NoSeed.exe';
/* what calibrate() stores when nothing could be confirmed (the record of the 12-22 live test, a TyranoScript game) */
const READ={mode:'read',reason:'同一句被画了不止一次（复读）；观测不足：隐藏检测、配对测量',
 settings:{calibrate:{positionSource:null,textBox:{x:255,y:587,w:27,h:34,client:[1280,720]},hideMethod:'read'},page:{effectFrames:null},hide:{textEffectsRead:true}},
 score:{metrics:{hideVisible:null,dropRate:null,repeatRate:null,choiceMismatch:0,positionPx:null,pairRate:null},cost:0,lines:20}};
const session=(engine,stored,shared=null)=>({key:HASH,exe:EXE,input:{engine,exe:EXE},script:SCRIPT,stored,profile:Profiles.profileFor({engine,exe:EXE}),shared});
const settings=p=>Object.fromEntries(Object.keys(require('../core/profiles/defaults.cjs')).map(k=>[k,p[k]]));

for(const engine of ['tyrano','rpgmaker','kirikiri'])test(engine+': a game whose first-play calibration said "read" keeps its in-place display, play after play',()=>{
 const first=Profiles.profileFor({engine,exe:EXE});assert.equal(first.layers,'core+engine+engine-uncalibrated');
 /* the stored record. A record of a build before the base mark has none; one of this build has it */
 for(const base of ['','engine-uncalibrated']){
  const rec=auto.record({key:HASH,engine,exe:EXE,version:'1.4.46',source:'calibration',result:READ,base});
  /* a later play: a window passed meanwhile and the record was marked verified */
  const s=session(engine,{...rec,verifiedScript:SCRIPT}),third=Profiles.profileFor(live.inputOf(s));
  assert.equal(third.layers,first.layers,'a later play, base='+(base||'none'));assert.deepEqual(settings(third),settings(first));
  assert.equal(third.hide.textEffectsRead,false);assert.equal(third.calibrate.hideMethod,first.calibrate.hideMethod);
  /* the second play, before any window passed */
  const second=Profiles.profileFor(live.inputOf(session(engine,rec)));
  assert.equal(second.layers,first.layers,'second play, base='+(base||'none'));assert.deepEqual(settings(second),settings(first));
  /* the diagnosis and its reason still reach the hint */
  assert.deepEqual([live.choose(s).from,live.choose(s).mode,live.choose(s).reason],['local','read',READ.reason]);
 }
});

test('the players\' agreed "read" verdict is a hint too; the maintainer\'s signed diff is still laid on',()=>{
 const engine='tyrano',first=Profiles.profileFor({engine,exe:EXE});
 const doc=source=>({source,mode:'read',settings:READ.settings,rev:3});
 const shared=source=>({source,mode:'read',settings:READ.settings,version:doc(source),game:null,exact:true,match:'exe'});
 const agreed=session(engine,null,shared('auto')),p=Profiles.profileFor(live.inputOf(agreed));
 assert.equal(p.layers,first.layers);assert.deepEqual(settings(p),settings(first));
 assert.deepEqual([live.choose(agreed).from,live.choose(agreed).mode],['shared','read']);assert.ok(live.choose(agreed).reason);
 const official=Profiles.profileFor(live.inputOf(session(engine,null,shared('official'))));
 assert.equal(official.layers,'core+engine+official');assert.equal(official.hide.textEffectsRead,true);
});

test('a hide calibration and a gate step-down are laid on as before',()=>{
 const engine='kirikiri';
 const hide={mode:'hide',settings:{calibrate:{positionSource:'engine',textBox:null,hideMethod:'hide'},page:{effectFrames:null},hide:{textEffectsRead:false}},
  score:{metrics:{dropRate:0,hideVisible:0,repeatRate:0,choiceMismatch:0,positionPx:2,pairRate:1},cost:0,lines:30}};
 const rec=auto.record({key:HASH,engine,exe:EXE,source:'calibration',result:hide,base:'engine-uncalibrated'});
 assert.equal(Profiles.profileFor(live.inputOf(session(engine,rec))).layers,'core+engine+engine-uncalibrated+auto');
 assert.equal(Profiles.profileFor(live.inputOf(session(engine,{...rec,verifiedScript:SCRIPT}))).layers,'core+engine+engine-uncalibrated+verified-local');
 const gate=auto.stepDown(rec,{key:HASH,engine,exe:EXE,version:'x',trip:{window:2,over:['dropRate'],metrics:{dropRate:.3},reason:'丢句'}});
 const g=session(engine,gate),p=Profiles.profileFor(live.inputOf(g));
 assert.equal(p.layers,'core+engine+engine-uncalibrated+stepdown');assert.equal(p.calibrate.positionSource,'engine');
 assert.deepEqual([live.choose(g).from,live.choose(g).mode],['local-gate','read']);
});

/* the live service: the calibration that finds no hide combination, then the next plays of the same game */
test('self-check-live: a "read" calibration is stored with its reason and shown as the hint; the game runs with the layers it had',async()=>{
 const he=fs.readFileSync(path.join(__dirname,'helpers','selfcheck-replay','incr9-hook-events.log'),'utf8');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TMP||os.tmpdir(),'auto-read-'));
 try{
  const exe=path.join(root,'g','game_x.exe');fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ-read');
  const key=await auto.exeKey(root,exe),input={exe,engine:'kirikiri'},first=Profiles.profileFor(input);
  assert.equal(first.layers,'core+engine+engine-uncalibrated');
  const play=()=>{const seen={hints:[],profiles:[]};
   const gal={textEffectsHold:null,setGameProfile(p){seen.profiles.push(p);},/* core/gal-native.cjs textEffects: the hint, once */readHint:null,textEffects(on,why){if(!on||this.readHint)return;this.readHint={why:String(why||'')};seen.hints.push(this.readHint.why);},hooks:{pageMode:{engine:'krkr'},trace(){}}};
   const s=live.start({root,gal,gameExe:exe,logVisibility(){}},exe,Profiles.profileFor(input),input,{key,skipFeed:true});
   return {seen,s};};
  /* first play: every hide combination of the recorded window is over a line */
  const a=play();for(const l of he.split('\n'))if(l>='2026-11-20T22:51:03'&&l<'2026-11-20T22:53:42')live.feedTrace(l);
  const stored=auto.load(root,key);assert.equal(stored?.source,'calibration');assert.equal(stored.mode,'read');assert.ok(stored.reason,'the diagnosis has its reason');
  assert.ok(a.seen.hints.includes(stored.reason),'the hint is shown with the reason');
  const ran=a.seen.profiles.at(-1);assert.equal(ran.layers,first.layers);assert.deepEqual(settings(ran),settings(first));
  live.stop();
  /* a build before this one marked such a record verified once a later window passed */
  const file=path.join(auto.dir(root),fs.readdirSync(auto.dir(root)).find(n=>n.startsWith(key)));
  const {base:_,...old}=stored;fs.writeFileSync(file,JSON.stringify({...old,verifiedScript:SCRIPT},null,2));const bytes=fs.readFileSync(file,'utf8');
  /* next play, with that record on disk */
  const b=play();b.s.script=SCRIPT;const p=Profiles.profileFor(live.inputOf(b.s));
  assert.equal(p.layers,first.layers);assert.deepEqual(settings(p),settings(first));
  assert.deepEqual(b.seen.hints,[stored.reason],'the hint again, from the stored diagnosis');
  assert.equal(fs.readFileSync(file,'utf8'),bytes,'the record on disk is left as it is');
 }finally{live.stop();fs.rmSync(root,{recursive:true,force:true});}
});
