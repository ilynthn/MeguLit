// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// E415 (player report on 1.3.9, 穢翼のユースティア): 「译文模糊（悬停显示）」 did nothing while 「译文由游戏自己显示」 was on,
// because the game drew the Chinese itself (its pixels cannot be blurred from the overlay), and the setting was dropped
// by the service-side preference cleaner. With blur on, the translation is MeguLit's own.
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs');
const {HookControl}=require('../core/hook-control.cjs');
test('translationBlur survives the service-side preference cleaner',()=>{
 const g=require('../core/game-style.js');assert.equal(g.clean({translationBlur:true}).translationBlur,true);assert.equal(g.clean({}).translationBlur,false);});
test('the game draws the translation only after opt-in and gives it back when blur turns on',()=>{
 const sent=[],hook=Object.create(HookNative.prototype);
 Object.assign(hook,{process:{},enabled:true,state:{},profile:{page:{presentation:'nvl'}},
  trace(){},send:m=>sent.push(m)});
 hook.preferences={};
 hook.syncEmbedMode();
 hook.preferences.embedTranslation=true;
 hook.syncEmbedMode();
 hook.preferences.translationBlur=true;
 hook.syncEmbedMode();
 hook.preferences.translationBlur=false;
 hook.syncEmbedMode();
 hook.state.hookThreads=[{selected:true,hideOnly:true}];
 hook.syncEmbedMode();
 assert.deepEqual(sent,['hide','translate','hide','translate','hide'].map(mode=>({type:'embedMode',mode})));
});

test('blur on: a visual match does not report that the game drew the translation',()=>{
 const states=[],host={hooks:{},preferences:{embedTranslation:true,translationBlur:false}};
 const control=new HookControl(host);
 Object.assign(control,{running:true,seq:1,stage:'hidden',status:s=>states.push(s.hookCheckState)});
 const match={sequence:1,stage:'hidden',valid:true,sourceCharacters:8,matched:true};
 control.visual(match);
 host.preferences.translationBlur=true;
 control.visual(match);
 assert.deepEqual(states,['replaced','visible']);
});
