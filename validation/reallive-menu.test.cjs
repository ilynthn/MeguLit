// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {GalNative}=require('../core/gal-native.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const rows=require('../core/engine-text-rows.cjs');
const scenes=require('../services/sentence-scenes.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'reallive-menu-'));
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const edition={engine:'reallive',exeSha256:require('../The Seed/reallive/tomoyo-after-it-s-a-wonderful-life/game.json').builds[0]};
const body='「おはよう」',page='9888888884878fb6',menu='5312523012535352',popup='88888888a4878fb6';
const report={hookThreads:[]},click={type:'readerInput',complete:true};
const flush=()=>new Promise(done=>setImmediate(done));
async function session({enabled=true,frames=[],picture=false,rowsOn=true}={}){
 let profile=profileFor({...edition,user:{draw:{sourceHide:3},page:{probeDialogRecovery:enabled}}});
 if(!rowsOn)profile={...profile,draw:{...profile.draw,engineTable:null}};
 let now=10000;
 const calls=[],events=[];
 const gal=Object.assign(Object.create(GalNative.prototype),{send(){},artScan(){},
  sceneProbe:async()=>{calls.push('probe');return {topHash:page};},
  sceneFrame:async()=>{calls.push('frame');return {topHash:await frames.shift(),jpeg:'jpeg',score:1};}});
 const reader={gal,root,gameId:'story',sentenceScene:picture?{gameId:'story',topHash:page,jpeg:'jpeg'}:undefined};
 const emit=m=>{gal.visualEvent(m);events.push(m);if(m.hookSource||m.type==='hookDialog'&&m.visible)scenes.remember(reader);};
 const h=gal.hooks=new HookNative({},emit);h.now=()=>now;h.profile=profile;h.hidingWanted=true;h.trace=()=>{};
 emit({gameProfile:profile});
 const name=text=>rows.receive(h,'ToMe_ENGINE_TEXT engine=reallive ev='+(text?'text role=name id=rl0 x=53 y=442 size=25 canvas=800x600 hidden=1 text='+text:'gone id=rl0'));
 const dialog=(visible,reason)=>{h.dialogState(visible);emit({type:'hookDialog',engine:'reallive',visible,reason});};
 const names=()=>Object.values(h.state.hookGlyphExtras||{}).filter(m=>m.kind==='n').map(m=>m.text);
 const open=async reason=>{name();dialog(false,reason);await scenes.remember(reader,{hidden:true},0);};
 const reportAfter=async ms=>{now+=ms;emit(report);await flush();};
 const back=async(input=click)=>{emit(input);await reportAfter(2022);};
 name('先輩');h.notify({hookActive:true,hookSource:body,hookSequence:7});await flush();
 return {h,gal,emit,calls,events,name,names,dialog,open,back,reportAfter,reader};
}

test('a measured RealLive menu which drops the name can restore the original line and its name only on a confirmed return',async()=>{
 const {h,gal,calls,events,emit,open,back,names,dialog,reader}=await session({frames:[menu,popup,page]});
 assert.deepEqual(names(),['先輩']);
 await open();assert.deepEqual(names(),[]);
 emit(report);await flush();
 await back();assert.equal(h.engineDialog,false,'the popup is two bits away and is not a return');
 await back({type:'sceneBack'});
 assert.equal(gal.visualPaused,false);assert.equal(h.engineDialog,true);
 assert.deepEqual(names(),['先輩']);
 assert.deepEqual(calls,['probe','frame','frame','frame']);
 assert.equal(reader.sentenceScene,undefined,'the menu is not a clean sentence picture');
 assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false,true]);
 assert.deepEqual(events.filter(m=>m.hookSource).map(m=>m.hookSource),[body]);
 assert.equal(h.state.hookSequence,7);
 dialog(true);assert.deepEqual(names(),[],'the next native page can be narration');
 clearTimeout(gal.artScanTimer);
});

