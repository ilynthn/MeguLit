// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/sia.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const kit=require('../services/original-engines/kit.cjs');
function fixture(t,scripts){
 const exe=Buffer.alloc(0x59010+401),key=Buffer.alloc(400,0x17);
 exe.write('MZ');exe.write('SIA-Soft\0',0x58d20);key.copy(exe,0x59010);
 const dir=game(t,{'1055.exe':exe});
 fs.mkdirSync(path.join(dir,'data'));
 for(const [name,rows] of Object.entries(scripts)){
  const raw=kit.encodeSjis(rows.join('\r\n'));
  const bytes=name==='start.pac'?Buffer.concat([Buffer.from([0]),kit.xor(raw,kit.not(key))]):raw;
  fs.writeFileSync(path.join(dir,'data',name),bytes);
 }
 return dir;
}
test('SIA PAC retains authored speaker, wave and line events independently of the original index',t=>{
 const dir=fixture(t,{'start.pac':[
  '/*','TEXT','隠れている行','*/','#BEGIN','TEXT','【？？？】\\n「これは\\n話です」@voice_12.wav',
  'TEXT_NO_INP','朝になった。','ADD_TEXT','【次】明日だ。','TEXT','/*','TEXT','コメント','*/'
 ]});
 const old=()=>reader.engine.scenes(dir).map(s=>reader.engine.parse(s.read()));
 const expected=[{lines:['【？？？】\n「これは\n話です」','朝になった。','【次】明日だ。'],anchors:['#BEGIN']}];
 assert.deepEqual(old(),expected);
 const m=reader.semanticScenes?.(dir)[0];
 assert.deepEqual(m?.records.map(r=>r.kind),['speaker-name','dialogue','unknown','unknown']);
 const [first,next,last]=m.records.filter(isBody).map(r=>scriptFields(r));
 assert.equal(first.hiddenName,true);
 assert.equal(first.speaker,'？？？');
 assert.equal(first.text,'「これは\n話です」');
 assert.equal(first.voice,'voice_12.wav');
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'sia'),'sia');
 assert.deepEqual(scripts.read(dir,exe,'sia'),[m]);
 assert.equal(first.voiceOwner,'unknown');
 assert.deepEqual(first.controls,[{at:4,type:'break'}]);
 assert.equal(next.command,'TEXT_NO_INP');
 assert.equal(next.speaker,'unknown');
 assert.equal(next.voice,'unknown');
 assert.equal(last.command,'ADD_TEXT');
 assert.equal(last.text,'【次】明日だ。');
 assert.deepEqual(last.controls,[{at:0,type:'continue'}]);
 assert.deepEqual(old(),expected);
});
test('SIA CASE uses a PAC and label pair, GOTO resolves only its own unambiguous label',t=>{
 const dir=fixture(t,{
  'start.pac':['#BEGIN','TEXT','選んでください','CASE','2','戻る','start.pac*BEGIN','外へ','end.pac*GOOD',
   'GOTO','#AFTER','TEXT','ここを飛ばす','#AFTER','TEXT','進む'],
  'end.pac':['#GOOD','TEXT','到着した','CASE','1','次へ','other.pac*MISSING']
 });
 const list=reader.semanticScenes?.(dir)||[];
 const start=list.find(s=>s.name==='start.pac'),end=list.find(s=>s.name==='end.pac');
 assert.deepEqual(start?.records.map(r=>r.text),['選んでください','戻る','外へ','進む']);
 assert.equal(start.choices[0].after,0);
 assert.deepEqual(start.choices[0].options,[
  {text:'戻る',target:'start.pac*BEGIN',targetKind:'label'},
  {text:'外へ',target:'end.pac*GOOD',targetKind:'label'}
 ]);
 assert.equal(end.choices[0].options[0].text,'次へ');
 assert.equal(scriptFields(end.records[1]).target,'unknown');
});
test('SIA rejects comments, incomplete menus, duplicate destinations, and PAC files outside the selected installation',t=>{
 const dir=fixture(t,{'start.pac':[
  '/*','CASE','1','隠した選択','start.pac*ONE','*/',
  '#ONE','CASE','1','不明','start.pac*ONE','#ONE','TEXT','最後','CASE','2','途中','start.pac*ONE'
 ]});
 const scene=reader.semanticScenes?.(dir)[0];
 assert.deepEqual(scene?.records.map(r=>r.text),['不明','最後']);
 assert.equal(scene.choices.length,1);
 assert.equal(scriptFields(scene.records[0]).targetKind,'unknown');
 const unrelated=game(t,{'start.pac':kit.encodeSjis('TEXT\r\n本文')});
 assert.deepEqual(reader.semanticScenes(unrelated),[]);
});
