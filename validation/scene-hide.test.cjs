// SPDX-License-Identifier: GPL-3.0-or-later
// E322 (user, 2026-11-10: the whole reading layer faded out by itself, in several games). The scene probe read the
// screen, MeguLit's own layer included, so MeguLit's own text changing after a click looked like the game's picture
// changing. These checks keep it on the game window's own picture and make every whole-layer hide carry its cause.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const {Immersion}=require('../core/immersion.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('the scene probe reads the game window through GameCapture, never the screen with MeguLit on it',()=>{
 const probe=read('native/GameSceneProbe.cs');
 assert.doesNotMatch(probe,/GetDC\(IntPtr\.Zero\)/);
 assert.match(probe,/GameCapture\.Into\(target,frame,2\)/);
 assert.match(probe,/public static bool SelfTest\(\)/);
 const bridge=read('native/GalWindowBridge.cs');
 assert.match(bridge,/GameCapture\.ScheduledBlt\(window,frame\)/);assert.match(bridge,/Scene\.Step\(frame,/);assert.match(bridge,/GameSceneProbe\.SelfTest\(\)/);
});

test('every whole-layer hide carries its cause, and the reader host logs it',()=>{
 let now=1000;const out=[];const im=new Immersion(m=>out.push(m),()=>now);
 im.configure({immersion:true,dialogDetection:'hook'});im.bind('game');
 im.scene(false,'scene changed 80%, box 60%');
 assert.deepEqual(out.at(-1),{dialogVisible:false,reason:'scene changed 80%, box 60%'});
 im.scene(true);assert.deepEqual(out.at(-1),{dialogVisible:true});
 im.skip(true);now+=400;im.tick();assert.deepEqual(out.at(-1),{dialogVisible:false,reason:'skip'});
 const reader=read('services/reader.cjs');
 assert.match(reader,/logVisibility\(\{type:'dialogVisibility',visible:message\.dialogVisible,reason:message\.reason\}\)/);
 assert.match(reader,/message\.type==='dialogSceneKept'/);
});

// 2026-11-21 (user, Aokana: the line stayed after the game's picture had moved on). Its window gave BitBlt one old picture for
// the whole session, so every scene check compared that picture with itself.
test('a BitBlt picture that stays the same while the screen moves is frozen and read through PrintWindow',()=>{
 const cap=read('native/GameCapture.cs'),probe=read('native/GameSceneProbe.cs'),bridge=read('native/GalWindowBridge.cs');
 assert.match(cap,/Choice c;long ticket=TakeTicket\(hwnd,out c\);\s+bool frozen=false;\s+if\(Blt\(hwnd,image\)&&!Blank\(image\)\)\{if\(AcceptBlt\(c,ticket,Signature\(image\),DateTime\.UtcNow,\(r,v\)=>FreezeVote\(hwnd,image,c,r,v\),out frozen\)\)return true;if\(!frozen\)return false;\}/,'Into: takes ticket before BitBlt; frozen prints, stale skips');
 const blt=cap.split('public static bool BltOnly(')[1].split('public static bool ScheduledBlt(')[0];
 assert.match(blt,/TakeTicket\(hwnd,out c\);\s*if\(!Blt\(hwnd,image\)\)return false;/,'a failed window read has a ticket and counts as a capture failure');
 assert.match(blt,/AcceptBlt\(c,ticket,Signature\(image\),DateTime\.UtcNow,\(r,v\)=>FreezeVote\(hwnd,image,c,r,v\),out f\)/,'the frame is checked against its original ticket and freeze vote');
 assert.match(cap,/return VoteScreen\(c,round,voteId,now,Samples\(picture\)\);/,'FreezeVote updates c.Screen under the round and voteId check');
 assert.match(cap,/if\(!frozen&&!c\.Proven&&!c\.Blind&&!c\.Frozen&&!c\.HasSig\)\{int vote=BlindVote\(hwnd,image\);lock\(Gate\)\{if\(!c\.Dropped&&!c\.Proven&&!c\.Blind&&!c\.Frozen&&!c\.HasSig&&ticket>c\.Accepted\)/,'BlindVote skips and never updates a window that already saw a BitBlt picture, froze, or accepted a newer ticket');
 assert.match(cap,/if\(!KeepPart\(hwnd,c,ticket,blank,DateTime\.UtcNow\)\)\{Skipped=true;return false;\}/,'Part checks ticket and state before delivering a partial BitBlt');
 assert.match(cap,/long printTicket;bool print=PrintTurn\(hwnd,c,ticket,DateTime\.UtcNow,out frozen,out printTicket\);/,'Into takes its print turn from the window state, also when its own BitBlt failed or was blank');
 assert.match(cap,/!\(c\.Frozen\|\|c\.Blind\)\|\|ticket<c\.Accepted\|\|\(now-c\.Printed\)\.TotalMilliseconds<PrintGapMs\)return false;\s+frozen=c\.Frozen;c\.Printed=now;printTicket=\+\+c\.NextTicket;return true;/,'a frozen window is printed under the same rate limit as a blind one, re-checking state in the lock and taking a print ticket');
 assert.match(cap,/case 0:Skipped=true;return false;\s+case 2:if\(printed&&!Current\(hwnd,c,ticket\)\)\{Skipped=true;return false;\}return printed;\s+\}\s+FromScreen=true;return ScreenInto\(hwnd,image\);/,'Into does what AfterPrint (self-tested) decides');
 assert.match(cap,/return DeliverPrint\(hwnd,c,printTicket,image,printed,printed&&!Blank\(image\),frozen,screenFallback\);/,'Into delivers PrintWindow results through DeliverPrint');
 assert.match(cap,/switch\(AfterPrint\(printed,good,frozen,screenFallback\)\)\{\s+case 1:if\(frozen\?Keep\(hwnd,c,ticket,image\):Current\(hwnd,c,ticket\)\)return true;Skipped=true;return false;/);
 assert.match(cap,/printed=PrintWindow\(hwnd,dc,frozen\?printFlags\|1:printFlags\);/,'a frozen window is printed client area only, the same for every reader');
 assert.match(cap,/GetAncestor\(front,2\)!=GetAncestor\(hwnd,2\)\|\|!SameScale\(hwnd\)\)return 0;/,'no vote for a window not drawn at its monitor DPI');
 assert.match(cap,/var own=OwnParts;Cover\(now,own==null\?null:own\(hwnd,picture\.Width,picture\.Height\),picture\.Width,picture\.Height\);/,'MeguLit windows are left out');
 assert.match(bridge,/var ownPids=PageLocate\.OwnPids;GameCapture\.OwnParts=\(ownHwnd,ownW,ownH\)=>OwnCover\.Parts\(ownHwnd,ownW,ownH,ownPids\);/);
 assert.match(probe,/if\(GameCapture\.Into\(target,frame,2\)\)pictureAt=DateTime\.UtcNow;else if\(!GameCapture\.Recent\(target,frame,ref pictureAt,now,RecentMs\)\)return null;/,'the scene probe sees every print, but not one it missed while paused (#714 review)');
 assert.match(probe,/const int RecentMs=1000;/);
 assert.match(probe,/var now=DateTime\.UtcNow;Resumed\(now\);/,'a pause between ticks starts the counting again (self-tested in GameSceneProbe.SelfTest)');
 assert.match(cap,/c\.LastAt<=after\|\|\(now-c\.LastAt\)\.TotalMilliseconds>maxAgeMs\|\|/,'Recent: a print older than the caller allows is not given (self-tested in FreezeSelfTest)');
 assert.match(probe,/>1900&&seen>=3&&\(askAt==DateTime\.MinValue\|\|wondering&&Answered\(now\)&&\(!askedBox\|\|!Due\(now\)\)\)\)\{(?:if\(!Alone\)Gave\([^;]*;)?Settle\(\);Hold\(now\);return null;\}/,'sparse pictures: at least three after an input');
 assert.match(bridge,/if\(!GameCapture\.FreezeSelfTest\(\)\)return 10;/);
});

