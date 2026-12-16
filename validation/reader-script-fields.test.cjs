// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {profileFor}=require('../core/profiles/index.cjs');
const {replay}=require('./helpers/hook-replay.cjs');
const source=fs.readFileSync(path.join(__dirname,'../web/reader/modules/hook-reader.js'),'utf8');

function reader() {
  let now=1_000_000;
  const bridge={galStatus(){}};
  const document={documentElement:{},body:{classList:{toggle(){}}},head:{append(){}},
    createElement:()=>({}),querySelectorAll:()=>[],querySelector:()=>null};
  const window={__megulitChinese:bridge};
  vm.runInNewContext(source,{window,document,Date:{now:()=>now},MutationObserver:class{observe(){}},
    setTimeout,clearTimeout,requestAnimationFrame(){}});
  bridge.galStatus({hookActive:true});
  return {bridge,tick:ms=>now+=ms};
}

test('the reader keeps exact line metadata from hook replay, with UI and titles outside dialogue',()=>{
  const {bridge}=reader();
  const records=[
    {text:'春が来た。',kind:'narration',window:{type:'nvl'}},
    {text:'第１話',kind:'title'},
    {text:'設定画面',kind:'system'},
    {text:'「帰ろう」',kind:'dialogue',speaker:'？？？',speakerId:'internal-name',
      voice:'a.ogg',voiceOwner:'voice-actor',backlog:false,size:22,align:'left',
      window:{type:'custom',id:2,x:85,y:340,w:680,h:115},
      readings:[{start:1,end:2,reading:'かえ'}],ruby:[['帰','かえ']],
      effects:[{type:'bold',start:1,end:3,value:'true'}],colors:[{start:1,end:2,color:'#102040'}]}
  ].map((r,index)=>({...r,index,id:'e'+index}));
  const input=records.map(({text},i)=>({t:1000+i*4000,m:{type:'hookSource',text:text+'\n',sourceName:'Text',
    sourceCode:'EXHMXF2@UnityEngine.UI:UnityEngine.UI:Text:set_text:1:JIT:UNITY',hookSourceRead:false}}));
  const {events}=replay(input,{profile:profileFor({engine:'utage'}),model:[{records}]});
  const lines=events.filter(e=>e.hookSource);
  assert.deepEqual(lines.map(e=>e.hookSource),[records[0].text,records[3].text]);
  bridge.galStatus(lines[0]);
  assert.equal(bridge.hookLineFields?.(records[0].text)?.kind,'narration');
  bridge.galStatus(lines[1]);
  const current=bridge.hookLineFields();
  for (const prop of ['speaker','kind','speakerId','voice','voiceOwner','window','size','align','backlog','colors','readings','ruby','effects'])
    assert.deepEqual(current[prop],records[3][prop],prop);
  assert.deepEqual([current.hiddenName,current.read],[true,false]);
  assert.equal(bridge.hookLineFields('「 帰ろう」'),null);
  assert.equal(bridge.hookLineFields(records[0].text),null);
  assert.equal(bridge.hookLineSpeaker(records[3].text),'？？？');
  assert.equal(bridge.hookReaderStatus().chars,records[3].text.length);
  assert.ok(!lines[1].hookSourceLayout,'a logical window must not override native placement');
});

const line=(text,hookSequence,id)=>({hookSource:text,hookSequence,hookSourceEngine:'fixture',
  ...(id&&{hookScriptFields:{text,kind:'narration',id,window:{id}}})});

test('a matched narrative quote is displayed intact, with no inferred speaker in the reader',()=>{
 const {bridge:b}=reader(),text='本には「春」とある';
 const quoted='本には「春」';
 b.galStatus({...line(quoted,1,'n'),hookScriptReading:true,hookSpeaker:''});
 assert.equal(b.hookReaderStatus().chars,quoted.length);
 assert.equal(b.hookLineSpeaker(quoted),'');
 assert.equal(b.hookLineFields(quoted)?.id,'n');
 b.galStatus({...line(text,2,'q'),hookScriptReading:true,hookSpeaker:'葵'});
 assert.equal(b.hookLineSpeaker(text),'葵');
 b.galStatus({...line(quoted,3,'legacy'),hookScriptReading:false});
 assert.equal(b.hookLineSpeaker('「春」'),'本には');
 b.galStatus({...line(quoted,4,'explicit'),hookScriptReading:false,hookSpeaker:''});
 assert.equal(b.hookLineSpeaker(quoted),'');
 assert.equal(b.hookLineFields(quoted)?.id,'explicit');
 assert.equal(b.hookLineSpeaker('「春」'),undefined);
});

