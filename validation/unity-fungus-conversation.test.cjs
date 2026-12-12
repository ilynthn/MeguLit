// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ptr,ref,serialized}=require('./helpers/unity-semantic-assets.cjs');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');
const assets=require('../services/original-engines/unity-assets.cjs');
const bool={booleanRef:ptr,booleanVal:'int'},string={stringRef:ptr,stringVal:'string'};
const enabled={m_Enabled:'int'},delay={floatRef:ptr,floatVal:'int'};
const types=[
 [114,{itemId:'int',blockName:'string',commandList:[ptr]}],
 [114,{...enabled,conversationText:string,clearPrevious:bool,waitForInput:bool,waitForSeconds:delay}],
 [114,{m_GameObject:ptr,nameText:'string',soundEffect:ptr,portraits:[ptr],setSayDialog:ptr}],
 [1,{m_Name:'string',m_IsActive:'int'}],
 [114,{...enabled,text:'string',targetBlock:ptr,hideIfVisited:'int',interactable:bool,hideThisOption:bool,setMenuDialog:ptr}],
 [114,{...enabled,targetFlowchart:ptr,targetBlock:ptr,startLabel:string,startIndex:'int',callMode:'int'}],
 [114,{...enabled,storyText:'string',character:ptr,voiceOverClip:ptr,showAlways:'int',showCount:'int',
  extendPrevious:'int',waitForClick:'int',waitForVO:'int'}],
 [83,{m_Name:'string'}],[114,{m_GameObject:ptr}],[114,{shuffleMode:'int'}],
];
const block=(id,name,list)=>[id,0,{itemId:id,blockName:name,commandList:list.map(id=>ref(id))}];
const flag=(v,id=0)=>({booleanVal:v,booleanRef:ref(id)});
const text=(v,id=0)=>({stringVal:v,stringRef:ref(id)});
const conversation=(id,v,extra={})=>[id,1,{m_Enabled:1,conversationText:text(v),
 clearPrevious:flag(1),waitForInput:flag(1),waitForSeconds:{floatRef:ref(0),floatVal:0},...extra}];
const actor=(id,go,name,dialog=0)=>[id,2,{m_GameObject:ref(go),nameText:name,soundEffect:ref(91),portraits:[],setSayDialog:ref(dialog)}];
const owner=(id,name,active=1)=>[id,3,{m_Name:name,m_IsActive:active}];
const menu=(id,label,dest,extra={})=>[id,4,{m_Enabled:1,text:label,targetBlock:ref(dest),
 hideIfVisited:0,interactable:flag(1),hideThisOption:flag(0),setMenuDialog:ref(0),...extra}];
const call=(id,dest,extra={})=>[id,5,{m_Enabled:1,targetFlowchart:ref(0),targetBlock:ref(dest),
 startLabel:text(''),startIndex:0,callMode:0,...extra}];
const say=(id,value,extra={})=>[id,6,{m_Enabled:1,storyText:value,character:ref(0),voiceOverClip:ref(0),
 showAlways:1,showCount:1,extendPrevious:0,waitForClick:1,waitForVO:0,...extra}];
function game(t,objects){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fungus-dialogue-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,'Demo_Data'));
 fs.writeFileSync(path.join(dir,'Demo_Data','level0'),serialized(types,objects));
 return dir;
}
const read=dir=>assets.semanticScenes?.(dir)||[];
const body=m=>m?.records.filter(r=>r.kind==='dialogue'||r.role==='body'||r.kind==='narration');