test('a load repaint, log, skip, missing reference or a different line never replays the previous sentence',async()=>{
 for(const stop of ['name','log','skip','unbind','line','page','choices','flat','disabled','layout','saved']){
  const s=await session({frames:[stop==='flat'?page:menu,page],enabled:stop!=='disabled',rowsOn:stop!=='layout',picture:stop==='saved'});
  await s.open(stop==='log'?'backlog':undefined);
  if(stop==='name')s.name('後輩');
  if(stop==='skip')s.emit({type:'readerInput',skipHeld:true});
  if(stop==='unbind')s.emit({bound:false});
  if(stop==='line')s.h.notify({hookActive:true,hookSource:'次の台詞',hookSequence:8});
  if(stop==='page')s.emit({type:'hookCharRects',engine:'reallive',line:8,typing:true});
  if(stop==='choices')s.emit({hookChoices:{items:[{text:'戻る'}]}});
  await s.back();
  assert.ok(!s.events.some(m=>m.type==='hookDialog'&&m.visible),stop);
  assert.deepEqual(s.names(),stop==='name'?['後輩']:[],stop);
  if(['disabled','layout','saved'].includes(stop))assert.ok(!s.calls.includes('probe'));
  clearTimeout(s.gal.artScanTimer);
 }
});
test('only measured menu entries can retire the dialogue without waiting for a blink',async()=>{
 for(const enabled of [true,false]){
  const s=await session({enabled});
  s.dialog(false);
  assert.equal(!!s.events.find(m=>m.type==='hookDialog').settled,enabled);
  clearTimeout(s.gal.artScanTimer);
 }
});
test('a native backlog open and close never stands in for the following save-menu return',async()=>{
 const s=await session({frames:[page,menu,page]});
 await s.open('backlog');await s.back();
 assert.equal(s.h.engineDialog,false);
 s.name('先輩');s.dialog(true,'backlog');
 s.reader.sentenceSceneState.at=0;
 await s.open();await s.back();
 assert.deepEqual(s.names(),['先輩']);
 assert.deepEqual(s.events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false,true,false,true]);
 clearTimeout(s.gal.artScanTimer);
});

test('a late matching frame cannot overwrite a freshly loaded speaker or a different binding',async()=>{
 for(const action of ['load','unbind','skip','close']){
  let resolve;
  const s=await session({frames:[menu,new Promise(r=>resolve=r)]});
  await s.open();
  await s.back();
  if(action==='load')s.name('後輩');
  if(action==='unbind')s.emit({bound:false});
  if(action==='skip')s.emit({type:'readerInput',skipHeld:true});
  if(action==='close')s.dialog(true);
  resolve(page);await flush();
  assert.ok(!s.events.some(m=>m.reason==='scene-return'),action);
  assert.deepEqual(s.names(),action==='load'?['後輩']:[]);
  clearTimeout(s.gal.artScanTimer);
 }
});

test('a save-slot repaint does not spend the one return frame on the transition',async()=>{
 const s=await session({frames:[menu,page]});
 await s.open();s.emit(click);
 await s.reportAfter(17);await s.reportAfter(783);
 assert.deepEqual(s.calls,['probe','frame']);
 assert.equal(s.h.engineDialog,false);
 await s.reportAfter(1222);await s.reportAfter(2010);
 assert.deepEqual(s.calls,['probe','frame','frame']);
 assert.deepEqual(s.names(),['先輩']);
 assert.equal(s.h.engineDialog,true);
 assert.equal(s.events.filter(m=>m.hookSource).length,1);
 clearTimeout(s.gal.artScanTimer);
});

test('each confirmed menu on the same line requires its own away evidence and a fresh input',async()=>{
 const s=await session({frames:[menu,page,menu,page]});
 await s.open();await s.back();
 assert.deepEqual(s.names(),['先輩']);
 s.reader.sentenceSceneState.at=0;
 await s.open();await s.reportAfter(2100);
 assert.deepEqual(s.names(),[]);
 assert.equal(s.h.engineDialog,false);
 await s.back({type:'sceneBack'});
 assert.deepEqual(s.names(),['先輩']);
 assert.deepEqual(s.calls,['probe','frame','frame','frame','frame']);
 assert.equal(s.events.filter(m=>m.hookSource).length,1);
 assert.deepEqual(s.events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false,true,false,true]);
 clearTimeout(s.gal.artScanTimer);
});

test('a second input restarts settling but a nonmatching sample never retries',async()=>{
 const s=await session({frames:[menu,popup,page]});
 await s.open();s.emit(click);await s.reportAfter(800);
 s.emit({type:'sceneBack'});await s.reportAfter(800);
 assert.deepEqual(s.calls,['probe','frame']);
 await s.reportAfter(1222);await s.reportAfter(2010);
 assert.deepEqual(s.calls,['probe','frame','frame']);
 assert.equal(s.h.engineDialog,false);
 clearTimeout(s.gal.artScanTimer);
});