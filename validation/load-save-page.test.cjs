// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 盲测 サクラノ詩（樱之诗）（BGI，没校准过），hook-events.log 07:36:22 - 07:37:44：游戏重启后从标题直接读档，原文藏了，MeguLit 也没画，框空到下一句；
   读档页存档格里的日期和预览被当成台词画了出来；阅读页中途重新载入后，整局字的位置、颜色、大小都错。
   记录按日志里的次序走真实的 Runtime → Reader → GalNative → HookNative → OverlayPlacement，阅读层收到的每条消息再给真实页面，断言屏幕上的字。 */
process.env.MEGULIT_RELAY_BASE='off';process.env.MEGULIT_OFFLINE='1';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
/* one folder for the file: core/layout.cjs keeps the first it is asked for */
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-load-first-')),{TEMP,TMP}=process.env;process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
for(const dir of ['logs','data/config','native','temp'])fs.mkdirSync(path.join(root,dir),{recursive:true});
for(const f of ['GalWindowBridge.exe','HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(root,'native',f),'');
test.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:100}));
const Profiles=require('../core/profiles/index.cjs'),{openReader}=require('./helpers/study-reader.cjs');
const LINE='　木箱から見つめる世界はどんなだろうか？',SLOT=LINE.trim(),NEXT='　彼の世界の終わり。',bare=t=>t.replace(/\s/g,'');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
/* engine: [the engine's name, the name of its text hook] */
const BGI=['bgi','EmbedBGI'];
function rows(engine,serial,text,top=586){
 const all=[...text],out=[];for(let a=0;a<all.length;a+=16){const part=all.slice(a,a+16);
  out.push(`ToMe_DRAWRUN engine=${engine} body=${serial} at=${a} canvas=1280,720 size=30 color=ff205080 edge=e0e0e0 pen=${part.map((_,i)=>`${90+(a+i)*28},${top},28`).join(';')} text=${part.join('')}`);}
 return out;
}
async function game(t,[engine,hookName]=BGI){
 process.env.TEMP=process.env.TMP=path.join(root,'temp');
 const {Runtime}=require('../services/runtime.cjs'),{HookNative}=require('../core/hook-native.cjs');
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 const told=[],runtime=new Runtime(root,(event,data)=>{if(event==='reader-event')told.push(JSON.parse(JSON.stringify(data)));});
 const child=()=>{const c=new EventEmitter();return Object.assign(c,{exitCode:null,signalCode:null,pid:4321,stdout:new PassThrough(),stderr:new PassThrough(),stdin:new Writable({write(_,__,done){done();}}),kill(){c.exitCode=0;c.emit('exit',0);return true;}});};
 const windows=child(),hooks=child();runtime.spawnReaderNative=()=>windows;
 t.after(async()=>{const h=runtime.reader?.gal?.hooks;if(h)h.process=null;hooks.stdout.end();await runtime.stopReading().catch(()=>{});Object.assign(process.env,{TEMP,TMP});});
 await runtime.call({action:'reader_attach',pid:process.pid,hwnd:'4242'});
 const reader=runtime.reader,gal=reader.gal,hook=gal.hooks,place=gal.placement,profile=Profiles.profileFor({engine,exe:'game.exe',layoutReady:engine});
 clearInterval(hook.timer);hook.folder=path.join(root,'native');hook.layout={...hook.layout,hook:hook.folder};hook.target={pid:424243,hwnd:'123',name:'game.exe',started:'1797256526000'};hook.gamePid=()=>424243;
 reader.immersion.configure({immersion:true,dialogDetection:'hook'});
 runtime.readerReady=true;gal.state={...gal.state,bound:true,gameProcessId:424243,gameStarted:'1797256526000',interfaceMode:'translation'};
 hook.setProfile(profile,{engine,exe:'game.exe'});hook.spawn=()=>hooks;hook.wanted=true;hook.windowState={bound:true};hook.configure=()=>{};/* connected already: the settings do not decide that here */hook.start(hook.target);hook.hidingWanted=true;hook.enabled=true;
 gal.profile=place.profile=profile;reader.emit('reader-event',{type:'bound',bound:true,gameProfile:profile});
 place.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:424243,gameStarted:'1797256526000',layout:{clientWidth:1280,clientHeight:720}});
 Object.assign(process.env,{TEMP,TMP});

 const say=async(...m)=>{for(const x of m)hooks.stdout.write(JSON.stringify(x)+'\n');await wait(15);};
 const id=role=>'fa3900:0:'+role,code='HOOK@1:game.exe';
 const api={runtime,reader,gal,hook,place,told,say,
  feed:(...lines)=>say(...lines.flat().map(line=>({type:'hookEngineDraw',engine,line}))),
  stream:role=>say({type:'hookThreads',hookThreads:[0,1].map(n=>({id:id(n),name:hookName,code,sample:'',selected:n===role,embeddable:true}))}),
  left:(from,to,reason)=>say({type:'hookStreamLeft',id:id(from),code,to:to===''?'':id(to),...(reason&&{reason})}),
  read:text=>say({type:'hookSource',text,sourceName:hookName,sourceCode:code,hookActive:true}),
  scene:async(visible,reason)=>{gal.visualEvent({type:'dialogScene',visible,box:false,reason,inputAt:Date.now()-900});reader.event({type:'dialogScene',visible,box:false,reason});await wait(15);}};
 await api.feed(`ToMe_DRAWRUN engine=${engine} ready`);hook.engineLayout={engine,pid:424243};
 return api;
}
const sources=g=>g.told.filter(m=>m.hookSource).map(m=>m.hookSource.trim());
/* the load page: the bridge has changed to the stream of everything else, and the slots come down it */
async function loadPage(g){await g.stream(1);await g.left(1,0);await g.stream(0);await wait(60);await g.read('27/01/01\n16:28:31　木箱から見つめる世界はどんなだろうか？\n27/01/01\n16:27:51　'+SLOT);await wait(310);await g.read(SLOT);await wait(310);}
/* 07:37:35: the engine lays the sentence out, 0.15 s later its text comes down the stream of the message */
async function loaded(g,engine='bgi'){await g.feed(`ToMe_DRAWRUN engine=${engine} window=1`,...rows(engine,1,LINE));await g.left(0,'','autoSelectSkip');await wait(80);await g.stream(1);await g.read(SLOT);await wait(60);}/* without the space the line begins with, as in the slot: 19 characters both times in the log */

