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

const before=line('冒頭。'),after=line('最後。');
const begin=command(8,variable(7),0x3d,1,32),otherwise=command(9,32),end=command(10,32);
const left=bytes(command(78,4),command(43,11),line('【春】'),line('同じ一言。'),command(61),line('続き。'));
const right=bytes(command(46,22),line('【？？？】'),line('同じ一言。'));
function bodies(t,...parts){
 return read(t,before,...parts,after)?.[0]?.records.filter(isBody).map(r=>scriptFields(r));
}
test('C,system IF_COMPARE_SKIP uses numbered ELSE and ENDIF markers, retaining voices on both paths',t=>{
 const rows=bodies(t,begin,left,otherwise,right,end);
 const at=before.length,target=at+begin.length+left.length,join=target+otherwise.length+right.length;
 const guard={at,code:8,expression:'41070000004e3d0000004e01000000',target,targetKind:'byte',join};
 assert.deepEqual(rows?.map(r=>r.condition),[
  'unknown',{...guard,arm:'fallthrough'},{...guard,arm:'fallthrough'},{...guard,arm:'jump'},'unknown',
 ]);
 assert.deepEqual(rows.map(r=>r.text),['冒頭。','同じ一言。','続き。','同じ一言。','最後。']);
 assert.deepEqual(rows.map(r=>r.voice),['unknown','11','unknown','22','unknown']);
 assert.deepEqual([rows[1].speaker,rows[3].speaker,rows[3].hiddenName],['春','？？？',true]);
 assert.deepEqual(rows[1].controls,[{type:'clear',at:5}]);
 assert.deepEqual(rows[1].window,{lines:4});
});
test('C,system IF without ELSE has just a fallthrough page and a matching ENDIF destination',t=>{
 for(const op of [0x3c,0x3e,0x21,0x3d]){
  const testIf=command(8,0,op,variable(6),32),body=line('選んだ道。');
  const rows=bodies(t,testIf,body,end);
  const dest=before.length+testIf.length+body.length;
  assert.deepEqual(rows?.map(r=>r.condition?.arm),[undefined,'fallthrough',undefined]);
  assert.equal(rows[1].condition.target,dest);
  assert.equal(rows[1].condition.join,dest);
 }
});
test('C,system never infers mutually exclusive readings from incomplete, nested or re-enterable pages',t=>{
 const valid=bodies(t,begin,left,otherwise,right,end);
 assert.equal(valid?.[1]?.condition?.code,8);
 for(const bad of [
  [begin,left,command(9,33),right,end],[begin,left,otherwise,right,command(10,33)],
  [begin,left,otherwise,right],[begin,left,otherwise,end],[begin,left,otherwise,otherwise,right,end],
  [begin,left,begin,right,end,end],[begin,left,command(1,4),otherwise,right,end],
  [begin,left,otherwise,right,end,command(11,1,2)],[begin,line('未確定',false),left,end],
  [begin,command(43,variable(4)),left,end],[begin,command(50,0,0,2),left,end],
  [command(8,variable(7),0x22,1,32),left,end],[command(8,0,variable(2),1,32),left,end],
  [command(8,0,0x3d,1,variable(32)),left,end],[command(8,0,0x3d,1),left,end],
 ]){
  const rows=bodies(t,...bad);
  assert.ok(rows.some(r=>r.text==='同じ一言。'));
  assert.ok(rows.every(r=>r.condition==='unknown'));
 }
});
