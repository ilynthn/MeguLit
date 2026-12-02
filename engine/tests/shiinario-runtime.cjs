// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const sample=require('./shiinario-ayakashi.json');
const F=require('../../validation/helpers/engine-fixtures-g2.cjs');
const garbro=require('../../services/original-engines/garbro.cjs');
const {embeddedReply}=require('../../validation/helpers/embedded-reply.cjs');
const {bind}=require('../../services/script-model.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');
require('./semantic-replay.cjs')('shiinario',async({game,hook,refresh})=>{
  process.env.MEGULIT_GARBRO_CACHE=path.join(game,'archive-cache');
  const archive=path.join(game,'AYA_T.WAR');
  // Exercise the same extraction manifest as the trial's WARC 1.5.
  fs.writeFileSync(archive,F.warcKeyed(5));
  const root=garbro.cacheDir(archive);
  fs.mkdirSync(root,{recursive:true});
  const done=path.join(root,'done.json');
  for(const [file,{slices}] of Object.entries(sample)){
    const program=Buffer.alloc(Math.max(...slices.map(([at,s])=>at+Buffer.from(s,'base64').length)));
    for(const [at,s] of slices)Buffer.from(s,'base64').copy(program,at);
    fs.writeFileSync(path.join(root,file),program);
  }
  fs.writeFileSync(done,JSON.stringify({files:['missing.SCN',...Object.keys(sample)]}));
  await refresh();
  const line='「ここ、は……」';
  hook.emitSource(line,'live','ShiinaRio',1);
  assert.deepEqual([hook.state.hookSourceKind,hook.state.hookSpeaker,hook.state.hookScriptId],
    ['dialogue','涼一','AYA_T.WAR/CO0102A.SCN#15d7']);
  assert.equal(hook.scriptSync.observe(line).voice,'v/SOU0003.ogv');
  assert.equal(hook.scriptSync.observe('涼一').kind,'speaker-name');
  const row=hook.scriptSync.observe('俺は今、重要な選択を迫られていた。\n　一つは辛く、一つは易しい。');
  assert.equal(row.kind,'narration');
  assert.deepEqual(row.readings.map(s=>[row.text.slice(s.start,s.end),s.reading]),[['易','やさ']]);
  assert.deepEqual(hook.scriptSync.choiceGroup(['起き上がる']).options.map(o=>[o.text,o.target]),
    [['起き上がる','t/CO0102a.scn'],['起き上がらない','t/CO0102b.scn']]);
  assert.equal((await embeddedReply(hook,'動的な台詞です','回放译文')).translated,'回放译文');
  const scene=path.join(root,'CO0102A.SCN'),updated=fs.readFileSync(scene);
  const oldVoice=Buffer.from('v\\SOU0003.ogv'),newVoice=Buffer.from('v\\SOU9003.ogv');
  const offset=updated.indexOf(oldVoice);
  assert.ok(offset>=0);
  newVoice.copy(updated,offset);
  fs.writeFileSync(scene,updated);
  fs.utimesSync(scene,new Date(1000),new Date(1000));
  await bind(hook,path.dirname(game),path.join(game,'game.exe'),profileFor({engine:'shiinario'}),false);
  assert.equal(hook.scriptSync.observe(line).voice,'v/SOU9003.ogv');
  fs.writeFileSync(path.join(root,'scene.txt'),'');
  fs.writeFileSync(done,JSON.stringify({files:['scene.txt']}));
  await refresh();assert.equal(hook.scriptSync,null);
  hook.emitSource(line,'live','ShiinaRio',2);assert.equal(hook.state.hookSource,line);
}).catch(e=>{console.error(e);process.exitCode=1;});
