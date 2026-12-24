// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const scenes=require('../services/sentence-scenes.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bgi-scene-'));
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const {GalNative}=require('../core/gal-native.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {profileFor}=require('../core/profiles/index.cjs');

const edition={engine:'bgi',exeSha256:require('../The Seed/bgi/subahibi/game.json').builds[0]};
const current='雨が降り出した。';
// TopHashOf for a dialogue, the backlog, a highlighted entry and BACK.
const page='8e8e0f0f07060e0e',log='757579675d2c320e',hover='757579675d2c330f',back='8d0d0f0f0f0e0e0e';
const input={type:'readerInput',complete:true,skipHeld:false};
const threads={type:'hook',hookThreads:[{name:'EmbedBGI',selected:true}]};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function session(opts={},frames=[log,back],body=current){
 const recent=['夜が明けた。','外に出かけた。',body];
 const profile=profileFor({...edition,user:{page:{sceneAspectReturn:true,sideBacklog:true,...opts}}});
 const sent=[],events=[],asks=[];let sampled=false;
 const gal=Object.assign(Object.create(GalNative.prototype),{
  send:m=>sent.push(m),artScan:()=>{},sceneProbe:async()=>{asks.push('probe');return {topHash:page};},
  sceneFrame:async()=>{asks.push('frame');if(sampled)return null;sampled=true;const topHash=await frames.shift();return topHash?{topHash,score:1,jpeg:'test'}:null;}
 });
 const reader={root,gal,gameId:'story'};
 const emit=m=>{if(m.type==='readerInput'||m.type==='sceneBack'||m.type==='hookDialog')sampled=false;events.push(m);gal.visualEvent(m);
  if(m.hookActive&&m.hookSource||m.type==='hookDialog'&&m.visible)scenes.remember(reader);
 };
 const h=gal.hooks=new HookNative({},emit);
 h.profile=profile;h.trace=()=>{};h.dialogueHook='EmbedBGI';
 h.hookRecent=recent.map(text=>({key:HookNative.flat(text)}));
 emit({gameProfile:profile});
 const line=()=>h.notify({hookActive:true,hookSource:body,hookSequence:3});
 const open=async()=>{
  // The short history sends its reverse pass as the role-0 thread sample.
  h.state.hookThreads=[{name:'EmbedBGI',id:'100:0:1',selected:true},
   {name:'EmbedBGI',id:'100:0:0',sample:'　'+[...recent].reverse().join('　')}];
  h.auxPage({type:'hookAuxText',sourceName:'EmbedBGI',role:0,text:'　'+recent.join('　')});
  if(gal.backlogObserver&&h.pastScreen?.hidden)await scenes.remember(reader,{hidden:true},0);
 };
 return {gal,h,sent,events,asks,emit,line,open,profile,reader};
}

test('a confirmed scene return retires the missing marker from before the settings page',()=>{
 const {Reader}=require('../services/reader.cjs');
 const {Immersion}=require('../core/immersion.cjs');
 for(const enabled of [false,true]){
  const {gal,emit}=session({sceneAspectReturn:enabled,probeDialogRecovery:!enabled});
  let now=10000;
  const changes=[],im=new Immersion(m=>changes.push(m.dialogVisible),()=>now);
  const config={immersion:true,dialogDetection:'marker'};
  const reader=Object.assign(Object.create(Reader.prototype),{
   root,gal,immersion:im,active:()=>true,logVisibility(){},emit(){},
   runtime:{config:()=>config,services:()=>({gameEvent:async()=>{}})}
  });
  const feed=m=>{emit(m);reader.event(m);};
  const step=ms=>{now+=ms;im.tick();};
  const lost=()=>{
   feed({type:'markerPresence',present:true});
   im.input();
   feed({type:'markerPresence',present:false});
   step(605);
  };
  im.configure(config);im.source(current);step(800);
  lost();
  assert.deepEqual(changes,[false]);
  step(1002);feed({type:'dialogScene',visible:false,box:false});
  step(7404);feed({type:'dialogScene',visible:true,box:false});
  step(85);step(9000);
  assert.deepEqual(changes,enabled?[false,true]:[false,true,false]);
  if(enabled){
   lost();
   assert.deepEqual(changes,[false,true,false],'a fresh marker loss must still hide the line');
  }
  clearTimeout(gal.artScanTimer);
 }
});

test('a hidden menu alone arms native recovery, skip and normal play leave the original budget intact',()=>{
 const {gal,sent,emit,profile}=session();
 assert.equal(profile.source.ocrScenePages,true);
 const permissions=()=>sent.filter(m=>m.type==='captureProfile').map(m=>m.recovery);
 assert.deepEqual(permissions(),[false]);
 emit({type:'dialogScene',visible:false,box:false});
 assert.deepEqual(permissions(),[false,true]);
 assert.deepEqual(sent.find(m=>m.type==='visualActivity'),{type:'visualActivity',paused:true,skip:false,pictureScene:true,readScene:true});
 emit({type:'readerInput',skipHeld:true});
 assert.deepEqual(permissions(),[false,true,false]);
 assert.deepEqual(sent.filter(m=>m.type==='visualActivity').at(-1),{type:'visualActivity',paused:true,skip:true});
 emit({type:'readerInput',skipHeld:false});emit({type:'dialogScene',visible:true});
 assert.deepEqual(permissions(),[false,true,false,true,false]);
 clearTimeout(gal.artScanTimer);
 assert.equal(profileFor(edition).page.coveredByPage,false,'a calibrated edition keeps the probe it had');
 for(const [gameProfile,recovery] of [[profileFor(edition),false],[{engine:'bruns'},true],
  [profileFor({engine:'bruns',user:{page:{probeDialogRecovery:false}}}),true],[{engine:'unknown'},false]]){
  /* a game nobody has calibrated also gets the probe for the pages it draws over the line (page.coveredByPage) */
  const covered=gameProfile.page?.coveredByPage===true;
  emit({gameProfile});assert.deepEqual(sent.at(-1),{type:'captureProfile',recovery,...(covered&&{coveredByPage:true})});
 }
});

test('engine-only input probes and opted-in scene returns do not enable one another',()=>{
 const {gal,emit,sent}=session({sceneAspectReturn:false,probeDialogRecovery:true});
 assert.equal(profileFor(edition).page.sceneAspectReturn,false);
 emit({type:'dialogScene',visible:false});
 assert.deepEqual(sent.filter(m=>m.type==='captureProfile'),[{type:'captureProfile',recovery:false}]);
 assert.equal(gal.recoverHiddenScene,false);
 assert.equal(gal.backlogObserver,null);
 clearTimeout(gal.artScanTimer);
});

test('BACK restores the reader after the native scene probe also hides the open backlog',async()=>{
 const {gal,events,line,open,emit,h}=session({probeDialogRecovery:true});
 line();await settle();await open();await settle();
 emit({type:'dialogScene',visible:false,box:false});
 assert.ok(h.pastScreen?.hidden);
 emit({type:'sceneBack'});emit(threads);await settle();
 assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false,true]);
 assert.deepEqual(events.filter(m=>m.type==='dialogScene').map(m=>m.visible),[false,true]);
 assert.equal(gal.visualPaused,false);
 assert.deepEqual(events.filter(m=>m.hookSource).map(m=>m.hookSource),[current]);
 clearTimeout(gal.artScanTimer);
});

