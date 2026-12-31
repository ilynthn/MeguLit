// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 智代アフター ～It's a Wonderful Life～（智代After）：文字流只能读、没有任何一层能藏住原文，字形层每句都说「游戏自己画的」，阅读层还是把
   日文画在同一个位置上，两份日文叠在一起看不清。字形层报的往往只是句子的后半截（「sentence piece joined chars=9->17」），按句子对不上。
   真实的 GalNative → HookNative → OverlayPlacement 出消息，真实的阅读页（无头 Edge）显示。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {GalNative}=require('../core/gal-native.cjs'),Profiles=require('../core/profiles/index.cjs');
const LINE='「ふたり暮らし兼、ひとり立ち祝いか」',PIECE='ひとり立ち祝いか」',NEXT='「それはぜんぶ私たちが過ごしてきた記念だ」';

function core(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-not-doubled-')),sent=[];
 const gal=new GalNative({native:dir,hook:dir,config:dir,logs:dir},0,m=>sent.push(m));clearInterval(gal.hooks.timer);clearInterval(gal.artScanTimer);
 t.after(()=>{clearInterval(gal.hooks.timer);fs.rmSync(dir,{recursive:true,force:true});});
 const h=gal.hooks,p=gal.placement;h.trace=()=>{};h.send=()=>{};p.trace=()=>{};
 h.profile=p.profile=Profiles.profileFor({engine:'gdi',exe:'game.exe'});
 const prefs={hookProfile:'read',hookHide:true,hookAutoStart:true,bindEnabled:true,textRenderer:'compositor'};
 h.preferences=prefs;h.enabled=false;h.hidingWanted=false;h.preflight=false;h.probing=false;
 const state={bound:true,gameProcessId:4242,gameStarted:'1',layout:{clientWidth:800,clientHeight:600}};
 const configure=next=>{h.preferences={...h.preferences,...next};p.configure(h.preferences,state);};configure({});
 let seq=0;
 return {h,p,sent,configure,glyph:text=>{const from=sent.length;p.glyph({seq:++seq,text,dots:[]});return sent.slice(from).filter(m=>m.type==='textPlace');}};
}

test('什么都藏不住：字形层报的每一句都告诉阅读层「游戏在画」；一旦能藏，马上收回',t=>{
 const c=core(t);
 assert.deepEqual(c.glyph(PIECE),[{type:'textPlace',visible:true,text:PIECE,kept:true}]);
 c.h.enabled=c.h.hidingWanted=true;
 assert.deepEqual(c.glyph(NEXT).at(0),{type:'textPlace',visible:false,text:PIECE});
});

test('玩家自己要两份都看（隐藏关着）、还在试藏、引擎在藏：不算',t=>{
 const c=core(t);
 c.configure({hookHide:false});assert.equal(c.h.gameKeepsText,false);
 c.configure({hookHide:true});assert.equal(c.h.gameKeepsText,true);
 c.h.preflight=true;assert.equal(c.h.gameKeepsText,false);c.h.preflight=false;
 t.mock.method(c.h,'sourceHideWanted',()=>1);assert.equal(c.h.gameKeepsText,false);
});

