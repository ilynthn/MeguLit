// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const scripts=require('../services/script-model.cjs');
const assets=require('../services/original-engines/unity-assets.cjs');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');
const {ptr,ref,serialized}=require('./helpers/unity-semantic-assets.cjs');
const types=[
 [114,{actions:[ptr],actionListType:'int',isSkippable:'int',source:'int',assetFile:ptr}],
 [114,{messageText:'string',lineID:'int',isEnabled:'int',isBackground:'int',speaker:ptr,isPlayer:'int',
  playerID:'int',parameterID:'int',messageParameterID:'int',constantID:'int',
  endings:[{resultAction:'int',skipAction:'int',skipActionActual:ptr}]}],
 [114,{speechLabel:'string',m_GameObject:ptr}],[1,{m_Name:'string'}],[83,{m_Name:'string'}],
 [114,{lines:[{lineID:'int',text:'string',owner:'string',textType:'int',isPlayer:'int',customAudioClip:ptr}],
  referenceSpeechFiles:'int',separateLines:'int'}],
 [114,{conversation:ptr,parameterID:'int',overrideOptions:'int'}],
 [114,{interactionSource:'int',options:[{ID:'int',isOn:'int',label:'string',dialogueOption:ptr,assetFile:ptr}]}],
 [49,{m_Name:'string',m_Script:'string'}],
 [114,{newStory:'int',knot:'string',actors:[ptr],markers:[ptr],sounds:[ptr],cameras:[ptr],objects:[ptr]}],
 [114,{mainStory:ptr,varID:'int',inkChoiceMenu:ptr}],
 [114,{actions:[ptr],messageText:'string'}],
];
const list=(id,ids,extra={})=>[id,0,{actions:ids.map(n=>ref(n)),actionListType:0,isSkippable:1,source:0,assetFile:ref(0),...extra}];
const say=(id,messageText,extra={})=>[id,1,{messageText,lineID:id,isEnabled:1,isBackground:0,speaker:ref(0),isPlayer:0,
 playerID:-1,parameterID:-1,messageParameterID:-1,constantID:0,endings:[],...extra}];
const people=[[12,2,{speechLabel:'？？？',m_GameObject:ref(13)}],[13,3,{m_Name:'Haru'}],[14,4,{m_Name:'haru_04'}]];
const manager=(lines,extra={})=>[15,5,{lines,referenceSpeechFiles:0,separateLines:0,...extra}];
const audio=(lineID,text,extra={})=>({lineID,text,owner:'Haru',textType:0,isPlayer:0,customAudioClip:ref(14),...extra});
const select=(id,extra={})=>[id,6,{conversation:ref(91),parameterID:-1,overrideOptions:0,...extra}];
const option=(ID,label,dialogueOption,extra={})=>({ID,label,dialogueOption,isOn:1,assetFile:ref(0),...extra});
function fixture(t,objects,options){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ac-events-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'Demo.exe'),dir=path.join(root,'Demo_Data');
 fs.mkdirSync(dir);
 fs.writeFileSync(path.join(dir,'level0'),serialized(types,objects,options));
 return {root,exe};
}
function read({root,exe}){
 const id=scripts.backend(exe,'adventurecreator');
 return id?scripts.read(root,exe,id):null;
}

test('AC ActionList follows ordered PPtrs and single Skip/Stop exits, preserving typed speech, substitutions and direct voices',t=>{
 const raw='<color=#dd3322><b><ruby=はな>花</ruby></b></color>[wait][var:7]と[wait:1.5]<size=23>星</size>[expression:Happy]';
 const edge=(resultAction,id)=>[{resultAction,skipAction:0,skipActionActual:ref(id)}];
 // Skip jumps over 3, even though 4 is stored before its caller.
 const game=fixture(t,[
  say(4,raw,{speaker:ref(12),isBackground:1,endings:edge(1,0)}),...people,
  say(5,'停止後の文。'),list(1,[2,9,3,4,5]),say(3,'飛び越えた文。'),say(7,'リスト外の文章。'),
  say(9,'春の夜。',{endings:edge(2,4)}),say(2,'無効。',{isEnabled:0}),manager([audio(4,raw)])]);
 const scenes=read(game);
 assert.deepEqual(scenes?.[0].records.map(r=>r.text),['春の夜。','？？？','花と星']);
 const [intro,,line]=scenes[0].records,fields=scriptFields(line);
 assert.equal(intro.kind,'narration');
 assert.deepEqual([fields.kind,fields.speakerId,fields.speaker,fields.hiddenName,fields.voice,fields.voiceOwner,fields.mode],
  ['dialogue','Haru','？？？',true,'haru_04','Haru','background']);
 assert.deepEqual(fields.readings,[{start:0,end:1,reading:'はな'}]);
 assert.deepEqual(fields.colors,[{start:0,end:1,color:'#dd3322'}]);
 assert.deepEqual(fields.effects.map(e=>[e.type,e.start,e.end]),[['bold',0,1],['size',2,3]]);
 assert.deepEqual(fields.controls,[{type:'wait',at:1,beforeRef:true},{type:'pause',value:'1.5',at:2},{type:'expression',value:'Happy',at:3}]);
 assert.deepEqual(fields.refs,[{ref:'var:7',start:1,end:1}]);
 assert.equal(new ScriptLineSync(scenes).observe('花子と星').text,'花子と星');
});

