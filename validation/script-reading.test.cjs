// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {HookNative}=require('../core/hook-native.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const scripts=require('../services/script-model.cjs');
const {Runtime}=require('../services/runtime.cjs');
const voice=require('../services/game-voice.cjs');

function fixture(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'script-reading-')),dir=path.join(root,'demo');
 const h=new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>5000);
 clearInterval(h.timer);
 h.profile={engine:'webgal',source:{scriptSemantics:true,scriptReading:true}};
 h.trace=()=>{};h.locateChoices=()=>{};h.enabled=true;
 fs.mkdirSync(dir);
 t.after(()=>{clearTimeout(h.choiceTimer);voice._reset();fs.rmSync(root,{recursive:true,force:true});});
 const exe=path.join(dir,'game.exe');
 const reader={gal:{hooks:h},gameExe:exe};
 const runtime=Object.assign(Object.create(Runtime.prototype),{root,reader,config:()=>({}),libraryOnly:()=>false});
 function set(rows,choices=[]){
  h.setScriptModel([{name:'scene',records:rows.map((row,index)=>({index,id:'line'+index,...row})),choices}]);
  h.semanticBinding={exe,id:'webgal'};
 }
 return {root,dir,h,exe,reader,runtime,set};
}

for(const packet of ['葵\n明日は晴れるよ','明日は晴れるよ\n葵','葵「おはよう」'])test('default script semantics separate a confirmed speaker and its line '+JSON.stringify(packet),t=>{
 const {h,set}=fixture(t);
 h.profile=profileFor({engine:'kirikiri'});
 const text=packet.includes('\n')?'明日は晴れるよ':'「おはよう」';
 set([{kind:'speaker-name',text:'葵'},{kind:'dialogue',text,speaker:'葵'}]);
 h.emitSource(packet,'live','',0,{type:'hookSource'});
 assert.deepEqual([h.state.hookSource,h.state.hookSpeaker,h.state.hookSpeakerPlate],[text,'葵',false]);
 assert.equal(h.state.hookScriptId,'line1');
});

for(const packet of ['葵\n明日は晴れるよ','明日は晴れるよ\n葵'])test('a script dialogue with only an actor field confirms '+JSON.stringify(packet),t=>{
 const {h,set}=fixture(t);
 h.profile=profileFor({engine:'kirikiri'});
 const text='明日は晴れるよ';
 set([{kind:'dialogue',text,speaker:'葵'}]);
 h.emitSource(packet,'live','',0,{type:'hookSource'});
 assert.deepEqual([h.state.hookSource,h.state.hookSpeaker,h.state.hookSpeakerPlate,h.state.hookScriptId],[text,'葵',false,'line0']);
});

test('default script semantics preserve authored multiline text even when a line is a name',t=>{
 const {h,set}=fixture(t);
 h.profile=profileFor({engine:'kirikiri'});
 const text='葵\nここからが本題だ。';
 set([{kind:'speaker-name',text:'葵'},{kind:'narration',text},{kind:'dialogue',text:'ここからが本題だ。',speaker:'葵'}]);
 h.emitSource(text,'live','',0,{type:'hookSource'});
 assert.deepEqual([h.state.hookSource,h.state.hookSpeaker,h.state.hookSpeakerPlate],[text,'',false]);
});

test('real engine profiles keep the legacy live bindings and never opt in by engine name',async t=>{
 const {root,dir,exe}=fixture(t);
 // Use the native reader when it has been built. The selected reader and
 // its cache options are observable before any native process is needed.
 const {executable}=require('../services/original-engines/rust-reader.cjs');
 const native=executable(process.env.MEGULIT_ROOT||path.join(__dirname,'..'));
 if(fs.existsSync(native)){
  fs.mkdirSync(path.dirname(executable(root)),{recursive:true});
  fs.copyFileSync(native,executable(root));
 }
 fs.mkdirSync(path.join(dir,'game','scene'),{recursive:true});
 fs.writeFileSync(path.join(dir,'game','scene','start.txt'),'葵:今日はいい天気だね;');
 const live=JSON.stringify({live:true});
 const expected=[
  ['KiriKiri','kirikiri'],['Artemis','artemis',live],['BGI','bgi',JSON.stringify({exe})],
  ['SiglusEngine','siglus-pck',live],['YU-RIS','yuris',live],['CatSystem2','catsystem2',live],
  ['Will ARCG',null],['DDSystem',null],['Wolf RPG',null],['Unity (Yarn Spinner)',null],['WebGAL',null]
 ];
 const actual=[];
 for(const [engine] of expected){
  const profile=profileFor({engine}),hooks={setScriptModel(model){this.model=model;}};
  await scripts.bind(hooks,root,exe,profile);
  actual.push([engine,hooks.semanticBinding.id,hooks.semanticBinding.optionKey,hooks.model,!!profile.source.scriptReading]);
 }
 assert.deepEqual(actual,expected.map(([engine,id,options])=>[engine,id,options,null,false]));
});

