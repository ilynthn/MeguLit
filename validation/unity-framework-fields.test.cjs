// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const path=require('node:path'), fs=require('node:fs'), os=require('node:os');
const {monoBook,monoChapter,serializedFile}=require('./helpers/utage-book.cjs');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');
const utage=require('../services/original-engines/utage.cjs');
const {source,playlist}=require('../services/original-engines/naninovel-rows.cjs');

function book(t, rows, settings=[]) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'book-semantics-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const data=path.join(dir,'Demo_Data');
  fs.mkdirSync(data);
  const header=['Command','Arg1','Arg2','Arg3','Arg4','Arg5','Arg6','Text','PageCtrl','WindowType','Voice'];
  const table=[header,...rows.map(row=>header.map(k=>row[k]??''))];
  const objects=[monoBook('story.book',[['Prologue',table]])];
  if (settings.length) objects.push(monoChapter('settings.chapter',settings));
  fs.writeFileSync(path.join(data,'resources.assets'),serializedFile(objects));
  return dir;
}

test('Utage keeps live parameters and reprojects ruby, emphasis and timing to the observed name',t=>{
  const dir=book(t,[{Arg1:'Hero',WindowType:'MessageB',PageCtrl:'InputBr',
    Text:'<dash=2><interval=0.25><param=Player><speed=0.5><em=●><b><ruby=ほし>星</ruby></b></em></speed>が見える。'}],[
    ['Character',[['CharacterName','NameText'],['Hero','<param=Player>']]],
    ['Param',[['Label','Type','Value'],['Player','String','初期名']]]
  ]);
  const model=utage.semanticScenes(dir)[0], row=model.records.find(r=>r.kind==='dialogue');
  assert.equal(row.speaker,undefined);
  assert.deepEqual([row.speakerId,row.speakerRef,row.speakerDefault],['Hero','Player','初期名']);
  assert.deepEqual(row.refs,[{ref:'Player',start:2,end:2}]);
  const observed=new ScriptLineSync([model]).observe('――美咲星が見える。');
  assert.equal(observed?.text,'――美咲星が見える。');
  const fields=scriptFields(observed);
  assert.equal(fields.speaker,'美咲');
  assert.deepEqual(fields.readings,[{start:4,end:5,reading:'ほし'}]);
  assert.deepEqual(fields.effects.map(e=>[e.type,e.value,e.start,e.end]),
    [['bold','true',4,5],['emphasis','●',4,5],['speed','0.5',4,5]]);
  assert.deepEqual(fields.controls.map(c=>[c.type,c.at]),[['pause',2],['wait',observed.text.length],['break',observed.text.length]]);
  assert.equal(fields.window.id,'MessageB');
});

