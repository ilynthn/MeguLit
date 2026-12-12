// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {cpk,mpk}=require('./helpers/scenario-containers.cjs');
const reader=require('../services/original-engines/mages.cjs');
const model=require('../services/script-model.cjs');
const {isBody,scriptFields=row=>row||{}}=require('../core/script-line-sync.cjs');
const u16=n=>[n&255,n>>>8&255],u32=n=>[...u16(n),...u16(n>>>16)];
const imm=n=>[...(n>=-16&&n<=15?[0x80|n&31]:[0xe0,...u32(n)]),0,0];
const slot=n=>[0x28,10,...imm(n)];
const mes=(id,actor=1,audio,anim)=>[1,12,(audio==null?0:1)|(anim==null?0:2),
 ...(audio==null?[]:audio),...imm(actor),...(anim==null?[]:imm(anim)),...u16(id)];
const main=[1,13,0];
function sc3(blocks,lines){
 const cs=reader._internal.charset();
 const encode=s=>typeof s==='string'?[...s].flatMap(ch=>{
  const index=cs.indexOf(ch);
  assert.ok(index>=0,ch);
  return [128|(index>>8),index&255];
 }):s;
 const bodies=lines.map(parts=>Buffer.from([...parts.flatMap(encode),255]));
 let cursor=12+4*blocks.length;
 const labels=blocks.map(b=>{const p=cursor;cursor+=b.length;return p;});
 const so=cursor,ro=so+4*bodies.length;
 cursor=ro+4;
 const offsets=bodies.flatMap(b=>{const at=cursor;cursor+=b.length;return u32(at);});
 return Buffer.concat([Buffer.from([83,67,51,0,...u32(so),...u32(ro),...labels.flatMap(u32)]),
  ...blocks.map(b=>Buffer.from(b)),Buffer.from([...offsets,0,0,0,0]),...bodies]);
}
function read(input){
 return reader._internal.semanticScript?.(input,'test.scx')??
  {records:reader.parse(input).lines.map(text=>({text,kind:'narration'})),choices:[]};
}

test('SC3 uses local expression widths, separates the character from the voice owner and rejects negative clip IDs',()=>{
 const bytes=sc3([[...mes(0,2,imm(0),3),...main,...mes(0,5,slot(8)),...main,
  ...mes(0,4,imm(-1)),...main,...mes(0,32,[0xa1,1,0,0]),...main,...mes(0,6,[0xc0,1,2,0,0]),...main]],
  [[[1],'？？？',[2],'「はる」']]);
 const rows=read(bytes).records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual(rows.map(r=>[r.speakerId,r.voice,r.voiceOwner]),[
  ['2','mpkvoice_0','3'],['5','unknown','unknown'],['4','unknown','unknown'],
  ['0','mpkvoice_257','0'],['6','mpkvoice_513','6']]);
 assert.ok(rows.every(r=>r.speaker==='？？？'&&r.hiddenName&&r.messageSerial===0&&r.read==='unknown'&&r.backlog==='unknown'));
 assert.equal(new Set(rows.map(r=>r.id)).size,5);
});

test('SC3 separates plate and body styles, ignores dynamic palette values and aligns ruby after the leading break',()=>{
 const bytes=sc3([[1,9,2,...imm(4),...mes(0),...main,1,11,0,5,...imm(8),1,10,8,...imm(4)]],
  [[[1,4,...imm(3)],'夏',[2,0,15,17,0,11,18,0,6,4,...imm(1)],'春',
   [12,0,120,9],'空',[10],'そら',[30,11,14,31,4,...slot(4)],'春',[8]]]);
 const [plate,r]=read(bytes).records,fields=scriptFields(r);
 assert.deepEqual(plate.effects,[{type:'palette',value:'3',start:0,end:1}]);
 assert.deepEqual([fields.text,fields.align,fields.window],['春空\n春','center',{page:4}]);
 assert.deepEqual(fields.effects,[{type:'palette',value:'1',start:0,end:3},{type:'sizeRatio',value:'120',start:1,end:4}]);
 assert.deepEqual(fields.ruby,[['空','そら']]);
 assert.deepEqual(fields.readings,[{start:1,end:2,reading:'そら',perCharacter:true}]);
 assert.deepEqual(fields.controls.map(c=>[c.type,c.at]),[['break',0],['marginTop',0],['marginLeft',0],['parallel',2],
  ['break',2],['present',4],['wait',4],['clear',4],['waitVoice',4],['pause',4],['page',4]]);
 assert.equal(fields.controls.find(c=>c.type==='pause').cycles,8);
});

test('SC3 MesMain respects auto-advance, never takes a save checkpoint as a page or a read flag',()=>{
 const input=sc3([[1,9,1,...u16(45),...imm(2),...mes(0),1,13,1,...mes(1),...main,1,10,6,...imm(9),
  ...mes(2),1,13,1,1,10,7]], [['空',[25]],['海',[26]],['水']]);
 const rows=read(input).records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual(rows.map(r=>r.window),[{page:2},{page:2},{page:2}]);
 assert.deepEqual(rows[0].controls,[{type:'auto',at:1,syncVoice:true}]);
 assert.deepEqual(rows[1].controls,[{type:'auto',at:1,syncVoice:false}]);
 assert.deepEqual(rows[2].controls,[{type:'wait',at:1},{type:'clear',at:1}]);
 assert.ok(rows.every(r=>r.read==='unknown'));
});

