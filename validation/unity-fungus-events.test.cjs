// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ptr,ref,serialized}=require('./helpers/unity-semantic-assets.cjs');
const assets=require('../services/original-engines/unity-assets.cjs');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');
const types=[
 [114,{itemId:'int',blockName:'string',commandList:[ptr]}],
 [114,{storyText:'string',character:ptr,voiceOverClip:ptr,waitForClick:'int',extendPrevious:'int'}],
 [114,{text:'string',targetBlock:ptr,hideIfVisited:'int',hideThisOption:{booleanRef:ptr,booleanVal:'int'}}],
 [114,{m_GameObject:ptr,nameText:'string',soundEffect:ptr}],
 [1,{m_Name:'string'}],[83,{m_Name:'string'}],[28,{m_Name:'string'}],
];
const block=(id,name,commands)=>[id,0,{itemId:id,blockName:name,commandList:commands.map(n=>ref(n))}];
const say=(id,storyText,character=ref(0),voiceOverClip=ref(0))=>[id,1,{storyText,character,voiceOverClip,waitForClick:1,extendPrevious:0}];
const menu=(id,text,targetBlock,hidden=0)=>[id,2,{text,targetBlock,hideIfVisited:0,hideThisOption:{booleanRef:ref(0),booleanVal:hidden}}];
function fixture(t,objects){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'unity-fungus-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,'Demo_Data'));
 fs.writeFileSync(path.join(dir,'Demo_Data','level0'),serialized(types,objects));
 return dir;
}

test('Fungus Block.commandList associates Say with the character and voice clip, then Menu with its target blocks',t=>{
 const dir=fixture(t,[
  say(20,'{color=#ffaacc}{b}花{/b}{/color}{wi}{size=32}空{/size}。',ref(11),ref(90)),
  menu(32,'右へ',ref(102)), [90,5,{m_Name:'line_19'}],
  [11,3,{m_GameObject:ref(12),nameText:'？？？',soundEffect:ref(91)}],
  say(19,'春になった。'),say(28,'これは実行されない。'),[12,4,{m_Name:'haru'}],[91,5,{m_Name:'typing'}],
  block(100,'Start',[19,20,31,32]),block(101,'Left',[21]),block(102,'Right',[22]),
  menu(31,'左へ',ref(101)),say(21,'左の道。'),say(22,'右の道。'),
 ]);
 const [start,left,right]=assets.semanticScenes?.(dir)||[];
 assert.deepEqual(start?.records.map(r=>r.text),['春になった。','？？？','花空。','左へ','右へ']);
 assert.equal(start.records[0].kind,'narration');
 const f=scriptFields(start.records[2]);
 assert.deepEqual([f.speakerId,f.speaker,f.hiddenName,f.kind,f.voice,f.voiceOwner],['haru','？？？',true,'dialogue','line_19','haru']);
 assert.deepEqual(f.colors,[{start:0,end:1,color:'#ffaacc'}]);
 assert.deepEqual(f.effects,[{type:'bold',start:0,end:1,value:'true'},{type:'size',start:1,end:2,value:'32'}]);
 assert.deepEqual(f.controls,[{type:'wait',at:1},{type:'wait',at:3}]);
 assert.equal(start.choices[0].after,2);
 assert.deepEqual(start.choices[0].options.map(o=>[o.text,o.target,o.targetKind]),[['左へ','Left','label'],['右へ','Right','label']]);
 assert.deepEqual([left.records[0].text,right.records[0].text],['左の道。','右の道。']);
});

test('Fungus excludes orphan commands, hidden options and missing or external references, and retains variable positions',t=>{
 const dir=fixture(t,[
  block(1,'Start',[2,3,4,5,6]),
  say(2,'朝{punch=10,0.5}{$player}さん。',ref(20),ref(9)),
  menu(3,'消える',ref(20),1),menu(4,'行く',ref(1,2)),menu(5,'戻る',ref(99)),
  say(6,'次だ。',ref(0),ref(7,1)),[7,5,{m_Name:'other_clip'}],[9,6,{m_Name:'背景'}],
  [20,3,{m_GameObject:ref(22),nameText:'案内人',soundEffect:ref(7)}],say(99,'未使用の文章。'),
 ]);
 const [m]=assets.semanticScenes?.(dir)||[];
 assert.deepEqual(m?.records.map(r=>r.text),['案内人','朝さん。','行く','戻る','次だ。']);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),[undefined,undefined]);
 assert.ok(m.records.every(r=>!r.voice));
 const sync=new ScriptLineSync([m]);
 assert.deepEqual(m.records[1].refs,[{ref:'player',start:1,end:1}]);
 assert.equal(sync.observe('朝葵さん。').text,'朝葵さん。');
 assert.equal(m.records[1].controls[0].type,'punch');
 assert.equal(m.records[1].controls[0].at,1);
});

test('Fungus conditional options keep their position but only enter the current menu when observed',t=>{
 const hidden=menu(4,'秘密の道',ref(11));
 hidden[2].hideIfVisited=1;
 const dir=fixture(t,[block(1,'Start',[2,3,4]),say(2,'道を選んだ。'),menu(3,'駅へ',ref(10)),hidden,
  block(10,'Station',[12]),block(11,'Forest',[13]),say(12,'駅だ。'),say(13,'森だ。')]);
 const scenes=assets.semanticScenes?.(dir)||[];
 assert.equal(scenes[0]?.choices[0].options[1].conditional,true);
 const sync=new ScriptLineSync(scenes);
 sync.observe('道を選んだ。');
 assert.deepEqual(sync.choiceGroup(['駅へ']).options.map(o=>o.text),['駅へ']);
 assert.deepEqual(sync.choiceGroup(['駅へ','秘密の道']).options.map(o=>o.target),['Station','Forest']);
});
