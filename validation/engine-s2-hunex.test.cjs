// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/hunex.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
// A one-leaf LenZu literal stream, as in the legacy HFA reader tests.
function packed(data){
 const header=Buffer.alloc(60);
 header.write('LenZuCompressor\0');
 header.writeUInt32LE(data.length,32);
 header.set([6,7,7,14,0,2,1,127,1,0,0,0],48);
 const bits=[];
 for(let i=0;i<data.length;i+=128){
  bits.push(0,1);
  for(let p=i;p<i+128;p++)for(let j=7;j>=0;j--)bits.push((data[p]>>>j)&1);
 }
 const stream=Buffer.alloc(Math.ceil(bits.length/8));
 bits.forEach((value,i)=>stream[i>>3]|=value<<(7-i%8));
 return Buffer.concat([header,stream]);
}
function hfa(files){
 const head=Buffer.alloc(16+Object.keys(files).length*128),parts=[];
 head.write('HUNEXGGEFA10');
 head.writeUInt32LE(Object.keys(files).length,12);
 let size=0;
 for(const [name,raw] of Object.entries(files)){
  const at=16+parts.length*128,data=packed(raw);
  head.write(name,at);
  head.writeUInt32LE(size,at+96);head.writeUInt32LE(data.length,at+100);
  size+=data.length;parts.push(data);
 }
 return Buffer.concat([head,...parts]);
}
function chs(){
 const words=[],pool=[],fixups=[];
 let length=0;
 function push(...args){
  for(const arg of args){
   if(typeof arg==='string'){
    fixups.push(words.length);words.push(length);
    const block=Buffer.from(arg+'\0');pool.push(block);length+=block.length;
   }else words.push(arg);
  }
 }
 function msg(s,mode=1){
  const i=words.length;
  push(123,0x12345678,0,s,0,mode,0,1,0,0,0,0,3,0,320);
  words[i+13]=words[i+3];fixups.push(i+13);
 }
 function build(){
  const header=Buffer.alloc(48),code=Buffer.alloc(words.length*4);
  header.write('HunexCompiledScriptVer1.00\0');header.writeUInt32LE(21,27);
  words.forEach((v,i)=>code.writeUInt32LE((v+(fixups.includes(i)?code.length:0))>>>0,i*4));
  return Buffer.concat([header,code,...pool]);
 }
 return {push,msg,build,get pointer(){return words.length*4;}};
}
const ja=['行かない','@o<冬|ふゆ>と<雪|ゆき>','行く','朝だ','未参照の絵'];
const zh=['不去','冬雪','去','早晨','插图'];
const tables=(other=zh)=>hfa({'script_text_ja.ctd':Buffer.from(ja.join('\r\n')+'\r\n'),
 'script_text_zc.ctd':Buffer.from(other.join('\r\n')+'\r\n')});
function read(t,program,other){
 const dir=game(t,{'tables.hfa':tables(other),'events.hfa':hfa({'one.chs':program})});
 const models=reader.semanticScenes?.(dir)??[];
 if(models.length){
  const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
  assert.equal(scripts.backend(exe,'hunex'),'hunex');
  assert.deepEqual(scripts.read(dir,exe,'hunex'),models);
 }
 return models;
}
test('HuneX follows CHS 7B/140 CTD references with VPLY, repeats, ruby offsets and the 141 page boundary',t=>{
 const b=chs();
 b.push(0,0,3,'voice_A',0x1a0);
 b.msg('$000003\n$000001',2);b.push(0x141);b.msg('@x$000001');b.push(0x1b);
 const [m]=read(t,b.build());
 assert.deepEqual(m?.records.filter(isBody).map(r=>r.text),['朝だ','冬と雪','冬と雪']);
 const [a,z,last]=m.records;
 assert.deepEqual([a.voice,scriptFields(a).voiceOwner,scriptFields(z).voice],['voice_A','unknown','unknown']);
 assert.equal(z.voice,'unknown','the clip of the command may go on into its second line');
 assert.deepEqual(a.controls,[{at:2,type:'break'}]);
 assert.deepEqual(z.controls,[{at:3,type:'wait'},{at:3,type:'clear'}]);
 assert.deepEqual(z.readings,[{start:0,end:1,reading:'ふゆ'},{start:2,end:3,reading:'ゆき'}]);
 assert.equal(z.langs['zh-Hans'],'冬雪');
 assert.notEqual(z.id,last.id);assert.equal(last.page,true);
 assert.deepEqual(last.controls,[{at:0,type:'continue'}]);
 assert.equal(read(t,b.build(),['少ない'])[0].records[0].langs,undefined);
});
function choose(index=0){
 const b=chs();b.msg('$000003');
 b.push(3,'$000000',0,1,0x160,3,'$000002',0,0,0x160);
 b.push(0,0,0,2,0,0,0,2,0x161);
 const target=b.pointer+43*4;
 for(let n=18;n>=2;n--)b.push(0,0xffffffff);
 b.push(1,target+4,1,target,0,index,0,2,0x162,0x1b,0x1b);
 return {data:b.build(),target:target+48};
}
test('HuneX SELR/SELD use authored values, only a matching GOTS selector resolves byte targets',t=>{
 const {data,target}=choose();
 const [m]=read(t,data);
 assert.deepEqual(m?.records.map(r=>r.kind),['unknown','choice','choice']);
 assert.deepEqual(m.choices[0].options.map(o=>[o.text,o.selection,o.target,o.targetKind]),[
  ['行かない',1,target+4,'byte'],['行く',0,target,'byte']]);
 assert.equal(m.choices[0].after,0);
 assert.equal(m.choices[0].options[0].langs['zh-Hans'],'不去');
 assert.equal(scriptFields(read(t,choose(1).data)[0].records[1]).target,'unknown');
});
test('HuneX keeps table-only files, stale pointers, broken command frames and interrupted audio out of sync',t=>{
 const b=chs();b.push(0,0,3,'alpha',0x1a0,0x110);b.msg('$000001');b.push(0x1b);
 const valid=b.build();
 const [m]=read(t,valid);
 assert.equal(m?.records.length,1);
 assert.equal(scriptFields(m.records[0]).voice,'unknown');
 const dir=game(t,{'table.hfa':tables()});
 assert.deepEqual(reader.semanticScenes(dir),[]);
 assert.deepEqual(reader.semanticSources(dir),[]);
 for(const [at,value] of [[27,0],[48,0xdead],[48+7*4,0],[48+9*4,3],[48+19*4,1],[48+21*4,0x141]]){
  const bad=Buffer.from(valid);bad.writeUInt32LE(value,at);
  assert.deepEqual(read(t,bad),[]);
 }
 const out=chs();out.msg('$000009');out.push(0x1b);
 assert.deepEqual(read(t,out.build()),[]);
 const badTarget=chs();badTarget.push(1,4);badTarget.msg('$000001');badTarget.push(0x1b);
 assert.deepEqual(read(t,badTarget.build()),[]);
});
test('HuneX direct offset and JMP skip a valid but unreachable message without scanning the pool',t=>{
 const b=chs();
 b.push(1,12+15*4,0x18);
 b.msg('$000004');
 b.msg('$000003');
 b.push(0x1b);
 assert.deepEqual(read(t,b.build())[0]?.records.map(r=>r.text),['朝だ']);
});
