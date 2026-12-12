// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./semantic-replay.cjs')('majiro',async({game,hook,refresh})=>{
  const fixture=require('./majiro-orange.json');
  // Contiguous code excerpts from the trial. The tiny MJO envelopes only carry those bytes.
  for(const scene of fixture){
    const code=Buffer.concat(scene.ranges.map(([,bytes])=>Buffer.from(bytes,'base64')));
    const header=Buffer.alloc(32);header.write('MajiroObjV1.000');header.writeUInt32LE(code.length,28);
    fs.writeFileSync(path.join(game,scene.name),Buffer.concat([header,code]));
  }
  await refresh();
  const text='「今日も、バタバタしてたな……」';
  hook.emitSource(text,'live','Majiro',1);
  assert.equal(hook.state.hookScriptFields?.speaker,'浩紀');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSource,hook.state.hookSpeaker,hook.state.hookSourceKind],[text,'浩紀','dialogue']);
  assert.equal(hook.scriptSync.observe('浩紀').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('家に戻ってきて、俺は少し疲れがどっときていた。').kind,'narration');
  const voiced=hook.scriptSync.observe('「ぶー……\nそこまで言わなくてもいいじゃない……」');
  assert.deepEqual([voiced.speaker,voiced.voice],['真澄','VMA0228']);
  const group=hook.scriptSync.choiceGroup(['自分で介抱する']);
  assert.deepEqual(group.options.map(o=>[o.text,o.target]),[['自分で介抱する','op_006a'],['師匠達に任せる','op_006b']]);
  const line=hook.scriptSync.observe('俺――更級　浩紀は、教職を目指して大学生活を送っているハズです。');
  assert.deepEqual(line.readings.map(s=>[line.text.slice(s.start,s.end),s.reading]),[['更級','さらしな'],['浩紀','ひろき']]);
  assert.equal(hook.semanticTranslation('VMA0228'),false);
  for(const scene of fixture)fs.writeFileSync(path.join(game,scene.name),Buffer.from('unsupported'));
  for(const slug of ['orange-memories','primary-step']){
    await refresh(require('../../The Seed/majiro/'+slug+'/game.json'));
    assert.equal(hook.scriptSync,null);hook.emitSource('差し替えた場面','live','Majiro',2);
    assert.equal(hook.state.hookSource,'差し替えた場面');
  }
}).catch(e=>{console.error(e);process.exitCode=1;});
