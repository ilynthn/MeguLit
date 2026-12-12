// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');
const utage=require('../services/original-engines/utage.cjs');
const {interpret}=require('../services/original-engines/utage-rows.cjs');
const {source,playlist}=require('../services/original-engines/naninovel-rows.cjs');

function sheet(entries,names=[],semantic=true) {
  const header=['Command','Arg1','Arg2','Arg3','Arg4','Arg5','Arg6','Text','Voice','WaitType'];
  const rows=[header,...entries.map(entry=>header.map(k=>entry[k]||''))];
  const speaker=utage._internal.speakerResolver([[{name:'Character',rows:[['CharacterName','NameText'],...names]}]]);
  return interpret('Start',{rows},{hi:0,srcCol:7},speaker,new Map(),()=>'',semantic);
}
const observe=(scene,line)=>scriptFields(new ScriptLineSync([scene]).observe(line));
const dialogue=scene=>scene.records.filter(r=>r.kind==='dialogue');

test('Utage resolves composite nameplates only from observed slots on the same line',()=>{
  const names=[['Hero','先生<param=hero>さん'],['Pair','<param=hero>と<param=other>']];
  const entries=[{Arg1:'Hero',Text:'朝の<param=hero>さんだ。'},{Arg1:'Pair',Text:'帰りの<param=hero>さんだ。'}];
  const scene=sheet(entries,names), [a,b]=dialogue(scene);
  assert.equal(a.speaker,undefined);
  assert.equal(a.speakerId,'Hero');
  assert.deepEqual(a.speakerTemplate,{text:'先生さん',refs:[{start:2,end:2,ref:'hero'}]});
  assert.equal(observe(scene,'朝の夏さんだ。').speaker,'先生夏さん');
  assert.equal(observe(scene,'帰りの夏さんだ。').speaker,'unknown');
  assert.equal(b.speakerTemplate.refs.length,2);
  assert.equal(scene.records.some(r=>r.kind==='speaker-name'),false);
  assert.equal(dialogue(sheet(entries,names,false))[0].speaker,names[0][1]);
});

test('Utage records timed waits, all initialized windows and independent visibility events',()=>{
  const entries=[{Command:'InitMessageWindow',Arg1:'A',Arg2:'B',Arg6:'Text'},
    {Command:'ShowMessageWindow'},{Command:'Wait',Arg6:'0.75'},
    {Command:'WaitEffectTime',Arg6:'1',WaitType:'Skippable'},
    {Command:'WaitInput',Arg6:'4'},{Command:'WaitInput'},
    {Command:'ChangeMessageWindow',Arg1:'B'},{Command:'HideMessageWindow'},
    {Command:'WaitConditional',Arg1:'moving',Arg6:'2'},{Command:'Wait',Arg6:'waitTime'}];
  const r=sheet(entries).records;
  assert.deepEqual(r[0].window,{id:'A',ids:['A','B','Text']});
  assert.deepEqual([r[1],r[7]].map(v=>[v.window.id,v.controls[0].type]),[['A','showWindow'],['B','hideWindow']]);
  assert.deepEqual(r.slice(2,6).map(v=>v.controls[0]),[
    {type:'pause',at:0,value:'0.75s'},{type:'pause',at:0,value:'1s',waitType:'Skippable'},
    {type:'wait',at:0,value:'4s'},{type:'wait',at:0}]);
  assert.equal(r[8].condition,'moving');
  assert.deepEqual(r[8].controls,[{type:'waitCondition',at:0,minimum:'2s'}]);
  assert.equal(r[9].controls,undefined);
  assert.ok(sheet(entries,[],false).records.every(row=>!row.controls&&!row.window));
});

