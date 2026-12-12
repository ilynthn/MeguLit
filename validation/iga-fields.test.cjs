// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const iga=require('../services/original-engines/iga.cjs');
const {isBody,scriptFields}=require('../core/script-line-sync.cjs');
const scripts=require('../services/script-model.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');

const join=(...parts)=>Buffer.concat(parts);
const word=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
function packed(n){
 const digits=[];
 for(n=n*2+1;n>255;n=Math.floor(n/256)*2)digits.unshift(n&255);
 return Buffer.from([n,...digits]);
}
// One scene, carried by the same archive types as the index.
function game(t,code,classic=false){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'iga-fields-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const header=Buffer.alloc(16),name='scene.s';
 if(classic){
  header.write('PACKDAT.');
  header.writeUInt32LE(1,8);
  header.writeUInt32LE(1,12);
  const entry=Buffer.alloc(48);
  entry.write(name);
  entry.writeUInt32LE(64,32);
  entry.writeUInt32LE(code.length,40);
  entry.writeUInt32LE(code.length,44);
  fs.writeFileSync(path.join(dir,'script.dat'),join(header,entry,code.map(b=>b^255)));
 }else{
  header.write('IGA0');
  const index=join(packed(0),packed(0),packed(code.length));
  const names=Buffer.from(name).map(n=>n*2+1);
  fs.writeFileSync(path.join(dir,'script.iga'),join(header,packed(index.length),index,packed(names.length),
   names,code.map((b,i)=>b^255^(i+2))));
 }
 return dir;
}
function read(dir){
 if(iga.semanticScenes)return iga.semanticScenes(dir,null,{fields:true});
 // Before this reader existed the index exposed only strings.
 return iga.engine.scenes(dir).flatMap(s=>{
  const rows=iga.parse(s.read()).lines.map(text=>({text}));
  return rows.length?[{name:s.name,records:rows,choices:[]}]:[];
 });
}
const short=(op,lo=0,hi=0)=>Buffer.from([op,4,lo,hi]);
const long=(op,value)=>join(Buffer.from([op,8,0,0]),word(value));
const string=(op,text)=>{const data=sjis(text+'\0');return join(short(op,0,data.length),data);};
const say=text=>string(0,text);
const audio=(op,name)=>{const data=sjis(name+'\0');return join(Buffer.from([op,8,0,0,0,0,0,data.length]),data);};
const option=(text,address)=>{const data=sjis(text+'\0');return join(Buffer.from([0x1d,8,data.length,0]),word(address),data);};

test('IGA0 commands separate the name, voice, history and vertical text, including ruby after line breaks',t=>{
 const code=join(short(0xb6,0),long(0x0c,27),audio(0x27,'line-alpha'),
  say('＃？？？'),say('花＄<冬<ふゆ>の<空<そら>'),long(0x0e,350),short(0x54,0,2),short(0x4c),
  string(0x3f,'保存する言葉'),short(0xb6,1),say('思い出した'),short(0x4c),short(0xb6,2),say('朝になる'),short(1));
 const dir=game(t,code),original=iga.parse(code);
 const m=read(dir)[0];
 assert.deepEqual(m?.records.map(r=>[r.kind,r.text]),[
  ['speaker-name','？？？'],['dialogue','花\n冬の空'],['recollection','保存する言葉'],
  ['monologue','思い出した'],['narration','朝になる']]);
 const [,body,history,thought]=m.records,f=scriptFields(body);
 assert.deepEqual([f.speaker,f.hiddenName,f.voice,f.voiceOwner,f.messageSerial,f.read],
  ['？？？',true,'line-alpha','unknown',27,'unknown']);
 assert.deepEqual(body.readings,[{start:2,end:3,reading:'ふゆ'},{start:4,end:5,reading:'そら'}]);
 assert.deepEqual(body.ruby,[['冬','ふゆ'],['空','そら']]);
 assert.deepEqual(f.controls,[{at:1,type:'break'},{at:5,type:'pause',value:'350ms'},{at:5,type:'wait'}]);
 assert.deepEqual(thought.controls,[{at:5,type:'clear'}]);
 assert.equal(f.window.type,'adv');
 assert.deepEqual(thought.window,{id:'1',type:'nvl',vertical:true});
 assert.deepEqual([history.role,history.backlog,isBody(history)],['history',true,false]);
 assert.deepEqual(read(dir),[m]);
 const exe=path.join(dir,'Game.exe');
 assert.deepEqual(scripts.read(dir,exe,'iga'),[m]);
 assert.equal(scripts.backend(exe,'iga'),null);
 assert.equal(scripts.backend(exe,'innocentgrey'),null);
 assert.deepEqual(iga.semanticScenes(dir),[]);
 assert.deepEqual(iga.semanticScenes(dir,null,{fields:true,live:true}),[]);
 assert.deepEqual(iga.semanticSources(dir),[path.join(dir,'script.iga')]);
 assert.deepEqual(iga.parse(iga.engine.scenes(dir)[0].read()),original);
 assert.ok(original.lines.includes('保存する言葉'));
});