test('Utage separates explicit voice commands, text windows, click targets and page controls',t=>{
  const dir=book(t,[
    {Command:'InitMessageWindow',Arg1:'A',Arg2:'B'},
    {Command:'Voice',Arg1:'Other',Voice:'offscreen'},
    {Arg1:'hero',Arg4:'0',Arg5:'90',Text:'おはよう',Voice:'main'},
    {Command:'ChangeMessageWindow',Arg1:'B'},
    {Text:'夜になった。',PageCtrl:'Next'},
    {Command:'WaitInput'},
    {Command:'Selection',Arg1:'*a',Arg2:'seen',Arg3:'n+=1',Arg4:'Button',Arg5:'0',Arg6:'-1',Text:'<param=Player>と行く'},
    {Command:'Selection',Arg1:'*b',Text:'帰る'},
    {Command:'SelectionClick',Arg1:'*door',Arg4:'DoorObject'},
    {Command:'JumpSubroutine',Arg1:'*sub',Arg2:'ok',Arg3:'*back'},
    {Text:'次の朝。',PageCtrl:'BrPage'},
    {Command:'Se',Arg1:'rain',Voice:'sound'},
  ],[['Character',[['CharacterName','NameText'],['hero','？？？']]]]);
  const {records,choices}=utage.semanticScenes(dir)[0], [a,b,c]=records.filter(r=>['dialogue','narration'].includes(r.kind));
  const off=records.find(r=>r.command==='Voice');
  assert.deepEqual([off.kind,off.voice,off.voiceOwner,off.backlog],['system','offscreen','Other',false]);
  assert.deepEqual([a.speaker,a.speakerId,a.voice,a.voiceOwner],['？？？','hero','main',undefined]);
  assert.deepEqual([a.window,b.window,c.window],[{id:'A'},{id:'B'},undefined]);
  assert.deepEqual([a,b,c].map(r=>(r.controls||[]).map(c=>c.type)),[['wait','page'],[],['page']]);
  assert.equal(records.find(r=>r.command==='WaitInput').controls[0].type,'wait');
  assert.equal(records.find(r=>r.command==='Se').voice,undefined);
  assert.deepEqual(choices[0].options.map(o=>[o.target,o.condition]),[['*a','seen'],['*b',undefined]]);
  assert.equal(choices[0].partial,true);
  assert.equal(choices[0].options[0].setExpression,'n+=1');
  assert.equal(scriptFields(records.find(r=>r.kind==='choice')).setExpression,'n+=1');
  assert.deepEqual(records.find(r=>r.kind==='choice').window,{id:'Button',x:0,y:-1});
  const jump=records.find(r=>r.command==='JumpSubroutine');
  assert.deepEqual([jump.target,jump.targetKind,jump.condition,jump.returnTarget],['*sub','label','ok','*back']);
  assert.equal(records.find(r=>r.command==='SelectionClick').selection,'DoorObject');
  assert.equal(scriptFields(jump).returnTarget,'*back');
});

test('Utage enhanced and original caches stay separate in both read orders',t=>{
  for (const first of [true,false]) {
    const dir=book(t,[{Arg1:'Alice',Text:'<size=20>朝</size><page>',WindowType:'A'},
      {Command:'Selection',Text:'出発',Arg1:'*out'}]);
    const original=()=>utage.parse(utage.scenes(dir)[0].read());
    if (first) utage.semanticScenes(dir);
    const before=original(), model=utage.semanticScenes(dir)[0];
    const row=before.model.records.find(r=>r.kind==='dialogue');
    for (const key of ['speakerId','effects','controls','window']) assert.equal(key in row,false);
    assert.equal('targetKind' in before.model.choices[0].options[0],false);
    const rich=model.records.find(r=>r.kind==='dialogue');
    assert.deepEqual([rich.speakerId,rich.window?.id,rich.effects?.[0]?.value],['Alice','A','20']);
    assert.equal(model.choices[0].options[0].targetKind,'label');
    rich.window.id='changed';
    assert.equal(utage.semanticScenes(dir)[0].records.find(r=>r.kind==='dialogue').window.id,'A');
    assert.deepEqual(original(),before);
  }
});

test('Naninovel printer scope, wait flags, inline commands and masked display names stay separate',()=>{
  const scene=source('A',[
    '@printer Main.Default pos:20,30 default!',
    '@voice intro authorId:Other',
    '@print "星の<color=#123456>彼方</color>" author:Key as:"？？？" reset! !waitInput',
    '@printer Bubble pos:0,0',
    '    Mei: 待って[-][br]<ruby=ほし>星</ruby>[< speed:0.5][wait i0.7][>]',
    '次の行。',
    '@resetText Main',
    '# label',
    'この先は未定。',
  ].join('\n'));
  const [a,b,c,d]=scene.records.filter(r=>['dialogue','narration'].includes(r.kind));
  assert.deepEqual([a.speakerId,a.speaker,a.text,a.voice,a.voiceOwner,a.pageControl],
    ['Key','？？？','星の彼方','intro','Other','noWait']);
  assert.deepEqual(a.colors,[{start:2,end:4,color:'#123456'}]);
  assert.deepEqual(a.controls,[{at:0,type:'clear'}]);
  assert.deepEqual(a.window,{id:'Main',x:20,y:30,unit:'%'});
  assert.deepEqual(b.window,{id:'Bubble',x:0,y:0,unit:'%'});
  assert.deepEqual(b.controls,[{type:'wait',at:3},{type:'pause',at:5,value:'0.7s',skippable:true}]);
  assert.deepEqual(b.effects,[{type:'speed',value:'0.5',start:4,end:5}]);
  assert.deepEqual(b.readings,[{start:4,end:5,reading:'ほし'}]);
  assert.deepEqual([c.window,d.window],[a.window,undefined]);
  assert.equal(scene.records.find(r=>r.command==='resettext').controls[0].type,'clear');
});

