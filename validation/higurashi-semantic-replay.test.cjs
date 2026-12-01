// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const engine=require('../services/original-engines/higurashi.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const sample=require('node:fs').readFileSync(require('node:path').join(__dirname,'helpers/higurashi-semantic.txt'));
const {ScriptLineSync}=require('../core/script-line-sync.cjs');
const {replay}=require('./helpers/hook-replay.cjs');
const path=require('node:path');
const fs=require('node:fs');

test('07th 的 Select 选项按原文回写内嵌译文',async()=>{
 const hooks=new HookNative('.',()=>{});
 clearInterval(hooks.timer);
 const {model}=engine.parse(sample,'wata_001.txt');
 hooks.setScriptModel([model]);
 const text=model.choices[0].options[0].text;
 assert.equal(text,'動画再生を有効化');
 assert.equal(hooks.scriptSync.find(text).row.kind,'choice');
 const reply=await require('./helpers/embedded-reply.cjs').embeddedReply(hooks,text,'启用视频播放');
 assert.deepEqual(reply,{id:1,translated:'启用视频播放'});
});

test('汉化补丁绘制的中文和日文原文定位到同一条有姓名的对白',()=>{
 const model=engine.parse(Buffer.from('OutputLine("魅音", "おはよう。", NULL, "<color=#ff0000>早上</color>好。", Line_Normal);'),'scene').model;
 const sync=new ScriptLineSync([model]);
 const japanese=sync.observe('おはよう。');
 assert.equal(japanese.speaker,'魅音');
 assert.equal(sync.observe('早上好。'),japanese);
 assert.equal(japanese.langs['zh-Hans'],'早上好。');
 const file=path.join(__dirname,'helpers/unity-replay/higurashi.jsonl');
 const {t,m}=JSON.parse(fs.readFileSync(file,'utf8').split('\n')[0]);
 const {events}=replay([{t,m:{...m,text:'早上好。'}}],{name:'HigurashiEp01.exe',model:[model]});
 assert.deepEqual(events.filter(e=>e.hookSource).map(e=>[e.hookSource,e.hookSpeaker]),[['おはよう。','魅音']]);
});

test('语义模型回放中，第二段更新正在阅读的一句，清屏后另起一句',()=>{
 const file=path.join(__dirname,'helpers/unity-replay/higurashi.jsonl');
 const [first,second,next]=fs.readFileSync(file,'utf8').split(/\r?\n/).slice(0,3).map(line=>JSON.parse(line).m.text.trim());
 const output=(text,zh)=>'OutputLine(NULL, '+JSON.stringify(text)+', NULL, '+JSON.stringify(zh)+', Line_WaitForInput);';
 const model=engine.parse(Buffer.from([output(first,'要是如此，'),output(second,'那还好些。'),'ClearMessage();',output(next,'我相信过。')].join('\n')),'scene').model;
 const {events}=replay(file,{name:'HigurashiEp01.exe',model:[model]});
 const updates=events.filter(e=>e.hookSourceKind==='narration'&&e.hookSource);
 assert.deepEqual(updates.map(e=>[e.hookSource,e.hookSourceContinues]),[
  [first,0],[first+second,first.length],[next,0]
 ]);
 const sync=new ScriptLineSync([model]);
 const whole=sync.observe(first+second);
 assert.equal(whole.text,first+second);
 assert.equal(sync.observe('那还好些。'),whole);
 assert.equal(sync.observe('要是如此，那还好些。'),whole);
});

test('清屏和换人均结束未完的续句',()=>{
 const source=[
  'OutputLine("魅音", "まだ、", NULL, NULL, Line_ContinueAfterTyping);',
  'ClearMessage();',
  'OutputLine(NULL, "どうして、", NULL, NULL, Line_ContinueAfterTyping);',
  'OutputLine("圭一", "ここにいる。", NULL, NULL, Line_Normal);'
 ].join('\n');
 const sync=new ScriptLineSync([engine.parse(Buffer.from(source),'scene').model]);
 assert.equal(sync.observe('どうして、').text,'どうして、');
 assert.equal(sync.observe('ここにいる。').text,'ここにいる。');
});
test('07th 台词回放继承姓名、保留姓名色并在清屏后恢复旁白',()=>{
 const result=engine.parse(Buffer.from(sample),'wata_001.txt');
 const model=result.model||{records:result.lines.map((text,index)=>({text,index,kind:'unknown'}))};
 const events=[],h=new HookNative({native:__dirname,hook:__dirname},e=>events.push(e),()=>{},()=>1000);
 clearInterval(h.timer);h.trace=()=>{};h.setScriptModel([model]);
 h.emitSource('「圭一〜、起きてる〜？！','live');
 const shown=events.find(e=>e.hookSource==='「圭一〜、起きてる〜？！');
 assert.deepEqual([shown?.hookSpeaker,shown?.hookSourceKind],['圭一の母','dialogue']);
 h.emitSource('　……あれ。','live');
 assert.equal(h.state.hookSourceKind,'narration');
 assert.equal(h.state.hookSpeaker,'');
 h.emitSource('閧縺繧','ocr');assert.equal(h.state.hookObservationKind,'unknown');
 assert.deepEqual(model.records.find(r=>r.kind==='speaker-name').colors,[{start:0,end:4,color:'#f5e6d3'}]);
 assert.deepEqual(new Set(model.records.map(r=>r.kind)),new Set(['dialogue','narration','ui','system','speaker-name','choice','comment']));
 assert.deepEqual(model.choices[0].options.map(o=>o.text),['動画再生を有効化','動画再生を無効化']);
});