test('Fungus Conversation keeps the current character through stage changes and omits comments and portrait-only lines',t=>{
 const lines=['John worried left: ここだ。','Mary >>>:','今、来たよ。','-- 説明','hide john "far left" nowait: ありがとう{w=0.5}',
  'middle noclear: またね！','angry: -- 非表示','Mary hide:','???: 誰かな？'];
 const dir=game(t,[actor(20,21,'春子',70),owner(21,'John'),actor(30,31,'？？？'),owner(31,'Mary'),
  actor(32,33,'???'),owner(33,'Unknown'),
  conversation(5,lines.join('\n')),block(1,'Opening',[5]),[70,8,{m_GameObject:ref(71)}],owner(71,'Speech'),
  [91,7,{m_Name:'typing'}]]);
 const snapshot=()=>assets.scenes(dir).map(s=>[s.name,assets.parse(s.read())]);
 const before=snapshot(),[m]=read(dir),rows=body(m);
 assert.deepEqual(rows?.map(r=>[r.lineId,r.speaker,r.text]),[
  ['0.0','春子','ここだ。'],['0.2','？？？','今、来たよ。'],['0.4','春子','ありがとう'],['0.5','春子','またね！'],
  ['0.8','???','誰かな？']]);
 assert.equal(rows[0].speakerId,'John');
 assert.equal(rows[0].window.id,'Speech');
 assert.equal(scriptFields(rows[1]).hiddenName,true);
 assert.equal(scriptFields(rows[4]).hiddenName,true);
 assert.deepEqual(rows[2].controls,[{at:5,type:'pause',value:'0.5'}]);
 assert.equal(rows[2].pageControl,'noWait');
 assert.equal(rows[3].page,false);
 assert.ok(rows.every(r=>!r.voice&&!r.voiceOwner));
 assert.deepEqual(snapshot(),before);
 const models=require('../services/script-model.cjs').read(dir,path.join(dir,'Demo.exe'),'unity-assets');
 assert.deepEqual(body(models[0]).map(r=>r.id),rows.map(r=>r.id));
});

test('Fungus Conversation preserves terminal and reordered variable slots alongside rich text and delay flags',t=>{
 const lines=['"Actor One" wait clear: {b}合計{/b}は {$total}','nowait: {$left} と {$right}','{$value}'];
 const dir=game(t,[block(1,'Math',[2]),actor(8,9,'先生'),owner(9,'Actor One'),
  conversation(2,lines.join('\n'),{clearPrevious:flag(1,10),waitForInput:flag(0,11),waitForSeconds:{floatVal:2,floatRef:ref(0)}})]);
 const [m]=read(dir),[first,second]=body(m)||[];
 assert.equal(first?.text,'合計は ');
 assert.deepEqual(first.refs,[{ref:'total',start:4,end:4}]);
 assert.deepEqual(first.effects,[{type:'bold',start:0,end:2,value:'true'}]);
 assert.equal(first.page,true);
 assert.deepEqual(first.controls,[{type:'pause',at:4,value:'2'},{type:'wait',at:4}]);
 assert.equal(second.page,undefined);
 assert.equal(second.pageControl,'noWait');
 assert.equal(second.text,' と ');
 assert.deepEqual(second.refs,[{ref:'left',start:0,end:0},{ref:'right',start:3,end:3}]);
 assert.equal(m.records.at(-1).kind,'template');
 assert.equal(new ScriptLineSync([m]).observe('合計は 12').text,'合計は 12');
});

test('Fungus unresolved scripts, disabled commands and ambiguous character labels do not invent dialogue or a name',t=>{
 const dir=game(t,[block(1,'Intro',[2,3,4,5,6,7]),conversation(2,'無効なスクリプト',{m_Enabled:0}),
  conversation(3,'', {conversationText:text('実行時に差替',99)}),say(4,'無効な台詞。',{m_Enabled:0}),
  conversation(5,'John: 朝だ。\n案内人: こんにちは。\nJ: 夜だ。'),conversation(6,'別の会話だ。'),
  conversation(7,'Mary: またね。'),actor(8,9,'案内人'),owner(9,'John'),actor(10,11,'案内人'),owner(11,'James'),
  actor(12,13,'マリー'),owner(13,'Mary',0)]);
 const [m]=read(dir),rows=body(m);
 assert.deepEqual(rows?.map(r=>r.text),['朝だ。','こんにちは。','夜だ。','別の会話だ。','またね。']);
 assert.equal(rows[0].speaker,'案内人');
 assert.ok(rows.slice(1).every(r=>r.kind==='unknown'&&r.role==='body'&&!r.speaker&&!r.speakerId));
});

