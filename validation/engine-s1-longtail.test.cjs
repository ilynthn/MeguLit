// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Exercise the same archive/script entry points as the reader, including repeated
// text, unreferenced UI resources and malformed records. No game installation.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const D=require('./helpers/engine-fixtures-d.cjs'),E=require('./helpers/engine-fixtures-e.cjs');
const F=require('./helpers/engine-fixtures-f4a.cjs');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=id=>require('../services/original-engines/'+id+'.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'s1-scenes-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [file,data] of Object.entries(files)){
  fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});
  fs.writeFileSync(path.join(dir,file),data);
 }
 return dir;
}
function model(t,id,files){
 const dir=game(t,files),engine=reader(id);
 const scenes=engine.semanticScenes?.(dir)||[];
 assert.ok(scenes.length,id+' missing script events');
 const scriptModel=require('../services/script-model.cjs'),exe=path.join(dir,'Story.exe');
 assert.equal(scriptModel.backend(exe,id),id);
 assert.deepEqual(scriptModel.read(dir,exe,id),scenes);
 return scenes[0];
}
const words=m=>m.records.map(r=>r.text);
const options=m=>m.choices.map(c=>[c.after,c.options.map(o=>o.text)]);

test('NekoSDK ADVSCRIPT2 keeps only display commands, not their log copies',t=>{
 for(const nulInLen of [true,false]){
  const bytes=E.advscript2([{say:'夜の庭。'},{name:'？？？',say:'白い\r\n花だ。'},{say:'夜の庭。'}],{nulInLen});
  const m=model(t,'nekosdk',{'story.pak':E.nekoPak({'intro.txt':bytes})});
  assert.deepEqual(words(m),['夜の庭。','？？？','白い\n花だ。','夜の庭。']);
  assert.deepEqual(m.records.map(r=>r.kind),['narration','speaker-name','dialogue','narration']);
  assert.equal(scriptFields(m.records[2]).hiddenName,true);
  assert.deepEqual(scriptFields(m.records[2]).controls,[{at:2,type:'break'}]);
  assert.deepEqual(reader('nekosdk').parse(bytes),{lines:words(m),anchors:[]});
  assert.deepEqual(reader('nekosdk').semanticScenes(game(t,{'bad.txt':bytes.subarray(0,35)})),[]);
 }
});

test('Yuka associates NameOut and StrOutNWC once, skips BGM and respects empty names',t=>{
 for(const encrypted of [true,false]){
  const bytes=D.yks([{name:'春'},{say:'今日は。'},{call:'BGM',args:['真夏の歌']},{say:'水の音。'},
   {call:'StrOutNWC',args:['夏']},{call:'StrOutNW',args:['聞こえる。']},{name:'冬'},{name:''},{say:'白い。'}],{encrypted});
  const m=model(t,'yuka',{'story.yks':bytes});
  assert.deepEqual(words(m),['春','今日は。','水の音。','夏','聞こえる。','白い。']);
  assert.deepEqual(m.records.filter(isBody).map(r=>r.speaker),['春',undefined,'夏',undefined]);
  assert.deepEqual(reader('yuka').parse(bytes).lines,['春','今日は。','水の音。','夏','聞こえる。','冬','白い。']);
  assert.deepEqual(reader('yuka').semanticScenes(game(t,{'bad.yks':bytes.subarray(0,-1)})),[]);
 }
});

test('LC-Script SNX 2C reads a speaker and inline break, each 4F consumes its own pair of pushed strings',t=>{
 for(const key of [0,2,3]){
  const bytes=D.snx(['朝だった。\x02\x03','春\x01「おはよう」\x01晴れだね。',{sys:'背景画像'},
   {choices:['海へ','山へ']},{choices:['歩く','走る']},'砂浜だ。'],{key});
  const m=model(t,'lcse',{'a.snx':bytes});
  assert.deepEqual(words(m),['朝だった。','春','「おはよう」\n晴れだね。','海へ','山へ','歩く','走る','砂浜だ。']);
  assert.deepEqual(options(m),[[2,['海へ','山へ']],[2,['歩く','走る']]]);
  assert.equal(m.records[2].speaker,'春');
  assert.deepEqual(scriptFields(m.records[2]).controls,[{at:6,type:'break'}]);
  assert.equal(scriptFields(m.records[3]).target,'unknown');
  assert.deepEqual(reader('lcse').parse(bytes).lines,words(m));
 }
 const pack=D.lcsePack({intro:{data:D.snx(['空です。']),type:1}});
 const dir=game(t,{'lcsebody.lst':pack.lst,lcsebody:pack.pack});
 assert.deepEqual(reader('lcse').semanticSources(dir).map(f=>path.basename(f)).sort(),['lcsebody','lcsebody.lst']);
 assert.deepEqual(words(reader('lcse').semanticScenes(dir)[0]),['空です。']);
 const menu=model(t,'lcse',{'menu.snx':D.snx([{choices:['戻る','続ける']}])});
 assert.deepEqual(options(menu),[[-1,['戻る','続ける']]]);
});

