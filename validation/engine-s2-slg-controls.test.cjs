// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const scan=require('../services/original-engines/archive-scan.cjs');
const service=path.join(__dirname,'../services/original-engines/slg.cjs');
const reader=fs.existsSync(service)?require(service):scan.ENGINES.slg;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const le=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};

const term=s=>bytes(sjis(s),0);
const op=(id,...xs)=>bytes(id,le(0),...xs);
const z=bytes(0,le(0)),ztext=s=>bytes(4,0,sjis(s).length,term(s));
const opening=op(2,le(0));
function read(t,...parts){
 const dir=game(t,{'main.sd':bytes(...parts)});
 return reader.semanticScenes?.(dir)?.[0];
}

test('SLG v0 passes the 15/16 message number through a 1A choice independently of the file offsets',t=>{
 const title=Buffer.alloc(256);term('題').copy(title);
 const header=bytes(title,le(2),Buffer.alloc(128),le(0),le(0),le(0),le(0));
 const say=(n,body)=>bytes(n?0x16:0x15,le(n),z,z,n?term('素材'):0,term('画像'),term('音楽'),le(1),term(body));
 const model=read(t,header,say(0,'朝。'),0x1a,1,le(23),term('起きる'),say(1,'話す。'),0x25,z);
 assert.deepEqual(model?.records.map(r=>r.messageSerial),[0,undefined,1]);
 assert.deepEqual(model.records.filter(isBody).map(r=>r.text),['朝。','話す。']);
 assert.equal(scriptFields(model.records[2]).speaker,'unknown');
});
test('SLG v1/v2 preserves the MESSAGE counter independently of the combined choice index',t=>{
 for(const extra of [3,4]){
  const cmd=(id,...args)=>bytes(id,Buffer.alloc(extra),...args);
  const say=(n,i)=>cmd(0x0f,le(n),le(i),term(''),1,term('朝。'));
  const model=read(t,cmd(2,le(0)),say(0,0),cmd(0x13,le(1),1,le(3),term('起きる')),say(2,1),cmd(0x10),cmd(0x47));
  assert.deepEqual(model?.records.map(r=>r.messageSerial),[0,undefined,1]);
  assert.equal(scriptFields(model.records[2]).messageSerial,1);
  assert.equal(scriptFields(model.records[1]).selection,3);
 }
});
const ext=(n,i)=>op(0x0f,le(n),le(i),term('春'),1,term('風の声。'),Buffer.alloc(11,0x99));
const menu=op(0x14,le(1),1,le(18),term('歩く'));
const v30=op(0x17,z,term('引数'),z,term('画像'));
const v31=op(0x17,term('引数'),z,term('画像'));
const v40=bytes(op(0x01,le(9),le(77777)),op(0x48,z,term('画像'),z));
const v41=bytes(op(0x01,le(9),le(2),le(8),z,le(2),ztext('素材名')),op(0x21,z,ztext('画像')));
for(const [version,specific] of [['3.0',v30],['3.1',v31],['4.0',v40],['4.1',v41]]){
 test('SLG '+version+' without TKO consumes its own operands and only displays 0F / 14 text',t=>{
  const model=read(t,opening,specific,ext(0,0),op(0x11),menu,ext(2,1),op(0x2d));
  assert.deepEqual(model?.records.map(r=>r.text),['春','風の声。','歩く','春','風の声。']);
  const [one,two]=model.records.filter(isBody).map(r=>scriptFields(r));
  assert.deepEqual([one.messageSerial,two.messageSerial],[0,1]);
  assert.deepEqual(one.controls,[{type:'wait',at:4}]);
  assert.equal(one.voice,'unknown');
  assert.equal(scriptFields(model.records[2]).target,'unknown');
 });
}
test('SLG rejects mixed revisions, ambiguous boundaries and malformed pair counts',t=>{
 const valid=read(t,opening,v31,ext(0,0),op(0x2d));
 assert.equal(valid?.records[1]?.messageSerial,0);
 // 4D + 3 Z values on 4.x can also be parsed as 4D + 02 + 56 on 3.x.
 const overlap=op(0x4d,bytes(2,2,0,0,0),le(0),op(0x56,0));
 for(const block of [bytes(v31,v40),overlap,op(1,le(5),le(0x7fffffff),0xfe),v41.subarray(0,-1)]){
  assert.equal(read(t,opening,block,ext(0,0),op(0x2d)),undefined);
 }
});