test('AC Conversation respects InteractionSource, external references, runtime visibility and option overrides',t=>{
 const scenes=read(fixture(t,[list(1,[2,3,4]),say(2,'選んで。'),select(3),select(4,{overrideOptions:1}),
  [91,7,{interactionSource:1,options:[
   option(5,'東へ',ref(20),{assetFile:ref(21)}),option(7,'西へ',ref(21),{assetFile:ref(20),isOn:0}),
   option(8,'[localvar:2]へ',ref(20),{assetFile:ref(21,3)})]}],
  list(20,[22]),say(22,'西の道。'),list(21,[23]),say(23,'東の道。'),
  list(24,[25],{source:1,assetFile:ref(21)}),say(25,'使わない。')]));
 assert.deepEqual(scenes?.map(m=>m.records[0]?.text),['選んで。','西の道。','東の道。']);
 const [group,overridden]=scenes[0].choices;
 assert.equal(group.after,0);
 assert.deepEqual(group.options.map(o=>[o.text,o.target,o.targetKind]),[
  ['東へ',scenes[2].name,'label'],['西へ',scenes[1].name,'label'],['へ',undefined,undefined]]);
 assert.equal(group.options[1].conditional,true);
 assert.deepEqual(group.options[2].refs,[{ref:'localvar:2',start:0,end:0}]);
 assert.ok(overridden.options.every(o=>!o.target));
});

test('AC keeps ambiguous voices, dynamic players, parameter text and non-speech data out of literal fields',t=>{
 const sentences=['最初。','次。','三番。','最後。'];
 const scenes=read(fixture(t,[list(1,[2,3,4,5,6,7,8]),...people,
  ...sentences.map((s,i)=>say(i+2,s,{speaker:ref(12)})),
  say(6,'入力前。',{speaker:ref(12),messageParameterID:2}),say(7,'誰だ。',{isPlayer:1,speaker:ref(12)}),
  say(8,'朝。\n夜。',{speaker:ref(12,2)}),
  manager([audio(2,sentences[0]),audio(2,sentences[0]),audio(3,sentences[1],{owner:'Natsu'}),
   audio(4,'変更前。'),audio(5,sentences[3],{textType:2})],{separateLines:1})]));
 const rows=scenes?.[0].records.filter(r=>r.kind!=='speaker-name');
 assert.deepEqual(rows?.map(r=>r.text),[...sentences,'','誰だ。','朝。','夜。']);
 assert.ok(rows.every(r=>!r.voice));
 assert.deepEqual(rows[4].refs,[{ref:'param:2',start:0,end:0}]);
 assert.equal(rows[4].kind,'template');
 assert.ok(rows.slice(5).every(r=>r.kind==='dialogue'&&!r.speaker&&!r.speakerId));
});

const run=[30,9,{newStory:1,knot:'Start',actors:[ref(12)],markers:[],sounds:[ref(14)],cameras:[],objects:[]}];
const controller=[31,10,{mainStory:ref(32),varID:0,inkChoiceMenu:ref(0)}];
const inkJSON=JSON.stringify({inkVersion:21,root:[{Start:[
 '^Haru: 最初: です。','#','^lineID = 45','/#','#','^BG','/#','\n',
 '^Haru: 次です。',{'#':'audio = old_02'},'\n','^夜だった。','\n',
 'ev','str','^Player: 森へ','/str','/ev',{'*':'Forest',flg:4},'done',null],
 Forest:['^Haru: 森だ。',{'#':'lineID = 46'},'\n','done',null],Unused:['^参照されない。','\n',null]}]});
const story=[32,8,{m_Name:'MainStory',m_Script:inkJSON}];

test('AC-Ink-Integration uses mainStory, the current knot and explicit actors. Ordinary Ink keeps colons and tags private',t=>{
 const scenes=read(fixture(t,[list(1,[30]),...people,run,controller,story,manager([audio(45,'最初: です。'),audio(46,'森だ。')])]));
 assert.deepEqual(scenes?.map(m=>m.records.map(r=>r.text)),[['？？？','最初: です。','？？？','次です。','夜だった。','森へ'],['？？？','森だ。']]);
 const [,a,,b,c]=scenes[0].records;
 assert.deepEqual([a.speakerId,a.voice,a.voiceOwner,a.mode],['Haru','haru_04','Haru','background']);
 assert.equal(b.voice,undefined);
 assert.equal(b.mode,undefined);
 assert.equal(c.kind,'narration');
 assert.equal(scenes[1].records[1].voice,'haru_04');
 assert.deepEqual(scenes[0].choices[0].options,[{text:'森へ',target:'Forest',targetKind:'label'}]);
 assert.equal(scenes[0].choices[0].after,c.index);
 const ink=require('../services/original-engines/ink-rows.cjs');
 const plain=ink.parse(inkJSON,'Main.json');
 assert.deepEqual(plain[0].records.map(r=>r.text),['Haru: 最初: です。','Haru: 次です。','夜だった。','Player: 森へ']);
 assert.ok(plain[0].records.every(r=>!r.speaker&&!r.voice));
});

