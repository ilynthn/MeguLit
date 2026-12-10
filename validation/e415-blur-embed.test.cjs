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
