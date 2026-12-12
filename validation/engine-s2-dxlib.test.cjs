// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {dxa}=require('./helpers/engine-fixtures-f4a.cjs');
const legacy=require('../services/original-engines/archive-scan.cjs').ENGINES.dxlib;
const file=path.join(__dirname,'../services/original-engines/dxlib.cjs');
const dx=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

test('DXA type-0 uses only explicit speaker and voice fields and preserves block order and punctuation',t=>{
 const text=['＠？？？,voice/one.ogg,背景','「海が見える。','空も青いね」','','＠春,','（行こう）',''].join('\r\n');
 const dir=game(t,{'game.dxa':dxa({'a/s01.txt':sjis(text),'b/s01.txt':Buffer.from('＠,v02\n遠くの声。\n')})});
 const models=dx.semanticScenes?.(dir);
 assert.deepEqual(models?.map(s=>s.name),['game.dxa/a/s01.txt','game.dxa/b/s01.txt']);
 const [a,b]=models;
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 assert.equal(scripts.backend(exe,'dxlib'),'dxlib');
 assert.deepEqual(scripts.read(dir,exe,'dxlib'),models);
 assert.deepEqual(a.records.map(r=>r.text),['？？？','「海が見える。\n空も青いね」','春','（行こう）']);
 const [f,last]=a.records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual([f.kind,f.speaker,f.hiddenName,f.voice],['dialogue','？？？',true,'voice/one.ogg']);
 assert.deepEqual(f.controls,[{at:7,type:'break'}]);
 assert.deepEqual([f.voiceOwner,last.voice,last.speakerId],['unknown','unknown','unknown']);
 assert.equal(b.records[0].kind,'unknown');
 assert.equal(isBody(b.records[0]),true);
 assert.equal(b.records[0].voice,'v02');
 assert.deepEqual(dx.semanticSources(dir),[path.join(dir,'game.dxa')]);
 assert.deepEqual(legacy.sources(dir),[path.join(dir,'game.dxa')]);
});

test('DXA ignores bare text, resource files and incomplete blocks rather than guessing from Japanese strings',t=>{
 const data=['夜が来た。','','@春,123','半角です。','','＠夏','読まない。','','＠秋,5','＠冬,6','詰まっている。','','＠花,7',''].join('\n');
 const dir=game(t,{'scene.dxa':dxa({'a.txt':sjis(data),'z.csv':sjis('＠花,7\n混じらない。'),
  'x.txt':Buffer.from('＠花,8\0\n本文風です。')}),'loose.txt':Buffer.from('＠春,12\n対象外。')});
 assert.deepEqual(dx.semanticScenes?.(dir),[]);
});

function packed(source){
 const h=Buffer.alloc(9),n=source.length+9;
 h.writeUInt32LE(source.length);h.writeUInt32LE(n,4);h[8]=255;
 const archive=dxa({'voice.txt':Buffer.concat([h,source])});
 const pos=Number(archive.readBigUInt64LE(16)+archive.readBigUInt64LE(24))+72;
 archive.writeBigUInt64LE(BigInt(source.length),pos+48);
 archive.writeBigUInt64LE(BigInt(n),pos+56);
 return archive;
}
test('DXA validates stored and compressed sizes and does not read a protected directory',t=>{
 const source=Buffer.from('＠春,12\n行こう。'),good=packed(source);
 const bad=Buffer.from(good),locked=Buffer.from(good);
 bad.writeUInt32LE(0xffffffff,64);
 locked.writeUInt32LE(2,44);
 const dir=game(t,{'bad.dxa':bad,'good.dxa':good,'locked.dxa':locked});
 const models=dx.semanticScenes?.(dir);
 assert.deepEqual(models?.map(s=>s.name),['good.dxa/voice.txt']);
 assert.equal(models[0].records[1].text,'行こう。');
});
