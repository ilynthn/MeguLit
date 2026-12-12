// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/npk.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const {createNpk}=require('../core/nitroplus-npk.cjs');
const key=Buffer.from(require('../services/original-engines/nitro-schemes.json').npk2['You and Me and Her'],'hex');

const num=n=>{const bytes=Buffer.alloc(4);bytes.writeInt32LE(n);return bytes;};
const join=(...parts)=>Buffer.concat(parts.map(p=>Buffer.isBuffer(p)?p:Buffer.from(p)));
const value=v=>v==null?num(0x01000001):typeof v==='number'?join(num(0x05000002),num(v)):
 join(num(0x08000010),num(Buffer.byteLength(v)),v);
const inst=(op,a=0,b=0,c=0,d=0)=>join(num(b),[op,a,c,d]);
const ret=inst(0x13,255);
function proto(strings,code,children=[],name='main'){
 const sizes=[strings.length,1,0,0,1,0,code.length,children.length];
 return join('TRAP',value('source.nut'),value(name),'TRAP',...sizes.map(num),
  'TRAP',...strings.map(value),'TRAP',value('this'),'TRAP','TRAP','TRAP',num(1),num(0),'TRAP',
  'TRAP',...code,'TRAP',...children,num(12),[0,0]);
}
function nut(fn,exports=[]){
 const body=join([250,250],'RIQS',num(1),fn,'LIAT');
 return join('SCRP',num(16),num(body.length),num(body.length+16),body,num(exports.length),
  ...exports.map(x=>join([2,0],'x', [0],value(x))));
}
function show(label,id,text){
 return [inst(8,1,label,0,2),inst(2,3,id),inst(1,4,text),inst(6,255,1,2,3)];
}
function run(t,data,extra={},major=2){
 const files={'media/script/nut/test.nut':data,...extra};
 const dir=game(t,{'script.npk':createNpk(files,{key,major})});
 const scenes=reader.semanticScenes?.(dir);
 assert.ok(scenes?.length,'A reachable Mware Print call should be decoded');
 assert.equal(scenes.length,1);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'nitro-npk'),'nitro-npk');
 assert.deepEqual(scripts.read(dir,exe,'nitro-npk'),scenes);
 return scenes[0];
}
test('NPK follows Print calls in VM order and ignores debug, UI, dead and exported strings',t=>{
 const payload='//【？？？】\r\n<voice name="主役" src="voice/day/001.ogg">\r\n「#空{そら}#の<I>下</I>」';
 const literals=['Print','\r\n定数だけ。','\r\nあと。',payload,'print','CreateTexture','\r\n分岐外。'];
 const code=[...show(4,10,1),...show(5,11,1),inst(0x18,0,4),...show(0,9,6),...show(0,20,3),...show(0,30,2),ret];
 const data=nut(proto(literals,code),['\r\n公開定数。']);
 assert.ok(reader.engine.parse(data).lines.includes('定数だけ。'));
 const {records}=run(t,data);
 assert.deepEqual(records.map(r=>r.text),['？？？','「空の下」','あと。']);
 const [,a,b]=records.map(r=>scriptFields(r));
 assert.deepEqual([a.speaker,a.hiddenName,a.voiceOwner,a.voice,a.command],['？？？',true,'主役','day/001','Print']);
 assert.deepEqual(a.readings,[{start:1,end:2,reading:'そら'}]);
 assert.deepEqual(a.effects,[{type:'italic',value:'true',start:3,end:4}]);
 assert.equal(isBody(b),true);
 assert.equal(b.voice,'unknown');
});

test('NPK maps DLOAD, MOVE, and literal SetChoice labels without guessing the WaitChoice button order',t=>{
 const strings=['Print',10,'\r\n行こう。','SetChoice2','北','南','WaitChoice2','\r\n北風。','\r\n南風。'];
 const code=[inst(8,1,0,0,2),inst(4,3,1,8,2),inst(10,4,8),inst(6,255,1,2,3),
  inst(8,1,3,0,2),inst(2,3,20),inst(4,4,4,5,5),inst(6,255,1,2,4),
  inst(8,1,6,0,2),inst(6,6,1,2,1),inst(0x1a,6,5),...show(0,30,7),inst(0x18,0,4),...show(0,40,8),ret];
 const data=nut(proto(strings,code)),{records,choices}=run(t,data);
 assert.deepEqual(choices.map(g=>g.after),[0]);
 assert.deepEqual(choices[0].options.map(o=>[o.text,o.target]),[['北',undefined],['南',undefined]]);
 assert.deepEqual(records.filter(isBody).map(r=>r.text),['行こう。','北風。','南風。']);
 const branches=records.filter(r=>r.role==='branch');
 assert.deepEqual(branches.map(r=>[r.targetKind,r.command,r.condition.arm]),[
  ['byte','WaitChoice2','fallthrough'],['byte','WaitChoice2','jump']]);
 assert.deepEqual(branches.map(r=>r.target),[data.indexOf(Buffer.concat(show(0,30,7))),data.indexOf(Buffer.concat(show(0,40,8)))]);
});