test('Lucifen SOB0/2 uses message and choice relocations, preserving the voice and repeated calls',t=>{
 for(const magic of ['SOB0','SOB2']){
  const bytes=D.sob([{say:'風の音。'},{say:'空だ。',name:'夏',voice:'natsu001.ogg'},{choices:['前へ','後ろへ']},{say:'別の音。'}],{magic});
  // Two distinct calls refer to the same message in the data pool.
  const self=8+4+4+4*8+4+4+4;
  bytes.writeUInt32LE(bytes.readUInt32LE(self+4),self+3*8+4);
  const m=model(t,'lucifen',{'a.sob':bytes});
  assert.deepEqual(words(m),['風の音。','夏','空だ。','前へ','後ろへ','風の音。']);
  assert.deepEqual(options(m),[[2,['前へ','後ろへ']]]);
  assert.deepEqual([m.records[2].speaker,m.records[2].voice,m.records[5].voice],['夏','natsu001',undefined]);
  assert.deepEqual(reader('lucifen').parse(bytes).lines,words(m).slice(0,-1));
  const bad=D.sob([{choices:['前へ','後ろへ']}],{magic});
  const resource=8+bad.readUInt32LE(4)+8+32;
  bad.writeUInt16LE(0,resource+5);
  assert.deepEqual(reader('lucifen').semanticScenes(game(t,{'bad.sob':bad})),[]);
 }
});

test('Ikura ISF PM binds a voice file, numeric name, window and clear to the correct display operand',t=>{
 for(const version of [0x9795,0xd197,0xce89]){
  const [op,speech]=E.pm('いい天気。',{voice:'v001.wav',name:3});
  speech[0]=2;
  const bytes=E.isf([[1,Buffer.from('ignored')],[op,speech],E.pm('雨の音。')],{version});
  const m=model(t,'ikura',{'s001.isf':bytes});
  assert.deepEqual(words(m),['いい天気。','雨の音。']);
  const [a,b]=m.records.map(scriptFields);
  assert.deepEqual([a.kind,a.speakerId,a.speaker,a.voice,a.window.id],['dialogue',3,'unknown','v001',2]);
  assert.deepEqual(a.controls,[{at:0,type:'clear'}]);
  assert.deepEqual([b.kind,b.speakerId,b.voice,b.window.id],['unknown','unknown','unknown',0]);
  assert.ok(isBody(m.records[1]));
  assert.deepEqual(reader('ikura').parse(bytes).lines,words(m));
  const bad=E.isf([[op,speech.subarray(0,-1)]],{version});
  assert.deepEqual(reader('ikura').semanticScenes(game(t,{'bad.isf':bad})),[]);
  const encoded=E.isf([E.pm('読めない。')],{version,secret:true});
  assert.deepEqual(reader('ikura').semanticScenes(game(t,{'locked.isf':encoded})),[]);
 }
});

test('Stuff MSC v0/v1 reads only MESSAGE and SET_CHOICE_OPTION, refusing truncated commands',t=>{
 for(const version of [0,1]){
  const bytes=F.msc([{say:'朝だ。'},{choice:'進む'},{choice:'戻る'},{say:'朝だ。'}],{version});
  const m=model(t,'stuff',{'story.mpk':F.mpk({'s01.msc':bytes})});
  assert.deepEqual(words(m),['朝だ。','進む','戻る','朝だ。']);
  assert.deepEqual(m.records.map(r=>r.kind),['unknown','choice','choice','unknown']);
  assert.ok(isBody(m.records[0]));
  assert.equal(scriptFields(m.records[1]).target,'unknown');
  assert.deepEqual(reader('stuff').parse(bytes).lines,words(m));
  const extra=F.msc([{choice:'海へ'},{choice:'山へ'}],{version});
  const between=extra.indexOf(Buffer.from([0,5,0]),extra.readUInt32LE(2)+4);
  const joined=Buffer.concat([extra.subarray(0,between),extra.subarray(between+(version?8:6))]);
  const menu=model(t,'stuff',{'menu.msc':joined});
  assert.deepEqual(options(menu),[[-1,['海へ','山へ']]]);
  assert.deepEqual(reader('stuff').semanticScenes(game(t,{'bad.msc':bytes.subarray(0,-1)})),[]);
 }
});
