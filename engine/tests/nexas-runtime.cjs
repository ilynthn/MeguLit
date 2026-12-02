// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const sample=require('./nexas-aikiss.json');
const {embeddedReply}=require('../../validation/helpers/embedded-reply.cjs');
const {sjis}=require('../../validation/helpers/engine-fixtures.cjs');
const seed=require('../../The Seed/nexas/ai-kiss-3-sexy/game.json');
function word(n){const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;}
function excerpt({bare=false,decorated=false}={}){
  // Keep the original instruction and string indices; unused slots carry no game data.
  const code=Buffer.alloc(850*8);
  for(const [at,b64] of sample.code)Buffer.from(b64,'base64').copy(code,at*8);
  const strings=Array.from({length:24},()=>Buffer.alloc(0));
  for(const [index,b64] of sample.strings)strings[index]=Buffer.from(b64,'base64');
  if(decorated)strings[5]=sjis('　@r春菜@はるな@　');
  const program=bare?Buffer.concat([code.subarray(806*8,807*8),code.subarray(228*8,238*8),code.subarray(809*8,840*8)]):code;
  return Buffer.concat([...(bare?[]:[word(0)]),word(program.length/8),program,
    word(strings.length),...strings.flatMap(s=>[s,Buffer.alloc(1)])]);
}
require('./semantic-replay.cjs')('nexas',async({game,hook,refresh})=>{
  const dir=path.join(game,'script');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,sample.scene),excerpt());
  await refresh(seed);
  const line='「蓮君……蓮君。わたしの声が聞こえていますか……」';
  hook.emitSource(line,'live','NeXAS',1);
  assert.deepEqual([hook.state.hookSourceKind,hook.state.hookSpeaker,hook.state.hookScriptId],['dialogue','謎の声','01_01_00.bin#237']);
  assert.equal(hook.scriptSync.observe(line).voice,'37020000');
  assert.equal(hook.scriptSync.observe('謎の声').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('声が、聞こえる。\nここは一体……俺は、今どうなって……。').kind,'narration');
  assert.deepEqual(hook.scriptSync.choiceGroup(['１・ちょっと教えて欲しい']).options.map(o=>o.text),
    ['１・ちょっと教えて欲しい','２・当然みんなの事はちゃんと知ってる']);
  assert.equal(hook.scriptSync.observe('最初に戻りました'),undefined);
  const extra='パッチで加わった台詞です';
  assert.equal((await embeddedReply(hook,extra,'补丁台词')).translated,'补丁台词');
  fs.writeFileSync(path.join(dir,sample.scene),excerpt({bare:true,decorated:true}));
  await refresh(seed);
  assert.equal(hook.scriptSync.observe(line).speaker,'春菜');
  assert.equal(hook.scriptSync.observe('春菜').kind,'speaker-name');
  assert.deepEqual(hook.scriptSync.choiceGroup(['１・ちょっと教えて欲しい']).options.map(o=>o.text),
    ['１・ちょっと教えて欲しい','２・当然みんなの事はちゃんと知ってる']);
  fs.renameSync(dir,path.join(game,'unavailable'));
  await refresh(seed);assert.equal(hook.scriptSync,null);
  hook.emitSource(line,'live','NeXAS',2);assert.equal(hook.state.hookSource,line);
}).catch(e=>{console.error(e);process.exitCode=1;});
