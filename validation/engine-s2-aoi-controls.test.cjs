// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody,ScriptLineSync}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const aoi=require('../services/original-engines/aoi.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const be=n=>{const b=Buffer.alloc(4);b.writeInt32BE(n);return b;};

function aoiArchive(wide,script){
 const payload=Buffer.from(script),header=Buffer.alloc(wide?0x40:0x28),p=wide?0x18:0x10;
 const encoding=wide?'utf16le':'latin1';
 header.write('AOIMY01\0',encoding);
 header.writeInt32BE(1,wide?16:8);
 header.write('start.txt',p,encoding);
 header.writeInt32BE(header.length,header.length-8);
 header.writeInt32BE(payload.length,header.length-4);
 if(!wide)for(let i=0;i<payload.length;i++)payload[i]^=aoi.keyAt(i+header.length);
 return bytes(header,payload);
}

const number=value=>bytes(0x82,be(value));
const ref=bytes(8,0,2);
for(const wide of [false,true]){
 const id='SystemAoi '+(wide?'MYU':'MYA');
 const str=value=>{
  const b=wide?Buffer.from(value,'utf16le'):sjis(value);
  return bytes(0x88,b.length/(wide?2:1),b);
 };
 const read=(t,...commands)=>{
  const dir=game(t,{'start.box':aoiArchive(wide,bytes(...commands,0x78))});
  return aoi.semanticScenes?.(dir)?.[0];
 };
 const set=value=>bytes(0x0a,ref,str(value));
 const page=bytes(3,ref,0,...(wide?[0]:[]),2,str('私は'),2,ref,2,str('です。'),5);
 test(id+' tracks literal SET defaults separately from the observed speaker and body',t=>{
  const model=read(t,set('春'),set('夏'),page,page);
  assert.equal(model?.records[0]?.speakerDefault,'夏');
  const [row,next]=model.records.map(r=>scriptFields(r));
  assert.deepEqual([row.speaker,row.speakerRef,row.text],['unknown','8:2','私はです。']);
  assert.deepEqual(row.refs,[{start:2,end:2,ref:'8:2',defaultValue:'夏'}]);
  assert.equal(next.speakerDefault,'unknown');
  for(const name of ['夏','美空']){
   const observed=scriptFields(new ScriptLineSync([{...model,records:[model.records[0]]}]).observe('私は'+name+'です。'));
   assert.equal(observed.speaker,name);
   assert.equal(observed.refs[0].value,name);
   assert.equal(observed.speakerDefault,'夏');
  }
  const assignment=set('春');
  for(const bad of [
   bytes(assignment,0x0a,ref,8,0,3,page),bytes(assignment,0x0b,ref,str('子'),0,page),
   bytes(assignment,0x11,page),bytes(assignment,page,0x18,number(assignment.length)),
   bytes(assignment,page,0x16,2,0,1),bytes(0x1a,2,0,9,number(9+assignment.length),assignment,page),
  ]){
   const [r]=read(t,bad).records;
   assert.equal(r.speakerDefault,undefined);
   assert.deepEqual(r.refs,[{start:2,end:2,ref:'8:2'}]);
  }
 });
 test(id+' retains variable-only pages, SELECT labels and POPUPs without turning them into body text',t=>{
  const option=label=>bytes(7,number(25),label,0,0x84,1);
  const model=read(t,2,str('初めの夜。'),5,set('春'),2,ref,5,
   set('確認'),0x3c,ref,set('行く'),option(ref),option(str('戻る')),2,str('終わり。'),5);
  assert.deepEqual(model?.records.map(r=>r.kind),['narration','template','system','choice','choice','narration']);
  assert.deepEqual(model.records.filter(isBody).map(r=>r.text),['初めの夜。','終わり。']);
  assert.equal(model.records[1].pageControl,'CR');
  for(const [i,defaultValue] of [[1,'春'],[2,'確認'],[3,'行く']]){
   assert.deepEqual(model.records[i].refs,[{start:0,end:0,ref:'8:2',defaultValue}]);
  }
  const [group]=model.choices;
  assert.equal(group.after,0);
  assert.equal(group.partial,true);
  assert.deepEqual(group.options[0].refs,model.records[3].refs);
  assert.deepEqual(group.options.map(o=>[o.text,o.target]),[['',undefined],['戻る',undefined]]);
 });
 test(id+' verifies multiple pages in each ELSEIF / SIL_GOTO arm and rejects external entries',t=>{
  const line=value=>bytes(2,str(value),5);
  const left=bytes(line('春。'),line('夏。')),right=bytes(line('秋。'),line('冬。'));
  const target=9+left.length+6,join=target+right.length;
  const pair=bytes(0x1c,2,0,7,number(target),left,0x18,number(join),right,line('合流。'));
  const model=read(t,pair);
  assert.deepEqual(model?.records.map(r=>r.condition?.arm),['fallthrough','fallthrough','jump','jump',undefined]);
  assert.deepEqual(model.records[3].condition,{at:0,expression:'020007',target,targetKind:'byte',join,arm:'jump'});
  for(const pos of [9,9+line('春。').length,target,target+line('秋。').length]){
   const bad=read(t,pair,0x16,number(pos));
   assert.ok(bad.records.every(r=>!r.condition));
  }
 });
}
