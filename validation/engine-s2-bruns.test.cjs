// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {deflateSync}=require('node:zlib');
const reader=require('../services/original-engines/bruns.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
function bso(source,tag){
 let body=sjis(source);
 if(!tag)return body;
 const header=Buffer.alloc(8),key=0x613ca7b9;
 header.write(tag);header.writeUInt32LE((key^0xdeadbeef)>>>0,4);
 body=tag==='EENZ'?deflateSync(body):Buffer.from(body);
 for(let i=0;i<body.length;i++)body[i]^=key>>>((i%4)*8);
 return Buffer.concat([header,body]);
}
function fixture(t,data){
 const dir=game(t,{});
 fs.mkdirSync(path.join(dir,'scene'));
 fs.writeFileSync(path.join(dir,'scene','intro.bso'),data);
 return dir;
}
const scenes=dir=>reader.semanticScenes?.(dir)??[];
test('Bruns EENC and EENZ join a3:send-string fragments with names, breaks, wait and clear',t=>{
 const src=['(a3:send-string clear 1)','(a3:send-string "[$B？？？$K]春$N" 2)',
  '(a3:send-string "ですか？" 3)','(a3:send-string wait-w 4)','(a3:send-string clear)',
  '(a3:send-string "花が咲いた。" n)','(a3:send-string wait-w)'].join('\r\n');
 for(const tag of ['EENC','EENZ','']){
  const data=bso(src,tag),dir=fixture(t,data);
  const [m]=scenes(dir);
  assert.deepEqual(m?.records.filter(isBody).map(r=>r.text),['春ですか？','花が咲いた。']);
  const row=scriptFields(m.records[1]);
  assert.deepEqual([row.kind,row.speaker,row.hiddenName,row.voice],['dialogue','？？？',true,'unknown']);
  assert.deepEqual(row.controls,[{at:0,type:'clear'},{at:1,type:'break'},{at:5,type:'wait'},{at:5,type:'clear'}]);
  assert.equal(m.records[2].kind,'narration');
  assert.deepEqual(reader.parse(data).lines,['？？？','春ですか？','花が咲いた。']);
  assert.deepEqual(reader.semanticSources(dir),reader.engine.sources(dir));
  const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
  assert.equal(scripts.backend(exe,'bruns'),'bruns');
  assert.deepEqual(scripts.read(dir,exe,'bruns'),[m]);
 }
});
test('Bruns ignores quoted lists, embedded source, comments and calls with nonliteral operands',t=>{
 const src=['; (a3:send-string "コメント" n)',"'(a3:send-string \"引用\" n)",
  '#| (a3:send-string "別のコメント" n) |#','`(a3:send-string "準引用" n)',
  '(quote (a3:send-string "リスト" n))','(menu "(a3:send-string \\"メニュー\\" n)")',
  '(a3:send-string (resource "画像名") n)','(a3:send-string "偽物" 1 2)',
  '(a3:send-string "[$R花$K]咲く$Aよ$K" 10)','(a3:send-string wait-w)'].join('\n');
 const [m]=scenes(fixture(t,bso(src)));
 assert.deepEqual(m?.records.map(r=>r.text),['花','咲くよ']);
 assert.equal(scriptFields(m.records[1]).colors,'unknown');
 assert.deepEqual(m.records[1].controls.map(c=>c.type),['unknown','unknown','wait']);
});
test('Bruns rejects broken CP932, compressed bytes and incomplete syntax instead of scanning prefixes',t=>{
 const good=bso('(a3:send-string "本文です" n)');
 assert.equal(scenes(fixture(t,good)).length,1);
 for(const b of [good.subarray(0,-1),Buffer.concat([good,Buffer.of(0x81)]),Buffer.from('EENZ00000000000'),
  Buffer.concat([good,Buffer.from(' (text "partial')])])assert.deepEqual(scenes(fixture(t,b)),[]);
});
