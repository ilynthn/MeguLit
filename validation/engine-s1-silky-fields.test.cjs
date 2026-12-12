// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {sjis,u32,ai5Mes,ai5Code}=require('./helpers/engine-fixtures-f4a.cjs');
const reader=require('../services/original-engines/silky.cjs');
const fields=r=>require('../core/script-line-sync.cjs').scriptFields(r);

function scene(t,bytes){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mes-fields-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,'s.mes'),bytes);
 return reader.semanticScenes?.(dir)[0]||{records:reader.parse(bytes).lines.map(text=>({text})),choices:[]};
}

const cat=(...parts)=>Buffer.concat(parts.map(p=>typeof p==='number'?Buffer.from([p]):p));
const op=(code,n)=>cat(code,u32(n>>>0).reverse());
const int=n=>op(0x32,n),str=s=>cat(0x33,sjis(s),0),say=s=>cat(0x0b,sjis(s),0);
const sys=(fn,sub,...args)=>cat(...args.map(x=>typeof x==='number'?int(x):x),int(sub),int(fn),0x18);

for(const variant of ['Silky','AI6WIN'])test(variant+' MESSAGE needs a matching relative offset and ordinal, including zero',t=>{
 const left=cat(op(0x19,0),say('上'),variant==='Silky'?0x1c:0x1b,0,say('下'));
 const right=cat(op(0x19,1),say('朝'),op(0x19,0),say('夜'),0);
 const head=variant==='Silky'?cat(u32(2),u32(1),u32(0),u32(left.length),u32(0)):cat(u32(2),u32(0),u32(left.length));
 const bytes=cat(head,left,right);
 const {records}=scene(t,bytes);
 assert.deepEqual(records.map(r=>r.messageSerial),[0,1,undefined]);
 assert.deepEqual(records.map(r=>r.text),['上\n下','朝','夜']);
 assert.deepEqual(records.map(r=>fields(r).read),['unknown','unknown','unknown']);
 // The legacy reader can mistake AI6's first offset for a Silky count.
 assert.deepEqual(reader.parse(bytes).lines,variant==='Silky'?['上','下','朝','夜']:['上','朝','夜']);
});

const word=n=>n<128?[n]:[0xf1,n&255,n>>8];
const write=(index,...values)=>[7,{c:[index]},{b:0},{c:word(values[0])},{g:values.slice(1).map(word)}];
const call=(fn,...values)=>[0x0d,{c:[fn]},{v:values.map(n=>({c:word(n)}))}];
const font=[write(12,16,24,1),call(0),call(12,0xa2)];

test('AI5 Classics applies font height and weight, and retains both palette indices and script bounds',t=>{
 const bytes=ai5Code([write(5,8,120,70,424),...font,[1,{s:'春'}],call(12,0x13),[1,{s:'色'}],call(11,8),
  [1,{s:'月'}],call(11,0),call(23,5),[1,{s:'夜'}],[0]]);
 const {records}=scene(t,bytes);
 assert.deepEqual(records.map(r=>r.text),['春色','月','夜']);
 const [a,b,c]=records.map(fields);
 assert.deepEqual(a.window,{y:120,bounds:{unit:'script',left:8,top:120,right:70,bottom:424}});
 assert.equal(a.size,24);
 assert.deepEqual(a.effects,[
  {type:'palette',value:'2',start:0,end:1},{type:'backgroundPalette',value:'10',start:0,end:1},
  {type:'bold',value:'true',start:0,end:1},{type:'palette',value:'3',start:1,end:2},
  {type:'backgroundPalette',value:'1',start:1,end:2},{type:'bold',value:'true',start:1,end:2}]);
 assert.deepEqual([a.colors,a.controls,b.controls,c.effects],['unknown',[{type:'pause',at:2,ms:30}],[{type:'wait',at:1}],'unknown']);
 assert.deepEqual(reader.parse(bytes).lines,['春','色','月','夜']);
});

test('AI5 rejects ambiguous SYS ids, dynamic assignments and the same font bytes in a different version',t=>{
 const light=ai5Code([...font,[2,{s:'OK'}],call(11),
  [7,{c:[13]},{b:0},{c:[0x80,2]},{g:[]}],call(0),[1,{s:'声'}],
  [0x0d,{c:[5]},{v:[{c:[3]},{s:'voice.ogg'}]}],[1,{s:'音'}],[0]]);
 const {records}=scene(t,light);
 assert.equal(records[0].role,'body');
 assert.equal(fields(records[0]).size,24);
 assert.deepEqual(records.slice(1).map(r=>[fields(r).size,fields(r).voice]),[['unknown','unknown'],['unknown','unknown']]);
 for(const bytes of [
  ai5Mes(ai5Code([...font,[1,{s:'晴れ'}],[0]]),2),
  ai5Code([call(12,5),[1,{s:'晴れ'}],[0]]),
  ai5Code([call(23,5),[1,{s:'晴れ'}],[0]]),
  ai5Code([write(12,16,24,1),[0x0d,{c:[0]},{v:[{c:[0x80,1]}]}],call(12,2),[1,{s:'晴れ'}],[0]])]){
  const record=fields(scene(t,bytes).records[0]);
  assert.deepEqual([record.text,record.size,record.effects],['晴れ','unknown','unknown']);
 }
});

