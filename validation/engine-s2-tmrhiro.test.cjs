// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis,tmrMsg,tmrPac,srp,HEADER,tmrChoice}=require('./helpers/engine-fixtures-e.cjs');
const reader=require('../services/original-engines/tmrhiro.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const scenes=dir=>reader.semanticScenes?.(dir)??[];
const u=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const script=srp([HEADER,tmrMsg('春の朝'),tmrMsg('こちら\\nだよ',{name:'？？？',voice:'a_017'}),
 [0x00020000,sjis('夏,いい天気だ')],tmrChoice([['山 へ','hill'],['海へ','sea']]),[0x00140020,sjis('画像名')]]);
test('Tmr-Hiro PAC v1/v2 and plain SRP preserve message, name, voice and d-label operands',t=>{
 const loose=game(t,{'start.srp':script});
 for(const dir of [loose,...[1,2].map(version=>game(t,{'srp.pac':tmrPac({start:script},{version})}))]){
  const [m]=scenes(dir);
  assert.deepEqual(m?.records.filter(isBody).map(r=>r.text),['春の朝','こちらだよ','いい天気だ']);
  const row=scriptFields(m.records[2]);
  assert.deepEqual([row.kind,row.hiddenName,row.speaker,row.voice,row.voiceOwner],['dialogue',true,'？？？','a_017','unknown']);
  assert.deepEqual(row.controls,[{at:3,type:'break'}]);
  assert.deepEqual(m.choices.map(g=>[g.after,...g.options.map(o=>[o.text,o.target,o.targetKind])]),
   [[4,['山 へ','hill','label'],['海へ','sea','label']]]);
  assert.deepEqual(reader.engine.scenes(dir)[0].read(),script);
 }
 assert.deepEqual(reader.parse(script).lines,['春の朝','？？？','こちら\nだよ','夏','いい天気だ','山 へ','海へ']);
});
test('Tmr-Hiro SCT rotates command groups, distinguishes a title from an SRP message and preserves thoughts',t=>{
 // Same on-disk 00150050 as SRP. SCT rotates to op 5 arg 51.
 const menu=tmrChoice([['春を選ぶ','spring'],['夏を選ぶ','summer']]);menu[1][2]=2;
 const sct=srp([HEADER,tmrMsg('第一章'),[0x00000000,sjis('春の空')],[0x00020000,sjis('雪,朝ですよ')],
  [0x00030000,sjis('＄α,＄αはここにいる,vo032')],[0x00060000,sjis('雪,そうなんだ')],
  [0x00500000,sjis('表示されない印')],[0x00280050,sjis('350')],menu]);
 const dir=game(t,{'srp.pac':tmrPac({'intro.sct':sct})});
 const [m]=scenes(dir);
 assert.deepEqual(m?.records.filter(isBody).map(r=>r.kind),['narration','dialogue','dialogue','monologue']);
 assert.deepEqual([m.records[0].kind,m.records[0].text],['title','第一章']);
 const row=scriptFields(m.records[4]);
 assert.deepEqual([row.speaker,row.speakerRef,row.voice,row.text],['unknown','＄α','vo032','はここにいる']);
 assert.deepEqual(row.refs,[{start:0,end:0,ref:'＄α'}]);
 const thought=m.records.find(r=>r.kind==='monologue');
 assert.equal(thought.text,'（そうなんだ）');
 assert.deepEqual(thought.controls,[{type:'wait',at:thought.text.length}]);
 assert.deepEqual(m.records.find(r=>r.command==='5/82').controls,[{type:'pause',at:0,ms:350}]);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),['spring','summer']);
});
function textScript(...lines){
 return Buffer.concat(lines.map(s=>{const b=sjis(s);return Buffer.concat([u(b.length).subarray(0,2),b]);}));
}
test('Tmr-Hiro extensionless TextScript carries only length-bounded messages in script locations',t=>{
 const data=textScript('春,夏','海へ、行こう。');
 const dir=game(t,{'srp.pac':tmrPac({intro:data,menu:data,bad:data.subarray(0,-1)},{swap:false})});
 const [m]=scenes(dir);
 assert.deepEqual(m?.records.map(r=>[r.kind,r.role,r.text]),[['unknown','body','春,夏'],['unknown','body','海へ、行こう。']]);
 assert.equal(scriptFields(m.records[0]).speaker,'unknown');
 assert.equal(scenes(dir).length,1);
 const loose=game(t,{});
 fs.mkdirSync(path.join(loose,'TextScript'));
 fs.writeFileSync(path.join(loose,'TextScript','chapter'),data);
 assert.deepEqual(scenes(loose)[0].records.map(r=>r.text),['春,夏','海へ、行こう。']);
});
function lines(...records){
 const out=[u(records.length)];
 for(const [op,value] of records){
  const b=Buffer.concat([Buffer.from([op]),Buffer.isBuffer(value)?value:sjis(value)]);
  for(let i=0;i<b.length;i++)b[i]=((b[i]<<4)|(b[i]>>4))^10;
  out.push(b,Buffer.of(10));
 }
 return Buffer.concat(out);
}
function oldPac(...files){
 const h=Buffer.alloc(7+files.length*12);
 h.writeUInt16LE(files.length);h[2]=8;h.writeUInt32LE(h.length,3);
 let start=0;
 files.forEach((b,i)=>{h.write('sc'+i,7+i*12);h.writeUInt32LE(start,15+i*12);start+=b.length;});
 return Buffer.concat([h,...files]);
}
const title=[0xa0,'123'];
const menu=[0x23,Buffer.concat([Buffer.of(2,1),sjis('赤,red 青,blue')])];
const lineData=lines(title,[0xa1,'第一話'],[0x14,'春の日'],[0x15,'v7,おはよう'],[0x16,'夏,はい？'],
 [0x17,'v8,春,こんにちは'],[0x32,'画像名'],[0x64,'背景音楽'],menu,[0x21,'red'],[0x21,'blue']);
