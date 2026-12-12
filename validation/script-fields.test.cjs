// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {scriptFields,ScriptLineSync,accepts}=require('../core/script-line-sync.cjs');
const engine=id=>require('../services/original-engines/'+id+'.cjs');

test('Utage keeps Arg1 separate from a masked display name, TMP ranges and PageCtrl',()=>{
 const sheet={rows:[['Command','Arg1','Text','Voice','PageCtrl'],
  ['','key','星🌠<b><size=34><ruby=ほし>星</ruby></size></b><br>空<page>','clip','Page']]};
 const m=engine('utage-rows').interpret('scene',sheet,{hi:0,srcCol:2},()=> '？？？',new Map(),()=> '');
 const row=m.records[1];
 assert.equal(row.speakerId,'key');
 const f=scriptFields(row);
 assert.deepEqual([f.speaker,f.hiddenName,f.kind,f.voice,f.voiceOwner,f.pageControl],['？？？',true,'dialogue','clip','unknown','Page']);
 assert.equal(f.text,'星🌠星\n空');
 assert.deepEqual(f.controls,[{at:4,type:'break'},{at:6,type:'page'}]);
 assert.deepEqual(f.effects,[{start:3,end:4,type:'size',value:'34'},{start:3,end:4,type:'bold',value:'true'}]);
 assert.deepEqual(f.readings,[{start:3,end:4,reading:'ほし'}]);
});

test('Naninovel PrintText keeps the author, printer and wait separately from UI',()=>{
 const value=v=>({hasValue:true,value:v}),str=text=>value({parts:[{text}]});
 const m=engine('naninovel-rows').playlist({path:'n',lines:[],textMap:{idToText:{keys:[],values:[]}},
  playlist:{commands:[{rid:1},{rid:2}]},references:{RefIds:[
   {rid:1,type:{class:'ShowToastUI'},data:{playbackSpot:{lineIndex:0,inlineIndex:0},Text:str('通知')}},
   {rid:2,type:{class:'PrintText'},data:{playbackSpot:{lineIndex:1,inlineIndex:0},Text:str('<i>花</i>'),
    AuthorId:value('hero'),AuthorLabel:str('？？？'),PrinterId:value('Novel'),WaitForInput:value(false)}}]}});
 assert.equal(m.records[2].speakerId,'hero');
 const f=scriptFields(m.records[2]);
 assert.deepEqual([f.speaker,f.window.id,f.pageControl,f.effects[0].type],['？？？','Novel','noWait','italic']);
 assert.equal(accepts(m.records[0],false,true),false);
});

test('RPG Maker 101 position and 401 palette, size and controls retain offsets after actor substitution',()=>{
 const list=[{code:101,parameters:['',0,0,2,'\\N[1]']},{code:401,parameters:['\\C[4]星🌟\\FS[32]空\\!']},
  {code:401,parameters:['\\C[0]次\\^']}];
 const data=[null,{id:1,list}],models=[];
 const base=engine('rpgmaker').parse(JSON.stringify({rpgmaker:1,name:'CommonEvents.json',actors:['','春'],data}),{models});
 assert.deepEqual(base.lines,['星🌟空\n次']);
 const row=models?.[0].records[0];
 assert.equal(row?.speakerId,'1');
 const f=scriptFields(row);
 assert.deepEqual([f.speaker,f.speakerRef,f.speakerDefault],['unknown','N[1]','春']);
 assert.deepEqual([f.window.position,f.page,f.read],['bottom',true,'unknown']);
 assert.deepEqual(f.effects,[{type:'palette',value:'4',start:0,end:5},{type:'size',value:'32',start:3,end:6},{type:'palette',value:'0',start:5,end:6}]);
 assert.deepEqual(f.controls,[{type:'wait',at:4},{type:'break',at:4},{type:'noWait',at:6}]);
});

test('alternate text reprojects effects and waits, system and title records stay outside the dialogue stream',()=>{
 const sync=new ScriptLineSync([{records:[{text:'赤い星',index:0,kind:'narration',branches:[{start:0,end:2,options:['赤い','青白い']}],
  effects:[{start:2,end:3,type:'bold',value:'true'}],controls:[{at:3,type:'wait'}]}]}]);
 const row=sync.observe('青白い星');
 assert.equal(row.effects[0].start,3);
 assert.equal(row.controls[0].at,4);
 assert.equal(scriptFields(row).speaker,'unknown');
 for(const kind of ['system','title','template','ui'])assert.equal(accepts({kind},false,true),false);
 assert.equal(scriptFields(null),null);
});