test('Fungus Call requires a unique local block entry, preserves positions and keeps shuffle out of the options',t=>{
 const dir=game(t,[block(1,'Start',[2,3,4,5,6,7,8,9,10,11]),say(2,'出発だ。'),menu(3,'A',40),menu(4,'B',41),
  [5,9,{shuffleMode:0}],call(6,40),call(7,40,{startIndex:3}),call(8,40,{startLabel:text('',99)}),
  call(9,40,{targetBlock:ref(40,1)}),call(10,41),block(40,'Left',[42]),block(41,'Right',[]),block(43,'Right',[]),
  say(42,'着いた。'),call(11,40,{targetFlowchart:ref(401,2)})]);
 const [m]=read(dir);
 assert.deepEqual(m?.records.filter(r=>r.command==='Call').map(r=>[r.lineId,r.target]),[
  [4,'Left'],[5,undefined],[6,undefined],[7,undefined],[8,undefined],[9,undefined]]);
 assert.equal(m.records[4].targetKind,'label');
 assert.equal(m.records[3].command,'MenuShuffle');
 assert.equal(m.records[3].mode,'Every');
 assert.equal(m.choices.length,1);
 assert.deepEqual(m.choices[0].options.map(o=>[o.text,o.target]),[['A','Left'],['B',undefined]]);
});

test('Fungus Menu resolves authored slots without treating Writer commands as option actions',t=>{
 const dir=game(t,[block(1,'Start',[2,3,4,5,6,7]),say(2,'選んで。'),menu(3,'消える',20,{hideThisOption:flag(1)}),
  menu(4,'ここへ {$dest}',20,{interactable:flag(0),setMenuDialog:ref(22)}),
  menu(5,'{$player}',20,{interactable:flag(1,33),hideThisOption:flag(0,34)}),
  menu(6,'見えない',20,{m_Enabled:0}),menu(7,'{w} 待つ',0,{hideIfVisited:1}),
  block(20,'Destination',[]),[22,8,{m_GameObject:ref(23)}],owner(23,'Buttons')]);
 const [m]=read(dir),group=m?.choices[0];
 assert.deepEqual(group?.options.map(o=>[o.text,o.enabledWhen,o.conditional]),
  [['ここへ ',false,undefined],['',undefined,true],['{w} 待つ',true,undefined]]);
 assert.equal(group.partial,true);
 assert.deepEqual(group.options[1].refs,[{ref:'player',start:0,end:0}]);
 assert.equal(m.records[1].window.id,'Buttons');
 assert.equal(m.records[1].lineId,2);
 assert.equal(m.records.at(-1).controls,undefined);
});

test('Fungus Say uses the explicit blank-name fallback, suppresses hidden repeats and honors waitForVO after waitForClick',t=>{
 const dir=game(t,[block(1,'Start',[2,3,4,5,6]),say(2,'台詞。',{character:ref(31),voiceOverClip:ref(90),waitForVO:1}),
  say(3,'消える。',{showAlways:0,showCount:0}),say(4,'出口{x}続き',{waitForVO:1,showAlways:0}),
  say(5,'こんにちは {$player}',{character:ref(33),voiceOverClip:ref(90,1),waitForVO:1}),
  say(6,'他のオブジェクト。',{character:ref(35),voiceOverClip:ref(90)}),[35,8,{m_GameObject:ref(34)}],
  actor(31,32,''),owner(32,'Aki'),actor(33,34,'先生 {$player}'),owner(34,'Hero'),
  [90,7,{m_Name:'voice1'}],[91,7,{m_Name:'typing'}]]);
 const [m]=read(dir),rows=body(m);
 assert.deepEqual(rows?.map(r=>r.text),['台詞。','出口','こんにちは ','他のオブジェクト。']);
 assert.equal(rows[0].speaker,'Aki');
 assert.equal(rows[0].voice,'voice1');
 assert.deepEqual(rows[0].controls.map(c=>c.type),['wait','waitVoice']);
 assert.equal(rows[1].conditional,true);
 assert.deepEqual(rows[1].controls.map(c=>c.type),['noWait']);
 assert.equal(rows[2].voice,undefined);
 assert.equal(rows[2].voiceOwner,undefined);
 assert.equal(rows[3].speakerId,undefined);
 assert.equal(rows[3].voiceOwner,undefined);
 assert.deepEqual(rows[2].speakerTemplate,{text:'先生 ',refs:[{ref:'player',start:3,end:3}]});
 assert.equal(scriptFields(new ScriptLineSync([m]).observe('こんにちは 葵')).speaker,'先生 葵');
});
