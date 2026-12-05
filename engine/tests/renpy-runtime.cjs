// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {embeddedReply} = require('../../validation/helpers/embedded-reply.cjs');
const {writeTree} = require('../../validation/helpers/engine-fixtures.cjs');
const inkya = require('../../The Seed/renpy/inkya-lovecome/game.json');
const flowers = require('../../The Seed/renpy/flowers-blooming-at-the-end-of-summer/game.json');

function verifyJapaneseTrack(hook) {
  assert.equal(hook.scriptSync.observe('脚を引き摺る音と資料を片付ける音で、始めて講義が終ったことに気付いた。').kind,'narration');
  const greeting = 'こんにちは、授業は？';
  hook.emitSource(greeting,'live','RenPy',1);
  assert.deepEqual([hook.state.hookSource,hook.state.hookSpeaker,hook.state.hookSourceKind],[greeting,'シルビー','dialogue']);
  assert.equal(hook.scriptSync.observe('シルビー').kind,'speaker-name');
  const group = hook.scriptSync.choiceGroup(['今すぐ彼女に聞いてみよう']);
  assert.deepEqual(group.options.map(o=>[o.text,o.target]),[['今すぐ彼女に聞いてみよう','rightaway'],['あとで彼女に聞いてみよう','later']]);
}