test('Utage scopes standalone voice loop/volume, waits for the named actor and stops only selected channels',()=>{
  const r=sheet([{Command:'Voice',Arg1:'Actor',Arg2:'TRUE',Arg3:'0.3',Voice:'v/1'},
    {Command:'WaitSound',Arg1:'Voice',Arg2:'Actor'},{Command:'WaitSound',Arg1:'Se',Arg2:'click'},
    {Command:'StopSound'},{Command:'StopSound',Arg1:'Bgm, Se'},
    {Command:'StopSound',Arg1:'Se, Voice',Arg6:'0.5'},{Command:'StopSound',Arg1:'All'},{Command:'StopVoice'},
    {Command:'Voice',Arg2:'x',Arg3:'2',Voice:'other'},{Text:'日が暮れた。'}]).records;
  assert.deepEqual(r[0].voiceTracks,[{voice:'v/1',voiceOwner:'Actor',volume:0.3,loop:true}]);
  assert.deepEqual(r[1].controls,[{type:'waitVoice',at:0,voiceOwner:'Actor'}]);
  assert.ok(r.slice(2,5).every(o=>!o.voice&&!o.voiceOwner&&!o.controls?.some(c=>/Voice/.test(c.type))));
  assert.deepEqual(r.slice(5,8).map(o=>o.controls[0].type),['stopVoice','stopVoice','stopVoice']);
  assert.equal(r[5].controls[0].fade,'0.5s');
  assert.deepEqual(r[8].voiceTracks,[{voice:'other'}]);
  assert.equal(r[9].voice,undefined);
});

const val=value=>({hasValue:1,value}), str=text=>val({parts:[{text}]});
function program(list) {
  const refs=list.map(([name,data,indent=0],rid)=>({rid,type:{class:name},
    data:{indent,playbackSpot:{lineIndex:rid,inlineIndex:0},...data}}));
  return playlist({path:'Story',lines:[],textMap:{idToText:{keys:[],values:[]}},
    playlist:{commands:refs.map(({rid})=>({rid}))},references:{RefIds:refs}});
}

test('Naninovel treats dynamic author labels as slots, never as literal or inferred names',()=>{
  const scene=source('Start',[
    '@print "夏の{hero}だよ" author:key as:"先生{hero}さん"',
    '@print "二人の{hero}だよ" author:key as:"{hero}と{other}"',
    '@print "秋の{hero}だよ" author:{hero}',
    '@print "おはよう" author:hero as:"？？？"',
  ].join('\n'));
  const [a,b,c,d]=dialogue(scene);
  assert.deepEqual(a.speakerTemplate,{text:'先生さん',refs:[{ref:'hero',start:2,end:2}]});
  assert.equal(observe(scene,'夏の空だよ').speaker,'先生空さん');
  assert.equal(observe(scene,'二人の空だよ').speaker,'unknown');
  assert.deepEqual([a.speakerId,b.speakerId,c.speakerId,c.speaker,d.speaker],['key','key',undefined,undefined,'？？？']);
  assert.deepEqual(scene.records.filter(r=>r.kind==='speaker-name').map(r=>r.text),['？？？']);
});

test('Naninovel retains dynamic menu IDs, addresses and specific clear events in order',()=>{
  const scene=source('Menu',[
    '@addChoice "出発" id:start handler:Map goto:Trip#Go',
    '@addChoice "帰る" id:leave handler:Map gosub:Trip#Home',
    '@clearChoice Map id:leave hide!',
    '@choice "次へ" id:other handler:Map goto:Next',
    '@stop',
  ].join('\n'));
  assert.deepEqual(scene.choices.map(g=>g.options.map(o=>[o.text,o.target,o.selection])),
    [[['出発','Trip#Go','start'],['帰る','Trip#Home','leave']],[['次へ','Next','other']]]);
  const clear=scene.records.find(r=>r.command==='clearchoice');
  assert.deepEqual([clear.window,clear.selection,clear.controls],[{id:'Map'},'leave',[{type:'clearChoice',at:0,hide:true}]]);
});

