// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./semantic-replay.cjs')('softpal',async({game,hook,refresh})=>{
  // Original instruction and table offsets. Unused text is blanked in the decrypted table.
  const fixture=JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync(path.join(__dirname,'softpal-leyline.gz'))));
  fs.writeFileSync(path.join(game,'SCRIPT.SRC'),Buffer.from(fixture.src,'base64'));
  fs.writeFileSync(path.join(game,'TEXT.DAT'),Buffer.from(fixture.text,'base64'));
  fs.writeFileSync(path.join(game,'FILE.DAT'),Buffer.from(fixture.file,'base64'));
  await refresh();
  const text='「……あれ、あった」';
  hook.emitSource(text,'live','Softpal',1);
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[text,'dialogue','満琉']);
  assert.equal(hook.scriptSync.observe(text).voice,'VO_MITSUYOSHI0001');
  assert.equal(hook.scriptSync.observe('「迂闊に触るべきでは、ありませんね」').voice,'VO_USIO0001');
  assert.equal(hook.state.hookScriptId,'script.src@443b8');
  assert.equal(hook.scriptSync.observe('満琉').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('その学園は、唐突に姿を現した。').kind,'narration');
  const ruby=hook.scriptSync.observe('「ああ、しばらくは様子を見てみよう。宝物庫の結界が崩壊したのだ、これから遺品のトラブルが増える」');
  assert.deepEqual(ruby.readings.map(s=>[ruby.text.slice(s.start,s.end),s.reading]),[['遺品','ミスト']]);
  assert.deepEqual(hook.scriptSync.choiceGroup(['初めまして']).options.map(o=>o.text),['これは何の像ですか？','君は誰？','初めまして']);
  assert.equal(hook.semanticTranslation('■■■■■■■■■■■■■'),false);
  // The same installation can still provide hook text when its table is unavailable.
  fs.rmSync(path.join(game,'TEXT.DAT'));
  await refresh(require('../../The Seed/softpal/tokei-jikake-no-leyline-1/game.json'));
  assert.equal(hook.scriptSync,null);hook.emitSource('差し替えた場面','live','Softpal',2);
  assert.equal(hook.state.hookSource,'差し替えた場面');
}).catch(e=>{console.error(e);process.exitCode=1;});