function menu({extra=[],source=8,results=[1,2],present=true}={}){
 return sc3([[1,20,2,...u16(0),1,21,1,...mes(1),...main,
  1,18,0,...extra,...imm(0),1,18,1,...u16(2),1,18,2,...u16(3),...imm(7),
  ...(present?[1,19,0,1,19,1,1,19,2,...imm(8),0,8,...slot(source),...u16(3)]:[0,0])],
  [...mes(4),...main],[...mes(5),...main],results.flatMap(u16)],
  [['設定'],['行こう。'],['東',[9],'口',[10],'ぐち',[11]],['西口'],['ひがし。'],['にし。']]);
}
for(const saved of [true,false])test('SC3 Sel, Select and JumpTable follow the same result slot, savepoint='+saved,()=>{
 const bytes=menu({extra:saved?u16(0x712):[]}),m=read(bytes);
 assert.deepEqual(m.records.filter(isBody).map(r=>r.text),['行こう。','ひがし。','にし。']);
 assert.deepEqual(m.records.filter(r=>r.kind==='ui').map(r=>r.text),['設定']);
 assert.equal(m.choices[0]?.after,1);
 assert.deepEqual(m.choices[0].options,[
  {text:'東口',selection:0,target:bytes.readUInt32LE(16),targetKind:'byte'},
  {text:'西口',selection:1,target:bytes.readUInt32LE(20),targetKind:'byte'}]);
 assert.deepEqual(m.records.find(r=>r.kind==='choice').ruby,[['口','ぐち']]);
});
test('SC3 rejects data and unknown labels, another result register and menus never shown',()=>{
 const m=read(menu({results:[3,99]}));
 assert.deepEqual(m.choices[0]?.options.map(o=>o.text),['東口','西口']);
 for(const scene of [m,read(menu({source:4})),read(menu({results:[1]}))]){
  assert.ok(scene.choices[0].options.every(o=>o.target==null&&o.targetKind==null));
 }
 assert.equal(read(menu({present:false})).choices.length,0);
});

test('SC3 never restarts in a constant, an unknown opcode or a data-only label',()=>{
 const hidden=[...mes(0),...main];
 const data=Buffer.alloc(48);
 data.writeUInt16LE(2,0);data.writeUInt16LE(8,2);data.writeInt16LE(-12,4);data.writeInt16LE(300,6);
 data.writeUInt16LE(740,20);data.writeUInt16LE(28,30);data.writeUInt16LE(14,34);
 Buffer.from(hidden).copy(data,8);
 const bytes=sc3([[0xfe,0xe0,...hidden],[0x20,0x39,...hidden],
  [1,14,...imm(6),...u16(3),...mes(1),...main],data], [['読み込まない'],['読む。']]);
 const m=read(bytes);
 assert.deepEqual(m.records.filter(isBody).map(r=>r.text),['読む。']);
 const [layout,row]=m.records;
 assert.deepEqual([layout.command,layout.kind,layout.mode,layout.size],['SetMesModeFormat','system',6,28]);
 assert.deepEqual(layout.window,{id:8,x:-12,y:300,unit:'design',maxLineWidth:740,displayMode:2});
 assert.equal(layout.layout.rubySize,14);
 assert.equal(scriptFields(row).window,'unknown');
 assert.equal(scriptFields(row).size,'unknown');
});

test('SC3 does not borrow bytes from the next string or label, or resolve an external MSB ID locally',()=>{
 const bytes=sc3([[1,12,0,0xe0,0], [...mes(0),...main,...mes(1),...main],
  [1,12,128,...imm(3),...imm(1),...mes(2),...main]], [['途中',[9],'空'],['本物。'],['別の文。']]);
 const rows=read(bytes).records.filter(isBody);
 assert.deepEqual(rows.map(r=>[r.text,r.messageSerial]),[['本物。',1],['別の文。',2]]);
});

for(const container of ['mpk','cpk'])test('SC3 '+container+' reads Japanese Mes order and preserves physical paired order on both loads',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sc3-shell-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const id=container==='cpk'?'mages-cpk':'mages',exe=path.join(dir,'game.exe');
 const large='あいうえお'.repeat(430);
 const bytes=sc3([[...mes(1,4,imm(7)),...main,...mes(0),...main,...mes(1,3,imm(8)),...main]],
  [['一つめだよ。'],['二つめだよ。'],[large]]);
 const file=path.join(dir,container==='cpk'?'data/script.cpk':'USRDIR/script.mpk');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,container==='cpk'?cpk('1.scx',bytes):mpk([['1.scx',bytes]]));
 const engine=require('../services/original-engines/scenes.cjs').ENGINES[id];
 const physical=()=>engine.scenes(dir).map(s=>engine.parse(s.read()));
 const before=physical();
 assert.deepEqual(before[0]?.lines,['一つめだよ。','二つめだよ。',large]);
 const result=reader.semanticScenes&&require('../services/original-engines/'+id+'.cjs').semanticScenes?
  model.read(dir,exe,id):null;
 const rows=result?.flatMap(s=>s.records.filter(isBody));
 assert.deepEqual(rows?.map(r=>r.messageSerial),[1,0,1]);
 assert.deepEqual(rows.map(r=>r.voice),container==='cpk'?['7',undefined,'8']:['mpkvoice_7',undefined,'mpkvoice_8']);
 assert.deepEqual(model.read(dir,exe,id),result);
 assert.deepEqual(physical(),before);
});
