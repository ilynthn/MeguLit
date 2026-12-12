// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {qliePack,sjis}=require('../../validation/helpers/engine-fixtures-c.cjs');
require('./semantic-replay.cjs')('qlie',async({game,hook,refresh})=>{
  const fixture=require('./qlie-signal-heart.json');
  for(const scene of fixture){
    const file=path.join(game,scene.name), rows=Array(scene.lines.at(-1)[0]).fill('');
    for(const [line,bytes] of scene.lines)rows[line-1]=Buffer.from(bytes,'base64').toString('latin1');
    fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,rows.join('\r\n'),'latin1');
  }
  await refresh();
  const text='「あろはーおえー」';
  hook.emitSource(text,'live','QLIE',1);
  assert.equal(hook.state.hookScriptFields?.voice,'fat_0001');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[text,'dialogue','父']);
  const line=hook.scriptSync.observe(text);
  assert.equal(line.voice,'fat_0001');
  assert.equal(line.id,fixture[0].name+'#112');
  assert.equal(hook.scriptSync.observe('なあ……この世に神様っていると思うか？').kind,'narration');
  assert.equal(hook.scriptSync.observe('父').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('変数宣言').kind,'comment');
  for(const prompt of ['タイトルに戻りますか？','ゲームを終了しますか？']){
    assert.equal(hook.scriptSync.observe(prompt).kind,'ui');
    assert.equal(hook.semanticTranslation(prompt,true,true),false);
  }
  const rubyLine=hook.scriptSync.observe('瑛が氷上を必死に宥める。');
  assert.deepEqual(rubyLine.readings,[{start:8,end:9,reading:'なだ'}]);
  assert.equal(rubyLine.kind,'narration');
  assert.equal(rubyLine.id,fixture.at(-1).name+'#335');
  assert.equal(hook.scriptSync.groups.length,0);
  // An unreadable higher-priority pack can replace these scenes.
  fs.writeFileSync(path.join(game,'data9.pack'),Buffer.alloc(32));
  for(const slug of ['tenshi-no-tamago','signal-heart-plus']){
    await refresh(require('../../The Seed/qlie/'+slug+'/game.json'));
    assert.equal(hook.scriptSync,null);hook.emitSource('差し替えた場面','live','QLIE',2);
    assert.equal(hook.state.hookSource,'差し替えた場面');
  }
  fs.unlinkSync(path.join(game,'data9.pack'));
  const data=path.join(game,'GameData'),loose=path.join(data,'scenario');
  fs.mkdirSync(loose,{recursive:true});
  const body='これからどうしますか。',shared='相談する';
  const menu=second=>sjis(body+'\r\n^select,'+shared+','+second+'\r\n');
  fs.writeFileSync(path.join(data,'data0.pack'),qliePack({'s01.s':menu('すぐ帰る')},{version:'3.1'}));
  fs.writeFileSync(path.join(loose,'s01.s'),menu('待ってみる'));
  await refresh();
  hook.emitSource(body,'live','QLIE',3);
  assert.deepEqual(hook.scriptSync.choiceGroup([shared]).options.map(o=>o.text),[shared,'待ってみる']);
  assert.equal(hook.scriptSync.choiceGroup(['すぐ帰る']),null);
}).catch(e=>{console.error(e);process.exitCode=1;});