// 2026-11-22 (#714 review): GameStyleProbe and the overlay harness compile GameCapture.cs without the bridge's files. The freeze
// rules (votes by round, A-B-A, the order of the screen checks, Part, a blank print, saved pictures, a dropped window) and the
// scene probe run as their own self-tests, built from those two files only.
const csc=['C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe'].find(f=>fs.existsSync(f));
test('GameCapture.cs builds on its own; its freeze rules and the scene probe pass their self-tests',{skip:!csc&&'no csc'},()=>{
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-capture-freeze-')),exe=path.join(dir,'freeze.exe'),main=path.join(dir,'main.cs');
 /* GameCapture.cs (as GameStyleProbe and the overlay harness build it) and the scene probe that reads through it */
 fs.writeFileSync(main,'static class FreezeMain{static int Main(){return !GameCapture.FreezeSelfTest()?1:!GameSceneProbe.SelfTest()?2:0;}}');
 try{execFileSync(csc,['/nologo','/target:exe','/platform:x64','/reference:System.Drawing.dll','/out:'+exe,
   ...['native/GameCapture.cs','native/GameSceneProbe.cs'].map(f=>path.join(__dirname,'..',f)),main],{windowsHide:true});
  let code=0;try{execFileSync(exe,[],{windowsHide:true,timeout:30000});}catch(e){code=e.status;}
  assert.equal(code,0,'1: GameCapture.FreezeSelfTest failed, 2: GameSceneProbe.SelfTest failed');}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('引擎说台词还在页上时，菜单和回想盖住它只停别的截图，场景检查继续看台词回来',()=>{
 const {GalNative}=require('../core/gal-native.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const run=shown=>{
  const sent=[],hooks={profile:profileFor({engine:'bgi',exe:'BGI.exe'}),engineBody:{shown}},gal={hooks,send:m=>sent.push(m),artScan(){}};
  hooks.hidingWanted=true;hooks.wanted=true;
  GalNative.prototype.visualEvent.call(gal,{type:'dialogScene',visible:false});
  return sent.filter(m=>m.type==='visualActivity').at(-1);
 };
 assert.equal(run(['いる']).lineStands,true);
 assert.equal(run(null).lineStands,undefined);
 const cap=read('native/CaptureSchedule.cs');
 assert.match(cap,/mode==6&&use!=Use\.BoxReturn\)return true;/);
});

/* 2026-12-24 cloud runs (Siglus, BGI, Artemis, N2System, AliceSoft, an engine of its own): the wheel opened the game's backlog and
   MeguLit's line stayed on it. The picture was only looked at after a click, and only for a new scene. The self-test above plays the page
   (GameSceneProbe.SelfTest, a page the player opened); this is what asks for it and what its answer does. */
test('page.coveredByPage: asked for in a game nobody calibrated only, and an engine that knows its text window does not overrule the page',()=>{
 const {GalNative}=require('../core/gal-native.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const asked=profile=>{const sent=[],gal={hooks:{profile},send:m=>sent.push(m)};GalNative.prototype.visualEvent.call(gal,{gameProfile:profile});return sent.find(m=>m.type==='captureProfile').coveredByPage;};
 for(const engine of ['kirikiri','siglus','bgi','artemis','unknown'])assert.equal(asked(profileFor({engine,exe:'Z:/no/game.exe'})),true,engine);
 assert.equal(asked(profileFor({engine:'siglus',user:{page:{coveredByPage:false}}})),undefined);
 assert.equal(asked(require('./helpers/kirikiri-seeded.cjs').seeded()),undefined);
 const gal=Object.assign(Object.create(GalNative.prototype),{hooks:{windowKnown:true}});
 assert.equal(gal.staleScene({type:'dialogScene',visible:false,box:true}),true);
 for(const visible of [false,true])assert.equal(gal.staleScene({type:'dialogScene',visible,box:true,page:true}),false);
 const bridge=read('native/GalWindowBridge.cs'),gate=read('native/ReaderPointerGate.cs');
 assert.match(gate,/bool RouteWheel\(int message,Mouse mouse\)\{\s*TellWheel\(message,mouse\);/,'the wheel over the game reaches the probe, also while the layer is away (ReaderPointerGate.SelfTest)');
 assert.match(bridge,/ReaderPointerGate\.WheelSeen=ScenePages\?GameWheel:/);
 assert.match(bridge,/SceneInput\(DateTime\.UtcNow,wheel==1\|\|keyed\)/);
});

/* 2026-12-25 cloud run of an uncalibrated Siglus game: a click on the button of the text window opened the game's menu and from it the save
   page, and MeguLit's line stood over both for minutes. Only a wheel up, a right click or Escape was looked at as the opening of a page. The
   picture cannot tell such a click from the next line, the engine can: the line is still on its page. On the save page the clicks went on,
   and the beginning of the line written on a slot was read as the next line. */
test('点台词框上的按钮打开菜单、存档页：引擎说这句还在页上，就收起台词；存档栏上的字不当新句子',()=>{
 const {GalNative}=require('../core/gal-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{HookNative}=require('../core/hook-native.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const LINE='「まあまあ、そう緊張しないで。まずは目覚めのピーナッツ油でも飲みなよ」',SLOT='見知らぬ空ナギ「まあまあ、そう緊張しないで。まずは目覚めのピー…',NEXT='「とびきり、濃厚なやつにしておいたからね」';
 for(const engine of ['siglus','kirikiri','bgi','reallive','livemaker','artemis','tyranoscript','system4','nitroplus','rpgmaker','unity']){
  const profile=profileFor({engine,exe:'Z:/no/game.exe'}),events=[],sent=[];let now=100000;
  const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now);hook.trace=()=>{};hook.send=()=>{};hook.profile=profile;
  const placement=Object.assign(Object.create(OverlayPlacement.prototype),{profile,current:{id:engine+':59',engine},engineSeen:true,clears:true/* it has cleared the lines before this one */,goneId:null});
  const gal=Object.assign(Object.create(GalNative.prototype),{hooks:hook,placement,state:{},send:m=>sent.push(m),artScan(){}});
  const said=()=>events.filter(m=>m.hookSource).map(m=>m.hookSource),speak=text=>{now+=5000;hook.source({text,origin:'live'},engine);};
  assert.equal(gal.lineOnPage(),true,engine);
  placement.goneId=engine+':59';assert.equal(gal.lineOnPage(),false,engine+': cleared by the game, so it is the next line or a scene without one');placement.goneId=null;
  speak(LINE);assert.deepEqual(said(),[LINE],engine);
  gal.visualEvent({type:'dialogScene',visible:false,page:true,box:true});assert.equal(hook.pageOver,true);
  gal.visualEvent({type:'readerInput',complete:true});speak(SLOT);
  assert.deepEqual(said(),[LINE],engine+': the save page is still up, its slot is no line');
  placement.current={id:engine+':60',engine};speak(NEXT);
  assert.deepEqual(said(),[LINE,NEXT],engine+': the story went on, whether or not the page was seen to close');
 }
 const bridge=read('native/GalWindowBridge.cs');assert.match(bridge,/type="scenePage",inputAt=Scene\.InputMillis/);assert.match(bridge,/if\(Scene\.OverLine\(input\)\)Emit/);
});

/* 2026-12-25 cloud run, a game's first line on its first start: the click that ended the title, the line 90 ms later, the scene fading in under
   both. The picture was compared with the one at the click, "scene changed 100%", and the reader was away for as long as the line stood */
test('台词在那次点击之后才出现：画面变了是它自己的场景淡入，阅读层留着；之后再打开菜单照样收起',t=>{
 const {GalNative}=require('../core/gal-native.cjs'),Body=require('../core/engine-body.cjs'),{live}=require('./helpers/engine-body-live.cjs');
 const {hook}=live(t,require('../core/profiles/index.cjs').profileFor({engine:'horkeye',exe:'Z:/no/game.exe'})),gal=Object.assign(Object.create(GalNative.prototype),{hooks:hook});
 let now=1090;hook.now=()=>now;
 const changed=(inputAt,more)=>gal.staleScene({type:'dialogScene',visible:false,box:false,inputAt,...more});
 assert.equal(changed(1000),false,'没有台词在页上：听画面的');
 Body.receive(hook,'ToMe_DRAWRUN engine=horkeye body=1 at=0 canvas=960,540 size=24 color=- pen=224,420,24;248,420,24 text=夜、');
 assert.ok(Body.standing(hook));
 assert.equal(changed(1000),true);
 assert.equal(changed(1000,{page:true}),false,'游戏自己的页面盖上来');
 assert.equal(changed(3000),false,'台词出来以后又点开的菜单');
 assert.deepEqual(gal.scenePage({inputAt:1000}),{type:'dialogSceneLine'},'点击之后才放上来的台词：不收，画面从这里重新比');
 assert.deepEqual(gal.scenePage({inputAt:3000}),{type:'scenePage',inputAt:3000},'台词出来以后点开的菜单：收起');
 Body.clear(hook);assert.equal(changed(1000),false,'引擎清掉这句以后');
 /* 2026-12-25 cloud run: a right click hid the text window and the options, the next one brought them back, and that was taken for a page */
 const say=(n,y)=>Body.receive(hook,`ToMe_DRAWRUN engine=horkeye body=${n} at=0 canvas=960,540 size=24 color=- pen=${[...'「お誕生っすか」'].map((_,i)=>`${224+i*24},${y},24`).join(';')} text=「お誕生っすか」`);
 for(const [y,stale] of [[420,true],[100,false]]){
  now+=20000;say(2,420);now+=1000;Body.clear(hook);now+=9000;const input=now;now+=40;say(3,y);
  assert.equal(changed(input,{page:true}),stale,stale?'右键把藏起来的台词框放回来':'历史记录把同一句写在别处');
  assert.equal(changed(now+3000,{page:true}),false,'之后再打开的页面照样收');Body.clear(hook);
 }
});
/* 2026-12-25 cloud run (NeXAS): opening the save page cleared the page of text; right click there closed it, the engine put the page back 60 ms later, and
   a second after that the probe took the change for a page the player had opened: nothing on the screen until the next line */
test('存档页右键退回：引擎把台词放回来了，画面整个变了不再当成又开了一页；台词还在时右键开的页照样收起',t=>{
 const {GalNative}=require('../core/gal-native.cjs'),Body=require('../core/engine-body.cjs'),{live}=require('./helpers/engine-body-live.cjs');
 const {hook}=live(t,require('../core/profiles/index.cjs').profileFor({engine:'nexas',exe:'Z:/no/game.exe'})),gal=Object.assign(Object.create(GalNative.prototype),{hooks:hook});
 let now=1000;hook.now=()=>now;const line=n=>Body.receive(hook,'ToMe_DRAWRUN engine=nexas body='+n+' at=0 canvas=1920,1080 size=49 color=fff0f0f0 pen=167,81,46;214,81,46 text=朝だ');
 const page=inputAt=>gal.staleScene({type:'dialogScene',visible:false,box:true,page:true,inputAt});
 line(1);assert.equal(page(3000),false,'台词在页上时右键开了存档页');
 now=3050;Body.receive(hook,'ToMe_DRAWRUN engine=nexas cleared=1');now=9060;line(1);
 assert.equal(page(9000),true,'右键退回，台词放回来了');
 assert.equal(page(12000),false,'之后又开的一页');
 now=15040;Body.receive(hook,'ToMe_DRAWRUN engine=nexas cleared=1');line(2);assert.equal(page(15000),false,'开页时引擎把台词重画了一遍');
});

/* 2026-12-25 cloud run (NeXAS, a page of text over the whole window): the game asked 「タイトルに戻りますか？」 in a small box, and the page and its
   translation stayed over YES and NO. The probe says where such a box lies (its self-test above); it covers the line only where the text is */
test('整页台词上弹出游戏的确认框：压在字上就收起台词，没压到字的不收',()=>{
 const {GalNative}=require('../core/gal-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const row=(y,n)=>Array.from({length:n},(_,i)=>[80+i*32,y,31,33]),ask=(rects,over)=>{
  const placement=Object.assign(Object.create(OverlayPlacement.prototype),{profile:profileFor({engine:'nexas',exe:'Z:/no/game.exe'}),client:[1280,720],rowPage:rects.map((r,i)=>({id:'nexas:'+i,rects:r})),current:{id:'nexas:9',engine:'nexas',rects:rects.at(-1)},engineSeen:true,clears:true,goneId:null});
  return Object.assign(Object.create(GalNative.prototype),{hooks:{},placement}).scenePage({inputAt:5,over:over&&[.267,.342,.466,.278]});};
 const page=[row(54,17),row(214,22),row(318,17),row(366,23)],foot=[row(590,20)];
 assert.deepEqual(ask(page,true),{type:'scenePage',inputAt:5});
 assert.equal(ask(foot,true),null,'the line in its box at the foot of the window stays');
 assert.deepEqual(ask(foot,false),{type:'scenePage',inputAt:5},'a page of the game over everything, as before');
 assert.match(read('native/GalWindowBridge.cs'),/type="scenePage",inputAt=Scene\.InputMillis,over=Scene\.Over/);
});

/* 2026-12-25 cloud runs of games nobody calibrated: MeguLit's line stood over the game's save page and menus.
   Artemis: the question was asked and answered (the line is still on its page), and then the answer to it was thrown away, because an engine
   that says when its line leaves is not to be asked about its text window. It says nothing about a page over it.
   YU-RIS: it never says that a line left, so the question had no answer. */
test('没校准的游戏点开存档页、菜单：引擎自己报台词在不在的（Artemis）、从不报离开的（YU-RIS）都收起台词，关掉后第一眼就有',()=>{
 const {GalNative}=require('../core/gal-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const over=Object.create(GalNative.prototype);
 const shown=[];Object.assign(over,{hooks:{textBoxKnown:true},placement:{lineOnPage:()=>true},visualEvent:m=>shown.push(m.visible),send(){}});
 const say=m=>{if(!over.staleScene(m))over.visualEvent(m);};
 say({type:'dialogScene',visible:false,box:true,inputAt:5});assert.deepEqual(shown,[],'the text window alone: the engine knows');
 say({type:'dialogScene',visible:false,box:true,page:true,inputAt:5});say({type:'dialogScene',visible:true,box:true,page:true,inputAt:5});
 assert.deepEqual(shown,[false,true]);
 const ask=(engine,more,inputAt=5000)=>{
  const placement=Object.assign(Object.create(OverlayPlacement.prototype),{profile:profileFor({engine,exe:'Z:/no/game.exe'}),client:[800,600],send(){},hidden(){},lookAround(){},learn(){},why(){},placed(){},engineSeen:true,clears:false,goneId:null,...more});
  const clock=Date.now;Date.now=()=>3000;try{placement.emitLine({id:engine+':2',engine,text:'そう',rects:[[231,451,23,25],[256,451,23,25]],client:[800,600]});}finally{Date.now=clock;}
  return Object.assign(Object.create(GalNative.prototype),{hooks:{},placement}).scenePage({inputAt});};
 assert.deepEqual(ask('yuris'),{type:'scenePage',inputAt:5000});
 assert.deepEqual(ask('yuris',{},2000),{type:'dialogSceneLine'},'the line came after that click: its own scene');
 assert.equal(ask('horkeye',{clears:true,goneId:'horkeye:2'}),null,'an engine that says its line left');
});

/* 2026-12-25 cloud run (Light.vn, at the options): a right click put the text window away, the next one brought it back. The engine said so and the
   reader showed the line, but the probe went on waiting for the picture and dropped the wheel up that opened the backlog: line, options and
   translations stood over it. What the probe does with the word is in GameSceneProbe.SelfTest */
test('停在选项时右键收起又放回台词框，再打开历史：引擎说台词回来了，画面探头也知道，下一次打开照样收起',t=>{
 const {GalNative}=require('../core/gal-native.cjs'),Body=require('../core/engine-body.cjs'),{live}=require('./helpers/engine-body-live.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 for(const engine of ['lightvn','nexas','horkeye']){
  const {hook}=live(t,profileFor({engine,exe:'Z:/no/game.exe'})),sent=[],gal=Object.assign(Object.create(GalNative.prototype),{hooks:hook,send:m=>sent.push(m),artScan(){}});
  const emit=hook.emit.bind(hook);hook.emit=m=>{emit(m);if(m.type==='dialogScene')gal.visualEvent(m);};
  const line=n=>Body.receive(hook,`ToMe_DRAWRUN engine=${engine} body=${n} at=0 canvas=1280,720 size=30 color=- pen=${[...'「お誕生っすか」'].map((_,i)=>`${123+i*30},601,30`).join(';')} text=「お誕生っすか」`);
  const back=()=>sent.filter(m=>m.type==='dialogSceneBack');
  line(1);gal.sceneTold=5000;gal.visualEvent({type:'dialogScene',visible:false,box:true,page:true,inputAt:5000});
  Body.clear(hook);line(2);
  assert.deepEqual(back(),[{type:'dialogSceneBack',scene:5000}],engine);
  /* the probe's own word is not sent back to it, nor one when nothing was hidden */
  gal.visualEvent({type:'dialogScene',visible:false,box:true,page:true,inputAt:9000});gal.visualEvent({type:'dialogScene',visible:true,box:true,page:true,inputAt:0});
  Body.clear(hook);line(3);assert.equal(back().length,1,engine);
 }
 assert.match(read('native/GalWindowBridge.cs'),/type=="dialogSceneBack"\)\{lock\(Scene\)Scene\.Back\(/);
});

/* 2027-01-02 cloud run (S22, Softpal): at the title the engine said its window was away, and the game went on with the very same line over another picture.
   The probe held that against the picture from before the title and hid the line 0.47 s after it had come, until the next one */
test('回到标题再接着玩，第一句和离开前是同一句：引擎把它重新画上了，画面探头不再拿离开前的画面去比',t=>{
 const {GalNative}=require('../core/gal-native.cjs'),Body=require('../core/engine-body.cjs'),{live}=require('./helpers/engine-body-live.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const {hook}=live(t,profileFor({engine:'softpal',exe:'Z:/no/game.exe'})),sent=[],gal=Object.assign(Object.create(GalNative.prototype),{hooks:hook,send:m=>sent.push(m),artScan(){}});
 const emit=hook.emit.bind(hook);hook.emit=m=>{emit(m);if(m.type==='dialogScene'||m.type==='hookDialog')gal.visualEvent(m);};
 const say=s=>Body.receive(hook,'ToMe_DRAWRUN engine=softpal '+s),line=n=>say(`body=${n} at=0 canvas=1280,720 size=30 color=- pen=${[...'「お誕生っすか」'].map((_,i)=>`${123+i*30},601,30`).join(';')} text=「お誕生っすか」`);
 line(1);say('window=0');assert.equal(sent.at(-1).covered,true,'the probe knows that the window is away');
 say('cleared=1');line(2);
 assert.equal(sent.filter(m=>m.type==='dialogSceneBack').length,1,'and that the line is set again, before the window is back');
 say('window=1');assert.ok(!sent.at(-1).covered);
});

/* 2026-12-26 cloud runs (Light.vn): the same right clicks, and in every other run the text box came back empty beside its options */
test('停在选项时收起又放回台词框：引擎说台词回来了，台词和选项一起显示；沉浸开关关着也一样',()=>{
 for(const immersion of [true,false])for(const page of [true,false]){
  let now=1000;const out=[],im=new Immersion(m=>out.push(m),()=>now);im.configure({immersion,dialogDetection:'hook'});im.bind('game');im.source('「お誕生っすか」','lightvn');
  im.choices(true);
  if(immersion){im.source('','lightvn');now+=400;im.tick();assert.deepEqual(out.at(-1),{dialogVisible:true,choiceOnly:true},'the engine cleared the line');}
  im.window(false,'window hidden',page);
  im.scene(true,'scene page put back');
  assert.equal(im.visible,true);assert.ok(!im.choiceOnly);assert.equal(out.at(-1).dialogVisible,true);assert.ok(!out.at(-1).choiceOnly,'the line stands beside the options');
 }
 /* the picture's word alone, and the options' own hide, stay as they are */
 const out=[],im=new Immersion(m=>out.push(m),()=>1000);im.configure({immersion:true,dialogDetection:'hook'});im.bind('game');im.choices(true);im.window(false,'window hidden');im.scene(true,'scene scene back');
 assert.equal(im.choiceOnly,true);
});

/* 2026-12-25 cloud run (KiriKiri): opening the settings page sent the names of its layers through the text hook, and they stood in the text
   box as the line when the page was closed */
test('开过设置页再退回来，台词还是那一句，不是设置控件的名字',()=>{
 const {HookNative}=require('../core/hook-native.cjs'),{profileFor}=require('../core/profiles/index.cjs'),{controlNames}=require('../core/text-sanity.cjs');
 let now=100000;const events=[],hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now+=5000),from={origin:'live',sourceName:'KiriKiri4',sourceCode:'HW-4*14:-4*0@141254'};
 hook.trace=()=>{};hook.send=()=>{};hook.profile=profileFor({engine:'kirikiri',exe:'Z:/no/game.exe'});
 hook.source({text:'「街も浮かれてきたわね」',...from},'KiriKiri4');
 hook.source({text:'スライダー背景'+'スライダータブ'.repeat(97),...from},'KiriKiri4');
 assert.deepEqual(events.filter(m=>m.hookSource).map(m=>m.hookSource),['「街も浮かれてきたわね」']);
 assert.equal(controlNames('スライダー背景スライダータブスライダータブスライダー背景音量'),true);
 for(const s of ['「タブを開いて、背景のボタンを押して」','背景のスライダーとタブを直した。','背景','ドキドキドキドキドキドキ','タスケテタスケテタスケテタスケテ'])assert.equal(controlNames(s),false,s);
});

/* 2026-12-25 cloud run of an uncalibrated game: the backlog opened while options were up. Nothing looked at the picture as long as options
   stood, so their readings and the line stayed on the backlog; and a hide found there would have left the options. */
test('选项还在时打开历史记录：选项和台词一起收起，关掉后一起回来',()=>{
 const game=()=>{let now=1000;const out=[],im=new Immersion(m=>out.push(m),()=>now);im.configure({immersion:true,dialogDetection:'hook'});im.bind('game');im.source('「お誕生っすか」','lightvn','');im.choices(true);return {im,out};};
 for(const cleared of [false,true]){
  const {im,out}=game();im.window(false,'window a page of the game over the line',true);
  assert.equal(im.visible,false);assert.equal(out.at(-1).dialogVisible,false,'the whole layer, options too');
  const n=out.length;if(cleared)im.choices(false);im.choices(true);
  assert.equal(out.length,n,'options read while the page is up do not bring the layer back over it');
  im.window(true,'window text window back',true);
  assert.deepEqual(out.at(-1),{dialogVisible:true},'line and options are back');
 }
 /* only the text window gone: the options stay, without the line; a page over them and its end leave it so */
 const {im,out}=game();im.window(false,'window text window hidden');
 assert.deepEqual(out.at(-1),{dialogVisible:true,choiceOnly:true});
 im.window(false,'page',true);assert.equal(out.at(-1).dialogVisible,false);im.window(true,'back');assert.deepEqual(out.at(-1),{dialogVisible:true,choiceOnly:true});
 assert.match(read('services/reader.cjs'),/immersion\.window\(message\.visible,'window '\+\(message\.reason\|\|''\),message\.page===true\)/);
});
test('选项还在时，只有要找历史记录这类页面的游戏才继续看画面',{skip:!csc&&'no csc'},()=>{
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-options-page-')),exe=path.join(dir,'over.exe'),main=path.join(dir,'main.cs');
 fs.writeFileSync(main,`using System;using System.Diagnostics;static class M{static int Main(){using(var g=new CaptureSchedule((uint)Process.GetCurrentProcess().Id,null)){g.Bind();g.ChoicePanel(true);
  var use=CaptureSchedule.Use.Scene;if(g.Run(use,()=>true))return 1;object over;try{over=Enum.Parse(typeof(CaptureSchedule.Use),"Over");}catch(ArgumentException){return 2;}
  use=(CaptureSchedule.Use)over;if(!g.Run(use,()=>true))return 3;g.Activity(true,false,true);return g.Run(use,()=>true)?4:0;}}}`);
 try{execFileSync(csc,['/nologo','/out:'+exe,path.join(__dirname,'../native/CaptureSchedule.cs'),main],{windowsHide:true});
  let code=0;try{execFileSync(exe,[],{windowsHide:true,timeout:30000});}catch(e){code=e.status;}assert.equal(code,0);}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
 const bridge=read('native/GalWindowBridge.cs');
 assert.match(bridge,/bool options=schedule\.ChoicesVisible;if\(options&&!ScenePages\)return;/);
 assert.match(bridge,/if\(options&&!looking\)return;/);
});

/* 2026-12-25 (3days（三天）, live): the scene probe saw the title screen and the save page over the line, and nothing was done about it */
test('从剧本猜成整屏文字的游戏，引擎自己报台词在不在页上：回标题、开存档页照样收起台词；有种子的不变',()=>{
 const game=(away,page)=>{let now=1000;const out=[],im=new Immersion(m=>out.push(m.dialogVisible),()=>now);im.flowGame=()=>true;im.awayWithoutLine=()=>away;im.enginePage=()=>page;im.engineDrew=()=>page===true;
  im.configure({immersion:true,dialogDetection:'hook'});im.bind('game');im.source('ピ。','gdi','');return im;};
 for(const hide of [im=>im.window(false,'window a page of the game over the line: box 100%',true),im=>im.scene(false,'scene changed 83%, box 43%')]){
  const own=game(true,true);hide(own);assert.equal(own.visible,false,'画面整个换掉了');
  own.source('これでよしっ！','gdi','');assert.equal(own.visible,true,'下一句照常出来');
  for(const kept of [game(false,true),game(true,null)]){hide(kept);assert.equal(kept.visible,true,'有种子的、引擎什么都没报的不变');}
 }
});
/* 2026-12-25 (S22, a cloud run): 「タイトルに戻りますか？」 was read again as it faded, and the look at the click that answered it ended */
test('点掉确认框以后同一组选项又被认出一次：告诉原生侧这不是点击带来的新选项；换了句子再出现就算新的',()=>{
 const {GalNative}=require('../core/gal-native.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const sent=[],state={hookSequence:7},gal=Object.assign(Object.create(GalNative.prototype),{hooks:{profile:profileFor({engine:'softpal',exe:'Z:/no/game.exe'}),trace(){},state},state:{},send:m=>sent.push(m),artScan(){}});
 const say=texts=>{gal.visualEvent({hookChoices:texts?{items:texts.map(text=>({text}))}:null});return sent.filter(m=>m.type==='choicePanel').at(-1);};
 assert.deepEqual(say(['はい','いいえ']),{type:'choicePanel',visible:true});say(null);
 assert.deepEqual(say(['はい','いいえ']),{type:'choicePanel',visible:true,again:true});say(null);
 assert.deepEqual(say(['行く','行かない']),{type:'choicePanel',visible:true});say(null);
 state.hookSequence=8;assert.deepEqual(say(['行く','行かない']),{type:'choicePanel',visible:true});
 assert.match(read('native/GalWindowBridge.cs'),/looking=Scene\.Watches\(DateTime\.UtcNow,options\)/);
 /* the options read again while they fade block a frame that was due: another one is taken, or nobody sees the title come up (S22) */
 assert.match(read('native/GalWindowBridge.cs'),/retryCurrent:!watch\)&&!watch&&schedule\.Epoch==epoch\)lock\(Scene\)if\(Scene\.Due\(DateTime\.UtcNow\)\)ProbeFrames\.Confirm\(/);
});

/* 2026-12-25 (素晴らしき日々 live, a save loaded from the title screen right at its options): the way from the title to the load page was a new
   scene, no line ever ended it, and every capture stayed paused: the options were never looked at. */
test('换了场景以后出来的是选项：没校准过的游戏继续找，找到就算这个场景结束；玩家自己打开的页面底下不找',()=>{
 const {GalNative}=require('../core/gal-native.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const game=profile=>{const sent=[],gal=Object.assign(Object.create(GalNative.prototype),{hooks:{profile},send:m=>sent.push(m),artScan(){}});return {gal,last:()=>sent.filter(m=>m.type==='visualActivity').at(-1)};};
 const away={type:'dialogScene',visible:false,box:false};
 const {gal,last}=game(profileFor({engine:'bgi',exe:'Z:/no/game.exe'}));gal.visualEvent(away);
 assert.equal(last().paused,true);assert.equal(last().looks,true);assert.equal(gal.hooks.lineAway,true);
 gal.visualEvent({hookChoices:{items:[{text:'屋上へ'},{text:'体育館へ'}]}});
 assert.equal(last().paused,false,'the backlog over these options can be looked for');assert.equal(last().looks,undefined);
 const page=game(profileFor({engine:'bgi',exe:'Z:/no/game.exe'}));page.gal.visualEvent({...away,box:true,page:true});
 assert.equal(page.last().looks,undefined);page.gal.visualEvent({hookChoices:{items:[{text:'屋上へ'},{text:'体育館へ'}]}});
 assert.equal(page.last().paused,true,'the page is still up');
 const known=game(require('./helpers/kirikiri-seeded.cjs').seeded());known.gal.visualEvent(away);assert.equal(known.last().looks,undefined,'a calibrated game as before');
});
test('找选项的截图在换场景后不停；只截图的那一步不被忙碌的电脑拖住，读字时不占着截图锁',{skip:!csc&&'no csc'},()=>{
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-options-scene-')),exe=path.join(dir,'looks.exe'),main=path.join(dir,'main.cs');
 fs.writeFileSync(main,`using System;using System.Diagnostics;using System.Threading;static class M{static int Main(){using(var g=new CaptureSchedule((uint)Process.GetCurrentProcess().Id,null)){g.Bind();
  g.Activity(true);if(g.Run(CaptureSchedule.Use.Choices,()=>true))return 1;
  g.Activity(true,looks:true);if(!g.Run(CaptureSchedule.Use.Choices,()=>true)||g.Run(CaptureSchedule.Use.Scene,()=>true))return 2;
  g.Activity(true,true,looks:true);if(!g.Run(CaptureSchedule.Use.Choices,()=>true))return 3;
  g.Activity(true);if(g.Run(CaptureSchedule.Use.Choices,()=>true))return 4;
  g.Activity(false);var own=Thread.CurrentThread.Priority;Thread.CurrentThread.Priority=ThreadPriority.BelowNormal;var held=ThreadPriority.Lowest;
  g.Run(CaptureSchedule.Use.Art,()=>{held=Thread.CurrentThread.Priority;return true;},brief:true);
  return held==ThreadPriority.Normal&&Thread.CurrentThread.Priority==ThreadPriority.BelowNormal?0:5;}}}`);
 try{execFileSync(csc,['/nologo','/out:'+exe,path.join(__dirname,'../native/CaptureSchedule.cs'),main],{windowsHide:true});
  let code=0;try{execFileSync(exe,[],{windowsHide:true,timeout:30000});}catch(e){code=e.status;}assert.equal(code,0);}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
 const locator=read('native/PageLocator.cs'),scan=locator.slice(locator.indexOf('CaptureSchedule.Use.NamedArt:'));
 const locked=scan.slice(0,scan.indexOf('brief:true'));
 assert.match(locked,/EvidenceCapture\.Read\(target,shot\)/);assert.doesNotMatch(locked,/OcrLock|Matches\(/,'read after the lock is given back');
});

/* 2026-12-25 云端实测 S28：从标题开新游戏，引擎说了三次「文字窗口回来了」，头一次阅读层看出上面盖着游戏的页面。那之后截图一直停着，
   后两次没有人再看，旧的那句就画在序章的标题画面上，直到新句子出来。 */
test('游戏的页面盖住台词以后，引擎又说文字窗口回来了：截图要重新开始，原生侧才看得出那还是不是这一句',()=>{
 const {GalNative}=require('../core/gal-native.cjs'),{profileFor}=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs');
 const sent=[],hooks={profile:profileFor({engine:'advhd',exe:'Z:/no/game.exe'}),trace(){},now:()=>1e6,gamePid:()=>1,emit:m=>gal.visualEvent(m)};
 const gal=Object.assign(Object.create(GalNative.prototype),{hooks,state:{},send:m=>sent.push(m),artScan(){}});
 const last=()=>sent.filter(m=>m.type==='visualActivity').at(-1);
 /* AdvHD 自己的层用 ToMe_DIALOG 报（AdvhdBody.h，HookBridge.cs 转成 hookDialog），别的层用 window= */
 for(const window of [shown=>gal.visualEvent({type:'hookDialog',engine:'advhd',visible:shown}),shown=>B.receive(hooks,'ToMe_DRAWRUN engine=advhd window='+(shown?1:0))]){
 window(false);assert.deepEqual([last().paused,last().covered],[true,true]);window(true);assert.deepEqual([last().paused,!!last().covered],[false,false]);
 gal.visualEvent({type:'dialogScene',visible:false,page:true,box:true});assert.equal(last().paused,true);assert.equal(hooks.pageOver,true);
 window(false);window(true);assert.deepEqual([last().paused,!!last().covered],[false,false],'有人看着');assert.equal(hooks.pageOver,false);
 }
});