test('a confirmed return reveals the existing line just once, scrolling or playing a voice never does',async()=>{
 const {line,open,asks,events,h,gal,emit,reader}=session({},[log,hover,back]);
 line();await settle();await open();await settle();
 const dialogs=()=>events.filter(m=>m.type==='hookDialog').map(m=>m.visible);
 assert.deepEqual(dialogs(),[false]);
 emit(threads);emit(threads);await settle();
 assert.equal(reader.sentenceScene,undefined,'the log is never a clean sentence picture');
 assert.deepEqual(asks,['probe','frame']);
 emit(input);emit(threads);await settle();
 assert.deepEqual(dialogs(),[false]);
 emit(input);emit(threads);emit(threads);await settle();
 assert.deepEqual(dialogs(),[false,true]);
 assert.equal(h.pastScreen,null);assert.equal(gal.visualPaused,false);
 assert.deepEqual(events.filter(m=>m.hookSource).map(m=>m.hookSource),[current]);
 assert.equal(h.state.hookSequence,3);
 assert.deepEqual(asks,['probe','frame','frame','frame']);
 clearTimeout(gal.artScanTimer);
});

test('a scene back input checks the backlog on the next report without advancing the line',async()=>{
 const dialogue='3c5258dc6c5c745e',history='76767457552c545e';
 const {gal,h,events,sent,asks,line,open,emit}=session({},[history,history,dialogue]);
 gal.sceneProbe=async()=>({topHash:dialogue});
 line();await settle();await open();await settle();
 const before=sent.length;
 emit({type:'sceneBack'});await settle();
 assert.deepEqual(asks,['frame'],'input alone neither samples nor restores');
 emit(threads);await settle();
 assert.deepEqual(asks,['frame','frame']);
 assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false]);
 assert.equal(sent.length,before,'no page boundary or schedule change');
 emit({type:'sceneBack'});emit(threads);emit(threads);await settle();
 assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false,true]);
 assert.equal(h.state.hookSequence,3);
 assert.deepEqual(events.filter(m=>m.hookSource).map(m=>m.hookSource),[current]);
 clearTimeout(gal.artScanTimer);
});

