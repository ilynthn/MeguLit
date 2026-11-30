// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const engine=require('../services/original-engines/higurashi.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const sample=require('node:fs').readFileSync(require('node:path').join(__dirname,'helpers/higurashi-semantic.txt'));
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
