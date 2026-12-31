// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (a player): the game was on the next sentence and MeguLit still showed the one before. New sentences that look like the page
   drawn again, like a line drawn again, or like the last line in kana were dropped, and so were those that came while the text window was
   away. The rules themselves are pinned in page-text, line-once, repeated-line-page-turn, settings-skip-noise and island-relayout-log. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {HookNative}=require('../core/hook-native.cjs'),{GalNative}=require('../core/gal-native.cjs'),Profiles=require('../core/profiles/index.cjs');

function hook(t){
 let now=1e6;const shown=[];
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-next-line-log'},m=>{if(typeof m?.hookSource==='string'&&m.hookSource)shown.push(m.hookSource);},()=>{},()=>now);
 h.trace=()=>{};h.send=()=>{};h.artLocate=()=>{};h.process=require('./helpers/hook-bridge-child.cjs')();h.state={...h.state,hookActive:true,receivedText:true};
 h.wordReadings=w=>({東京:['とうきょう'],今日:['きょう','こんにち'],気持:['きもち']})[w];
 t.after(()=>h.stop());
 return {h,shown,tick:ms=>{now+=ms;},say(text,ms=1500){now+=ms;h.emitSource(text,'live');}};
}

test('「本当にありがとう。」 after 「ありがとう。」 is the next line',t=>{
 const f=hook(t),lines=['「どうぞ」','ありがとう。','本当にありがとう。','どういたしまして。'];
 for(const s of lines)f.say(s);assert.deepEqual(f.shown,lines);
});
test('a line said again after an answer is read (A, B, A)',t=>{
 const f=hook(t),lines=['どうしたんですか？','なんでもないです。','どうしたんですか？'];
 for(const s of lines)f.say(s);assert.deepEqual(f.shown,lines);
});
test('two earlier lines said as one sentence, with another line since, are read',t=>{
 const f=hook(t),lines=['そうだったのか。','なるほどね。','（少し考える）','そうだったのか。なるほどね。'];
 for(const s of lines)f.say(s);assert.deepEqual(f.shown,lines);
});
test('the line that stands, sent again with its speaker in front, is no next line; a sentence that quotes it is',t=>{
 const f=hook(t);for(const s of ['「また来て…」','鈴木「また来て…」','佐藤「また来て…」','彼は「また来て…」と言った。','窓を開けた。'])f.say(s);
 assert.deepEqual(f.shown,['「また来て…」','彼は「また来て…」と言った。','窓を開けた。']);
});

/* an engine that tells where its lines stand: the text a moment before its place, as KiriKiri sends them */
function placed(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-next-')),native=new GalNative({native:dir,hook:dir,config:dir,logs:dir},0,()=>{});
 clearInterval(native.hooks.timer);clearInterval(native.artScanTimer);t.after(()=>{native.placement.stop();native.hooks.stop();fs.rmSync(dir,{recursive:true,force:true});});
 t.mock.timers.enable({apis:['setTimeout']});let now=1000,seq=0;const h=native.hooks,read=[],pages=[];h.now=()=>now;h.trace=()=>{};
 h.notify=m=>{if(typeof m.hookSource==='string'&&m.hookSource)read.push(m.hookSource);};const emit=h.emit;h.emit=m=>{if(m.type==='hookPage')pages.push(m.same);return emit.call(h,m);};
 const P=native.placement;P.profile=Profiles.profileFor({engine:'majiro',exe:'game.exe'});P.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:1920,clientHeight:1080}});
 return {native,read,pages,tick(ms){now+=ms;t.mock.timers.tick(ms);},say(text,x=312,y=908,cleared=true){if(seq&&cleared)P.hook({type:'hookCharRects',engine:'majiro',line:seq,hidden:false,retire:true,sw:1920,sh:1080,text:'',rects:[]});seq++;
  now+=2500;t.mock.timers.tick(2500);h.source({text,sourceName:'Majiro3',origin:'live'},'');now+=40;t.mock.timers.tick(40);
  native.hookEvent({type:'hookCharRects',engine:'majiro',line:seq,hidden:true,sw:1920,sh:1080,text,rects:[...text].map((_,i)=>[x+i*36,y,30,30])});}};
}
test('the last two lines said as one sentence are read once the message box holds them, and the stream is no page stream for it',t=>{
 const f=placed(t),lines=['そうだったのか。','なるほどね。','そうだったのか。なるほどね。','次の台詞です。'];
 for(const s of lines)f.say(s);assert.deepEqual(f.read,lines);assert.deepEqual(f.pages,[]);
});
test('the same text drawn elsewhere is not read',t=>{
 const f=placed(t);f.say('そうだったのか。');f.say('なるほどね。');f.say('そうだったのか。なるほどね。',200,120);
 assert.deepEqual(f.read,['そうだったのか。','なるほどね。']);
});

