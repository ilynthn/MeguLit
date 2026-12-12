// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const legacy=require('../services/original-engines/archive-scan.cjs').ENGINES.ism;
const file=path.join(__dirname,'../services/original-engines/ism.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const u=value=>{const bytes=Buffer.alloc(4);bytes.writeUInt32LE(value>>>0);return bytes;};
const concat=(...parts)=>Buffer.concat(parts.map(p=>Buffer.isBuffer(p)?p:Buffer.of(p)));
function scriptFile(code){
 const head=concat(Buffer.from('ISM SCRIPT\0\0'),u(0),u(0),u(1),u(1),u(1),u(0),u(0),u(0),
  u(0),u(0),u(0),u(0),u(0),u(0));
 head.writeUInt32LE(head.length+code.length,12);
 head.writeUInt32LE(head.length,16);
 return Buffer.concat([head,code]);
}
function program(){
 const parts=[];
 let p=0;
 function emit(...args){
  const b=concat(...args),at=p;parts.push(b);p+=b.length;return at;
 }
 function str(s){
  const b=sjis(s),key=p%256===255?0:p%256;
  for(let i=0;i<b.length;i++)b[i]^=255-key;
  return emit(0x33,b.length,b);
 }
 function page(body,voice=''){
  str('');str(body);str(voice);emit(0x2c);
 }
 return {emit,page,get at(){return p;},get data(){return Buffer.concat(parts);}};
}


function read(t,code){
 const dir=game(t,{'scene.ism':scriptFile(code)});
 return reader.semanticScenes?.(dir)?.[0];
}
const base=scriptFile(Buffer.alloc(0)).length;
test('ISM accepts opcode-relative JMP to code_end and rejects offsets beyond the boundary',t=>{
 for(const opcode of [0x20,0x24]){
  const b=program();
  b.page('終わり。');b.emit(opcode,u(5));
  assert.deepEqual(read(t,b.data)?.records.map(r=>r.text),['終わり。']);
  const bad=b.data;bad.writeInt32LE(6,bad.length-4);
  assert.equal(read(t,bad),undefined);
 }
});
test('ISM 21 JZ binds complete mutually exclusive MSG arms before the common continuation',t=>{
 const b=program();
 b.emit(0x38,u(7));
 const at=b.emit(0x21,u(0)),first=b.at;
 b.page('同じ言葉。','v1.ogg');b.page('別の言葉。');
 const skip=b.emit(0x24,u(0)),target=b.at;
 b.page('同じ言葉。','v2.ogg');
 const join=b.at;
 b.page('合流。');b.emit(0x29);
 const code=b.data;
 code.writeInt32LE(target-at,at+1);code.writeInt32LE(join-skip,skip+1);
 const model=read(t,code);
 assert.deepEqual(model?.records.filter(isBody).map(r=>r.text),['同じ言葉。','別の言葉。','同じ言葉。','合流。']);
 const rows=model.records.map(r=>scriptFields(r));
 const guard={at:base+at,code:0x21,target:base+target,targetKind:'byte',join:base+join};
 assert.deepEqual(rows.map(r=>r.condition),[
  {...guard,arm:'fallthrough'},{...guard,arm:'fallthrough'},{...guard,arm:'jump'},'unknown',
 ]);
 assert.deepEqual([rows[0].voice,rows[2].voice],['v1','v2']);
 for(const dest of [first,target]){
  const extra=read(t,concat(code,0x20,u(dest-code.length)));
  assert.ok(extra.records.every(r=>!r.condition));
 }
 const bad=Buffer.from(code);bad[skip-1]=0x2a;
 assert.ok(read(t,bad).records.every(r=>!r.condition));
});
for(const dense of [true,false])test('ISM 0F '+(dense?'range':'sparse')+' maps VM keys to MSG arms without manufacturing menu labels',t=>{
 const b=program();
 b.emit(0x38,u(4));
 const at=b.emit(0x0f,u(0),u(dense?2:3)),first=b.at;
 b.page('先頭。');const skip=b.emit(0x20,u(0)),second=b.at;
 b.page('次。');const skip2=b.emit(0x24,u(0)),fallback=b.at;
 b.page('不明。');const join=b.at;
 b.page('合流。');b.emit(0x20,u(5));
 const code=b.data;
 code.writeUInt32LE(code.length,at+1);
 for(const p of [skip,skip2])code.writeInt32LE(join-p,p+1);
 const table=dense?concat(u(0xff000000),u(fallback-at),u(7),u(first-at),u(second-at)):
  concat(u(0xfe000000),u(fallback-at),u(7),u(first-at),u(29),u(second-at));
 const model=read(t,concat(code,table));
 assert.deepEqual(model?.records.map(r=>r.text),['先頭。','次。','不明。','合流。']);
 assert.deepEqual(model.choices,[]);
 const guard={at:base+at,code:0x0f,targetKind:'byte',join:base+join};
 assert.deepEqual(model.records.map(r=>r.condition),[
  {...guard,arm:'case',value:7,target:base+first},
  {...guard,arm:'case',value:dense?8:29,target:base+second},
  {...guard,arm:'default',target:base+fallback},undefined,
 ]);
 table.writeUInt32LE(first-at,4);
 const ambiguous=read(t,concat(code,table));
 assert.ok(ambiguous.records.every(r=>!r.condition));
 table.writeUInt32LE(first+1-at,4);
 assert.equal(read(t,concat(code,table)),undefined);
});
