// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs');
const P=require('../core/profiles/index.cjs');
const sha='7a33f61c0c102d4c1b934dd0867e5a61199032f29aa32cf8646e89d19c28fd51';
const profile=P.profileFor({engine:'artemis',exe:'Ricordo.exe',exeSha256:sha});

test('IET dialogue spans are delivered as one page per advance',()=>{
 const h=Object.create(HookNative.prototype),seen=[];
 Object.assign(h,{profile,now:()=>1500,source:m=>seen.push(m.text),trace(){}});
 for(const parts of [['马上就到了，','但信还在桌上。'],['请稍后再来。','记得带上它。']]){
  h.sourcePage({sourceName:'EmbedArtemis',parts,text:parts.join('')});
 }
 assert.deepEqual(seen,['马上就到了，但信还在桌上。','请稍后再来。记得带上它。']);
 assert.equal(h.advance(),false);
 assert.equal(h.bridgeProfile().artemisIetPages,true);
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:P.profileFor({engine:'artemis'})}).artemisIetPages,undefined);
});

test('IET button redraws are published as original choices and located by their game labels',()=>{
 const h=Object.create(HookNative.prototype),dialogue=[],located=[];
 Object.assign(h,{profile,now:()=>1200,state:{},trace(){},emit(){},source:m=>dialogue.push(m.text),
  locateChoices:items=>located.push(items),originalText:{artemisChoices:require('../services/original-engines/scenes.cjs').ENGINES.artemis.choicePanels(['去公园','去公园','……'],['遊びに行こう。','公園へ行く','……'],'bcc')}});
 h.sourcePage({sourceName:'EmbedArtemis',text:'去公园……去公园去公园…………『可选项』去公园　……'});
 assert.deepEqual(dialogue,[]);
 assert.deepEqual(h.state.hookChoices.items.map(i=>i.text),['公園へ行く','……']);
 assert.deepEqual(located,[['去公园','……']]);
});

test('a language diagnostic can suspend unsafe writes without changing the selected render mode',()=>{
 const h=Object.create(HookNative.prototype);
 h.noJapaneseSource=true;h.pid=h.noJapanesePid=42;
 assert.equal(h.renderRoute({hookProfile:'embed'},false),'embed');
 assert.equal(h.renderRoute({hookProfile:'read'},false),'read');
});

test('the replay-only prologue menu sends the group followed by two redraws per option',()=>{
 const engine=require('../services/original-engines/scenes.cjs').ENGINES.artemis;
 const resolve=engine.choicePanels(['跳过','不跳过'],['スキップする','スキップしない'],'cc');
 assert.deepEqual(resolve('跳过不跳过跳过跳过不跳过不跳过'),{options:['スキップする','スキップしない'],display:['跳过','不跳过']});
 assert.equal(resolve('跳过不跳过不是这个意思。'),null);
});

test('a measured IET button keeps its label beside the button when the other choice is ellipses',()=>{
 const h=Object.create(HookNative.prototype);
 Object.assign(h,{profile,now:()=>1000,trace(){},emit(){},state:{hookChoices:{scriptGroup:true,geometryPending:true}},
  choice:{active:true},choiceOptions:['公園へ行く','…………'],choiceDisplayOptions:['去公园','…………']});
 h.choiceBoxes({status:'miss',items:[{text:'去公园',x0:640,x1:710,y0:290,y1:315}],missed:['…………'],sw:1280,sh:720});
 assert.equal(h.state.hookChoices.items?.[0].text,'公園へ行く');
 assert.equal(h.state.hookChoices.items[0].displayText,'去公园','the game shows the translation: the overlay draws the option beside it');
 assert.equal(h.state.hookChoices.items[0].y0,290);
 assert.equal(h.state.hookChoices.unboxed,1);
});
