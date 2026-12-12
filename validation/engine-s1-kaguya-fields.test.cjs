// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {sjis,u16,u32}=require('./helpers/engine-fixtures-f4a.cjs');
const {kaguya4}=require('./helpers/engine-fixtures-d.cjs');
const reader=require('../services/original-engines/kaguya.cjs');
const {ScriptLineSync,scriptFields}=require('../core/script-line-sync.cjs');
const scripts=require('../services/script-model.cjs');
const cat=(...pieces)=>Buffer.concat(pieces);
const FN='\ue000',LN='\ue001',both=LN+FN;
function scene(bytes){
 return reader.semanticScript?.(bytes,'s')??{records:reader.parse(bytes).lines.map(text=>({text})),choices:[]};
}

test('KaGuYa v4 uses only a referenced full-name plate to enable player-name slots',()=>{
 const bytes=kaguya4([
  {name:both,msgs:['今'+both+'です。\r\n']},
  {name:LN+'・'+FN,msgs:['姓'+LN+'、名'+FN+'です。']},
  {name:FN,msgs:['名前は'+FN+'だ。']},
  {name:'？？？',msgs:['名は'+FN+'だ。']},
 ],['未配置'],{key:0x45});
 const model=scene(bytes);
 assert.deepEqual(model.records.map(r=>r.text),['今です。','姓、名です。','名前はだ。','？？？','名はだ。']);
 const [a,b,c,,d]=model.records;
 assert.deepEqual([a.kind,a.speakerId,a.speakerRef,a.speaker,a.voice],['dialogue','0','LN+FN',undefined,'v001']);
 assert.deepEqual(a.refs,[{start:1,end:1,ref:'LN+FN'}]);
 assert.deepEqual(b.speakerTemplate,{text:'・',refs:[{start:0,end:0,ref:'LN'},{start:1,end:1,ref:'FN'}]});
 assert.equal(c.speakerRef,'FN');
 assert.deepEqual([scriptFields(d).hiddenName,d.speaker],[true,'？？？']);
 const sync=new ScriptLineSync([model]);
 const first=scriptFields(sync.observe('今水城春です。'));
 assert.deepEqual([first.speaker,first.controls],['水城春',[{type:'break',at:7}]]);
 assert.equal(scriptFields(sync.observe('姓水城、名冬です。')).speaker,'水城・冬');
 assert.equal(scriptFields(sync.observe('名前は夏だ。')).speaker,'夏');
 assert.equal(scriptFields(sync.observe('名は夏だ。')).speaker,'？？？');
 assert.equal(scriptFields(a).speaker,'unknown');
 assert.deepEqual(model.choices,[]);
 assert.deepEqual(reader.parse(bytes).lines,[LN+'％','今'+LN+'％です。',LN+'・％','姓'+LN+'、名％です。','％','名前は％だ。','？？？','名は％だ。','未配置']);
});

test('KaGuYa v4 preserves percent and literal tags without a full-name plate, including repeated message references',()=>{
 const bytes=kaguya4([{name:'春',msgs:['10'+FN,'<b>雨</b>\r\n空\n','捨て札']}],[]);
 // Two uses of message #0 in one group, with #2 left unreferenced.
 bytes.writeInt32LE(0,bytes.length-4);
 const rows=scene(bytes).records.filter(r=>r.kind!=='speaker-name');
 assert.deepEqual(rows.map(r=>r.text),['10％','<b>雨</b>\n空','10％']);
 assert.deepEqual(rows.map(r=>r.messageSerial),[0,1,0]);
 assert.notEqual(rows[0].lineId,rows[2].lineId);
 assert.ok(rows.every(r=>!r.refs&&!r.effects));
 assert.deepEqual(scriptFields(rows[1]).controls,[{at:8,type:'break'},{at:10,type:'break'}]);
 const loose=scene(kaguya4([{name:FN,msgs:['10'+FN,both+'さん']}],[]));
 assert.equal(loose.records[0].text,'％');
 assert.ok(loose.records.every(r=>!r.refs&&!r.speakerRef));
 const unused=kaguya4([{name:both,msgs:['10'+FN]},{name:'夏',msgs:['朝']}],[]);
 unused.writeInt32LE(1,unused.length-18);
 assert.deepEqual(scene(unused).records.map(r=>r.text),['夏','10％','夏','朝']);
 const lone=scene(kaguya4([{name:both,msgs:['10％',FN]}],[]));
 assert.deepEqual(lone.records.map(r=>r.text),['10％','']);
 assert.equal(lone.records[1].kind,'template');
 assert.ok(!new ScriptLineSync([lone]).observe('無関係な表示'));
});

