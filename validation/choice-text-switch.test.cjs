// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 (maintainer) 点选项的字 (gal preference choiceTextToGame): on, a click on an option's text picks it in every game; off, it looks
   the word up. What the reader page does with it: choice-click-through.test.cjs. Here: the setting, and how a line that is really a choice
   is told. 智代アフター（智代后日谈） (RealLive) types its options into the message window, so they came as one line of three rows, and a click
   on an option opened the look-up card. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {ScriptLineSync}=require('../core/script-line-sync.cjs'),{HookNative}=require('../core/hook-native.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const rows=['朝になった。','どうする？','外は雨だ。','右左'].map((text,index)=>({index,text,kind:index===3?'narration':'unknown',role:'body'}));
const sync=()=>new ScriptLineSync([{records:rows.map(r=>({...r})),choices:[
 {id:'a',after:1,options:[{text:'普通に話す'},{text:'黙っている'},{text:'帰る',conditional:true}]},{id:'b',after:2,options:[{text:'右'},{text:'左'}]}]}]);

test('a line that is nothing but the options of one choice is a choice',()=>{
 const s=sync();
 assert.equal(s.isChoiceText('普通に話す\n黙っている\n帰る'),true);
 assert.equal(s.isChoiceText('普通に話す黙っている'),true,'an option on a condition may be missing');
 assert.equal(s.isChoiceText('普通に話す帰る'),false,'an option that is always there is missing');
 assert.equal(s.isChoiceText('普通に話す'),false,'one option alone is not told from a line');
 assert.equal(s.isChoiceText('朝になった。普通に話す黙っている'),false,'more than the options');
 assert.equal(s.isChoiceText('右左'),false,'a line of the script says the same');
 assert.equal(s.isChoiceText(''),false);
});

test('the reader is told with the line, and the next line takes it back',()=>{
 const sent=[],h=Object.assign(Object.create(HookNative.prototype),{state:{},scriptSync:sync(),notify(m){Object.assign(this.state,m);sent.push(m);}});
 assert.deepEqual(h.lineChoices('普通に話す\n黙っている'),{hookLineChoices:true});
 assert.deepEqual(h.lineChoices('外は雨だ。'),{hookLineChoices:false});
 h.scriptSync=null;assert.deepEqual(h.lineChoices('外は雨だ。'),{},'no script: nothing is said');
 h.state.hookLineChoices=true;assert.deepEqual(h.lineChoices('外は雨だ。'),{hookLineChoices:false});
});

test('设置：读取与显示里，三语、全局、默认开，说明、搜索和重置都认得它',async()=>{
 const {fields}=require('../services/settings-schema.cjs'),f=fields.find(x=>x.key==='choiceTextToGame');
 assert.deepEqual([f.scope,f.type,f.globalOnly],['embedding','boolean',true]);
 assert.deepEqual(f.label,{zh:'点选项的字，直接选它',en:'Clicking a choice’s text picks it',ja:'選択肢の文字を押したら、それを選ぶ'});
 assert.match(read('web/settings-compact.js'),/\['choiceTextToGame'\]/);
 const help=read('web/settings-help.js'),i=help.indexOf('"embedding|choiceTextToGame"');assert.ok(i>0);
 assert.equal((help.slice(i,help.indexOf('"embedding|hookHideNames"',i)).match(/"[^"]{20,}"/g)||[]).filter(x=>!x.includes('embedding')).length,3,'zh, en, ja');
 const {matchesSetting}=await import('data:text/javascript;base64,'+Buffer.from(read('web/settings-search.js')).toString('base64'));
 for(const q of ['选项','xuanxiang','choice'])assert.ok(matchesSetting(f,q),q);
 for(const file of ['../core/game-style.js','../web/reader/modules/game-style.js']){const {clean,defaults}=require(file);
  assert.equal(clean({}).choiceTextToGame,true);assert.equal(clean({choiceTextToGame:false}).choiceTextToGame,false);assert.equal(defaults.choiceTextToGame,true);}
 for(const file of ['core/game-profile.js','web/reader/modules/game-profile.js'])assert.ok(!read(file).includes('choiceTextToGame'),'one value for every game');
});
