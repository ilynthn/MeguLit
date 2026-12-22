// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 a KiriKiri or NScripter game no seed knows runs with its engine file's `uncalibrated` advice (layer engine-uncalibrated:
   in-place display). The first play calibrates over that advice; once a later window passes, the record is verified (verifiedScript) and
   comes back as the verified-local layer. That calibration was measured over the advice, so the advice stays: before this, a game lost its
   in-place display the second time it was played. A record verified by a build before the advice has no base and ends the advice, as on
   main. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const Profiles=require('../core/profiles/index.cjs'),Domains=require('../core/profiles/domains.cjs'),auto=require('../core/auto-profile.cjs');
const {inputOf}=require('../services/self-check-live.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const HASH='ef'.repeat(32),SCRIPT='cd'.repeat(32),EXE='D:/g/NoSeed.exe';
const advice=engine=>Domains.leaves(Profiles.loadEngine(engine).uncalibrated);
const has=p=>p.layers.split('+').includes('engine-uncalibrated');
/* a hide calibration the self-check admits (core/auto-profile.cjs calibrationAdmission) */
const result={mode:'hide',settings:{calibrate:{positionSource:'engine',textBox:null,hideMethod:'hide'},page:{effectFrames:null},hide:{textEffectsRead:false}},
 score:{metrics:{dropRate:0,hideVisible:0,repeatRate:0,choiceMismatch:0,positionPx:2,pairRate:1},cost:0,lines:30}};
const session=(engine,stored)=>({key:HASH,exe:EXE,input:{engine,exe:EXE},script:SCRIPT,stored,profile:Profiles.profileFor({engine,exe:EXE}),shared:null});
const keys=(p,list)=>Object.fromEntries(list.map(k=>[k,Profiles.get(p,k,null)]));

for(const engine of ['kirikiri','nscripter'])test(engine+': the in-place display of a game no seed knows survives its calibration and its verification',()=>{
 const first=Profiles.profileFor({engine,exe:EXE});assert.ok(has(first),first.layers);
 const list=advice(engine),on=keys(first,list);for(const k of list)assert.deepEqual(on[k],Profiles.get(Profiles.loadEngine(engine).uncalibrated,k,null),k);
 /* the first play records its calibration over the advice (services/self-check-live.cjs windowDone) */
 const rec=auto.record({key:HASH,engine,exe:EXE,version:'x',source:'calibration',result,base:'engine-uncalibrated'});
 assert.equal(auto.diagnostic(rec).profile.base,undefined,'the upload block does not carry it');
 const calibrated=Profiles.profileFor(inputOf(session(engine,rec)));
 assert.equal(calibrated.layers,'core+engine+engine-uncalibrated+auto');assert.deepEqual(keys(calibrated,list),on);
 /* a later window passed: the record is verified and comes back as verified-local, still over the advice */
 const verified=Profiles.profileFor(inputOf(session(engine,{...rec,verifiedScript:SCRIPT})));
 assert.equal(verified.layers,'core+engine+engine-uncalibrated+verified-local');assert.deepEqual(keys(verified,list),on);
 assert.equal(verified.calibrate.hideMethod,'hide');
 /* a cold test that passed is verified too (services/cold-test.cjs reportResult) */
 const cold=Profiles.profileFor(inputOf(session(engine,{...rec,source:'cold',cold:{verdict:'pass',measured:['pairRate']}})));
 assert.equal(cold.layers,'core+engine+engine-uncalibrated+verified-local');assert.deepEqual(keys(cold,list),on);
});

for(const engine of ['kirikiri','nscripter'])test(engine+': a calibration verified before the advice existed (no base) runs exactly as on main',()=>{
 const {base,...old}=auto.record({key:HASH,engine,exe:EXE,version:'1.4.45',source:'calibration',result});assert.equal(base,undefined);
 const s=session(engine,{...old,verifiedScript:SCRIPT}),p=Profiles.profileFor(inputOf(s));
 assert.equal(has(p),false,p.layers);
 /* main: the same input with an engine file that has no advice */
 const main=seededFor(engine,inputOf(s));
 for(const k of Object.keys(require('../core/profiles/defaults.cjs')))assert.deepEqual(p[k],main[k],k);
 assert.equal(p.layers,main.layers);
});

test('a record that is not verified yet, a relay diff, or a seed still decide as before',()=>{
 const list=advice('kirikiri'),rec=auto.record({key:HASH,engine:'kirikiri',exe:EXE,source:'calibration',result,base:'engine-uncalibrated'});
 /* the base mark speaks only for this PC's verified calibration: a relay diff still ends the advice */
 for(const field of ['sharedGame','shared','officialGame','official'])
  assert.equal(has(Profiles.profileFor({engine:'kirikiri',exe:EXE,[field]:{page:{holdMs:5}},verifiedLocal:rec.settings,verifiedLocalBase:'engine-uncalibrated'})),false,field);
 /* the mark names the layer the run stood on: an uncalibrated game's profile has it, a seeded game's has not */
 assert.equal(auto.baseOf(Profiles.profileFor({engine:'kirikiri',exe:EXE})),'engine-uncalibrated');
 assert.equal(auto.baseOf(seededFor('kirikiri',{exe:EXE})),'');
 assert.equal(auto.record({key:HASH,result,base:''}).base,undefined);
 assert.equal(auto.record({key:HASH,result,base:'something'}).base,undefined,'only the one mark is written');
 for(const k of list)assert.deepEqual(Profiles.get(Profiles.profileFor(inputOf(session('kirikiri',rec))),k,null),Profiles.get(Profiles.loadEngine('kirikiri').uncalibrated,k,null),k);
});

/* the live service writes the mark from the profile the measured run stood on */
test('self-check-live: the first-play calibration of a game no seed knows is stored with its base',async()=>{
 const he=fs.readFileSync(path.join(__dirname,'helpers','selfcheck-replay','incr9-hook-events.log'),'utf8');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TMP||os.tmpdir(),'uncal-cal-'));
 const live=require('../services/self-check-live.cjs');
 try{
  for(const [engine,expect] of [['kirikiri','engine-uncalibrated'],[null,undefined]]){
   const exe=path.join(root,engine||'seeded','game_x.exe');fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ-'+engine);
   const key=await auto.exeKey(root,exe);
   const gal={setGameProfile(){},textEffectsHold:null,textEffects(on){this.textEffectsHold=on?{}:null;},hooks:{pageMode:{engine:'krkr'},trace(){}}};
   const reader={root,gal,gameExe:exe,logVisibility(){}};
   /* null: the same run on a profile without the advice (a seeded game) */
   const input={exe,engine:engine||'kirikiri'},profile=engine?Profiles.profileFor(input):seededFor('kirikiri',input);
   assert.equal(has(profile),!!engine);
   live.start(reader,exe,profile,input,{key,skipFeed:true});
   for(const l of he.split('\n'))if(l>='2026-11-20T22:51:03'&&l<'2026-11-20T22:53:42')live.feedTrace(l);
   live.stop();
   const stored=auto.load(root,key);assert.ok(stored,'calibration stored');assert.equal(stored.base,expect);
  }
 }finally{live.stop();fs.rmSync(root,{recursive:true,force:true});}
});
