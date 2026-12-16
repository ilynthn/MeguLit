// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {HookNative} = require('../core/hook-native.cjs');
const {current} = require('../services/game-voice.cjs');

const text='おはようございます。';
function fixture(t, names, reading=true) {
  const h=new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>5000);
  clearInterval(h.timer);
  t.after(()=>clearTimeout(h.choiceTimer));
  h.profile={source:{scriptSemantics:true,scriptReading:reading}};
  h.enabled=true;
  h.trace=h.locateChoices=()=>{};
  h.semanticBinding={exe:'game.exe',id:'kirikiri'};
  const records=names.flatMap((speaker,i)=>[
    {kind:'speaker-name',text:speaker},
    {kind:'dialogue',text,speaker,voice:'line'+i+'.ogg'}
  ]).map((r,index)=>({...r,index,id:'row'+index}));
  h.setScriptModel([{records}]);
  const emit=value=>h.emitSource(value,'live','',0,{type:'hookSource'});
  return {h,emit,voice:()=>current({gal:{hooks:h}},text)?.ref};
}

test('same words from two speakers carry the matching recording and advance once per speaker', t=>{
  const {h,emit,voice}=fixture(t,['葵','凛']);
  const shown=()=>[h.state.hookSource,h.state.hookSpeaker,h.state.hookScriptFields.id,voice()];
  emit('葵\n'+text);
  assert.deepEqual(shown(),[text,'葵','row1','line0']);
  const first=h.state.hookSequence;
  emit('葵\n'+text);
  assert.equal(h.state.hookSequence,first);
  emit(text+'\n凛');
  assert.deepEqual(shown(),[text,'凛','row3','line1']);
  assert.equal(h.state.hookSequence,first+1);
  emit(text+'\n凛');
  assert.equal(h.state.hookSequence,first+1);
});

test('a matching name can select the second line directly but cannot select another scene', t=>{
  const {h,emit,voice}=fixture(t,['葵','凛']);
  emit('凛\n'+text);
  assert.deepEqual([h.state.hookSpeaker,voice()],['凛','line1']);
  const other=fixture(t,['葵','凛']);
  const rows=other.h.scriptSync.rows;
  other.h.setScriptModel([{records:rows.slice(0,2)},{records:rows.slice(2).map((r,index)=>({...r,index}))}]);
  other.emit('凛\n'+text);
  assert.notEqual(other.voice(),'line1');
});

test('no previous, conflicting, duplicated or hidden name may resolve an ambiguous take', t=>{
  for (const [names,packets] of [
    [['葵','凛'],[text]], [['葵','凛'],['凛',text]], [['葵','凛'],['葵\n凛\n'+text]],
    [['葵','葵'],['葵\n'+text]], [['葵','？？？'],['？？？\n'+text]]
  ]) {
    const {h,emit,voice}=fixture(t,names);
    for (const packet of packets) emit(packet);
    assert.equal(h.state.hookScriptFields.voice,'unknown');
    assert.equal(voice(),undefined);
  }
  const legacy=fixture(t,['葵','凛'],false);
  legacy.emit('凛\n'+text);
  assert.equal(legacy.voice(),undefined);
});

test('ordinary matching can separate either actor without anchoring a repeated recording', t=>{
  for (const packet of ['葵\n'+text,text+'\n凛']) {
    const {h,emit,voice}=fixture(t,['葵','凛'],false);
    emit(packet);
    assert.equal(h.state.hookSource,text);
    assert.equal(h.state.hookSpeaker,packet.startsWith('葵')?'葵':'凛');
    assert.equal(h.state.hookScriptFields.voice,'unknown');
    assert.equal(voice(),undefined);
    assert.equal(h.scriptSync.position,-1);
  }
  const unique=fixture(t,['葵'],false);
  unique.emit('葵\n'+text);
  assert.equal(unique.voice(),'line0');
});