test('System-NNN groups SELECT at its opcode and leaves an untyped PRINT speaker unknown',()=>{
 const {nnnSpt}=require('./helpers/engine-fixtures-a.cjs');
 const m=engine('systemnnn').semanticScript?.(nnnSpt([{say:'空だ。'},{choices:['右へ','左へ']},{say:'朝だ。'}]),'event');
 assert.deepEqual(m?.records.map(r=>r.text),['空だ。','右へ','左へ','朝だ。']);
 assert.equal(m.records[0].lineId,96);
 assert.equal(m.records[0].kind,'unknown');
 assert.ok(accepts(m.records[0],false,false));
 assert.equal(m.choices[0].after,0);
 assert.equal(m.choices[0].options[0].target,undefined);
});

test('ExHIBIT 1C and 15 retain ruby at the second occurrence and keep menu strings grouped',()=>{
 const {rld,rldSay,rldChoice}=require('./helpers/engine-fixtures-e.cjs');
 const {sjis}=require('./helpers/engine-fixtures.cjs');
 const buf=rld([rldSay('？？？','星と《星:ほし》です。',sjis),rldChoice(['海へ','山へ'],sjis),
  rldSay('*','夜になった。',sjis)],{enc:sjis});
 const m=engine('exhibit').semanticScript?.(buf,'one');
 assert.deepEqual(m?.records.map(r=>r.kind),['speaker-name','dialogue','choice','choice','narration']);
 assert.equal(scriptFields(m.records[1]).hiddenName,true);
 assert.deepEqual(m.records[1].readings,[{start:2,end:3,reading:'ほし'}]);
 assert.deepEqual(m.choices[0].options.map(o=>o.text),['海へ','山へ']);
});

test('KaGuYa binds the same group actor to each message without appending the unplaced menu table',()=>{
 const {kaguya4,kaguyaEarly}=require('./helpers/engine-fixtures-d.cjs');
 const k=engine('kaguya');
 const m=k.semanticScript?.(kaguya4([{name:'春',msgs:['一つ','二つ']},{name:null,msgs:['朝だ。']}],['はい','いいえ']),'msg');
 assert.deepEqual(m?.records.map(r=>r.text),['春','一つ','春','二つ','朝だ。']);
 assert.equal(m.records[3].speakerId,'0');
 assert.equal(m.records[4].kind,'narration');
 const early=k.semanticScript(kaguyaEarly([{name:'夏',texts:['一つ','二つ']}]),'early');
 assert.equal(early.records[3].speaker,'夏');
});

test('Whale SELECT jumps belong to their own options and retain the label sigil',()=>{
 const m=engine('whale').semanticScript?.(Buffer.from('【春】「おはよう」\nSELECT "海へ,*sea","山へ,*hill"\n*sea\n青い海。'),'whale');
 assert.deepEqual(m?.records.map(r=>r.kind),['speaker-name','dialogue','choice','choice','narration']);
 assert.deepEqual(m.choices[0].options.map(o=>[o.target,o.targetKind]),[['*sea','label'],['*hill','label']]);
});

test('Naninovel voice annotations match only a unique text ID across localizations',()=>{
 const value=v=>({hasValue:true,value:v});
 const asset={path:'n',lines:[],textMap:{idToText:{keys:['msg'],values:['星です']}},
  playlist:{commands:[{rid:1}]},references:{RefIds:[
   {rid:1,type:{class:'PrintText'},data:{playbackSpot:{lineIndex:1,inlineIndex:0},Text:value({parts:[{id:'msg'}]}),AuthorId:value('hero')}}]}};
 const track=voice=>({lang:'en',blocks:new Map([['msg',{voice,dst:['Star']}]])});
 const row=(...tracks)=>engine('naninovel-rows').playlist(asset,tracks).records[1];
 assert.equal(row(track('v001')).voice,'v001');
 assert.equal(row(track('v001'),track('v002')).voice,undefined);
 assert.equal(row().voice,undefined);
});

