// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const scripts=require('../services/script-model.cjs');
const assets=require('../services/original-engines/unity-assets.cjs');
const {packBundle}=require('../services/original-engines/utage-embedded.cjs')._internal;
const {serialized}=require('./helpers/unity-semantic-assets.cjs');
const {isBody,scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');

const field={title:'string',value:'string'};
const link={originConversationID:'int',originDialogueID:'int',destinationConversationID:'int',destinationDialogueID:'int',priority:'int'};
const entry={id:'int',fields:[field],conversationID:'int',isRoot:'int',isGroup:'int',outgoingLinks:[link],conditionsString:'string'};
const schema={m_EditorClassIdentifier:'string',actors:[{id:'int',fields:[field]}],
 emphasisSettings:[{color:{r:'int',g:'int',b:'int',a:'int'},bold:'int',italic:'int',underline:'int'}],
 conversations:[{id:'int',dialogueEntries:[entry]}]};
const values=obj=>Object.entries(obj).map(([title,value])=>({title,value:String(value)}));
const actor=(id,Name,display,player=false)=>({id,fields:values({Name,'Name ja':'内部名ではない','Display Name ja':display,IsPlayer:player})});
const edge=(originDialogueID,destinationDialogueID,extra={})=>({originConversationID:1,originDialogueID,
 destinationConversationID:1,destinationDialogueID,priority:2,...extra});
const node=(id,Actor,text,exits=[],extra={},properties={})=>({id,conversationID:1,isRoot:+(id===0),isGroup:0,
 fields:values({Actor,'Dialogue Text':text,'Menu Text':'',Sequence:'',...extra}),
 conditionsString:'',outgoingLinks:exits.map(n=>typeof n==='number'?edge(id,n):n),...properties});
function fixture(t,nodes,{bundle,stripped,other=[],edit}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'unity-dialogue-db-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const db={m_EditorClassIdentifier:'Assembly-CSharp-firstpass::PixelCrushers.DialogueSystem.Wrappers.DialogueDatabase',
  actors:[actor(3,'',''),actor(1,'Player','主人公',true),actor(2,'NPC/Haru','？？？'),actor(4,'Guide','[var=Who]さん')],
  emphasisSettings:[{color:{r:1,g:0,b:0,a:1},bold:1,italic:0,underline:1}],
  conversations:[{id:1,dialogueEntries:nodes},...other]};
 edit?.(db);
 const data=serialized([[114,schema]],[[781,0,db]],{stripped});
 const file=path.join(dir,'Demo_Data',bundle?'StreamingAssets/aa/StandaloneWindows64/demo.bundle':'resources.assets');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,bundle?packBundle('CAB-dialogue',data,'2022.3'):data);
 const scenes=assets.semanticScenes?.(dir)||[];
 if(scenes.length){
  assert.deepEqual(scripts.read(dir,path.join(dir,'Demo.exe'),'unity-assets'),scenes);
  assert.doesNotThrow(()=>JSON.stringify(scenes));
 }
 return scenes;
}

test('Pixel Crushers follows outgoing links, separates PC menus from NPC routing and visits a cyclic graph once',t=>{
 const [scene]=fixture(t,[
  node(11,3,'名前のない発話',[12,13]),node(7,2,'Original',[5,2],{ja:'[panel=2][em1]進む[/em1]？',Title:'編集メモ'}),
  node(2,1,'町へ行く',[11],{'Menu Text':'Default','Menu Text ja':'[a][position=0]町'}),
  node(0,1,'',[7]),node(13,2,'雨',[],{},{conditionsString:'Rain()'}),
  node(5,1,'海へ行く',[9],{'Menu Text ja':'海'},{conditionsString:'HaveKey()'}),
  node(9,2,'戻る',[7]),node(12,2,'晴れ',[],{},{conditionsString:'Sunny()'}),node(8,2,'未接続のノード'),
 ]);
 assert.deepEqual(scene?.records.filter(isBody).map(r=>r.text),['進む？','海へ行く','戻る','町へ行く','名前のない発話','晴れ','雨']);
 const [intro,,,,unknown]=scene.records.filter(isBody);
 assert.deepEqual([intro.lineId,intro.speakerId,intro.speaker,scriptFields(intro).hiddenName],['1:7','NPC/Haru','？？？',true]);
 assert.deepEqual(intro.window,{id:'2'});
 assert.deepEqual(intro.colors,[{color:'#ff0000',start:0,end:2}]);
 assert.deepEqual(intro.effects.map(e=>[e.type,e.start,e.end]),[['underline',0,2],['bold',0,2]]);
 assert.deepEqual([unknown.kind,unknown.speaker],['unknown',undefined]);
 assert.deepEqual(scene.choices.map(g=>g.after),[intro.index]);
 assert.deepEqual(scene.choices[0].options,[{text:'海',target:'1:5',targetKind:'label',conditional:true,condition:'HaveKey()'},
  {text:'町',target:'1:2',targetKind:'label',selection:0}]);
 assert.equal(scene.records.filter(r=>r.kind==='choice')[1].effects[0].type,'italic');
 assert.deepEqual(scene.records.filter(r=>r.command==='Link').map(r=>r.target),['1:7','1:12','1:13']);
});