const nextLines=['駅前の時計を見た。','急いで家まで走った。','もう日が暮れていた。'];
const packet='　'+nextLines.join('　');
function skipSession({on=true,initial='　以前の場面。',lines=[current,...nextLines]}={}){
 const {h,events,emit,asks}=session({clearSkippedLine:on});
 let now=10000;
 h.now=()=>now;
 const code='EXHSXN8:20@1000:game.exe';
 const source=text=>{now+=2000;h.sourcePage({type:'hookSource',sourceName:'EmbedBGI',sourceCode:code,hookActive:true,text},'game.exe');};
 const report=(sample,side={})=>h.notify({hookThreads:[
  {name:'EmbedBGI',id:'1000:0:1',code,selected:true,sample:'　'+current},
  {name:'EmbedBGI',id:'1000:0:0',code,selected:false,sample,...side}
 ]});
 h.setScriptModel([{records:lines.map((text,index)=>({text,index,kind:'narration'}))}]);
 source(current);
 report(initial);
 return {h,events,emit,asks,source,report};
}

test('native skip clears the old dialogue once when the side stream advances through consecutive script lines',()=>{
 const {h,events,emit,source,report,asks}=skipSession();
 const before=asks.length;
 emit(input);
 report('　以前の場面。');
 assert.equal(h.state.hookSource,current);
 report(packet);
 assert.equal(h.state.hookSource,'','the old dialogue must not remain over the choice page');
 report(packet);
 assert.equal(h.scriptSync.position,0,'the side stream never becomes a reading source');
 assert.equal(asks.length,before);
 assert.ok(!h.state.hookChoices);
 source(nextLines[0]);
 assert.deepEqual(events.filter(m=>typeof m.hookSource==='string').map(m=>m.hookSource),[current,'',nextLines[0]]);
});

test('a redraw, prefetch, two-line box or ambiguous script cannot retract a live line',()=>{
 assert.equal(profileFor(edition).page.clearSkippedLine,false);
 assert.equal(require('../core/profiles/domains.cjs').layerOf('page.clearSkippedLine'),'version');
 for(const [opts,action] of [
  [{on:false},s=>{s.emit(input);s.report(packet);}],
  [{},s=>s.report(packet)],
  [{initial:packet},s=>{s.emit(input);s.report(packet);}],
  [{initial:packet},s=>{s.emit(input);s.report(packet+'　まだ雨だった。');}],
  [{},s=>{s.emit({type:'sceneBack'});s.report(packet);}],
  [{},s=>{s.emit(input);s.emit({type:'sceneBack'});s.report(packet);}],
  [{},s=>{s.emit(input);s.report('　'+current+'　'+nextLines[0]);}],
  [{},s=>{s.emit(input);s.report('　'+nextLines.slice(0,2).join('　'));}],
  [{},s=>{s.emit(input);s.report('　'+nextLines.slice(0,2).join('　')+'　見覚えのない文。');}],
  [{},s=>{s.emit(input);s.report('　夜が明けた。　外に出かけた。　'+current);}],
  [{},s=>{s.emit(input);s.report(packet,{id:'2000:0:0'});}],
  [{},s=>{s.emit(input);s.report(packet,{code:'another'});}],
  [{},s=>{s.emit(input);s.report('　別の画面。');s.report(packet);}],
  [{lines:[current,...nextLines,nextLines[1]]},s=>{s.emit(input);s.report(packet);}],
  [{},s=>{s.emit(input);s.emit({type:'dialogScene',visible:false});s.report(packet);}],
  [{},s=>{s.emit(input);s.h.setScriptModel(null);s.report(packet);}]
 ]){
  const s=skipSession(opts);
  action(s);
  assert.equal(s.h.state.hookSource,current);
 }
});

test('a truncated third narration confirms the skip without overriding a newer source',()=>{
 const {h,emit,report}=skipSession();
 emit(input);
 report(packet.slice(0,-5)+'…');
 assert.equal(h.state.hookSource,'');
 const newer=skipSession();
 newer.emit(input);newer.source(nextLines[0]);newer.report(packet);
 assert.equal(newer.h.state.hookSource,nextLines[0]);
});