test('the last line drawn again and the next one at once: a word the dictionary reads otherwise is no reading of it',t=>{
 const f=hook(t),A='それじゃあ俺は東京に行くよ。',B='それじゃあ俺はそこに行くよ。';
 f.say(A);f.say(A,4000);f.say(B,200);assert.deepEqual(f.shown,[A,B]);
});
test('the reading of a word, a part of it, or of one no dictionary has is still the same line',t=>{
 for(const [a,b] of [['それじゃあ俺は今日も学校に行くよ。','それじゃあ俺はきょうも学校に行くよ。'],['それはとても気持ちのいい朝でした。','それはとてもきもちのいい朝でした。'],['「志那都荘まで行って欲しいんですけど」','「しなつ荘まで行って欲しいんですけど」']]){
  const f=hook(t);f.say(a);f.say(b,300);assert.deepEqual(f.shown,[a]);}
});

test('the text window opens for a line that came while it was away: the line is read',t=>{
 const f=hook(t),say=text=>f.h.source({text,sourceName:'EmbedToMeCS2_DrawHide',origin:'live'},'');
 say('前の台詞です。');f.tick(1500);f.h.dialogState(false);f.tick(3000);say('暗転のあとの台詞です。');assert.deepEqual(f.shown,['前の台詞です。']);
 f.tick(400);f.h.dialogState(true);assert.deepEqual(f.shown,['前の台詞です。','暗転のあとの台詞です。']);
});
test('art text the player has clicked past stays art text',t=>{
 const f=hook(t),say=text=>f.h.source({text,sourceName:'EmbedToMeCS2_DrawHide',origin:'live'},'');
 say('前の台詞です。');f.tick(1500);f.h.dialogState(false);f.tick(3000);say('……けれど……');f.tick(2000);f.h.advance();f.tick(20);f.h.dialogState(true);
 assert.deepEqual(f.shown,['前の台詞です。']);
});

function reader(){let now=1e6,seq=0;const b={galStatus(){}},window={__megulitChinese:b};
 const document={documentElement:{},head:{append(){}},body:{classList:{toggle(){}}},querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({}),addEventListener(){}};
 const ctx={window,document,MutationObserver:class{observe(){}},Date:{now:()=>now},setTimeout,clearTimeout};vm.createContext(ctx);
 for(const f of ['line-once','island-source','hook-reader'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..','web','reader','modules',f+'.js'),'utf8'),ctx);
 return {b,wait(ms){now+=ms;},say(text){if(seq)b.hookPage({same:false});b.galStatus({hookActive:true,hookSource:text,hookSequence:++seq});},box:v=>b.galStatus({dialogVisible:v,...(!v&&{reason:'scene'})}),state:()=>b.hookReaderStatus()};}
const FIRST='前の行です。',SECOND='「ですからね……奥まで行くのは勘弁してください」',THIRD='「あっ、はい。なんですか」';
test('reader: two sentences while the box was away: the newest one is there when it is back',()=>{
 const f=reader();f.say(FIRST);f.box(false);f.wait(1500);f.say(SECOND);f.wait(300);f.say(THIRD);f.wait(300);f.box(true);
 assert.equal(f.state().chars,THIRD.length);assert.equal(f.state().sequence,3);
});
test('reader: a sentence that came more than 3 s before the box was back is there',()=>{
 const f=reader();f.say(FIRST);f.box(false);f.wait(1500);f.say(SECOND);f.wait(5000);f.box(true);assert.equal(f.state().chars,SECOND.length);
});
test('reader: the line of before said again after the held one stays',()=>{
 const f=reader();f.say(FIRST);f.box(false);f.wait(1500);f.say(SECOND);f.wait(5000);f.say(FIRST);f.box(true);assert.equal(f.state().chars,FIRST.length);
});
test('two lines that keep taking turns are drawn again, not said again (A, B, A, B)',t=>{
 const f=hook(t),A='どうしたんですか？',B='なんでもないです。';for(const s of [A,B,A,B])f.say(s);assert.deepEqual(f.shown,[A,B,A]);
});

/* the settings of the game: their sample sentence comes whole, after the page was seen */
const SAMPLE='これは文字表示速度のサンプルです。',scene=(f,visible,page)=>f.native.visualEvent({type:'dialogScene',visible,box:page,page,inputAt:900});
for(const page of [true,false])test('the sample sentence of the settings is no line; closed, the game is on its own line ('+(page?'page':'scene')+')',t=>{
 const f=placed(t);f.say('前の台詞です。');f.say('今の台詞です。');scene(f,false,page);
 f.tick(3000);f.native.hooks.source({text:SAMPLE,sourceName:'Majiro3',origin:'live'},'');f.native.visualEvent({type:'readerInput',complete:true});f.tick(20000);scene(f,true,page);f.tick(3000);
 assert.equal(f.read.at(-1),'今の台詞です。');assert.ok(!f.read.includes(SAMPLE));
 f.say('次の台詞です。');assert.equal(f.read.at(-1),'次の台詞です。');
});
test('a line the engine puts in its window while such a page is up is read, without a word that the one before it left',t=>{
 const f=placed(t);f.say('前の台詞です。');f.say('今の台詞です。');scene(f,false,false);f.say('次の台詞です。',312,908,false);
 assert.equal(f.read.at(-1),'次の台詞です。');scene(f,true,false);assert.equal(f.read.at(-1),'次の台詞です。');
});
