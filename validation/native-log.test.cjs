// SPDX-License-Identifier: GPL-3.0-or-later
// E215.2: the game's own LOG replays earlier lines in a burst. MeguLit stops reading them and hides its text until the
// burst ends or a new line arrives; one repeated line on its own is still read.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');const {HookNative}=require('../core/hook-native.cjs');
function fixture(t){t.mock.timers.enable({apis:['setTimeout']});let now=1000;const events=[];
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now);hook.trace=()=>{};t.after(()=>hook.stop());
 return {hook,events,line(text){hook.source({text,sourceName:'EmbedTest',origin:'live'},'');},tick(ms){now+=ms;t.mock.timers.tick(ms);},
  read:()=>events.filter(m=>typeof m.hookSource==='string'&&m.hookSource).map(m=>m.hookSource),log:()=>events.filter(m=>typeof m.hookNativeLog==='boolean').map(m=>m.hookNativeLog)};}
test('a burst of earlier lines is the native LOG: not read, reader hidden, back on the next new line',t=>{
 const f=fixture(t);for(const s of ['一行目のせりふ。','二行目のせりふ。','三行目のせりふ。']){f.line(s);f.tick(2000);}
 f.line('一行目のせりふ。');f.tick(200);f.line('二行目のせりふ。');f.tick(200);f.line('三行目のせりふ。');
 assert.deepEqual(f.read(),['一行目のせりふ。','二行目のせりふ。','三行目のせりふ。']);assert.deepEqual(f.log(),[true]);
 f.tick(300);f.line('新しいせりふ。');assert.deepEqual(f.log(),[true,false]);assert.equal(f.read().at(-1),'新しいせりふ。');
});
test('the LOG state ends by itself 1.5 s after the last replay',t=>{
 const f=fixture(t);for(const s of ['あいうえおかき。','さしすせそたち。']){f.line(s);f.tick(2000);}
 f.line('あいうえおかき。');f.tick(100);f.line('さしすせそたち。');assert.deepEqual(f.log(),[true]);f.tick(1600);assert.deepEqual(f.log(),[true,false]);
});
test('one earlier line repeated by the script is read normally',t=>{
 const f=fixture(t);for(const s of ['「待って」','そして彼は走り出した。']){f.line(s);f.tick(2000);}
 f.line('「待って」');f.tick(500);assert.deepEqual(f.log(),[]);assert.equal(f.read().at(-1),'「待って」');
});
/* 2026-12-08 live 千恋＊万花（千恋万花, KiriKiri Z + TextRender）: the game's backlog decodes its visible entries again in one burst; the
   bridge hands them over as one text (newest first, the whole burst four times: EmbedKrkrZ sends every string ×4). Before: that text was a new
   line and the reader drew it over the backlog. */
const BACKLOG=['『お客さん』『先生』','「お客さんってば」','「あっ、はい。なんですか？」','飛び起きた俺は、前に座っている運転手に返事をする。','「そろそろ着きますけど、どこで止めますか？」','「え？　あ、そうでしたね」'];
test('the backlog\'s entries arriving glued in one text are the native LOG, not a new line',t=>{
 const f=fixture(t);for(const s of BACKLOG){f.line(s);f.tick(2500);}
 const page=BACKLOG.slice(1).reverse().join('');f.line(page.repeat(4));
 assert.deepEqual(f.read(),BACKLOG,'nothing new is read');assert.deepEqual(f.log(),[true],'the reader hides its line');
 /* the backlog scrolls: another glued page keeps it up */
 f.tick(1000);f.line(BACKLOG.slice(0,5).reverse().join(''));f.tick(1000);assert.deepEqual(f.log(),[true]);
 f.tick(600);assert.deepEqual(f.log(),[true,false],'closed 1.5 s after the last replay');
 f.line('「わざわざイヌツキの土地に祭りを見に来るなんて、不心得者が増えたもんだよ、まったく……」');
 assert.equal(f.read().at(-1),'「わざわざイヌツキの土地に祭りを見に来るなんて、不心得者が増えたもんだよ、まったく……」');assert.equal(f.read().length,BACKLOG.length+1);
});
/* 2026-12-27 the installed 1.4.47, same game: one entry came by itself 0.4 s before the page and stayed as the line after the backlog was closed */
test('a backlog entry read just before the page gives way to the line the backlog was opened over',t=>{
 const f=fixture(t);for(const s of BACKLOG){f.line(s);f.tick(2500);}
 const stray='「では二年縛りで。更新月以外には解約できない仕様で如何でしょう？」';f.line(stray);f.tick(400);
 f.line(BACKLOG.slice(1).reverse().join('').repeat(4));assert.deepEqual(f.log(),[true]);
 f.tick(1600);assert.deepEqual(f.log(),[true,false]);assert.equal(f.read().at(-1),BACKLOG.at(-1),'back to the line that stands in the box');
 f.line('新しい台詞がここから続く。');assert.equal(f.read().at(-1),'新しい台詞がここから続く。');
});
/* 1.4.48 on a slow computer (千恋＊万花（千恋万花）, a virtual machine): the page came 2.7 s after that entry, which then stood over the line in the box.
   The engine says which line it drew itself (KiriKiri ToMe_CHARS); that entry is not one of them, however late the page is */
