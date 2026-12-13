// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {HookNative}=require('../core/hook-native.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const scripts=require('../services/script-model.cjs');
const {Runtime}=require('../services/runtime.cjs');
const voice=require('../services/game-voice.cjs');

function fixture(t,scriptReading=true) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'script-reading-')),dir=path.join(root,'demo');
 const h=new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>5000);
 clearInterval(h.timer);
 h.profile=profileFor({engine:'webgal',officialGame:{source:{scriptSemantics:true,scriptReading}}});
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

test('engine profiles enable script reading only for the verified reader, including the named Unity framework',()=>{
 for(const engine of ['KiriKiri','Artemis','BGI','SiglusEngine','YU-RIS','CatSystem2','Will ARCG',
  'DDSystem','Wolf RPG','Unity (Yarn Spinner)','WebGAL']){
  const p=profileFor({engine});
  assert.equal(p.source.scriptSemantics&&p.source.scriptReading,true,engine);
  assert.equal(profileFor({engine,officialGame:{source:{scriptReading:false}}}).source.scriptReading,false);
 }
 for(const engine of ['Unity','Unity (Unknown)','Rits','CloudNovel',''])assert.equal(profileFor({engine}).source.scriptReading,false);
});

test('WebGAL binding delivers native ranges and voices, reverts to the old model when switched off',async t=>{
 const {h,dir,root,exe}=fixture(t);
 const file=path.join(dir,'game','scene','start.txt');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,'葵:🌸[花](はな)と[花](か) -vocal=rain.ogg;\nchoose:山へ:mountain|海へ:sea;');
 await scripts.bind(h,root,exe,h.profile);
 h.emitSource('🌸花と花','live');
 assert.deepEqual([h.state.hookSource,h.state.hookSpeaker,h.state.hookSpeakerPlate],['🌸花と花','葵',true]);
 assert.deepEqual(h.state.hookSourceReadings,[{start:2,end:3,reading:'はな'},{start:4,end:5,reading:'か'}]);
 assert.equal(h.state.hookScriptFields.voice,'rain.ogg');
 const legacy=profileFor({engine:'webgal',officialGame:{source:{scriptSemantics:true,scriptReading:false}}});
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
 const options=[{text:'山へ',target:'Hill'},{text:'街へ',conditional:true},{text:'海へ',target:'Sea'}];
 set([{kind:'speaker-name',text:'葵'},row,...options.map(o=>({...o,kind:'choice',choiceGroup:'paths'}))],
  [{id:'paths',after:1,options}]);
 const emit=text=>h.emitSource(text,'live','',0,{type:'hookSource'});
 emit('葵\n行き先を選ぼう');
 assert.deepEqual([h.state.hookSource,h.state.hookSpeaker],['行き先を選ぼう','葵']);
 assert.ok(!h.state.hookChoices);
 emit('海へ\n山へ');
 assert.deepEqual(h.state.hookChoices?.items.map(o=>o.text),['山へ','海へ']);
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
