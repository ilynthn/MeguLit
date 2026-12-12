// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {lzLit}=require('./helpers/engine-fixtures-f4a.cjs');
const scan=require('../services/original-engines/archive-scan.cjs');
const service=path.join(__dirname,'../services/original-engines/cyberworks.cjs');
const reader=fs.existsSync(service)?require(service):scan.ENGINES.cyberworks;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const le=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};

function read(t,...parts){
 const data=bytes(...parts),body=lzLit(data);
 const index=bytes(le(0x17),le(1),le(data.length),le(body.length),le(0),0x61,0,le(0),0);
 const packed=lzLit(index);
 const size=n=>Buffer.from([...String(n).padStart(8,'0')].map(c=>Number(c)^0x7f));
 const dir=game(t,{'Arc04.dat':body,'Arc01.dat':bytes(size(index.length),size(packed.length),packed)});
 return reader.semanticScenes?.(dir);
}
function record(...parts){
 const payload=bytes(...parts);
 return bytes(le(payload.length),payload);
}
const prefix=Buffer.from('M#N');
const command=(op,...args)=>record(prefix,le(op),...args.map(x=>typeof x==='number'?bytes(0x4e,le(x)):x));
const variable=n=>bytes(0x41,le(n));
function line(s,terminated=true){
 const data=terminated?bytes(sjis(s),0xfe):sjis(s);
 return record(0x53,le(data.length),data.map(c=>c^(data.length&255)));
}

test('C,system A inner counts wrap the key at 256, FE distinguishes printable records from format controls',t=>{
 const long='空'.repeat(142)+'。';
 const [m]=read(t,command(78,4),command(109,123),line('【？？？】'),line('非表示',false),
  line('おはよう。'),line(long),command(50,120,210,9),command(39,3),line('朝が来た。'),command(61))||[];
 assert.deepEqual(m?.records.map(r=>r.text),['？？？','おはよう。\n'+long,'朝が来た。']);
 const [first,last]=m.records.filter(isBody).map(r=>scriptFields(r));
 assert.equal(first.voice,'123');
 assert.equal(first.hiddenName,true);
 assert.deepEqual(first.window,{lines:4});
 assert.equal(first.size,'unknown');
 assert.deepEqual(first.controls,[{at:5,type:'break'},{at:6+long.length,type:'wait'}]);
 assert.equal(last.window,'unknown');
 assert.equal(last.color,'unknown');
 assert.equal(last.voice,'unknown');
 assert.deepEqual(last.controls,[{at:5,type:'clear'}]);
});

test('C,system POPSEL / POPSELJUMP coordinates belong to the choices and CASE values stay distinct from destinations',t=>{
 for(const op of [40,91]){
  const end=op===40?command(42,variable(12),2):command(93,2);
  const [m]=read(t,command(43,11),line('どちらへ？'),command(op,100,200,30),
   command(op+1,18),line('空へ'),command(op+1,2),line('海へ'),end,line('夜が来る。'))||[];
  assert.deepEqual(m?.records.map(r=>r.text),['どちらへ？','空へ','海へ','夜が来る。']);
  assert.equal(m.choices[0].after,0);
  const values=m.records.map(r=>scriptFields(r));
  assert.deepEqual(values.map(r=>r.window),['unknown',{type:'popup',x:100,y:200},{type:'popup',x:100,y:200},'unknown']);
  assert.deepEqual(values.slice(1,3).map(r=>[r.selection,r.target]),[[18,'unknown'],[2,'unknown']]);
 }
});
test('C,system malformed menu or speech operands never create static names or branch addresses',t=>{
 for(const parts of [
  [command(40,1,2),command(41,2),line('右'),command(42,variable(0),1)],
  [command(17),command(18,2),line('左'),command(19,3,1)],
  [command(21),command(22,1,2),line('右'),command(23,1)]
 ])assert.deepEqual(read(t,...parts),[]);
 const [m]=read(t,command(78,variable(3)),command(109,variable(8)),line('こんにちは。'),command(50,1,2))||[];
 assert.deepEqual(m?.records.map(r=>r.text),['こんにちは。']);
 const fields=scriptFields(m.records[0]);
 assert.deepEqual([fields.window,fields.controls,fields.voice],['unknown','unknown','unknown']);
});