const drawn=(f,n,text)=>f.hook.charRects('ToMe_CHARS engine=krkr line='+n+' hidden=1 sw=1920 sh=1080 vx=0 vy=0 vw=0 vh=0 n='+text.length+' rects='+[...text].map((_,i)=>(468+i*39)+',885,39,39').join(';')+' text='+text);
test('a slow computer: the backlog entry gives way to the line the engine drew, seconds later too',t=>{
 const f=fixture(t);BACKLOG.forEach((s,i)=>{f.line(s);drawn(f,i+1,s);f.tick(2500);});
 f.line('「では二年縛りで。更新月以外には解約できない仕様で如何でしょう？」');f.tick(2700);
 f.line(BACKLOG.slice(1).reverse().join('').repeat(4));f.tick(1600);assert.deepEqual(f.log(),[true,false]);
 assert.equal(f.read().at(-1),BACKLOG.at(-1),'the line that stands in the box');
});
test('a backlog that leaves out the line in the box does not take that line away',t=>{
 for(const engine of [true,false]){const f=fixture(t);BACKLOG.forEach((s,i)=>{f.line(s);if(engine)drawn(f,i+1,s);f.tick(2500);});
  f.line(BACKLOG.slice(1,-1).reverse().join('').repeat(4));f.tick(1600);assert.equal(f.read().at(-1),BACKLOG.at(-1),'engine record: '+engine);t.mock.timers.reset();}
});
test('a new line built of earlier short lines is read as usual; lines read long ago do not count',t=>{
 const f=fixture(t);for(const s of ['「うん」','「はい」','「お客さんってば」']){f.line(s);f.tick(2500);}
 /* two interjections said again in one line (not in the order of a page drawn again): a sentence of the story, however short its parts */
 f.line('「はい」「うん」');assert.deepEqual(f.log(),[]);assert.equal(f.read().at(-1),'「はい」「うん」');f.tick(2500);
 /* one real sentence and a short one: still not the LOG (two sentences are needed) */
 f.line('「うん」「お客さんってば」');assert.deepEqual(f.log(),[]);assert.equal(f.read().at(-1),'「うん」「お客さんってば」');f.tick(2500);
 /* 40 lines later the old sentences are out of the recent list: glued together they are a line again */
 const old=['「あっ、はい。なんですか？」','飛び起きた俺は、前に座っている運転手に返事をする。'];for(const s of old){f.line(s);f.tick(2500);}
 for(let i=0;i<41;i++){f.line('これは'+i+'番目の新しい台詞です。');f.tick(2500);}
 const n=f.read().length;f.line(old.reverse().join(''));assert.deepEqual(f.log(),[]);assert.equal(f.read().length,n+1);
});
test('a text with anything new in it, or arriving while the story moves on, is not the LOG',t=>{
 const f=fixture(t);for(const s of BACKLOG.slice(0,3)){f.line(s);f.tick(2500);}
 /* a page that grew by a sentence: earlier lines and a new one */
 const grown=BACKLOG[1]+BACKLOG[2]+'新しい文がここに続く。';f.line(grown);assert.ok(f.read().at(-1).endsWith('新しい文がここに続く。'),'its new sentence is read');assert.deepEqual(f.log(),[]);
 /* a relayout right after a line (within 2 s): not the LOG */
 f.tick(500);f.line(BACKLOG[1]+BACKLOG[2]);assert.deepEqual(f.log(),[],'the reader keeps its line');
});

/* live 千恋＊万花 2026-12-08 22:43:13–25Z (hook-events, KiriKiri Z, no backlog signal yet): the player opened the backlog 11 s after the last line.
   The game first drew a line that is not in the story (【夕音】「では二年縛りで。…」, read as sequence 16), then 0.4 s later the backlog page's
   five visible entries, newest first, as one text of 128 characters. The glued rule waited for 2 s without progress and the line just read
   was that progress, so the entries went on and their last one, 「志那都荘まで行って欲しいんですけど」, was read as a new line. A page the game draws
   again always holds the line read last; a text of earlier sentences without it is no page drawn again. */
const SENREN=[[0,'電車を降りて、駅前でタクシーを捕まえたものの、いつの間にかうたた寝していたらしい。'],[1800,'まだ大雑把な目的地しか伝えていなかったのを思い出す。'],
 [1600,'「志那都荘まで行って欲しいんですけど」'],[1500,'「あー……すみません。アタシはここいらに詳しくないんですよ」'],[11300,'「ですからね……奥まで行くのは勘弁してもらえますか」'],
 [2050,'「（サービスの悪い運転手だ……）」'],[2050,'それが顔に出ていたのか、運転手が愛想笑いを浮かべながら言葉を続ける。']];