function closingQuote(){
 const {SentencePieces}=require('../core/sentence-pieces.cjs');
 const early='2c5e9cdcdc3c74fe',history='76767457552c545e',stable='3c5258dc6c5c745e';
 let now=1000;
 const pieces=new SentencePieces(()=>now);
 pieces.take('voice','「青い空と');
 const body=pieces.take('voice','白い雲が見えるよ」');
 const s=session({},[history,stable],body),probes=[];
 s.h.sentencePieces=pieces;s.h.now=()=>now;
 s.gal.sceneProbe=async()=>{
  const topHash=now<1700?early:stable;
  probes.push(topHash);
  return {topHash};
 };
 return {...s,stable,probes,report:elapsed=>{now=1000+elapsed;s.emit(threads);}};
}

test('only the settled quote probe shares its one frame with the native scene comparison',async()=>{
 for(const [s,settled] of [[session(),false],[closingQuote(),true]]){
  s.gal.sceneProbe=GalNative.prototype.sceneProbe;
  s.line();s.report?.(1154);s.report?.(3161);
  const requests=s.sent.filter(m=>m.type==='sceneProbe');
  assert.equal(requests.length,1);
  assert.equal(requests[0].settled,settled?true:undefined);
  s.gal.mediaPending.get('p'+requests[0].id)({topHash:page});
  await settle();
  clearTimeout(s.gal.artScanTimer);
 }
});

test('a closing BGI quotation gets one settled reference instead of the transition frame',async()=>{
 const {line,report,open,emit,events,probes,stable,gal}=closingQuote();
 line();report(80);report(1154);report(3161);await settle();
 await open();await settle();
 emit({type:'sceneBack'});emit(threads);await settle();
 assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false,true]);
 assert.deepEqual(probes,[stable]);
 clearTimeout(gal.artScanTimer);
});

test('a closing quotation gives up the probe after input, a new scene or a saved picture',async()=>{
 for(const cancel of [input,{type:'sceneBack'},{type:'readerInput',skipHeld:true},
  {type:'hookRecovering',hookRecovering:true},{type:'dialogScene',visible:false},{bound:false},null]){
  const {reader,line,emit,report,probes,gal}=closingQuote();
  if(!cancel)reader.sentenceScene={gameId:'story',jpeg:'image',topHash:page,at:1};
  line();if(cancel)emit(cancel);
  if(cancel?.skipHeld)emit({type:'readerInput',skipHeld:false});
  report(1154);await settle();
  assert.deepEqual(probes,[]);
  clearTimeout(gal.artScanTimer);
 }
});

test('opening the log too soon or switching lines never records a reference for the previous quote',async()=>{
 const fast=closingQuote();
 fast.line();await fast.open();fast.report(1154);
 fast.emit({type:'sceneBack'});fast.report(3161);await settle();
 assert.deepEqual(fast.probes,[]);
 assert.deepEqual(fast.events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false]);
 clearTimeout(fast.gal.artScanTimer);
 const next=closingQuote();
 next.line();next.h.notify({hookActive:true,hookSource:'翌朝、雨が上がった。',hookSequence:4});
 assert.equal(next.probes.length,1,'the next standalone line probes immediately');
 next.report(1154);await settle();
 assert.equal(next.probes.length,1,'the old quote no longer owns a probe');
 clearTimeout(next.gal.artScanTimer);
});

test('an input or a line change also invalidates a closing quote probe in flight',async()=>{
 for(const cancel of [input,{type:'readerInput',skipHeld:true},{type:'sceneBack'},{hookActive:false}]){
  const {line,emit,open,events,report,stable,gal}=closingQuote();
  let finish;
  gal.sceneProbe=()=>new Promise(resolve=>{finish=resolve;});
  line();report(1154);emit(cancel);
  if(cancel.skipHeld)emit({type:'readerInput',skipHeld:false});
  finish({topHash:stable});await settle();
  await open();emit({type:'sceneBack'});report(3161);await settle();
  assert.equal(events.some(m=>m.type==='hookDialog'&&m.visible),false);
  clearTimeout(gal.artScanTimer);
 }
});

test('only an opted-in backlog observer requests scene back input from the bridge',()=>{
 for(const opts of [{},{sideBacklog:false},{sceneAspectReturn:false}]){
  const {sent,gal,emit}=session(opts);
  const enabled=!Object.keys(opts).length;
  emit({type:'dialogScene',visible:false,box:false});
  for(const m of sent.filter(m=>m.type==='captureProfile'))assert.equal(m.sceneBack===true,enabled);
  emit({gameProfile:profileFor(edition)});
  assert.equal(sent.filter(m=>m.type==='captureProfile').at(-1).sceneBack,undefined);
  clearTimeout(gal.artScanTimer);
 }
});

