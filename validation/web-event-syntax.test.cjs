// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {engines}=require('../services/original-engines/webbundle.cjs');
const {isBody,scriptFields}=require('../core/script-line-sync.cjs');
const F=require('./helpers/engine-fixtures-bundled.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'web-events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 F.writeTree(dir,files);return dir;
}
const read=(id,dir)=>engines[id].semanticScenes?.(dir);

test('Ink compiled evaluation strings, tags and helper containers stay out of dialogue while choices resolve paths',t=>{
 const doc={inkVersion:21,root:[
  ['ev','^設定値','/ev','#','^背景.png','/#','^風','<>','\n','^の音。','\n',
   'ev','str',{'f()':'.^.s'},'/str','str','^へ','/str','/ev',{'*':'.^.c',flg:22},
   'ev','str','^帰る','/str',{'VAR?':'flag'},'/ev',{'*':'home',flg:21},
   {'*':'fallback',flg:8},'done',{s:['^海',null],c:[{'f()':'0.s'},'^だった。','\n',null]}],
  'done',{home:['^家に着いた。','\n',null]}],listDefs:{ui:{'設定画面':1}}};
 const dir=game(t,{'story.ink.json':JSON.stringify(doc)});
 const scenes=read('ink',dir)||[],rows=scenes.flatMap(m=>m.records);
 assert.deepEqual(rows.map(r=>r.text),['風の音。','海へ','帰る','海だった。','家に着いた。']);
 assert.deepEqual(scenes[0].choices[0].options.map(o=>[o.target,o.targetKind,o.conditional]),[['0.c','label',undefined],['home','label',true]]);
 assert.equal(scenes[0].choices[0].after,0);
 assert.equal(rows[0].kind,'unknown');
 assert.equal(isBody(rows[0]),true);
});
test('Ink source keeps knots, visible choice text, static diverts and substitution ranges distinct',t=>{
 const dir=game(t,{'chapter.ink':[
  'VAR who = "設定値"','=== hall ===','夜が<>','<>明けた。 # location:school',
  '* {canGo} [海へ] -> beach','+ [戻る] -> home','=== beach ===','おはよう、{who}。','-> END',
  '=== home ===','家にいた。','-> END',
 ].join('\n')});
 const models=read('ink',dir)||[];
 assert.deepEqual(models.map(m=>m.records.map(r=>r.text)),[['夜が明けた。','海へ','戻る'],['おはよう、。'],['家にいた。']]);
 assert.deepEqual(models[0].choices[0].options.map(o=>[o.target,o.conditional]),[['beach',true],['home',undefined]]);
 assert.deepEqual(models[1].records[0].refs,[{start:5,end:5,ref:'who'}]);
 assert.deepEqual(engines.ink.scenes(dir),[]);
});
test('Ink temporary-return helpers supply both choice and branch text without emitting labels or tags',t=>{
 const choice=(i,word,condition)=>['ev',{'^->':'0.'+i+'.$r1'},{'temp=':'$r'},'str',{'->':'.^.s'},[{'#n':'$r1'}],'/str',
  'str','^へ','/str',...condition,'/ev',{'*':'0.c-'+i,flg:23},
  {s:['^'+word,'#','^効果','/#',{'->':'$r',var:true},null]}];
 const branch=i=>['ev',{'^->':'0.c-'+i+'.$r2'},'/ev',{'temp=':'$r'},{'->':'0.'+i+'.s'},[{'#n':'$r2'}],'^に着いた。','\n','done',null];
 const doc={inkVersion:21,root:[[choice(0,'不可',[false,true,'&&']),choice(1,'海',[true,false,'||']),choice(2,'家',[{'VAR?':'flag'}]),
  {'c-0':branch(0),'c-1':branch(1),'c-2':branch(2)}],'done',null]};
 const dir=game(t,{'script.json':JSON.stringify(doc)});
 const models=read('ink',dir)||[];
 assert.deepEqual(models.map(m=>m.records.map(r=>r.text)),[['海へ','家へ'],['海に着いた。'],['家に着いた。']]);
 assert.deepEqual(models[0].choices[0].options.map(o=>[o.target,o.conditional]),[['0.c-1',true],['0.c-2',true]]);
});
test('Ink direct substitution retains an offset but computed values and generic strings are not bindings',t=>{
 const doc={inkVersion:21,root:['^朝、','ev',{'VAR?':'name'},'out','/ev','^が来た。','\n',
  '^日数','ev',{'VAR?':'day'},1,'+','out','/ev','^日。','\n',null]};
 const dir=game(t,{'main.ink.json':JSON.stringify(doc),'notes.ink':'これは単なるメモです。'});
 const models=read('ink',dir)||[];
 assert.equal(models.length,1);
 assert.deepEqual(models[0].records[0].refs,[{start:2,end:2,ref:'name'}]);
 assert.equal(models[0].records[1].refs,undefined);
});

