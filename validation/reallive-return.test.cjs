// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {GalNative}=require('../core/gal-native.cjs');
const {Immersion}=require('../core/immersion.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const edition={engine:'reallive',exeSha256:require('../The Seed/reallive/tomoyo-after-it-s-a-wonderful-life/game.json').builds[0]};

test('a BGI backlog or an unmeasured RealLive layout still pauses comparisons on a hidden scene',()=>{
 for(const engine of ['bgi','reallive']){
  const profile=profileFor({engine,user:{draw:{sourceHide:3},page:{sceneAspectReturn:true,sideBacklog:true}}});
  const sent=[],gal=Object.assign(Object.create(GalNative.prototype),{send:m=>sent.push(m),hooks:{profile}});
  gal.visualEvent({gameProfile:profile});
  if(engine==='bgi')assert.ok(gal.backlogObserver);
  gal.visualEvent({type:'dialogScene',visible:false});
  assert.deepEqual(sent.filter(m=>m.type==='visualActivity').at(-1),{type:'visualActivity',paused:true,skip:true,looks:true},engine+': only the look for options goes on');
  assert.equal(sent.filter(m=>m.type==='captureProfile').at(-1).recovery,false,engine);
  clearTimeout(gal.artScanTimer);
 }
});

test('a settings return on a dialogue-only game can restore the line without enabling art scans',()=>{
 for(const enabled of [true,false]){
  const profile=profileFor({...edition,user:{draw:{sourceHide:3},page:{sceneAspectReturn:enabled,probeDialogRecovery:!enabled}}});
  const sent=[],shown=[];
  const gal=Object.assign(Object.create(GalNative.prototype),{send:m=>sent.push(m),hooks:{profile,lastSource:'おはよう。'}});
  const im=new Immersion(m=>shown.push(m.dialogVisible));
  im.configure({immersion:true});
  im.source(gal.hooks.lastSource);
  const emit=m=>{
   gal.visualEvent(m);
   if(m.type==='dialogScene')im.scene(m.visible,m.reason,gal.recoverHiddenScene);
  };
  emit({gameProfile:profile});
  const observing=()=>sent.filter(m=>m.type==='captureProfile').at(-1).recovery;
  const activity=()=>sent.filter(m=>m.type==='visualActivity').at(-1);
  emit({type:'dialogScene',visible:false});
  assert.deepEqual(shown,[false]);
  assert.equal(observing(),enabled);
  assert.deepEqual(activity(),{type:'visualActivity',paused:true,skip:!enabled});
  emit({type:'readerInput',skipHeld:true});
  assert.equal(observing(),false);
  emit({type:'readerInput',skipHeld:false});
  assert.equal(observing(),enabled);
  if(observing())emit({type:'dialogScene',visible:true});
  assert.deepEqual(shown,enabled?[false,true]:[false]);
  assert.equal(observing(),false);
  assert.ok(!sent.some(m=>m.type==='visualActivity'&&(m.pictureScene||m.readScene)));
  assert.equal(im.currentText,'おはよう。');
  clearTimeout(gal.artScanTimer);
 }
});