/* a new reader page that is given these messages -> what stands on it: text, and place, size and colour of each character */
async function page(t,messages,{blank=false}={}){
 const open=await openReader(t,()=>({replies:[]}));if(!open)return null;
 const got=await open.page.evaluate(async({messages,blank})=>{
  const b=window.__megulitChinese,send=window.playLine,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:c,pos:'名詞',source:'SudachiDict Full'}));
  b.applyGalPreferences({typewriter:false,furigana:false,autoScale:false},{persist:false});
  b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:84,readerY:412,readerWidth:920,readerHeight:180});
  for(const m of messages){send(m);await wait(5);}
  const look=()=>[...document.querySelectorAll('.sentence-window .sentence-text:not(.megulit-old-line) .char-token')].filter(n=>n.textContent.trim()&&n.getBoundingClientRect().width&&n.checkVisibility({opacityProperty:true,visibilityProperty:true}));
  if(!blank)for(const end=performance.now()+5000;!look().length&&performance.now()<end;)await wait(20);await wait(900);
  return {text:look().map(n=>n.textContent).join(''),chars:look().map(n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n);return [n.textContent,Math.round(r.left),Math.round(r.top),s.fontSize,s.webkitTextFillColor,s.color].join();}),anchor:document.body.classList.contains('megulit-anchor-mode'),engine:document.body.dataset.gameEngine||'',choiceOnly:document.body.classList.contains('megulit-choice-only')};
 },{messages,blank});
 assert.deepEqual(open.errors,[]);return got;
}

