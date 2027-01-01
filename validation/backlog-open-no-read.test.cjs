// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The backlog channel (docs/hide-layers.md「Backlog channel」, core/engine-log.cjs): while an engine says its backlog page is up, a live
   line of the dialogue stream is that page's text, never the story's, and is not read.
   Live 千恋＊万花（千恋万花）2026-12-08 22:43:25Z, KiriKiri with draw.backlogSignal (#2088): ToMe_ENGINE_LOG engine=krkr ev=open arrived,
   then the backlog page's decode of older entries came down the dialogue stream (EmbedKrkrZ, 664 characters: the five visible entries,
   newest first, each drawn four times) and the last of them, 「志那都荘まで行って欲しいんですけど」, was read as a new line drawn over the page.
   Rule (the backlog channel owner's): while the page is up and no close is pending, a line read before or earlier lines glued together are
   the page's text: not read, the sentence window stays away. A line never read means the story went on: the backlog is taken as closed
   (a close the engine lost never leaves the reader shut) and the line is read.
   Real HookNative fed the bridge's stdout; a controlled clock (the lines are seconds apart, as in the live log). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {HookNative}=require('../core/hook-native.cjs');

async function rig(t){
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const dirs=['n-','h-','l-'].map(x=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),x)));t.after(()=>{for(const d of dirs)fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(dirs[0],'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dirs[1],n),'');
 const clock={now:1796700000000},events=[];
 const h=new HookNative({native:dirs[0],hook:dirs[1],logs:dirs[2]},e=>events.push(e),()=>child,()=>clock.now);
 clearInterval(h.timer);t.after(()=>{clearInterval(h.timer);clearTimeout(h.engineLog?.timer);});
 h.start({pid:process.pid,hwnd:'1',name:'SenrenBanka.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 const say=async m=>{out.write(JSON.stringify(m)+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const line=(text,stream='EmbedKrkrZ')=>h.source({type:'hookSource',text,sourceName:stream,origin:'live'},'');
 const read=()=>events.filter(e=>typeof e.hookSource==='string'&&e.hookSource).map(e=>e.hookSource);
 const log=ev=>say({type:'hookEngineLog',line:'ToMe_ENGINE_LOG engine=krkr ev='+ev});
 return {h,clock,events,line,read,log,settle:ms=>new Promise(r=>setTimeout(r,ms))};
}

const STORY=['電車を降りて、駅前でタクシーを捕まえたものの、いつの間にかうたた寝していたらしい。','「志那都荘まで行って欲しいんですけど」',
 '「あー……すみません。アタシはここいらに詳しくないんですよ」','「ですからね……奥まで行くのは勘弁してもらえますか」','「（サービスの悪い運転手だ……）」',
 'それが顔に出ていたのか、運転手が愛想笑いを浮かべながら言葉を続ける。'];
const story=async r=>{for(const s of STORY){r.clock.now+=2500;r.line(s);}};
const dialog=r=>r.events.filter(e=>e.type==='hookDialog').map(e=>e.visible);

test('backlog open: lines read before, alone or glued, are the page\'s: not read, the sentence window stays away',async t=>{
 const r=await rig(t);await story(r);const n=r.read().length;
 r.clock.now+=11000;await r.log('open');
 r.clock.now+=300;r.line(STORY.slice(1).reverse().join('').repeat(4));
 r.clock.now+=800;r.line(STORY[1]);
 r.clock.now+=800;r.line(STORY.slice(2,4).reverse().join(''));
 assert.equal(r.read().length,n,'nothing of the backlog page is read');
 assert.deepEqual(dialog(r),[false],'the sentence window went away and nothing brought it back');
 r.clock.now+=6000;await r.log('close');r.clock.now+=3000;r.line('「……わかりました。じゃあ、ここでいいです」');await r.settle(600);
 assert.equal(r.read().at(-1),'「……わかりました。じゃあ、ここでいいです」');assert.deepEqual(dialog(r),[false,true]);
});

test('backlog open: a line never read means the story went on: the backlog is taken as closed and the line is read',async t=>{
 const r=await rig(t);await story(r);
 r.clock.now+=11000;await r.log('open');
 r.clock.now+=300;r.line(STORY.slice(1).reverse().join(''));
 r.clock.now+=5000;r.line('「……わかりました。じゃあ、ここでいいです」');await r.settle(50);
 assert.equal(r.read().at(-1),'「……わかりました。じゃあ、ここでいいです」','the new line is read');
 assert.deepEqual(dialog(r),[false,true],'the sentence window is back without the engine\'s close');
 r.clock.now+=3000;r.line('財布を取り出して、料金を支払う。');await r.settle(50);assert.equal(r.read().at(-1),'財布を取り出して、料金を支払う。');
 /* the engine's late close changes nothing more */
 await r.log('close');await r.settle(400);assert.deepEqual(dialog(r),[false,true]);
});

/* With no backlog signal the kernel does what it did before this rule: the same session (new lines, a repeated line, a page drawn again,
   a burst) is compared event by event with fixtures/backlog-open-no-read/no-signal.json, recorded before the rule (#2083's head
   merged with #2035, 5f73681be) (MEGULIT_GOLDEN_WRITE=1 writes it again). */
const SESSION=[[0,'それが顔に出ていたのか、運転手が愛想笑いを浮かべながら言葉を続ける。'],[3000,'「ですからね……奥まで行くのは勘弁してください」'],
 [2500,'「（サービスの悪い運転手だ……）」'],[2500,'「ですからね……奥まで行くのは勘弁してください」'],[400,'「（サービスの悪い運転手だ……）」'],
 [3000,'「志那都荘まで行って欲しいんですけど」'],[200,'「志那都荘まで行って欲しいんですけど」「志那都荘まで行って欲しいんですけど」'],
 [3000,'「……わかりました。じゃあ、ここでいいです」'],[3000,'財布を取り出して、料金を支払う。']];
test('no backlog signal: every line, sequence and dialogue event is the one the kernel sent before the rule',async t=>{
 const r=await rig(t);
 for(const [dt,text] of SESSION){r.clock.now+=dt;r.line(text);await r.settle(20);}
 await r.settle(700);
 const got=r.events.filter(e=>typeof e.hookSource==='string'||e.type==='hookDialog').map(e=>e.type==='hookDialog'?['dialog',e.engine,e.visible]:['line',e.hookSource,e.hookSequence??null,e.hookSourceOrigin??null]);
 const fx=path.join(__dirname,'fixtures','backlog-open-no-read','no-signal.json');
 if(process.env.MEGULIT_GOLDEN_WRITE==='1'){fs.mkdirSync(path.dirname(fx),{recursive:true});fs.writeFileSync(fx,JSON.stringify(got,null,1)+'\n');}
 const want=JSON.parse(fs.readFileSync(fx,'utf8'));
 assert.ok(want.filter(e=>e[0]==='line'&&e[1]).length>=5,'the fixture holds a real session');
 assert.deepEqual(got,want);
});

/* 2026-12-08 review of #2096 (9f9c49135 dropped the rest of source()'s first line when its first version of the rule moved): the steps at the
   top of HookNative.source() run for every line, backlog signal or not. Each assertion fails without that line. */
test('source() still runs its entry steps: the source gates, the video stop, Utage markup, the TextRender mark',async t=>{
 const r=await rig(t);
 r.line('一行目、物語の始まり。');
 /* the gates see the raw message with no origin only from source(); deliverSource/emitSource pass the line's authority and origin */
 const gates=require('../core/source-gates.cjs'),blocks=gates.blocks,seen=[];t.after(()=>{gates.blocks=blocks;});
 gates.blocks=(h,m,origin,load)=>{seen.push([m,origin]);return blocks(h,m,origin,load);};
 const gone={type:'hookSource',text:'取り下げられた流れの文字列です。',sourceName:'EmbedKrkrZ',origin:'live',streamSelection:{withdrawn:true}};
 r.clock.now+=3000;r.h.source(gone,'');gates.blocks=blocks;
 assert.ok(seen.some(([m,origin])=>m===gone&&origin===undefined),'source() asks the source gates (core/source-gates.cjs) about the raw message');
 assert.equal(r.read().at(-1),'一行目、物語の始まり。','a withdrawn stream\'s line is not read');
 const stops=[];r.h.movies={stop:why=>stops.push(why)};
 r.clock.now+=3000;r.line('二行目、映像のあとの台詞。');assert.deepEqual(stops,['the script went on'],'a line of the script stops the video');
 r.clock.now+=3000;r.line('三行目、TextRender の流れ。','TextRender');assert.equal(r.h.trSeen,r.h.gamePid(),'a TextRender line marks the process');
 r.h.profile={...(r.h.profile||{}),source:{...(r.h.profile?.source||{}),utageMarkup:true}};
 r.clock.now+=3000;r.line('四行目、旅の前の日<dash=2>。');
 assert.equal(r.read().at(-1),'四行目、旅の前の日――。','Utage <dash=2> becomes two dashes (core/utage-text.cjs), only source() does that');
});

/* 2026-12-24 cloud runs of two KiriKiri games nobody calibrated: rows of the page (「嫌い」女性教師「…」, a layer's name) had never been read
   as they stood, were taken for the story going on, and were the current line once the page closed. There the engine's own drawing is the
   line (source.drawnPieces), and it draws nothing while its page is up. */
test('backlog open, the engine draws its own lines: what the stream says meanwhile is never the line, nor is a row held from just before',async t=>{
 const r=await rig(t);r.h.setProfile(require('../core/profiles/index.cjs').profileFor({engine:'kirikiri'}));r.h.krkrChars={pid:r.h.gamePid(),n:5};
 const {DrawnPieces}=require('../core/drawn-pieces.cjs');
 r.line('「大っ嫌い」');await r.settle(50);const n=r.read().length;
 r.clock.now+=5000;await r.log('open');
 r.clock.now+=300;r.line('「嫌い」女性教師「そんな乱暴な人、嫌いよね？」');await r.settle(50);
 assert.equal(r.read().length,n);assert.deepEqual(dialog(r),[false],'the page is still open');
 const pieces=new DrawnPieces(r.h,Symbol('draw'));
 pieces.split=true;pieces.pid=r.h.gamePid();pieces.stream('「嫌い」女性教師「そんな乱暴な人、嫌いよね？」','live');clearTimeout(pieces.timer);pieces.release();
 assert.equal(r.read().length,n);
});

/* 2026-12-24 cloud run of a game nobody calibrated: the wheel opened the backlog, the page drew its rows again (one read a
   moment before), and MeguLit's line came back over the page and stayed away once it closed. The picture says the page is up. */
test('a page the player opened over the line, seen in the picture: a line it draws again is not read until the page goes or the player clicks on',async t=>{
 const {GalNative}=require('../core/gal-native.cjs');
 for(const back of [{type:'dialogScene',visible:true,box:true,page:true},{type:'readerInput',complete:true}]){
  const r=await rig(t);await story(r);const n=r.read().length;
  const gal={hooks:r.h,send(){},artScan(){}},see=m=>GalNative.prototype.visualEvent.call(gal,m);
  see({type:'dialogScene',visible:false,box:true,page:true});
  r.clock.now+=1200;r.line(STORY.at(-3));await r.settle(20);
  assert.equal(r.read().length,n,'drawn by the page');
  see(back);r.clock.now+=300;r.line(STORY.at(-3));await r.settle(20);
  assert.equal(r.read().at(-1),STORY.at(-3),'the game says it again itself');
 }
});

/* 2027-01-01 (うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）, hook-events.log 07:55:48 - 07:58:53): the lines came in this order; the last was taken for
   the earlier ones glued together (native log), the game's text was hidden and nothing stood in the box */
test('a long row of dots after shorter ones is a line of the game; real sentences glued together are still its backlog',async t=>{
 const r=await rig(t),dots=n=>'‥'.repeat(n);
 for(const [ms,text] of [[9000,dots(10)],[9000,'オマエハ‥'],[7000,'♪～♪～～…'],[21000,dots(8)],[9000,'♪～～♪～♪～♪～～～…'],[130000,dots(6)],[14000,dots(34)]]){r.clock.now+=ms;r.line(text);await r.settle(5);}
 assert.equal(r.read().at(-1),dots(34));assert.deepEqual(dialog(r),[],'the sentence window never went away');
 for(const text of ['今のハ‥‥','「ここは何処だ？」','「目が覚めたのですね」']){r.clock.now+=5000;r.line(text);}
 r.clock.now+=5000;r.line('「ここは何処だ？」「目が覚めたのですね」');
 assert.equal(r.read().at(-1),'「目が覚めたのですね」','the backlog is not read');
});