test('unrelated engine aliases and unverified profiles keep their previous identities',()=>{
 for(const [engine,id] of [['KAG','kag'],['Wolf RPG','wolf'],['arcg','arcg'],['Yarn Spinner','yarnspinner']]){
  assert.equal(profileFor({engine}).engine,id);
 }
 for(const engine of ['Unity','Unity (Unknown)','Rits','CloudNovel',''])assert.equal(profileFor({engine}).source.scriptReading,false);
});

test('side page choices obey the work setting independently of script reading',t=>{
 const {h,set}=fixture(t),options=[{text:'山へ'},{text:'海へ'}];
 set([{kind:'narration',text:'どうしよう？'}],[{id:'paths',after:0,options}]);
 for(const enabled of [false,true]){
  h.profile=profileFor({engine:'KiriKiri',officialGame:{source:{scriptReading:true},choice:{scriptOptionsAfterLine:enabled}}});
  assert.equal(h.profile.source.scriptReading,true);
  assert.equal(h.scriptOptionsAfterLine('山へ海へ'),enabled);
  assert.equal(!!h.state.hookChoices,enabled);
 }
});

test('WebGAL binding delivers native ranges and voices, reverts to the old model when switched off',async t=>{
 const {h,dir,root,exe}=fixture(t);
 const file=path.join(dir,'game','scene','start.txt');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,'葵:🌸[花](はな)と[花](か) -vocal=rain.ogg;\nchoose:山へ:mountain|海へ:sea;');
 await scripts.bind(h,root,exe,h.profile);
 h.emitSource('🌸花と花','live');
 assert.deepEqual([h.state.hookSource,h.state.hookSpeaker,h.state.hookSpeakerPlate],['🌸花と花','葵',false]);
 assert.deepEqual(h.state.hookSourceReadings,[{start:2,end:3,reading:'はな'},{start:4,end:5,reading:'か'}]);
 assert.equal(h.state.hookScriptFields.voice,'rain.ogg');
 const legacy={engine:'webgal',source:{scriptSemantics:true,scriptReading:false}};
 h.profile=legacy;
 await scripts.bind(h,root,exe,legacy,false,true);
 assert.deepEqual(h.scriptSync.rows,require('../services/original-engines/webbundle.cjs').engines.webgal.semanticScenes(dir)[0].records);
});

test('an expanded display name wins over guesses, hidden names and ambiguous ranges stay unknown',t=>{
 const {h,set}=fixture(t);
 set([{kind:'dialogue',text:'「おはよう、さん」',speakerRef:'who',speakerId:'internal',refs:[{ref:'who',start:6,end:6}]},
  {kind:'dialogue',text:'「聞こえる？」',speaker:'？？？',hiddenName:true},
  ...['春','秋'].map((speaker,i)=>({kind:'dialogue',text:'「今日」',speaker,voice:'track'+i,
    readings:[{start:1,end:3,reading:i?'こんにち':'きょう'}],ruby:[['今日',i?'こんにち':'きょう']]}))]);
 h.emitSource('「おはよう、葵さん」','live');
 assert.equal(h.state.hookSpeaker,'葵');
 h.emitSource('「聞こえる？」','live');
 assert.equal(h.state.hookSpeaker,'？？？');
 h.emitSource('「今日」','live');
 assert.deepEqual([h.state.hookSpeaker,h.state.hookSourceReadings,h.state.hookSourceRuby],['',[],[]]);
 assert.equal(h.state.hookScriptFields.voice,'unknown');
});