function ai5Menu({op=0xf0,offset=0,variable=18,lookup=true,dynamic=false,complex=false}={}){
 const parts=[ai5Code([[1,{s:'朝'}]])];
 for(const [no,label] of [[0,'東'],[1,''],[4,'西']]){
  const block=ai5Code(complex&&no===0?[[1,{s:label}],[1,{s:'町'}],[0]]:label?[[1,{s:label}],[0]]:[[0]]);
  const def=addr=>ai5Code([[0x10,{v:[{c:dynamic&&no===0?[0x80,4]:[no]}]},{i:addr}]]);
  parts.push(def(Buffer.concat(parts).length+def(0).length+block.length),block);
 }
 parts.push(ai5Code([[0x15]]));
 if(lookup)parts.push(ai5Code([[0x0d,{c:[15]},{v:[{c:[0x80,variable]}]}]]));
 const jump=addr=>ai5Code([[0x0b,{c:[22,0xa0,0,4,op]},{i:addr}],[1,{s:'昼'}]]);
 const target=Buffer.concat(parts).length+jump(0).length;
 return {target,bytes:cat(...parts,jump(target+offset),ai5Code([[1,{s:'夜'}],[0]]))};
}
test('AI5 MENU_EXEC skips empty entries without renumbering or treating definition offsets as branches',t=>{
 const {bytes,target}=ai5Menu(),m=scene(t,bytes);
 assert.deepEqual(m.choices.map(g=>g.after),[0]);
 assert.deepEqual(m.records.map(r=>r.kind),['unknown','choice','choice','unknown','unknown']);
 assert.deepEqual(m.choices[0].options,[
  {text:'東',selection:0,target:undefined},{text:'西',selection:4,target,targetKind:'byte'}]);
 assert.equal(m.records[4].lineId,target);
 for(const args of [{op:0xef},{offset:1},{variable:17},{lookup:false}]){
  const group=scene(t,ai5Menu(args).bytes).choices[0];
  assert.equal(group.options.length,2);
  assert.ok(group.options.every(o=>o.target==null&&o.targetKind==null));
 }
 const partial=scene(t,ai5Menu({dynamic:true}).bytes);
 assert.deepEqual(partial.choices[0].options.map(o=>[o.selection,o.target]),[[undefined,undefined],[4,undefined]]);
 const complex=scene(t,ai5Menu({complex:true}).bytes);
 assert.deepEqual(complex.choices,[]);
 assert.deepEqual(complex.records.map(r=>r.text),['朝','昼','夜']);
 assert.deepEqual(reader.parse(bytes).lines,['朝','東','西','昼','夜']);
});

test('AI6WIN keeps the checkpoint, nameplate and voice apart from SE, stops and PUSH_STR',t=>{
 const line1=cat(op(0x19,0),sys(17,1,5,str('cv/v01.ogg')),sys(16,1,3,str('bell.wav')),say('【？？？】'),say('「声」'));
 const voice2=sys(17,5,7,str('v02')),line2=cat(voice2,op(0x19,1),say('〈葵〉「はい」'));
 const line3=cat(op(0x19,2),sys(17,1,1,str('v03')),sys(17,2,1),say('［夏］「また」'));
 const bytes=cat(u32(3),u32(0),u32(line1.length+voice2.length),u32(line1.length+line2.length),line1,line2,line3,
  sys(16,5,9,str('se.ogg')),say('雨'),sys(17,1,8,str('v04')),sys(90,0),say('空'),str('背景'),say('【設定】'),0);
 const {records}=scene(t,bytes);
 assert.deepEqual(records.map(r=>r.text),['？？？','「声」','葵','「はい」','夏','「また」','雨','空','【設定】']);
 const [a,b,c,...rest]=records.filter(r=>r.kind!=='speaker-name').map(fields);
 assert.deepEqual([a.kind,a.speaker,a.hiddenName,a.messageSerial,a.voice,a.voiceOwner,a.voiceTracks],
  ['dialogue','？？？',true,0,'cv/v01','unknown','unknown']);
 assert.deepEqual([b.speaker,b.voice,b.messageSerial,c.speaker,c.voice,c.messageSerial],['葵','v02',1,'夏','unknown',2]);
 assert.ok(rest.every(r=>r.voice==='unknown'&&r.speaker==='unknown'));
 assert.ok(reader.parse(bytes).lines.includes('背景'));
});

