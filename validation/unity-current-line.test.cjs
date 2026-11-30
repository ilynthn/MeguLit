// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

test('cover toggles keep the legacy hide route for a Bruns stream', () => {
  const sent=[];
  const hooks=new HookNative('.',()=>{});
  clearInterval(hooks.timer);
  hooks.trace=()=>{};
  const target={pid:41,hwnd:'50',started:'1'};
  Object.assign(hooks,{process:{stdin:{writable:true,write:s=>sent.push(JSON.parse(s))}},pid:41,started:'1',target,
    state:{...hooks.state,hookThreads:[{id:'bruns',name:'Bruns',selected:true,embeddable:false}]}});
  const prefs={hookProfile:'custom',bindEnabled:true,hookAutoStart:true,hookHide:true,embedTranslation:false};
  const state={bound:true,gameProcessId:41,gameStarted:'1',gameHwnd:'50'};
  hooks.configure(prefs,{...state,coverEnabled:false});
  sent.length=0;
  for(const coverEnabled of [true,false])hooks.configure(prefs,{...state,coverEnabled});
  assert.deepEqual(sent.map(m=>m.type).filter(t=>['enable','disable','repaintCurrentLine'].includes(t)),['enable','disable']);
});

test('the 07th shadow renderer receives the switch once and owns both edges', () => {
  const commands=[],hidden=[];
  const hooks=new HookNative('.',()=>{});
  clearInterval(hooks.timer);
  hooks.trace=()=>{};
  hooks.setProfile(profileFor({engine:'unity'}));
  const target={pid:41,hwnd:'50',started:'1'};
  Object.assign(hooks,{process:{stdin:{writable:true,write:s=>commands.push(JSON.parse(s).type)}},pid:41,started:'1',target,route:'embed',
    lineDisplay:{serial:hooks.serial,renderer:'07th'},textPath:{legacyDialogue:true,hide:on=>hidden.push(on)}});
  const preferences={hookProfile:'embed',hookHide:true,hookAutoStart:true,bindEnabled:true,embedTranslation:true};
  const state={bound:true,gameProcessId:41,gameStarted:'1',gameHwnd:'50'};
  for(const coverEnabled of [false,true,true,false])hooks.configure(preferences,{...state,coverEnabled});
  assert.deepEqual(hidden,[false,true,false]);
  assert.ok(!commands.includes('repaintCurrentLine'));
});

for (const [renderer, text] of [
  ['07th', 'ひぐらしの声だけが…いやに騒がしい。'],
  ['naninovel', '【エマを疑え】！'],
]) {
  for (const embedded of [false, true]) {
    test(renderer + ' keeps the current line through both cover switches, embedded=' + embedded, () => {
      const events = [], sent = [];
      const hooks = new HookNative('.', message => events.push(message));
      clearInterval(hooks.timer);
      hooks.trace = () => {};
      hooks.setProfile(profileFor({engine:renderer==='naninovel'?'unity/naninovel':'unity'}));
      const target = {pid:501, hwnd:'500', started:'1'};
      Object.assign(hooks, {process:{stdin:{writable:true,write:s=>sent.push(JSON.parse(s))}}, pid:501, started:'1', target, route:'embed',
        lineDisplay:{serial:hooks.serial, renderer}});
      const state = {bound:true, gameProcessId:501, gameStarted:'1', gameHwnd:'500'};
      const preferences = {hookProfile:'embed',hookHide:true,hookAutoStart:true,
        bindEnabled:true,maskMode:'hook',embedTranslation:embedded};
      const cover = coverEnabled => hooks.configure(preferences,{...state,coverEnabled});
      cover(false);
      hooks.emitSource(text,'live');
      const sequence = hooks.state.hookSequence;
      sent.length = 0;
      for (const show of [true, true, false, false]) cover(show);
      assert.deepEqual(sent.filter(m=>['repaintCurrentLine','enable','disable','embedMode'].includes(m.type)),[
        {type:'repaintCurrentLine',channel:'B'}, {type:'repaintCurrentLine',channel:'A'},
      ]);
      assert.ok(sequence>0);
      assert.equal(hooks.state.hookSequence,sequence);
      assert.equal(events.filter(e=>e.hookSource===text).length,1);
      assert.equal(hooks.state.hookSource,text);
      assert.deepEqual(events.filter(e=>e.lineDisplayChannel).map(e=>e.lineDisplayChannel),['A','B','A']);
    });
  }
}
