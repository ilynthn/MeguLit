// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const legacy=require('../services/original-engines/archive-scan.cjs').ENGINES.bluegale;
const file=path.join(__dirname,'../services/original-engines/bluegale.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const {snn}=require('./helpers/engine-fixtures-f4a.cjs');
const source=sjis('\t$起点\r\n# !桃 "コメント\r\n"春の朝\r\nV1B7 !？？？ "ここだよ\r\nQP海,山,街\r\n\t%次\r\n!夏"もう一度"\r\nQP待つ,戻る');
const next=source.indexOf(37);
function labels(){
 const bytes=Buffer.alloc(64000);
 sjis('起点').copy(bytes);
 bytes.writeUInt32LE(1,8);
 bytes.writeUInt32LE(next-1,12);
 sjis('次').copy(bytes,16);
 bytes.writeUInt32LE(next,24);
 return bytes;
}
const models=dir=>reader.semanticScenes?.(dir)??[];

test('BlueGale BDT consumes only quote, V! and QP operands in CP932 byte order',t=>{
 const dir=game(t,{'story.bdt':source,'indexwww.dat':labels()});
 const [m]=models(dir);
 assert.deepEqual(m?.records.filter(isBody).map(r=>r.text),['春の朝','ここだよ','もう一度"']);
 const row=scriptFields(m.records[2]);
 assert.deepEqual([row.kind,row.hiddenName,row.speaker,row.voice,row.voiceOwner],['dialogue',true,'？？？','V1B7','unknown']);
 assert.equal(m.records[0].kind,'narration');
 assert.equal(m.records[2].lineId,source.indexOf('V1B7'));
 assert.deepEqual(m.choices.map(g=>[g.after,...g.options.map(o=>o.text)]),[[2,'海','山','街'],[7,'待つ','戻る']]);
 assert.equal(scriptFields(m.records[3]).target,'unknown');
 assert.equal(scriptFields(m.records[7]).voice,'unknown');
 assert.deepEqual(legacy.sources(dir),[]);
});
test('BlueGale SNN and its Inx contain an inverted BDT with an independent label table',t=>{
 const inverted=Buffer.from(source);
 for(let i=0;i<inverted.length;i++)inverted[i]^=255;
 const pack=snn({'story.bdt':inverted,'indexwww.dat':labels(),'text.scr':source});
 const dir=game(t,{'story.snn':pack.snn,'story.Inx':pack.inx});
 assert.deepEqual(models(dir).map(m=>m.name),['story.snn/story.bdt']);
 assert.deepEqual(reader.semanticSources(dir).map(f=>path.basename(f).toLowerCase()).sort(),['story.inx','story.snn']);
 assert.equal(models(dir)[0].records[2].voice,'V1B7');
 assert.deepEqual(legacy.sources(dir).map(f=>path.basename(f)),['story.snn']);
});
test('BlueGale BDT rejects stale byte indexes, bare strings and malformed script data',t=>{
 const dir=game(t,{'story.bdt':source});
 assert.equal(models(dir).length,1);
 for(const i of [0,8,12,24,28,32]){
  const ix=labels();ix[i]^=1;
  assert.deepEqual(models(game(t,{'story.bdt':source,'indexwww.dat':ix})),[]);
 }
 for(const bad of [sjis('"字幕\r\n!夏 "台詞'),sjis('$A\n"台詞'),sjis('$A\r\n資材\r\n# "コメント'),
  sjis('$A\r\n"台詞\r\n%A'),Buffer.concat([source,Buffer.from([0x81])])]){
  assert.deepEqual(models(game(t,{'story.bdt':bad})),[]);
 }
});

test('BlueGale keeps a QP-only scene in the explicit semantic reader without shifting the default scan',t=>{
 const scripts=require('../services/script-model.cjs');
 const dir=game(t,{'route.bdt':sjis('$A\r\nQP公園,川辺')});
 const exe=path.join(dir,'game.exe'),id=scripts.backend(exe,'bluegale');
 assert.equal(id,'bluegale');
 const [m]=scripts.read(dir,exe,id);
 assert.deepEqual(m.choices.map(g=>[g.after,...g.options.map(o=>o.text)]),[[-1,'公園','川辺']]);
 assert.deepEqual(m.records.filter(isBody),[]);
 assert.deepEqual(legacy.sources(dir),[]);
});