test('Bitsy distinguishes sprite dialogue links from DLG definitions and interprets effects, references and pages',t=>{
 const source=['朝の物語','','SPR a','00000000','NAME 格納名','DLG greeting','','DLG greeting','"""',
  '{clr 2}赤{/clr}{br}{shk}雪{/shk}{say "だよ"}{pg}また{say player}。{blip "chime"}',
  '"""','NAME 辞書の識別名','','DLG other','{wvy}雨{wvy}{rbw}虹{/rbw}。','','VAR player','設定値',''].join('\n');
 const dir=game(t,{'game.html':'<script>const a="不使用"</script><script type="text/bitsyGameData" id="exportedGameData">\n'+source+'</script>'});
 const models=read('bitsy',dir)||[],rows=models.flatMap(m=>m.records);
 assert.deepEqual(rows.filter(isBody).map(r=>r.text),['赤\n雪だよまた。','雨虹。']);
 assert.equal(rows[0].kind,'title');
 const [first,other]=rows.filter(isBody);
 assert.equal(first.speakerId,'a');
 assert.equal(first.speaker,undefined);
 assert.equal(first.voice,undefined);
 assert.deepEqual(first.effects,[{type:'palette',value:'2',start:0,end:1},{type:'shake',value:'true',start:2,end:3}]);
 assert.deepEqual(first.refs,[{ref:'player',start:7,end:7}]);
 assert.deepEqual(first.controls,[{type:'page',at:5}]);
 assert.deepEqual(other.effects.map(e=>e.type),['wave','rainbow']);
 assert.equal(scriptFields(first).speaker,'unknown');
});
test('Bitsy plain exports do not feed code expressions or object metadata into the body',t=>{
 const dir=game(t,{'game.bitsy':'物語\n\nDLG a\n{item "りんご"}星{say "空"}。\nNAME 台本名\n\n'});
 assert.deepEqual(read('bitsy',dir)?.flatMap(m=>m.records.filter(isBody).map(r=>r.text)),['星空。']);
 assert.deepEqual(engines.bitsy.scenes(dir),[]);
});
test('Bitsy state lists and conditional dialogue are alternative lines rather than player choices',t=>{
 const source=['朝','','DLG day','"""','{cycle','  - こんにちは。','  - {shk}おはよう{/shk}。','}','"""','',
  'DLG door','"""','{','  - {item "かぎ"} > 0 ?','    開いた。','  - else ?','    {pg}{say name}さん。','}','"""',''].join('\n');
 const dir=game(t,{'game.bitsy':source});
 const models=read('bitsy',dir)||[],rows=models.flatMap(m=>m.records.filter(isBody));
 assert.deepEqual(rows.map(r=>r.text),['こんにちは。','おはよう。','開いた。','さん。']);
 assert.deepEqual(models.flatMap(m=>m.choices),[]);
 assert.equal(rows[1].effects[0].type,'shake');
 assert.equal(rows[2].condition,'{item "かぎ"} > 0');
 assert.deepEqual(rows[3].controls,[{type:'page',at:0,beforeRef:true}]);
 assert.ok(rows.every(r=>r.conditional));
});

