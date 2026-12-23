// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 (review of #2686) a game this PC calibrated on its first play (record source calibration, layer auto) keeps running over
   the engine-uncalibrated layer, so after an update it also gets the keys of core/profiles/uncalibrated.cjs, which the calibration was
   not measured with. A record the last build left must go on as it did: hidden by the one method it settled on, not by a second one as
   well, and every line shown. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),auto=require('../core/auto-profile.cjs'),{HookNative}=require('../core/hook-native.cjs');
const {inputOf}=require('../services/self-check-live.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs'),{replay}=require('./helpers/hook-replay.cjs');
const HASH='ab'.repeat(32),EXE='D:/g/NoSeed.exe',NEW=['webMarkStays','webRehide'];
const LINES=['朝の光が窓から差し込んでいる。','「……もう起きる時間よ」','私はゆっくりと体を起こした。'];
const score={metrics:{dropRate:0,hideVisible:0,repeatRate:0,choiceMismatch:0,positionPx:2,pairRate:1},cost:0,lines:30};
/* what the last build wrote: no base for an engine without an advice block */
const record=(engine,hideMethod)=>{const {base,...old}=auto.record({key:HASH,engine,exe:EXE,version:'1.4.46',source:'calibration',result:{mode:'hide',score,
 settings:{calibrate:{positionSource:'engine',textBox:null,hideMethod},page:{effectFrames:null},hide:{textEffectsRead:false}}}});return old;};
const session=(engine,stored)=>({key:HASH,exe:EXE,input:{engine,exe:EXE},script:'',stored,profile:Profiles.profileFor({engine,exe:EXE}),shared:null});
const shown=(profile,messages)=>replay(messages.map((m,i)=>({m,t:1000+i*900})),{profile,name:'NoSeed.exe'}).events.filter(e=>e&&typeof e.hookSource==='string'&&e.hookSource).map(e=>e.hookSource);
const thread=embeddable=>({type:'hookThreads',hookThreads:[{id:'1:0:0',name:'stream',selected:true,embeddable}]});
const line=(text,glyphWatch)=>({type:'hookSource',sourceName:'stream',origin:'live',text,glyphWatch});
const without=(o,keys)=>Object.fromEntries(Object.entries(o).filter(([k])=>!keys.includes(k)));

for(const engine of ['siglus','bgi','catsystem2','yuris','artemis'])for(const method of ['hide','glyph'])test(engine+', calibrated to hide by '+method+' before the update: hidden the same one way, every line shown',()=>{
 const input=inputOf(session(engine,record(engine,method))),p=Profiles.profileFor(input);
 /* the same record on the last build, where an engine without an advice block had no such layer */
 const before=seededFor(engine,input);
 assert.match(p.layers,/\+engine-uncalibrated\+auto$/);assert.equal(p.source.drawnOnly,true);
 assert.deepEqual(p.calibrate,before.calibrate,'the calibrated method stands');assert.equal(p.calibrate.hideMethod,method);
 if(!Profiles.loadEngine(engine).uncalibrated){
  assert.deepEqual(without(p.hide,NEW),without(before.hide,NEW),'no other way of hiding is switched on');
  const bridge=q=>without(HookNative.prototype.bridgeProfile.call({profile:q}),['firstSentence']);
  assert.deepEqual(bridge(p),bridge(before),'the bridge is told the same');
 }
 assert.deepEqual(shown(p,[thread(true),...LINES.map(t=>line(t,true))]),LINES,'a stream that writes back');
 assert.deepEqual(shown(p,[thread(false),...LINES.map(t=>line(t,false))]),LINES,'a read-only stream with no layer watching');
 const drawn=(text,i)=>[{type:'hookGlyphDots',state:'line',seq:i+1,text},line(text,true),{type:'hookGlyphDots',state:'dots',seq:i+1,path:'text',dots:[...text].map((ch,k)=>({i:k,ch,h:28,b:24,a:28,x:0,y:0,s:0,k:'b'}))}];
 assert.deepEqual(shown(p,[thread(false),...LINES.flatMap(drawn)]),LINES,'a read-only stream the font layer blanks');
});