test('Naninovel choice visibility, disabled state, button position and callback precedence',()=>{
  const scene=source('B',[
    '@choice "空へ" handler:Sky pos:30,-25 lock:score<10 goto:Ignored if: score above 0',
    '    @goto Story#Sky',
    '@choice "戻る" handler:Sky goto:#home lock!',
    '@choice "条件" handler:Sky goto:AlsoIgnored',
    '    @goto Conditional if: available',
    '    @goto Other',
    '@stop',
  ].join('\n'));
  const [a,b,c]=scene.choices[0].options;
  assert.deepEqual(a,{text:'空へ',target:'Story#Sky',targetKind:'label',conditional:true,
    condition:'score above 0',enabledWhen:'!(score<10)'});
  assert.deepEqual(b,{text:'戻る',target:'#home',targetKind:'label',enabledWhen:false});
  assert.equal(c.target,undefined);
  assert.deepEqual(scene.records[0].window,{id:'Sky',x:30,y:-25,unit:'local'});
  const conditional=scene.records.find(r=>r.command==='goto' && r.target==='Conditional');
  assert.equal(conditional.condition,'available');
});

test('Naninovel reads expression slots and escaped text without executing expressions or inventing a target',()=>{
  const scene=source('C',[
    '@print "おはよう、{who}！" author:hero as:{who}',
    'A,B: ふたりで[< as:"二人"]',
    'これは \\{文字\\}。[-]{ "定数" }',
    '@choice "{who}の道" goto:{which}',
  ].join('\n'));
  const row=scene.records.find(r=>r.speakerId==='hero');
  assert.deepEqual([row?.speaker,row?.speakerRef,row?.text],[undefined,'who','おはよう、！']);
  assert.equal(scriptFields(new ScriptLineSync([scene]).observe('おはよう、夏！')).speaker,'夏');
  assert.equal(scene.records.find(r=>r.speakerId==='A,B').speaker,'二人');
  assert.equal(scene.records.find(r=>r.kind==='narration').text,'これは {文字}。定数');
  assert.equal(scene.choices[0].partial,true);
  assert.equal(scene.choices[0].options[0].target,undefined);
});

test('Naninovel keeps voice cue offsets on either side of a variable without moving standalone tracks',()=>{
  const scene=source('New','@voice intro\nA: [voice clip1]{who}[voice clip2]朝だ[voice clip3]');
  const row=scene.records.at(-1);
  assert.deepEqual(row.voiceTracks?.map(t=>t.voice),['intro','clip1','clip2','clip3']);
  for (const name of ['夏','空 海']) {
    const selected=scriptFields(new ScriptLineSync([scene]).observe(name+'朝だ'));
    assert.deepEqual(selected?.voiceTracks,[{voice:'intro'},{voice:'clip1',at:0},
      {voice:'clip2',at:name.length},{voice:'clip3',at:name.length+2}]);
    assert.equal(selected.voice,'unknown');
  }
  assert.deepEqual(row.voiceTracks.map(t=>t.at),[undefined,0,0,2]);
});

const val=value=>({hasValue:1,value}), str=text=>val({parts:[{text}]});
function program(ops,locales=[]) {
  const refs=ops.map(([name,data,indent=0],rid)=>({rid,type:{class:name},
    data:{indent,playbackSpot:{lineIndex:rid,inlineIndex:0},...data}}));
  return playlist({path:'Chapter',lines:[],textMap:{idToText:{keys:['line'],values:['星空']}},
    playlist:{commands:refs.map(({rid})=>({rid}))},references:{RefIds:refs}},locales);
}