test('a selected mixed stream keeps script names and choices out of the body and orders only observed buttons',t=>{
 const {h,set}=fixture(t),row={kind:'dialogue',text:'行き先を選ぼう',speaker:'葵'};
 const options=[{text:'山へ',target:'Hill',targetKind:'label'},{text:'街へ',conditional:true},{text:'海へ',target:'Sea',targetKind:'label'}];
 set([{kind:'speaker-name',text:'葵'},row,...options.map(o=>({...o,kind:'choice',choiceGroup:'paths'}))],
  [{id:'paths',after:1,options}]);
 const emit=text=>h.emitSource(text,'live','',0,{type:'hookSource'});
 emit('葵\n行き先を選ぼう');
 assert.deepEqual([h.state.hookSource,h.state.hookSpeaker],['行き先を選ぼう','葵']);
 assert.ok(!h.state.hookChoices);
 emit('海へ\n山へ');
 assert.deepEqual(h.state.hookChoices?.items.map(o=>o.text),['山へ','海へ']);
 const targets=()=>h.state.hookChoices.items.map(o=>[o.choiceGroup,o.targetKind,o.target]);
 const expected=[['paths','label','Hill'],['paths','label','Sea']];
 assert.deepEqual(targets(),expected);
 h.choiceBoxes({sw:1280,sh:720,items:[{text:'海へ',x0:20,x1:130,y0:80,y1:110},{text:'山へ',x0:20,x1:130,y0:20,y1:50}]});
 assert.deepEqual(targets(),expected);
 assert.deepEqual(h.state.hookChoices.items.map(o=>o.y0),[20,80]);
 emit('葵');emit('海へ');
 assert.equal(h.state.hookSource,'行き先を選ぼう');
});

test('sentence playback and saving prefer the current game and line, leaving the text index and saved rows intact',async t=>{
 const {root,dir,h,set,runtime,reader}=fixture(t);
 const text='「また明日」',clip=n=>Buffer.concat([Buffer.from('OggS'),Buffer.alloc(40,n)]);
 for(const [name,n] of [['first',1],['second',2]])fs.writeFileSync(path.join(dir,name+'.ogg'),clip(n));
 voice.scan(root,dir,{engine:'webgal',scenes:[{lines:[text],voices:['first']}]});
 set([{kind:'dialogue',text,voice:'second.ogg'}]);
 h.emitSource(text,'live');
 const play=()=>runtime.call({action:'sentence_voice',text});
 assert.equal((await play()).data,clip(2).toString('base64'));
 const saved=require('../services/saved-line-voice.cjs');
 const row={id:1,text,original:'{}'},db=()=>({prepare:()=>({get:()=>row,run:value=>{row.original=value;}}),close(){}});
 const kept=await saved.attach({root,reader,db},1,text);
 assert.equal(kept.ref,'second');
 assert.equal(voice.entry(root,text).ref,'first');
 h.notify({hookSource:'',hookSequence:2});
 assert.equal((await play()).data,clip(1).toString('base64'));
 assert.deepEqual((await saved.play(root,{db,id:1,text})).data,clip(2));
});

test('a whole menu can reuse names and resource labels without turning the menu into prose',t=>{
 const {h,set}=fixture(t),options=[{text:'葵'},{text:'春'}];
 set([{kind:'speaker-name',text:'葵'},{kind:'unknown',text:'春'},
  {kind:'narration',text:'どちらにしよう？'},
  ...options.map(o=>({...o,kind:'choice',choiceGroup:'who'}))],[{id:'who',after:2,options}]);
 h.emitSource('どちらにしよう？','live');
 h.emitSource('春\n葵','live','',0,{type:'hookSource'});
 assert.equal(h.state.hookSource,'どちらにしよう？');
 assert.deepEqual(h.state.hookChoices?.items.map(o=>o.text),['葵','春']);
});

test('a prompt redrawn with its menu keeps the same sequence and delivers the buttons',t=>{
 const {h,set}=fixture(t),options=[{text:'走る'},{text:'歩く'}];
 set([{kind:'narration',text:'次はどうする？'},...options.map(o=>({...o,kind:'choice',choiceGroup:'go'}))],
  [{id:'go',after:0,options}]);
 const emit=text=>h.emitSource(text,'live','',0,{type:'hookSource'});
 emit('次はどうする？');
 const sequence=h.state.hookSequence;
 emit('次はどうする？\n歩く\n走る');
 assert.equal(h.state.hookSequence,sequence);
 assert.deepEqual(h.state.hookChoices?.items.map(o=>o.text),['走る','歩く']);
});

