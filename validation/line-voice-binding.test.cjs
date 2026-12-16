// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const gv=require('../services/game-voice.cjs'),saved=require('../services/saved-line-voice.cjs');
const sentences=require('../services/saved-sentences.cjs'),store=require('../services/store.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const text='「また会えたね」';
const clip=n=>Buffer.concat([Buffer.from('OggS'),Buffer.alloc(32,n)]);
function rig(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'line-voice-'));
 t.after(()=>{db.close();gv._reset();fs.rmSync(root,{recursive:true,force:true});});
 const db=store.openStore(root);
 const game=(id,refs)=>{
  const dir=path.join(root,id),exe=path.join(dir,'game.exe');
  fs.mkdirSync(dir);
  for(const [ref,n] of Object.entries(refs))fs.writeFileSync(path.join(dir,ref+'.ogg'),clip(n));
  db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id,id,exe);
  const reader={gameId:id,gameExe:exe,gal:{hooks:{semanticBinding:{id:'kirikiri',exe},state:{hookActive:true,hookSource:text,hookSequence:1}}}};
  const scan=(voices,lines=voices.map(()=>text))=>gv.scan(root,dir,{engine:'kirikiri',scenes:[{lines,voices}]});
  const save=()=>sentences.save(db,{gameId:id,text}).id;
  return {dir,exe,reader,scan,save};
 };
 const a=game('a',{one:1,two:2}),b=game('b',{one:3});
 return {root,a,b,db};
}

