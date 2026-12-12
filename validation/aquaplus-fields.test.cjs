// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {isBody,scriptFields}=require('../core/script-line-sync.cjs');
const model=require('../services/script-model.cjs');
const aquaplus=require('../services/original-engines/aquaplus.cjs');
const pck=require('../services/original-engines/aquaplus-pck.cjs');
const leaf=require('../services/original-engines/leaf-pak.cjs');

function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'script-fields-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,b] of Object.entries(files))fs.writeFileSync(path.join(dir,name),b);
 return dir;
}
function read(dir,reader){
 const engine=reader.engine||reader,exe=path.join(dir,'game.exe');
 const before=engine.scenes(dir).map(s=>engine.parse(s.read())),sources=engine.sources(dir);
 const direct=reader.semanticScenes?.(dir,dir,{fields:true})||[];
 assert.equal(direct.length,1,'one script scene with structured messages in execution order');
 assert.deepEqual(reader.semanticScenes(dir,dir),[]);
 assert.deepEqual(reader.semanticSources(dir,dir),[]);
 assert.equal(model.backend(exe,engine.id),null);
 const scenes=model.read(dir,exe,engine.id);
 assert.deepEqual(scenes,direct);
 assert.deepEqual(engine.sources(dir),sources);
 assert.deepEqual(engine.scenes(dir).map(s=>engine.parse(s.read())),before);
 return scenes[0];
}

const bytes=(...n)=>Buffer.from(n);
function words(...values){
 const b=Buffer.alloc(4*values.length);
 values.forEach((n,i)=>b.writeUInt32LE(n>>>0,i*4));return b;
}
function kcap(files){
 const entries=Object.entries(files),head=Buffer.alloc(16+44*entries.length);
 head.write('KCAP');head.writeUInt32LE(entries.length,12);
 let offset=head.length;
 entries.forEach(([name,data],i)=>{
  const p=16+i*44;
  head.write(name,p+4);
  words(data.length,offset,data.length).copy(head,p+32);
  offset+=data.length;
 });
 return Buffer.concat([head,...Object.values(files)]);
}
const signatures={
 130:[5,3,3],131:[5,3,3],133:[5,3,3],137:[3,3],138:[3,3,3,3,3],139:[3,3,3,3,3,3],
 141:[3,3],142:[3,3,3],143:[3,3],144:[6],208:[5,3,3,3],209:[3],220:[3],
};
function functions(start,end,vi='VI'){
 const parts=[words(start)];
 for(let id=start;id<end;id++){
  const params=signatures[id]||[],record=Buffer.alloc(120);
  record.write(id===137?vi:'f'+id);record[32]=params.length;
  record.writeUInt32LE(3,36);record.set(params,40);parts.push(record);
  for(const [i] of params.entries())parts.push(sjis(id===130&&!i?'初期値,':','));
 }
 return Buffer.concat(parts);
}
const str=n=>[3,n],integer=n=>[5,3,n];
const call=(id,...args)=>[...args.flatMap(a=>Array.isArray(a)?a:integer(a)),4,id,6,30];
function wa2(t,code,cells,extra={}){
 const bnr=Buffer.concat([Buffer.from('LSCR'),words(20,1,0,20),words(...code,0,1)]);
 return game(t,{'script.pak':kcap({
  'LFScriptFunc.fnc':functions(0,200),'LFScriptFuncEx.fnc':functions(200,221),
  '1001.bnr':bnr,'1001.txt':sjis(cells.join(',')+','),...extra,
 })});
}