/* RealLive: preview and message come down one stream and cannot be told apart, so the preview is the sentence MeguLit already has */
for(const engine of [BGI,['fvp','EmbedFVP'],['reallive','RealLive']])test(`${engine[0]}：重启后从标题读档，第一句当场画在原位，不等下一句`,{timeout:90000},async t=>{
 const g=await game(t,engine);await loadPage(g);
 await g.scene(false,'scene changed 70%, box 100%');assert.equal(g.reader.immersion.visible,false);
 await loaded(g,engine[0]);
 assert.equal(g.reader.immersion.visible,true,'原文藏着，阅读层也收着');
 await wait(900);assert.equal(g.reader.immersion.visible,true,'画出来以后又收了');
 const got=await page(t,g.told);if(!got)return;assert.equal(got.text,bare(LINE));
});

/* the same sentence as before the game was at the title: its text is not said again, or it comes before its place */
for(const order of ['先排字后报文字','先报文字后排字','只排字'])test(`回标题再读同一句的档（${order}）：照样马上回来`,async t=>{
 const g=await game(t);await g.stream(1);await g.feed(rows('bgi',1,LINE));await g.read(LINE);await wait(60);
 assert.equal(g.reader.immersion.visible,true);assert.deepEqual(sources(g).at(-1),SLOT);
 await g.scene(false,'scene changed 90%, box 100%');await g.feed('ToMe_DRAWRUN engine=bgi cleared=1');await wait(30);assert.equal(g.reader.immersion.visible,false);
 const put=()=>g.feed(rows('bgi',2,LINE));
 if(order==='先报文字后排字'){await g.read(LINE);await put();}else{await put();if(order!=='只排字')await g.read(LINE);}
 await wait(60);assert.equal(g.reader.immersion.visible,true);
});

test('没清过页、只是在标题画面底下又画一遍的同一句，不把阅读层带回来',async t=>{
 const g=await game(t);await g.stream(1);await g.feed(rows('bgi',1,LINE));await g.read(LINE);await wait(60);
 await g.scene(false,'scene changed 90%, box 100%');const one=g.place.current;
 g.place.lastKey='';g.place.emitLine({...one});await g.read(LINE);await wait(60);assert.equal(g.reader.immersion.visible,false);
});

test('读档页存档格里的日期和预览不当成台词，屏幕上一个字也不画',{timeout:90000},async t=>{
 const g=await game(t);await loadPage(g);assert.deepEqual(sources(g),[]);
 const got=await page(t,g.told,{blank:true});if(!got)return;assert.equal(got.text,'');
});

test('正文真的从另一路来时照读：文字比排字先到也不丢',async t=>{
 const g=await game(t);await g.stream(0);await g.read(NEXT);assert.deepEqual(sources(g),[]);
 await g.feed(rows('bgi',1,NEXT));await wait(60);assert.equal(sources(g).at(-1),NEXT.trim());assert.equal(g.reader.immersion.visible,true);
});

test('阅读页重新载入：这一句的位置、大小、颜色和载入前一样',{timeout:120000},async t=>{
 const g=await game(t);await g.stream(1);await g.feed(rows('bgi',1,LINE));await g.read(LINE);await wait(80);
 const before=await page(t,g.told);if(!before)return;assert.equal(before.text,bare(LINE));assert.equal(before.anchor,true);
 g.told.length=0;await g.runtime.call({action:'reader_attach',pid:process.pid,hwnd:'4242'});
 const replies=(await g.reader.message({type:'loadGalPreferences'})).replies,status=replies.find(r=>r.method==='galStatus');
 assert.equal(g.gal.state.hookSource?.trim(),SLOT);
 const after=await page(t,[...g.told,{type:'call',method:'galStatus',args:[{...status.args[0],hookSource:g.gal.state.hookSource,hookActive:true,receivedText:true}]}]);
 assert.deepEqual(after,before);
});

/* サクラノ刻（樱之刻）, blind test: the game was bound and read, and Alt+T said 「未绑定游戏」 once the page had been loaded again. The bridge names the window
   once, when it binds it (native/GalWindowBridge.cs Bind), and says bound:false with it in the normal interface */