test('Naninovel retains voice channel settings, stops and printer controls, without assigning a loop to dialogue',()=>{
  const scene=source('Scene',[
    '@showPrinter Wide',
    '@voice bg authorId:Other group:Mix loop! volume:0.3',
    'Hero: 声がする',
    '@stopVoice',
    'Hero: [voice line authorId:Owner volume:0 !loop]風[stopVoice]だ',
    '@hidePrinter Wide',
    '@clearBacklog',
  ].join('\n'));
  const [a,b]=dialogue(scene);
  const events=scene.records.filter(r=>r.kind==='system');
  assert.deepEqual(events[1].voiceTracks,[{voice:'bg',voiceOwner:'Other',group:'Mix',volume:0.3,loop:true}]);
  assert.equal(a.voice,undefined);
  assert.deepEqual(b.voiceTracks,[{voice:'line',voiceOwner:'Owner',volume:0,loop:false,at:0}]);
  assert.deepEqual(b.controls,[{type:'stopVoice',at:1}]);
  assert.deepEqual(events.filter(r=>r.controls).map(r=>[r.controls[0].type,r.window?.id]),
    [['showWindow','Wide'],['stopVoice',undefined],['hideWindow','Wide'],['clearBacklog',undefined]]);
});

test('Naninovel typed BeginIf branches cannot leak the unconditional fallback as a menu target',()=>{
  const scene=program([
    ['AddChoice',{ChoiceSummary:str('選ぶ'),GotoPath:val('Ignored')}],
    ['BeginIf',{Expression:val('seen')},1],
    ['SetCustomVariable',{},2],
    ['GotoModified',{Path:val('Fallback')},1],
    ['AddChoice',{ChoiceSummary:str('次')}],
    ['GotoModified',{Path:val('Next')},1],
    ['StopForChoice',{Clear:val(1)}],
    ['ClearChoiceHandler',{HandlerId:val('*'),Hide:val(1)}],
  ]);
  const branch=scene.records.find(r=>r.command==='BeginIf');
  assert.equal(branch.condition,'seen');
  assert.deepEqual(scene.choices[0].options.map(o=>o.target),[undefined,'Next']);
  assert.deepEqual(scene.records.at(-1).controls,[{type:'clearChoice',at:0,hide:true}]);
  assert.equal(scene.records.at(-1).window.id,'*');
});

test('Naninovel playlist events and voice track metadata survive without becoming dialogue',()=>{
  const scene=program([
    ['ShowPrinter',{PrinterId:val('Normal')}],
    ['PlayVoice',{VoicePath:val('clip'),Volume:val(0.75),Loop:val(0),AuthorId:val('Owner'),GroupPath:val('mix')}],
    ['PrintTextModified',{AuthorId:val('Hero'),Text:str('台詞')}],
    ['StopVoice',{}],['HidePrinter',{PrinterId:val('Normal')}],['ClearBacklog',{}],
    ['PlayVoice',{VoicePath:val('invalid'),Volume:val(1.5)}],
  ]);
  const [body]=dialogue(scene);
  assert.deepEqual(body.voiceTracks,[{voice:'clip',voiceOwner:'Owner',group:'mix',volume:0.75,loop:false}]);
  assert.deepEqual(scene.records.filter(r=>r.controls).map(r=>r.controls[0].type),
    ['showWindow','stopVoice','hideWindow','clearBacklog']);
  assert.equal(scene.records.at(-1).voiceTracks[0].volume,undefined);
});