test('NPK executes only explicitly invoked closures and preserves emphasis, centered text and RUBY runs',t=>{
 const called=proto(['Print','\r\n<center>#{・・}青空#<RUBY text="ほし">星</RUBY></center>'],[...show(0,30,1),ret],[],null);
 const unused=proto(['Print','\r\n未使用の関数。'],[...show(0,40,1),ret],[],'unused');
 const fn=proto(['Print','\r\n朝。','\r\n夜。'],[...show(0,10,1),inst(0x30,5,1),inst(0x30,6,0),
  inst(10,7,0),inst(6,255,6,7,1),...show(0,20,2),ret],[called,unused]);
 const {records}=run(t,nut(fn));
 assert.deepEqual(records.map(r=>r.text),['朝。','青空星','夜。']);
 const row=scriptFields(records[1]);
 assert.equal(row.align,'center');
 assert.deepEqual(row.readings,[{start:2,end:3,reading:'ほし'}]);
 assert.deepEqual(row.effects.find(e=>e.type==='dot'),{type:'dot',value:'true',start:0,end:2});
});

test('NPK rejects malformed SCRP parts, truncated exports, bad jumps and isolated literal markers',t=>{
 const data=nut(proto(['Print','\r\n本文。'],[...show(0,10,1),ret]));
 const bad=Buffer.from(data);bad.write('JUNK',26);
 const extra={'media/script/nut/trunc.nut':data.subarray(0,-1),'media/script/nut/parts.nut':bad,
  'media/script/nut/loose.nut':join('SCRPRIQS',value('\r\n無関係。')),
  'media/script/nut/badjump.nut':nut(proto(['Print','\r\n無関係。'],[...show(0,10,1),inst(0x18,0,-99)])),
  'media/script/nut/dynamic.nut':nut(proto(['Print','\r\n無関係。'],[inst(8,1,0,0,2),inst(2,3,20),inst(1,4,1),inst(0x14,4,1),inst(6,255,1,2,3),ret])),
  'media/script/system/boot.nut':data};
 assert.deepEqual(run(t,data,extra).records.map(r=>r.text),['本文。']);
});

test('NPK3 applies known condition values and handles a voice tag before the display label',
 {skip:!require('node:zlib').zstdCompressSync},t=>{
 const literals=['Print',7,'\r\n隠し文。',"\r\n<voice name='別名' src='voice/r/a.wav'>\r\n//【春】\r\n見る。"];
 const code=[inst(2,5,6),inst(0x0f,6,1,5,1),inst(0x1a,6,4),...show(0,10,2),...show(0,20,3),ret];
 const {records}=run(t,nut(proto(literals,code)),{},3);
 assert.deepEqual(records.map(r=>r.text),['春','見る。']);
 assert.equal(records[1].voiceOwner,'別名');
 assert.equal(records[1].voice,'r/a');
});

test('NPK visits both unresolved arms before a shared suffix and emits it only once',t=>{
 const text=['Print','\r\n北。','\r\n南。','\r\n合流。','\r\n消えた。'];
 const data=nut(proto(text,[inst(0x1a,9,5),...show(0,3,1),inst(0x18,0,4),
  ...show(0,4,2),...show(0,5,3),ret,...show(0,6,4)]));
 assert.deepEqual(run(t,data).records.map(r=>r.text),['北。','南。','合流。']);
});

test('NPK resolves a statically known PREPCALL, GETK or GET receiver without promoting a user method called Print',t=>{
 const s=['Print','\r\n最初。','\r\n次。','\r\n最後。','\r\n同名関数の引数。'];
 const invoke=i=>[inst(2,3,20+i),inst(1,4,i),inst(6,255,1,2,3)];
 const local=proto([], [ret],[],'Print');
 const script=nut(proto(s,[
  inst(1,5,0),inst(7,1,5,0,2),...invoke(1),
  inst(9,1,0,0),inst(10,2,0),...invoke(2),
  inst(1,5,0),inst(0x0e,1,0,5),inst(10,2,0),...invoke(3),
  inst(1,5,0),inst(0x30,6,0),inst(0x0b,255,0,5,6),...show(0,8,4),ret
 ],[local]));
 assert.deepEqual(run(t,script).records.map(r=>r.text),['最初。','次。','最後。']);
});

test('NPK keeps authored voice paths and owners separate from a hidden display name and does not pick one of two clips',t=>{
 const s=['Print','//【？？？】\n<voice name="冬" src="voice/fu/01.wav"><voice name="秋" src="voice/ak/02.wav">声だ。'];
 const data=nut(proto(s,[...show(0,20,1),ret]));
 const row=scriptFields(run(t,data).records.find(isBody));
 assert.deepEqual([row.speaker,row.hiddenName,row.voice,row.voiceOwner],['？？？',true,'unknown','unknown']);
 assert.deepEqual(row.voiceTracks,[{file:'voice/fu/01.wav',voice:'fu/01',voiceOwner:'冬'},
  {file:'voice/ak/02.wav',voice:'ak/02',voiceOwner:'秋'}]);
});
