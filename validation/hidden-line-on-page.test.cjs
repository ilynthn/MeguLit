// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25，云端全样本看图：三部没校准的游戏（KiriKiri、KiriKiri Z、Light.vn）里有一句原文藏掉了，对话框里却什么都没画。
   引擎已经说「这一句我没画，位置在这」，阅读层却还收着：上一句的等待标记没了（marker）、上一条文本流被撤回（leave）、
   或者还按「校准时游戏自己画」让开。引擎说藏起来的句子在页上，阅读层就得在。这里按那几次运行的记录离线回放，不开游戏。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const TP=require('../core/text-paths.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const {Immersion}=require('../core/immersion.cjs'),{seeded}=require('./helpers/kirikiri-seeded.cjs'),{live}=require('./helpers/engine-body-live.cjs');
/* the KAG message window of krkr-line-without-wait.test.cjs, without running its tests */
const file=path.join(__dirname,'krkr-line-without-wait.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));
rig._compile(source.slice(0,source.indexOf("test('the key:"))+'\nmodule.exports={stage};',file);
const {stage}=rig.exports,uncalibrated=()=>Profiles.profileFor({engine:'kirikiri'});
const krkr=(line,text,hidden=true)=>'ToMe_CHARS engine=krkr line='+line+' hidden='+(hidden?1:0)+' sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n='+[...text].length+' rects='+[...text].map((c,i)=>[60+28*i,470,28,28].join(',')).join(';')+' text='+text;

/* what services/reader.cjs does with the kernel's messages, on a clock of the test */
function reader(clock){
 const seen=[],im=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')seen.push([clock.now,m.dialogVisible,m.reason||'']);},()=>clock.now);
 im.configure({immersion:true,dialogDetection:'marker'});
 return {im,seen,on:m=>{if(m.type==='hookPageLine')im.lineDrawn();if(typeof m.hookSource==='string')im.source(m.hookSource,m.hookSourceEngine,m.hookSourceOrigin);}};
}

test('等待标记没了、阅读层收着时，引擎报来藏起来的新句：当场画出来，不再空 0.7 秒；之后也不拿上一句的标记再收走',t=>{
 const clock={now:0},r=reader(clock),{im}=r,g=live(t,uncalibrated());g.hook.now=()=>clock.now;
 const emit=g.hook.emit;g.hook.emit=m=>{emit(m);r.on(m);};im.enginePage=()=>g.place.enginePage();
 const until=ms=>{while(clock.now<ms){clock.now+=100;im.tick();}};
 g.hook.charRects(krkr(4,'「あ、下校時間だ」'));im.source('「あ、下校時間だ」','krkr','hook');im.marker(true);until(2000);
 im.input();im.marker(false);g.hook.charRects(krkr(4,'',false));until(3000);
 assert.equal(im.visible,false,'点了一下，标记没了，这时框里本来就没有字');
 g.hook.charRects(krkr(5,'「ほんとだ」'));
 assert.equal(im.visible,true,'引擎说这一句藏起来了，在页上');
 until(3400);im.source('「ほんとだ」','krkr','hook');until(6000);
 assert.equal(im.visible,true);assert.deepEqual(r.seen.map(s=>s.slice(1)),[[false,'marker'],[true,'']],'只收一次、只回来一次');
});

test('不是推断出来的收起不受影响：场景换了、文字窗关了、按着快进键',()=>{
 for(const away of [im=>im.scene(false),im=>im.window(false),im=>{im.skip(true);}]){
  const clock={now:1000},{im}=reader(clock);im.source('「一つ目。」','krkr','hook');away(im);clock.now+=500;im.tick();assert.equal(im.visible,false);
  im.lineDrawn();assert.equal(im.visible,false);
 }
});

test('KiriKiri：一句打字打 1.4 秒，打到哪引擎就报到哪，阅读层跟着画；整句仍只在句末读一次',t=>{
 const profile=uncalibrated(),s=stage(profile),g=live(t,profile);
 const feed=()=>{for(const r of s.reports.splice(0))if(r.startsWith('ToMe_CHARS '))g.hook.charRects(r);};
 const FIRST='「別に良いだろ、',REST='サークルのクリスマス会もあるし」';
 s.say(FIRST);s.tick(1);feed();
 const row=()=>g.page()?.lines.at(-1);
 assert.equal(row()?.text,FIRST,'藏起来的前半句已经在阅读层的页上');
 assert.equal(row().rects.length,[...FIRST].length);assert.equal(row().rects[0][0],60,'在游戏自己的位置');
 assert.ok(g.events.some(m=>m.type==='hookPageLine'),'阅读层被叫回来');
 s.tick(3);assert.equal(s.reports.filter(r=>r.startsWith('ToMe_CHARS ')).length,0,'没有新字就不再报');
 assert.equal(g.events.filter(m=>m.type==='hookCharRects'&&!m.typing).length,0,'半句不当成一句');
 s.say(REST);s.tick(1);feed();assert.equal(row().text,FIRST+REST);
 s.kag.inSleep=true;s.tick(1);feed();
 const whole=g.events.filter(m=>m.type==='hookCharRects'&&!m.typing);assert.deepEqual(whole.map(m=>[m.text,m.hidden]),[[FIRST+REST,true]]);
 assert.equal(g.page().lines.length,1,'同一行长成整句，不多出一行');
 /* 2026-12-25：半句按格子高画、整句按字体画，同一句的字从 19 px 跳到 24 px */
 assert.deepEqual([...new Set(g.events.filter(m=>m.type==='hookCharRects').map(m=>m.em))],[28],'半句和整句报同一个字号');
});

test('边打边报只给没校准过的 KiriKiri；游戏自己画的字不报；记录能写能读',()=>{
 assert.match(ED.krkrControlText(ED.settings(uncalibrated()),new Map()),/\r\n#typed\r\n/);
 for(const p of [seeded(),Profiles.profileFor({engine:'bgi'})])assert.doesNotMatch(ED.krkrControlText(ED.settings(p),new Map()),/#typed/);
 const old=stage(seeded());old.say('「一つ目');old.tick(3);assert.deepEqual(old.chars(),[]);
 const line=krkr(3,'「一つ').replace(' text=',' typing=1 text='),rec=TP.parseChars(line);
 assert.equal(rec.typing,true);assert.equal(rec.text,'「一つ');assert.match(TP.formatChars(rec),/ typing=1 text=「一つ$/);assert.equal(TP.parseChars(krkr(3,'「一つ')).typing,undefined);
});

test('Light.vn 第一句：旧流撤回、引擎一侧刚认出来，这一句归阅读层画，注音和译文也有它的原文',async t=>{
 const TEXT='あらゆるクリエイトマスター達によって生み出される無数のゲーム。',profile=Profiles.profileFor({engine:'lightvn',exe:'game.exe'});
 const {HookNative}=require('../core/hook-native.cjs'),g=live(t,profile),h=g.hook,dir=h.folder,child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();
 for(const f of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,f),'test');
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 const clock={get now(){return Date.now();}},r=reader(clock),emit=h.emit;h.emit=m=>{emit(m);r.on(m);};r.im.enginePage=()=>g.place.enginePage();
 const tick=setInterval(()=>r.im.tick(),50),wait=ms=>new Promise(f=>setTimeout(f,ms));
 try{
  h.spawn=()=>child;h.wanted=true;const game={pid:424243,hwnd:'123',name:'game.exe',started:'1797256526000'};h.target=game;
  h.setProfile(profile,{engine:'lightvn',exe:'game.exe'});h.preferences={hookHide:true,hookProfile:'custom',hookAutoStart:true,bindEnabled:true};
  h.windowState={bound:true,gameProcessId:424243,gameHwnd:'123',processName:'game.exe',gameStarted:'1797256526000',clientWidth:1280,clientHeight:720};
  h.start(game);h.hidingWanted=true;h.enabled=false;
  const send=m=>child.stdout.write(JSON.stringify(m)+'\n'),draw=line=>send({type:'hookEngineDraw',engine:'lightvn',line:'ToMe_DRAWRUN engine=lightvn '+line});
  const code='HQXN0@1F4650:game.exe',body=(from,to)=>'body=2 at='+from+' canvas=1280,720 size=30 color=- pen='+[...TEXT].slice(from,to).map((c,i)=>(139+30*(from+i))+',600,30').join(';')+' text='+[...TEXT].slice(from,to).join('');
  send({type:'hookSource',text:TEXT,sourceName:'Light.VN',sourceCode:code,hookActive:true});await wait(150);
  assert.equal(h.state.hookSource,TEXT);assert.equal(h.state.hookGameDraws,true,'校准中：游戏自己画着这一句');
  draw('ready');await wait(20);assert.equal(h.profile.draw.sourceHide&1,1);
  send({type:'hookStreamLeft',id:'7ff6843c4650:0:0',code,to:'',reason:'autoSelectSkip'});await wait(500);
  assert.equal(h.state.hookSource,'');assert.equal(r.im.visible,false,'文本撤回，阅读层收起');
  h.hidingWanted=true;draw(body(0,16));draw(body(16,31));await wait(60);
  assert.equal(g.page()?.lines.at(-1)?.text,TEXT,'引擎把这一句藏了，位置报来了');
  assert.equal(r.im.visible,true,'阅读层回来画它');
  assert.notEqual(h.state.hookGameDraws,true,'不再当成游戏自己画的');
  await wait(900);assert.equal(h.state.hookSource,TEXT,'这一句的原文又交给阅读层：注音、译文都从它来');
 }finally{clearInterval(tick);child.stdout.end();h.process=null;await h.stop();}
});

/* 2027-01-02，云端全样本（RPG Maker VX，没校准过）：跟同一个人再说一次话，41 句里有 7 句的对话框整句空着，直到翻页。文字窗早先收起过一次，新的一句把
   阅读层叫回来了，那次收起却一直记着；等待标记再把层收走以后，引擎说「这一句我没画，在页上」就被它挡住。同一句话不当成新的一句，没有别的东西再叫回来 */
for(const engine of ['rgss','bgi'])test('文字窗以前收起过，同一句话隔一会儿又出现：引擎说它在页上，字就得在（'+engine+'）',t=>{
 const clock={now:0},r=reader(clock),{im}=r,g=live(t,Profiles.profileFor({engine}));g.hook.now=()=>clock.now;
 const emit=g.hook.emit;g.hook.emit=m=>{emit(m);r.on(m);};im.enginePage=()=>g.place.enginePage();
 const until=ms=>{while(clock.now<ms){clock.now+=100;im.tick();}},say=(line,text,hidden)=>g.hook.charRects(krkr(line,text,hidden).replace('engine=krkr','engine='+engine));
 say(1,'「一つ目の話」');im.source('「一つ目の話」',engine,'hook');until(1000);say(1,'',false);
 im.window(false,'window text window hidden: box 100%, picture 0%');assert.equal(im.visible,false);until(2000);
 say(2,'「鍵が見つからないの」');im.source('「鍵が見つからないの」',engine,'hook');until(2800);assert.equal(im.visible,true,'新的一句叫回来了');
 im.marker(true);until(3800);im.input();im.marker(false);say(2,'',false);until(5000);assert.equal(im.visible,false,'说完了，框收走');
 say(3,'「鍵が見つからないの」');assert.equal(im.visible,true,'同一句话又在页上');until(8000);assert.equal(im.visible,true);
});

test('文字窗收起以后还没有新的一句：引擎重画旧的那句不叫回阅读层',()=>{
 const clock={now:1000},{im}=reader(clock);im.source('「一つ目。」','krkr','hook');im.window(false);clock.now+=500;im.tick();im.evidence(false,'hook');clock.now+=500;im.tick();
 im.lineDrawn();assert.equal(im.visible,false);
});