test('LSCR catalogue and indexed calls control message order, names, inline spans, voices and waits',t=>{
 const cells=['使わない文字です','後のせりふです','？？？','<B255000016:<F24:<A朝>>><R空|そら>\\nまだ\\k<W12:早い>','雨でした'];
 const dir=wa2(t,[
  ...call(137,0,3210),...call(220,1),...call(144,str(2)),...call(138,8,255,0,0,55),
  ...call(131,str(3),17,1),...call(220,0),...call(142,0,0,0),...call(139,5,43,0,255,77,0),
  ...call(133,str(1),19,0),...call(134),...call(144,-1),...call(131,str(4),25,1),
  ...call(130,[5,5,-1],26,1),
 ],cells);
 const scene=read(dir,aquaplus);
 assert.deepEqual(scene.records.map(r=>r.kind),['speaker-name','dialogue','dialogue','narration','narration']);
 const [a,b,c,d]=scene.records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual([a.text,b.text,c.text,d.text],['朝空\nまだ早い','後のせりふです','雨でした','初期値']);
 assert.deepEqual([a.command,a.messageSerial,a.speaker,a.hiddenName,a.speakerId],[131,17,'？？？',true,'unknown']);
 assert.deepEqual([a.voice,a.voiceOwner,a.window.type,a.backlog,a.read],['3210_0055_08.ogg','8','nvl',true,'unknown']);
 assert.deepEqual(a.colors,[{start:0,end:1,color:'#ff0010'}]);
 assert.deepEqual(a.effects,[{start:0,end:1,type:'emphasis',value:'true'},{start:0,end:1,type:'size',value:'24'}]);
 assert.deepEqual(a.ruby,[['空','そら']]);
 assert.deepEqual(a.readings,[{start:1,end:2,reading:'そら'}]);
 assert.deepEqual(a.controls,[{at:2,type:'break'},{at:5,type:'wait'},{at:5,type:'pause',ms:120},{at:7,type:'wait'}]);
 assert.deepEqual([b.speakerId,b.speaker,b.voice,b.voiceOwner,b.window.type],['0','unknown','0043_0077_05.ogg','5','adv']);
 assert.deepEqual([b.command,b.pageControl,b.controls],[133,'append',[{type:'wait',at:b.text.length}]]);
 assert.deepEqual([c.speaker,c.voice,c.pageControl],['unknown','unknown','replace']);
 assert.deepEqual(aquaplus.parse(sjis(cells.join(','))).lines.slice(0,2),cells.slice(0,2));
});

test('LSCR maps only a direct zero-based SetSelect switch, resets state at joins and rejects bad destinations',t=>{
 const cells=['先に帰ります','続ける','帰る','それから','帰宅した','読み飛ばす文字です'];
 for(const discard of [false,true]){
  const code=[
   ...call(144,str(1)),...call(131,str(0),10,1),
   ...call(208,str(1),2,1,0),...call(208,str(2),3,0,1),
  ];
  const table=code.length+3;
  code.push(0,7,2,0,1,0,0,0,...integer(0),4,209);
  if(discard)code.push(6,30,...integer(0));
  code.push(0,16);
  const offset=()=>20+4*code.length;
  const first=code[table+2]=offset();
  code.push(...call(131,str(3),12,1),0,10);
  const second=code[table]=offset();
  code.push(...call(131,str(4),13,1),0,10);
  code[table+4]=offset();
  const scene=read(wa2(t,code,cells),aquaplus);
  assert.deepEqual(scene.records.map(r=>r.text),['続ける','先に帰ります','続ける','帰る','それから','帰宅した']);
  assert.equal(scene.choices[0].after,1);
  const [a,b]=scene.choices[0].options;
  assert.deepEqual([a.selection,a.enabledWhen,a.conditional],[0,{flag:2,equals:1},true]);
  assert.deepEqual([b.selection,b.enabledWhen,b.conditional],[1,{flag:3,equals:0},undefined]);
  assert.deepEqual([a.target,b.target,a.targetKind],discard?[undefined,undefined,undefined]:[first,second,'byte']);
  assert.equal(scriptFields(scene.records.at(-1)).speaker,'unknown');
  code[table]+=4; // operand of the target instruction
  const bad=wa2(t,code,cells);
  assert.equal(model.read(bad,path.join(bad,'game.exe'),'aquaplus'),null);
 }
});

test('LSCR keeps dynamic operands unknown, withholds ambient voices, and rejects incompatible catalogues and scripts',t=>{
 const cells=['？？？','名前はわかりません','これは未使用です'];
 const code=[...call(144,str(0)),...call(144,[1,0]),...call(137,0,123),
  ...call(138,2,255,-1,0,12),...call(131,str(1),[2,0],1),
  ...call(131,[2,0],0,1)];
 const scene=read(wa2(t,code,cells),aquaplus);
 assert.equal(scene.records.length,1);
 const row=scriptFields(scene.records[0]);
 assert.equal(row.text,cells[1]);
 for(const k of ['kind','speaker','speakerId','messageSerial','voice','voiceOwner'])assert.equal(row[k],'unknown');
 for(const extra of [
  {'LFScriptFunc.fnc':functions(0,200,'Other')},
  {'LFScriptFuncEx.fnc':functions(200,221).subarray(0,20)},
  {'1001.bnr':Buffer.concat([Buffer.from('LSCR'),words(20,1,0,24,...code)])},
  {'1001.bnr':Buffer.concat([Buffer.from('LSCR'),words(20,1,0,20,...code,4)])},
 ]){
  const dir=wa2(t,code,cells,extra);
  assert.equal(model.read(dir,path.join(dir,'game.exe'),'aquaplus'),null);
 }
});

