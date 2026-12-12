// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {yanepk}=require('./helpers/engine-fixtures-f4a.cjs');
const legacy=require('../services/original-engines/archive-scan.cjs').ENGINES.yaneurao;
const service=path.join(__dirname,'../services/original-engines/yaneurao.cjs');
const reader=fs.existsSync(service)?require(service):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const le=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};

const u16=n=>bytes(n&255,n>>8);
function op(code,text){
 const payload=bytes(sjis(text),0);
 return bytes(u16(code),u16(payload.length),payload);
}
function pack(files){
 const entries=Object.entries(files),table=[],items=[];
 let cursor=0;
 for(const [name,data] of entries){
  const label=Buffer.alloc(12);
  sjis(name).copy(label);
  table.push(label,le(cursor));items.push(data);
  cursor+=data.length;
 }
 const body=bytes(...table,...items);
 return bytes(Buffer.from('SCR\0'),le(entries.length),le(16+entries.length*16),le(0),body.map(x=>x^0xa5));
}

test('Itufuru SCR follows table and instruction order, excluding files, backgrounds and sound identifiers',t=>{
 const story=bytes(op(1,'物語の名前'),op(0x13,'朝の背景'),op(0x27,'鐘が鳴る'),
  op(2,'始まりだ。\r\n行こう。\n'),op(0x1e,'北へ'),op(0x1e,'南へ'),op(2,'夜になった。\n'));
 const dir=game(t,{'story.scd':pack({'z.scr':story,'a.scr':op(2,'おはよう。\n')})});
 const models=reader.semanticScenes?.(dir);
 assert.deepEqual(models?.map(m=>m.name),['story.scd/z.scr','story.scd/a.scr']);
 const [m]=models;
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 assert.equal(scripts.backend(exe,'yaneurao'),'yaneurao');
 assert.deepEqual(scripts.read(dir,exe,'yaneurao'),models);
 assert.deepEqual(m.records.map(r=>r.text),['始まりだ。\n行こう。','北へ','南へ','夜になった。']);
 assert.deepEqual(m.records.filter(isBody).map(r=>r.kind),['unknown','unknown']);
 const fields=scriptFields(m.records[0]);
 assert.equal(fields.voice,'unknown');
 assert.equal(fields.speaker,'unknown');
 assert.deepEqual(fields.controls,[{at:5,type:'break'}]);
 assert.equal(m.choices[0].after,0);
 assert.deepEqual(m.choices[0].options.map(o=>o.text),['北へ','南へ']);
 assert.equal(scriptFields(m.records[1]).targetKind,'unknown');
 assert.deepEqual(reader.semanticSources(dir),[path.join(dir,'story.scd')]);
 assert.deepEqual(legacy.sources(dir),[]);
});

test('Yaneurao accepts nested signed .scd and rejects unknown dialects, truncated operands and invalid tables',t=>{
 const valid=op(2,'朝の空だ。\n');
 const truncated=Buffer.from(valid);truncated.writeUInt16LE(0xffff,2);
 const script=pack({'main':valid,'bad':bytes(valid,op(0x42,'除外する'),valid),
  'short':truncated,'nul':op(2,'前\0後\n'),'tail':op(2,'読まない。')});
 const broken=Buffer.from(script);broken.writeUInt32LE(0xffffffff,8);
 const dir=game(t,{'story.dat':yanepk({'inside.scd':script,'raw.scd':valid,'main.scr':valid}),'broken.scd':broken});
 const models=reader.semanticScenes?.(dir);
 assert.deepEqual(models?.map(m=>m.name),['inside.scd/main']);
 assert.deepEqual(models[0].records.map(r=>r.text),['朝の空だ。']);
 assert.deepEqual(legacy.sources(dir),[path.join(dir,'story.dat')]);
});
