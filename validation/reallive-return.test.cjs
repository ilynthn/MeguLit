// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {GalNative}=require('../core/gal-native.cjs');
const {Immersion}=require('../core/immersion.cjs');
const {profileFor}=require('../core/profiles/index.cjs');

test('a settings return on a dialogue-only game can restore the line without enabling art scans',()=>{
 for(const enabled of [true,false]){
  const profile=profileFor({engine:'reallive',user:{page:{probeDialogRecovery:enabled}}});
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