const dynamic=(value,...parts)=>({hasValue:1,value,raw:{parts}});
const slot=(ref,start=0)=>({ref,start,end:start});
test('Naninovel passes dynamic choice destinations through scriptFields without inventing a static target',()=>{
  const sourceScene=source('Path','@choice "行く" goto:Act#{route}\n@choice "戻る"\n    @goto Home#{room}\n    @goto Ignored');
  const typed=program([
    ['AddChoice',{ChoiceSummary:str('行く'),GotoPath:dynamic('',{text:'Act#'},{expression:'route'})}],
    ['AddChoice',{ChoiceSummary:str('戻る')}],
    ['GotoModified',{Path:dynamic({name:{hasValue:0},value:{hasValue:0}},{text:'Home#'},{expression:'room'})},1],
    ['GotoModified',{Path:val('Ignored')},1],
    ['StopForChoice',{}],
  ]);
  for(const scene of [sourceScene,typed]){
    const expected=[{text:'Act#',refs:[slot('route',4)]},{text:'Home#',refs:[slot('room',5)]}];
    assert.deepEqual(scene.choices[0].options.map(o=>o.targetTemplate),expected);
    const options=scene.records.filter(row=>row.kind==='choice').map(row=>scriptFields(row));
    assert.deepEqual(options.map(o=>o.targetTemplate),expected);
    assert.ok(options.every(o=>o.target==='unknown'&&o.targetKind==='unknown'));
  }
});

test('Naninovel reads TypeTree raw text slots, menu references and dynamic wait modes without evaluating them',()=>{
  const text=(...parts)=>dynamic({parts:[]},...parts);
  const scene=program([
    ['PrintTextModified',{AuthorId:val('Hero'),AuthorLabel:text({text:'先生'},{expression:'who'}),
      Text:text({text:'<b>朝</b>の'},{expression:'who'},{text:'さん'})}],
    ['Wait',{WaitMode:dynamic('',{text:'i'},{expression:'duration'})}],
    ['Wait',{WaitMode:dynamic('',{expression:'timer * 2'})}],
    ['AddChoice',{ChoiceSummary:text({expression:'track'})}],
    ['StopForChoice',{}],
  ]);
  const [row]=dialogue(scene);
  assert.equal(row.text,'朝のさん');
  assert.deepEqual(row.refs,[slot('who',2)]);
  assert.deepEqual(row.speakerTemplate,{text:'先生',refs:[slot('who',2)]});
  assert.equal(observe(scene,'朝の春さん').speaker,'先生春');
  assert.deepEqual(scene.records.filter(r=>r.command==='Wait').map(r=>scriptFields(r).controls[0]),[
    {type:'waitMode',at:0,valueTemplate:{text:'i',refs:[slot('duration',1)]}},
    {type:'waitMode',at:0,valueTemplate:{text:'',refs:[slot('timer * 2')]}}]);
  assert.equal(scene.choices[0].partial,true);
  assert.deepEqual(scene.choices[0].options[0].refs,[slot('track')]);
  const loose=source('Path','@wait i{duration}\n空[wait {timer}]と海');
  assert.deepEqual(loose.records.map(r=>r.controls?.[0]),[
    {type:'waitMode',at:0,valueTemplate:{text:'i',refs:[slot('duration',1)]}},
    {type:'waitMode',at:1,valueTemplate:{text:'',refs:[slot('timer')]}}]);
});

test('Naninovel printer defaults cannot replace explicit runtime expressions or leak past labels',()=>{
  const scene=source('Window',[
    '@printer Normal default!','@showPrinter time:0.5','@print "内容" printer:{box}',
    '@hidePrinter {box}','# Other','@hidePrinter',
  ].join('\n'));
  const [show,...hide]=scene.records.filter(row=>/^(show|hide)printer$/i.test(row.command));
  assert.deepEqual(show.window,{id:'Normal'});
  assert.deepEqual(show.controls,[{at:0,type:'showWindow',fade:'0.5s'}]);
  assert.ok(hide.every(row=>!row.window));
  assert.equal(scene.records.find(r=>r.text==='内容').window,undefined);
});