test('IGA choice offsets can go backward, forward or to a script transfer, never into an operand',t=>{
 const start=join(say('一行目'),short(0x1c));
 const choices=address=>join(option('最初へ',0),option('続きへ',address),option('転送へ',address+8),
  option('不明',address+1),short(0x1b,0x64));
 const next=start.length+choices(0).length;
 const code=join(start,choices(next),long(4,9),string(2,'誰かの名前.s'),short(1));
 const model=read(game(t,code))[0];
 const group=model?.choices[0];
 assert.deepEqual(group?.options.map(o=>[o.text,o.target,o.targetKind]),[
  ['最初へ',0,'byte'],['続きへ',next,'byte'],['転送へ',next+8,'byte'],['不明',undefined,undefined]]);
 assert.equal(group.after,0);
 assert.deepEqual(model.records.filter(isBody).map(r=>r.text),['一行目']);
 assert.deepEqual(read(game(t,join(start,option('なし',0),short(1))))[0].choices,[]);
});

test('IGA a sound, stopped voice and a branch entering after the speaker cannot label a new line',t=>{
 const data=n=>join(long(0x0d,n),audio(0x27,'first'),say('＃花'));
 const at=data(0).length;
 const model=read(game(t,join(data(at),say('朝が来た'),audio(0x27,'next'),short(0x2a),say('昼になる'),
  audio(0x28,'aok0003'),say('夕方だ'),audio(0x27,'one'),audio(0x27,'two'),say('夜だ'),
  short(0xb6,0),say('＃雪'),audio(0x27,'v-02'),say('明日も'),say('まだ夜だ'),short(1))))[0];
 assert.deepEqual(model?.records.filter(isBody).map(r=>[r.text,r.speaker,r.voice]),[
  ['朝が来た',undefined,undefined],['昼になる',undefined,undefined],['夕方だ',undefined,undefined],
  ['夜だ',undefined,undefined],['明日も','雪','v-02'],['まだ夜だ',undefined,undefined]]);
});

test('IGA rejects assets, unknown instructions, padding and truncated operands instead of scanning for 04 00',t=>{
 const decoy=say('関係のない言葉');
 for(const code of [
  join(string(0x0f,'画像の名前.bmp'),string(2,'別の台本.s'),short(1)),
  join(Buffer.from([0xfe,4,0,0]),decoy),join(Buffer.from([0,8,0,0]),decoy),
  join(decoy,short(0,0,90)),join(short(0,0,decoy.length+1),Buffer.of(0),decoy),
  join(Buffer.from([0x60,84]),decoy,Buffer.alloc(82-decoy.length),short(1)),
 ])assert.deepEqual(read(game(t,code)),[]);
});

test('PACKDAT uses the shared message operands and never assumes modern audio or backlog semantics',t=>{
 const code=join(say('＃冬子'),say('今日は晴れ'),audio(0x27,'abc1234'),say('雨が降る'),string(0x3f,'別の表示'),short(1));
 const dir=game(t,code,true),model=read(dir)[0];
 assert.deepEqual(model?.records.map(r=>[r.kind,r.text,r.speaker,r.voice]),[
  ['speaker-name','冬子',undefined,undefined],['dialogue','今日は晴れ','冬子',undefined],
  ['unknown','雨が降る',undefined,undefined]]);
 assert.deepEqual(iga.semanticSources(dir),[path.join(dir,'script.dat')]);
 assert.deepEqual(iga.parse(iga.engine.scenes(dir)[0].read()),iga.parse(code));
});

test('IGA keeps menu anchors on the preceding body and omits ambiguous counters',t=>{
 const code=join(long(0x0c,0x10002),say('夜になる'),long(0x0e,0x10001),
  string(0x3f,'前の台詞'),short(0x1c),option('<朝<あさ>へ',0),option('夜へ',0),short(0x1b),short(1));
 const m=read(game(t,code))[0];
 assert.equal(m?.choices[0]?.after,0);
 assert.equal(m.records[0].messageSerial,undefined);
 assert.equal(m.records[0].controls,undefined);
 assert.equal(m.records[1].role,'history');
 assert.deepEqual(m.records[2].readings,[{start:0,end:1,reading:'あさ'}]);
});