test('the active and saved game select their own copy of the same text after a restart and a rescan',async t=>{
 const {root,a,b}=rig(t);
 a.scan(['one']);b.scan(['one']);
 const id=b.save();
 gv._reset();
 assert.deepEqual(gv.find(root,text,b.reader)?.data,clip(3));
 assert.deepEqual(gv.find(root,text,a.reader)?.data,clip(1));
 assert.equal(gv.find(root,text),null);
 assert.deepEqual((await saved.play(root,{id,reader:a.reader}))?.data,clip(3));
 a.scan(['two']);gv._reset();
 assert.deepEqual(gv.find(root,text,b.reader)?.data,clip(3));
 assert.deepEqual(gv.find(root,text,a.reader)?.data,clip(2));
 assert.deepEqual((await saved.play(root,{id}))?.data,clip(3));
});
test('same-game collisions include absent files and explicit silence; the same reference twice remains usable',t=>{
 const {root,a}=rig(t);
 const lines=[text,'花「また会えたね！」'];
 for(const refs of [['one','two'],['two','one'],['one','missing'],['one',null],[null,'two']]){
  a.scan(refs,lines);
  assert.equal(gv.find(root,text,a.reader),null,JSON.stringify(refs));
  assert.equal(gv.voiceState(root,text,a.reader),null);
  assert.equal(gv.entry(root,text),null);
 }
 a.scan(['two','two'],lines);
 assert.deepEqual(gv.find(root,text,a.reader)?.data,clip(2));
});
test('a silent game, a scoped recording and a game with an unrelated script cue never borrow from one another',async t=>{
 const {root,a,b}=rig(t);
 a.scan(['one']);b.scan([null,'one'],[text,'「ボイス確認」']);
 const id=b.save();
 assert.equal(gv.find(root,text,b.reader),null);
 assert.deepEqual(saved.has(root,[{id}]),[false]);
 assert.equal(await saved.play(root,{id}),null);
 assert.deepEqual(gv.find(root,text,a.reader)?.data,clip(1));
 const other='声を覚えていてね。';
 assert.equal(gv.remember(root,other,clip(4),{game:gv.gameKey(b.dir)}),true);
 assert.equal(gv.find(root,other,a.reader),null);
 assert.equal(gv.remember(root,other,clip(5),{game:gv.gameKey(a.dir)}),true);
 gv._reset();
 assert.deepEqual(gv.find(root,other,b.reader)?.data,clip(4));
 assert.deepEqual(gv.find(root,other,a.reader)?.data,clip(5));
});
test('the selected script line overrides an ambiguous index and the saved cue survives fast-forward and restart',async t=>{
 const {root,a,db}=rig(t);
 a.scan(['one','two']);
 const h=new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>5000);
 clearInterval(h.timer);t.after(()=>clearTimeout(h.choiceTimer));
 h.profile={source:{scriptSemantics:true,scriptReading:true}};
 h.trace=h.locateChoices=()=>{};h.enabled=true;
 h.semanticBinding=a.reader.gal.hooks.semanticBinding;a.reader.gal.hooks=h;
 const records=['葵','凛'].flatMap((speaker,i)=>[{kind:'speaker-name',text:speaker},{kind:'dialogue',text,speaker,voice:i?'two':'one'}])
  .map((r,index)=>({...r,index,id:'scene:'+index}));
 h.setScriptModel([{records}]);
 h.emitSource('凛\n'+text,'live','',0,{type:'hookSource'});
 const id=a.save();
 await saved.attach({root,reader:a.reader},id,text);
 h.setScriptModel([{records}]); // A load discards the previous scene cursor.
 h.emitSource('葵\n'+text,'live','',0,{type:'hookSource'});
 gv._reset();
 const rec=JSON.parse(db.prepare('SELECT original FROM saved_sentences WHERE id=?').get(id).original).voice;
 assert.equal(rec.ref,'two');
 assert.equal(rec.lineId,'scene:3');
 assert.deepEqual((await saved.play(root,{id,reader:a.reader})).data,clip(2));
 assert.deepEqual(gv.find(root,text,a.reader)?.data,clip(1));
});
test('conflicting voice tracks cannot be filled in from an unrelated scan or recorded loopback after restart',async t=>{
 const {root,a}=rig(t);
 a.scan(['one']);
 const id=a.save(),s=a.reader.gal.hooks.state;
 Object.assign(s,{hookScriptReading:true,hookScriptFields:{text,id:'unknown',voice:'unknown'}});
 a.reader.gal.gameMedia=async()=>({matched:true,audio:{data:clip(7).toString('base64')}});
 await saved.attach({root,reader:a.reader},id,text);
 gv._reset();
 assert.deepEqual(saved.has(root,[{id}]),[false]);
 assert.equal(await saved.play(root,{id}),null);
});
test('a missing saved take stays missing instead of advertising another take with the same words',async t=>{
 const {root,a,db}=rig(t);
 a.scan(['one']);
 const id=a.save(),voice={kind:'scan',g:gv.gameKey(a.dir),ref:'removed'};
 db.prepare('UPDATE saved_sentences SET original=? WHERE id=?').run(JSON.stringify({voice}),id);
 assert.equal(await saved.play(root,{id}),null);
 assert.deepEqual(saved.states(root,[{id}]),['GAME_VOICE_GONE']);
 assert.deepEqual(JSON.parse(db.prepare('SELECT original FROM saved_sentences WHERE id=?').get(id).original).voice,voice);
});
test('a confirmed model event works without enabling script reading; a guessed cursor cannot select a remote take',t=>{
 const {root,a}=rig(t);
 const h=new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>5000);
 clearInterval(h.timer);t.after(()=>clearTimeout(h.choiceTimer));
 h.profile={source:{scriptSemantics:true,scriptReading:false}};
 h.trace=h.locateChoices=()=>{};h.enabled=true;
 h.semanticBinding=a.reader.gal.hooks.semanticBinding;a.reader.gal.hooks=h;
 const other='「ただいま」';
 const scene=(id,voice)=>({records:[{kind:'dialogue',text,voice,id,index:0}]});
 h.setScriptModel([scene('a','one'),{records:[{kind:'dialogue',text:other,voice:'two',id:'other',index:0}]},scene('b','two')]);
 h.emitSource(other,'live');
 assert.ok(!h.state.hookScriptReading);
 assert.deepEqual(gv.find(root,other,a.reader)?.data,clip(2));
 h.emitSource(text,'live');
 assert.equal(gv.find(root,text,a.reader),null);
});
test('an unresolved saved game never adopts a different installed game on a matching text',async t=>{
 const {root,a,db}=rig(t);
 a.scan(['one']);
 const id=sentences.save(db,{gameId:'missing',text}).id;
 assert.equal(await saved.play(root,{id}),null);
 assert.deepEqual(saved.has(root,[{id}]),[false]);
});
test('the same basename in two folders requires the actual voice path',t=>{
 const {root,a}=rig(t);
 for(const [dir,n] of [['first',6],['second',7]]){
  fs.mkdirSync(path.join(a.dir,dir));fs.writeFileSync(path.join(a.dir,dir,'take.ogg'),clip(n));
 }
 const s=a.reader.gal.hooks.state;
 s.hookScriptReading=true;
 s.hookScriptFields={text,id:'row',voice:'voice/second/take.ogg'};
 assert.deepEqual(gv.find(root,text,a.reader)?.data,clip(7));
 for(const ref of ['take','other/take']){
  s.hookScriptFields.voice=ref;
  assert.equal(gv.find(root,text,a.reader),null);
 }
});