test('a disabled option, a non-target stream or an unconfirmed page never starts recovery',async()=>{
 for(const opt of [{sideBacklog:false},{sceneAspectReturn:false},{stream:'BGI'}]){
  const {h,asks,line,open,emit}=session(opt);
  if(opt.stream)h.dialogueHook=opt.stream;
  line();await settle();await open();emit(input);emit(threads);await settle();
  assert.equal(asks.includes('probe'),false);
 }
 const {line,emit,asks}=session();line();await settle();
 emit({type:'hookDialog',engine:'artemis',visible:false});emit(input);emit(threads);await settle();
 assert.deepEqual(asks,['probe']);
});

test('no return on a missing frame, a similar backlog, skip or a stale capture',async()=>{
 for(const [frame,cancel] of [[null,null],[back,null],[log,{type:'readerInput',skipHeld:true}],
  [log,{bound:false}],[log,{hookActive:false}],[log,{type:'gameClosed'}],[log,{hookSequence:4,hookSource:'昼になった。',hookActive:true}]]){
  let finish;const waiting=new Promise(resolve=>{finish=resolve;});
  const {line,open,events,emit}=session({},[frame,waiting]);
  line();await settle();await open();await settle();emit(input);emit(threads);
  if(cancel)emit(cancel);
  finish(back);await settle();
  assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false]);
 }
});

test('the same line can be restored twice, including a long and a letterboxed log',async()=>{
 for(const [dialogue,history,restored] of [
  ['1e1c0c84d64e4505','6a76565674265405','1e1c0c84d64e4505'],
  ['cfcbc72767733339','332327270f0f4b3b','cfcbc72767733339']]){
  const {line,open,gal,emit,events,reader}=session({},[history,restored,history,restored]);
  gal.sceneProbe=async()=>({topHash:dialogue});
  line();await settle();
  for(let i=0;i<2;i++){if(reader.sentenceSceneState)reader.sentenceSceneState.at=0;await open();await settle();emit(input);emit(threads);await settle();}
  assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false,true,false,true]);
  assert.equal(events.filter(m=>m.hookSource).length,1);
  clearTimeout(gal.artScanTimer);
 }
});

test('a frame that matches both scenes and a late result from the previous input stay hidden',async()=>{
 let finish;const pending=new Promise(resolve=>{finish=resolve;});
 // First frame is 16 bits away from the text. The next one is 8 bits from both.
 const {gal,events,line,open,emit}=session({},['8e8e0f0f0706f1f1','8e8e0f0f0706f10e',pending]);
 line();await settle();await open();await settle();emit(input);emit(threads);await settle();
 emit(input);emit(threads);await settle();emit(input);finish(back);await settle();
 assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false]);
 clearTimeout(gal.artScanTimer);
});

test('saving owns the only hash slot, the backlog reuses its result and leaves the clean picture alone',async()=>{
 const {line,open,reader,gal,events,emit}=session();
 const clean=reader.sentenceScene={gameId:'story',jpeg:Buffer.from('clean').toString('base64'),topHash:page,at:123};
 let probes=0,stored;
 gal.sceneProbe=async()=>++probes===1?{topHash:page}:null;
 const openDb=()=>({prepare:()=>({get:()=>({game_id:'story',original:'{}'}),run:json=>{stored=JSON.parse(json);}}),close(){}});
 line();await settle();
 const scene=await scenes.attach(reader,1,{open:openDb});
 assert.equal(scene?.hash,page,'the saved sentence still receives the matching picture');
 assert.equal(probes,1);
 assert.equal(stored.scene.hash,page);
 assert.equal(fs.readFileSync(path.join(scenes.dirOf(root,'story'),scene.file),'utf8'),'clean');
 await open();emit(input);emit(threads);await settle();
 assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false,true]);
 assert.equal(reader.sentenceScene,clean);
 clearTimeout(gal.artScanTimer);
});

test('an uncollected line cannot borrow an old clean picture as proof, even after an earlier save',async()=>{
 const {line,open,reader,gal,events,emit,asks}=session();
 reader.sentenceScene={gameId:'story',jpeg:'image',topHash:page,at:124};
 line();await settle();await open();emit(input);emit(threads);await settle();
 assert.deepEqual(events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false]);
 assert.equal(asks.includes('probe'),false);
 clearTimeout(gal.artScanTimer);
});
