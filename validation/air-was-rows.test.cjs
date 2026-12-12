// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const air=require('../services/original-engines/air-was.cjs');
const scripts=require('../services/script-model.cjs');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');

function game(t,files){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'air-semantics-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const data=path.join(root,'app');
 fs.mkdirSync(path.join(data,'META-INF','AIR'),{recursive:true});
 // AMF3 dense [offset,length] pairs using integer rather than double values.
 const write=n=>n<128?[n]:[128|(n>>7),n&127];
 const chunks=[Buffer.alloc(4)],table=[10,11,1];
 let offset=4;
 for(const [name,text] of Object.entries(files)){
  const buf=zlib.deflateRawSync(text);
  table.push(...write(name.length*2+1),...Buffer.from(name),9,5,1,4,...write(offset),4,...write(buf.length));
  chunks.push(buf);offset+=buf.length;
 }
 chunks[0].writeUInt32BE(offset);
 fs.writeFileSync(path.join(data,'package.dat'),Buffer.concat([...chunks,zlib.deflateRawSync(Buffer.from([...table,1]))]));
 return {data,root,read:()=>scripts.read(root,path.join(data,'Demo.exe'),'air-was')};
}
const slot='$'+'{HeroineName}';
test('WAS messages retain variable slots, hidden names, text target, face and voice without changing the original index',t=>{
 const {data,read}=game(t,{'chapter.was':[
  '__begin','@@image{"file":"空.png"}','\t夕方だ。','\t星が見える。',
  '@@message{"target":"textMain","label":"'+slot+'","faceFile":"happy.png","voiceFile":"v1.mp3"}',
  '\t「'+slot+'さん、また明日。」',
  '@@message{"target":"textMain","label":"？？？","voiceFile":"v2.mp3"}','\t「またね。」',
  '@@message{"target":"textMain","voiceFile":"v3.mp3"}','\t呼び声がした。',
  '@@wait{"time":500,"force":true}',
 ].join('\n')});
 const original=()=>air.scenes(data).map(s=>air.parse(s.read()));
 const before=original();
 assert.deepEqual(before[0].lines,['夕方だ。\n星が見える。','「さん、また明日。」','「またね。」','呼び声がした。']);
 assert.equal(typeof air.semanticScenes,'function');
 const model=read(), sync=new ScriptLineSync(model);
 const body=scriptFields(sync.observe('「夏さん、また明日。」'));
 assert.deepEqual([body.kind,body.speakerRef,body.speaker,body.voice,body.voiceOwner,body.window.id,body.face],
  ['dialogue','HeroineName','夏','v1','unknown','textMain','happy.png']);
 assert.deepEqual(body.refs,[{start:1,end:2,ref:'HeroineName',value:'夏'}]);
 const masked=scriptFields(sync.observe('「またね。」'));
 assert.deepEqual([masked.speaker,masked.hiddenName,masked.voice],['？？？',true,'v2']);
 assert.equal(sync.observe('呼び声がした。').kind,'unknown');
 assert.deepEqual(model[0].records.find(r=>r.command==='wait').controls,[{type:'pause',at:0,value:500,force:true}]);
 assert.deepEqual(original(),before);
});

test('WAS select groups survive stage commands and resolve through route controllers to explicit SYS labels only',t=>{
 const {data,read}=game(t,{
  'start.was':[
   '__start','\t行き先を選ぶ。',
   '@@select{}','@@sound{"file":"rain.mp3"}','@@sestop{}',
   '@@if{"type":"and","query":[{"name":"Route","exp":"==","value":"1"}]}',
   '@@selectlabel{"label":"駅へ","call":"__A_CTRL"}','@@else',
   '@@selectlabel{"label":"公園へ","call":"__B_CTRL"}','@@endif',
   '@@selectlabel{"label":"残る","call":"__Stay_CTRL"}','@@endselect',
  ].join('\n'),
  'ctrl_routes.was':['__A_CTRL','@@params{"parameter":{"Route":"=1"},"global":true}',
   '@@call{"id":"__End","clearAfter":true}','__B_CTRL','\t制御用のコメント','__Stay_CTRL'].join('\n'),
  'SYS.was':'__Options\n\t設定\n__End\n\tメニュー用の文字列',
  'menu.was':'__Menu\n\t再開する'
 });
 assert.deepEqual(air.scenes(data).map(s=>s.name),['start.was']);
 assert.equal(typeof air.semanticSources,'function');
 const models=read(), rows=models.flatMap(m=>m.records);
 const group=models.find(m=>m.name==='start.was').choices[0];
 assert.deepEqual(group.options.map(o=>[o.text,o.target,o.targetKind]),[
  ['駅へ','__A_CTRL','label'],['公園へ','__B_CTRL','label'],['残る','__Stay_CTRL','label']]);
 assert.deepEqual(group.options.map(o=>o.condition),['(Route == "1")','(!(Route == "1"))',undefined]);
 assert.equal(rows.filter(r=>r.target).every(r=>rows.some(label=>label.label===r.target)),true);
 assert.equal(rows.find(r=>r.command==='params').parameter.Route,'=1');
 assert.equal(rows.find(r=>r.command==='call').clearAfter,true);
 assert.ok(!rows.some(r=>r.voice||r.label==='__Options'));
 assert.deepEqual(rows.filter(r=>r.text).map(r=>r.text),['行き先を選ぶ。','駅へ','公園へ','残る']);
 assert.deepEqual(air.scenes(data).map(s=>s.name),['start.was']);
});

test('WAS does not invent body rows from malformed commands, unattached references, resource names or non-story targets',t=>{
 const {data,read}=game(t,{'sample.was':[
  '__start','@@message{"target":"config"}','\t音声設定',
  '@@message{"target":"textMain","label":"夏","voiceFile":"v0.mp3"}','@@message{','\t壊れた値',
  '@@custom{"file":"素材"}','\t任意の入力欄','@@message{"target":"textMain"}','\t'+slot
 ].join('\n'),'invalid.was':'\tラベルのない台詞'});
 const rows=air.semanticScenes?.(data).flatMap(m=>m.records);
 assert.deepEqual(rows?.map(r=>r.kind),['system','ui','template']);
 assert.equal(rows.at(-1).refs[0].ref,'HeroineName');
 assert.equal(read(),null);
 fs.writeFileSync(path.join(data,'package.dat'),Buffer.from([0,0,0,10]));
 assert.deepEqual(air.semanticScenes(data),[]);
});
