// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fixture = require('./malie-senshinkan.json');
const malie = require('../../services/original-engines/malie.cjs');
const {embeddedReply} = require('../../validation/helpers/embedded-reply.cjs');
const {bind}=require('../../services/script-model.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');
const {executable}=require('../../services/original-engines/rust-reader.cjs');

function word(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}
function block(bytes) { return Buffer.concat([word(bytes.length),bytes]); }
function sparse(entries, pad) {
  const size = Math.max(...entries.map(([at, bytes])=>Number(at)+bytes.length));
  const result = Buffer.alloc(size,pad);
  for (const [at,bytes] of entries) bytes.copy(result,Number(at));
  return result;
}
// Original instruction addresses, string pointers and message indices in a reduced EXEC.
function execSample() {
  const code = sparse(fixture.code.map(([at,hex])=>[at,Buffer.from(hex,'hex')]),0x0b);
  const data = sparse(Object.entries(fixture.strings).map(([at,text])=>[at,Buffer.from(text+'\0','utf16le')]),0);
  const functions = fixture.functions.flatMap(({name,id,flags,pc})=>{
    const text = Buffer.from(name+'\0','utf16le');
    return [word(0x80000000+text.length),text,word(id),word(flags),word(pc)];
  });
  let offset=0;
  const pool=[], table=[];
  const count=Math.max(...Object.keys(fixture.messages).map(Number))+1;
  for (let i=0;i<count;i++) {
    const bytes=Buffer.from(fixture.messages[i]||'','utf16le');
    table.push(word(offset),word(bytes.length));
    pool.push(bytes);
    offset+=bytes.length;
  }
  const messages=Buffer.concat([word(count),...table,block(Buffer.concat(pool))]);
  return {program:Buffer.concat([word(0),word(1492),word(fixture.functions.length),...functions,
    word(0),block(data),block(code),messages]),messages};
}

function dynamicMenu(){
  const caption=Buffer.from('進む\0','utf16le');
  const data=Buffer.from('窓を開く。\r\n外は静かだ。','utf16le');
  const op=(id,n)=>Buffer.concat([Buffer.from([id]),word(n)]);
  const call=(id,count)=>Buffer.concat([op(3,id),Buffer.from([count])]);
  const frame=(command,flags,value)=>Buffer.concat([value,op(8,flags),op(8,command),op(8,0),call(2,4)]);
  const code=Buffer.concat([op(8,0),call(1,1),frame(115,0,op(8,0)),frame(116,0,op(12,0)),
    frame(116,1,Buffer.from([6])),frame(117,0,op(8,0)),call(3,0)]);
  const functions=['maliescenario','_ms_message','FrameLayer_SendMessage','System_GetResult'].flatMap((name,i)=>{
    const w=Buffer.from(name+'\0','utf16le');
    return [word(0x80000000+w.length),w,word(i),word(0),word(i===0?0:code.length)];
  });
  return Buffer.concat([word(0),word(1492),word(4),...functions,word(0),block(caption),block(code),
    word(1),word(0),word(data.length),block(data)]);
}

require('./semantic-replay.cjs')('malie',async({game,hook,refresh})=>{
  const file=path.join(game,'exec.dat');
  const {program,messages}=execSample();
  fs.writeFileSync(file,program);
  await refresh();
  const narration=hook.scriptSync.observe('好きな男の人のタイプは強い人――');
  assert.deepEqual([narration.kind,narration.speaker,narration.voice],['narration',undefined,'v_mzk0001']);
  const next=hook.scriptSync.observe('そんな風に思っている女の子は、いったいどれくらいいるんだろう。');
  assert.deepEqual([next.id,next.voice],['exec.dat#129d/1','v_mzk0002']);
  const ruby=hook.scriptSync.observe('答えは否。どれだけ時代が進み、どれだけ価値観が多様化しても、それだけは変わらない女の真実。');
  assert.deepEqual(ruby.readings,[{start:3,end:4,reading:'ノー'}]);
  const body='「――四四八」';
  hook.emitSource(body,'live','Malie',1);
  assert.deepEqual([hook.state.hookSourceKind,hook.state.hookSpeaker,hook.state.hookScriptId],
    ['dialogue','晶','exec.dat#4c6b/0']);
  assert.equal(hook.scriptSync.observe('晶').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('■シナリオ開始').kind,'comment');
  assert.equal((await embeddedReply(hook,'■シナリオ開始','调试文字')).translated,'');
  assert.deepEqual(hook.scriptSync.choiceGroup(['少しな']).options.map(o=>o.text),['少しな','全然']);
  assert.equal((await embeddedReply(hook,'差分の追加台詞','回放译文')).translated,'回放译文');

  fs.writeFileSync(file,dynamicMenu());
  await refresh();
  const scene='窓を開く。\n外は静かだ。';
  assert.equal(hook.scriptSync.observe(scene).kind,'narration');
  hook.emitSource(scene,'live','Malie',2);
  assert.equal(hook.state.hookSource,scene);
  const observed=['進む','読み続ける'];
  assert.equal(hook.scriptSync.choiceGroup([observed[1]]),null);
  hook.choice=hook.newChoiceCapture();
  hook.choice.options=()=>observed;
  hook.requestChoices(0,true,observed.map((text,i)=>({text,box:{x:0,y:i*10,w:10,h:10}})));
  assert.deepEqual(hook.state.hookChoices?.items.map(option=>option.text),observed);
  assert.equal(hook.semanticTranslation(observed[1],true),false);
  const engineRoot=path.dirname(game),exe=path.join(game,'game.exe');
  const before=hook.semanticBinding.fingerprint;
  fs.utimesSync(executable(engineRoot),new Date(1000),new Date(1000));
  await bind(hook,engineRoot,exe,profileFor({engine:'malie'}),false);
  assert.notEqual(hook.semanticBinding.fingerprint,before);

  // A release with just a recognisable trailing table keeps the previous reader.
  fs.writeFileSync(file,Buffer.concat([Buffer.alloc(32,0xff),messages]));
  await refresh();
  assert.equal(hook.scriptSync,null);
  assert.ok(malie.parse(fs.readFileSync(file)).lines.includes(body));
  hook.emitSource(body,'live','Malie',2);
  assert.equal(hook.state.hookSource,body);
}).catch(error=>{console.error(error);process.exitCode=1;});