// Both scenes can spell the same visible sentence even when that sentence
// never appears verbatim in the index. Exercise the real selection and save.
const expanded='「凛、また会えたね」';
const slot=(voice,ref='player')=>({text:'「、また会えたね」',refs:[{ref,start:1,end:1}],voice});
const branch=(voice,name)=>({text:'「'+name+'、また会えたね」',branches:[{start:1,end:2,options:[name,'凛']}],voice});
function expandedLine(t,rows,reading=true){
 const {root,a,db}=rig(t);
 a.scan(['one'],[expanded]); // There is a tempting, but unverified, text-only hit.
 const h=new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>5000);
 clearInterval(h.timer);t.after(()=>clearTimeout(h.choiceTimer));
 h.profile={source:{scriptSemantics:true,scriptReading:reading}};
 h.trace=h.locateChoices=()=>{};h.enabled=true;
 h.semanticBinding=a.reader.gal.hooks.semanticBinding;a.reader.gal.hooks=h;
 h.setScriptModel(rows.map((r,i)=>({records:[{kind:'dialogue',id:'scene:'+i,index:0,...r}]})));
 h.emitSource(expanded,'live','',1,{type:'hookSource'});
 assert.equal(h.state.hookSource,expanded);
 return {root,a,db,h};
}
test('substituted dialogue in different scenes never borrows the first take for an identical name',t=>{
 const {root,a}=expandedLine(t,[slot('one'),slot('two','friend')]);
 assert.equal(gv.find(root,expanded,a.reader),null);
});
test('a voiced template and a silent one remain unresolved even without script reading enabled',t=>{
 const {root,a}=expandedLine(t,[slot('one'),slot(null)],false);
 assert.equal(gv.find(root,expanded,a.reader),null);
});
test('two different authored branches expanding to the same body cannot choose the first recording',t=>{
 const {root,a}=expandedLine(t,[branch('one','澪'),branch('two','葵')]);
 assert.equal(gv.find(root,expanded,a.reader),null);
});
test('a literal and a fully authored alternate spelling cannot identify different recordings',t=>{
 const {root,a}=expandedLine(t,[{text:expanded,voice:'one'},branch('two','葵')]);
 assert.equal(gv.find(root,expanded,a.reader),null);
});
test('an ambiguous substituted sentence stays unvoiced across saving, page advance and restart',async t=>{
 const next='「もう行かないと」';
 const {root,a,db,h}=expandedLine(t,[slot('one'),slot('two'),{text:next,voice:'one'}]);
 const id=sentences.save(db,{gameId:'a',text:expanded}).id;
 await saved.attach({root,reader:a.reader},id,expanded);
 h.emitSource(next,'live','',1,{type:'hookSource'});
 assert.equal(h.state.hookSource,next);
 gv._reset();
 assert.deepEqual(saved.has(root,[{id}]),[false]);
 assert.equal(await saved.play(root,{id}),null);
});
test('an identical take in both scenes stays available for a substituted line',t=>{
 const {root,a}=expandedLine(t,[slot('two'),slot('two','friend')]);
 assert.deepEqual(gv.find(root,expanded,a.reader)?.data,clip(2));
});
test('a broader placeholder, a different suffix and a non-body do not disqualify a specific take',t=>{
 const broad={text:'「」',refs:[{ref:'any',start:1,end:1}],voice:'one'};
 const unrelated={...slot('one'),text:'「、また帰ったね」'};
 const {root,a}=expandedLine(t,[broad,slot('two'),unrelated,{...slot('one'),kind:'template'}]);
 assert.deepEqual(gv.find(root,expanded,a.reader)?.data,clip(2));
});
test('an exact dialogue line keeps its own recording when a generic slot would fit',t=>{
 const {root,a}=expandedLine(t,[slot('one'),{text:expanded,voice:'two'}]);
 assert.deepEqual(gv.find(root,expanded,a.reader)?.data,clip(2));
});