test('live 千恋＊万花: the backlog\'s entries right after an unrelated line are still the LOG; a page drawn again holds the last line and is not',t=>{
 const f=fixture(t);for(const [dt,s] of SENREN){f.tick(dt);f.line(s);}
 f.tick(11550);f.line('【夕音】「では二年縛りで。更新月以外には違約金が発生しますが、よろしいですか？」');
 const n=f.read().length;
 f.tick(400);f.line(SENREN.slice(2).map(x=>x[1]).reverse().join(''));
 assert.equal(f.read().length,n,'nothing of the backlog page is read');assert.deepEqual(f.log(),[true],'the reader hides its line');
 f.tick(1600);assert.deepEqual(f.log(),[true,false]);
});
test('live 千恋＊万花 counterpart: a page drawn again 0.4 s after its newest line, holding that line, is read as before (no LOG)',t=>{
 const g=fixture(t);for(const [dt,s] of SENREN){g.tick(dt);g.line(s);}
 g.tick(400);g.line(SENREN.slice(4).map(x=>x[1]).join(''));assert.deepEqual(g.log(),[],'a page drawn again is not the LOG');
});

/* A session with no glued text (new lines, a line repeated by the script, the LOG of separate earlier lines, a page drawn again line by line,
   a skip of read text) reads, hides and returns exactly as before the glued rule: compared with fixtures/native-log/no-glued.json, recorded
   on main before it (MEGULIT_GOLDEN_WRITE=1 writes it again). */
test('no glued text: every read line and LOG switch is the one the kernel gave before the glued rule',t=>{
 const f=fixture(t),A=['一行目のせりふです。','二行目のせりふです。','三行目のせりふです。','四行目のせりふです。','五行目のせりふです。'];
 for(const s of A){f.line(s);f.tick(2500);}
 f.line(A[1]);f.tick(200);f.line(A[2]);f.tick(200);f.line(A[3]);f.tick(1800);
 f.line('六行目の新しいせりふ。');f.tick(2500);f.line('「待って」');f.tick(2500);f.line('「待って」');f.tick(600);
 f.line('七行目。');f.tick(300);f.line('六行目の新しいせりふ。');f.tick(300);f.line('七行目。');f.tick(2500);
 f.line(A[0]);f.tick(100);f.line(A[1]);f.tick(100);f.line('八行目、物語は先へ進む。');f.tick(3000);
 const got={read:f.read(),log:f.log()},fx=path.join(__dirname,'fixtures','native-log','no-glued.json');
 if(process.env.MEGULIT_GOLDEN_WRITE==='1'){fs.mkdirSync(path.dirname(fx),{recursive:true});fs.writeFileSync(fx,JSON.stringify(got,null,1)+'\n');}
 const want=JSON.parse(fs.readFileSync(fx,'utf8'));assert.ok(want.read.length>=6&&want.log.length>=1,'the fixture holds a real session');
 assert.deepEqual(got,want);
});

function scriptLines(t,engine,texts,reading=true){
 const f=fixture(t),h=f.hook;
 h.profile=require('../core/profiles/index.cjs').profileFor({engine,user:{source:{scriptReading:reading}}});
 const records=texts.map((text,index)=>({text,index,kind:'narration',id:'scene#'+index}));
 h.setScriptModel([{records}]);
 const sourceName=engine==='yuris'?'EmbedYURISMessage':'EmbedBGI';
 const say=(text,extra={})=>{
  f.tick(2500);
  h.sourcePage({type:'hookSource',hookActive:true,sourceName,sourceCode:'main',text,...extra},sourceName);
 };
 return {...f,records,say};
}

// A single authored line can be built entirely from earlier words. The
// selected hook reports the complete line, with a pause between pages.
for(const [engine,phrase,counts] of [['yuris','逃げよう。',[1,3,8]],['bgi','響く',[5,20]]]){
 test(engine+' reads a literal next sentence made of earlier repetitions without hiding the reader',t=>{
  const texts=counts.map(n=>phrase.repeat(n));
  const f=scriptLines(t,engine,texts);
  for(const text of texts)f.say(text);
  assert.deepEqual(f.read(),texts);
  assert.deepEqual(f.log(),[]);
  assert.equal(f.hook.state.hookScriptId,f.records.at(-1).id);
 });
}

for(const variant of ['off','history','other stream','other scene','gap','conditional','open log','active replay']){
 test('a glued page stays hidden without a confirmed live script advance: '+variant,t=>{
  const line='走らなきゃ。',next=line.repeat(3);
  const f=scriptLines(t,'yuris',variant==='gap'?[line,'夜が明けた。',next]:[line,next],variant!=='off');
  if(variant==='other scene')f.hook.setScriptModel([{records:[f.records[0]]},{records:[{...f.records[1],index:0}]}]);
  if(variant==='conditional')f.records[1].conditional=true;
  f.say(line);
  if(variant==='open log')f.hook.engineLog={open:true};
  if(variant==='active replay')f.hook.nativeLog.active=true;
  f.say(next,variant==='history'?{origin:'history'}:variant==='other stream'?{sourceCode:'different'}:{});
  assert.deepEqual(f.read(),[line]);
  if(variant==='open log')assert.equal(f.hook.engineLog.open,true);
  else if(variant==='active replay')assert.equal(f.hook.nativeLog.active,true);
  else assert.deepEqual(f.log(),[true]);
 });
}
