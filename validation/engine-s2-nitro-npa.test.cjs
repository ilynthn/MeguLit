// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/nitro-npa.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const {sgXor}=require('../core/nitroplus-npa.cjs');
const {sjis,u32}=require('./helpers/engine-fixtures-f4a.cjs');

function run(t,source,compiled=false){
 const filename=sjis(compiled?'nss/story.nsb':'nss/story.nss'),data=sjis(source);
 let bytes=data;
 if(compiled){
  const args=[sjis('text0010'),sjis('@box'),data];
  bytes=Buffer.concat([u32(5),Buffer.from([0xd8,0,3,0]),...args.flatMap(b=>[u32(b.length),b])]);
 }
 const offset=Buffer.alloc(8);
 offset.writeBigUInt64LE(BigInt(24+filename.length));
 const table=sgXor(Buffer.concat([u32(1),u32(filename.length),filename,u32(bytes.length),offset]));
 const packed=Buffer.concat([u32(table.length),table,sgXor(bytes)]);
 const dir=game(t,{'nss.npa':packed});
 const scene=reader.semanticScenes?.(dir)?.[0];
 assert.ok(scene?.records.length,'N2System script should produce semantic records');
 return scene;
}

test('N2System follows PRE label, literal window geometry, font runs, italics, ruby and click positions',t=>{
 const src=['scene intro {','CreateWindow("@box", 1, 24, 64, 512, 128, false);','<PRE @box>','[text0010]',
  '//【？？？】','<voice name="役／空" src="voice/a01/002.ogg">',
  '<FONT size=26 incolor="#28a0f0" outcolor="black">朝<I>だ</I></FONT><BR><SPAN value=18><RUBY text="そら">空</RUBY></SPAN><K>',
  '</PRE>','}'].join('\r\n');
 const {records}=run(t,src);
 const row=scriptFields(records.at(-1));
 assert.equal(row.text,'朝だ\n空');
 assert.equal(row.command,'text0010');
 assert.equal(row.hiddenName,true);
 assert.equal(row.voice,'a01/002');
 assert.equal(row.voiceOwner,'役／空');
 assert.deepEqual(row.window,{id:'@box',x:24,y:64,w:512,h:128});
 assert.equal(row.layout,'unknown');
 assert.deepEqual(row.colors,[{start:0,end:2,color:'#28a0f0'}]);
 assert.deepEqual(row.effects.filter(e=>e.type==='size'),[{start:0,end:2,type:'size',value:'26'},{start:3,end:4,type:'size',value:'18'}]);
 assert.deepEqual(row.effects.filter(e=>e.type==='outline'),[{start:0,end:2,type:'outline',value:'#000000'}]);
 assert.deepEqual(row.effects.filter(e=>e.type==='italic'),[{start:1,end:2,type:'italic',value:'true'}]);
 assert.deepEqual(row.readings,[{start:3,end:4,reading:'そら'}]);
 assert.deepEqual(row.controls,[{at:2,type:'break'},{at:4,type:'wait'}]);
});

test('N2System isolates embedded code and comments, does not attach a stopped clip or stale window',t=>{
 const src=['/*','<PRE @box>未使用</PRE>','*/','scene intro {','CreateWindow("@box",1,0,0,300,100,false);',
  'Move("@box",5,5);','Print("<PRE @box>文字列</PRE>");','<PRE @box>','[text0011]',
  '<voice name="俳優" src="voice/a00/v001.ogg" mode="off">','朝の風。//表示しない',
  '{ Print("}"); if ($x) { Show("未使用"); } }','青い空。','</PRE>','}'].join('\n');
 const rows=run(t,src).records;
 assert.deepEqual(rows.map(r=>r.text),['朝の風。','青い空。']);
 assert.ok(rows.every(r=>r.voice==null&&r.speaker==null&&r.voiceOwner==null));
 assert.deepEqual(rows[0].window,{id:'@box'});
});

test('N2System case paths identify controls, not captions, and only direct leading calls bind a branch',t=>{
 const src=['scene start {','<PRE @box>','[text0012]','行こう。','</PRE>',
  'CreateChoice("ui/one");','CreateColor("ui/one/MouseUsual/frame", 1,0,0,64,64,"red");',
  'CreateChoice("ui/two");','CreateChoice("ui/three");','select {',
  'case ui/one: { call_scene @->Local; }',
  'case ui/two { call_chapter nss/north.nss; }',
  'case ui/three { if ($x) { call_scene nss/other.nss->route; } }',
  'case other { call_scene @->NoWidget; }',
  '}','}'].join('\n');
 const {records,choices}=run(t,src);
 const branches=records.filter(r=>r.role==='branch');
 assert.deepEqual(branches.map(r=>r.selection),['ui/one','ui/two','ui/three']);
 assert.deepEqual(branches.map(r=>[scriptFields(r).target,scriptFields(r).targetKind]),[
  ['@->Local','label'],['nss/north.nss','label'],['unknown','unknown']]);
 assert.ok(branches.every(r=>!r.text&&!isBody(r)));
 assert.deepEqual(records.filter(isBody).map(r=>r.text),['行こう。']);
 assert.deepEqual(choices,[]);
});

test('N2System NSB D8 uses the same PRE style rules and does not project style into the following paragraph',t=>{
 const src=['<PRE @box>','[text0010]','<FONT size=22 incolor=Red>朝だ。</FONT>','','夜だ。','</PRE>'].join('\n');
 const [first,next]=run(t,src,true).records.map(r=>scriptFields(r));
 assert.deepEqual(first.colors,[{start:0,end:3,color:'#ff0000'}]);
 assert.equal(first.size,22);
 assert.equal(next.text,'夜だ。');
 assert.equal(next.size,'unknown');
 assert.equal(next.colors,'unknown');
});

test('N2System keeps nested PRE literal text and respects NoLinebreaks, stop and unquoted ruby',t=>{
 const src=['scene sample {','<PRE @text>','[text0013]',
  '<voice name="風" src="voice/a00/v001.ogg" mode="off">',
  '前<?><pre>  <b><K></b>//{式}','[そのまま]  </pre><RUBY text=そら>空</RUBY><K>',
  '次。','</PRE>','}'].join('\n');
 const rows=run(t,src).records.filter(isBody).map(r=>scriptFields(r));
 const raw='前  <b><K></b>//{式}\n[そのまま]  ';
 assert.deepEqual(rows.map(r=>r.text),[raw+'空','次。']);
 assert.deepEqual(rows[0].controls,[
  {type:'stopVoice',at:0,voiceOwner:'風',voice:'a00/v001'},
  {type:'noLinebreaks',at:1},{type:'break',at:raw.indexOf('\n')},{type:'wait',at:raw.length+1}]);
 assert.deepEqual(rows[0].readings,[{start:raw.length,end:raw.length+1,reading:'そら'}]);
 assert.equal(rows[0].voice,'unknown');
 assert.equal(rows[0].effects,'unknown');
 assert.equal(rows[1].controls,'unknown');
});
