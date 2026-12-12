// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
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
function program(wide,{targetDelta=0,joinDelta=0,dynamic=false,gap=false,missingCR=false,reply='同じ台詞。'}={}){
 const str=value=>{
  const b=wide?Buffer.from(value,'utf16le'):sjis(value);
  return bytes(0x88,b.length/(wide?2:1),b);
 };
 const actor=value=>bytes(3,str(value),0,...(wide?[0]:[]));
 const before=bytes(2,str('分岐前。'),5);
 const left=bytes(actor('？？？'),2,str('同じ'),2,str('台詞。'),5,...(gap?[0x42]:[]));
 const right=bytes(actor('春'),2,str(reply),...(missingCR?[]:[5]));
 const after=bytes(2,str('分岐後。'),5,0x78);
 const expr=bytes(0x02,0,9),at=before.length;
 const target=at+1+expr.length+(dynamic?3:5)+left.length+6,join=target+right.length;
 const script=bytes(before,0x1a,expr,dynamic?bytes(0x02,0,target):number(target+targetDelta),
  left,0x15,number(join+joinDelta),right,after);
 return {script,at,target,join};
}
function read(t,wide,script){
 const dir=game(t,{'main.box':aoiArchive(wide,script)});
 return aoi.semanticScenes?.(dir)?.[0]?.records?.filter(isBody);
}
for(const wide of [false,true])test('SystemAoi '+(wide?'MYU':'MYA')+' verifies IF and GOTO byte offsets at both sides of a page pair',t=>{
 const {script,at,target,join}=program(wide);
 const rows=read(t,wide,script);
 assert.deepEqual(rows?.map(r=>r.text),['分岐前。','同じ台詞。','同じ台詞。','分岐後。']);
 const [a,b,c,d]=rows.map(r=>scriptFields(r));
 assert.equal(a.condition,'unknown');assert.equal(d.condition,'unknown');
 const common={at,expression:'020009',target,targetKind:'byte',join};
 assert.deepEqual(b.condition,{...common,arm:'fallthrough'});
 assert.deepEqual(c.condition,{...common,arm:'jump'});
 assert.equal(b.speaker,'？？？');assert.equal(c.speaker,'春');
 const distinct=read(t,wide,program(wide,{reply:'もう一つの道。'}).script);
 assert.equal(distinct[2].condition.arm,'jump');
 for(const bad of [{targetDelta:1},{joinDelta:-1},{dynamic:true},{gap:true},{missingCR:true}]){
  const plain=read(t,wide,program(wide,bad).script);
  assert.deepEqual(plain?.map(r=>r.text),bad.missingCR?['分岐前。','同じ台詞。','同じ台詞。分岐後。']:rows.map(r=>r.text));
  assert.ok(plain.every(r=>scriptFields(r).condition==='unknown'));
 }
});

test('SystemAoi MYU consumes extended graphic operands as data, while MYA retains the short form',t=>{
 for(const wide of [false,true]){
  const literal=s=>{const b=wide?Buffer.from(s,'utf16le'):sjis(s);return bytes(0x88,b.length/(wide?2:1),b);};
  const ops=[];
  for(const [op,count] of [[0x52,4],[0x53,4],[0x56,2],[0x57,2],[0x5a,6],[0x5b,6]]){
   ops.push(op,literal('絵の名前'),...Array(count-1).fill(0));
   if(wide)ops.push(literal('追加引数。'),number(0x02030578));
  }
  const rows=read(t,wide,bytes(...ops,2,literal('今日の空。'),5,0x78));
  assert.deepEqual(rows?.map(r=>r.text),['今日の空。']);
  const f=scriptFields(rows[0]);
  assert.equal(f.window,'unknown');assert.equal(f.voice,'unknown');
 }
});
