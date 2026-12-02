// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { HookNative } = require('../core/hook-native.cjs');
const { HookControl } = require('../core/hook-control.cjs');
const { profileFor } = require('../core/profiles/index.cjs');

test('the Watanagashi script line stays on screen when TMP redraws the text box', () => {
  const events = [];
  let now = 100000;
  const hook = new HookNative({}, event => events.push(event), () => {}, () => now);
  hook.trace = () => {};
  hook.profile = profileFor({engine: 'unity', exe: 'HigurashiEp02.exe'});
  const line = '……あれ。';
  const script = {id: 'script', name: 'MeguLitHigurashi', selected: true, sample: line};
  const setter = {id: 'tmp', name: 'TextMeshPro:TextMeshPro:g:String:String:String:String:', embeddable: true};
  hook.state.hookThreads = [script, setter];
  hook.process = {};
  let selected = script.id;
  hook.send = message => { if (message.type === 'select') selected = message.id; };
  const control = new HookControl({hooks: hook, state: {bound: true}, preferences: {hookHide: true}});
  control.plan = 'embed';
  hook.sourcePage({sourceName: script.name, text: line, higurashiGeneration: 1,
    higurashiLanguage: 1, higurashiMode: 0}, script.name);
  control.apply();
  now += 683;
  if (selected === setter.id) {
    hook.sourcePage({sourceName: setter.name, sourceCode: 'EXHMXF2@Unity.TextMeshPro:TMPro:TextMeshPro:set_text:1:JIT:UNITY',
      text: ('\\n　' + line).repeat(3)}, setter.name);
  }
  assert.deepEqual(events.filter(event => event.hookSource).map(event => event.hookSource), [line]);
  assert.equal(selected, script.id, 'redraws do not replace the source selected for dialogue');
  hook.select(setter.id, true);
  assert.equal(selected, setter.id, 'a manual selection still takes effect');
});

