// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {softpalPair,gbk}=require('../../validation/helpers/engine-fixtures.cjs');

function words(...values){
  const bytes=Buffer.alloc(values.length*4);
  values.forEach((value,i)=>bytes.writeUInt32LE(value,i*4));
  return bytes;
}

function writePair(game,entries,format,menu=false){
  const {src,text}=softpalPair(entries,format);
  for(let i=24;i+8<=src.length;i+=4){
    if(src.readUInt32LE(i)!==0x10017||src.readUInt32LE(i+4)!==0x20002)continue;
    src.writeUInt32LE(0x1001f,i-8);
    src.writeUInt32LE(0x1001f,i-16);
  }
  const code=menu?Buffer.concat([src.subarray(0,96),words(0x10017,0x60001),src.subarray(96),words(0x10017,0x60003)]):src;
  fs.writeFileSync(path.join(game,'SCRIPT.SRC'),code);
  fs.writeFileSync(path.join(game,'TEXT.DAT'),text);
}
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
  writePair(game,[
    {kind:'say',text:'こんにちは。',name:'葵'},
    {kind:'say',text:'さようなら。'},
    {kind:'choice',text:'<c#ff0000></c>'},
    {kind:'choice',text:'進む'},
  ],{plain:true},true);
  await refresh();
  hook.emitSource('さようなら。','live','Softpal',2);
  assert.deepEqual(hook.scriptSync.choiceGroup(['進む']).options.map(o=>o.text),['進む']);
  writePair(game,[{kind:'say',text:'好久不见。',name:'少女'},{kind:'say',text:'ASCII line.'}],{enc:gbk,plain:false});
  await refresh();
  assert.equal(hook.scriptSync.observe('好久不见。').speaker,'少女');
  assert.equal(hook.scriptSync.observe('ASCII line.').kind,'narration');
  // The same installation can still provide hook text when its table is unavailable.
  fs.rmSync(path.join(game,'TEXT.DAT'));
  await refresh(require('../../The Seed/softpal/tokei-jikake-no-leyline-1/game.json'));
  assert.equal(hook.scriptSync,null);hook.emitSource('差し替えた場面','live','Softpal',3);
  assert.equal(hook.state.hookSource,'差し替えた場面');
}).catch(e=>{console.error(e);process.exitCode=1;});