test('the field matrix covers each original engine exactly once with a status per field',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const doc=fs.readFileSync(path.join(__dirname,'../docs/engine-script-semantics.md'),'utf8');
 const ids=new Set([...Object.keys(engine('scenes').ENGINES),...Object.values(engine('registry').READERS).flat(),'livemaker','ivory-ntk']);
 const registry=engine('registry');
 // Reader IDs alone miss game engines sharing one parser or detected
 // without an index. Give each such dialect its own labelled evidence.
 const names=new Set([
  ...registry.ENGINES.filter(e=>!e.readers.length&&e.name!=='LiveMaker').map(e=>e.name),
  ...engine('plaintext').RAW.profiles.map(p=>p.engine),
  ...Object.keys(registry.READERS).filter(n=>registry.READERS[n].includes('html5')&&n!=='HTML5 / Electron / NW.js'),
  'GSS','Willadv','AI5WIN','AI6WIN','Musica (PAZ)','NEKOPACK','libGDX','Unity (Adventure Creator)','Unity (Game Creator)','Unity (Fungus)','Unity (Pixel Crushers)',
 ]);
 const seen=new Set();
 const rows=doc.split(/\r?\n/).filter(s=>s.startsWith('|')&&s.includes('`'));
 for(const row of rows){
  const [name,...columns]=row.slice(1,-1).split('|');
  const id=/`([\w-]+)`/.exec(name)?.[1];
  assert.ok(id&&!seen.has(id),name);
  seen.add(id);
  if(!ids.delete(id))assert.ok(names.delete(name.split('`')[0].trim()),name);
  const sample=columns.pop();
  assert.ok(sample.trim());
  assert.equal(columns.length,19,name);
  assert.ok(columns.every(s=>['✓','△','—','?'].includes(s)),name);
 }
 assert.deepEqual([...ids,...names],[]);
});

test('an observed name keeps script spacing, ruby offsets, colours and its following menu',()=>{
 const row={index:0,text:'朝　と星。',kind:'dialogue',speakerRef:'hero',refs:[{start:2,end:2,ref:'hero'}],
  readings:[{start:3,end:4,reading:'ほし'}],ruby:[['星','ほし']],
  effects:[{start:2,end:4,type:'bold',value:'true'}],colors:[{start:3,end:4,color:'#330011'}],
  controls:[{at:5,type:'wait'}]};
 const menu={id:'one',after:0,options:[{text:'右へ'},{text:'左へ'}]};
 const sync=new ScriptLineSync([{records:[row],choices:[menu]}]);
 const observed=sync.observe('朝水城 春と星。');
 assert.equal(observed?.text,'朝　水城 春と星。');
 assert.deepEqual(observed.refs,[{start:2,end:6,ref:'hero'}]);
 assert.deepEqual(observed.readings,[{start:7,end:8,reading:'ほし'}]);
 assert.deepEqual(observed.effects,[{start:6,end:8,type:'bold',value:'true'}]);
 assert.deepEqual(observed.colors,[{start:7,end:8,color:'#330011'}]);
 assert.deepEqual(observed.controls,[{at:9,type:'wait'}]);
 assert.equal(sync.optionsAfter('朝水城 春と星。右へ左へ')?.id,'one');
 assert.equal(sync.observe('朝葵と星。').readings[0].start,4);
 assert.equal(row.text,'朝　と星。');
 assert.equal(row.readings[0].start,3);
});

test('a variable template is recognised on selected streams without advancing past dialogue',()=>{
 const sync=new ScriptLineSync([{records:[
  {index:0,text:'扉を開いた。',kind:'narration'},
  {index:1,text:'「」を手に入れた。',kind:'template',refs:[{start:1,end:1,ref:'cself[8]'}]},
  {index:2,text:'',kind:'template',refs:[{start:0,end:0,ref:'cself[1]'}]},
 ]}]);
 sync.observe('扉を開いた。');
 const template=sync.observe('「水晶」を手に入れた。',true);
 assert.equal(template?.kind,'template');
 assert.equal(accepts(template,false,true),false);
 assert.equal(sync.position,0);
 assert.equal(sync.find('どんな文字列でも'),null);
});