test('Tmr-Hiro offset-only srp.pac uses counted LF bytecode, declared labels and voice-first CSV fields',t=>{
 const dir=game(t,{'srp.pac':oldPac(lineData,lines(title,[0x14,'次の章']))});
 const models=scenes(dir);
 assert.deepEqual(models.map(m=>m.name),['sc0','sc1']);
 const m=models[0];
 assert.deepEqual(m.records.filter(isBody).map(r=>[r.text,r.speaker,r.voice]),[
  ['春の日',undefined,undefined],['おはよう',undefined,'v7'],['はい？','夏',undefined],['こんにちは','春','v8']]);
 assert.equal(m.records[0].kind,'title');
 assert.deepEqual(m.choices[0].options.map(o=>[o.text,o.target,o.targetKind]),[['赤','red','label'],['青','blue','label']]);
 assert.deepEqual(reader.engine.sources(dir),[]);
 assert.deepEqual(reader.semanticSources(dir),[path.join(dir,'srp.pac')]);
 const loose=game(t,{});
 fs.mkdirSync(path.join(loose,'script'));
 for(const f of ['intro.sct','event.txt'])fs.writeFileSync(path.join(loose,'script',f),lineData);
 assert.deepEqual(scenes(loose).map(s=>s.name).sort(),['event.txt','intro.sct']);
});
test('Tmr-Hiro refuses partial records, missing script IDs, crossed extents and malformed choices',t=>{
 const onlyLabel=lines(title,[0x14,'朝だ'],menu,[0x21,'red']);
 const [m]=scenes(game(t,{'srp.pac':oldPac(onlyLabel)}));
 assert.deepEqual(m?.choices,[]);
 for(const b of [script.subarray(0,-1),Buffer.concat([script,Buffer.of(0)]),srp([tmrMsg('朝だ')])]){
  assert.deepEqual(scenes(game(t,{'bad.srp':b})),[]);
 }
 const bad=oldPac(lineData,lineData);bad.writeUInt32LE(0,27);
 for(const pac of [bad,oldPac(lines([0x14,'朝だ'])),oldPac(lineData.subarray(0,-1)),oldPac(Buffer.concat([lineData,Buffer.of(10)]))]){
  assert.deepEqual(scenes(game(t,{'srp.pac':pac})),[]);
 }
});

test('Tmr-Hiro counted labels, click boundaries and standalone clips remain in authored order through script-model',t=>{
 const raw=lines(title,[0x6e,'sys01'],[0x14,'日が昇る。'],[0x26,''],[0x6f,''],menu,
  [0x21,'red'],[0x17,'v3,春,赤い花だ。'],[0x27,''],[0x21,'blue'],[0x28,'']);
 const dir=game(t,{'srp.pac':oldPac(raw)});
 const s=require('../services/script-model.cjs'),exe=path.join(dir,'demo.exe');
 const id=s.backend(exe,'tmrhiro');
 const model=id&&s.read(path.join(dir,'work'),exe,id)?.[0];
 assert.deepEqual(model?.records.filter(isBody).map(r=>[r.text,r.voice,r.controls?.at(-1)]),[
  ['日が昇る。',undefined,{type:'wait',at:5}],['赤い花だ。','v3',{type:'wait',at:5}]]);
 assert.deepEqual(model.records.filter(r=>r.kind==='system').map(r=>r.command),['6e','6f','21','21','28']);
 assert.equal(model.records[0].voice,'sys01');
 assert.deepEqual(model.choices[0].options.map(o=>o.target),model.records.filter(r=>r.label).map(r=>r.label));
 assert.equal(model.choices[0].after,1);
});