test('AC TypeTree requires an executable action list, a local story and a unique controller, scoped to the selected player',t=>{
 const chosen=fixture(t,[list(1,[30]),...people,run,controller,story]);
 fs.mkdirSync(path.join(chosen.root,'Other_Data'));
 fs.writeFileSync(path.join(chosen.root,'Other_Data','level0'),serialized(types,[list(2,[33]),say(33,'他の作品。')]));
 assert.deepEqual(read(chosen)?.map(m=>m.records[0].text),['？？？','？？？']);
 const valid=[list(1,[30]),...people,run,controller,story];
 for(const game of [
  fixture(t,valid,{stripped:true}),fixture(t,[run,controller,story,...people]),
  fixture(t,[[1,11,{actions:[ref(2)],messageText:'誤認。'}],say(2,'孤立。'),story]),
  fixture(t,[list(1,[30]),run,story,[31,10,{...controller[2],mainStory:ref(32,1)}]]),
  fixture(t,[...valid,[33,10,controller[2]]]),fixture(t,[...valid,story]),
  fixture(t,[list(1,[30]),controller,story,[30,9,{...run[2],knot:'Missing'}]]),
 ])assert.deepEqual(assets.semanticScenes(game.root),[]);
});

test('AC Ink follows non-text redirects and fallback edges without inventing a visible arrow, speaker or audio',t=>{
 const json=JSON.stringify({inkVersion:21,root:[{'->':'Init'},'done',{
  Init:['^初め。','\n',{'*':'Next',flg:8},'done',null],
  Next:['^Haru: 春。',{'#':'lineID = 45'},'\n','done',null],Unused:['^別の章。','\n',null]}]});
 const calls=[[30,9,{...run[2],knot:''}],[33,9,{...run[2],knot:'Init',actors:[]}]];
 const scenes=read(fixture(t,[list(1,[30,33]),...calls,controller,...people,
  [32,8,{...story[2],m_Script:json}],manager([audio(45,'春。')])]));
 assert.deepEqual(scenes?.map(m=>m.records.map(r=>r.text)),[['初め。'],['春。']]);
 const [row]=scenes[1].records;
 assert.equal(row.speakerRef,'Haru');
 assert.ok(!row.speaker&&!row.voice&&!row.speakerId);
 assert.ok(scenes.every(m=>!m.choices.length));
 const reader=require('../services/original-engines/adventure-creator-rows.cjs');
 const source='=== Intro ===\nHaru: 花。 #audio = previous\n* [森へ]#visible Forest\n* ->\n夜だった。';
 const [model]=reader.story(source,'Example.ink',new Map([['Haru',{kind:'dialogue',speakerId:'Haru'}]]));
 assert.deepEqual(model.records.map(r=>r.text),['花。','森へ','夜だった。']);
 assert.equal(model.records[0].voice,undefined);
});

test('AC dynamic speech references, non-direct manager modes and external clips cannot inherit previous assignments',t=>{
 const raw='注文は[localvar:0]と[var:[param:8]]。';
 const sample=extra=>read(fixture(t,[list(1,[2,3,4,5,6]),...people,say(2,raw,{speaker:ref(12)}),
  say(3,'役。',{speaker:ref(12),parameterID:3}),say(4,'外部。',{speaker:ref(12)}),say(5,'空。',{speaker:ref(12)}),
  say(6,'[token:9]'),manager([audio(2,raw),audio(3,'役。'),audio(4,'外部。',{customAudioClip:ref(14,1)}),
   audio(5,'空。',{customAudioClip:ref(13)})],extra)]));
 const scenes=sample({referenceSpeechFiles:1});
 assert.deepEqual(scenes?.[0].records.filter(r=>r.kind!=='speaker-name').map(r=>r.text),['注文はと。','役。','外部。','空。','']);
 assert.ok(scenes[0].records.every(r=>!r.voice));
 const rows=sample({})[0].records.filter(r=>r.kind!=='speaker-name');
 assert.deepEqual(rows.map(r=>r.voice),['haru_04',undefined,undefined,undefined,undefined]);
 assert.deepEqual(rows[0].refs,[{ref:'localvar:0',start:3,end:3},{ref:'var:[param:8]',start:4,end:4}]);
 assert.equal(rows[1].speaker,undefined);
 assert.equal(rows[1].speakerRef,'param:3');
 assert.equal(rows[4].kind,'template');
});
