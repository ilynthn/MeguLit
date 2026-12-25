// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 source.drawnPieces (TRUE REMEMBRANCE: 「…………」 and 「ガタン、」 stand in no row the offline script reader found; the game had
   drawn them in its message layer and the reader's box stayed empty). Where the engine's own report is the line, a line the script
   model does not know is still the line. Everywhere else the kernel rule stands: with a script model, a line it does not know is shown
   only when the selected stream carried it, so a system message the game draws in its message layer (「セーブしました。」) is not read
   out as dialogue in a game that has its own seed. */
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs');
const {seeded}=require('./helpers/kirikiri-seeded.cjs');

function play(t,profile){
 t.mock.timers.enable({apis:['setTimeout']});let now=100000;const events=[];
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now);
 clearInterval(hook.timer);hook.trace=()=>{};hook.send=()=>{};t.after(()=>hook.stop());
 hook.setProfile(profile);
 hook.setScriptModel([{records:['一行目の台詞です。','二行目の台詞です。'].map((text,index)=>({text,index,kind:'narration'}))}]);
 const tick=ms=>{now+=ms;t.mock.timers.tick(ms);},box={x0:56,y0:459,x1:748,y1:459,size:22,sw:804,sh:604};
 const draw=(line,nvl,text)=>{hook.pageLine({type:'hookEngineLine',engine:'krkr',phase:'begin',line,same:false,nvl,...box,count:0,text:''});tick(100);
  hook.pageLine({type:'hookEngineLine',engine:'krkr',phase:'end',line,same:false,nvl,...box,count:[...text].length,text});tick(3000);};
 /* the text stream says nothing; the engine reports what its message layer drew, once as an ADV sentence and once on a page */
 draw(1,false,'セーブしました。');draw(2,true,'ロードしました。');
 return events.filter(m=>typeof m.hookSource==='string'&&m.hookSource).map(m=>m.hookSource);
}

test('a game with its own seed: a line the engine drew that the script model does not know is not shown',t=>{
 const profile=seeded();assert.equal(profile.source.drawnPieces,false);assert.equal(profile.source.scriptSemantics,true);
 assert.deepEqual(play(t,profile),[]);
});

test('a game nobody calibrated (source.drawnPieces): what the message layer drew is the line, known to the script or not',t=>{
 const profile=Profiles.profileFor({engine:'kirikiri'});assert.equal(profile.source.drawnPieces,true);
 assert.deepEqual(play(t,profile),['セーブしました。','ロードしました。']);
});

/* 2026-12-24 live 沖縄スレイブアイランド (KiriKiri2): the selected stream was left for another one, whose last line (the sentence before) came as
   history and became the line on screen; and its 「。。」, every character twice, was taken for a line the engine had not drawn. */
function drawn(t){
 t.mock.timers.enable({apis:['setTimeout']});let now=100000;const events=[];
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now);
 clearInterval(hook.timer);hook.trace=()=>{};hook.send=()=>{};t.after(()=>hook.stop());
 hook.setProfile(Profiles.profileFor({engine:'kirikiri'}));
 const {DrawnPieces}=require('../core/drawn-pieces.cjs'),shown=[],h=Object.assign(Object.create(hook),{emitSource:text=>shown.push(text),originalTextFor:text=>text,gamePid:()=>7,lastSource:'',lastSourceAt:0});
 return {hook,h,pieces:new DrawnPieces(h,Symbol('draw')),shown,tick:ms=>{now+=ms;t.mock.timers.tick(ms);}};
}
test('the last line of a stream picked later is not the line on screen once the engine has drawn one',t=>{
 const {pieces,tick}=drawn(t);
 assert.equal(pieces.history(),false,'nothing drawn yet: the history line is all there is');
 pieces.stream('前の文です。','live');pieces.begin();tick(100);pieces.end('今の文です。');
 assert.equal(pieces.history(),true);
});
test('a late piece of the drawn sentence with every character twice is not a line of its own',t=>{
 const {pieces,shown,tick}=drawn(t);
 pieces.stream('静かだ。次だ。','live');pieces.begin();tick(100);pieces.end('静かだ。');shown.length=0;
 tick(400);pieces.stream('。。','live');tick(2000);
 assert.deepEqual(shown,[]);
 tick(2000);pieces.stream('別の行。','live');tick(2000);
 assert.deepEqual(shown,['別の行。'],'a row the engine never drew still comes');
});