test('AI6WIN reads explicit font, box, timed wait, backlog, page, cursor and decimal inserts',t=>{
 const setup=cat(int(20),int(42),0x0e,int(40),int(43),0x0e,sys(10,0,24,28));
 const first=cat(op(0x19,0),say('空'),sys(27,0,50),sys(23,3),sys(31,0,4));
 const second=cat(op(0x19,1),say('海'),0x1b,1,sys(23,3),sys(11,0,-12),say('度'),
  sys(11,0,cat(int(9),4)),say('人'),sys(10,0,24,0),say('月'),0);
 const bytes=cat(u32(2),u32(setup.length),u32(setup.length+first.length),setup,first,second);
 const {records}=scene(t,bytes);
 assert.deepEqual(records.map(r=>r.text),['空','海','-12度','人','月']);
 const [a,b,c,d,e]=records.map(fields);
 assert.deepEqual([a.messageSerial,a.window,a.size,a.backlog,a.read],[0,{x:20,y:40},28,true,'unknown']);
 assert.deepEqual(a.controls,[{at:1,type:'pause',ms:50},{at:1,type:'page'}]);
 assert.deepEqual(b.controls,[{at:1,type:'cursor',x:20,y:40}]);
 assert.deepEqual([b.size,c.size,c.backlog,e.size],[28,28,'unknown','unknown']);
 assert.deepEqual(d.refs,[{start:0,end:0,ref:'g0[9]'}]);
});

function ai6Menu({cmp=0x43,sub=11,offset=0,repeat=false,only=false}={}){
 const parts=[only?sys(1,0,0):cat(say('朝'),sys(1,0,0))];
 for(const [id,body] of [[2,str('東')],[repeat?2:4,only?str('西'):say('西')]]){
  const skip=Buffer.concat(parts).length+10+body.length+1;
  parts.push(cat(int(id),op(0x1a,skip),body,1));
 }
 parts.push(sys(31,sub));
 if(only)return {bytes:cat(u32(0),...parts,0)};
 const target=Buffer.concat(parts).length+11+say('昼').length;
 return {bytes:cat(u32(0),...parts,int(3),cmp,op(0x14,target+offset),say('昼'),say('夜'),0),target:4+target};
}
test('AI6WIN reads menu return values, never mistakes ADDLIST skip addresses for branch destinations',t=>{
 const {bytes,target}=ai6Menu(),m=scene(t,bytes);
 assert.deepEqual(m.choices.map(g=>g.after),[0]);
 assert.deepEqual(m.records.map(r=>r.text),['朝','東','西','昼','夜']);
 assert.deepEqual(m.choices[0].options,[{text:'東',selection:3,target,targetKind:'byte'},{text:'西',selection:5,target:undefined}]);
 assert.equal(m.records[4].lineId,target);
 for(const args of [{cmp:0x42},{offset:1},{repeat:true},{only:true}]){
  const group=scene(t,ai6Menu(args).bytes).choices[0];
  assert.equal(group.options.length,2);
  assert.ok(group.options.every(o=>o.target==null&&o.targetKind==null));
 }
 const other=scene(t,ai6Menu({sub:14}).bytes);
 assert.deepEqual(other.choices,[]);
 assert.deepEqual(other.records.map(r=>r.text),['朝','昼','夜']);
});

test('MES control-flow joins, unsupported profiles and incomplete pushes never inherit guessed fields',t=>{
 const candidate=cat(sys(17,1,2,str('v05')),int(10),int(42),0x0e,int(15),int(43),0x0e,sys(10,0,18,22));
 const ai6=cat(u32(1),u32(0),op(0x19,0),say('朝'),int(7),4,
  op(0x14,5+say('朝').length+6+5+candidate.length),candidate,say('【空】「海」'),
  sys(11,0,404),sys(90,0),sys(17,1,7,str('v06')),str('画像'),say('夜'),0);
 const {records}=scene(t,ai6);
 assert.deepEqual(records.map(r=>r.messageSerial),[0,undefined,undefined]);
 assert.deepEqual(records.map(r=>r.text),['朝','【空】「海」','夜']);
 assert.ok(records.slice(1).every(r=>!r.speaker&&!r.voice&&!r.size&&!r.window));
 // The variant with an operand after MUL cannot use this syscall table.
 const later=cat(u32(1),u32(0),0x36,0,sys(17,1,0,str('v09')),say('昼'),0);
 assert.deepEqual(scene(t,later).records.map(r=>r.voice),[undefined]);
 const target=ai5Code([font[0]]).length+5;
 const split=ai5Code([[0x0c,{i:target}],...font,[1,{s:'花'}],[0]]);
 const value=fields(scene(t,split).records[0]);
 assert.deepEqual([value.text,value.size,value.effects],['花','unknown','unknown']);
});