test('Utage attaches only the current engine read flag to a matched script row',()=>{
 const {profileFor}=require('../core/profiles/index.cjs');
 const {replay}=require('./helpers/hook-replay.cjs');
 const texts=['駅に着いた。','列車の扉が開いた。','夜が来た。'];
 const model=[{records:texts.map((text,index)=>({text,index,kind:'narration'}))}];
 const sourceCode='EXHMXF2@UnityEngine.UI:UnityEngine.UI:Text:set_text:1:JIT:UNITY';
 const input=texts.map((text,index)=>({t:1000+4000*index,m:{type:'hookSource',text:text+'\n',sourceName:'Text',sourceCode,
   ...(index!==1&&{hookSourceRead:index===0})}}));
 const {events}=replay(input,{profile:profileFor({engine:'utage'}),model});
 const lines=events.filter(m=>m.hookSource);
 assert.deepEqual(lines.map(m=>m.hookSource),texts);
 assert.deepEqual(lines.map(m=>m.hookScriptFields?.read),[true,'unknown',false]);
 assert.ok(model[0].records.every(row=>row.read===undefined));
});

test('when name slots overlap, prefer the most literal text and break ties by script order',()=>{
 const make=(index,text,start)=>({kind:'dialogue',index,text,speakerRef:'name',refs:[{start,end:start,ref:'name'}]});
 const broad=make(0,'「」',1),first=make(1,'「あの、さん？」',4),second=make(3,first.text,4);
 const sync=new ScriptLineSync([{records:[broad,first,{index:2,kind:'narration',text:'また朝が来た。'},second]}]);
 const text='「あの、白川 春さん？」';
 const line=sync.observe(text);
 assert.equal(line.index,1);
 assert.equal(scriptFields(line).speaker,'白川 春');
 assert.equal(scriptFields(line).refs[0].value,'白川 春');
 assert.equal(scriptFields(sync.observe('「あの、？？？さん？」')).hiddenName,true);
 sync.observe('また朝が来た。');
 assert.equal(sync.observe(text).index,3);
 assert.equal(sync.observe('「夏」').index,0);
 assert.equal(first.refs[0].end,4);
});

test('text alone cannot identify a voice shared by repeated text or select a condition arm',()=>{
 const line=(index,voice,speaker,extra={})=>({index,id:'r'+index,text:'「……」',kind:'dialogue',voice,speaker,...extra});
 const a=line(0,'A','春'),b=line(2,'B','冬');
 const rows=[a,{index:1,kind:'speaker-name',text:'冬'},b,{index:3,kind:'narration',text:'後で。'},line(4,'C','夏')];
 const sync=new ScriptLineSync([{records:rows}]);
 const observed=sync.observe(a.text);
 const f=scriptFields(observed,true,sync);
 assert.deepEqual([f.voice,f.speaker,f.id,f.kind,f.read],['unknown','unknown','unknown','dialogue',true]);
 assert.equal(a.voice,'A');
 assert.equal(scriptFields(a).speaker,'春');
 sync.observe('後で。');
 assert.equal(scriptFields(sync.observe(a.text),undefined,sync).voice,'C');
 const pair=new ScriptLineSync([{records:[
  line(0,'v1','夏',{condition:{at:5,arm:'fallthrough'},text:'「さん」',refs:[{ref:'n',start:1,end:1,defaultValue:'星'}]}),
  line(1,'v2','夏',{condition:{at:5,arm:'jump'},text:'「星さん」'}),
 ]}]);
 const defaultName=scriptFields(pair.observe('「星さん」'),null,pair);
 assert.equal(defaultName.voice,'unknown');
 assert.equal(defaultName.condition,'unknown');
 assert.equal(defaultName.speaker,'夏');
 const renamed=scriptFields(pair.observe('「葵さん」'),null,pair);
 assert.equal(renamed.voice,'v1');
 assert.equal(renamed.condition.arm,'fallthrough');
 assert.equal(renamed.refs[0].value,'葵');
});

