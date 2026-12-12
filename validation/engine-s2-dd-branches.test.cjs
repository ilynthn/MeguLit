// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {hxb,ddp2}=require('./helpers/engine-fixtures-f4b.cjs');
const dd=require('../services/original-engines/ddsystem.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));

const hex=s=>Buffer.from(s,'hex');
const ptr=n=>{const b=Buffer.alloc(3);b.writeUIntBE(n,0,3);return b;};
const wide=s=>Buffer.from(s+'\0','utf16le');
function script(data){
 const buf=hxb(data);
 buf.write('DDWu');buf.writeUInt16BE(0x0515,12);
 return buf;
}
const armCall=(text,voice,n)=>bytes(hex('030d36ff0180'),wide(text),hex('ff0180'),wide(voice),
 hex('ff02'),n,hex('ff0201ff0201ff00'));
const image=bytes(hex('030d35ff0206ff0180'),wide('夜の立ち絵'),hex('ff00'));
const extra=bytes(hex('030d37ff0200ff0180'),wide('差分画像'),hex('ff0200ff0201ff00'));
const compound='3f03e901513f03e801516e';
function branchData({expression='3f03e90151',before=Buffer.alloc(0),left=[image],right=[image],
                     equal=false,moveB=0,moveEnd=0,jump=0x29}={}){
 const positions=[],voices=[],lines=[],code=[];
 let p=25;
 function emit(v){code.push(v);p+=v.length;return v;}
 function say(prefix,k,text){
  const index=positions.length,voice=prefix+k;
  positions.push(p);
  voices.push(voice);
  lines.push(text);
  emit(armCall('春\\n'+text,voice,index));
 }
 emit(before);
 const at=p;
 emit(bytes(0x27,hex(expression),0xff));
 const targetField=emit(ptr(0));
 left.forEach((chunk,k)=>{emit(chunk);say('A',k,k?'またね。':'朝が来た。');});
 emit(bytes(jump));
 const joinField=emit(ptr(0)),target=p;
 right.forEach((chunk,k)=>{emit(chunk);say('B',k,k?'それでは。':equal?'朝が来た。':'月が出た。');});
 const join=p;
 targetField.writeUIntBE(target+moveB,0,3);
 joinField.writeUIntBE(join+moveEnd,0,3);
 say('C',0,'道を歩く。');
 const data=script(bytes(hex('261eff0054ff'),ptr(p),...code,hex('2a10ff00'),positions.length,
  ...positions.map(ptr),hex('29000019ff')));
 return {at,target,join,data,voices,lines};
}
function read(t,testCase){
 const dir=game(t,{'route.dat':ddp2([{data:testCase.data,pack:true}])});
 const [model]=dd.semanticScenes?.(dir)||[];
 const rows=model?.records.filter(r=>r.kind==='dialogue');
 assert.deepEqual(rows?.map(r=>r.text),testCase.lines);
 assert.deepEqual(rows.map(r=>r.voice),testCase.voices);
 assert.ok(model.records.filter(r=>r.kind==='speaker-name').every(r=>!r.condition));
 return rows;
}
test('DDWu 27/29 uses both verified byte addresses for unequal text, leaving each 36 voice independent',t=>{
 for(const code of [0xe8,0xe9]){
  const c=branchData({expression:'3f03'+code.toString(16)+'0151',before:extra,left:[Buffer.alloc(0)],right:[extra]});
  const {at,target,join}=c,rows=read(t,c);
  const base={at,code,target,targetKind:'byte',join,predicate:'global['+(code===0xe8?1000:1001)+'] != 1'};
  assert.deepEqual(rows.map(r=>r.condition),[{...base,arm:'fallthrough'},{...base,arm:'jump'},undefined]);
  const legacy=dd.engine.parse(dd.decryptHxb(c.data));
  assert.deepEqual(legacy.lines,c.lines);
  assert.deepEqual(legacy.voices,c.voices);
  assert.equal(legacy.condition,undefined);
 }
});
test('DDWu follows a complete two-message path on each arm including interleaved resource calls',t=>{
 const before=bytes(hex('27100d2150ff'),ptr(25+9+image.length+4),image,0x29,ptr(25));
 const c=branchData({before,left:[image,image],right:[extra,image]});
 const rows=read(t,c);
 assert.deepEqual(rows.map(r=>r.condition?.arm),['fallthrough','fallthrough','jump','jump',undefined]);
 assert.equal(rows[0].condition.join,c.join);
 assert.equal(rows[3].condition.target,c.target);
 assert.equal(rows[1].condition.at,c.at);
});
test('DDWu preserves the compound guard as raw expression bytes and never picks one operand',t=>{
 const c=branchData({expression:compound,equal:true});
 const rows=read(t,c);
 assert.equal(rows[0].text,rows[1].text);
 assert.notEqual(rows[0].voice,rows[1].voice);
 for(const [i,arm] of ['fallthrough','jump'].entries()){
  assert.deepEqual(rows[i].condition,{at:c.at,expression:compound,arm,target:c.target,targetKind:'byte',join:c.join,
   predicate:'global[1001] != 1 || global[1000] != 1'});
 }
});
test('DDWu ignores coincident text, broken or partial arms, unsupported guards and resource payloads',t=>{
 for(const args of [
  {expression:'3f03ea0151'},{expression:compound.slice(0,-2)+'6d'},{moveB:1},{moveB:-1},
  {moveEnd:-1},{moveEnd:1},{jump:0x27},{left:[image,extra]},{right:[image,extra]},
  {left:[hex('030d35ff0206ff0201ff00')]},{right:[bytes(image,0x00)]},
  {before:hex('030d35ff0206ff0180')},{before:hex('27100d2150ff000010')}
 ]){
  const c=branchData({...args,equal:true}),rows=read(t,c);
  assert.ok(rows.every(r=>r.condition===undefined));
 }
});