test('KaGuYa early recognizes the empty-name option layout, empty messages and opaque suffixes',()=>{
 const header=cat(Buffer.from('[SCR-MESSAGE]ver2'),Buffer.alloc(2)),z=s=>cat(sjis(s),Buffer.alloc(1));
 const block=(...pieces)=>{const p=cat(...pieces);return cat(u32(p.length),p.map(c=>c^255));};
 const old=block(z('夏'),Buffer.from([2]),z(''),z('どこへ？'));
 const labelled=block(z('海へ'),Buffer.alloc(1),z('無関係'));
 const nameless=block(Buffer.alloc(2),z('山へ'),Buffer.from([1,2]));
 const last=block(z(''),Buffer.from([1]),z('朝'));
 const bytes=cat(header,old,labelled,nameless,last,u32(0),block(z('余分'),Buffer.alloc(1)));
 const m=scene(bytes);
 assert.deepEqual(m.records.map(r=>r.text),['夏','どこへ？','海へ','山へ','朝']);
 assert.deepEqual(m.records.map(r=>r.kind),['speaker-name','dialogue','choice','choice','narration']);
 assert.equal(m.choices[0].after,1);
 assert.deepEqual(m.choices[0].options.map(o=>[o.text,o.target]),[['海へ',undefined],['山へ',undefined]]);
 assert.equal(reader.semanticScript(cat(header,old,block(Buffer.alloc(2),sjis('未完'))),'bad'),null);
 assert.equal(reader.semanticScript(cat(header,old,Buffer.from([0,1])),'bad'),null);
 assert.equal(reader.semanticScript(cat(header,old,block(sjis('未完'))),'bad'),null);
 assert.equal(reader.semanticScript(header.subarray(0,-1),'bad'),null);
 const opaque=cat(header,old,block(Buffer.from([0,0,1,2,0])));
 assert.deepEqual(scene(opaque).choices,[]);
});

test('KaGuYa does not assign a sole voice when the message block has an unparsed tail',()=>{
 const data=kaguya4([{name:null,msgs:['雲']}],[]);
 const p=0x15+12,n=data.readInt32LE(p);
 const bytes=cat(data.subarray(0,p),u32(n+2),data.subarray(p+4,p+4+n),Buffer.from([65,66]),data.subarray(p+4+n));
 assert.equal(scene(data).records[0].voice,'v001');
 assert.equal(scriptFields(scene(bytes).records[0]).voice,'unknown');
 assert.equal(scene(bytes).records[0].text,'雲');
});

function parameters(first,last){
 const wide=s=>{const raw=Buffer.from(s,'utf16le');return cat(u16(raw.length),raw);};
 return cat(Buffer.from('[SCR-PARAMS]v05.7'),u16(0),u32(960),u32(540),Buffer.from([3,1,2,3]),
  wide('夏空'),wide(''),wide('制作'),Buffer.from([1]),wide(first),wide(last));
}
test('KaGuYa offline defaults have their own sources and cache, distinct from an observed or hidden name',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'kaguya-fields-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'Game.exe'),file=path.join(dir,'message.dat'),params=path.join(dir,'params.dat');
 fs.mkdirSync(dir);
 fs.writeFileSync(file,kaguya4([
  {name:both,msgs:['私は'+both+'だ。']},{name:LN+'・'+FN,msgs:['姓'+LN+'、名'+FN+'だ。']},
  {name:'？？？',msgs:[FN+'が来る。']},
 ],[]));
 fs.writeFileSync(params,parameters('春','水城'));
 assert.deepEqual(reader.semanticSources?.(dir,root,{fields:true})||reader.engine.sources(dir),[file,params]);
 assert.deepEqual(reader.engine.sources(dir),[file]);
 assert.deepEqual(reader.semanticSources(dir,root),[file]);
 const offline=()=>scripts.read(root,exe,'kaguya')[0];
 const m=offline(),[a,b,,hidden]=m.records;
 assert.deepEqual([a.speakerDefault,b.speakerDefault,hidden.speakerDefault,hidden.speaker],['水城春','水城・春',undefined,'？？？']);
 assert.equal(a.refs[0].defaultValue,'水城春');
 assert.deepEqual(b.speakerTemplate.refs.map(r=>r.defaultValue),['水城','春']);
 assert.deepEqual([scriptFields(a).speaker,scriptFields(a).window],['unknown','unknown']);
 assert.equal(scriptFields(new ScriptLineSync([m]).observe('私は秋野夏だ。')).speaker,'秋野夏');
 const hooks={setScriptModel(s){this.model=s;}},profile={engine:'kaguya',source:{scriptSemantics:true}};
 await scripts.bind(hooks,root,exe,profile);
 const fingerprint=hooks.semanticBinding.fingerprint;
 assert.ok(fingerprint);
 assert.equal(hooks.model[0].records[0].speakerDefault,undefined);
 assert.equal(hooks.model[0].records[0].refs[0].defaultValue,undefined);
 fs.writeFileSync(params,parameters('夏子','青山'));
 assert.equal(offline().records[0].speakerDefault,'青山夏子');
 await scripts.bind(hooks,root,exe,profile);
 assert.equal(hooks.semanticBinding.fingerprint,fingerprint);
 assert.equal(hooks.model[0].records[0].speakerDefault,undefined);
 const patch=path.join(dir,'patch');
 fs.mkdirSync(patch);
 fs.writeFileSync(path.join(patch,'params.dat'),parameters('春','青山'));
 assert.equal(offline().records[0].speakerDefault,undefined);
 fs.unlinkSync(path.join(patch,'params.dat'));
 const corrupt=parameters('春','水城');
 corrupt.writeInt16LE(3,31);
 for(const raw of [corrupt,parameters('春','水城').subarray(0,-1),Buffer.from('[SCR-PARAMS]v04.0')]){
  fs.writeFileSync(params,raw);
  const row=offline().records[0];
  assert.deepEqual([row.speakerDefault,row.speaker,row.speakerRef],[undefined,undefined,'LN+FN']);
 }
});