const event=(command,args={},children)=>({command,args,children});
const scene=id=>event('EVENT_SWITCH_SCENE',{sceneId:id});
test('GB Studio dialogue pages, layout and menu results follow event scripts and direct variable checks only',t=>{
 const script=[
  event('EVENT_TEXT',{text:['!S2!雨。','%D2$L0$個。'],position:'top',textX:2,textY:1,clearPrevious:true,closeWhen:'key',avatarId:'avatar'}),
  event('EVENT_CHOICE',{variable:'L0',trueText:'行く',falseText:'待つ'}),
  event('EVENT_IF',{condition:{type:'variable',value:'L0'}},{true:[scene('outside')],false:[scene('room')]}),
  event('EVENT_MENU',{variable:'L1',items:2,option1:'山',option2:'戻る',option3:'不使用',cancelOnLastOption:true}),
  event('EVENT_SWITCH',{variable:'L1',choices:2,value0:{type:'number',value:1},value1:{type:'number',value:0}},{true0:[scene('hill')],true1:[scene('home')]}),
  event('EVENT_TEXT',{text:'無効な文章',__comment:true}),event('EVENT_WAIT',{text:'待機設定'}),
 ];
 const doc={scenes:[{name:'名称',actors:[{name:'編集用の名前',script}]}],metadata:{script:[event('EVENT_TEXT',{text:'背景'})]}};
 const dir=game(t,{'project.gbsproj':JSON.stringify(doc)});
 const [m]=read('gbstudio',dir)||[];
 assert.deepEqual(m?.records.map(r=>r.text),['雨。','個。','行く','待つ','山','戻る']);
 assert.equal(m.records[0].speaker,undefined);
 assert.equal(m.records[0].voice,undefined);
 assert.equal(m.records[1].page,true);
 assert.deepEqual(m.records[1].refs,[{start:0,end:0,ref:'L0',format:'%D2'}]);
 assert.deepEqual(m.records[0].window,{position:'top',textX:2,textY:1});
 assert.deepEqual(m.records[0].controls.map(c=>c.type),['clear','speed','wait']);
 assert.deepEqual(m.choices.map(c=>c.options.map(o=>[o.selection,o.target])),[[[1,'outside'],[0,'room']],[[1,'hill'],[0,'home']]]);
 assert.ok(m.choices.every(c=>c.after===1));
});
test('GB Studio split resources keep actor scripts scoped and do not infer menu targets from other variables',t=>{
 const resource={_resourceType:'actor',id:'actor',script:[event('EVENT_TEXT',{text:'あさ。'}),
  event('EVENT_CHOICE',{variable:'V1',trueText:'はい',falseText:'いいえ'}),
  event('EVENT_IF',{condition:{type:'variable',value:'V2'}},{true:[scene('unrelated')],false:[event('EVENT_TEXT',{text:'夜だ。'})]})]};
 const dir=game(t,{'project.gbsproj':'{}','project/scenes/room/actors/s.gbsres':JSON.stringify(resource)});
 const [m]=read('gbstudio',dir)||[];
 assert.deepEqual(m?.records.map(r=>r.text),['あさ。','はい','いいえ','夜だ。']);
 assert.ok(m.choices[0].options.every(o=>o.target==null));
 assert.equal(engines.gbstudio.semanticSources(dir).length,2);
 assert.deepEqual(engines.gbstudio.sources(dir).map(f=>path.basename(f)),['project.gbsproj']);
});
test('GB Studio keeps controls before dynamic names and excludes inactive switch arms and pure templates from body',t=>{
 const script=[event('EVENT_TEXT',{text:['!S2!$V1$さん。','$V2$']}),
  event('EVENT_SWITCH',{variable:'V1',choices:1,__disableElse:true},{true0:[event('EVENT_TEXT',{text:'はい。'})],
   true1:[event('EVENT_TEXT',{text:'無効。'})],false:[event('EVENT_TEXT',{text:'他。'})]})];
 const dir=game(t,{'project.gbsproj':JSON.stringify({scenes:[{script}]})});
 const rows=read('gbstudio',dir)?.[0]?.records||[];
 assert.deepEqual(rows.filter(isBody).map(r=>r.text),['さん。','はい。']);
 assert.equal(rows[0].controls[0].beforeRef,true);
 assert.equal(rows[1].kind,'template');
 assert.deepEqual(rows[1].refs,[{start:0,end:0,ref:'V2'}]);
 assert.equal(rows[2].conditional,true);
});

test('Ink valid compiled content wins once, a broken export does not suppress the corresponding source',t=>{
 const source='=== door ===\n古い扉。\n-> END\n';
 const bad=game(t,{'chapter.ink.json':'{"inkVersion":21,"root":false}','chapter.ink':source});
 const good=game(t,{'chapter.ink.json':JSON.stringify({root:['^玄関。','\n','done',null],inkVersion:21}),'chapter.ink':source});
 assert.deepEqual(read('ink',bad)?.flatMap(m=>m.records.map(r=>r.text)),['古い扉。']);
 assert.deepEqual(read('ink',good)?.flatMap(m=>m.records.map(r=>r.text)),['玄関。']);
 assert.ok(engines.ink.semanticSources(good).some(f=>f.endsWith('chapter.ink.json')));
});

