// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const sample=require('./fvp-world.json');
const seed=slug=>require('../../The Seed/fvp/'+slug+'/game.json');
require('./semantic-replay.cjs')('fvp',async({game,hook,refresh})=>{
  const b=Buffer.alloc(sample.size);
  for(const [at,s] of sample.slices)Buffer.from(s,'base64').copy(b,at);
  fs.writeFileSync(path.join(game,'World.hcb'),b);
  await refresh(seed('irotoridori-no-sekai'));
  const speech='――皆さん、席についてください';
  hook.emitSource(speech,'live','FVP',1);
  assert.equal(hook.state.hookScriptFields?.speaker,'担任教師');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[speech,'dialogue','担任教師']);
  assert.equal(hook.scriptSync.observe('担任教師').kind,'speaker-name');
  const spoken=hook.scriptSync.observe('「違います！」');
  assert.deepEqual([spoken.kind,spoken.voice],['dialogue','002002490']);
  assert.equal(hook.scriptSync.observe('澪は小走りに厨房へと。').kind,'narration');
  const ruby=hook.scriptSync.observe('涼風に舞い、');
  assert.deepEqual(ruby.readings,[{start:0,end:2,reading:'すずかぜ'}]);
  assert.equal(hook.scriptSync.choiceGroup(['加奈','澪']).options[0].targetKind,'byte');
  assert.deepEqual(hook.scriptSync.choiceGroup(['加奈','澪']).options.map(o=>[o.text,o.target]),[
    ['加奈','World.hcb#e11fe'],['澪','World.hcb#e2311'],['つかさ','World.hcb#e3192'],['あゆむ','World.hcb#e83bd']]);
  // A packaged translation belongs to the existing paired reader.
  fs.writeFileSync(path.join(game,'cnpack'),Buffer.alloc(4));
  for(const slug of ['irotoridori-no-hikari-hd','irotoridori-no-hikari-chs','irotoridori-no-sekai']) {
    await refresh(seed(slug));assert.equal(hook.scriptSync,null);
    hook.emitSource(speech,'live','FVP',2);assert.equal(hook.state.hookSource,speech);
  }
}).catch(e=>{console.error(e);process.exitCode=1;});