test('ambiguous recordings never pick the first indexed clip for playback or saving',async t=>{
 const {root,dir,h,set,reader}=fixture(t),text='「同じ台詞」';
 fs.writeFileSync(path.join(dir,'first.ogg'),Buffer.concat([Buffer.from('OggS'),Buffer.alloc(40,1)]));
 voice.scan(root,dir,{engine:'webgal',scenes:[{lines:[text],voices:['first']}]});
 set(['first','second'].map(voice=>({kind:'dialogue',text,voice})));
 h.emitSource(text,'live');
 const saved=require('../services/saved-line-voice.cjs');
 assert.equal(voice.voiceState(root,text,reader),null);
 assert.equal(await saved.play(root,{text,reader}),null);
 const row={id:1,text,original:'{}'},db=()=>({prepare:()=>({get:()=>row,run:value=>{row.original=value;}}),close(){}});
 assert.equal((await saved.attach({root,reader,db},1,text)).kind,'none');
 assert.equal(voice.voiceState(root,text),'ok');
});

test('Yarn setter frames preserve a script paragraph and separate the name and menu before paragraph folding',()=>{
 const {replay}=require('./helpers/hook-replay.cjs');
 const options=[{text:'山へ'},{text:'川へ'},{text:'海へ',conditional:true}];
 const records=[{kind:'speaker-name',text:'葵'},{kind:'dialogue',text:'「どちらにしよう？」',speaker:'葵'},
  ...options.map(o=>({...o,kind:'choice',choiceGroup:'go'})),
  {kind:'narration',text:'坂道に\n「山」とある'}].map((r,index)=>({...r,index,id:'s'+index}));
 const input=['葵\n「どちらにしよう？」','川へ\n山へ','坂道に\n「山」とある'].map((text,i)=>({
  t:1000+i*3100,m:{type:'hookSource',text,sourceName:'Text',
   sourceCode:'EXHMXF2@UnityEngine.UI:UnityEngine.UI:Text:set_text:1:JIT:UNITY'}}));
 const {events}=replay(input,{profile:profileFor({engine:'Unity (Yarn Spinner)',officialGame:{source:{scriptSemantics:true,scriptReading:true}}}),
  model:[{records,choices:[{id:'go',after:1,options}]}]});
 assert.deepEqual(events.filter(e=>e.hookSource).map(e=>[e.hookSource,e.hookSpeaker]),
  [['「どちらにしよう？」','葵'],['坂道に\n「山」とある','']]);
 assert.deepEqual(events.find(e=>e.hookChoices)?.hookChoices.items.map(o=>o.text),['山へ','川へ']);
});

test('a Yarn DLL with no usable scenario never enables reading an unrelated Unity asset',async t=>{
 const {dir,h,root,exe}=fixture(t),data=path.join(dir,'game_Data');
 for(const sub of ['Managed','StreamingAssets'])fs.mkdirSync(path.join(data,sub),{recursive:true});
 fs.writeFileSync(path.join(data,'Managed','YarnSpinner.Unity.dll'),'');
 fs.writeFileSync(path.join(data,'StreamingAssets','story.txt'),'#MesSta()\n別の台本です。\n#MesEnd()');
 h.profile=profileFor({engine:'Unity (Yarn Spinner)',exe});
 await scripts.bind(h,root,exe,h.profile);
 assert.equal(h.scriptSync,null);
});

test('a name also used elsewhere as a button is separated only alongside its own script line',t=>{
 const {h,set}=fixture(t);
 set([{kind:'speaker-name',text:'春'},{kind:'dialogue',speaker:'春',text:'もう日が暮れたね',voice:'spring'},
  {kind:'choice',text:'春'},{kind:'narration',text:'春\nの終わり'}]);
 const emit=text=>h.emitSource(text,'live','',0,{type:'hookSource'});
 emit('春\nもう日が暮れたね');
 assert.deepEqual([h.state.hookSpeaker,h.state.hookSource,h.state.hookScriptFields?.voice],['春','もう日が暮れたね','spring']);
 emit('春\nの終わり');
 assert.deepEqual([h.state.hookSpeaker,h.state.hookSource],['','春\nの終わり']);
});
