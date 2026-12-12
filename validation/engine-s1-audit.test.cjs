// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const D=require('./helpers/engine-fixtures-d.cjs'),E=require('./helpers/engine-fixtures-e.cjs');
const {sjis,u32}=require('./helpers/engine-fixtures-f4a.cjs');
const {scriptFields}=require('../core/script-line-sync.cjs');
const reader=id=>require('../services/original-engines/'+id+'.cjs');
function scenes(t,id,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'s1-boundaries-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,buf] of Object.entries(files))fs.writeFileSync(path.join(dir,name),buf);
 const models=reader(id).semanticScenes?.(dir);
 assert.ok(models,id+' instruction reader missing');
 return models;
}

test('NekoSDK marks backlog only for an adjacent LOG of that exact speaker and message',t=>{
 const first=E.advscript2([{name:'春',say:'朝だ。'}]);
 const other=E.advscript2([{name:'冬',say:'朝だ。'}]);
 const head=Buffer.byteLength('NEKOSDK_ADVSCRIPT2');
 const at=first.indexOf(sjis('[ログ追加]'))-4;
 const mixed=Buffer.concat([first,other.subarray(head,at),first.subarray(at),other.subarray(head,at)]);
 const [scene]=scenes(t,'nekosdk',{'story.txt':mixed});
 const rows=scene.records.filter(r=>r.kind==='dialogue').map(r=>scriptFields(r));
 assert.deepEqual(rows.map(r=>[r.speaker,r.text,r.backlog]),[
  ['春','朝だ。',true],['冬','朝だ。','unknown'],['冬','朝だ。','unknown']]);
 assert.ok(rows.every(r=>r.read==='unknown'));
 assert.deepEqual(reader('nekosdk').parse(mixed).lines,['春','朝だ。','冬','朝だ。','冬','朝だ。']);
});

test('Lucifen does not borrow a prior call operand in a mixed SOB0 / SOB2 folder',t=>{
 const first=D.sob([{say:'朝だ。'},{say:'欠落。'},{say:'夜だ。'}],{magic:'SOB0'});
 const second=D.sob([{say:'雨。'}],{magic:'SOB2'});
 // Remove only the second call's self-relative pointer. The first is
 // still within 28 bytes, but belongs to another syscall.
 const self=8+4+4+3*8+4+4+4;
 first.writeUInt32LE(0x500,self+8);
 const models=scenes(t,'lucifen',{'a.sob':first,'b.sob':second});
 assert.deepEqual(models.map(s=>s.records.map(r=>r.text)),[['朝だ。','夜だ。'],['雨。']]);
});

test('KaGuYa uses declared message counts, rejecting dangling group references and invalid name indices',()=>{
 const k=reader('kaguya');
 const early=D.kaguyaEarly([{name:'春',texts:['山へ。']}]);
 const suffix=Buffer.concat([sjis('画像名'),Buffer.from([0])]);
 const size=early.readUInt32LE(19);
 const extra=Buffer.concat([early.subarray(0,19),u32(size+suffix.length),early.subarray(23,23+size),
  suffix.map(x=>x^255),u32(0)]);
 const model=k.semanticScript?.(extra,'old');
 assert.deepEqual(model?.records.map(r=>r.text),['春','山へ。']);
 assert.deepEqual(k.parse(extra).lines,['春','山へ。','画像名']);
 const modern=D.kaguya4([{name:'春',msgs:['朝だ。']}],[]);
 for(const offset of [-9,-4]){
  const bad=Buffer.from(modern);bad.writeInt32LE(11,bad.length+offset);
  assert.equal(k.semanticScript(bad,'modern'),null);
 }
 assert.equal(k.semanticScript(modern.subarray(0,-5),'modern'),null);
});

test('Nitroplus keeps display name and playback together across replacement VOICE and empty click boundaries',t=>{
 const script=Buffer.from('<voice name="秋" src="v001"><voice name="冬" src="v002">雪だ。<k>\n'+
  '<voice name="？？？" src="v003"><k>波の音。<k>');
 const archive=require('../core/nitroplus-npk.cjs').createNpk({'media/script/nps/intro.nps':script});
 const [scene]=scenes(t,'nitroplus-n4',{'script.npk':archive});
 const [label,first,second]=scene.records.map(r=>scriptFields(r));
 assert.deepEqual([label.text,first.voice,first.speaker,first.voiceOwner],['冬','v002','冬','冬']);
 assert.deepEqual([second.kind,second.text,second.voice,second.speaker],['narration','波の音。','unknown','unknown']);
});
