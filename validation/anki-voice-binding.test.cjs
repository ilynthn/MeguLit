// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Reader}=require('../services/reader.cjs'),{Anki}=require('../core/anki.cjs');
const store=require('../services/store.cjs'),gv=require('../services/game-voice.cjs'),saved=require('../services/saved-line-voice.cjs');
const {AnkiReviewer}=require('../services/anki-review.cjs');
const media=require('../core/anki-media-cache.cjs');
const original='「また会えたね」';
const clip=n=>Buffer.concat([Buffer.from('OggS'),Buffer.alloc(40,n)]);

function rig(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'anki-line-'));
 const first=path.join(root,'first'),second=path.join(root,'second');
 const db=store.openStore(root),requests=[],notes=[];
 t.after(()=>{db.close();gv._reset();fs.rmSync(root,{recursive:true,force:true});});
 for(const [id,dir,n] of [['a',first,1],['b',second,3]]){
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,'take.ogg'),clip(n));
  fs.writeFileSync(path.join(dir,'again.ogg'),clip(n+1));
  db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id,id,path.join(dir,'game.exe'));
 }
 const state={hookActive:true,hookSequence:8,hookSource:original,hookScriptReading:true,
  hookScriptId:'line-8',hookScriptFields:{kind:'dialogue',text:original,id:'line-8',voice:'take.ogg'}};
 const gameExe=path.join(first,'game.exe'),hooks={state,semanticBinding:{id:'kirikiri',exe:gameExe}};
 const learning={word:async args=>({sentence:args.text,base:'会う',surface:'会えた',reading:'あう',meaning:'meet',pitch:[]})};
 const config={ankiGameMedia:true,ankiAudio:false,ankiVoiceIsolate:false,ankiDeck:'test',ankiModel:'test'};
 const reader=Object.assign(Object.create(Reader.prototype),{root,gameId:'a',gameExe,
  runtime:{config:()=>config,learning:()=>learning,emit:()=>{}},
  gal:{hooks,gameFrame:async()=>'picture',gameMedia:async()=>null},
  sentenceTranslation:()=>({translation:'',translationSource:''}),
  prepareMiningModel:async()=>{},invoke:async()=>({entries:[{id:9,spellings:['会う'],readings:['あう']}]})});
 // Use the real card builder. All AnkiConnect I/O terminates here.
 t.mock.method(Anki.prototype,'prepareModel',async()=>({available:['Word','Meaning','Sentence','SentenceAudio','Game','Screenshot'],owned:true}));
 t.mock.method(Anki.prototype,'findScopedNotes',async()=>[]);
 t.mock.method(Anki.prototype,'call',async function(c,action,params){
  if(action==='storeMediaFile'){requests.push(params);media.write(this.mediaDir,params.filename,params.data);return params.filename;}
  if(action==='addNote'){notes.push(params.note);return 14;}
  if(action==='findNotes')return [];
  if(action==='createDeck')return 1;
  throw Error('unexpected mock call '+action);
 });
 const advance=()=>{
  state.hookSequence++;state.hookScriptId='line-9';state.hookScriptFields.id='line-9';state.hookScriptFields.voice='again.ogg';
 };
 const mine=(args={})=>reader.v4('anki',{entryId:9,text:original,start:3,end:5,...args});
 const audio=()=>requests.filter(r=>r.filename.startsWith('megulit_g_')).map(r=>Buffer.from(r.data,'base64'));
 const row=()=>db.prepare('SELECT game_id,text,original FROM saved_sentences').get();
 return {root,db,reader,first,second,learning,hooks,state,notes,requests,config,advance,mine,audio,row};
}

for(const scanned of [true,false]){
 test(scanned?'E454 the card uses scanned speech over a matched recording and keeps the AI note':
  'E454 the card keeps the matched recording when the line has no known script cue',async t=>{
  const {reader,root,first,state,mine,notes,audio,requests}=rig(t);
  state.hookScriptFields=null;
  state.hookScriptReading=false;
  if(scanned)gv.scan(root,first,{engine:'kirikiri',scenes:[{lines:[original],voices:['again']}]});
  reader.gal.gameMedia=async()=>({matched:true,audio:{data:clip(7).toString('base64')}});
  await mine({aiNote:{kind:'summary',text:'再次见面'}});
  assert.deepEqual(audio(),[clip(scanned?2:7)]);
  const media=requests.find(r=>r.filename.startsWith('megulit_g_'));
  assert.ok(notes[0].fields.SentenceAudio.includes(media.filename));
  assert.match(notes[0].fields.Meaning,/AI 归纳义项.*再次见面/);
 });
}

