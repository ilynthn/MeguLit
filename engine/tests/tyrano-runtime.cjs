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
  // Compose two original window macros and two body lines from the release
  // into one transition. The canvas and default typography are fixture inputs.
  const config=path.join(game,'data/system/Config.tjs');
  fs.mkdirSync(path.dirname(config),{recursive:true});
  fs.writeFileSync(config,';scWidth=1280\n;scHeight=720\n;defaultFontSize=28\n;defaultLineSpacing=8\n');
  const probe=['「でも、出てくれれば絶対に盛り上がると思うんだよね……」','「声、掛けられたらいいな……」','動的な位置です。'];
  fs.writeFileSync(path.join(root,'window.ks'),['@会話on',probe[0],'@会話2on',probe[1],
    '[position layer=message1 left="&f.x"]',probe[2]].join('\n'));
  await refresh(seed);
  hook.setProfile(selected);
  assert.equal(hook.scriptSync.observe(prose).layout?.y,528,'original scene after its opening window macro');
  const events=probe.map((s,i)=>{
    hook.emitSource(s,'live','TyranoScript',20+i);
    return {hookSource:s,hookSourceLayout:hook.state.hookSourceLayout,hookSequence:20+i,hookActive:true,hookSourceOrigin:'live'};
  });
  assert.deepEqual(events.map(e=>e.hookSourceLayout),[
    {client:[1280,720],x:120,y:528,w:1090,h:120,size:28,step:36},
    {client:[1280,720],x:70,y:30,w:1150,h:620,size:28,step:36},null]);
  if(require('../../services/cardinal/cdp.cjs').findBrowser()){
    const [normal,upper]=await require('../../validation/helpers/script-layout-reader.cjs')(events);
    assert.deepEqual([normal.x,normal.y,normal.w,upper.x,upper.y,upper.w],[120,528,1090,70,30,1150]);
  }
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
