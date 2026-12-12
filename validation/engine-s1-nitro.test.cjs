// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const npk=require('../core/nitroplus-npk.cjs'),npa=require('../core/nitroplus-npa.cjs');
const {sjis,u32}=require('./helpers/engine-fixtures-f4a.cjs');
const {scriptFields}=require('../core/script-line-sync.cjs');
function game(t,file,bytes){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nitro-scenes-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,file),bytes);
 return dir;
}
const novel=['//説明','<BACKGROUND SRC="背景">//画像','<clear>','<box type="9">',
 '　朝だ。<k>','<voice NAME="？？？" SRC="2\\000104">星<R TEXT="ほし">星</R>。<k><VOICE NAME="夏" SRC="3\\000104">夜。<k>',
 '<page>海だ。<k>','<A HREF="sy020.nps">'].join('\r\n');
function checkNovel(scene){
 assert.deepEqual(scene?.records.map(r=>r.text),['朝だ。','？？？','星星。','夏','夜。','海だ。']);
 const [a,,b,,c,d]=scene.records.map(scriptFields);
 assert.deepEqual([a.kind,b.kind,b.hiddenName,b.voice,b.voiceOwner,c.voice,d.kind,d.voice],
  ['narration','dialogue',true,'2/000104','？？？','3/000104','narration','unknown']);
 assert.deepEqual(b.ruby,[['星','ほし']]);
 assert.deepEqual(b.readings,[{start:1,end:2,reading:'ほし'}]);
 assert.deepEqual(a.controls,[{type:'clear',at:0},{type:'wait',at:3}]);
 assert.deepEqual(b.controls,[{type:'wait',at:3}]);
 assert.deepEqual(d.controls,[{type:'page',at:0},{type:'wait',at:3}]);
 assert.deepEqual(d.window,{type:'9'});
}

test('Nitroplus N4 preserves per-fragment voice, ruby range, box, page and clear instead of counting physical lines',t=>{
 const engine=require('../services/original-engines/nitroplus-n4.cjs'),script=Buffer.from(novel);
 const dir=game(t,'script.npk',npk.createNpk({'media/script/nps/start.nps':script}));
 assert.deepEqual(engine.parse(script).lines,['朝だ。','星星。夜。','海だ。']);
 checkNovel(engine.semanticScenes?.(dir)[0]);
});

test('Nitroplus PAK keeps k-delimited messages and separates the name, voice and reading from each body',t=>{
 const engine=require('../services/original-engines/nitro-pak.cjs'),script=sjis(novel);
 const dir=game(t,'script.pak',npk.createPak({'script/story.txt':script}));
 assert.deepEqual(engine.parse(script).lines.slice(-5),['？？？','星星。','夏','夜。','海だ。']);
 checkNovel(engine.semanticScenes?.(dir)[0]);
});

// Single-file SG index, as in nitro-npa-sg.test.cjs.
function archive(name,data){
 const filename=sjis(name),off=Buffer.alloc(8);
 off.writeBigUInt64LE(BigInt(4+4+4+filename.length+4+8));
 const idx=npa.sgXor(Buffer.concat([u32(1),u32(filename.length),filename,u32(data.length),off]));
 return Buffer.concat([u32(idx.length),idx,npa.sgXor(Buffer.from(data))]);
}
function record(op,body){
 const header=Buffer.alloc(8);
 header.writeUInt16LE(op,4);
 header.writeUInt16LE(3,6);
 return Buffer.concat([header,...['text0010','@box00',body].flatMap(s=>{const b=sjis(s);return [u32(b.length),b];})]);
}
const paragraph=['<PRE @box00>','[text0010]','//【？？？】','<voice name="主役／夏" src="voice/a00/v001.ogg">',
 '星','星<RUBY text="ほし">星</RUBY>。','','水の音。','</PRE>'].join('\r\n');
function checkPre(scene){
 assert.deepEqual(scene?.records.map(r=>r.text),['？？？','星星星。','水の音。']);
 const [,a,b]=scene.records.map(scriptFields);
 assert.deepEqual([a.speaker,a.hiddenName,a.voice,a.voiceOwner,a.window.id],['？？？',true,'a00/v001','主役／夏','@box00']);
 assert.deepEqual(a.readings,[{start:2,end:3,reading:'ほし'}]);
 assert.deepEqual([b.kind,b.voice,b.speaker,b.window.id],['narration','unknown','unknown','@box00']);
}

test('Nitroplus NPA interprets only PRE paragraphs in source NSS with separate voice and display labels',t=>{
 const engine=require('../services/original-engines/nitro-npa.cjs'),script=sjis('CreateColor("黒幕１");\n//<PRE @box>古い台詞</PRE>\n'+paragraph);
 const dir=game(t,'nss.npa',archive('nss/intro.nss',script));
 assert.deepEqual(engine.parse(script).lines,['古い台詞','夏','星星星。','水の音。']);
 checkPre(engine.semanticScenes?.(dir)[0]);
});

test('Nitroplus NPA uses NSB D8 argument 2 and rejects truncated records and unrelated PRE data',t=>{
 const engine=require('../services/original-engines/nitro-npa.cjs');
 const script=Buffer.concat([record(0xd0,'<PRE @box0>設定</PRE>'),record(0xd8,paragraph)]);
 const run=data=>engine.semanticScenes?.(game(t,'nss.npa',archive('nss/intro.nsb',data)));
 checkPre(run(script)?.[0]);
 assert.deepEqual(run(script.subarray(0,-1)),[]);
});
