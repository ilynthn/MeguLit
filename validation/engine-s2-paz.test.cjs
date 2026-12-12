// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const reader=require('../services/original-engines/paz.cjs');
const {Blowfish}=require('../services/original-engines/blowfish.cjs');
const {deflateSync}=require('node:zlib');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
// One packed SC member avoids type-password encryption. Use the same
// public built-in scheme as the reader without duplicating its keys.
function archive(raw){
 const [tag,scheme]=Object.entries(reader.SCHEMES).find(([,s])=>s.version===1&&s.scr);
 function blocks(key,b){
  const out=Buffer.alloc(Math.ceil(b.length/8)*8),cipher=new Blowfish(Buffer.from(key,'hex'));
  b.copy(out);
  for(let i=0;i<out.length;i+=8){
   const [a,d]=cipher.encrypt(out.readUInt32LE(i),out.readUInt32LE(i+4));
   out.writeUInt32LE(a,i);out.writeUInt32LE(d,i+4);
  }
  return out;
 }
 const packed=deflateSync(raw),payload=blocks(scheme.scr.data,packed);
 const header=Buffer.alloc(36),index=Buffer.alloc(40);
 header.write(tag);header.writeUInt32LE(index.length,32);
 index.writeUInt32LE(1);index.write('main.sc',4);
 index.writeBigUInt64LE(76n,12);
 index.writeUInt32LE(raw.length,20);
 index.writeUInt32LE(packed.length,24);
 index.writeUInt32LE(payload.length,28);
 index.writeUInt32LE(1,32);
 return Buffer.concat([header,blocks(scheme.scr.index,index),payload]);
}
const scenes=dir=>reader.semanticScenes?.(dir)??[];
test('Musica PAZ separates body, name, hidden mark, line ID, voice, RGB ranges and breaks',t=>{
 const data=sjis(['.message 1   春の朝','.message 2 v0 @ ','# .message 3 v3 夏 偽の行',
  '.message  \t04\ts\\v04.ogg\t@？？？\t朝\\#A316F0色\\nだ\\#ffffFFよ\\$21',
  '.message 5  $hero 名前を知らない。','.char 6 背景', '.message 7  @春　風 まだ  だよ'].join('\r\n'));
 const dir=game(t,{'scr.dat':archive(data)}),[m]=scenes(dir);
 assert.deepEqual(m?.records.filter(isBody).map(r=>r.text),['春の朝','朝色だよ!','名前を知らない。','まだ  だよ']);
 const row=scriptFields(m.records[2]);
 assert.deepEqual([row.kind,row.lineId,row.speaker,row.hiddenName,row.voice,row.voiceOwner],['dialogue','04','？？？',true,'s/v04','unknown']);
 assert.equal(row.voiceTracks[0].file,'s\\v04.ogg');
 assert.deepEqual(row.colors,[{start:1,end:3,color:'#a316f0'},{start:3,end:5,color:'#ffffff'}]);
 assert.deepEqual(row.controls,[{at:2,type:'break'}]);
 assert.equal(m.records[0].kind,'narration');
 assert.equal(m.records[3].speakerRef,'$hero');
 assert.equal(scriptFields(m.records[3]).speaker,'unknown');
 assert.equal(m.records[5].speaker,'春　風');
 assert.deepEqual(reader.semanticSources(dir),reader.engine.sources(dir));
 assert.deepEqual(reader.parse(data).lines,['春の朝','@？？？','朝色だよ\\$21','$hero','名前を知らない。','@春　風','まだ  だよ']);
});
test('Musica .select preserves option labels and order without moving targets or system text into messages',t=>{
 const data=sjis(['.message 1  夏 どちら？','.label 東京','.select 海へ:sea 山へ:hill',
  '.message 2   まだ迷う。','.select\t少し 待つ:stay\t帰る:$route',
  '.select missing_target','.selectColor 赤:color','.messageColor 1  夏 偽の行'].join('\n'));
 const [m]=scenes(game(t,{'scr.paz':archive(data)}));
 assert.deepEqual(m?.choices.map(g=>[g.after,...g.options.map(o=>o.text)]),[[1,'海へ','山へ'],[4,'少し 待つ','帰る']]);
 assert.deepEqual(m.choices[0].options.map(o=>[o.target,o.targetKind]),[['sea','label'],['hill','label']]);
 assert.equal(scriptFields(m.records.at(-1)).target,'unknown');
 assert.deepEqual(m.records.filter(isBody).map(r=>r.text),['どちら？','まだ迷う。']);
 assert.deepEqual(reader.parse(data).lines,['夏','どちら？','まだ迷う。']);
});
test('PAZ retains the Japanese-language gate, missing/invalid container handling and unknown controls',t=>{
 const src=sjis('.message 1   春\\+の朝\n.message 2   雪\\#bad');
 const [m]=scenes(game(t,{'scr.paz':archive(src)}));
 assert.deepEqual(m?.records.map(r=>r.text),['春の朝']);
 assert.deepEqual(m.records[0].controls,[{at:1,type:'unknown',code:'\\+'}]);
 for(const pack of [archive(sjis('.message 1   No Japanese here.\n.select 戻る:menu')),
  archive(Buffer.concat([Buffer.from('.message\t1\t\t\t'),Buffer.from('ced2c3c7a1a3','hex')])),
  archive(sjis('.messageColor\t1\t\t\t偽の行')),Buffer.alloc(30)]){
  assert.deepEqual(scenes(game(t,{'scr.dat':pack})),[]);
 }
});

test('Musica and PAZ share the semantic entry without treating archive members as utterances',t=>{
 const scripts=require('../services/script-model.cjs');
 for(const filename of ['scr.dat','scr.paz']){
  const b=archive(sjis('.message 09 clip.ogg @？ はじめよう。\n.select はい:yes いいえ:no'));
  const dir=game(t,{[filename]:b}),exe=path.join(dir,'sample.exe'),root=path.join(dir,'work');
  const id=scripts.backend(exe,filename==='scr.dat'?'musica':'paz');
  assert.equal(id,'paz');
  const [m]=scripts.read(root,exe,id);
  assert.deepEqual(m.records.map(r=>r.kind),['speaker-name','dialogue','choice','choice']);
  const row=scriptFields(m.records[1]);
  assert.deepEqual([row.lineId,row.hiddenName,row.voice],['09',true,'clip']);
  assert.deepEqual(m.choices[0].options.map(o=>o.target),['yes','no']);
  assert.deepEqual(scripts.read(root,exe,'paz'),JSON.parse(JSON.stringify([m])));
 }
});
