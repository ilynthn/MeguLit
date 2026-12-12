// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {gsc}=require('./helpers/engine-fixtures-a.cjs');
const {u16,u32}=require('./helpers/engine-fixtures-f4a.cjs');
const reader=require('../services/original-engines/liar.cjs');
const fields=row=>require('../core/script-line-sync.cjs').scriptFields(row);
const op=(code,...args)=>Buffer.concat([u16(code),...args.map(u32)]);
const msg=(i,wait=0,name=0)=>op(0x51,0,0,0,0,name,i,wait);
const append=(i,wait)=>op(0x52,0,0,0,0,i,wait);
function read(t,strings,commands){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'codex-commands-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const bytes=gsc(strings,{commands:Buffer.concat(commands)});
 fs.writeFileSync(path.join(dir,'event.gsc'),bytes);
 const physical=reader.parse(bytes);
 const model=reader.semanticScenes?.(dir)?.[0];
 return model||(!reader.semanticScenes?{records:physical.lines.map(text=>({text})),choices:[]}:null);
}

test('codeX resolves DYNDO result tests to actual jump boundaries without treating flag keys as addresses',t=>{
 const strings=['背景','道を選ぶ。','どちら？','|花道[はなみち]','街へ','海へ','朝だ。','夜だ。'];
 const make=[msg(1),op(0xd2,2,0),op(0xd3,3,7,31,0),op(0xd3,4,8,12,1),op(0xd3,5,500,0,0),op(0xd5,0,1,0)];
 const offset=Buffer.concat(make).length+28;
 // R0 == 7, JNZ; 8 != R0, JZ. Both write temporary zero.
 const a=Buffer.concat([u16(0x4800),u16(0),u16(0),u16(7),op(4,offset+30)]);
 const b=Buffer.concat([u16(0x9200),u16(0),u16(8),u16(0),op(3,offset)]);
 const model=read(t,strings,[...make,a,b,msg(6),msg(7)]);
 assert.equal(model?.choices.length,1);
 assert.deepEqual(model.records.map(r=>r.text),['道を選ぶ。','どちら？','花道','街へ','海へ','朝だ。','夜だ。']);
 assert.equal(model.records[1].role,'prompt');
 assert.deepEqual(model.records[2].readings,[{start:0,end:2,reading:'はなみち'}]);
 assert.equal(model.choices[0].after,0);
 const options=model.choices[0].options;
 assert.deepEqual(options.map(o=>[o.selection,o.targetKind,o.target]),[
  [7,'byte',36+offset+30],[8,'byte',36+offset],[500,undefined,undefined],
 ]);
 assert.deepEqual(options.map(o=>[o.conditional,o.condition]),[
  [true,'r[31] == 0'],[true,'r[12] != 0'],[undefined,undefined],
 ]);
 assert.equal(options[1].setExpression,'r[0] = 8');
 assert.equal(fields(model.records[4]).target,'unknown');
});

test('codeX menu construction honors replace and append, defers presentation to DYNDO and excludes the paging button',t=>{
 const strings=['','元の表題','消える','表題','進む','次のページ','風が吹く。'];
 const entries=Array.from({length:6},(_,i)=>op(0xd3,4,i===0?0x10001:i,i===1?0x10002:0,0));
 const commands=[op(0xd2,1,0),op(0xd3,2,55,0,0),op(0xd2,3,0),entries[0],op(0xd2,3,1),
  ...entries.slice(1),op(0xd4,5),msg(6),op(0xd5,0,1,0),op(0xd2,1,0),op(0xd3,2,7,0,0)];
 const model=read(t,strings,commands);
 assert.deepEqual(model?.records.map(r=>r.text),['風が吹く。','表題',...Array(6).fill('進む'),'次のページ']);
 assert.equal(model.choices.length,1);
 assert.equal(model.choices[0].after,0);
 assert.deepEqual(model.choices[0].options.map(o=>o.selection),[undefined,1,2,3,4,5]);
 assert.equal(fields(model.records[2]).setExpression,'unknown');
 assert.equal(fields(model.records[3]).condition,'unknown');
 assert.equal(model.records.at(-1).role,'next-page');
 assert.equal(model.records.at(-1).kind,'ui');
});