test('page lookups use the actual display text and sequence, including redraws and page turns',()=>{
  const {bridge:b}=reader();
  b.galStatus(line('最初の一行',1,'a'));
  b.galStatus(line('最初',1));
  assert.equal(b.hookLineFields?.()?.id,'a');
  b.hookPage({same:true});
  b.galStatus(line('二行目',2,'b'));
  assert.equal(b.hookLineFields('最初の一行')?.id,'a');
  assert.equal(b.hookLineFields('二行目')?.id,'b');
  assert.equal(b.hookLineSpeaker('最初の一行'),undefined);
  b.hookPageReset();
  assert.equal(b.hookLineFields('最初の一行'),null);
  b.hookPage({same:false});
  b.galStatus(line('二行目',3));
  assert.equal(b.hookLineFields(),null);
  b.hookPage({same:false});
  b.galStatus(line('【春】「名前付き」',4,'shifted'));
  assert.equal(b.hookLineFields('「名前付き」'),null);
  assert.equal(b.hookLineSpeaker('「名前付き」'),'春');
  b.hookPage({same:false});
  b.galStatus({...line('新しい台詞',5),hookScriptFields:{kind:'dialogue',text:'別の台詞'}});
  assert.equal(b.hookLineFields(),null);
});

test('semantic fields follow held lines and cannot cross empty boxes, game or engine boundaries',()=>{
  const {bridge:b,tick}=reader();
  b.galStatus(line('窓が開いた',1,'a'));
  b.galStatus({dialogVisible:false,reason:'window'});
  tick(900);
  b.galStatus(line('保留した文',2,'b'));
  assert.equal(b.hookLineFields?.('保留した文')??null,null);
  b.galStatus({dialogVisible:true});
  assert.equal(b.hookLineFields?.()?.id,'b');
  b.galStatus({hookSourceEngine:'other'});
  assert.equal(b.hookLineFields(),null);
  for (const clear of [{hookSource:''},{hookSource:null},{type:'gameClosed'},{hookActive:false}]) {
    b.galStatus({...line('同じ文',3,'c'),hookActive:true});
    assert.equal(b.hookLineFields()?.id,'c');
    b.galStatus(clear);
    b.galStatus({...line('同じ文',3),hookActive:true});
    assert.equal(b.hookLineFields(),null);
  }
});

test('hook state clears the old script projection with the source, including sequence changes on identical text',()=>{
  const {HookNative}=require('../core/hook-native.cjs');
  const events=[];
  const h=new HookNative({native:__dirname,hook:__dirname},m=>events.push(m),()=>{},()=>1000);
  h.notify(line('春風が吹く',1,'a'));
  h.notify({hookSpeakerLate:1,hookSpeaker:'花'});
  assert.equal(h.state.hookScriptFields.id,'a');
  h.notify(line('春風が吹く',2));
  assert.equal(h.state.hookScriptFields,null);
  assert.equal(events.at(-1).hookScriptFields,null);
  h.notify(line('空は青い',3,'b'));
  h.notify({hookSource:'',hookSequence:4});
  assert.equal(h.state.hookScriptFields,null);
  h.notify(line('朝早く',5,'c'));
  h.notify({hookActive:false,hookSource:null});
  assert.equal(h.state.hookScriptFields,null);
  h.notify(line('次のゲーム',6));
  assert.ok(!Object.hasOwn(events.at(-1),'hookScriptFields'));
});

test('reference styles reach the matched reader entry without changing the display fields or cached script',()=>{
  const record={index:0,id:'e0',kind:'dialogue',text:'「さん、準備は？」',speakerRef:'actor',
    refs:[{ref:'actor',start:1,end:1,color:'#102030',effects:[{type:'bold',value:'true'}]}],
    readings:[{start:4,end:6,reading:'じゅんび'}]};
  const {bridge}=reader();
  const text='「千春さん、準備は？」';
  const input=[{t:1000,m:{type:'hookSource',text:text+'\n',sourceName:'Text',
    sourceCode:'EXHMXF2@UnityEngine.UI:UnityEngine.UI:Text:set_text:1:JIT:UNITY'}}];
  const {events}=replay(input,{profile:profileFor({engine:'utage'}),model:[{records:[record]}]});
  const shown=events.find(e=>e.hookSource);
  assert.equal(shown?.hookSource,text);
  bridge.galStatus(shown);
  const fields=bridge.hookLineFields?.(text);
  assert.deepEqual(fields?.colors,[{start:1,end:3,color:'#102030'}]);
  assert.deepEqual(fields.effects,[{start:1,end:3,type:'bold',value:'true'}]);
  assert.deepEqual(fields.readings,[{start:6,end:8,reading:'じゅんび'}]);
  assert.equal(fields.speaker,'千春');
  assert.equal(shown.hookSourceColors,undefined);
  assert.equal(record.refs[0].end,1);
  assert.equal(record.effects,undefined);
});