test('Ale 1.8.2 keeps each simultaneous channel, script timings and live speaker slots in a UnityFS bundle',t=>{
 const [scene]=fixture(t,[node(0,1,'',[4]),node(4,4,'[var=Who]さん、\\.こんにちは\\,！\\^',[3],{
  AudioVoice1:'v_01|0.8|1.1|0.3',AudioVoice2:'v_02',AudioVoice3:'v_03|0.5',AudioSFX1:'bell',DialogueTypewriterSpeed:'0.8'}),
  node(3,2,'<color=#bbeeff>空</color><br><size=90%><ruby=ほし>星</ruby></size>',[],{AudioVoice2:'haru_03',AudioBGM1:'theme'})],{bundle:true});
 assert.deepEqual(scene?.records.filter(isBody).map(r=>r.text),['さん、こんにちは！','空\n星']);
 const [first,last]=scene.records.filter(isBody);
 assert.deepEqual(first.voiceTracks,[{channel:1,voice:'v_01',volume:0.8,pitch:1.1,delay:0.3},{channel:2,voice:'v_02'},
  {channel:3,voice:'v_03',volume:0.5}]);
 assert.deepEqual([first.voice,first.voiceOwner,last.voice,last.voiceOwner],[undefined,undefined,'haru_03',undefined]);
 assert.deepEqual(first.speakerTemplate,{text:'さん',refs:[{ref:'var=Who',start:0,end:0}]});
 const live=scriptFields(new ScriptLineSync([scene]).observe('夏さん、こんにちは！'));
 assert.equal(live.speaker,'夏さん');
 assert.deepEqual(live.controls,[{type:'pause',at:4,value:'1s'},{type:'pause',at:9,value:'0.3s'},{type:'instant',at:10}]);
 assert.deepEqual(live.effects,[{type:'speed',value:'0.8',unit:'multiplier',start:1,end:10}]);
 assert.deepEqual(scriptFields(last).controls,[{at:1,type:'break'}]);
 assert.deepEqual(last.colors,[{color:'#bbeeff',start:0,end:1}]);
 assert.deepEqual(last.effects,[{type:'size',value:'90%',start:2,end:3}]);
 assert.deepEqual(last.readings,[{start:2,end:3,reading:'ほし'}]);
 assert.deepEqual(last.ruby,[['星','ほし']]);
});

test('Pixel Crushers only accepts explicit Voice clips, keeps hidden subtitles out, and honors force and auto responses',t=>{
 const [scene]=fixture(t,[node(0,2,'',[1]),
  node(1,2,'声が聞こえる',[2],{Sequence:'Voice(original, Lip)','Sequence ja':'AudioWait(Bell); Voice(ja/002, Talk, Idle, listener)'}),
  node(2,1,'静かに',[3],{'Menu Text':'[f]待つ',AudioVoice1:'custom',Sequence:'Audio(SFX);Lua("x;Voice(fake,Talk);")'}),
  node(3,1,'[auto][f]先へ',[4],{Sequence:'Voice(entrytag,Talk)'}),
  node(4,2,'[nosubtitle]隠す',[5],{Sequence:'Voice(v04, Talk)'}),
  node(5,2,'結末',[],{Sequence:'Voice(v05, Talk);Voice([var=key], Talk)'})]);
 assert.deepEqual(scene?.records.filter(isBody).map(r=>r.text),['声が聞こえる','静かに','先へ','結末']);
 const [intro,forced,auto,end]=scene.records.filter(isBody);
 assert.deepEqual(scene.choices.map(c=>c.options.map(o=>o.text)),[['待つ']]);
 assert.deepEqual([intro.voice,intro.voiceOwner,forced.voice,auto.voice,end.voice],['ja/002',undefined,undefined,undefined,undefined]);
 assert.deepEqual(intro.voiceTracks,[{voice:'ja/002',subject:'listener'}]);
 assert.deepEqual(end.voiceTracks,[{voice:'v05'}]);
 assert.equal(scene.records.find(r=>r.voice==='v04').kind,'system');
});

