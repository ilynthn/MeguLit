// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {profileFor} = require('../core/profiles/index.cjs');
const {HookNative} = require('../core/hook-native.cjs');

test('Tatarigoroshi inherits the active 07th text box and shows its script once through TMP redraws', () => {
  const events = [], requests = [];
  const host = new HookNative({}, m => { if (m.hookSource) events.push(m.hookSource); });
  host.trace = () => {};
  host.send = m => requests.push(m);
  host.process = {};
  host.profile = profileFor({engine:'unity', exe:'HigurashiEp03.exe'});
  const bridge = host.bridgeProfile();
  assert.equal(bridge.textTarget, 'unityTmp');
  assert.deepEqual(bridge.keepStream, ['^MeguLitHigurashi$']);
  assert.equal(host.profile.placement.dialogueArea,null,'the game supplies its active ADV or NVL box');
  assert.equal(host.profile.draw.artPages?.length || 0, 0);
  // tata_001.txt opens with this OutputLine, Line_Normal, then redraws the box.
  const line = '　…蒸し暑い。';
  host.sourcePage({sourceName:'MeguLitHigurashi',text:line,higurashiGeneration:1,higurashiLanguage:1,higurashiMode:0});
  host.state.hookThreads = [{id:'script',name:'MeguLitHigurashi',selected:true},{id:'box',textTarget:true}];
  for (let i=0; i<3; i++) {
    host.select('box');
    host.sourcePage({sourceName:'TextMeshPro',text:line.repeat(i+1)});
  }
  assert.deepEqual(events, [line]);
  assert.deepEqual(requests.filter(m => m.type==='select').map(m => m.id), ['box']);
  const unrelated = profileFor({engine:'unity',exe:'Other.exe'});
  assert.equal(unrelated.hide.textTarget,null);
  assert.equal(unrelated.placement.dialogueArea,null);
});

test('a chapter identified by Steam inherits the text box policy and keeps its legacy script stream', () => {
  const path = require('node:path');
  const {replay} = require('./helpers/hook-replay.cjs');
  const profile = profileFor({engine:'unity', steamAppId:'310360'});
  assert.equal(profile.gameKey,'higurashi-hou-ch1-onikakushi');
  assert.equal(profile.placement.dialogueArea,null);
  const {events} = replay(path.join(__dirname,'helpers/unity-replay/higurashi.jsonl'), {profile,name:'HigurashiEp01.exe'});
  assert.equal(events.filter(e => e.hookSource==='ひぐらしの声だけが…いやに騒がしい。').length,1);

  const host = new HookNative({},()=>{});
  host.profile = profileFor({engine:'unity',exe:'HigurashiEp09.exe'});
  host.process = {};
  const profiles = [];
  host.send = m => profiles.push(m);
  const ordinary = {code:'EHMF3@Assembly-CSharp:Assets.Scripts.Core.TextWindow:TextController:SetText:5:JIT:UNITY'};
  host.updateTextTarget([ordinary]);
  host.updateTextTarget([ordinary]);
  assert.equal(host.separateTextTarget,false,'legacy script still supplies the reader');
  assert.equal(host.bridgeProfile().textTarget,'unityTmp','the legacy script path also preserves TMP text');
  assert.deepEqual(profiles,[]);
});