test('the live hook keeps its existing display line while conflicting script-only facts remain unknown',()=>{
 const {profileFor}=require('../core/profiles/index.cjs');
 const {replay}=require('./helpers/hook-replay.cjs');
 const text='次の駅に着いた。';
 const model=[{records:['first','second'].map((voice,index)=>({index,id:voice,kind:'narration',voice,text}))}];
 const sourceCode='EXHMXF2@UnityEngine.UI:UnityEngine.UI:Text:set_text:1:JIT:UNITY';
 const input=[{t:1000,m:{type:'hookSource',text:text+'\n',sourceName:'Text',sourceCode,hookSourceRead:false}}];
 const {events}=replay(input,{profile:profileFor({engine:'utage'}),model});
 const line=events.find(m=>m.hookSource);
 assert.equal(line?.hookSource,text);
 assert.equal(line.hookScriptId,'first');
 assert.equal(line.hookScriptFields?.voice,'unknown');
 assert.equal(line.hookScriptFields?.id,'unknown');
 assert.equal(line.hookScriptFields?.read,false);
 assert.equal(line.hookScriptFields?.kind,'narration');
});

test('repeated dynamic dialogue keeps shared substitutions but never assigns an ambiguous clip',()=>{
 const row=(index,voice,text='「、行こう」')=>({index,id:'r'+index,kind:'dialogue',text,voice,
  speakerRef:'player',refs:[{start:1,end:1,ref:'player'}]});
 const sync=new ScriptLineSync([{records:[row(0,'a'),row(1,'b'),row(2,'c','「」')]}]);
 const hit=sync.observe('「春、行こう」',true);
 assert.equal(hit?.voice,'a');
 const fields=scriptFields(hit,undefined,sync);
 assert.deepEqual([fields.speaker,fields.refs[0].value,fields.id,fields.voice],['春','春','unknown','unknown']);
 const single=new ScriptLineSync([{records:[row(0,'exact'),row(1,'wildcard','「」')]}]);
 assert.equal(scriptFields(single.observe('「春、行こう」',true),undefined,single).voice,'exact');
});

test('a partly observed composite nameplate is never reduced to the first slot',()=>{
 const target={kind:'dialogue',index:0,text:'が来た。',refs:[{start:0,end:0,ref:'first'}],
  speakerRef:'first',speakerTemplate:{text:'・',refs:[{start:0,end:0,ref:'first'},{start:1,end:1,ref:'second'}]}};
 const sync=new ScriptLineSync([{records:[target]}]);
 const hit=sync.observe('春が来た。');
 const projected=scriptFields?.(hit)??hit;
 assert.equal(projected?.speaker,'unknown');
 assert.equal(projected.refs[0].value,'春');
});

test('Tyrano nameplate colour survives Rust conversion separately from message colour',()=>{
 const convert=engine('rust-reader').sceneRecords;
 const {records}=convert({name:'s',lines:[
  {id:'a',index:0,text:'聞こえますか',kind:'dialogue',speaker:'？？？',speakerColor:'#122334',color:'#765432'},
  {id:'b',index:1,text:'はい',kind:'dialogue',speaker:'夏',color:'#444444'},
 ]});
 assert.equal(records[0].color,'#122334');
 assert.equal(records[1].color,'#765432');
 assert.equal(records[2].color,undefined);
 assert.equal(scriptFields(records[1]).speakerColor,'#122334');
 assert.equal(scriptFields(records[3]).speakerColor,'unknown');
});

test('reference styles in RPG Maker are specific to the observed variable width and never inferred from other saves',()=>{
 const models=[],list=[{code:101,parameters:['',0,0,2]},{code:401,parameters:['\\C[4]\\V[1]\\C[0]が来た。']}];
 engine('rpgmaker').parse(JSON.stringify({rpgmaker:1,name:'CommonEvents.json',actors:[],data:[null,{id:1,list}]}),{models});
 assert.ok(models[0]?.records?.[0].refs?.length);
 const sync=new ScriptLineSync(models);
 for(const name of ['春','小春🌸']){
  const hit=sync.observe(name+'が来た。');
  const fields=scriptFields(hit);
  assert.deepEqual(fields.effects.filter(e=>e.value==='4'),[{type:'palette',value:'4',start:0,end:name.length}]);
  assert.deepEqual(fields.effects.filter(e=>e.value==='0'),[{type:'palette',value:'0',start:name.length,end:name.length+4}]);
  assert.equal(hit.effects.length,1);
 }
 assert.equal(models[0].records[0].refs[0].end,0);
});