test('an alias or route name can identify a speaker without consuming a real menu or a multiline sentence', t=>{
  const {h,emit,voice}=fixture(t,['葵','凛']);
  const rows=h.scriptSync.rows;
  rows[3].aliases=['凛'+text];
  const options=[{text:'山へ'},{text:'凛'}];
  const records=[...rows,...options.map((o,i)=>({...o,id:'option'+i,index:4+i,kind:'choice',choiceGroup:'go'})),
    {id:'title',index:6,kind:'narration',text:'葵\n'+text}];
  h.setScriptModel([{records,choices:[{id:'go',after:3,options}]}]);
  assert.equal(h.scriptSync.readingPacket('葵\n'+text),null);
  h.scriptSync.readingPacket('凛\n'+text);
  assert.equal(h.scriptSync.position,-1);
  emit('凛\n'+text);
  assert.deepEqual([h.state.hookSpeaker,voice()],['凛','line1']);
  emit('凛\n山へ');
  assert.deepEqual(h.state.hookChoices?.items.map(o=>o.text),['山へ','凛']);
});

test('the same speaker and words in two scenes cannot choose a take without a local anchor', t=>{
  const {h,emit,voice}=fixture(t,['葵','凛']);
  const records=h.scriptSync.rows;
  h.setScriptModel([{records},{records:records.map(r=>({...r,id:r.id+'b',voice:'other.ogg'}))}]);
  emit('凛\n'+text);
  assert.equal(voice(),undefined);
  assert.equal(h.scriptSync.readingPacket('凛\n'+text)?.named,undefined);
});

test('a name in the packet vetoes another actor even when the joined words match a literal line',t=>{
  const {h,emit}=fixture(t,['葵','凛']);
  const records=h.scriptSync.rows;
  h.setScriptModel([{records:[
    {kind:'speaker-name',text:'花',id:'name',index:0},
    {kind:'dialogue',text:'凛'+text,speaker:'花',voice:'different.ogg',id:'other',index:1}
  ]},{records}]);
  emit('凛\n'+text);
  assert.equal(h.state.hookSpeaker,'凛');
  assert.equal(h.state.hookSource,text);
  assert.notEqual(current({gal:{hooks:h}},text)?.ref,'different');
  assert.notEqual(h.scriptSync.currentRow?.id,'other');
});

test('a non-local speaker never falls back to an unrelated voice or the text-only index',t=>{
  const {h,emit}=fixture(t,['葵','凛']);
  const rows=h.scriptSync.rows;
  h.setScriptModel([{records:rows.slice(0,2)},{records:rows.slice(2).map((r,index)=>({...r,index}))}]);
  emit('凛\n'+text);
  assert.deepEqual([h.state.hookSource,h.state.hookSpeaker],[text,'凛']);
  assert.equal(current({gal:{hooks:h}},text),null);
  assert.equal(h.scriptSync.position,-1);
});

test('a discarded anchor cannot supply the previous take of a repeated speaker after an unrelated line',t=>{
  const {h,emit}=fixture(t,['葵','凛']);
  const scene=h.scriptSync.rows.slice(0,2);
  h.setScriptModel([{records:scene},{records:scene.map(r=>({...r,id:r.id+'b',voice:'other.ogg'}))}]);
  emit(text);
  emit('そこには初めての風景が広がっていた。');
  assert.equal(h.scriptSync.partialAnchor,null);
  emit('葵\n'+text);
  assert.equal(current({gal:{hooks:h}},text),null);
  assert.equal(h.state.hookSpeaker,'葵');
});

test('an actual authored wrap wins over the same name and words on another page',t=>{
  const {h,emit}=fixture(t,['葵','凛']);
  const rows=h.scriptSync.rows;
  const wrapped='凛\n'+text;
  h.setScriptModel([{records:[{kind:'dialogue',text:wrapped,speaker:'花',voice:'literal.ogg',id:'wrap',index:0}]},{records:rows}]);
  emit(wrapped);
  assert.equal(h.state.hookSource,wrapped);
  assert.equal(current({gal:{hooks:h}},wrapped)?.ref,'literal');
});