test('codeX dynamic destinations require temp 0, register 0, the right comparison polarity and a real instruction',t=>{
 const menu=[op(0xd2,0,0),op(0xd3,1,7,0,0),op(0xd5,0,0,0)];
 const dest=Buffer.concat(menu).length+14;
 for(const [temp,reg,jump,address] of [[1,0,4,dest],[0,1,4,dest],[0,0,3,dest],[0,0,4,dest+2]]){
  const cmp=Buffer.concat([u16(0x4800),u16(temp),u16(reg),u16(7)]);
  const m=read(t,['','進む','朝だ。'],[...menu,cmp,op(jump,address),msg(2)]);
  assert.equal(m?.records[0]?.selection,7);
  assert.equal(fields(m.records[0]).target,'unknown');
  assert.equal(fields(m.records[0]).targetKind,'unknown');
 }
 const reset=read(t,['','進む','朝だ。'],[...menu.slice(0,2),op(5,34),menu[2],msg(2)]);
 assert.deepEqual(reset.records.map(r=>r.text),['朝だ。']);
});

test('codeX TXT and TXA wait independently after inline rendering, with box-relative wait markers',t=>{
 const data=['使わない','|朝日[あさひ]','^n風','曇る<','^g 23','空^a007','朝>','雨。'];
 const m=read(t,data,[op(0x5a,2,10,300),op(0x64,2,45,80),op(0x2a,2,1),op(0x42,100,999,0,0),
  msg(1,1),append(2,1),append(3,1),op(0x53,2),msg(5,0x10001,4),msg(6,1),op(0x0d,4),msg(7,1)]);
 assert.equal(m?.records[0]?.text,'朝日\n風曇る');
 const [line,graphic,last,plain]=m.records.map(r=>fields(r));
 assert.deepEqual(line.controls,[
  {type:'wait',at:2,x:55,y:380},{type:'break',at:2},{type:'wait',at:4,x:55,y:380},
  {type:'noWait',at:6},{type:'clear',at:6},
 ]);
 assert.equal(line.voice,'unknown');
 assert.equal(graphic.speakerRef,'^g 23');
 assert.equal(graphic.speaker,'unknown');
 assert.equal(graphic.kind,'dialogue');
 assert.deepEqual(graphic.controls,[{type:'image',at:1,value:'^a007'}]);
 assert.deepEqual(last.controls,[{type:'wait',at:1,x:55,y:380},{type:'pause',at:1,ms:400}]);
 assert.deepEqual(plain.controls,[{type:'wait',at:2,x:55,y:380}]);
});

test('codeX font slots, pitch, inline size changes and ruby metrics keep distinct ranges and discard dynamic operands',t=>{
 const model=read(t,['背景','^s2空[そら]^s1^fm色。'],[op(0x2a,1,1),op(0x61,1,4),
  op(0x6b,1,5,0xfffe),op(0x6c,1,2,12,0xfffd),msg(1),op(0x61,1,0x10001),
  op(0x6b,1,0x10002,0),op(0x6c,1,0x10002,0x10003,0),msg(1)]);
 assert.equal(model?.records[0]?.text,'空色。');
 const spans=r=>Object.fromEntries(r.effects.map(s=>[s.type,[s.value,s.start,s.end]]));
 assert.deepEqual(spans(model.records[0]),{
  fontIndex:['4',0,1],font:['m',1,3],lineSpacing:['5',0,3],tracking:['-2',0,3],
  rubyFontIndex:['2',0,1],rubySize:['12',0,1],rubyOffset:['-3',0,1],sizeDelta:['10',0,1],
 });
 assert.deepEqual(spans(model.records[1]),{
  font:['m',1,3],tracking:['0',0,3],rubyOffset:['0',0,1],sizeDelta:['10',0,1],
 });
});

test('codeX static SELECT stores its zero-based result separately from the label and menu caption',t=>{
 const menu=Buffer.alloc(60);
 menu.writeUInt16LE(14);menu.writeUInt16LE(2,2);menu.writeUInt32LE(60,8);menu.writeUInt32LE(90,12);
 menu.writeUInt32LE(1,28);menu.writeUInt32LE(2,32);menu.writeUInt32LE(5,48);
 const model=read(t,['背景','^g6海','山'],[menu,msg(1),msg(2)]);
 assert.deepEqual(model?.choices[0]?.options.map(o=>[o.selection,o.target,o.setExpression]),
  [[0,96,'r[5] = 0'],[1,126,'r[5] = 1']]);
 assert.equal(model.records[0].text,'海');
 assert.equal(fields(model.records[0]).speakerRef,'unknown');
 assert.equal(fields(model.records[2]).speakerRef,'unknown');
});
