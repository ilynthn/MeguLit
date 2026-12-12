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
const {isa}=require('./helpers/engine-fixtures-f4a.cjs');
const u=value=>{const bytes=Buffer.alloc(4);bytes.writeUInt32LE(value>>>0);return bytes;};
const concat=(...parts)=>Buffer.concat(parts.map(p=>Buffer.isBuffer(p)?p:Buffer.of(p)));
function scriptFile(code,headerExtra=Buffer.alloc(0)){
 const head=concat(Buffer.from('ISM SCRIPT\0\0'),u(0),u(0),u(1),u(1),u(1),u(0),u(0),u(0),
  u(0),u(0),u(0),u(0),u(0),u(0),headerExtra);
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
 function str(s,extended=false){
  const b=sjis(s),key=p%256===255?0:p%256;
  for(let i=0;i<b.length;i++)b[i]^=255-key;
  return emit(0x33,extended?concat(255,u(b.length)):b.length,b);
 }
 const ref=at=>emit(0x45,u(at));
 return {emit,str,ref,get at(){return p;},get data(){return Buffer.concat(parts);}};
}
const scenes=dir=>reader.semanticScenes?.(dir)??[];
function script(){
 const b=program();
 b.str('システム設定');b.emit(0x80);
 const actor=b.str('？？？');b.emit(5);b.str('おはよう\\n世界');b.str('v012.ogg');b.emit(0x2c);
 b.ref(actor);b.str('まだね。');b.str('');b.emit(0x2c);
 b.str('');b.str('春が\\N来た');b.str('');b.emit(0x2c);
 b.str('未使用の文字列');b.emit(0x29);
 return scriptFile(b.data);
}
test('ISM 33/45 operands produce name, speech, narration and voice only at a verified 2C MSG',t=>{
 const dir=game(t,{'data.isa':isa({'INTRO.ISM':script(),'STRAY.ISF':sjis('リソース名だけです。')})});
 const [m]=scenes(dir);
 assert.deepEqual(m?.records.filter(isBody).map(r=>r.text),['おはよう世界','まだね。','春が来た']);
 const row=scriptFields(m.records[1]);
 assert.deepEqual([row.speaker,row.hiddenName,row.voice,row.voiceOwner],['？？？',true,'v012','unknown']);
 assert.equal(row.voiceTracks[0].file,'v012.ogg');
 assert.deepEqual(row.controls,[{type:'break',at:4}]);
 assert.deepEqual([m.records[3].speaker,m.records[4].kind],['？？？','narration']);
 assert.deepEqual(scriptFields(m.records[4]).controls,[{type:'break',at:2}]);
 assert.deepEqual(reader.semanticSources(dir),legacy.sources(dir));
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'ism'),'ism');
 assert.deepEqual(scripts.read(dir,exe,'ism')[0].records.map(r=>r.text),m.records.map(r=>r.text));
});
test('ISM validates long strings, code-relative keys, input immutability and truncated ISA names',t=>{
 const b=program();
 b.emit(Buffer.alloc(255));
 b.str('春');b.str('い'.repeat(140),true);b.str('');b.emit(0x2c,0x29);
 const data=scriptFile(b.data),archive=isa({'SCENE_AAAA.I':data});
 archive[16+13]=1;archive.write('SM',16+24);
 const dir=game(t,{'story.isa':archive});
 const [m]=scenes(dir);
 assert.equal(m?.records[1].speaker,'春');
 assert.equal(m.records[1].text,'い'.repeat(140));
 assert.equal(scenes(game(t,{'long.ism':data}))[0].records[1].text,m.records[1].text);
 assert.deepEqual(fs.readFileSync(path.join(dir,'story.isa')),archive);
});
test('ISM rejects string-only heuristics, conflicting entry points, bad references and malformed headers',t=>{
 assert.equal(scenes(game(t,{'scene.ism':script()})).length,1);
 for(const interrupted of [6,0x80,0x40,0x2c]){
  const b=program();
  b.str('夏');b.str('偽の台詞');b.emit(interrupted);b.str('v');b.emit(0x2c);
  assert.deepEqual(scenes(game(t,{'scene.ism':scriptFile(b.data)})),[]);
 }
 const b=program();
 b.str('夏');const inside=b.str('偽の台詞');b.str('v');b.emit(0x2c);
 const crossed=scriptFile(b.data);crossed.writeUInt32LE(inside,32);
 const badRef=scriptFile(concat(b.data,0x45,u(inside+1)));
 const dangling=scriptFile(concat(b.data,0x21,u(99)));
 const truncated=scriptFile(concat(b.data,0x33,255,u(30)));
 const header=script();header.writeUInt32LE(0,24);
 for(const bad of [header,crossed,badRef,dangling,truncated,script().subarray(0,-1)]){
  assert.deepEqual(scenes(game(t,{'scene.ism':bad})),[]);
 }
});
test('ISM 0F keeps sparse and range tables outside code and validates every relative destination',t=>{
 for(const dense of [true,false]){
  const b=program(),addr=u(0);
  b.emit(0x0f,addr,u(1));
  b.str('');b.str('入口');b.str('');b.emit(0x2c,0x29);
  const code=b.data;code.writeUInt32LE(code.length,1);
  const table=dense?concat(u(0xff000000),u(9),u(0),u(9)):concat(u(0xfe000000),u(9));
  const run=()=>scenes(game(t,{'scene.ism':scriptFile(concat(code,table))}));
  assert.deepEqual(run()[0]?.records.map(r=>r.text),['入口']);
  table.writeUInt32LE(10,4);
  assert.deepEqual(run(),[]);
 }
});
test('ISM jumps are opcode-relative, and high-bit variable identities are not branch addresses',t=>{
 const b=program();
 b.emit(0x20,u(0));
 b.str('');b.str('ジャンプで飛ばす');b.str('');b.emit(0x2c);
 const landing=b.at;
 b.str('夏');b.str('ここだよ');b.str('');b.emit(0x2c,0x29);
 const code=b.data;code.writeUInt32LE(landing,1);
 const data=scriptFile(code),entry=concat(u(0x80000001),u(0),u(0),3,Buffer.from('var\0'));
 const withVar=concat(data.subarray(0,56),entry,data.subarray(56));
 withVar.writeUInt32LE(withVar.length,12);
 withVar.writeUInt32LE(68+entry.length,16);
 withVar.writeUInt32LE(1,44);
 const [m]=scenes(game(t,{'scene.ism':withVar}));
 assert.deepEqual(m?.records.filter(isBody).map(r=>r.text),['ここだよ']);
 withVar.writeUInt32LE(1,56);
 assert.deepEqual(scenes(game(t,{'scene.ism':withVar})),[]);
});