function sdat(body){
 const name=Buffer.from('A.MES.BIN\0');
 const pk=(16+name.length+3)&~3,offset=pk+24,b=Buffer.alloc(offset);
 b.write('Filename');b.writeUInt32BE(16+name.length,8);b.writeUInt32BE(4,12);name.copy(b,16);
 b.write('Pack    ',pk);
 [16,1,offset,body.length].forEach((n,i)=>b.writeUInt32BE(n,pk+8+4*i));
 return Buffer.concat([b,body]);
}
function mes(id,speaker,text){
 const header=Buffer.alloc(8);
 header[0]=15;header.writeUInt32BE(id,1);header.writeUInt16BE(speaker,5);
 if(speaker===0xffff)header[7]=255;
 return Buffer.concat([header,sjis(text),bytes(0,0x41,0,0x22,0)]);
}
test('Filename PCK uses MES.BIN record fields, not punctuation or a plausible nested 0F',t=>{
 const data=Buffer.concat([
  bytes(0x11,1,0,0,0,0,0,0x14),mes(41,0,'「朝だ」'),
  mes(48,31,'<R雪|ゆき>\\n<c4白い>\\k花\\m'),
  bytes(0x42,1),mes(49,65535,'続ける'),bytes(0x42,1),mes(50,65535,'やめる'),
  bytes(0x43,0),mes(51,0,'もっともらしい引数'),
 ]);
 const dir=game(t,{'Script.sdat':sdat(data)});
 const scene=read(dir,pck);
 assert.deepEqual(scene.records.map(r=>r.text),['「朝だ」','雪\n白い花','続ける','やめる']);
 assert.deepEqual(scene.records.map(r=>r.messageSerial),[41,48,49,50]);
 const [a,b]=scene.records.map(r=>scriptFields(r));
 assert.deepEqual([a.kind,a.role,a.speaker,a.speakerId],['unknown','body','unknown','0']);
 assert.deepEqual([b.command,b.speakerId,b.voice],[15,'31','unknown']);
 assert.deepEqual(b.effects,[{start:2,end:4,type:'palette',value:'4'}]);
 assert.deepEqual(b.ruby,[['雪','ゆき']]);
 assert.deepEqual(b.readings,[{start:0,end:1,reading:'ゆき'}]);
 assert.deepEqual(b.controls,[{at:1,type:'break'},{at:4,type:'wait'},{at:5,type:'wait'}]);
 assert.equal(scene.choices[0].after,1);
 assert.deepEqual(scene.choices[0].options.map(o=>[o.text,o.target]),[['続ける',undefined],['やめる',undefined]]);
 assert.equal(pck.parse(data).lines.at(-1),'もっともらしい引数'); // legacy scan stays separate
 for(const body of [Buffer.concat([bytes(0x43,0),data]),mes(40,0,'<R欠損|けっそん'),mes(42,1,'途切れた').subarray(0,-5)]){
  const bad=game(t,{'Script.sdat':sdat(body)});
  assert.equal(model.read(bad,path.join(bad,'game.exe'),'aquaplus-pck'),null);
 }
});

