// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {playlist,source}=require('../services/original-engines/naninovel-rows.cjs');
const {isBody,scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');
const val=value=>({hasValue:1,value});
const str=text=>val({parts:[{text}]});
const dynamic=(...parts)=>({...val({parts:[]}),raw:{parts}});
const slot=(ref,start)=>({ref,start,end:start});
function program(commands,live=false,strings={}){
 const refs=commands.map(([name,lineIndex,inlineIndex,fields],rid)=>({rid,type:{class:name},
  data:{playbackSpot:{lineIndex,inlineIndex},indent:0,...fields}}));
 return playlist({path:'Test',textMap:{idToText:{keys:Object.keys(strings),values:Object.values(strings)}},
  lines:[],playlist:{commands:refs.map(({rid})=>({rid}))},references:{RefIds:refs}},[],{live});
}

test('Naninovel raw text ends in a slot after a localized space, not outside the displayed line',()=>{
 const fields={Text:dynamic({id:'prefix'},{expression:'name'}),
  AuthorLabel:dynamic({text:'先生 '},{expression:'name'}),AuthorId:val('Hero'),WaitForInput:val(1)};
 const commands=[['PrintTextModified',23,0,fields],
  ['AddChoice',24,0,{ChoiceSummary:dynamic({text:'戻る先 '},{expression:'place'})}]];
 const strings={prefix:'春の日に '};
 const scene=program(commands,false,strings),row=scene.records.find(r=>r.command==='PrintTextModified');
 assert.equal(row.text,'春の日に ');
 assert.deepEqual(row.refs,[slot('name',5)]);
 assert.deepEqual(row.controls,[{type:'wait',at:5}]);
 assert.deepEqual(row.speakerTemplate,{text:'先生 ',refs:[slot('name',3)]});
 assert.equal(scene.choices[0].options[0].text,'戻る先 ');
 assert.deepEqual(scene.choices[0].options[0].refs,[slot('place',4)]);
 const sync=new ScriptLineSync([scene]),observed=scriptFields(sync.observe('春の日に 葵'));
 assert.equal(observed.speaker,'先生 葵');
 assert.equal(observed.text,'春の日に 葵');
 assert.equal(observed.controls[0].at,6);
 const old=program(commands,true,strings).records.find(r=>r.command==='PrintTextModified');
 assert.deepEqual([old.text,old.speaker,old.refs],['','Hero',undefined]);
});

test('Naninovel source slots rebase inline waits, localized nameplates, voices, colours and choices',()=>{
 const raw=['@print "来たよ {who}" author:Actor as:"先生 {who}"',
  '{who} <color=#123456>空</color> [wait i][voice line.ogg authorId:Actor]{next}',
  '@choice "次へ {next}" goto:Act#{room}'].join('\n');
 const scene=source('Story',raw),[a,b]=scene.records.filter(isBody);
 assert.equal(a.text,'来たよ ');
 assert.deepEqual(a.speakerTemplate,{text:'先生 ',refs:[slot('who',3)]});
 assert.equal(b.text,' 空 ');
 assert.deepEqual(b.refs,[slot('who',0),slot('next',3)]);
 assert.deepEqual(b.colors,[{start:1,end:2,color:'#123456'}]);
 assert.deepEqual(b.controls,[{at:3,type:'wait',beforeRef:true}]);
 assert.deepEqual(b.voiceTracks,[{at:3,voice:'line.ogg',voiceOwner:'Actor',beforeRef:true}]);
 const [option]=scene.choices[0].options;
 assert.deepEqual([option.text,option.refs],['次へ ',[slot('next',3)]]);
 assert.deepEqual(option.targetTemplate,{text:'Act#',refs:[slot('room',4)]});
 assert.equal(source('Story',raw,{live:true}).records.filter(isBody)[0].text,'来たよ {who}');
});

test('Naninovel source and serialized projections agree on TMP ruby and pages around multiple slots',()=>{
 const raw='\ufffc<b>{name}さん</b><ruby=つき>月{extra}夜</ruby><page>{time}';
 const text=dynamic({text:'\ufffc<b>'},{expression:'name'},{text:'さん</b><ruby=つき>月'},
  {expression:'extra'},{text:'夜</ruby><page>'},{expression:'time'});
 const models=[source('Line',raw),program([['PrintTextModified',2,0,{Text:text}]])];
 for(const scene of models){
  const [row]=scene.records;
  assert.deepEqual(row.refs,[slot('name',1),slot('extra',4),slot('time',5)]);
  assert.equal(row.text,'\ufffcさん月夜');
  assert.deepEqual(row.readings,[{start:3,end:5,reading:'つき'}]);
  assert.deepEqual(row.ruby,[['月夜','つき']]);
  assert.deepEqual(row.effects,[{type:'bold',start:1,end:3,value:'true'}]);
  assert.deepEqual(row.controls,[{at:5,type:'page',beforeRef:true}]);
 }
});

const print=(line,i,text,fields={})=>['PrintTextModified',line,i,{Text:str(text),PrinterId:val('Main'),
 Append:val(Number(i>0)),WaitForInput:val(0),ResetPrinter:val(0),...fields}];
const wait=(line,i)=>['Wait',line,i,{WaitMode:val('0.25')}];
test('Naninovel consecutive menus use the outer prompt, never the last selected callback',()=>{
 const menu=(start,labels)=>[
  ...labels.flatMap((label,i)=>{
   const line=start+i*3;
   return [['AddChoice',line,0,{ChoiceSummary:str(label)}],
    print(line+1,0,label+'を選んだ',{indent:1}),
    ['GotoModified',line+2,0,{indent:1,Path:val('Route'+line)}]];
  }),['Stop',start+9,0,{}]
 ];
 const scene=program([print(0,0,'道を選ぶ'),...menu(1,['東','西','南']),...menu(11,['海','山','川'])]);
 assert.deepEqual(scene.choices.map(g=>[scene.records[g.after].text,g.options.map(o=>o.text)]),
  [['道を選ぶ',['東','西','南']],['道を選ぶ',['海','山','川']]]);
 assert.deepEqual(scene.choices[0].options.map(o=>o.target),['Route1','Route4','Route7']);
});

test('Naninovel nested prompts stay inside their callback and an outer line replaces the prompt',()=>{
 const scene=source('Paths',[
  '@choice "出発"','    行き先は？','    @choice "海"','        到着した','    @stop',
  '@stop','@choice "戻る"','@stop','次の道は？','@choice "山"'
 ].join('\n'));
 const prompts=Object.fromEntries(scene.choices.map(g=>[g.options[0].text,scene.records[g.after]?.text]));
 assert.deepEqual(prompts,{'出発':undefined,'海':'行き先は？','戻る':undefined,'山':'次の道は？'});
});

test('Naninovel PrintTextModified carries the opened size over waits, a closing-only Append is a control',()=>{
 const ops=[print(4,0,'<size=1.25em>夜'),wait(4,1),print(4,2,'が'),wait(4,3),
  print(4,4,'来た。'),wait(4,5),print(4,6,'</size>',{WaitForInput:val(1)}),
  ['AddChoice',5,0,{ChoiceSummary:str('待つ')}]];
 const scene=program(ops),text=scene.records.filter(isBody);
 assert.deepEqual(text.map(r=>r.text),['夜','が','来た。']);
 assert.deepEqual(text.map(r=>r.lineId),['4.0','4.2','4.4']);
 assert.deepEqual(text.map(r=>r.effects[0]),[1,1,3].map(end=>({type:'size',value:'1.25em',start:0,end})));
 const close=scene.records.find(r=>r.lineId==='4.6');
 assert.equal(close.kind,'system');
 assert.equal(close.window.id,'Main');
 assert.deepEqual(close.controls,[{type:'wait',at:0}]);
 assert.equal(scene.choices[0].after,text.at(-1).index);
 assert.deepEqual(scene.records.filter(r=>r.command==='Wait').map(r=>r.controls[0].value),Array(3).fill('0.25s'));
 const live=program(ops,true);
 assert.deepEqual(live.records.filter(isBody).map(r=>r.text),['夜','が','来た。','']);
 assert.equal(live.choices[0].after,6);
});

test('Naninovel formatting stops at closing tags, scope changes, resets and conditional appends',()=>{
 const first=print(1,0,'<color=#ff0000><b>初め');
 const scene=program([first,wait(1,1),print(1,2,'次</b>も</color>'),print(1,3,'終わり')]);
 assert.deepEqual(scene.records[2].colors,[{color:'#ff0000',start:0,end:2}]);
 assert.deepEqual(scene.records[2].effects,[{type:'bold',start:0,end:1,value:'true'}]);
 assert.equal(scene.records[3].colors,undefined);
 for(const [line,change,separator] of [[2,{}],[1,{ResetPrinter:val(1)}],[1,{PrinterId:val('Other')}],
  [1,{ConditionalExpression:val('flag')}],[1,{Append:val(0)}],[1,{},['Goto',1,1,{Path:val('Next')}]]]){
  const out=program([first,separator||wait(1,1),print(line,2,'別の文',change)]).records.at(-1);
  assert.equal(out.effects,undefined);
  assert.equal(out.colors,undefined);
 }
});