test('GB Studio clears every requested page and captures avatar, automatic delay, menu substitutions and actual choice geometry',t=>{
 const script=[event('EVENT_TEXT',{text:['最初。','次。'],avatarId:'a3',clearPrevious:true,closeWhen:'text',closeDelayFrames:12}),
  event('EVENT_MENU',{variable:'L1',layout:'menu',items:2,option1:'!S2!林の$V1$へ',option2:'帰る'}),
  event('EVENT_CHOICE',{variable:'L2',trueText:'行く',falseText:'やめる'})];
 const dir=game(t,{'menu.gbsproj':JSON.stringify({scenes:[{script}]})});
 const [m]=read('gbstudio',dir)||[];
 assert.deepEqual(m?.records.map(r=>r.text),['最初。','次。','林のへ','帰る','行く','やめる']);
 const [first,second,option,,binary]=m.records;
 for(const row of [first,second]){
  assert.deepEqual(row.face,{id:'a3'});
  assert.equal(row.speaker,undefined);
  assert.deepEqual(row.controls,[{type:'clear',at:0},{type:'pause',at:row.text.length,frames:12}]);
 }
 assert.deepEqual(option.refs,[{start:2,end:2,ref:'V1'}]);
 assert.deepEqual(option.controls,[{type:'speed',value:'2',at:0}]);
 assert.deepEqual(option.window,{type:'menu',unit:'tile',x:10,y:14,w:10,h:4});
 assert.deepEqual(binary.window,{type:'menu',unit:'tile',x:0,y:14,w:20,h:4});
 assert.deepEqual(m.choices[0].options[0].refs,option.refs);
});

test('Ink source orders sibling choices before their branch bodies, separating shared output and nested gathers',t=>{
 const story=['=== station ===','どこへ？','* 海へ[行く]向かった。',
  '波が見える。','** [泳ぐ]','-> sea','** [見る] -> shore','-- 夕方になった。',
  '* {false} [廃駅]','不要な文章。','+ [帰る]','-> home','- 帰り道。','-> END',
  '=== function internal(x) ===','表示されない。','~ return 1'].join('\n');
 const dir=game(t,{'weave.ink':story});
 const models=read('ink',dir)||[];
 assert.deepEqual(models.flatMap(m=>m.records.map(r=>r.text)),[
  'どこへ？','海へ行く','帰る','海へ向かった。','波が見える。','泳ぐ','見る','夕方になった。','帰り道。']);
 assert.deepEqual(models[0].choices.map(g=>g.after),[0,4]);
 assert.deepEqual(models[0].choices.map(g=>g.options.map(o=>o.target)),[[undefined,'home'],['sea','shore']]);
 const rows=models[0].records;
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
});

test('a GB Studio menu with a substitution resolves only on its own page and preserves the branch selection',t=>{
 const script=[event('EVENT_TEXT',{text:'目的地。'}),
  event('EVENT_MENU',{variable:'V0',items:2,option1:'$V1$の駅へ',option2:'戻る'}),
  event('EVENT_SWITCH',{variable:'V0',choices:1,value0:{type:'number',value:1}},{true0:[scene('stop')]})];
 const dir=game(t,{'menu.gbsproj':JSON.stringify({scenes:[{script}]})});
 const [m]=read('gbstudio',dir)||[];
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 assert.ok(m?.choices?.[0]?.options?.[0]?.refs,'the menu lacks its dynamic destination label');
 const sync=new ScriptLineSync([m]);
 assert.ok(!sync.choiceGroup(['春の駅へ','戻る']));
 sync.observe('目的地。');
 const selected=sync.choiceGroup(['春の駅へ','戻る']);
 assert.deepEqual(selected?.options.map(o=>[o.text,o.target,o.selection]),[['春の駅へ','stop',1],['戻る',undefined,2]]);
 assert.deepEqual(selected.options[0].refs,[{ref:'V1',start:0,end:1}]);
 assert.deepEqual(m.choices[0].options[0].refs,[{ref:'V1',start:0,end:0}]);
 assert.equal(sync.choiceGroup(['夏の駅へ','戻る']).options[0].text,'夏の駅へ');
 assert.equal(sync.optionsAfter('目的地。の駅へ戻る'),null);
});

test('Ink groups remain separate when a nested screen immediately follows a bracketed choice',t=>{
 const code=['=== hub ===','行こう。','* [駅]','** [電車] -> train','** [徒歩] -> walk','* [家] -> home','- またね。'].join('\n');
 const dir=game(t,{'groups.ink':code});
 const [m]=read('ink',dir)||[];
 assert.deepEqual(m?.choices.map(g=>g.options.map(o=>o.text)),[['駅','家'],['電車','徒歩']]);
});
