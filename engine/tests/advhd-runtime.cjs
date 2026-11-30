// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const fixture=require('./advhd-yozora.json'),F=require('../../validation/helpers/engine-fixtures-f4a.cjs');
const reader=require('../../services/original-engines/advhd.cjs');
const {embeddedReply}=require('../../validation/helpers/embedded-reply.cjs');
const seed=require('../../The Seed/advhd/discord-under-the-moon/game.json');
function arc(){
  const index=[],chunks=[];let offset=0;
  for(const [name,{slices}] of Object.entries(fixture)){
    const data=Buffer.alloc(Math.max(...slices.map(([at,v])=>at+Buffer.from(v,'base64').length)));
    for(const [at,v] of slices)Buffer.from(v,'base64').copy(data,at);
    index.push(F.u32(data.length),F.u32(offset),Buffer.from(name+'\0','utf16le'));
    chunks.push(data.map(b=>(b<<2)|(b>>6)));offset+=data.length;
  }
  const directory=Buffer.concat(index);
  return Buffer.concat([F.u32(chunks.length),F.u32(directory.length),directory,...chunks]);
}
require('./semantic-replay.cjs')('advhd',async({game,hook,refresh})=>{
  const file=path.join(game,'Rio.arc');
  fs.writeFileSync(file,arc());await refresh(seed);
  const text='『暁斗！　外見て、外！』';
  hook.emitSource(text,'live','AdvHD',1);
  assert.deepEqual([hook.state.hookSource,hook.state.hookSpeaker,hook.state.hookScriptId],[text,'ひかり','yozora_com_000.ws2#966']);
  assert.equal(hook.scriptSync.observe(text).voice,'C_HIKA_0001.OGG');
  assert.equal(hook.scriptSync.observe('暁斗').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('けど、その向こうに星が瞬くのを見て、一気に目が冴えた。').kind,'narration');
  assert.deepEqual(hook.scriptSync.choiceGroup(['ひかり','沙夜']).options.map(o=>[o.text,o.target]),[['ひかり','YOZORA_COM_A_101A_A'],['沙夜','YOZORA_COM_A_101A_B']]);
  assert.equal((await embeddedReply(hook,'パッチの新しい正文です','补丁译文')).translated,'补丁译文');
  // The older WSC edition still goes through the existing archive and hook path.
  fs.writeFileSync(file,F.willArc({WSC:{s01:F.wsc('ひなた','「おはよう」','風が吹いた。')}}));
  await refresh(seed);assert.equal(hook.scriptSync,null);
  const original=reader.engine.scenes(game)[0];
  const rows=reader.engine.parse(original.read()).lines;
  assert.ok(rows.includes('「おはよう」'));hook.emitSource(rows[1],'live','AdvHD',2);assert.equal(hook.state.hookSource,rows[1]);
}).catch(e=>{console.error(e);process.exitCode=1;});