test('mining freezes the source game and take before dictionary and audio work can advance the reader',async t=>{
 const {root,db,reader,second,learning,hooks,advance,mine,audio,row,notes}=rig(t);
 const word=learning.word;
 learning.word=async args=>{
  advance();reader.gameId='b';reader.gameExe=path.join(second,'game.exe');hooks.semanticBinding.exe=reader.gameExe;
  return word(args);
 };
 await mine();
 assert.deepEqual(audio(),[clip(1)]);
 assert.equal(notes[0].fields.Game,'a');
 assert.equal(row().game_id,'a');
 const v=JSON.parse(row().original).voice;
 assert.equal(v.ref,'take');
 assert.equal(v.lineId,'line-8');
 const example=db.prepare('SELECT game_id,original FROM examples').get();
 assert.equal(example.game_id,'a');
 assert.equal(JSON.parse(example.original).voice.ref,'take');
 gv._reset();
 assert.deepEqual((await saved.play(root,{id:1})).data,clip(1));
});
for(const [engine,prefix] of [['kirikiri',''],['tyrano','data/sound/']]){
 test(engine+' keeps the chapter of a repeated voice path for the card and the saved take',async t=>{
  const {first,hooks,state,mine,audio,root,reader}=rig(t);
  const {writeTree}=require('./helpers/engine-fixtures.cjs');
  writeTree(first,{
   [prefix+'part1/v/line.ogg']:clip(1),
   [prefix+'part2/v/line.ogg']:clip(2),
   [prefix+'part1/v/only.ogg']:clip(3),
  });
  hooks.semanticBinding.id=engine;
  state.hookScriptFields.voice='part2/v/line.ogg';
  await mine();
  assert.deepEqual(audio(),[clip(2)]);
  state.hookScriptFields.voice='part1/v/line.ogg';
  assert.deepEqual(gv.find(root,original,reader)?.data,clip(1));
  state.hookScriptFields.voice='v/only';
  assert.deepEqual(gv.find(root,original,reader)?.data,clip(3));
  for(const ref of ['v/line.ogg','line.ogg','other/v/line.ogg','part2/v/only.ogg','part1/v/only.mp3']){
   state.hookScriptFields.voice=ref;
   assert.equal(gv.find(root,original,reader),null);
  }
  gv._reset();
  assert.deepEqual((await saved.play(root,{id:1}))?.data,clip(2));
 });
}
// The capture helper receives storage names but only writes their basenames.
function coldRig(t){
 const vc=require('../services/voice-cold.cjs'),r=rig(t),{root,first}=r;
 const hook=vc.HOOKS.kirikiri,out=path.join(root,'capture'),voice=path.join(out,'voice');
 fs.mkdirSync(voice,{recursive:true});
 t.mock.method(hook,'outDir',()=>voice);
 t.mock.method(hook,'wantFile',()=>path.join(out,'want.txt'));
 const exe=path.join(first,'game.exe'),pe=Buffer.alloc(4096);
 pe.writeUInt32LE(0x80,0x3c);pe.writeUInt16LE(0x14c,0x84);fs.writeFileSync(exe,pe);
 vc.consider.anyPlatform=true;
 t.after(()=>{delete vc.consider.anyPlatform;});
 async function capture(refs){
  const wanted=[];
  vc._setRunner((job,seconds,done)=>{
   for(const name of fs.readFileSync(hook.wantFile(),'utf8').split('\n').filter(Boolean)){
    wanted.push(name);
    const file=path.join(voice,path.basename(name));
    if(name.endsWith('.ogg')&&!fs.existsSync(file))fs.writeFileSync(file,clip(6));
   }
   done('done');
  },()=>false);
  const finished=new Promise(resolve=>{const off=vc.onDone((job,result)=>{off();resolve(result);});});
  assert.ok(vc.consider(root,{executable:exe,dir:first,engine:'kirikiri'},refs,{force:true}));
  const status=await finished;
  assert.equal(status,wanted.length?'done':'empty');
  gv._reset();
  return wanted;
 }
 return {...r,voice,capture};
}
test('KiriKiri cold scan keeps the storage path for playback, mining and replay after restart',async t=>{
 const {root,first,state,mine,reader,audio,capture}=coldRig(t);
 const scan=()=>gv.scan(root,first,{engine:'kirikiri',scenes:[{lines:[original],voices:['v/cold01']}]});
 const wanted=await capture(scan().missing);
 assert.deepEqual(wanted,['v/cold01.ogg','v/cold01.opus']);
 fs.writeFileSync(path.join(root,'capture','want.txt'),'ev01.png\n');
 assert.equal(scan().found,1);
 state.hookScriptFields.voice='v/cold01.ogg';
 assert.deepEqual(gv.find(root,original,reader)?.data,clip(6));
 await mine();
 assert.deepEqual(audio(),[clip(6)]);
 gv._reset();
 assert.deepEqual((await saved.play(root,{id:1}))?.data,clip(6));
});
test('a cold cache slot cannot be reassigned to a sibling chapter, old file or another extension',async t=>{
 const {first,voice,capture}=coldRig(t);
 fs.writeFileSync(path.join(voice,'old.ogg'),clip(3));
 await capture(['part1/v/cold02.ogg','part1/v/old','part2/v/duplicate','part1/v/duplicate']);
 assert.deepEqual(await capture(['part2/v/cold02.ogg']),[]);
 const cat=gv.catalog(first,true);
 assert.deepEqual(cat.get('part1/v/cold02.ogg')?.(),clip(6));
 for(const ref of ['part2/v/cold02.ogg','part1/v/cold02.wav','other/cold02','part1/v/old.ogg',
  'part1/v/duplicate.ogg','part2/v/duplicate.ogg'])assert.equal(cat.get(ref),null,ref);
 assert.deepEqual(cat.get('old')(),clip(3));
});
test('an exact cold storage path cannot acquire a different prefix or accept unsafe paths',async t=>{
 const {first,capture}=coldRig(t);
 assert.deepEqual(await capture(['v\\cold03.ogg','../take','/take','C:/take','voice\nother','v/./take']),['v/cold03.ogg']);
 const cat=gv.catalog(first,true);
 assert.deepEqual(cat.get('v/cold03.ogg')?.(),clip(6));
 assert.equal(cat.get('other/v/cold03.ogg'),null);
});
test('an exact RenPy voice in an archive reaches both the card and the saved line after a restart',async t=>{
 const {root,first,hooks,state,mine,audio,row,reader,notes,requests}=rig(t);
 const {rpa,writeTree}=require('./helpers/engine-fixtures.cjs');
 const mp3=Buffer.concat([Buffer.from('ID3'),Buffer.alloc(48,7)]);
 writeTree(first,{'game/archive.rpa':rpa({
  'part1/v/take.mp3':Buffer.concat([Buffer.from('ID3'),Buffer.alloc(48,6)]),
  'part2/v/take.ogg':clip(5),'part2/v/take.mp3':mp3,
 })});
 hooks.semanticBinding.id='renpy';
 state.hookScriptFields.voice='part2\\v\\take.mp3';
 const studyLine=reader.studyLine={text:'We meet again.',original,hookSequence:8};
 const {id}=await reader.v4('ankiScreenshot',{});
 state.hookSequence++;
 state.hookScriptFields.voice='part1/v/take.mp3';
 await mine({screenshotId:id,text:studyLine.text,studyLine});
 assert.deepEqual(audio(),[mp3]);
 const stored=requests.find(r=>r.filename.endsWith('.mp3'));
 assert.ok(stored&&notes[0].fields.SentenceAudio.includes(stored.filename));
 assert.equal(JSON.parse(row().original).voice.lineId,'line-8');
 gv._reset();
 assert.deepEqual(saved.has(root,[{id:1}]),[true]);
 assert.deepEqual((await saved.play(root,{id:1}))?.data,mp3);
});
test('a RenPy voice with a loose replacement resolves its whole path, never a sibling, root file or other extension',t=>{
 const {root,first,hooks,state,reader}=rig(t);
 const {rpa,writeTree}=require('./helpers/engine-fixtures.cjs');
 writeTree(first,{'game/data.rpa':rpa({'part2/v/take.ogg':clip(7)},{version:'2.0'}),
  'game/part1/v/take.ogg':clip(4),'game/part2/v/take.ogg':clip(5)});
 hooks.semanticBinding.id='renpy';
 function hear(voice){state.hookScriptFields.voice=voice;return gv.find(root,original,reader)?.data;}
 assert.deepEqual(hear('part2/v/take.ogg'),clip(5));
 assert.deepEqual(hear('part1/v/take.ogg'),clip(4));
 assert.equal(hear('part3/v/take.ogg'),undefined);
 assert.equal(hear('part1/v/take.wav'),undefined);
 assert.equal(hear('../take.ogg'),undefined);
 assert.equal(hear('take.ogg'),undefined);
});
test('two RenPy archives with conflicting takes are silent, while a unique old-format take still plays',t=>{
 const {root,first,hooks,state,reader}=rig(t);
 const {rpa,writeTree}=require('./helpers/engine-fixtures.cjs');
 writeTree(first,{'game/a.rpa':rpa({'v/take.ogg':clip(4),'v/direct.ogg':clip(7)},{version:'2.0'}),
  'game/b.rpa':rpa({'v/take.ogg':clip(6)})});
 hooks.semanticBinding.id='renpy';
 state.hookScriptFields.voice='v/take.ogg';
 assert.equal(gv.find(root,original,reader),null);
 state.hookScriptFields.voice='v/direct.ogg';
 assert.deepEqual(gv.find(root,original,reader)?.data,clip(7));
});
test('the lookup snapshot keeps the same-text take even if the next line has already appeared',async t=>{
 const {reader,advance,mine,audio}=rig(t);
 const {id}=await reader.v4('ankiScreenshot',{});
 advance();
 await mine({screenshotId:id});
 assert.deepEqual(audio(),[clip(1)]);
});
test('a lookup can bind the line even if the game window did not yield a screenshot',async t=>{
 const {reader,advance,mine,audio}=rig(t);
 reader.gal.gameFrame=async()=>null;
 const {id}=await reader.v4('ankiScreenshot',{});
 advance();
 await mine({screenshotId:id});
 assert.deepEqual(audio(),[clip(1)]);
});
test('a second card uses the new take without replacing the first saved line',async t=>{
 const {root,advance,mine,audio,db}=rig(t);
 await mine();advance();await mine();
 assert.deepEqual(audio(),[clip(1),clip(2)]);
 assert.equal(JSON.parse(db.prepare('SELECT original FROM examples').get().original).voice?.ref,'again');
 assert.deepEqual((await saved.play(root,{id:1})).data,clip(1));
});
test('the upper study line is the example while its server-confirmed source and event own the voice',async t=>{
 const {reader,mine,audio,row,notes}=rig(t);
 const studyLine=reader.studyLine={text:'We meet again.',original,hookSequence:8};
 await mine({text:studyLine.text,studyLine:{...studyLine,ref:'again',voice:'again'},voice:'again'});
 assert.equal(notes[0].fields.Sentence,studyLine.text);
 assert.equal(row().text,studyLine.text);
 assert.deepEqual(audio(),[clip(1)]);
 assert.equal(JSON.parse(row().original).voice.ref,'take');
});
for(const reason of ['preview','history','wrong event','unvoiced','several tracks','expired lookup','unmatched audio']){
 test('no previous or future take reaches a card or saved replay on '+reason,async t=>{
  const {root,reader,first,hooks,state,mine,audio,row}=rig(t);
  gv.scan(root,first,{engine:'kirikiri',scenes:[{lines:[original],voices:['again']}]});
  const args={};
  if(reason==='preview')state.hookSourcePreview=true;
  if(reason==='history')state.hookSourceOrigin='history';
  if(reason==='wrong event'){
   reader.studyLine={text:original,original,hookSequence:8};
   args.studyLine={text:original,original,hookSequence:7};
  }
  if(reason==='unvoiced')state.hookScriptFields.voice=null;
  if(reason==='expired lookup')args.screenshotId='expired';
  if(reason==='several tracks')state.hookScriptFields.voiceTracks=[{voice:'take.ogg'},{voice:'again.ogg'}];
  if(reason==='unmatched audio'){
   hooks.semanticBinding.id=null;state.hookScriptReading=false;state.hookScriptFields=null;
   gv.scan(root,first,{engine:'kirikiri',scenes:[]});
  }
  reader.gal.gameMedia=async()=>({matched:reason!=='unmatched audio',audio:{data:clip(7).toString('base64'),ext:'.ogg'}});
  await mine(args);
  assert.deepEqual(audio(),[]);
  assert.equal(JSON.parse(row().original).voice.kind,'none');
  gv._reset();
  assert.equal(await saved.play(root,{id:1}),null);
 });
}
test('an explicit silent update clears an existing same-text note while an ordinary update preserves old media',async t=>{
 const {reader,state,notes,mine}=rig(t);
 t.mock.method(Anki.prototype,'findScopedNotes',async()=>[14]);
 t.mock.method(Anki.prototype,'call',async(c,action,params)=>{
  if(action==='notesInfo')return [{fields:{Sentence:{value:original},SentenceAudio:{value:'[sound:old.ogg]'}}}];
  if(action==='updateNoteFields')notes.push(params.note);
 });
 state.hookScriptFields.voice=null;
 await mine();
 assert.equal(notes[0].fields.SentenceAudio,'');
 await new Anki().save({surface:'会う',sentence:original},reader.runtime.config(),null,'old',{});
 assert.ok(!Object.hasOwn(notes[1].fields,'SentenceAudio'));
});
test('an identical sentence in another game does not inherit the previous game audio or screenshot',async t=>{
 const {reader,notes}=rig(t);
 t.mock.method(Anki.prototype,'findScopedNotes',async()=>[14]);
 t.mock.method(Anki.prototype,'call',async(c,action,params)=>{
  if(action==='notesInfo')return [{fields:{Sentence:{value:original},Game:{value:'a'}}}];
  if(action==='updateNoteFields')notes.push(params.note);
 });
 await new Anki().save({surface:'会う',sentence:original},reader.runtime.config(),null,'old',{gameTitle:'b'});
 assert.equal(notes[0].fields.Game,'b');
 assert.equal(notes[0].fields.SentenceAudio,'');
 assert.equal(notes[0].fields.Screenshot,'');
});
test('an ambiguous old WAV without a saved line id survives review unchanged',async t=>{
 const {root,db}=rig(t);
 const wav=require('../core/voice-trim.cjs').wav(new Int16Array(8000).fill(1234),8000);
 const name='megulit_g_abcd.wav',dir=media.dirFor(root);
 media.write(dir,name,wav.toString('base64'));
 const reviewer=new AnkiReviewer({db,config:{},mediaDir:dir,voiceCheck:async()=>null,speak:async()=>({data:clip(9).toString('base64')})});
 const writes=[];reviewer.call=async(action,params)=>{if(action==='storeMediaFile')writes.push(params.filename);};
 const result=await reviewer.withMedia('<span class="tm-jp">'+original+'</span><span class="tm-play">[sound:'+name+']</span>');
 assert.deepEqual(writes,[]);
 assert.ok(result.includes(wav.toString('base64')));
});
test('a verified WAV from the script is not replaced by a text-only cue when reviewing after restart',async t=>{
 const {root,db,first,state,requests,mine}=rig(t);
 const wav=require('../core/voice-trim.cjs').wav(new Int16Array(8000).fill(1234),8000);
 fs.writeFileSync(path.join(first,'actual.wav'),wav);state.hookScriptFields.voice='actual.wav';
 await mine();
 const name=requests.find(r=>r.filename.endsWith('.wav')).filename;
 const reviewer=new AnkiReviewer({db,config:{},mediaDir:media.dirFor(root),voiceCheck:async()=>false,gameVoice:async()=>({data:clip(3)})});
 const writes=[];reviewer.call=async(action,params)=>{if(action==='storeMediaFile')writes.push(params);};
 const html='<span class="tm-jp">'+original+'</span><span class="tm-play">[sound:'+name+']</span>';
 const result=await reviewer.withMedia(html);
 assert.deepEqual(writes,[]);
 assert.ok(result.includes(wav.toString('base64')));
});
