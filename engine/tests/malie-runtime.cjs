// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fixture = require('./malie-senshinkan.json');
const malie = require('../../services/original-engines/malie.cjs');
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

// Synthetic EXEC based on the trial's tag, _ms_* and System_GetResult calls.
// As in the full program the comparison chain follows (not precedes) the menu.
function fieldSample(fault) {
  const bytes=[],strings=[],targets=[];
  const u32=n=>bytes.push(...word(n)),withArg=(op,n)=>{bytes.push(op);u32(n);};
  const names=['maliescenario','tag','_ms_message','_ms_out','_ms_pause','_ms_page','_ms_clear',
    'FrameLayer_SendMessage','System_GetResult','MALIE_NAME','MALIE_TAG_BEGIN','MALIE_TAG_PARAM','MALIE_TAG_END'];
  const literal=text=>{withArg(12,strings.length);strings.push(...Buffer.from(text+'\0','utf16le'));};
  const push=n=>withArg(8,n),invoke=(name)=>{withArg(45,names.indexOf(name));bytes.push(14);};
  const tag=text=>{literal(text);bytes.push(4,names.indexOf('tag'),1,14);};
  const frame=(message,id,text)=>{
    if(text)literal(text);else push(0);
    push(id);push(message);push(0);bytes.push(4,names.indexOf('FrameLayer_SendMessage'),4,14);
  };
  tag("<msgframe type='novel' dir='horizontal' fontsize='20' src='novel'>");
  tag("<message color='red'>");
  literal('？？？');invoke('MALIE_NAME');
  push(0);invoke('_ms_message');invoke('_ms_out');invoke('_ms_pause');
  tag("<message color='white'>");
  invoke('_ms_out');invoke('_ms_page');invoke('_ms_clear');
  tag("<msgframe src='normal' type='auto' dir='horizontal'>");
  tag("<message color='user'>");
  literal('novel');invoke('MALIE_TAG_BEGIN');
  literal('false');literal('enable');invoke('MALIE_TAG_PARAM');invoke('MALIE_TAG_END');
  push(1);invoke('_ms_message');invoke('_ms_out');invoke('_ms_page');invoke('_ms_clear');
  frame(115,0);frame(116,0,'先に進む');frame(116,1,'家に戻る');frame(117,0);
  bytes.push(4,names.indexOf('System_GetResult'),0);withArg(13,0x548);bytes.push(7,14);
  for(let i=0;i<2;i++){
    withArg(13,fault==='register'&&i===1?0x549:0x548);bytes.push(6);
    if(i===0)bytes.push(15);else bytes.push(17,1);
    bytes.push(37);
    withArg(2,bytes.length+15);withArg(0,bytes.length+5);targets.push(bytes.length+1);withArg(0,0);
  }
  const destinations=[];
  for(let i=0;i<2;i++){
    destinations.push('exec.dat#'+bytes.length.toString(16));
    bytes.splice(targets[i],4,...word(bytes.length+(fault==='operand'&&i===1?1:0)));
    push(i+2);invoke('_ms_message');invoke('_ms_out');invoke('_ms_page');invoke('_ms_clear');
  }
  const functions=names.flatMap((name,i)=>{
    const b=Buffer.from(name+'\0','utf16le');
    return [word(0x80000000+b.length),b,word(i),word(0),word(i===0?0:bytes.length)];
  });
  const pool=[],table=[];
  for(const text of ['\x07\x08a1\0\x07\x08b2\0月が出た。\x07\x06夜が明けた。\x07\x06',
    '\x07\x08a3\0\x07\x08a3\0風が吹く。\x07\x06','進む。','戻る。']){
    const b=Buffer.from(text,'utf16le');
    table.push(word(pool.length),word(b.length));pool.push(...b);
  }
  return {destinations,data:Buffer.concat([word(0),word(1492),word(names.length),...functions,
    word(0),block(Buffer.from(strings)),block(Buffer.from(bytes)),word(4),...table,block(Buffer.from(pool))])};
}

function verifyFields(game) {
  const file=path.join(game,'exec.dat'),root=path.dirname(game);
  const {destinations,data}=fieldSample();
  fs.writeFileSync(file,data);
  const [{records,choices}]=require('../../services/script-model.cjs').read(root,path.join(game,'game.exe'),'malie');
  const [first,second,third]=records.filter(row=>row.kind==='dialogue'||row.kind==='narration');
  assert.deepEqual(choices[0].options.map(o=>o.target),destinations);
  assert(choices[0].options.every(o=>o.targetKind==='byte'));
  assert.deepEqual([first.speaker,second.speaker,third.speaker],['？？？','？？？',undefined]);
  assert.deepEqual(first.window,{id:'novel',type:'nvl',vertical:false});
  assert.deepEqual([first.size,second.size,third.size],[20,20,undefined]);
  assert.deepEqual([first.color,second.color,third.color],['#ff0000','#ffffff',undefined]);
  assert.deepEqual(first.controls,[{type:'wait',at:first.text.length}]);
  assert.deepEqual(second.controls.map(c=>[c.at,c.type]),['wait','page','clear'].map(t=>[second.text.length,t]));
  assert.deepEqual(first.voiceTracks,[{voice:'a1'},{voice:'b2'}]);
  assert.equal(first.voice,undefined);
  assert.deepEqual([third.voice,third.voiceTracks],['a3',undefined]);
  for(const fault of ['register','operand']){
    fs.writeFileSync(file,fieldSample(fault).data);
    const options=malie.semanticScenes(game,root)[0].choices[0].options;
    assert.deepEqual(options.map(o=>o.text),['先に進む','家に戻る']);
    assert(options.every(o=>o.target==null && o.targetKind==null));
  }
  fs.writeFileSync(file,data);
}

require('./semantic-replay.cjs')('malie',async({game,hook,refresh})=>{
  const file=path.join(game,'exec.dat');
  const {program,messages}=execSample();
  fs.writeFileSync(file,program);
  await refresh();
  const narration=hook.scriptSync.observe('好きな男の人のタイプは強い人――');
  assert.deepEqual([narration.kind,narration.speaker,narration.voice],['narration',undefined,'v_mzk0001']);
  assert.deepEqual(narration.controls,[{type:'wait',at:narration.text.length}]);
  const next=hook.scriptSync.observe('そんな風に思っている女の子は、いったいどれくらいいるんだろう。');
  assert.deepEqual([next.id,next.voice],['exec.dat#129d/1','v_mzk0002']);
  const ruby=hook.scriptSync.observe('答えは否。どれだけ時代が進み、どれだけ価値観が多様化しても、それだけは変わらない女の真実。');
  assert.deepEqual(ruby.readings,[{start:3,end:4,reading:'ノー'}]);
  const body='「――四四八」';
  hook.emitSource(body,'live','Malie',1);
  assert.equal(hook.state.hookScriptFields?.speaker,'晶');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSourceKind,hook.state.hookSpeaker,hook.state.hookScriptId],
    ['dialogue','晶','exec.dat#4c6b/0']);
  assert.equal(hook.scriptSync.observe('晶').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('■シナリオ開始').kind,'comment');
  assert.deepEqual(hook.scriptSync.choiceGroup(['少しな']).options.map(o=>o.text),['少しな','全然']);

  verifyFields(game);
  await refresh();
  const live=hook.scriptSync.observe('月が出た。');
  assert.equal(live.voice,'b2');
  assert.deepEqual(live.voiceTracks,[{voice:'a1'},{voice:'b2'}]);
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
