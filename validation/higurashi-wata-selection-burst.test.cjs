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

/* 2026-12-01 (owner, test pack 1130k): the reader drew the translation, but the game's own 「…今日は日曜日じゃなかったっけ…？」
   stayed on screen (HookBridge: replacement disabled; reason=reader-profile). 'read' with 隐藏原文 on is the default plan. */
const discover=preferences=>{
 const {HookControl}=require('../core/hook-control.cjs');
 const host={preferences,state:{bound:true,coverEnabled:true},hooks:{
  separateTextTarget:true,state:{hookThreads:[{id:'script',name:'MeguLitHigurashi',selected:true,sample:'…今日は日曜日じゃなかったっけ…？'},{id:'box',name:'TextMeshPro',embeddable:true,textTarget:true}]}}};
 const controller=new HookControl(host),started=[];controller.plan=preferences.hookProfile;
 controller.start=profile=>{started.push(profile);host.preferences={...host.preferences,hookProfile:profile};};
 controller.apply();
 return {started,preferences:host.preferences,hooks:host.hooks};
};
const replacement=preferences=>{
 const sent=[],native=new HookNative({},()=>{});
 native.process={};native.pid=4242;native.started='t0';native.trace=()=>{};native.send=m=>sent.push(m);native.state.bound=true;native.state.coverEnabled=true;
 native.profile=profileFor({exe:'HigurashiEp02.exe'});
 native.configure({hookAutoStart:true,bindEnabled:true,maskMode:'hook',...preferences},{bound:true,coverEnabled:true,gameProcessId:4242,gameHwnd:'99',gameStarted:'t0',processName:'HigurashiEp02.exe'});
 clearInterval(native.timer);
 return {sent:sent.map(m=>m.type),route:native.route};
};

test('Watanagashi hides its own text box once the TMP text target is found with 隐藏原文 on',()=>{
 const r=discover({hookProfile:'read',hookHide:true,hookAutoStart:true});
 assert.deepEqual(r.started,['embed']);
 assert.equal(r.hooks.preferredThread,'box');
 const after=replacement(r.preferences);
 assert.ok(after.sent.includes('enable'),'the game text is hidden: '+after.sent.join(','));
 assert.notEqual(after.route,'read');
});

test('the user read mode (隐藏原文 off) keeps the game text',()=>{
 const r=discover({hookProfile:'read',hookHide:false,hookAutoStart:true});
 assert.deepEqual(r.started,[]);
 assert.ok(!replacement(r.preferences).sent.includes('enable'));
});