test('阅读页：游戏自己的字在屏幕上时只有一份日文，译文照常；能藏了，下一句就由我们画',async t=>{
 let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{t.skip('playwright-core unavailable');return;}
 const c=core(t),web=path.join(__dirname,'..','web'),browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:800,height:600}});
 await page.route('http://reader.test/**',route=>{const f=path.join(web,new URL(route.request().url()).pathname);return fs.existsSync(f)?route.fulfill({path:f}):route.fulfill({status:404});});
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,async invoke(cmd,args){switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 await page.evaluate(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation',coverEnabled:true});
  b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:64,readerY:484,readerWidth:683,readerHeight:92,surfaceWidth:800,surfaceHeight:600});
  b.restoreGalSettings({display:'bilingual',translationBlur:false,furigana:false});b.textPlaceMode({on:true,game:'4242'});});
 const show=async(text,messages)=>{await page.evaluate(({text,messages})=>{let w=document.querySelector('.sentence-window.megulit-hook-reader');if(!w){w=document.createElement('div');w.className='sentence-window megulit-hook-reader';document.body.append(w);}
   w.innerHTML='<div class="sentence-text">'+[...text].map((ch,i)=>'<span class="char-token" data-index="'+i+'">'+ch+'</span>').join('')+'</div><div class="megulit-cn-row"><span class="megulit-cn-output" data-state="ready">译文</span></div>';
   for(const m of messages)window.__megulitChinese[m.type](m);},{text,messages});
  await page.waitForTimeout(300);
  return page.evaluate(()=>{const seen=s=>{const e=document.querySelector('.sentence-window.megulit-hook-reader '+s);return e.checkVisibility({visibilityProperty:true});};return {japanese:seen('.sentence-text'),translation:seen('.megulit-cn-row')};});};
 assert.deepEqual(await show(LINE,c.glyph(PIECE)),{japanese:false,translation:true},'原文在屏幕上：我们的日文不叠上去');
 assert.deepEqual(await show(NEXT,[]),{japanese:false,translation:true},'下一句的字形还没报来，原文也已经在屏幕上');
 await page.evaluate(()=>document.body.classList.add('megulit-cover-frame-on'));
 assert.equal((await show(NEXT,[])).japanese,true,'悬浮框盖着原文：日文画在框里');
 await page.evaluate(()=>document.body.classList.remove('megulit-cover-frame-on'));
 c.h.enabled=c.h.hidingWanted=true;
 assert.equal((await show(LINE,c.glyph(LINE).filter(m=>m.visible===false))).japanese,true,'原文藏住了：由我们画');
 /* 2026-12-26 CLANNAD（克兰娜德）：Alt+H 关了再开，引擎已经把这一句还给游戏：日文只有游戏那一份，译文还在；游戏清掉这一句时译文跟着走 */
 const siglus=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine.exe'}),g=require('./helpers/engine-body-live.cjs').live(t,siglus,{client:[800,600]}),S=require('../core/siglus-draw.cjs'),SNOW='そう、雪だ。';
 g.hook.siglusDraw={pid:g.hook.gamePid(),folder:null,tracker:new S.SiglusTracker({canvas:[800,600]})};
 const said=line=>{const from=g.sent.length;S.receive(g.hook,'ToMe_DRAWRUN engine=siglus '+line);return g.sent.slice(from).filter(m=>/^textPlace/.test(m.type));};
 const switched=on=>{const from=g.sent.length;g.hook.enabled=g.hook.hidingWanted=on;g.hook.engineDrawProfile();/* the control file is written anew */return g.sent.slice(from).filter(m=>/^textPlace/.test(m.type));};
 const hiding=on=>{return page.evaluate(on=>window.__megulitChinese.galStatus({bound:true,interfaceMode:'translation',coverEnabled:on}),on);};
 switched(true);
 const first=[...said('origin id=9 ox=100 oy=460'),...said('run=1 role=line id=print:9 n=6 x0=0 y0=0 x1=180 y1=30 size=30 color=0 msg=1 ox=100 oy=460 hid=1 gw=30x5 text='+SNOW)];
 assert.deepEqual(await show(SNOW,first),{japanese:true,translation:true});
 await hiding(false);switched(false);await show(SNOW,said('restored id=9'));await hiding(true);
 const again=switched(true);await show(SNOW,again);await page.waitForTimeout(1600);/* text-place.js STILL_MS: the engine may still take its text back */
 assert.deepEqual(await show(SNOW,[]),{japanese:false,translation:true},'重新打开隐藏：译文在游戏那一句下面');
 const box=await page.evaluate(()=>{const r=document.querySelector('.megulit-cn-output').getBoundingClientRect();return {x:r.x,y:r.y};});
 assert.ok(Math.abs(box.x-100)<30&&box.y>=488&&box.y<540,'译文从那一句的左边、下一行起：'+JSON.stringify(box));
 assert.equal((await show(SNOW,said('clear id=9'))).translation,false,'游戏清掉这一句：译文不留下');
});

/* 2026-12-31 吉原彼岸花（吉原彼岸花）体验版，亲手关了「隐藏游戏原文」再开游戏：阅读层自己的框正好在游戏那一行上，两份日文叠着，谁也看不清 */
test('隐藏关着：阅读层的日文压在游戏那一行上时让开，框在别处时照旧两份都在',async t=>{
 let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{t.skip('playwright-core unavailable');return;}
 const c=core(t),web=path.join(__dirname,'..','web'),browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());c.configure({hookHide:false});
 const page=await browser.newPage({viewport:{width:800,height:600}});
 await page.route('http://reader.test/**',route=>{const f=path.join(web,new URL(route.request().url()).pathname);return fs.existsSync(f)?route.fulfill({path:f}):route.fulfill({status:404});});
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,async invoke(cmd,args){switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 await page.evaluate(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation',coverEnabled:true});
  b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:64,readerY:484,readerWidth:683,readerHeight:92,surfaceWidth:800,surfaceHeight:600});
  b.restoreGalSettings({display:'bilingual',translationBlur:false,furigana:false});b.textPlaceMode({on:true,game:'4242'});});
 const show=async(text,top)=>{const from=c.sent.length;
  c.p.hook({type:'hookCharRects',engine:'krkr',line:++line,hidden:false,sw:800,sh:600,viewport:[0,0,800,600],rects:[...text].map((ch,i)=>[100+i*24,460,24,24]),text});
  await page.evaluate(({text,top,messages})=>{document.querySelector('.sentence-window.megulit-hook-reader')?.remove();const w=document.createElement('div');w.className='sentence-window megulit-hook-reader';w.id='own-box';
   w.innerHTML='<div class="sentence-text">'+[...text].map((ch,i)=>'<span class="char-token" data-index="'+i+'">'+ch+'</span>').join('')+'</div><div class="megulit-cn-row"><span class="megulit-cn-output" data-state="ready">译文</span></div>';
   const s=document.createElement('style');s.textContent='#own-box{position:fixed!important;left:100px!important;top:'+top+'px!important;transform:none!important}';w.append(s);document.body.append(w);
   for(const m of messages)window.__megulitChinese[m.type]?.(m);},{text,top,messages:c.sent.slice(from).filter(m=>/^textPlace/.test(m.type))});
  await page.waitForTimeout(300);
  return page.evaluate(()=>{const seen=s=>document.querySelector('.sentence-window.megulit-hook-reader '+s).checkVisibility({visibilityProperty:true});return {japanese:seen('.sentence-text'),translation:seen('.megulit-cn-row')};});};
 let line=0;
 assert.deepEqual(await show(LINE,455),{japanese:false,translation:true},'压在游戏那一行上：只留译文');
 assert.deepEqual(await show(NEXT,120),{japanese:true,translation:true},'框在别处：两份都看');
 assert.deepEqual(await show(LINE,462),{japanese:false,translation:true});
});