async function projections(t,engine,make) {
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
  const model=require('../services/script-model.cjs');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'unity-bind-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const exe=make(root,fs,path);
  const profile=require('../core/profiles/index.cjs').profileFor({engine:'unity',exe});
  assert.equal(profile.source.scriptSemantics,true);
  const offline=model.read(root,exe,engine,profile);
  let live;
  await model.bind({setScriptModel(m){live=m;}},root,exe,profile);
  assert.ok(live?.length&&offline?.length);
  assert.deepEqual(model.read(root,exe,engine,profile),JSON.parse(JSON.stringify(offline)));
  return {live:live[0],offline:offline[0]};
}

test('Utage automatic binding keeps the existing name row after an offline read of the same assets',async t=>{
  const {live,offline}=await projections(t,'utage',(root,fs,path)=>{
    const dir=require('./helpers/utage-model.cjs').install(root);
    const {monoBook,monoChapter,serializedFile}=require('./helpers/utage-book.cjs');
    fs.writeFileSync(path.join(dir,'Demo_Data','resources.assets'),serializedFile([
      monoBook('story.book',[['Start',[['Command','Arg1','Japanese','SC'],['','Hero','朝の<param=name>さんだ。','']]]]),
      monoChapter('settings.chapter',[
        ['Character',[['CharacterName','NameText'],['Hero','<param=name>']]],
        ['Param',[['Label','Type','Value'],['name','String','花']]]
      ])
    ]));
    return path.join(dir,'Demo.exe');
  });
  assert.deepEqual(live.records.map(r=>r.kind),['speaker-name','dialogue']);
  assert.equal(dialogue(live)[0].speaker,'花');
  assert.equal(dialogue(live)[0].refs,undefined);
  assert.equal(dialogue(offline)[0].speakerRef,'name');
  assert.equal(observe(offline,'朝の夏さんだ。').speaker,'夏');
});

test('Naninovel automatic binding retains source names, text and menu grouping after an offline read',async t=>{
  const {live,offline}=await projections(t,'naninovel',(root,fs,path)=>{
    const exe=require('./helpers/naninovel-model.cjs').install(root);
    fs.writeFileSync(path.join(root,'Demo_Data','StreamingAssets','Naninovel','Scripts','Demo.nani'),
      ['@print "晴れの{who}さん" author:Hero as:？？？','@choice "朝" goto:.A','@clearChoice','@choice "夜"','@stop'].join('\n'));
    return exe;
  });
  assert.equal(dialogue(live)[0].speaker,'Hero');
  assert.equal(dialogue(live)[0].text,'晴れの{who}さん');
  assert.deepEqual(live.choices.map(g=>g.options.map(o=>o.text)),[['朝','夜']]);
  assert.equal(dialogue(offline)[0].speaker,'？？？');
  assert.deepEqual(dialogue(offline)[0].refs,[{start:3,end:3,ref:'who'}]);
  assert.deepEqual(offline.choices.map(g=>g.options.map(o=>o.text)),[['朝'],['夜']]);
});

test('Naninovel raw dynamic playlist parts and voice mapping do not change installed line keys',()=>{
  const asset=require('./helpers/naninovel-model.cjs').trial();
  const add=(rid,op,data)=> {
    asset.references.RefIds.push({rid,type:{class:op},data:{indent:0,playbackSpot:{lineIndex:rid,inlineIndex:0},...data}});
    asset.playlist.commands.push({rid});
  };
  add(200,'PlayVoice',{VoicePath:val('clip')});
  add(201,'PrintTextModified',{AuthorLabel:dynamic({parts:[]},{expression:'name'}),AuthorId:val('Actor'),
    Text:dynamic({parts:[]},{text:'朝の'},{expression:'name'},{text:'さんだ。'})});
  const installed=dialogue(playlist(asset,[],{live:true}))[0];
  assert.deepEqual([installed.speaker,installed.text,installed.voice,installed.refs],['Actor','',undefined,undefined]);
  const detailed=dialogue(playlist(asset))[0];
  assert.deepEqual([detailed.speakerRef,detailed.text,detailed.voice],['name','朝のさんだ。','clip']);
});
