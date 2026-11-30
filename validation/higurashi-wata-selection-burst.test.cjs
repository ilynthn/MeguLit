// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

test('Watanagashi makes one bridge request while waiting for the text target', () => {
 const sent = [], host = new HookNative({}, () => {});
 const id = 'tmp';
 host.process = {};
 host.trace = () => {};
 host.send = message => sent.push(message);
 host.profile = profileFor({exe:'HigurashiEp02.exe'});
 host.state.hookThreads = [{id:'script',name:'MeguLitHigurashi',selected:true},{id,textTarget:true}];
 for (const offset of [0,1,2,2,4,4,4,5]) {
  host.now = () => offset;
  host.select(id);
 }
 assert.deepEqual(sent.map(m => m.id), [id]);
 // Replacing the bridge starts a new request even when its local stream IDs are reused.
 host.process = {};
 host.select(id);
 host.select(id,true);
 assert.deepEqual(sent.map(m => m.manual === true), [false,false,true]);
});

test('discovering the ADV text target leaves a manually selected read mode in place',()=>{
 const {HookControl}=require('../core/hook-control.cjs');
 const host={preferences:{hookProfile:'read',hookHide:true},state:{bound:true},hooks:{
  separateTextTarget:true,state:{hookThreads:[{id:'box',embeddable:true,textTarget:true}]}}};
 const controller=new HookControl(host);controller.plan='read';
 controller.start=()=>assert.fail('automatic target discovery switched modes');
 controller.apply();assert.equal(controller.plan,'read');
});