/* 2026-12-24 cloud runs of two KiriKiri games: the drawn sentence was replaced 1.5 s later by a piece of itself with characters missing in
   between, and a ruby reading in the stream's row (ツッコミ over 悪いかよ) stayed the line's text, its characters placed nowhere. */
test('a late piece with characters missing between its parts is the drawn sentence, not a line of its own',t=>{
 const {pieces,shown,tick}=drawn(t);
 pieces.stream('静かだ。次だ。','live');pieces.begin();tick(100);pieces.end('静かだ。');tick(5000);shown.length=0;
 pieces.begin();tick(1200);pieces.end('「あー、だめ！そこ、先生が言ってたよ！」');pieces.stream('「生が言ってたよ！」','live');tick(2000);
 assert.deepEqual(shown,['「あー、だめ！そこ、先生が言ってたよ！」']);
});
test('a stream row holding a reading or a name besides the drawn sentence: the sentence is the line',t=>{
 for(const [row,said] of [['ツッコミ悪いかよ！！！」','悪いかよ！！！」'],['児童２児童２「ほんとだ。」','「ほんとだ。」']]){
  const {pieces,shown,tick}=drawn(t);
  pieces.begin();assert.equal(pieces.stream(row,'live'),false,'shown at once, nothing is known yet');tick(100);
  assert.equal(pieces.end(said),true);assert.deepEqual(shown,[said]);t.mock.timers.reset();
 }
});

/* 2026-12-25 (VM run, back to the title and Start again; hook-events 03:40:03.67 the row, 03:40:04.99 its first sentence drawn,
   03:40:05.18 "nothing drawn for the stream row, delivered as it is"): the reader changed to the sentences the game had not drawn yet. */
test('a row that waited while its first sentence was drawn does not take the place of that sentence',t=>{
 const {pieces,shown,tick}=drawn(t);
 const row='　十月もなかばを過ぎたばかりだ。街は日没を待って色彩を失う。人々は急いでいる。';
 pieces.stream('静かだ。次だ。','live');pieces.begin();tick(100);pieces.end('静かだ。');tick(5000);shown.length=0;
 pieces.begin();tick(700);assert.equal(pieces.stream(row,'live'),true);tick(1300);
 pieces.end('　十月もなかばを過ぎたばかりだ。');tick(3000);
 assert.deepEqual(shown,['　十月もなかばを過ぎたばかりだ。']);
 pieces.begin();tick(500);pieces.end('街は日没を待って色彩を失う。');tick(3000);
 assert.deepEqual(shown,['　十月もなかばを過ぎたばかりだ。','街は日没を待って色彩を失う。'],'the next sentence comes when the game draws it');
});
/* 2026-12-25 cloud run of a KiriKiri game: 「ああそうだよ悪いか！！ waits for a click, then 悪いかよ！！！」 goes on in the same row. The reader took it for two
   lines: the translation was that of the second half alone. */