test('Pixel Crushers rejects stripped or foreign objects, dangling links, ambiguous origins and bogus menus',t=>{
 const nodes=[node(0,1,'',[1]),node(1,2,'分岐',[edge(1,3,{priority:1}),2]),node(2,1,'低い'),node(3,1,'高い')];
 const [ok]=fixture(t,nodes,{edit:db=>db.m_EditorClassIdentifier=''});
 assert.equal(ok?.records.find(isBody)?.text,'分岐');
 assert.deepEqual(ok.choices,[]);
 assert.deepEqual(fixture(t,nodes,{stripped:true}),[]);
 assert.deepEqual(fixture(t,nodes,{edit:db=>db.m_EditorClassIdentifier='Other::Custom.DialogueDatabase'}),[]);
 assert.deepEqual(fixture(t,nodes.slice(1)),[]);
 assert.deepEqual(fixture(t,[...nodes,nodes[1]]),[]);
 assert.deepEqual(fixture(t,[node(0,1,'',[edge(4,1),99]),...nodes.slice(1)]),[]);
 assert.deepEqual(fixture(t,nodes,{edit:db=>db.conversations.push(db.conversations[0])}),[]);
});

test('Pixel Crushers tracks cross-conversation destinations and anchors menus to the same path through groups',t=>{
 const cross=edge(7,9,{destinationConversationID:8});
 const other=[{id:8,dialogueEntries:[node(0,1,'',[],{},{conversationID:8}),node(1,2,'未接続',[],{},{conversationID:8}),
  node(9,2,'別の会話',[],{},{conversationID:8})]}];
 const [first,second]=fixture(t,[node(0,1,'',[7]),node(7,2,'場所は？',[5,6]),node(6,1,'町'),
  node(5,1,'海',[3]),node(3,1,'通過用',[8,9],{},{isGroup:1}),node(8,1,'船',[{...cross,originDialogueID:8}]),
  node(9,1,'島')],{other});
 assert.deepEqual(second?.records.filter(isBody).map(r=>r.text),['別の会話']);
 const jump=first.records.find(r=>r.command==='Link');
 assert.deepEqual([jump.target,jump.targetKind,second.records.find(isBody).lineId],['8:9','label','8:9']);
 assert.deepEqual(first.choices.map(g=>first.records[g.after].text),['場所は？','海']);
 assert.equal(first.records.some(r=>r.text==='通過用'),false);
 const [start]=fixture(t,[node(0,1,'',[1,2]),node(1,1,'はい'),node(2,1,'いいえ')]);
 assert.equal(start.choices[0].after,-1);
});

test('Ale TMP controls retain icon, rotation and opacity at visible offsets through nested rich text',t=>{
 const text='<alpha=#66><b>声</b><alpha=#FF><sprite=0><rotate="-10">星</rotate><br><sub>海</sub><sprite name="wink">';
 const [scene]=fixture(t,[node(0,1,'',[1]),node(1,2,text,[],{DialogueTypewriterSpeed:'',AudioVoice1:'v001'})]);
 const row=scene?.records.find(isBody);
 assert.equal(row?.text,'声星\n海');
 assert.deepEqual(row.effects.map(e=>[e.type,e.value,e.start,e.end]),[['bold','true',0,1],['alpha','#66',0,1],
  ['rotate','-10',1,2],['sub','true',3,4],['alpha','#FF',1,4]]);
 assert.deepEqual(scriptFields(row).controls,[{type:'sprite',at:1,index:0},{type:'break',at:2},{type:'sprite',at:4,name:'wink'}]);
});