test('Naninovel numeric TypeTree flags and command coordinates retain their separate units',()=>{
  const model=program([
    ['ModifyTextPrinter',{IdAndAppearance:val({name:val('Normal'),value:val('Stream')}),
      ScenePosition:val([val(10),val(0)]),MakeDefault:val(1)}],
    ['PrintTextModified',{AuthorId:val('hero'),AuthorLabel:val('？？？'),Text:str('空'),WaitForInput:val(1),ResetPrinter:val(1)}],
    ['PrintTextModified',{Text:str('から'),Append:val(1),WaitForInput:val(0)}],
    ['PrintDebateText',{Text:str('議論'),ScenePosition:val([val(70),val(50)])}],
    ['AddChoice',{ChoiceSummary:str('見上げる'),HandlerId:val('Trial'),ButtonPosition:val([val(0),val(-4)]),
      Lock:val(1),ConditionalExpression:val('seen'),GotoPath:val('Start#A')}],
    ['StopForChoice',{}],
  ]);
  const [a,b,c]=model.records.filter(r=>r.kind==='dialogue'), button=model.records.find(r=>r.kind==='choice');
  assert.deepEqual(a.window,{id:'Normal',x:10,y:0,unit:'%'});
  assert.deepEqual(a.controls,[{at:0,type:'clear'},{at:1,type:'wait'}]);
  assert.deepEqual([a.pageControl,b.pageControl,b.speaker,b.speakerId],['wait','noWait','？？？','hero']);
  assert.deepEqual([c.window.x,c.window.y,c.window.unit],[70,50,'unknown']);
  assert.deepEqual(button.window,{id:'Trial',x:0,y:-4,unit:'local'});
  assert.deepEqual(model.choices[0].options[0],{text:'見上げる',target:'Start#A',targetKind:'label',
    enabledWhen:false,conditional:true,condition:'seen'});
});

test('Naninovel only associates an adjacent unambiguous PlayVoice, never a sound or an intervening wait',()=>{
  const say=['PrintTextModified',{AuthorId:val('speaker'),Text:val({parts:[{id:'line'}]})}];
  const clip=(id,owner,extra={})=>['PlayVoice',{VoicePath:val(id),...(owner&&{AuthorId:val(owner)}),...extra}];
  const voice=clip('V1','other'), local=id=>({lang:'ja',blocks:new Map([['line',{voice:id,dst:['星空']}]])});
  const line=(ops,locales)=>program([...ops,say],locales).records.at(-1);
  const row=line([voice],[local('V1')]);
  assert.deepEqual([row.speakerId,row.voice,row.voiceOwner],['speaker','V1','other']);
  assert.deepEqual(row.voiceTracks,[{voice:'V1',voiceOwner:'other'}]);
  assert.equal(line([clip('V1')]).voiceOwner,undefined);
  for (const before of [
    [voice,['Wait',{WaitMode:val('i')}]], [voice,['StopVoice',{}]], [voice,['PlaySfxModified',{}]],
    [clip('V1','other',{Wait:val(1)})], [clip('V1','other',{ConditionalExpression:val('x')})],
    [['PlayVoice',{AuthorId:val('other')}]], [[voice[0],voice[1],1]],
  ]) assert.equal(line(before).voice,undefined);
  const many=line([voice,clip('V2','second')]);
  assert.deepEqual(many.voiceTracks.map(t=>t.voiceOwner),['other','second']);
  for (const conflict of [many,line([voice],[local('V2')]),line([voice],[local('V1'),local('V2')])])
    assert.deepEqual([conflict.voice,conflict.voiceOwner],[undefined,undefined]);
  assert.deepEqual(program([voice,['Wait',{}],say]).records[0].voiceOwner,'other');
});