function quotation(t,ends,stream){
 t.mock.timers.enable({apis:['setTimeout']});let now=100000;const events=[];
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now);
 clearInterval(hook.timer);hook.trace=()=>{};hook.send=()=>{};t.after(()=>hook.stop());
 hook.setProfile(Profiles.profileFor({engine:'kirikiri'}));
 const tick=ms=>{now+=ms;t.mock.timers.tick(ms);},box={x0:185,y0:476,x1:445,y1:476,size:23,sw:800,sh:600};
 ends.forEach(([text,same],i)=>{const line=i+1;
  hook.pageLine({type:'hookEngineLine',engine:'krkr',phase:'begin',line,same,nvl:false,...box,count:0,text:''});tick(100);
  if(stream)require('../core/drawn-pieces.cjs').of(hook)?.stream(text,'live');tick(500);
  hook.pageLine({type:'hookEngineLine',engine:'krkr',phase:'end',line,same,nvl:false,...box,count:[...text].length,text});tick(3000);});
 return events.filter(m=>typeof m.hookSource==='string'&&m.hookSource).map(m=>m.hookSource);
}
for(const stream of [false,true])test('a quotation the game draws in two goes grows into one line'+(stream?', with a stream that says its pieces':''),t=>{
 assert.deepEqual(quotation(t,[['「ああそうだよ悪いか！！',false],['悪いかよ！！！」',true],['「別に良いだろ」',false]],stream),
  ['「ああそうだよ悪いか！！','「ああそうだよ悪いか！！悪いかよ！！！」','「別に良いだろ」']);
});
test('a closed quotation, a new one, narration or a cleared page is a line of its own',t=>{
 for(const [first,next,same] of [['「一つ目だ。」','二つ目だ。',true],['「一つ目だ','「二つ目だ」',true],['一つ目だ。','二つ目だ。',true],['「一つ目だ','二つ目だ。',false]]){
  assert.deepEqual(quotation(t,[[first,false],[next,same]]),[first,next]);t.mock.timers.reset();
 }
});
/* 2026-12-25 (the same game on a slow machine, 05:54:47-05:54:50, sentence 05:54:49.196, the whole row 05:54:50.264) */
test('a row that reaches the reader after its first sentence was drawn does not take its place either',t=>{
 const {pieces,shown,tick}=drawn(t);
 pieces.stream('静かだ。次だ。','live');pieces.begin();tick(100);pieces.end('静かだ。');tick(5000);shown.length=0;
 pieces.begin();tick(900);pieces.end('　十月もなかばだ。');tick(200);pieces.stream('　十月もなかばだ。街は日没を待つ。','live');tick(3000);
 assert.deepEqual(shown,['　十月もなかばだ。']);
});
/* the first sentence of a run: the stream's row, then the engine's first line */
function firstRun(t,kept){
 t.mock.timers.enable({apis:['setTimeout']});let now=100000;const events=[],saved=[];
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now);
 clearInterval(hook.timer);hook.trace=()=>{};hook.send=()=>{};t.after(()=>hook.stop());hook.setProfile(Profiles.profileFor({engine:'kirikiri'}));
 hook.pid=7;hook.started='s';hook.learnedStorage={run:HookNative.runOf(7,'s'),load:l=>l==='pieces'?kept:null,save:(l,v)=>{saved.push([l,v]);return true;}};
 const {of}=require('../core/drawn-pieces.cjs'),tick=ms=>{now+=ms;t.mock.timers.tick(ms);},row='　十月もなかばだ。街は日没を待つ。';
 const waits=of(hook,Symbol('draw')).stream(row,'live');if(!waits)hook.emitSource(row,'live');
 const line=(phase,text='')=>hook.pageLine({type:'hookEngineLine',engine:'krkr',phase,line:1,same:false,nvl:false,x0:56,y0:459,x1:748,y1:459,size:22,sw:804,sh:604,count:[...text].length,text});
 tick(300);line('begin');tick(900);line('end','　十月もなかばだ。');tick(3000);
 return {shown:events.filter(m=>m.hookSource).map(m=>m.hookSource.trim()),saved};
}
test('the first sentence ever: the row stands until the game stops inside it, and that is kept for the next start',t=>{
 const r=firstRun(t,null);assert.equal(r.shown.at(-1),'十月もなかばだ。');assert.deepEqual(r.saved,[['pieces','v=1 split=1']]);
});
test('the next start of the game shows only the drawn sentence from its first one on',t=>{
 const r=firstRun(t,'v=1 split=1');assert.deepEqual(r.shown,['十月もなかばだ。']);assert.deepEqual(r.saved,[]);
});