function leafPak(rows,packed=false){
 const offsets=[],chunks=[];
 let size=0;
 for(const row of rows){
  offsets.push(size);
  const data=sjis(row+'\0');
  chunks.push(data);size+=data.length;
 }
 const raw=Buffer.concat([words(rows.length,...offsets),...chunks]);
 const blocks=[];
 if(packed)for(let i=0;i<raw.length;i+=8)blocks.push(bytes(255),raw.subarray(i,i+8));
 const body=packed?Buffer.concat([words(8+raw.length+blocks.length/2,raw.length),...blocks]):raw;
 const name=Buffer.alloc(16);name.write('n2mes000.mes');
 return Buffer.concat([words(1),name,words(body.length,Number(packed),32),body]);
}
test('Leaf MES consumes complete name commands, click waits and player-name references only in WAMES',t=>{
 const original=leafPak(['{#bgx 2004 06#mon#name しずかな夜ko#name 0朝kまたkr雨ko}',
  '{#name 8おやすみ%N0000#pcm 047さんko}','{#name 1不完全}','無関係な#name 8文字列ko'],true);
 const other=leafPak(['{#name 1別の台本ko}']);
 const dir=game(t,{'WAMES.PAK':original,'CNMES.PAK':other});
 const scene=read(dir,leaf);
 assert.deepEqual(leaf.engine.sources(dir),[path.join(dir,'CNMES.PAK')]);
 assert.deepEqual(leaf.semanticSources(dir,dir,{fields:true}),[path.join(dir,'WAMES.PAK')]);
 const rows=scene.records.map(r=>scriptFields(r));
 assert.deepEqual(rows.map(r=>[r.text,r.speakerId]),[['しずかな夜','unknown'],['朝また\n雨','0'],['おやすみさん','8']]);
 assert.deepEqual(rows[1].controls,[{at:1,type:'wait'},{at:3,type:'break'}]);
 assert.deepEqual(rows[2].refs,[{start:4,end:4,ref:'N0000'}]);
 assert.deepEqual([rows[2].kind,rows[2].command,rows[2].voice,rows[2].speaker],['dialogue','#name','unknown','unknown']);
 const bad=Buffer.from(other);bad.writeUInt32LE(99999,36);
 for(const files of [{'CNMES.PAK':other},{'WAMES.PAK':bad}]){
  const gameDir=game(t,files);
  assert.equal(model.read(gameDir,path.join(gameDir,'game.exe'),'leaf-pak'),null);
 }
});

test('LSCR restores outer styles, keeps concurrent tracks apart and drops incomplete selections',t=>{
 const cells=['<B255000000:赤<C4中>左<B000255000:緑>外>\\^~\\|\\<\\>\\\\','二人の声です','ここで終わります','未確定の選択肢'];
 const dir=wa2(t,[
  ...call(142,8,0,0),...call(138,7,100,0,0,84),...call(131,str(0),1,1),
  ...call(137,0,812),...call(138,-1,100,0,0,90),...call(139,7,92,0,200,85,1),...call(131,str(1),2,1),
  ...call(138,2,100,0,0,10),...call(141,0,0),...call(131,str(2),3,1),...call(208,str(3),1,0,0),
 ],cells);
 const scene=read(dir,aquaplus);
 assert.deepEqual(scene.choices,[]);
 assert.equal(scene.records.length,3);
 const [a,b,c]=scene.records.map(r=>scriptFields(r));
 assert.equal(a.text,'赤中左緑外^,|<>\\');
 assert.deepEqual(a.colors.map(s=>[a.text.slice(s.start,s.end),s.color]),
  [['赤','#ff0000'],['左','#ff0000'],['緑','#00ff00'],['外','#ff0000']]);
 assert.deepEqual(a.effects,[{type:'palette',value:'4',start:1,end:2}]);
 // No VI has run at the first line. Do not borrow a chapter from the
 // filename or attach a voice explicitly stopped before the last line.
 assert.deepEqual([a.voice,b.voice,b.voiceOwner,c.voice],Array(4).fill('unknown'));
 assert.deepEqual(b.voiceTracks.map(v=>[v.channel,v.voice,v.voiceOwner]),
  [[0,'0812_0090_08.ogg','8'],[1,'0092_0085_07.ogg','7']]);
});

test('LSCR reopens the ADV window with a separate background flag and the previous actor',t=>{
 const dir=wa2(t,[
  ...call(220,0),...call(142,6,0,0),...call(131,str(0),15,1),
  ...call(142,-1,1,0),...call(131,str(1),16,1),
  ...call(142,-1,[2,0],0),...call(131,str(2),17,1),
 ],['朝が来た','風が光る','窓の外']);
 const body=read(dir,aquaplus).records.filter(isBody);
 assert.deepEqual(body.map(r=>[r.speakerId,r.window?.type,r.window?.background]),[
  ['6','adv','normal'],['6','adv','transparent'],['6','adv',undefined]]);
 assert.deepEqual(aquaplus.semanticScenes(dir,null,{fields:true,live:true}),[]);
});