require('./semantic-replay.cjs')('renpy',async({game,hook,refresh})=>{
  const scripts = path.join(game,'game');
  // GUI, screens, character definitions and localized messages from Ren'Py's
  // playable Tutorial (aa8c93c), reduced to a first NVL entry and an ADV entry.
  writeTree(scripts,require('./renpy-window-excerpt.json'));
  await refresh();
  const shown=['NVLスタイルゲームは、テキストが画面下部に位置するのではなく、このように画面全体を覆うゲームです。',
    'NVLモードからADVモードに移行するときは、トランジション効果を指定できます。'];
  const events=shown.map((text,i)=>({hookActive:true,hookSequence:i+1,hookSourceOrigin:'live',hookSource:text,
    hookSourceLayout:hook.scriptSync.observe(text).layout}));
  assert.deepEqual(events.map(({hookSourceLayout:v})=>v&&[v.x,v.y,v.w,v.h]),[[450,18,590,107],[268,585,744,135]]);
  if(require('../../services/cardinal/cdp.cjs').findBrowser()){
    const boxes=await require('../../validation/helpers/script-layout-reader.cjs')(events);
    assert.deepEqual(boxes.map(b=>[b.x,b.y,b.w]),[[450,18,590],[268,585,744]]);
  }
  fs.renameSync(scripts,path.join(game,'tutorial-probe'));
  for(const [file,{rows}] of Object.entries(require('./renpy-excerpts.json'))) {
    const lines=[];
    for(const [n,text] of rows) lines[n-1]=text;
    writeTree(scripts,{[file]:lines.join('\n')});
  }
  await refresh(inkya);
  verifyJapaneseTrack(hook);
  const model = hook.scriptSync;
  const spoken = model.observe('ここは…どこ……あなたがゲームに没入するために必要な情報は…どこ…ここ…？');
  assert.deepEqual([spoken.kind,spoken.voice],['narration','v/c_7.mp3']);
  assert.match(spoken.id,/chapter_main\.rpy#129:/);
  assert.equal(model.observe('……僕は番井(つがい)と言います。哲学科の3年です').speaker,'つがい');
  const marked = model.observe('ていうか、スリーブ恋チョ魔のまな板ワカメとかｗｗｗ不良在庫でしょｗｗそれカードコロシアムの不幸袋にでも入ってたんですか（笑）');
  assert.deepEqual(marked.readings.map(r=>[marked.text.slice(r.start,r.end),r.reading]),[['恋チョ魔','こいちょま'],['不幸袋','ふこうぶくろ']]);
  assert.equal(model.observe('Start by playing some music.').kind,'comment');
  assert.deepEqual(model.choiceGroup(['全部あり']).options.map(o=>o.text),['全部あり','主人公以外あり','全部なし','細かく設定する！']);
  assert.equal(model.choiceGroup(['私','ワイ']).options.length,5);
  const custom='はあ……ここは、私が行くしかない。恐る恐る焼却炉の方へ向かうと、';
  assert.deepEqual(await embeddedReply(hook,custom,'动态译文'),{id:1,translated:'动态译文'});
  hook.deliverSource(custom,'live','RenPy',2,{type:'hookSource',sourceName:'RenPy'});
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind],[custom,'unknown']);

  fs.renameSync(scripts,path.join(game,'source-backup'));
  // Selected SDK 8.3.7 AST nodes, reserialized in RPC2 slot 1 for a small CI fixture.
  for(const [file,{excerpt}] of Object.entries(require('./renpy-compiled-excerpts.json'))) {
    writeTree(scripts,{[file]:Buffer.from(excerpt,'base64')});
  }
  await refresh(flowers);
  verifyJapaneseTrack(hook);
  fs.renameSync(scripts,path.join(game,'compiled-backup'));
  for(const seed of [flowers,inkya]) {
    await refresh(seed);
    assert.equal(hook.scriptSync,null);
    hook.emitSource(custom,'live','RenPy',3);
    assert.equal(hook.state.hookSource,custom);
  }

  // The SDK's default source can pair with a Japanese translation in a renamed file.
  const excerpts=require('./renpy-excerpts.json');
  for(const file of ['script.rpy','tl/japanese/script.rpy']){
    const lines=[];for(const [n,text] of excerpts[file].rows)lines[n-1]=text;
    writeTree(scripts,{[file.replace('tl/japanese/script.rpy','tl/japanese/all_dialogue.rpy')]:lines.join('\n')});
  }
  await refresh();
  verifyJapaneseTrack(hook);

  fs.renameSync(scripts,path.join(game,'relocated-backup'));
  const prompt='どちらにしますか。';
  const observed=['正面へ進む','まっすぐ帰る','ミナに話す'];
  writeTree(scripts,{
    'script.rpy':`label start:
    "${prompt}" id default_prompt
    menu:
        "正面へ進む":
            jump forward
        "まっすぐ帰る":
            jump back
        "閉じている入口" if False:
            pass
        "[friend]に話す":
            pass
`,
    'tl/japanese/script.rpy':`translate japanese default_prompt:
    # "${prompt}"
    "こちらは追加翻訳です。"
`
  });
  await refresh();
  assert.equal(hook.scriptSync.choiceGroup(observed),null);
  hook.emitSource(prompt,'live','RenPy',4);
  assert.equal(hook.state.hookSource,prompt);
  const options=hook.scriptSync.choiceGroup(observed)?.options;
  assert.deepEqual(options?.map(o=>[o.text,o.target]),[[observed[0],'forward'],[observed[1],'back'],[observed[2],undefined]]);
  assert.equal(hook.scriptSync.observe('閉じている入口'),undefined);
  assert.equal(hook.scriptSync.choiceGroup(['未知の選択肢だけ']),null);
  hook.choice=hook.newChoiceCapture();
  hook.choice.options=()=>observed;
  hook.requestChoices(0,true,observed.map((text,i)=>({text,box:{x:0,y:i*10,w:10,h:10}})));
  assert.deepEqual(hook.state.hookChoices?.items.map(o=>o.text),observed);
  assert.equal(hook.semanticTranslation(observed[2],true),false,'the choice overlay has its own translation path');
  assert.equal(hook.semanticTranslation(observed[2]),false);
  const selected={type:'hookSource',origin:'live',sourceName:'RenPy'};
  hook.emitSource(observed[2],'live','RenPy',5,selected);
  assert.equal(hook.state.hookSource,prompt);
  assert.equal(hook.state.hookObservationKind,'choice');
  const live='差分で加わった次の台詞です。';
  hook.emitSource(live,'live','RenPy',6,selected);
  assert.equal(hook.state.hookSource,live);
  assert.equal(hook.state.hookChoices,null);
  assert.equal(hook.scriptSync.choiceGroup([observed[0],'環境を設定する']),null);

  // Two choices can share a label. Each requires its own physical rectangle.
  hook.choiceOptions=['続ける','続ける'];
  hook.state.hookChoices={scriptGroup:true,geometryPending:true};
  const box=y=>({text:'続ける',x0:10,y0:y,x1:30,y1:y+10});
  hook.choiceBoxes({sw:800,sh:600,items:[box(20),box(20)]});
  assert.equal(hook.state.hookChoices.geometryPending,true);
  hook.choiceBoxes({sw:800,sh:600,items:[box(20),box(40)]});
  assert.deepEqual(hook.state.hookChoices.items.map(item=>item.y0),[20,40]);
}).catch(e=>{console.error(e);process.exitCode=1;});
