// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {embeddedReply}=require('../../validation/helpers/embedded-reply.cjs');
const {bind}=require('../../services/script-model.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');
require('./semantic-replay.cjs')('tyrano',async({game,hook,refresh})=>{
  const root=path.join(game,'data/scenario');
  fs.mkdirSync(root,{recursive:true});fs.mkdirSync(path.join(game,'tyrano/libs'),{recursive:true});
  for(const [name,{rows}] of Object.entries(require('./tyrano-iroha.json'))){
    const lines=[];for(const [n,text] of rows)lines[n-1]=text;
    fs.writeFileSync(path.join(root,name),lines.join('\n'));
  }
  const seed=require('../../The Seed/tyrano/irohanihoheto/game.json');
  await refresh(seed);
  const prose='「……中原さんが気になるけれど」';
  hook.emitSource(prose,'live','TyranoScript',1);
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[prose,'dialogue','泉']);
  assert.match(hook.state.hookScriptId,/^naka_main\.ks#53:/);
  assert.equal(hook.scriptSync.observe('倉田').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('「泉君、候補者探しに進展はあったかな？」').voice,'ten/ten_n_1.ogg');
  assert.equal(hook.scriptSync.observe('ぱっと頭に思い浮かんだ人物はまさかの中原さん……。').kind,'narration');
  const colored=hook.scriptSync.observe('「ふぅ……」');
  assert.equal(colored.speaker,'芥川');
  assert.deepEqual(colored.colors,[{start:0,end:colored.text.length,color:'#6a82e6'}]);
  const ruby=hook.scriptSync.observe('「見事に餌に食いついた。\n中に入れば容易いものだ」');
  assert.deepEqual(ruby.readings.map(s=>[ruby.text.slice(s.start,s.end),s.reading]),[['容易','たやす']]);
  assert.deepEqual(hook.scriptSync.choiceGroup(['断る']).options.map(o=>[o.text,o.target]),[['断る','kotowaru'],['悩む','nayamu']]);
  assert.equal(hook.scriptSync.observe('本編開始').kind,'comment');
  const unknown='「改名したあとの新しい台詞です！」';
  assert.deepEqual(await embeddedReply(hook,unknown,'测试译文'),{id:1,translated:'测试译文'});
  hook.deliverSource(unknown,'live','TyranoScript',2,{type:'hookSource',sourceName:'TyranoScript'});
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind],[unknown,'unknown']);
  // A format case for V5 lang_set dictionaries, independent of the Japanese-only release.
  const langDir=path.join(game,'data/others/lang');fs.mkdirSync(langDir,{recursive:true});
  fs.writeFileSync(path.join(langDir,'ch.json'),JSON.stringify({scenes:{'naka_main.ks':{scenario:{[prose]:'剧本译文'}}}}));
  await refresh(seed);assert.equal(hook.scriptSync.observe(prose).langs['zh-Hans'],'剧本译文');
  const engineRoot=path.dirname(game),exe=path.join(game,'game.exe');
  const selected=profileFor({engine:'tyrano',exe,exeSha256:seed.builds[0],prints:seed.prints});
  fs.rmdirSync(path.join(game,'tyrano/libs'));
  await bind(hook,engineRoot,exe,selected,false);
  assert.equal(hook.scriptSync,null);
  const marker=path.join(game,'tyrano/tyrano.base.js');
  fs.writeFileSync(marker,'');
  await bind(hook,engineRoot,exe,selected,false);
  assert.equal(hook.scriptSync.observe(prose).kind,'dialogue');
  fs.unlinkSync(marker);
  await bind(hook,engineRoot,exe,selected,false);
  assert.equal(hook.scriptSync,null);
  fs.renameSync(root,path.join(game,'unavailable'));
  await refresh(seed);assert.equal(hook.scriptSync,null);
  hook.emitSource(prose,'live','TyranoScript',3);assert.equal(hook.state.hookSource,prose);
}).catch(e=>{console.error(e);process.exitCode=1;});