test('阅读页重新载入：Alt+T 顶上仍写着绑定的那个游戏，解除绑定或关掉游戏后才写未绑定',{timeout:120000},async t=>{
 const g=await game(t),say=m=>g.gal.process.stdout.write(JSON.stringify(m)+'\n'),open=await openReader(t,()=>({replies:[]}));
 const again=async()=>{await wait(60);g.told.length=0;await g.runtime.call({action:'reader_attach',pid:process.pid,hwnd:'4242'});await wait(60);return [...g.told];};
 const title=async told=>{await open.page.reload();await open.page.waitForFunction(()=>window.__MEGULIT_READER_READY__);
  return open.page.evaluate(async messages=>{const wait=()=>new Promise(r=>setTimeout(r,80));await wait();for(const m of messages)window.playLine(m);await wait();const bar=document.querySelector('[data-menu-game]')||document.body.appendChild(Object.assign(document.createElement('b'),{}));bar.dataset.menuGame='';window.__megulitChinese.paintBoundWindow();return bar.textContent;},told);};
 say({type:'bound',bound:false,gameProcessId:424243,gameStarted:'1797256526000',gameHwnd:'123',gameTitle:'サクラノ刻'});
 const bound=await again();if(open)assert.equal(await title(bound),'サクラノ刻');
 say({type:'bound',bound:false});const off=await again();if(open)assert.equal(await title(off),'未绑定游戏');
 say({type:'bound',bound:true,gameProcessId:424243,gameStarted:'1797256526000',gameHwnd:'123',gameTitle:'サクラノ刻'});await wait(60);say({type:'gameClosed'});
 const closed=await again();if(open)assert.equal(await title(closed),'未绑定游戏');
});

test('重新载入的阅读页拿到每一项还有效的状态；收掉的、一瞬间的、上一局的不再给',()=>{
 const {PageState}=require('../services/page-state.cjs'),s=new PageState(),say=(...m)=>m.forEach(x=>s.note(x)),all=()=>s.all();
 say({type:'ready',hotkey:true,coverHotkey:true},{type:'fonts',fonts:[1]},{type:'bound',bound:true},{type:'hook',gameProfile:{engine:'bgi'}},{type:'call',method:'galWorkTitle',args:['x']},
  {type:'textPlaceButtons',rects:[1]},{type:'textPlaceMode',on:true,game:'7'},{type:'textPlace',id:'a',text:'あ',rects:[[1]]},{type:'textPlace',typing:true,id:'b',text:'い'},{type:'textPlacePage',lines:[]},
  {type:'artText',id:'1',visible:true,text:'看'},{type:'artText',id:'2',visible:true,text:'板'},{type:'artText',id:'1',visible:false},{type:'artText',menuOpen:true},
  {type:'coverPlate',located:{}},{type:'coverPlate',jpeg:'x'},{type:'hook',hookGameDraws:true,hookGameAside:'top'},{type:'hook',hookNativeLog:true},{type:'dialogVisibility',visible:false},{dialogVisible:false,choiceOnly:true},{type:'waitMarkerFrame'},{type:'gamePress'},{type:'hotkey',hotkey:true});
 const has=(...k)=>k.every(t=>all().some(m=>m.type===t));
 assert.deepEqual(all().slice(0,3),[{bound:true},{gameProfile:{engine:'bgi'}},{type:'textPlaceMode',on:true,game:'7'}]);
 assert.ok(has('fonts','call','textPlaceButtons','textPlace','textPlacePage','dialogVisibility'));assert.equal(all().find(m=>m.type==='textPlace').id,'a');
 assert.deepEqual(all().filter(m=>m.type==='artText').map(m=>m.id??'menu'),['2','menu']);assert.equal(all().filter(m=>m.type==='coverPlate').length,2);
 for(const want of [{hotkey:true,coverHotkey:true},{hookNativeLog:true},{dialogVisible:false,choiceOnly:true},{hookGameDraws:true,hookGameLinePlaced:false,hookGameAside:'top'}])assert.ok(all().some(m=>{try{assert.deepEqual(m,want);return true;}catch{return false;}}),JSON.stringify(want));
 assert.ok(!has('waitMarkerFrame')&&!has('gamePress')&&!has('hotkey'));
 say({type:'textPlaceMode',on:true,game:'8'},{type:'coverPlate',clear:true},{type:'artText',clear:true});assert.ok(!has('textPlace')&&!has('textPlacePage')&&!has('coverPlate'));
 say({type:'gameClosed'});assert.deepEqual(all(),[{hotkey:true,coverHotkey:true},{type:'fonts',fonts:[1]}]);
});
