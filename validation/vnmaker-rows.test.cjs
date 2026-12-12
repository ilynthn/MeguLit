// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures-bundled.cjs');
const {engines:{vnmaker:reader}}=require('../services/original-engines/webbundle.cjs');
const {read,backend}=require('../services/script-model.cjs');
const {isBody,scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');

const command=(id,params={},indent=0)=>({id,params,indent});
const say=(message,params={})=>command('gs.ShowMessage',{partial:0,characterId:0,message,...params});
const record=(id,category,data,extra={})=>({id,type:'data_record',category,isFolder:false,data,...extra});
function project(commands,others={},strings={},exported=false) {
  const docs={start:{type:'vn.scene',commands,localizableStrings:strings},...others};
  docs.SUMMARIES=Object.fromEntries(Object.entries(docs).map(([id,{type}])=>[id,{items:{type}}]));
  return Object.fromEntries(Object.entries(docs).map(([uid,items])=>{
    const raw=JSON.stringify({uid,items});
    return exported?['data/'+uid+'.json.js',"GS.dataCache['"+uid+"'] = "+raw+';']:['data/'+uid+'.json',raw];
  }));
}
function game(t,files) {
  const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'vnm-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  F.writeTree(dir,files);
  return dir;
}
const models=dir=>reader.semanticScenes?.(dir,null,{fields:true})||[];
function offline(dir) {
  const exe=path.join(dir,'game.exe'),id=backend(exe,'vnmaker');
  return id?read(dir,exe,id):null;
}

test('VNM follows localizable links and actor records in the same project, including a missing link and a hidden name',t=>{
  const files=project([
    say({lcId:'line',defaultText:'古い本文'},{characterId:'hero',voice:{name:'a-01.ogg'}}),
    say({lcId:'absent',defaultText:'静かな道'}),
    say({lcId:'empty',defaultText:'削除した台詞'}),
    say('声だけ',{characterId:'missing'}),command('gs.ShowText',{text:'章選択'})
  ],{hero:record('hero','characters',{name:{lcId:'n',defaultText:'非表示の名前'}},
    {name:'管理用',localizableStrings:{n:{t:'？？？'}}})},{line:{t:'誰だろう'},empty:{t:''}},true);
  const dir=game(t,{'package.nw':F.zip(files)});
  const scenes=offline(dir);
  assert.equal(scenes?.length,1);
  const rows=scenes[0].records;
  assert.deepEqual(rows.filter(isBody).map(r=>r.text),['誰だろう','静かな道','声だけ']);
  const [one,two,three,label]=rows.map(r=>scriptFields(r));
  assert.deepEqual([one.kind,one.speaker,one.speakerId,one.hiddenName,one.voice,one.voiceOwner],
    ['dialogue','？？？','hero',true,'a-01.ogg','hero']);
  assert.deepEqual([two.kind,two.voice,three.speaker,three.speakerId,label.kind],['narration','unknown','unknown','missing','ui']);
  assert.deepEqual(reader.semanticSources(dir,null,{fields:true}),[path.join(dir,'package.nw')]);
  assert.deepEqual(reader.semanticScenes(dir),[]);
  assert.deepEqual(reader.semanticScenes(dir,null,{fields:true,live:true}),[]);
  assert.deepEqual(reader.sources(dir),[]);
});

test('VNM applies unlocked settings, scopes custom rectangles and separates NVL pages from ADV clears',t=>{
  const box=(x,w)=>({x,y:17,size:{width:w,height:124}});
  const dir=game(t,project([
    command('gs.CreateMessageArea',{number:3,box:box(20,640)}),
    command('gs.SetTargetMessage',{type:1,number:3,id:'unused'}),
    command('gs.MessageSettings',{backlog:0,waitAtEnd:1,autoErase:0,size:36,color:{red:8,green:31,blue:255},bold:1}),
    command('gs.MessageSettings',{backlog:1,size:12,italic:1,fieldFlags:{backlog:1,size:3,italic:0}}),
    say('窓の中'),command('gs.ClearMessage'),
    command('gs.SetMessageArea',{number:3,box:box(5,120)}),say('移動後{WE:N}'),
    command('vn.ShowMessageNVL',{characterId:0,message:'別の頁'}),command('vn.ClosePageNVL'),
    command('gs.SetTargetMessage',{type:0,id:'banner',number:3}),say('見出しの窓'),
    command('gs.MessageSettings',{size:48}),command('gs.Label',{name:'merge'}),say('合流後')
  ]));
  const rows=models(dir).flatMap(s=>s.records.map(r=>scriptFields(r)));
  assert.equal(rows.length,5);
  const [a,b,c,d,e]=rows;
  assert.deepEqual(a.window,{type:'custom',id:3,x:20,y:17,w:640,h:124});
  assert.deepEqual([a.size,a.backlog,a.pageControl,a.read],[36,false,'append','unknown']);
  assert.deepEqual(a.colors,[{start:0,end:3,color:'#081fff'}]);
  assert.deepEqual(a.effects.map(r=>r.type),['bold','italic']);
  assert.deepEqual(a.controls,[{at:3,type:'wait'},{at:3,type:'clear'}]);
  assert.deepEqual([b.window.x,b.window.w,b.controls[0].type],[5,120,'noWait']);
  assert.deepEqual([c.window,c.size,c.controls],[{type:'nvl'},'unknown',[{at:3,type:'page'}]]);
  assert.deepEqual([d.window,d.size,e.window,e.size],[{type:'adv',id:'banner'},'unknown',{type:'adv'},'unknown']);
});

test('VNM keeps the actual observation aligned with script ruby, palette, effects, text variables and waits',t=>{
  const dir=game(t,project([
    command('gs.MessageSettings',{useCharacterColor:1,backlog:1}),
    say('🌺{W:A}{GT:4}{Y:B}{RT:春/はる/2}{Y:N}{C:6}{SZ:28}空\n青{W:30}{SP:2}',{characterId:'c'}),
  ],{c:record('c','characters',{name:{defaultText:'春'},textColor:{red:255,green:0,blue:127}})}));
  const scenes=models(dir);
  assert.equal(scenes.length,1);
  const row=scenes[0].records[0];
  assert.deepEqual([row.text,row.backlog,row.ruby,row.refs[0].ref],['🌺春空\n青',true,[['春','はる']],'GT:4']);
  assert.deepEqual(row.colors,[{start:0,end:3,color:'#ff007f'}]);
  assert.deepEqual(row.effects.map(e=>[e.type,e.start,e.end]),[['bold',2,3],['palette',3,6],['size',3,6]]);
  const sync=new ScriptLineSync(scenes);
  const observed=scriptFields(sync.observe('🌺美雪春空\n青'));
  assert.equal(observed.refs[0].value,'美雪');
  assert.deepEqual(observed.readings,[{start:4,end:5,reading:'はる'}]);
  assert.deepEqual(observed.controls.map(x=>[x.type,x.at]),[['wait',2],['break',6],['pause',8],['sound',8]]);
  assert.deepEqual([observed.controls[2].ms,observed.voice],[30,'unknown']);
});

test('VNM ShowChoices activates only its queued options, selecting label/event/switch/scene by action type',t=>{
  const menu=(text,action,p={})=>command('vn.Choice',{text,action,enabled:1,...p});
  const dir=game(t,project([
    say('どれにする？'),menu('前へ',{type:0,label:'abc',scene:{uid:'stale'}}),
    menu('調べる',{type:1,label:'abc',commonEventId:'event'}),
    menu('切り替える',{type:2,switch:{scope:1,index:0},scene:{uid:'stale'}},{enabled:0}),
    menu('移動する',{type:3,label:'abc',scene:{uid:'next'}},{positionType:1,box:{x:8,y:4,size:{width:80,height:90}}}),
    menu('変数を使う',{type:0,label:'null'}),
    command('vn.ShowChoices'),command('gs.Label',{name:'abc'}),
    menu('未表示',{type:0,label:'abc'})
  ],{event:record('event','commonEvents',{commands:[
    say('見つかった'),command('gs.CallCommonEvent',{commonEventId:'event'})]}),
    dormant:record('dormant','commonEvents',{commands:[say('未使用')]})}));
  const scenes=models(dir);
  assert.equal(scenes.length,2);
  const [s,e]=scenes,[group]=s.choices;
  assert.deepEqual([s.records.length,group.after,e.records[0].text],[6,0,'見つかった']);
  assert.deepEqual(group.options.map(x=>x.target),['abc','event',undefined,'next',undefined]);
  assert.deepEqual(group.options.map(x=>x.targetKind),['label','label',undefined,'label',undefined]);
  assert.equal(group.options[2].enabledWhen,false);
  assert.deepEqual(JSON.parse(group.options[2].setExpression),{switch:{scope:1,index:0},value:true});
  assert.deepEqual(s.records[4].window,{type:'custom',x:8,y:4,w:80,h:90});
});

test('VNM isolates project roots, rejects executable tails, wrong cache keys, editors and unlisted files',t=>{
  const data=project([say('台詞',{characterId:'hero'})],{
    bad:{type:'vn.scene',commands:[say('壊れた行')]},
    wrong:{type:'vn.scene',commands:[say('違う識別子')]},
    editor:{type:'event_command',commands:[say('実行不可')]}
  },{},true);
  data['data/bad.json.js']+="\nthrow new Error('must never run');";
  data['data/wrong.json.js']=data['data/wrong.json.js'].replace("['wrong']","['another']");
  data['data/unlisted.json.js']=data['data/wrong.json.js'].replaceAll('wrong','unlisted').replace('another','unlisted');
  data['other/data/hero.json.js']="GS.dataCache['hero'] = "+JSON.stringify({uid:'hero',items:record('hero','characters',{name:'別の作品'})});
  const dir=game(t,data),rows=models(dir).flatMap(s=>s.records);
  assert.deepEqual(rows.map(r=>[r.text,r.speaker]),[['台詞',undefined]]);
});

test('VNM offline cache tracks the separate actor record while the older MZ reader keeps its scene and source set',t=>{
  const actor=name=>record('hero','characters',{name:{defaultText:name}});
  const make=name=>project([say('窓辺',{characterId:'hero'})],{hero:actor(name)});
  const packed={'package.nw':F.zip(F.vnmaker('ja'))};
  const dir=game(t,{...packed,...make('？？？')});
  const readName=()=>offline(dir)?.[0].records.find(isBody)?.speaker;
  assert.equal(readName(),'？？？');
  const live=reader.semanticScenes(dir),files=reader.semanticSources(dir);
  assert.ok(live.some(s=>s.records.some(r=>r.text.includes(F.T.ja[0]))));
  F.writeTree(dir,make('冬'));
  assert.equal(readName(),'冬');
  assert.deepEqual(reader.semanticScenes(dir),live);
  assert.deepEqual(reader.semanticSources(dir),files);
  const legacy=game(t,packed);
  assert.deepEqual(models(legacy),reader.semanticScenes(legacy));
});

test('reference styles in VNM move a character RGB color to its resolved text without changing the next palette',t=>{
  const scenes=models(game(t,project([
    command('gs.MessageSettings',{useCharacterColor:1}),
    say('{GT:4}{C:3}が来た。',{characterId:'c'}),
  ],{c:record('c','characters',{name:{defaultText:'夏'},textColor:{red:255,green:0,blue:127}})})));
  assert.equal(scenes.length,1);
  const sync=new ScriptLineSync(scenes);
  const f=scriptFields(sync.observe('鈴木が来た。'));
  assert.deepEqual(f.colors,[{start:0,end:2,color:'#ff007f'}]);
  assert.deepEqual(f.effects,[{type:'palette',value:'3',start:2,end:6}]);
});
