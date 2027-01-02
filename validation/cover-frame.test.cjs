// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 cover mode (AGENTS.md: the embed is the default; cover mode is turned on by the user in Alt+T and never by the program).
   web/reader/modules/cover-frame.js lays a frame over the game's dialogue box with the reader's own line in it. What a player sees:
    - off by default: no frame, nothing changes;
    - on: the frame lies on the dialogue box (the game's dialogueArea; on a game without one, where the bridge finds the box, else
      the reader's text box), under the reader's line, and it does not show on the text box first and then jump;
    - each look does what its name says: 原位换字 erases only the game's own rows of the line (the bridge's patch, never the box's
      buttons) and lies the reader's line on them in the game's size, pitch and colour, gone at once with the game's text, on the
      blurred look where the bridge found no rows or a patterned box has no GPU to fill it in; 模糊背景 blurs and darkens the game
      picture under it, 玻璃面板 is the glass in the box's colour;
    - the game's profile gives only the default look; the user's pick in Alt+T wins;
    - off again: the frame goes and the embed is as before;
    - the pointer over the frame is MeguLit's (a hit region), so no click or wheel there reaches the game.
   The whole reader page in headless Edge with a stub transport; skipped without Edge. */
const {offered}=require('./helpers/floating-box.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..');

const JP='去っていく馬車を見送りながら、懐のロザリオを握り締める。';
const ZH='目送马车远去，我握紧了怀里的念珠。';
const CLIENT={width:1280,height:720};

test('cover mode keys: off by default, the game only sets a default look, and a work remembers the user\'s pick',()=>{
 for(const file of ['core/game-style.js','web/reader/modules/game-style.js']){
  const style=require(path.join(ROOT,file));
  assert.equal(style.defaults.coverFrame,false,file+': off unless the user turns it on');
  assert.equal(style.clean({}).coverFrame,false,file+': settings saved before cover mode read as off');
  assert.equal(style.clean({coverFrame:'yes'}).coverFrame,false,file+': only true turns it on');
  assert.equal(style.clean({coverFrameLook:'v1'}).coverFrameLook,'',file+': an unknown look is the game\'s default');
  assert.deepEqual(['coverFrameBlur','coverFrameDim','coverFrameAlpha'].map(k=>style.clean({[k]:999})[k]),[48,80,100],file+': clamped');
 }
 for(const file of ['core/game-profile.js','web/reader/modules/game-profile.js']){
  const profile=require(path.join(ROOT,file)),mine={coverFrame:true,coverFrameLook:'blur',coverFrameBlur:30,coverFrameDim:50,coverFrameTint:'#224466',coverFrameAlpha:70};
  assert.deepEqual(profile.pick(mine,'embed'),mine,file+': saved with the work like the other 内嵌 settings');
 }
 const defaults=require(path.join(ROOT,'core/profiles/defaults.cjs')),domains=require(path.join(ROOT,'core/profiles/domains.cjs'));
 assert.deepEqual([defaults.placement.coverFrameLook,defaults.placement.coverFrameArea,defaults.placement.coverFrameRadius],[null,null,null],'the kernel keeps its behaviour');
 assert.deepEqual(domains.clean({placement:{coverFrameLook:'blur',coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130},coverFrameRadius:65}}).rejected,[],'a game sets its default look, box and corner');
 assert.notDeepEqual(domains.clean({placement:{coverFrameLook:'v2'}}).rejected,[],'only the three looks');
});

async function reader(t,{holdLineCheck=false}={}){
 const web=await startWeb({call(){}});
 t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({viewport:CLIENT});
 t.after(()=>browser.close());
 const {page}=browser;
 await offered(page);
 await page.addInitScript(()=>{window.__sent=[];const calls=[];window.__TAURI_INTERNALS__={transformCallback:f=>calls.push(f),invoke:async(cmd,args)=>{const r=args?.request||{};
  /* what the host sends the page */if(cmd==='plugin:event|listen'&&args.event==='reader-event')window.__host=message=>calls[args.handler-1]({payload:message});
  if(cmd==='service'&&r.action==='reader_message'&&r.message)window.__sent.push(r.message);
  if(cmd==='service'&&r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(cmd==='service'&&r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 await page.evaluate(([c,jp,hold])=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');window.__megulitReaderIntervals.setBound(true);
  const send=window.__megulitTranslateRequest;window.__megulitTranslateRequest=m=>{try{window.__sent.push(JSON.parse(m));}catch{}return send?.(m);};
  b.galLayout({readerX:c.width*.04,readerY:c.height*.7,readerWidth:c.width*.92,readerHeight:c.height*.27,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
  b.applyGalPreferences({japaneseSize:30,translationSize:22,sizeSource:'user',autoScale:false,furigana:false,typewriter:false,display:'bilingual',x:4,y:70,width:92,height:27},{persist:false});
  // Release the one-shot line measurement in the middle of the drag, independent of the runner's speed.
  const later=window.setTimeout;
  if(hold)window.setTimeout=(fn,ms,...args)=>{
   if(ms===2500){window.__checkLine=()=>fn(...args);return 0;}
   return later(fn,ms,...args);
  };
  try{b.galStatus({hookActive:true,dialogVisible:true,hookSequence:5,hookSourceOrigin:'live',hookSource:jp});}
  finally{window.setTimeout=later;}
 },[CLIENT,JP,holdLineCheck]);
 await page.waitForFunction(text=>window.__megulitChinese.current===text&&document.querySelector('.megulit-hook-reader .char-token'),JP);
 await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[JP,ZH]);
 await page.waitForFunction(zh=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh,ZH);
 return page;
}
const settle=page=>page.evaluate(()=>new Promise(r=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(r)),400)));
const prefs=(page,values)=>page.evaluate(v=>window.__megulitChinese.applyGalPreferences(v,{persist:false}),values).then(()=>settle(page));
/* what the player sees of the frame, measured from the page */
const seen=page=>page.evaluate(()=>{const f=document.querySelector('.megulit-cover-frame'),s=window.__megulitChinese.coverFrameState(),cs=getComputedStyle(f),pic=getComputedStyle(f.querySelector('b')),tone=getComputedStyle(f.querySelector('i'));
 const hit=f.querySelector('.megulit-cover-frame-hit').getBoundingClientRect(),line=document.querySelector('.megulit-hook-reader .char-token');
 return {...s,visible:!f.hidden&&cs.display!=='none'&&Number(cs.opacity)>.9,box:{left:f.offsetLeft,top:f.offsetTop,width:f.offsetWidth,height:f.offsetHeight},hit:{left:hit.left,top:hit.top,right:hit.right,bottom:hit.bottom},
  radius:cs.borderTopLeftRadius,mask:cs.webkitMaskImage,picture:pic.backgroundImage.slice(0,40),filter:pic.filter,tone:tone.backgroundImage,toneShown:tone.display!=='none',
  /* the same stack as the line (#reader-host is fixed, its own stack: a frame outside it would lie over the whole reader) and below it */
  lineAbove:f.parentElement===document.querySelector('.sentence-window.megulit-hook-reader').parentElement&&Number(getComputedStyle(document.querySelector('.megulit-hook-reader')).zIndex)>Number(cs.zIndex),
  lineVisible:!!line&&line.checkVisibility({visibilityProperty:true,opacityProperty:true}),lineBox:line?.getBoundingClientRect().toJSON(),regions:(window.__sent.filter(m=>m.type==='galHitRegions').at(-1)||{}).regions||[],
  glass:(window.__sent.filter(m=>m.type==='galGlass').at(-1)||{}).rects||[]};});
/* a picture of the game under the frame, as GalWindowBridge's glass read sends it (device px relative to the page) */
const picture=(page,{x,y,w,h,edge,middle})=>page.evaluate(([x,y,w,h,edge,middle])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');
 g.fillStyle=edge;g.fillRect(0,0,w,h);g.fillStyle=middle;g.fillRect(w*.25,h*.4,w*.5,h*.2);
 window.__megulitChinese.glassFrame({type:'glassFrame',x,y,w,h,image:c.toDataURL('image/jpeg',.9).split(',')[1]});},[x,y,w,h,edge,middle]);
const profile=(page,placement)=>page.evaluate(p=>{const data={gameKey:'test',placement:p};window.MeguLitProfile=Object.freeze({data,get:(key,fallback)=>{let v=data;for(const k of String(key).split('.')){if(v==null||typeof v!=='object')return fallback;v=v[k];}return v===undefined||v===null?fallback:v;}});
 dispatchEvent(new CustomEvent('megulit-profile',{detail:data}));},placement).then(()=>settle(page));
/* the wheel decision the bridge asks for at a point (window.__megulitResolveWheel), as it does for a real wheel over the overlay */
const wheel=(page,x,y)=>page.evaluate(([x,y])=>{window.__megulitResolveWheel(77,x,y);return window.__sent.filter(m=>m.type==='galWheelDecision').at(-1)?.panel;},[x,y]);
const at=(r,x,y)=>r.x<=x&&r.y<=y&&r.x+r.width>x&&r.y+r.height>y;
const asked=page=>page.evaluate(()=>window.__sent.filter(m=>m.type==='galCoverPlate').at(-1)||null);
const plate=(page,m)=>page.evaluate(m=>window.__megulitChinese.coverPlate({type:'coverPlate',x:228,y:540,width:796,height:130,...m}),m).then(()=>settle(page));
const inside=(a,b)=>b.x<=a.left+1&&b.y<=a.top+1&&b.x+b.width>=a.right-1&&b.y+b.height>=a.bottom-1;

test('cover mode: off by default; on, the frame lies on the dialogue box under the line and keeps the pointer from the game; off, the embed is back',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 let v=await seen(page);
 assert.equal(v.visible,false,'no frame until the user turns cover mode on');
 assert.ok(!v.regions.some(r=>inside({left:40,top:650,right:1240,bottom:680},r)),'no MeguLit region over the box with cover mode off');

 await prefs(page,{coverFrame:true});
 /* a game without its box (neither coverFrameArea nor dialogueArea): the bridge is asked where the box is, and the frame waits for
    its first answer; here it found none, and the frame takes the reader's text box */
 v=await seen(page);
 assert.equal(v.visible,false,'the frame waits for the bridge');
 assert.equal((await asked(page)).locate,true,'the bridge is asked where the box is');
 await page.evaluate(()=>window.__megulitChinese.coverPlate({type:'coverPlate',located:null,cw:1280,ch:720,reader:'ocr'}));await settle(page);
 v=await seen(page);
 assert.equal(v.visible,true,'on: the frame shows');
 /* the reader's text box (x 4 y 70 w 92 h 27 of the game) without a dialogue area; the glass panel without the game box's shape is a
    rounded panel with room on both sides, not a bar from edge to edge */
 assert.equal(v.box.top,504,'on the reader\'s text box '+JSON.stringify(v.box));
 assert.ok(v.box.left>=64&&v.box.left+v.box.width<=1216&&v.box.width<=1280*.82+1,'room on both sides '+JSON.stringify(v.box));
 assert.ok(parseFloat(v.radius)>=14,'rounded '+v.radius);
 assert.equal(v.look,'panel','no game default: MeguLit\'s glass panel');
 assert.ok(v.lineAbove&&v.lineVisible,'the reader\'s line is drawn over the frame');
 /* #2545 review: the frame is painted (inside the window region) but takes no click: a click on its blank part reaches the game,
    so clicking the box still advances the story; the reader's words take clicks as always, and the wheel there stays MeguLit's */
 assert.ok(v.regions.some(r=>r.pass&&inside(v.hit,r)),'the frame is painted '+JSON.stringify(v.hit));
 const blank={x:v.hit.right-12,y:v.hit.bottom-6},word={x:(v.lineBox.left+v.lineBox.right)/2,y:(v.lineBox.top+v.lineBox.bottom)/2};
 assert.ok(!v.regions.some(r=>!r.pass&&at(r,blank.x,blank.y)),'a click on the frame\'s blank part reaches the game '+JSON.stringify(v.regions));
 assert.ok(v.regions.some(r=>!r.pass&&at(r,word.x,word.y)),'a click on a word of the line is MeguLit\'s (lookup)');
 assert.equal(await wheel(page,blank.x,blank.y),true,'the wheel over the frame is MeguLit\'s');
 assert.equal(await wheel(page,640,100),false,'and the game\'s away from it');
 const reads=v.glass.filter(r=>r.every);assert.equal(reads.length,1,'one glass read for the frame');assert.ok(reads[0].every>=66,'read less often than a menu');

 /* the game's own dialogue area (reference pixels, scaled with the game) */
 await profile(page,{dialogueArea:{client:[1920,1080],x:300,y:800,w:1320,h:200}});
 v=await seen(page);
 const s=1280/1920;
 assert.ok(Math.abs(v.box.left-(300*s-25.6))<=1&&Math.abs(v.box.top-(800*s-21.6))<=1&&Math.abs(v.box.width-(1320*s+51.2))<=1,'the game\'s dialogue area with a little room '+JSON.stringify(v.box));

 await prefs(page,{coverFrame:false});
 v=await seen(page);
 assert.equal(v.visible,false,'off: the frame is gone');
 assert.ok(v.lineVisible,'the line is drawn as before');
 assert.ok(!v.regions.some(r=>inside(v.hit,r)),'and the box is the game\'s again');
 assert.deepEqual(v.glass.filter(r=>r.every),[],'no more reads');
});

test('cover mode on a game without its box: the frame lies where the bridge found the box and moves when it finds it again',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await prefs(page,{coverFrame:true,coverFrameLook:'blur'});
 let v=await seen(page),a=await asked(page);
 assert.equal(v.visible,false,'nothing on the text box before the bridge answers, so the frame does not jump');
 assert.deepEqual([a.on,a.locate,a.plate],[true,true,false],'the bridge is asked where the box is (no picture for 模糊背景)');
 /* GameTextMask locate: the box in client device px of a picture cw x ch (the viewport here: 1280 x 720 at 1x) */
 const found=(box,cw=1280,ch=720,lines=[])=>page.evaluate(([box,cw,ch,lines])=>window.__megulitChinese.coverPlate({type:'coverPlate',located:{...box,page:false,lines},cw,ch,reader:'model',device:'gpu',ms:80}),[box,cw,ch,lines]).then(()=>settle(page));
 /* where the reader's line is: its first character and its translation (CSS px), and the user's own text box */
 const text=()=>page.evaluate(()=>{const first=document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token').getBoundingClientRect(),cn=document.querySelector('.megulit-hook-reader .megulit-cn-output').getBoundingClientRect();
  return {first:{left:first.left,mid:(first.top+first.bottom)/2},cn:{left:cn.left,top:cn.top,right:cn.right,bottom:cn.bottom},
   userY:getComputedStyle(document.documentElement).getPropertyValue('--megulit-reader-y').trim(),prefsY:window.__megulitChinese.galPreferences().y};});
 const before=await text();
 await found({x:120,y:500,width:1040,height:180},1280,720,[{x:200,y:530,width:700,height:36},{x:200,y:578,width:520,height:36}]);
 v=await seen(page);
 assert.equal(v.visible,true,'the frame shows');
 assert.deepEqual(v.hit,{left:120,top:500,right:1160,bottom:680},'on the box the bridge found (the faded edges of 模糊背景 lie outside it)');
 /* #2573 review: the line goes with the frame, onto the game's own first line in it */
 let l=await text();
 assert.ok(Math.abs(l.first.left-200)<=2&&Math.abs(l.first.mid-548)<=3,'the first character where the game\'s first line starts '+JSON.stringify(l));
 assert.ok(l.cn.left>=120&&l.cn.right<=1160&&l.cn.top>=500&&l.cn.bottom<=680,'the translation inside the frame '+JSON.stringify(l));
 assert.deepEqual([l.userY,l.prefsY],[before.userY,before.prefsY],'the user\'s text box is not changed');
 /* a box at the top of the game: the line goes there too, not left at the bottom outside its frame */
 await found({x:120,y:40,width:1040,height:180},1280,720,[{x:220,y:70,width:700,height:36}]);
 l=await text();v=await seen(page);
 assert.deepEqual(v.hit,{left:120,top:40,right:1160,bottom:220});
 assert.ok(Math.abs(l.first.left-220)<=2&&Math.abs(l.first.mid-88)<=3&&l.cn.bottom<=220,'the line on the box at the top '+JSON.stringify(l));
 await found({x:120,y:500,width:1040,height:180});
 const sent=(await page.evaluate(()=>window.__sent.filter(m=>m.type==='galCoverPlate').length));
 await settle(page);
 assert.equal(await page.evaluate(()=>window.__sent.filter(m=>m.type==='galCoverPlate').length),sent,'its own box does not start the bridge\'s reads over');
 /* another scene: found again, from a picture of another size (the window was resized) */
 await found({x:96,y:1120,width:1728,height:300},1920,1440);
 v=await seen(page);
 assert.deepEqual(v.hit,{left:64,top:560,right:1216,bottom:710},'moved to where it was found again, scaled to the game window');
 await prefs(page,{coverFrameLook:'blend'});
 a=await asked(page);
 assert.deepEqual([a.on,a.locate,a.plate,a.inplace],[true,true,false,true],'原位换字 asks the bridge for the line\'s own rows in the box it found');
 /* #2573 review: the game's profile comes again (the same game, a profile update) with the line still shown: the frame waits for the
    bridge's answer, and the bridge is told to forget its box (Cover off first), or it kept it and never answered on this scene */
 const mark=await page.evaluate(()=>window.__sent.length);
 await profile(page,{});
 /* each message is recorded twice here (the request wrapper and the transport stub): one of each in a row */
 const since=await page.evaluate(n=>window.__sent.slice(n).filter(m=>m.type==='galCoverPlate').filter((m,i,all)=>i===0||JSON.stringify(m)!==JSON.stringify(all[i-1])),mark);
 assert.equal((await seen(page)).visible,false,'the frame waits for the bridge');
 assert.deepEqual(since.map(m=>[m.on,m.locate]),[[false,false],[true,true]],'the bridge drops its box, then is asked where the box is '+JSON.stringify(since));
 await found({x:120,y:500,width:1040,height:180});
 assert.equal((await seen(page)).visible,false,'原位换字: the frame waits for the line\'s own rows');
 await page.evaluate(jp=>window.__megulitChinese.coverPlate({type:'coverPlate',source:jp,inplace:{x:190,y:520,width:760,height:90,png:'iVBORw0KGgo=',rows:[{x:200,y:530,width:700,height:36}],size:30,pitch:32,color:[255,255,255],refine:'none',stage:1}}),JP);await settle(page);
 assert.equal((await seen(page)).visible,true,'and the frame shows on its answer');
 await profile(page,{dialogueArea:{client:[1280,720],x:300,y:520,w:680,h:160}});
 a=await asked(page);
 assert.equal(a.locate,false,'a game with its own area is not searched');
 assert.equal(await page.evaluate(()=>document.body.style.getPropertyValue('--megulit-reader-y')),'','the found box\'s place goes with it');
});

/* 2026-12-18 NVL: a page the game adds its lines to. The bridge answers each line with the rows the game drew for it (GameTextMask
   CoverFind, text-detect-native.test.cjs); here, what the player sees of the reader's line: once the page is known, a new line is not
   drawn over the line before while the bridge reads (it waited there before), then lies on its own rows; the next page's first line
   goes back to the top. */
test('cover mode on a page of text (NVL): a new line waits for the bridge, then lies on the rows the game drew for it',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await prefs(page,{coverFrame:true,coverFrameLook:'blur'});
 const box={x:40,y:40,width:1200,height:640},row=y=>({x:80,y,width:560,height:34});
 const answer=(m)=>page.evaluate(m=>window.__megulitChinese.coverPlate({type:'coverPlate',cw:1280,ch:720,...m}),m).then(()=>settle(page));
 const source=()=>page.evaluate(()=>window.__megulitChinese.sourceText);
 let serial=6;
 const next=async text=>{await page.evaluate(([text,n])=>window.__megulitChinese.galStatus({hookActive:true,dialogVisible:true,hookSequence:n,hookSourceOrigin:'live',hookSource:text}),[text,serial++]);
  await page.waitForFunction(text=>window.__megulitChinese.sourceText===text&&document.querySelector('.megulit-hook-reader .sentence-text .char-token'),text);await settle(page);};
 const where=()=>page.evaluate(()=>{const s=document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)'),first=s.querySelector('.char-token').getBoundingClientRect(),cn=document.querySelector('.megulit-hook-reader .megulit-cn-output');
  return {shown:first.width>0&&s.querySelector('.char-token').checkVisibility({visibilityProperty:true}),cn:!!cn&&cn.checkVisibility({visibilityProperty:true}),left:Math.round(first.left),mid:Math.round((first.top+first.bottom)/2),frame:!document.querySelector('.megulit-cover-frame').hidden};});
 /* the first line: the page's first row, in the upper half (maybe a page: the bridge reads every line); the second waits too, then
    the bridge has seen the first stay and the second come below it, a page */
 await answer({located:{...box,page:false,perLine:true,lines:[row(80)]},source:await source()});
 let w=await where();
 assert.ok(w.shown&&Math.abs(w.left-80)<=2&&Math.abs(w.mid-97)<=3,'the first line on the page\'s first row '+JSON.stringify(w));
 await next('懐のロザリオを握り締める。');
 assert.equal((await where()).shown,false,'the second line is not drawn over the first while the bridge reads');
 await answer({located:{...box,page:true,perLine:true,lines:[row(130)]},source:await source()});
 w=await where();
 assert.ok(w.shown&&Math.abs(w.mid-147)<=3,'the second line on the second row '+JSON.stringify(w));
 /* the third line: hidden until the bridge answers for it, not shown on the second row meanwhile (nor by a late answer for the second) */
 await next('そろそろ朝日が昇る時間だろうか。');
 await page.evaluate(()=>window.__megulitChinese.deliverBackfill('そろそろ朝日が昇る時間だろうか。','差不多是朝阳升起的时候了吧。','better',{source:'machine',target:'zh'}));
 await page.waitForFunction(zh=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh,'差不多是朝阳升起的时候了吧。');
 w=await where();
 assert.equal(w.shown,false,'a new line is not drawn over the line before while the bridge reads '+JSON.stringify(w));
 assert.equal(w.cn,false,'nor its translation');
 await answer({source:'懐のロザリオを握り締める。'});
 assert.equal((await where()).shown,false,'a late answer for the line before is not this line\'s');
 await answer({located:{...box,page:true,perLine:true,lines:[row(230)]},source:await source()});
 w=await where();
 assert.ok(w.shown&&w.cn&&w.frame,'shown with its translation and the frame once the bridge has found it '+JSON.stringify(w));
 assert.ok(Math.abs(w.left-80)<=2&&Math.abs(w.mid-247)<=3,'on the rows the game drew for it '+JSON.stringify(w));
 /* the next page: its first line at the top */
 await next('遠くで鐘の音が響いた。');
 assert.equal((await where()).shown,false,'waits again');
 await answer({located:{...box,page:true,perLine:true,lines:[row(80)]},source:await source()});
 w=await where();
 assert.ok(w.shown&&Math.abs(w.mid-97)<=3,'the next page\'s first line at its top '+JSON.stringify(w));
 /* the bridge read the line but found nothing new: it still answers, and the line shows where it was */
 await next('鐘はまだ鳴っている。');
 await answer({source:await source()});
 w=await where();
 assert.ok(w.shown&&Math.abs(w.mid-97)<=3,'answered without new rows: shown where it was '+JSON.stringify(w));
 /* a box (ADV), read once per scene: its lines never wait for the bridge */
 await answer({located:{x:120,y:500,width:1040,height:180,page:false,perLine:false,lines:[{x:200,y:530,width:700,height:36}]},source:await source()});
 await next('扉を開けると、冷たい風が吹き込んだ。');
 w=await where();
 assert.ok(w.shown&&Math.abs(w.mid-548)<=3,'a line in a box shows at once, on the box\'s first row '+JSON.stringify(w));
});

test('cover mode looks: each does what its name says, the game sets only the default, the user\'s pick wins',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await profile(page,{coverFrameLook:'blur',coverFrameArea:{client:[1280,720],x:0,y:520,w:1280,h:200},translationButtonRows:1.5});
 await prefs(page,{coverFrame:true});
 await picture(page,{x:0,y:400,w:1280,h:320,edge:'#80305a',middle:'#ffffff'});await settle(page);
 let v=await seen(page);
 assert.equal(v.look,'blur','the game\'s default look');
 assert.match(v.filter,/blur\(24px\)/,'模糊背景: the game picture under it, blurred past reading');
 assert.match(v.picture,/^url\("data:image\/jpeg/,'drawn from the game picture');
 assert.match(v.tone,/rgba/,'and darkened');
 assert.match(v.mask,/linear-gradient\(rgba\(0, 0, 0, 0\)/,'its top edge fades into the game');
 assert.equal(v.box.top+v.box.height,720,'a frame drawn for the box itself reaches as far as the box');
 assert.equal(Math.round(v.hit.top),520,'only the box itself is MeguLit\'s; the faded edge above it is not');

 await prefs(page,{coverFrameBlur:40,coverFrameDim:70});
 v=await seen(page);assert.match(v.filter,/blur\(40px\)/,'its blur follows Alt+T');

 await prefs(page,{coverFrameLook:'panel',coverFrameTint:'#204060',coverFrameAlpha:90});
 v=await seen(page);
 assert.equal(v.look,'panel','the user\'s pick wins over the game\'s default');
 assert.match(v.tone,/rgba\(32, 64, 96, 0\.7\)/,'玻璃面板: the user\'s colour');
 assert.match(v.filter,/blur\(20px\)/,'over the blurred game picture');
 await profile(page,{coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130},coverFrameRadius:65});
 v=await seen(page);
 assert.deepEqual(v.box,{left:228,top:540,width:796,height:130},'in the game box\'s shape');assert.equal(v.radius,'65px','with its corners');
 await prefs(page,{coverFrameLook:'blur'});
 v=await seen(page);
 assert.ok(v.box.left<228&&v.box.left+v.box.width>1024&&v.box.top<540,'模糊背景 off the game\'s edges fades out on every side '+JSON.stringify(v.box));
 assert.match(v.mask,/90deg/,'sideways too, so no edge of a rectangle shows');
 assert.deepEqual([v.hit.left,v.hit.top,v.hit.right],[228,540,1024],'only the box itself is MeguLit\'s');
 await prefs(page,{coverFrameLook:'panel'});

 /* 原位换字: the bridge erases the game's own rows of this line (GameTextMask.InPlace) and the reader's line lies on them */
 await prefs(page,{coverFrameLook:'blend',coverFrameTint:''});
 v=await seen(page);
 assert.equal(v.wanted,'blend');
 assert.equal(v.visible,false,'nothing drawn before the bridge has erased the line');
 assert.equal(v.lineVisible,false,'and the reader\'s line waits for it: never drawn over the game\'s own text');
 assert.deepEqual(await asked(page),{type:'galCoverPlate',on:true,plate:false,locate:false,inplace:true,x:228,y:540,width:796,height:130,cw:1280,ch:720},'the bridge is asked for the line\'s rows in the box (game client px)');
 const png=fill=>page.evaluate(fill=>{const c=document.createElement('canvas');c.width=600;c.height=80;const g=c.getContext('2d');g.fillStyle=fill;g.fillRect(0,0,600,80);return c.toDataURL('image/png').split(',')[1];},fill);
 const patch=(source,m)=>page.evaluate(([source,m])=>window.__megulitChinese.coverPlate({type:'coverPlate',source,inplace:m}),[source,m]).then(()=>settle(page));
 const rows=[{x:262,y:558,width:560,height:30},{x:262,y:598,width:300,height:30}];
 const answer={x:250,y:550,width:600,height:80,png:await png('#30304a'),rows,size:28,pitch:31,color:[250,240,230],refine:'none',stage:1,texture:0};
 await patch('別の台詞。',answer);
 assert.equal((await seen(page)).visible,false,'a patch for another line is not drawn');
 await patch(JP,answer);
 const text=()=>page.evaluate(()=>{const first=document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token'),r=first.getBoundingClientRect(),cs=getComputedStyle(first);
  return {left:r.left,mid:(r.top+r.bottom)/2,size:cs.fontSize,color:cs.color};});
 v=await seen(page);let l=await text();
 assert.equal(v.look,'inplace');assert.equal(v.note,'');
 assert.equal(v.visible,true,'the patch is drawn');
 assert.deepEqual(v.box,{left:250,top:550,width:600,height:80},'only on the rows the bridge erased, not on the whole box');
 assert.match(v.picture,/^url\("data:image\/png/,'drawn from the bridge\'s patch');assert.equal(v.filter,'none');assert.equal(v.toneShown,false);
 assert.deepEqual(v.glass,[],'the patch needs no live reads');
 assert.equal(v.lineVisible,true,'the reader\'s line is up on it');
 assert.ok(Math.abs(l.left-262)<=2&&Math.abs(l.mid-573)<=4,'its first character where the game\'s first row was '+JSON.stringify(l));
 assert.deepEqual([l.size,l.color],['28px','rgb(250, 240, 230)'],'in the game\'s glyph size and colour');
 /* the refined patch (a patterned box on a GPU) replaces the first */
 await patch(JP,{...answer,png:await png('#506070'),refine:'aot',stage:2,texture:17});
 v=await seen(page);assert.equal(v.look,'inplace');assert.equal(v.visible,true);
 /* the game's text gone (TextPresence: a CG, its box hidden): the patch goes at once, not with the fade */
 const gone=await page.evaluate(()=>{document.body.classList.add('megulit-dialog-hidden');dispatchEvent(new Event('resize'));const f=document.querySelector('.megulit-cover-frame');return f.hidden||getComputedStyle(f).display==='none';});
 assert.equal(gone,true,'a picture of a moment that is over: gone in the same frame');
 assert.equal((await asked(page)).on,true,'the bridge keeps reading for the text to come back');
 await page.evaluate(()=>{document.body.classList.remove('megulit-dialog-hidden');dispatchEvent(new Event('resize'));});await settle(page);
 v=await seen(page);assert.deepEqual([v.visible,v.look],[true,'inplace'],'the same line back: its patch is back');
 /* a patterned box and no GPU: the fast fill stays (原位换字 is never blurred), and Alt+T says why */
 await patch(JP,{...answer,refine:'blur',texture:17});
 v=await seen(page);
 assert.deepEqual([v.look,v.note,v.visible,v.filter],['inplace','cpuFill',true,'none'],'patterned and no GPU: the patch, not a blurred plate');
 await page.evaluate(jp=>window.__megulitChinese.coverPlate({type:'coverPlate',source:jp,inplace:null,reason:'no rows'}),JP);await settle(page);
 v=await seen(page);
 assert.deepEqual([v.look,v.note,v.visible],['inplace','noRows',false],'no rows of the line found on the game\'s own text: not replaced, no plate, Alt+T says why');
 assert.equal(await page.evaluate(()=>document.body.style.getPropertyValue('--megulit-gal-jp-size')),'','in the user\'s own size');
 await prefs(page,{coverFrameLook:'panel'});
 assert.equal((await asked(page)).on,false,'no more reads of the box once another look is picked');
 /* a page of text (NVL over a CG) is not erased in place this time: the empty box's picture, line by line, as before */
 await profile(page,{coverFrameArea:{client:[1280,720],x:0,y:0,w:1280,h:720}});
 await prefs(page,{coverFrameLook:'blend'});
 const onPage=await asked(page);
 assert.deepEqual([onPage.on,onPage.plate,onPage.inplace],[true,true,false],'on a page the bridge is asked for the box\'s picture, not for an erase');
 await prefs(page,{coverFrameLook:'panel'});

 /* a page of full-screen text: only the lines are covered, the picture around them stays */
 await profile(page,{coverFrameArea:{client:[1280,720],x:0,y:0,w:1280,h:720}});
 const cut=await page.evaluate(()=>{const f=document.querySelector('.megulit-cover-frame'),clip=getComputedStyle(f).clipPath,range=document.createRange();range.selectNodeContents(document.querySelector('.megulit-hook-reader .sentence-text'));const first=[...range.getClientRects()].filter(r=>r.width>0),line={left:Math.min(...first.map(r=>r.left)),top:Math.min(...first.map(r=>r.top)),right:Math.max(...first.map(r=>r.right))};
  const rects=[...clip.matchAll(/M\s*([\d.]+)[ ,]+([\d.]+)\s*H\s*([\d.]+)\s*V\s*([\d.]+)/g)].map(m=>({x:+m[1],y:+m[2],w:m[3]-m[1],h:m[4]-m[2]}));
  return {clip,rects,line,frame:f.getBoundingClientRect().toJSON()};});
 assert.match(cut.clip,/^path\(/,'the frame is cut to lines '+cut.clip);
 assert.ok(cut.rects.some(r=>r.x<=cut.line.left-cut.frame.left+1&&r.y<=cut.line.top-cut.frame.top+1&&r.x+r.w>=cut.line.right-cut.frame.left-1),'the reader\'s line is covered whole '+JSON.stringify(cut));
 assert.ok(!cut.rects.some(r=>r.y<100),'the picture above the text stays');
 const page2=await seen(page),painted=page2.regions.filter(r=>r.pass&&!r.empty);/* empty: the room kept for the next line, nothing is painted there */
 assert.ok(painted.length&&painted.every(r=>r.height<200&&r.y>=100),'on a page the frame is painted line by line, not as the page '+JSON.stringify(painted));
 assert.ok(painted.some(r=>at(r,cut.line.left+5,cut.line.top+5)),'its line is painted');
 assert.ok(!page2.regions.some(r=>!r.pass&&at(r,200,60)),'a click away from the lines reaches the game '+JSON.stringify(page2.regions.filter(r=>!r.pass)));
});

/* 12-18 side by side with the design and the game: on the frame the reader's line keeps every reading (a row that starts with a
   kanji whose reading is wider than it, 耳 or 懐, lost its reading at the edge of the game's text band) and is not heavier than the
   game's own text (the default white outline round light text only thickened it once a box lies under it) */
test('cover mode: every reading stays, a word keeps the game\'s colour and edge in every look, and light text has no light outline on the frame',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const {profileFor}=require('../core/profiles/index.cjs');
 const web=await startWeb({call(){}});
 t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({viewport:CLIENT});
 t.after(()=>browser.close());
 const {page}=browser;
 await offered(page);
 await page.addInitScript(()=>{const cbs=[];window.__TAURI_INTERNALS__={transformCallback:fn=>cbs.push(fn)-1,invoke:async(cmd,args)=>{const r=args?.request||{};
  if(cmd==='plugin:event|listen'&&args.event==='reader-event')window.sendReader=payload=>cbs[args.handler]({payload});
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 /* WHITE ALBUM2's box and text body: the reader follows the game's size and rows there */
 const profile=profileFor({exe:'fixture.exe',officialGame:{placement:{dialogueArea:{client:[1280,720],x:284,y:536,w:700,h:134},
  coverFrameLook:'panel',coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130},coverFrameRadius:65}},official:{placement:{fitDialogueArea:true}}});
 const jp='耳をつんざくジェットエンジンの音が、\nゆっくりと遠ざかっていく。',ruby=[['耳','みみ'],['音','おと'],['遠','とお']];
 const look=async on=>{await page.evaluate(async([profile,jp,ruby,on])=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');window.__megulitReaderIntervals.setBound(true);
   b.localTokenize=async text=>{const out=[];for(let i=0;i<text.length;){const hit=ruby.find(([w])=>text.startsWith(w,i)),surface=hit?hit[0]:text[i];
    out.push(surface==='\n'?{surface,reading:'',pos:'空白'}:{surface,reading:hit?hit[1]:surface,pos:'名詞',source:'SudachiDict Full'});i+=surface.length;}return out;};
   window.sendReader({gameProfile:profile});
   b.galLayout({readerX:280,readerY:530,readerWidth:720,readerHeight:150,clientX:0,clientY:0,clientWidth:1280,clientHeight:720,surfaceWidth:1280,surfaceHeight:720});
   b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
   b.applyGalPreferences({japaneseSize:22,translationSize:16,autoScale:true,lineHeight:null,furigana:true,typewriter:false,display:'bilingual',textColor:'#fbfdff',coverFrame:on},{persist:false});
   window.sendReader({type:'textPlaceMode',on:true,game:profile.gameKey});
   /* ジェットエンジン drawn red with a dark edge by the game (hookSourceColors, as an engine with inline colours reports it) */
   window.sendReader({hookSource:jp,hookSequence:on?9:8,hookSourceOrigin:'live',hookActive:true,hookSourceColors:[{start:6,end:14,color:'#e06a6a',edge:'#401010'}]});},[profile,jp,ruby,on]);
  await page.waitForFunction(jp=>window.__megulitChinese.current===jp&&document.querySelector('.megulit-hook-reader .char-token'),jp);
  await settle(page);
  return page.evaluate(async()=>{for(const s of document.querySelectorAll('.megulit-hook-reader .sentence-text'))await window.__megulitChinese.prepareRuby(s);
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const text=document.querySelector('.megulit-hook-reader .char-token'),word=[...document.querySelectorAll('.megulit-hook-reader .char-token')].find(n=>n.textContent==='ジ'),ws=getComputedStyle(word);
   return {readings:[...document.querySelectorAll('.megulit-hook-reader [data-megulit-reading]')].map(n=>n.textContent+':'+n.dataset.megulitReading),
    stroke:parseFloat(getComputedStyle(text).webkitTextStrokeWidth),shown:window.__megulitChinese.coverFrameState().shown,look:window.__megulitChinese.coverFrameState().look,
    word:{fill:ws.webkitTextFillColor,edge:parseFloat(ws.webkitTextStrokeWidth),edgeColor:ws.webkitTextStrokeColor}};});};
 const off=await look(false);
 assert.ok(off.stroke>0,'embed: the line keeps the user\'s outline '+JSON.stringify(off));
 const on=await look(true);
 assert.equal(on.shown,true);
 assert.deepEqual(on.readings,['耳:みみ','音:おと','遠:とお'],'every reading, the row\'s first kanji too');
 assert.equal(on.stroke,0,'no light outline round light text on the frame');
 for(const look of ['blend','blur','panel']){
  await page.evaluate(look=>window.__megulitChinese.applyGalPreferences({coverFrameLook:look},{persist:false}),look);await settle(page);
  const v=await page.evaluate(()=>{const ws=getComputedStyle([...document.querySelectorAll('.megulit-hook-reader .char-token')].find(n=>n.textContent==='ジ'));
   return {look:window.__megulitChinese.coverFrameState().wanted,fill:ws.webkitTextFillColor,edge:parseFloat(ws.webkitTextStrokeWidth),edgeColor:ws.webkitTextStrokeColor};});
  assert.equal(v.look,look);
  assert.equal(v.fill,'rgb(224, 106, 106)',look+': the word the game drew red stays red '+JSON.stringify(v));
  assert.ok(v.edge>0&&v.edgeColor==='rgb(64, 16, 16)',look+': with the game\'s own edge '+JSON.stringify(v));
 }
});

test('Alt+T 内嵌 has the floating box card (悬浮框): a switch and four looks with names that say what they do, in three languages',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await page.evaluate(()=>window.__megulitChinese.toggleGalMenu());
 await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] [data-menu-key=mask]'));
 await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [data-menu-key=mask]').click());
 await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] [data-menu-category=mask] [data-cover-frame-card]'));
 const card=()=>page.evaluate(()=>{const c=document.querySelector('.megulit-cn-dialog[open] [data-cover-frame-card]');
  return {names:[...c.querySelectorAll('[data-cover-look]')].map(n=>n.textContent.trim()),selected:c.querySelector('[data-cover-look][aria-selected=true]')?.dataset.coverLook,
   looksShown:!c.querySelector('.megulit-cover-looks').hidden,text:c.innerText};});
 let c=await card();
 assert.equal(c.looksShown,false,'off: only the switch');
 await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [name=galCoverFrame]').click());await settle(page);
 assert.equal(await page.evaluate(()=>window.__megulitChinese.galPreferences().coverFrame),true,'the switch turns cover mode on');
 c=await card();
 assert.deepEqual(c.names,['原位换字','玻璃','和纸','夜幕']);assert.equal(c.selected,'panel','the game\'s default is marked');
 assert.doesNotMatch(c.text,/v[123]\b/i,'no code names');
 await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [data-cover-look=blur]').click());await settle(page);
 assert.equal(await page.evaluate(()=>window.__megulitChinese.galPreferences().coverFrameLook),'blur','a tile picks its look');
 c=await card();assert.equal(c.selected,'blur');assert.match(c.text,/模糊/,'with its own settings');
 for(const [lang,names] of [['en',['Replace in place','Glass','Paper','Veil']],['ja',['その場で差し替え','ガラス','和紙','ベール']]]){
  await page.evaluate(l=>window.__megulitI18n.set(l),lang);await settle(page);
  assert.deepEqual((await card()).names,names,lang);
 }
 /* 2026-12-18 (owner): the picked look's outline was a pill that cut into its name; it is square with small corners like its picture */
 const corner=await page.evaluate(()=>{const tile=document.querySelector('.megulit-cn-dialog[open] [data-cover-look][aria-selected=true]'),cs=getComputedStyle(tile);
  return {radius:cs.borderTopLeftRadius,outline:cs.outlineStyle};});
 assert.deepEqual(corner,{radius:'6px',outline:'solid'},'the picked look: a square outline with small corners');
 /* the card's listeners go with the menu (closing drops unsaved edits, as for every Alt+T setting): a closed menu's tile does nothing */
 await page.evaluate(()=>window.__megulitChinese.toggleGalMenu());
 await page.waitForFunction(()=>!document.querySelector('.megulit-cn-dialog[open],.megulit-cn-dialog[data-leaving]'));await settle(page);
 const closed=await page.evaluate(()=>window.__megulitChinese.galPreferences().coverFrameLook);await page.evaluate(()=>document.querySelector('[data-cover-frame-card] [data-cover-look=panel]')?.click());await settle(page);
 assert.equal(await page.evaluate(()=>window.__megulitChinese.galPreferences().coverFrameLook),closed,'nothing listens once the menu is closed (closed: '+closed+')');
});

/* 2026-12-19 live test (owner, 素晴らしき日々～不連続存在～ (美好的每一天～不连续的存在～)): Alt+T reopened on 内嵌, the tab used last.
   The three looks had no names and none was marked, a click on one changed nothing, and the frame stayed the glass panel. */
const openOnMask=async page=>{
 await page.evaluate(()=>{localStorage.setItem('megulit-menu-tab','mask');window.__megulitChinese.toggleGalMenu();});
 await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] [data-menu-category=mask] [data-cover-frame-card]'));await settle(page);
};
const looksCard=page=>page.evaluate(()=>{const c=document.querySelector('.megulit-cn-dialog[open] [data-cover-frame-card]');
 return {names:[...c.querySelectorAll('[data-cover-look]')].map(n=>n.textContent.trim()),selected:c.querySelector('[data-cover-look][aria-selected=true]')?.dataset.coverLook||null,
  desc:c.querySelector('[data-cover-look-desc]').textContent,move:c.querySelector('[data-cover-move]')?.hidden===false};});
test('Alt+T opened straight on 内嵌: the looks have their names and the picked one is marked, a click switches the frame, and each says what it looks like',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await prefs(page,{coverFrame:true});
 await page.evaluate(()=>window.__megulitChinese.coverPlate({type:'coverPlate',located:null,cw:1280,ch:720,reader:'ocr'}));await settle(page);
 assert.equal((await seen(page)).look,'panel');
 await openOnMask(page);
 let c=await looksCard(page);
 assert.deepEqual(c.names,['原位换字','玻璃','和纸','夜幕'],'each look has its name');
 assert.equal(c.selected,'panel','the look in use is marked');
 assert.match(c.desc,/面板/,'and says what it looks like: '+c.desc);
 for(const look of ['blur','panel','blur']){
  await page.evaluate(l=>document.querySelector('.megulit-cn-dialog[open] [data-cover-look='+l+']').click(),look);await settle(page);
  c=await looksCard(page);
  assert.equal(c.selected,look,'the click marks '+look);
  assert.equal((await seen(page)).look,look,'and the frame changes to '+look);
 }
 assert.match(c.desc,/模糊/,'the blurred look says what it is: '+c.desc);
 await page.evaluate(l=>window.__megulitI18n.set(l),'en');await settle(page);
 c=await looksCard(page);
 assert.deepEqual(c.names,['Replace in place','Glass','Paper','Veil']);assert.match(c.desc,/[Bb]lur/,'en: '+c.desc);
 await page.evaluate(l=>window.__megulitI18n.set(l),'ja');await settle(page);
 c=await looksCard(page);
 assert.deepEqual(c.names,['その場で差し替え','ガラス','和紙','ベール']);assert.match(c.desc,/ぼか/,'ja: '+c.desc);
});

/* 2026-12-22 the switch turned in Alt+T is the user's answer to how the work's dialogue is shown (services/launch-display.cjs): turned
   off, the work was saved with only coverFrame false and the next learning launch asked again, as if never answered */
test('Alt+T cover switch turned off or on is saved as the user\'s answer, so a learning launch does not ask again',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await prefs(page,{coverFrame:true,coverFrameSource:''});
 const saved=()=>page.evaluate(()=>{const s=window.__sent.filter(m=>m.type==='galConfigure').at(-1)?.settings;return s&&{coverFrame:s.coverFrame,coverFrameSource:s.coverFrameSource};});
 const asks=async()=>require('../services/launch-display.cjs').displayOf(await saved())==='';
 const turnAndSave=async()=>{
  await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [name=galCoverFrame]').click());await settle(page);
  await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] footer button[type=submit]').click());await settle(page);
 };
 await openOnMask(page);
 await turnAndSave();
 assert.deepEqual(await saved(),{coverFrame:false,coverFrameSource:'user'},'turned off: saved as answered');
 assert.equal(await asks(),false,'the next learning launch does not ask');
 await turnAndSave();
 assert.deepEqual(await saved(),{coverFrame:true,coverFrameSource:'user'},'turned on again: still answered');
});

/* 2026-12-19 live test (owner, 素晴らしき日々): on a game without its box the frame was as wide as the line on screen when the box was
   found: a short first line made a small block, the next longer line ran out of it, and it changed size from scene to scene */
test('cover mode on a box found from a short line: the frame spans the box as far from the right edge as from the left, the same on every scene',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await prefs(page,{coverFrame:true,coverFrameLook:'blur'});
 const found=box=>page.evaluate(box=>window.__megulitChinese.coverPlate({type:'coverPlate',located:{page:false,lines:[],...box},cw:1280,ch:720,reader:'model'}),box).then(()=>settle(page));
 await found({x:120,y:500,width:440,height:180});
 const short=(await seen(page)).hit;
 assert.deepEqual([short.left,short.right],[120,1160],'a short line: the box across the game '+JSON.stringify(short));
 await found({x:120,y:500,width:1040,height:180});
 const long=(await seen(page)).hit;
 assert.deepEqual([long.left,long.right],[short.left,short.right],'a long line on the next scene: the same box');
 /* 2026-12-19 (owner: the frame shrank and changed size): a box found tight to its text (a patterned box, WHITE ALBUM2 (白色相簿2))
    ends with the scene's first line; a scene opening on one row and one opening on three get the same frame */
 const row=(y,w)=>({x:281,y,width:w,height:25});
 await found({x:151,y:553,width:650,height:28,lines:[row(556,180)]});
 const one=(await seen(page)).hit;
 await found({x:151,y:553,width:650,height:115,lines:[row(556,399),row(598,315),row(640,398)]});
 const three=(await seen(page)).hit;
 assert.deepEqual(one,three,'one row or three: the same frame '+JSON.stringify({one,three}));
 assert.ok(three.bottom>=668,'down past the third row '+JSON.stringify(three));
 /* a column of vertical text is not widened */
 await found({x:900,y:60,width:200,height:600});
 const column=(await seen(page)).hit;
 assert.deepEqual([column.left,column.right],[900,1100],'vertical text keeps its own box '+JSON.stringify(column));
});

/* 2026-12-19 (owner: the frame changed size with every line): in one scene (the same dialogue box) the box read again for a line of
   one, three or two rows keeps the largest extent seen, in 模糊背景 and 玻璃面板 alike; a box elsewhere starts over */
test('cover mode in one scene: lines of one, three and two rows keep one frame; the box moved, the frame follows it',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 const found=box=>page.evaluate(box=>window.__megulitChinese.coverPlate({type:'coverPlate',located:{page:false,lines:[],...box},cw:1280,ch:720,reader:'model'}),box).then(()=>settle(page));
 for(const look of ['blur','panel']){
  await prefs(page,{coverFrame:true,coverFrameLook:look});
  const sizes=[];
  for(const height of [44,128,86]){await found({x:150,y:470,width:980,height});const r=(await seen(page)).hit;sizes.push([r.left,r.top,r.right,r.bottom]);}
  assert.deepEqual(sizes[1],sizes[2],look+': a line of two rows after one of three keeps the frame '+JSON.stringify(sizes));
  assert.ok(sizes[1][3]>=sizes[0][3],look+': three rows do not cut the frame '+JSON.stringify(sizes));
  await found({x:150,y:60,width:980,height:44});
  const moved=(await seen(page)).hit;
  assert.ok(moved.bottom<sizes[2][1],look+': the box at the top of the next scene is its own '+JSON.stringify(moved));
 }
});

/* 2026-12-19 (owner): the frame of 模糊背景 / 玻璃面板 goes where the user puts it, dragged or with two sliders, the two in step; and
   (owner, the same test) the glass panel's drop shadow read as a dark band at its bottom, like a fault */
test('cover mode position: a slider and a drag move the frame and its line together and show the same value; closed, the frame is the game\'s again',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await profile(page,{coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130}});
 await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 let v=await seen(page);
 assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.megulit-cover-frame')).boxShadow),'none','no drop shadow under the glass panel');
 const start={hit:v.hit,line:v.lineBox};
 await openOnMask(page);
 assert.equal((await looksCard(page)).move,true,'the glass panel has its position sliders');
 const field=name=>page.evaluate(n=>{const f=document.querySelector('.megulit-cn-dialog[open] [name='+n+']');return {value:Number(f.value),shown:f.previousElementSibling?.textContent||''};},name);
 /* a slider */
 await page.evaluate(()=>{const f=document.querySelector('.megulit-cn-dialog[open] [name=galCoverFrameY]');f.value='-10';f.dispatchEvent(new Event('input',{bubbles:true}));});await settle(page);
 v=await seen(page);
 assert.equal(v.hit.top-start.hit.top,-72,'up by 10% of the game window '+JSON.stringify(v.hit));
 assert.equal(Math.round(v.lineBox.top-start.line.top),-72,'the line goes with it');
 /* a drag on the frame's blank part: the pointer is MeguLit's while Alt+T is open */
 assert.ok(v.regions.some(r=>!r.pass&&inside(v.hit,r)),'open: the frame takes the pointer '+JSON.stringify(v.regions));
 /* left of the menu (it lies over the right of the game here), clear of the panel's round corner and of the line */const from={x:v.hit.left+40,y:v.hit.bottom-16};
 for(const [type,x,y] of [['mouseMoved',from.x,from.y],['mousePressed',from.x,from.y],['mouseMoved',from.x+64,from.y+36],['mouseMoved',from.x+128,from.y+72],['mouseReleased',from.x+128,from.y+72]])
  await page.c.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 await settle(page);
 v=await seen(page);
 assert.deepEqual([await field('galCoverFrameX'),await field('galCoverFrameY')].map(f=>f.value),[10,0],'the drag moved it 10% right and back down 10%');
 assert.equal((await field('galCoverFrameX')).shown,'10','the slider shows where the drag left it');
 assert.deepEqual([v.hit.left-start.hit.left,v.hit.top-start.hit.top],[128,0],'the frame is where it was dragged '+JSON.stringify(v.hit));
 assert.equal(Math.round(v.lineBox.left-start.line.left),128,'with its line');
 assert.equal(await page.evaluate(()=>window.__megulitChinese.galPreferences().coverFrameX),10);
 /* 原位换字 lies on the game's own rows: no sliders */
 await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [data-cover-look=blend]').click());await settle(page);
 assert.equal((await looksCard(page)).move,false,'原位换字 has no position');
 await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [data-cover-look=panel]').click());await settle(page);
 await page.evaluate(()=>window.__megulitChinese.toggleGalMenu());
 await page.waitForFunction(()=>!document.querySelector('.megulit-cn-dialog[open],.megulit-cn-dialog[data-leaving]'));await settle(page);
 await prefs(page,{coverFrameX:10,coverFrameY:0});
 v=await seen(page);
 assert.ok(v.regions.some(r=>r.pass&&inside(v.hit,r))&&!v.regions.some(r=>!r.pass&&at(r,v.hit.right-10,v.hit.bottom-6)),'closed: a click on the frame\'s blank part reaches the game');
});

/* 2026-12-19 live test (owner, WHITE ALBUM2 (白色相簿2)): the glass panel dragged in Alt+T 「卡爆了」, the game went black and the
   panel's left edge was drawn in steps. Every move ran Alt+T's whole preview twice over (sent to the host), moved the glass read
   (the bridge read the game anew) and sent a new hit region (the overlay's window region, which clips drawing too: the panel was
   drawn in the region of a move before) */
test('cover mode drag: a move only moves the frame and its line; the window region holds the frame all the way; one update on release',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t,{holdLineCheck:true});
 await profile(page,{coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130}});
 await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 await picture(page,{x:0,y:400,w:1280,h:320,edge:'#305a80',middle:'#ffffff'});await settle(page);
 await openOnMask(page);
 const start=await seen(page);
 await page.evaluate(()=>{window.__steps=[];const f=document.querySelector('.megulit-cover-frame');
  window.__watch=()=>{const r=f.getBoundingClientRect(),regions=(window.__sent.filter(m=>m.type==='galHitRegions').at(-1)||{}).regions||[];
   window.__steps.push({left:r.left,top:r.top,right:r.right,bottom:r.bottom,held:regions.some(g=>!g.pass&&g.x<=r.left+1&&g.y<=r.top+1&&g.x+g.width>=r.right-1&&g.y+g.height>=r.bottom-1)});};});
 const from={x:start.hit.left+40,y:start.hit.bottom-16};
 await page.c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:from.x,y:from.y,buttons:0});
 await page.c.send('Input.dispatchMouseEvent',{type:'mousePressed',x:from.x,y:from.y,button:'left',buttons:1,clickCount:1});
 await settle(page);
 const mark=await page.evaluate(()=>window.__sent.length);
 for(let i=1;i<=30;i++){await page.c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:from.x+i*4,y:from.y-i*2,button:'left',buttons:1});
  if(i===10)await page.evaluate(()=>window.__checkLine());
  if(i%5===0)await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{window.__watch();r();}))));}
 const during=await page.evaluate(n=>({sent:window.__sent.slice(n).map(m=>m.type),steps:window.__steps,line:document.querySelector('.megulit-hook-reader .char-token').getBoundingClientRect().left}),mark);
 const heavy=during.sent.filter(type=>['galPreview','galGlass','galCoverPlate','galHitRegions','layoutDiagnostic'].includes(type));
 assert.deepEqual(heavy,[],'a move does no more than move: no preview, no new glass read, no new window region '+JSON.stringify(during.sent));
 assert.ok(during.steps.at(-1).left-start.box.left>100,'the frame follows the pointer '+JSON.stringify(during.steps.at(-1)));
 assert.ok(Math.abs(during.line-(start.lineBox.left+(during.steps.at(-1).left-start.box.left)))<=2,'its line goes with it');
 assert.ok(during.steps.every(s=>s.held),'the overlay\'s window region holds the whole frame at every step, so none of it is cut off '+JSON.stringify(during.steps));
 await page.c.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:from.x+120,y:from.y-60,button:'left',buttons:0,clickCount:1});
 await settle(page);
 await page.waitForFunction(n=>window.__sent.slice(n).some(m=>m.type==='layoutDiagnostic'&&m.chars>0),mark);
 const after=await page.evaluate(n=>({sent:window.__sent.slice(n).map(m=>m.type),x:window.__megulitChinese.galPreferences().coverFrameX,y:window.__megulitChinese.galPreferences().coverFrameY}),mark);
 assert.deepEqual([after.x,after.y],[9.5,-8.5],'released: the place is kept');
 const previews=after.sent.filter(type=>type==='galPreview').length;
 assert.ok(previews>=1&&previews<=2,'the host is sent the new place once, not once a move '+previews);
 const v=await seen(page);
 assert.deepEqual([v.hit.left-start.hit.left,v.hit.top-start.hit.top],[Math.round(1280*.095),Math.round(-720*.085)],'the frame is where it was left '+JSON.stringify(v.hit));
 assert.ok(v.regions.some(r=>!r.pass&&inside(v.hit,r)),'and the window region is the frame\'s own again '+JSON.stringify(v.regions));
 assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.megulit-cover-frame')).translate),'none','no drag offset left over');
});

/* 2026-12-18 live tests of 原位换字 (WHITE ALBUM2 (白色相簿2), euphoria): what the reader does with the bridge's patch */
const SECOND='降りてくる粉雪は、ますますその数を増やしていく。',THIRD='その騒がしさをかき消すように、';
const ROWS=[{x:262,y:582,width:600,height:30},{x:262,y:622,width:420,height:30}];
async function inPlace(t,more={}){
 const page=await reader(t);
 await profile(page,{coverFrameLook:'blend',coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130},translationButtonRows:1.5});
 await prefs(page,{coverFrame:true,...more});
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=640;c.height=96;const g=c.getContext('2d');g.fillStyle='#30304a';g.fillRect(0,0,640,96);return c.toDataURL('image/png').split(',')[1];});
 const answer={x:250,y:574,width:640,height:86,png,rows:ROWS,size:28,pitch:31,color:[250,240,230],refine:'none',stage:1,texture:0};
 const line=async(text,sequence)=>{await page.evaluate(([text,sequence])=>window.__megulitChinese.galStatus({hookActive:true,dialogVisible:true,hookSequence:sequence,hookSourceOrigin:'live',hookSource:text}),[text,sequence]);
  await page.waitForFunction(text=>window.__megulitChinese.current===text&&document.querySelector('.megulit-hook-reader .char-token'),text);};
 const patch=(source,m)=>page.evaluate(([source,m])=>window.__megulitChinese.coverPlate({type:'coverPlate',source,inplace:m}),[source,m]).then(()=>settle(page));
 return {page,answer,line,patch};
}
/* 2026-12-19 (owner, 12-18 test pack): the frame of 模糊背景 / 玻璃面板 could only be moved; it is also sized by its four edges and
   four corners while Alt+T is open, with MeguLit's own resize pointers. The size the user gives it wins over every scene's box
   (it stays as given on the next scene), the opposite edge stays where it was, and the line is laid inside the frame. */
test('cover mode size: an edge or a corner sizes the frame, the far edge stays, the size holds on the next scene and the line stays inside',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await profile(page,{coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130}});
 await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 await openOnMask(page);
 const auto=await page.evaluate(()=>['W','H'].map(k=>{const f=document.querySelector('[name=galCoverFrame'+k+']');return [Number(f.value),f.previousElementSibling.textContent,window.__megulitChinese.galPreferences()['coverFrame'+k]];}));
 assert.ok(auto.every(([v,label,stored])=>v>0&&label.includes('%')&&stored===0),'自动尺寸显示实际百分比，仍跟随场景 '+JSON.stringify(auto));
 assert.equal(await page.evaluate(()=>document.querySelectorAll('.megulit-cover-grips [data-edge] svg').length),8);
 assert.equal(await page.evaluate(()=>!!document.querySelector('.megulit-cover-grips [data-move] svg')),true);
 const handles=await page.evaluate(()=>[...document.querySelectorAll('.megulit-cover-grips>[data-edge]')].map(u=>{const r=u.getBoundingClientRect();
  return {edge:u.dataset.edge,cursor:getComputedStyle(u).cursor,reached:document.elementFromPoint(r.width>24?r.left+24:r.left+r.width/2,r.height>24?r.top+24:r.top+r.height/2)===u,box:{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}};}));
 assert.deepEqual(handles.map(h=>h.edge).sort(),['e','n','ne','nw','s','se','sw','w'],'four edges and four corners');
 for(const h of handles){
  assert.ok(h.box.w>0&&h.box.h>0,h.edge+' can be taken');
  /* the menu lies over the right of the game here: the others are reached, under the line\'s first row and at the panel\'s round corners too */
  if(['n','w','nw','sw'].includes(h.edge))assert.equal(h.reached,true,h.edge+' is under the pointer, not cut off by the round corner');
  assert.match(h.cursor,/resize-(ew|ns|nwse|nesw)\.svg/,h.edge+': MeguLit\'s own resize pointer '+h.cursor);
 }
 assert.equal(await page.evaluate(()=>['W','H'].every(n=>!!document.querySelector('.megulit-cn-dialog[open] [data-cover-move] [name=galCoverFrame'+n+']'))),true,'width and height beside left / right and up / down');
 const pull=async(edge,dx,dy)=>{const h=(await page.evaluate(e=>{const r=document.querySelector('.megulit-cover-grips>[data-edge='+e+']').getBoundingClientRect();return {x:r.width>24?r.left+24:r.left+r.width/2,y:r.height>24?r.top+24:r.top+r.height/2};},edge));
  await page.c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:h.x,y:h.y,buttons:0});
  await page.c.send('Input.dispatchMouseEvent',{type:'mousePressed',x:h.x,y:h.y,button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=8;i++)await page.c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:h.x+dx*i/8,y:h.y+dy*i/8,button:'left',buttons:1});
  await page.c.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:h.x+dx,y:h.y+dy,button:'left',buttons:0,clickCount:1});
  await settle(page);return seen(page);};
 const start=await seen(page);
 let v=await pull('w',-64,0);
 assert.ok(Math.abs(v.box.left-(start.box.left-64))<=3,'the left edge went where it was pulled '+JSON.stringify([start.box,v.box]));
 assert.ok(Math.abs(v.box.left+v.box.width-(start.box.left+start.box.width))<=3,'the right edge stayed');
 assert.equal(v.box.top,start.box.top,'a side edge does not change the height');assert.equal(v.box.height,start.box.height);
 const p1=await page.evaluate(()=>window.__megulitChinese.galPreferences());
 assert.ok(p1.coverFrameW>0&&p1.coverFrameH===0,'the width is the user\'s, the height still the scene\'s '+JSON.stringify([p1.coverFrameW,p1.coverFrameH]));
 const mid=v;
 v=await pull('sw',24,-30);
 assert.ok(Math.abs(v.box.top-mid.box.top)<=3,'a bottom corner keeps the top '+JSON.stringify([mid.box,v.box]));
 assert.ok(Math.abs(v.box.left+v.box.width-(mid.box.left+mid.box.width))<=3,'a left corner keeps the right edge');
 assert.ok(Math.abs(v.box.height-(mid.box.height-30))<=3&&Math.abs(v.box.width-(mid.box.width-24))<=3,'both sizes changed by the pull '+JSON.stringify([mid.box,v.box]));
 const sized=v;
 assert.ok(v.lineBox.left>=v.box.left-1&&v.lineBox.right<=v.box.left+v.box.width+1,'the line lies inside the sized frame '+JSON.stringify([v.lineBox,v.box]));
 /* the next scene's box is another size: the user's size holds */
 await profile(page,{coverFrameArea:{client:[1280,720],x:300,y:500,w:600,h:170}});await settle(page);
 v=await seen(page);
 assert.deepEqual([v.box.width,v.box.height],[sized.box.width,sized.box.height],'the size the user gave holds on another scene');
 /* Dragging the size slider to zero previews this scene's own box before release. */
 for(const axis of ['W','H']){
  const preview=await page.evaluate(async key=>{
   const field=document.querySelector('[name=galCoverFrame'+key+']');
   const frame=document.querySelector('.megulit-cover-frame');
   field.dispatchEvent(new PointerEvent('pointerdown',{button:0,pointerId:7,bubbles:true}));
   field.value='0';field.dispatchEvent(new Event('input',{bubbles:true}));
   await new Promise(requestAnimationFrame);
   const dim=key==='W'?'width':'height';
   const value=frame.getBoundingClientRect()[dim];
   window.dispatchEvent(new PointerEvent('pointerup',{pointerId:7}));
   return value;
  },axis);
  await settle(page);
  const after=await page.evaluate(key=>[document.querySelector('.megulit-cover-frame').getBoundingClientRect()[key==='W'?'width':'height'],window.__megulitChinese.galPreferences()['coverFrame'+key]],axis);
  assert.equal(after[1],0,'release selects automatic sizing');
  assert.ok(after[0]>10&&Math.abs(preview-after[0])<=1,axis+' automatic preview matches release '+JSON.stringify({preview,after}));
 }
 /* back to the scene's own size: both fields at 0 */
 await prefs(page,{coverFrameW:0,coverFrameH:0,coverFrameX:0,coverFrameY:0});
 v=await seen(page);
 assert.ok(Math.abs(v.box.width-start.box.width*600/796)<40,'with 0 the frame is the scene\'s size again '+JSON.stringify(v.box));
 /* closed: the handles are the game's */
 await page.evaluate(()=>window.__megulitChinese.toggleGalMenu());
 await page.waitForFunction(()=>!document.querySelector('.megulit-cn-dialog[open],.megulit-cn-dialog[data-leaving]'));await settle(page);
 assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.megulit-cover-grips>[data-edge]')].some(u=>u.checkVisibility())),false,'no handle while Alt+T is closed');
});

test('原位换字 with the typewriter: the patch covers what the reader has typed, the game\'s own text shows where it has not yet',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const {page,answer,line,patch}=await inPlace(t,{typewriter:true,typewriterSpeed:5});
 await line(SECOND,6);await patch(SECOND,answer);
 /* the typewriter (5 characters a second) is part way: the patch covers only what it has typed, the game's own text shows after it */
 const typing=()=>page.evaluate(()=>{const f=document.querySelector('.megulit-cover-frame'),clip=getComputedStyle(f).clipPath,box=f.getBoundingClientRect();
  const tokens=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')];
  const typed=tokens.filter(n=>!n.closest('.megulit-typewriter-pending')).map(n=>n.getBoundingClientRect()),pending=tokens.filter(n=>n.closest('.megulit-typewriter-pending')).map(n=>n.getBoundingClientRect());
  const parts=[...clip.matchAll(/M\s*([\d.]+)[ ,]+([\d.]+)\s*h\s*([\d.]+)\s*v\s*([\d.]+)/gi)].map(m=>({x:+m[1],y:+m[2],w:+m[3],h:+m[4]}));
  /* under the patch: inside the frame and inside its cut (no cut: all of it) */
  const covered=r=>r.left>=box.left-1&&r.right<=box.right+1&&(clip==='none'||parts.some(p=>p.x<=r.left-box.left+1&&p.x+p.w>=r.right-box.left-1&&p.y<=(r.top+r.bottom)/2-box.top&&p.y+p.h>=(r.top+r.bottom)/2-box.top));
  return {look:window.__megulitChinese.coverFrameState().look,clip,typed:typed.length,pending:pending.length,typedCovered:typed.every(covered),pendingOpen:pending.filter(r=>!covered(r)).length};});
 let v=await typing();
 assert.equal(v.look,'inplace');
 assert.ok(v.typed>0&&v.pending>3,'part way through the line '+JSON.stringify(v));
 assert.equal(v.typedCovered,true,'every typed character lies on the patch '+JSON.stringify(v));
 assert.ok(v.pendingOpen>=v.pending-2,'where the reader has not typed yet the game\'s own text shows, not an empty box '+JSON.stringify(v));
 await page.evaluate(()=>window.__megulitChinese.completeTypewriter());await settle(page);
 v=await typing();
 assert.deepEqual([v.pending,v.clip],[0,'none'],'typed out: the whole patch');
});
test('原位换字: the translation stays in the box under the line, a row of it at least, never moved above onto the scene',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const {page,answer,line,patch}=await inPlace(t);
 await line(SECOND,6);await patch(SECOND,answer);
 await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[SECOND,'从天而降的粉雪，数量越来越多，仿佛要把那份喧嚣彻底抹去一样，不断地增加着。']);
 await page.waitForFunction(()=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.dataset.state==='ready');await settle(page);
 const tr=await page.evaluate(()=>{const jp=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(n=>n.getBoundingClientRect()),cn=document.querySelector('.megulit-hook-reader .megulit-cn-output'),r=cn.getBoundingClientRect();
  const size=n=>parseFloat(getComputedStyle(n).fontSize),jpSize=size(document.querySelector('.megulit-hook-reader .sentence-text'));
  /* characters, not boxes: the blank between two rows may lie over the Japanese row's own */
  return {look:window.__megulitChinese.coverFrameState().look,jpFoot:Math.max(...jp.map(r=>(r.top+r.bottom+jpSize)/2)),top:r.top+(r.height-size(cn))/2,height:r.height,scroll:cn.hasAttribute('data-scroll')};});
 assert.equal(tr.look,'inplace');
 assert.ok(tr.top>=tr.jpFoot-1&&tr.height>=12,'under the line, a row of it at least '+JSON.stringify(tr));
});
test('原位换字: on the next line the patch of the line before goes in the same moment',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const {page,answer,line,patch}=await inPlace(t);
 await line(SECOND,6);await patch(SECOND,answer);
 assert.equal((await seen(page)).look,'inplace');
 const gone=await page.evaluate(text=>{window.__megulitChinese.galStatus({hookActive:true,dialogVisible:true,hookSequence:7,hookSourceOrigin:'live',hookSource:text});
  const f=document.querySelector('.megulit-cover-frame');return f.hidden||getComputedStyle(f).display==='none';},THIRD);
 assert.equal(gone,true,'not a tick later over the new line');
});
test('原位换字 on a patterned box without a GPU: the patch takes in every row the bridge found',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const {page,answer,line,patch}=await inPlace(t);
 await line(THIRD,6);
 await patch(THIRD,{...answer,height:116,rows:[...ROWS,{x:262,y:662,width:300,height:28}],refine:'blur',texture:17});
 const v=await seen(page);
 assert.deepEqual([v.look,v.note],['inplace','cpuFill']);
 assert.ok(v.box.top+v.box.height>=690,'the patch reaches past the last row (690), not only the box asked for (670) '+JSON.stringify(v.box));
});
/* 2026-12-19 live test (owner, WHITE ALBUM2 (白色相簿2): 「为什么能这么丑」): the reader's line on the patch was wider and its rows closer
   than the game's (characters 28.4 px apart on the game's 26.5, rows 37 px apart on the game's 42), so from the second row on it
   lay between the game's rows, past the patch at the end of a row. The game's three rows of this line, as the bridge measured them. */
test('原位换字: every row of the reader\'s line lies on the game\'s own row, at the game\'s pitch',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const {page,answer,line,patch}=await inPlace(t);
 const text='その騒がしさをかき消すように、\n空から降りてくる粉雪は、\nますますその数を増やしていく。';
 const rows=[{x:281,y:556,width:399,height:25},{x:281,y:598,width:315,height:25},{x:282,y:640,width:398,height:25}];
 await line(text,6);await patch(text,{...answer,x:270,y:528,width:416,height:151,rows,size:28.4,pitch:26.5});
 const v=await page.evaluate(()=>{const out=[];for(const n of document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')){const r=n.getBoundingClientRect();if(!r.width)continue;
  const mid=(r.top+r.bottom)/2,row=out.find(x=>Math.abs(x.mid-mid)<8);if(row){row.left=Math.min(row.left,r.left);row.right=Math.max(row.right,r.right);row.n++;}else out.push({mid,left:r.left,right:r.right,n:1});}
  return {look:window.__megulitChinese.coverFrameState().look,rows:out.sort((a,z)=>a.mid-z.mid)};});
 assert.equal(v.look,'inplace');
 assert.equal(v.rows.length,3,JSON.stringify(v.rows));
 v.rows.forEach((r,i)=>{const game=rows[i];
  assert.ok(Math.abs(r.mid-(game.y+game.height/2))<=4,'row '+(i+1)+' on the game\'s row '+JSON.stringify({ours:r,game}));
  assert.ok(Math.abs(r.left-game.x)<=4&&Math.abs(r.right-(game.x+game.width))<=8,'row '+(i+1)+' as wide as the game\'s '+JSON.stringify({ours:r,game}));});
});
/* 2026-12-19 live test (owner, WHITE ALBUM2): the box the bridge finds from the text ends with the last row of text read then
   (151,553 650x115 there, the third row's ink to 665), and 模糊背景 fades inward at its bottom: the game's third row showed under the
   frame, blurred, like a ghost of the line; a later line of the scene with a row more ran out under it altogether */
test('cover mode on a box found from the text: the frame covers the game\'s rows to the last, with no edge across them',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await prefs(page,{coverFrame:true,coverFrameLook:'blur'});
 await page.evaluate(()=>window.__megulitChinese.coverPlate({type:'coverPlate',located:{x:151,y:553,width:650,height:115,page:false,lines:[{x:281,y:553,width:398,height:31},{x:276,y:596,width:318,height:30},{x:281,y:638,width:402,height:30}]},cw:1280,ch:720,reader:'model'}));
 await settle(page);
 const v=await seen(page);
 assert.equal(v.look,'blur');
 /* the frame's full part (the hit region: the fades lie outside it) reaches below the last row, by a row more for the next line */
 assert.ok(v.hit.bottom>=668+30,'below the last row with room for a row more '+JSON.stringify(v.hit));
 const fade=await page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('.megulit-cover-frame')).getPropertyValue('--cf-mb'))||0);
 assert.ok(v.hit.bottom-fade>=668,'its bottom fade lies under the rows, not across the last '+JSON.stringify({hit:v.hit,fade}));
});

/* 2026-12-19 live test (owner, WHITE ALBUM2 (白色相簿2)): 原位换字 picked, and a blurred plate lay over the game's box (out to the
   window's edge): a line the bridge had no patch for (no rows found, no picture while Alt+T read the game) and a textured box without
   a GPU went to 模糊背景. 原位换字 is the erased rows and MeguLit's line on them: in every case, no blurred or glass plate in the page
   (no filter, no backdrop-filter, no tone) and none asked of the bridge (no glass read for the frame). The game's rows of the line as
   the bridge measured them on the real frame, with the owner's text box (from 22% of the window to its right edge). */
test('原位换字: only the erased rows and the line, never a blurred plate, in the page or from the bridge, whatever the bridge answers',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const {page,answer,line,patch}=await inPlace(t);
 await profile(page,{coverFrameLook:'blend',translationButtonRows:1.5});
 await prefs(page,{coverFrame:true,x:22,y:74.4,width:78,height:27});
 await page.evaluate(c=>window.__megulitChinese.galLayout({readerX:c.width*.22,readerY:c.height*.744,readerWidth:c.width*.78,readerHeight:c.height*.256,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height}),CLIENT);
 await page.evaluate(()=>window.__megulitChinese.coverPlate({type:'coverPlate',located:null,cw:1280,ch:720,reader:'model'}));
 const text='その騒がしさをかき消すように、\n空から降りてくる粉雪は、\nますますその数を増やしていく。';
 const rows=[{x:281,y:556,width:399,height:25},{x:281,y:598,width:315,height:25},{x:282,y:640,width:398,height:25}];
 const plates=()=>page.evaluate(()=>{const f=document.querySelector('.megulit-cover-frame'),out=[];
  for(const el of [f,...f.querySelectorAll('*'),...document.querySelectorAll('#reader-host *')]){const cs=getComputedStyle(el),shown=!el.closest('[hidden]')&&cs.display!=='none'&&cs.visibility!=='hidden';
   if(!shown)continue;const bf=cs.backdropFilter||cs.webkitBackdropFilter||'none';
   if(bf!=='none'||/blur/.test(cs.filter))out.push((el.className||el.tagName)+' '+bf+' '+cs.filter);}
  const tone=f.querySelector('i');if(!f.hidden&&getComputedStyle(tone).display!=='none')out.push('tone');
  return {plates:out,glass:window.__sent.filter(m=>m.type==='galGlass').flatMap(m=>m.rects||[]),state:window.__megulitChinese.coverFrameState()};});
 await page.evaluate(()=>{window.__sent.length=0;});
 const cases=[['patch',{...answer,x:270,y:545,width:420,height:131,rows,size:28.4,pitch:26.5}],['patterned, no GPU',{...answer,x:270,y:545,width:420,height:131,rows,size:28.4,pitch:26.5,refine:'blur',texture:17}],['no rows',null]];
 for(const [i,[name,m]] of cases.entries()){
  const say=[text,text.replace('いく。','いった。'),text.replace('ますます','どんどん')][i];await line(say,6+i);await patch(say,m);
  const v=await plates(),s=await seen(page);
  assert.notEqual(v.state.look,'blur',name+': not 模糊背景');
  assert.deepEqual(v.plates,[],name+': no blurred plate or backdrop-filter in the page');
  assert.deepEqual(v.glass,[],name+': no glass read of the game asked for the frame');
  if(m)assert.match(s.picture,/^url\("data:image\/png/,name+': the frame is the erased rows');else assert.equal(s.visible,false,name+': nothing over the box');
 }
});

/* 2026-12-18 live test (euphoria, 原位换字 at the game's pitch): 落 ち 着 いて, a gap after every word with a reading. The reader's
   line at a letter spacing (the game's pitch) keeps one advance from character to character, readings or not */
test('a line at a letter spacing keeps one advance from character to character, with readings too',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const web=await startWeb({call(){}});t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({viewport:CLIENT});t.after(()=>browser.close());
 const {page}=browser;
 await offered(page);
 await page.addInitScript(()=>{const cbs=[];window.__TAURI_INTERNALS__={transformCallback:fn=>cbs.push(fn)-1,invoke:async(cmd,args)=>{const r=args?.request||{};
  if(cmd==='plugin:event|listen'&&args.event==='reader-event')window.sendReader=payload=>cbs[args.handler]({payload});
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 const jp='部屋の温度は暑くもなく冷たくもない。',ruby=[['部屋','へや'],['温度','おんど'],['暑','あつ'],['冷','つめ']];
 await page.evaluate(([jp,ruby])=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');window.__megulitReaderIntervals.setBound(true);
  b.localTokenize=async text=>{const out=[];for(let i=0;i<text.length;){const hit=ruby.find(([w])=>text.startsWith(w,i)),surface=hit?hit[0]:text[i];out.push({surface,reading:hit?hit[1]:surface,pos:'名詞',source:'SudachiDict Full'});i+=surface.length;}return out;};
  b.galLayout({readerX:51,readerY:504,readerWidth:1178,readerHeight:194,clientX:0,clientY:0,clientWidth:1280,clientHeight:720});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
  b.applyGalPreferences({japaneseSize:28,translationSize:22,sizeSource:'user',autoScale:false,furigana:true,typewriter:false,display:'bilingual',japaneseSpacingPx:6},{persist:false});
  window.sendReader({hookSource:jp,hookSequence:3,hookSourceOrigin:'live',hookActive:true});},[jp,ruby]);
 await page.waitForFunction(jp=>window.__megulitChinese.current===jp&&document.querySelector('.megulit-hook-reader .megulit-ruby-base[data-megulit-reading]'),jp);
 await page.evaluate(async()=>{for(const s of document.querySelectorAll('.megulit-hook-reader .sentence-text'))await window.__megulitChinese.prepareRuby(s);});await settle(page);
 const v=await page.evaluate(()=>{const t=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(n=>({c:n.textContent,left:n.getBoundingClientRect().left,ruby:!!n.closest('.megulit-ruby-base')}));
  return {advances:t.slice(0,-1).map((x,i)=>Math.round((t[i+1].left-x.left)*10)/10),line:t.map(x=>x.c+(x.ruby?'*':'')).join('')};});
 assert.match(v.line,/部\*屋\*の温\*度\*は/,'the readings are there '+v.line);
 assert.ok(Math.max(...v.advances)-Math.min(...v.advances)<=1,'one advance (28 px and 6 px of spacing) after a word with a reading as after any other '+JSON.stringify(v));
});

/* 2026-12-19 (owner, 沙耶の唄 (沙耶之歌), a full-screen page: 「遮盖模式用不了这个 NVL 游戏」): on a page whose engine reports where each
   line lies (a KiriKiri page as in ファタモルガーナの館 (海市蜃楼之馆), the Nitroplus rows of 沙耶の唄) the frame did not show at all.
   Now it shows on the page's text area, every line of the page stays where the game drew it (as with the frame off), the frame
   keeps its size when the page turns, and a game read line by line (ADV) is as before. */
const pageLines=(page,engine,texts,first=0,turn=true)=>page.evaluate(async([engine,texts,first,turn])=>{const b=window.__megulitChinese,tok=v=>{v=v.replace(/[ 　\r\n]/g,'');let h=2166136261;for(let i=0;i<v.length;i++)h=Math.imul(h^v.charCodeAt(i),16777619);return h>>>0;};
 for(const [i,text]of texts.entries()){const line=(first+i+1)*2,token=tok(text),y=120+i*80;
  b.hookPage({type:'hookPage',engine,line,same:!(turn&&i===0),token,at:Date.now()});
  b.textPosition({type:'hookTextPos',engine:engine+'_screen_v1',line,token,x0:80,y0:y,x1:80+(text.length-1)*28,y1:y,size:28,sw:800,sh:600,count:text.length});
  b.galStatus({hookActive:true,dialogVisible:true,hookSequence:20+first+i,hookSourceOrigin:'live',hookSourceEngine:engine,hookSourceLine:line,hookSource:text});
  await new Promise(r=>setTimeout(r,250));}},[engine,texts,first,turn]).then(()=>settle(page));
const pageView=page=>page.evaluate(()=>{const f=document.querySelector('.megulit-cover-frame'),s=window.__megulitChinese.coverFrameState();
 return {shown:s.shown&&!f.hidden,source:s.rect?.source,frame:f.hidden?null:f.getBoundingClientRect().toJSON(),
  lines:[...document.querySelectorAll('.megulit-island-page .megulit-island-pair')].filter(n=>!n.hidden).map(n=>{const r=n.querySelector('.sentence-text').getBoundingClientRect();return {text:n.querySelector('.sentence-text').textContent,left:Math.round(r.left),top:Math.round(r.top),right:Math.round(r.right),bottom:Math.round(r.bottom)};}).sort((a,z)=>a.top-z.top)};});
for(const engine of ['krkr','nitroplus'])test('cover mode on a page whose engine reports each line ('+engine+'): the frame lies on the page, every line keeps its place, a page turn keeps the frame',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 const L=['一行目の文章がここにある。','二行目の文章が続いている。','三行目でページが終わる。'];
 await pageLines(page,engine,L);
 const off=await pageView(page);
 assert.equal(off.lines.length,3,'the page holds its three lines '+JSON.stringify(off.lines));
 for(const look of ['panel','blur']){
  await prefs(page,{coverFrame:true,coverFrameLook:look});
  const on=await pageView(page);
  assert.ok(on.shown,look+': the frame shows on the page '+JSON.stringify(on));
  assert.equal(on.source,'page');
  assert.deepEqual(on.lines,off.lines,look+': every line where the game drew it');
  for(const l of on.lines)assert.ok(on.frame.left<=l.left&&on.frame.top<=l.top&&on.frame.right>=l.right&&on.frame.bottom>=l.bottom,look+': the frame takes in '+l.text+' '+JSON.stringify({frame:on.frame,l}));
  await prefs(page,{coverFrame:false});
 }
 await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 const before=(await pageView(page)).frame;
 await pageLines(page,engine,['次のページの一行目。'],3);
 const turned=await pageView(page);
 assert.deepEqual(turned.lines.map(l=>l.text),['次のページの一行目。'],'the page turned');
 assert.ok(turned.shown);
 assert.deepEqual([turned.frame.left,turned.frame.top,turned.frame.right,turned.frame.bottom],[before.left,before.top,before.right,before.bottom],'the frame keeps its size on the next page');
});
test('cover mode on a game read line by line (ADV): the frame and the line are as before the page support',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 await page.evaluate(()=>window.__megulitChinese.coverPlate({type:'coverPlate',located:null,cw:1280,ch:720,reader:'ocr'}));await settle(page);
 const v=await seen(page),s=await page.evaluate(()=>window.__megulitChinese.coverFrameState());
 assert.ok(v.visible);
 assert.equal(s.rect.source,'box','the reader text box, not a page');
 assert.equal(s.rect.page,false);
 assert.equal(await page.evaluate(()=>document.querySelectorAll('.megulit-island-page').length),0,'no page reader');
 assert.ok(inside(v.hit,{x:v.lineBox.x,y:v.lineBox.y,width:v.lineBox.width,height:v.lineBox.height})||v.lineAbove,'the line lies in the frame');
});

/* 2026-12-22 live test (ピオフィオーレの晩鐘 -Ricordo- (晚钟物语), Artemis: the engine hands over each line with where its box lies,
   hookSourceLayout, and MeguLit hides the game's text): 玻璃面板 lay as a bar over the speaker's name plate, then on the reader's own
   text box, while the reader's Japanese stood on the game's text in the box below. The frame took only the profile's dialogueArea and
   else asked the bridge to find the box from the text on screen, which MeguLit had hidden. The frame lies where the reader lays its
   line: the game's box for the line on screen. */
test('cover mode on a game whose engine tells where its box is: the frame lies on that box, and the bridge is not asked to find it',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 const layout={client:[1280,720],x:355,y:541,w:815,h:150};
 await page.evaluate(([jp,layout])=>window.__megulitChinese.galStatus({hookActive:true,dialogVisible:true,hookSequence:6,hookSourceOrigin:'live',hookSource:jp,hookSourceLayout:layout}),[JP,layout]);
 await prefs(page,{coverFrame:true,coverFrameLook:'blur'});
 const v=await seen(page),a=await asked(page);
 assert.equal(v.visible,true,'the frame shows at once');
 assert.ok(v.hit.left<=355&&v.hit.right>=1170&&v.hit.top<=541&&v.hit.top>=500&&v.hit.bottom>=691,'on the box the engine told '+JSON.stringify(v.hit));
 assert.ok(!a||a.locate!==true,'the bridge is not asked to find a box from text MeguLit hides '+JSON.stringify(a));
});

/* 2026-12-22 live test (ピオフィオーレの晩鐘 -Ricordo- (晚钟物语), 玻璃面板 and 模糊背景): the frame keeps the game's bottom button rows
   clear (placement.translationButtonRows), and its bottom edge ran across the third row of a line the game's box holds lower than
   that. Whatever the rows, the frame holds the line it carries. */
test('cover mode: the frame\'s bottom edge never runs across the reader\'s line, the game\'s button rows or not',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await profile(page,{dialogueArea:{client:[1280,720],x:60,y:560,w:1160,h:150},translationButtonRows:1.5});
 await prefs(page,{coverFrame:true,coverFrameLook:'panel',y:86,height:14});
 await page.evaluate(c=>window.__megulitChinese.galLayout({readerX:c.width*.04,readerY:c.height*.86,readerWidth:c.width*.92,readerHeight:c.height*.14,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height}),CLIENT);
 await settle(page);
 for(const look of ['panel','blur']){
  await prefs(page,{coverFrameLook:look});
  const v=await seen(page),line=await page.evaluate(()=>document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)').getBoundingClientRect().bottom);
  assert.equal(v.visible,true,look+': shown');
  assert.ok(line>720-1.5*30,look+': the line reaches into the button rows here ('+line+')');
  assert.ok(v.hit.bottom>=line,look+': the frame\'s bottom '+v.hit.bottom+' under the line\'s '+line);
 }
});


/* review of the same change: a box that ends above the reader's line (a short dialogueArea here) and no button rows to keep clear.
   The frame still reaches under the line. */
test('cover mode: a box shorter than the reader\'s line still reaches under it',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await profile(page,{dialogueArea:{client:[1280,720],x:60,y:560,w:1160,h:40}});
 await prefs(page,{coverFrame:true,coverFrameLook:'panel',y:86,height:14});
 await page.evaluate(c=>window.__megulitChinese.galLayout({readerX:c.width*.04,readerY:c.height*.86,readerWidth:c.width*.92,readerHeight:c.height*.14,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height}),CLIENT);
 await settle(page);
 const v=await seen(page),line=await page.evaluate(()=>document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)').getBoundingClientRect().bottom);
 assert.equal(v.visible,true,'shown');
 assert.ok(line>640,'the line lies below the short box ('+line+')');
 assert.ok(v.hit.bottom>=line,'the frame\'s bottom '+v.hit.bottom+' under the line\'s '+line);
});

/* 2026-12-22 live test (ピオフィオーレの晩鐘 -Ricordo- (晚钟物语), あやかしびと (妖人) trial): the embed hid the game's text, and the frame
   still had the bridge look for that text on screen (it found a name plate, or a row caught before the hiding took) and 原位换字 had it
   erase rows that were not there: about a second of detection a line and then "not found". While MeguLit hides the game's text the
   frame lies where the reader lays its line, and 原位换字 is the reader's line on the game's own place, with nothing to explain. */
test('cover mode while MeguLit hides the game\'s text: no box looked for from that text, nothing erased, 原位换字 is the line in place',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await page.evaluate(()=>window.__megulitChinese.galStatus({processAttached:true,hookProfile:'embed',hookCheckState:'checking',hookHide:true}));
 await prefs(page,{coverFrame:true,coverFrameLook:'blur'});
 let v=await seen(page),a=await asked(page);
 assert.equal(v.visible,true,'模糊背景 shows at once on the reader\'s place');
 assert.ok(!a||a.locate!==true,'the bridge is not asked to find the box from hidden text '+JSON.stringify(a));
 await prefs(page,{coverFrameLook:'blend'});
 v=await seen(page);a=await asked(page);
 assert.deepEqual([v.look,v.note,v.visible],['inplace','',false],'原位换字: the reader\'s line in place, no plate, nothing to explain');
 assert.ok(!a||a.inplace!==true&&a.on!==true,'nothing to erase is asked for '+JSON.stringify(a));
 /* before the hiding begins the first line's own text is on screen (baseline): the box is found from it */
 await page.evaluate(()=>window.__megulitChinese.galStatus({hookCheckState:'baseline'}));
 await prefs(page,{coverFrameLook:'blur'});
 a=await asked(page);
 assert.equal(a&&a.locate,true,'the baseline check leaves the game\'s text shown: the box is found from it');
 await page.evaluate(()=>window.__megulitChinese.galStatus({hookCheckState:'checking'}));
 /* the self-check saw the game's text on screen after all: the bridge looks again */
 await page.evaluate(()=>window.__megulitChinese.galStatus({hookCheckState:'visible'}));
 await prefs(page,{coverFrameLook:'blur'});
 a=await asked(page);
 assert.equal(a&&a.locate,true,'with the game\'s text on screen the box is found from it again');
});

/* 2026-12-22 (owner: 「比起遮盖框 我觉得更该叫悬浮框对吧 把这个框做好看 然后个性化多加点功能」): the frame is called 悬浮框, it has a
   fourth look (和纸: milky paper with ink text), and the user sets how much the glass blurs, its corner and its light rim. Settings
   saved before these keys read as the frame looked until now (blur 20, the box's own corner, the rim on). */
test('悬浮框 settings: the paper look, blur, corner and rim are kept per work and older settings look as before',()=>{
 for(const file of ['core/game-style.js','web/reader/modules/game-style.js']){
  const style=require(path.join(ROOT,file)),old=style.clean({coverFrame:true,coverFrameLook:'panel'});
  assert.deepEqual([old.coverFrameFrost,old.coverFrameCorner,old.coverFrameEdge],[20,0,true],file+': saved before 12-22, as it looked');
  assert.equal(style.clean({coverFrameLook:'paper'}).coverFrameLook,'paper',file+': the paper look');
  assert.deepEqual([style.clean({coverFrameFrost:999}).coverFrameFrost,style.clean({coverFrameCorner:-5}).coverFrameCorner],[48,0],file+': clamped');
  assert.equal(style.clean({coverFrameEdge:false}).coverFrameEdge,false,file+': the rim turned off stays off');
 }
 for(const file of ['core/game-profile.js','web/reader/modules/game-profile.js']){
  const profile=require(path.join(ROOT,file)),mine={coverFrameLook:'paper',coverFrameFrost:12,coverFrameCorner:6,coverFrameEdge:false};
  assert.deepEqual(profile.pick(mine,'embed'),mine,file+': remembered with the work');
 }
 const domains=require(path.join(ROOT,'core/profiles/domains.cjs'));
 assert.deepEqual(domains.clean({placement:{coverFrameLook:'paper'}}).rejected,[],'a game may default to the paper look');
});

test('悬浮框 looks: blur, corner and rim change what the glass looks like; paper is light with ink text, and back on glass the text is as before',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 await page.evaluate(()=>window.__megulitChinese.coverPlate({type:'coverPlate',located:null,cw:1280,ch:720,reader:'ocr'}));await settle(page);
 const look=()=>page.evaluate(()=>{const f=document.querySelector('.megulit-cover-frame'),rim=getComputedStyle(f,'::after'),line=document.querySelector('.megulit-hook-reader .sentence-text .char-token'),cn=document.querySelector('.megulit-hook-reader .megulit-cn-output');
  return {look:window.__megulitChinese.coverFrameState().look,radius:getComputedStyle(f).borderTopLeftRadius,filter:getComputedStyle(f.querySelector('b')).filter,rim:rim.display!=='none'&&rim.content!=='none',
   tone:getComputedStyle(f.querySelector('i')).backgroundImage,jp:getComputedStyle(line).color,cn:getComputedStyle(cn).color,glass:(window.__sent.filter(m=>m.type==='galGlass').at(-1)||{}).rects||[]};});
 let v=await look();
 assert.equal(v.look,'panel');
 assert.match(v.filter,/blur\(20px\)/,'glass blurs the game under it as before');
 assert.ok(parseFloat(v.radius)>=14,'rounded as before '+v.radius);
 assert.equal(v.rim,true,'with its light rim');
 const light=v.jp;
 await prefs(page,{coverFrameFrost:8,coverFrameCorner:6,coverFrameEdge:false});
 v=await look();
 assert.match(v.filter,/blur\(8px\)/,'the user\'s blur');
 assert.equal(v.radius,'6px','the user\'s corner');
 assert.equal(v.rim,false,'the rim turned off');
 const read=v.glass.find(r=>r.every);assert.ok(read&&Math.abs(read.radius-6)<=1&&Math.abs(read.blur-8)<=1,'the glass read from the game follows the same corner and blur '+JSON.stringify(read));
 await prefs(page,{coverFrameLook:'paper',coverFrameEdge:true});
 v=await look();
 assert.equal(v.look,'paper','the paper look');
 assert.match(v.tone,/rgba?\(253, 250, 244/,'light paper '+v.tone);
 assert.equal(v.rim,true);
 assert.equal(v.jp,'rgb(36, 29, 26)','the line in ink on the paper');
 assert.equal(v.cn,'rgb(91, 74, 64)','the translation a softer ink');
 await prefs(page,{coverFrameLook:'panel'});
 v=await look();
 assert.equal(v.jp,light,'back on glass the line has its own colour again');
 await prefs(page,{coverFrame:false});
 assert.equal(await page.evaluate(()=>'coverInk' in document.body.dataset),false,'off: no ink left on the line');
});

test('Alt+T 悬浮框: the glass and paper settings show for their looks, and 恢复默认 puts every frame setting back',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await prefs(page,{coverFrame:true,coverFrameLook:'paper',coverFrameFrost:6,coverFrameCorner:30,coverFrameEdge:false,coverFrameAlpha:60,coverFrameX:5});
 await page.evaluate(()=>window.__megulitChinese.coverPlate({type:'coverPlate',located:null,cw:1280,ch:720,reader:'ocr'}));await settle(page);
 await openOnMask(page);
 const card=()=>page.evaluate(()=>{const c=document.querySelector('.megulit-cn-dialog[open] [data-cover-frame-card]'),shown=n=>!!c.querySelector('[name='+n+']')?.closest('[data-cover-params]:not([hidden])');
  return {title:c.querySelector('h4').textContent,frost:shown('galCoverFrameFrost'),corner:shown('galCoverFrameCorner'),edge:shown('galCoverFrameEdge'),tint:shown('galCoverFrameTint'),dim:shown('galCoverFrameDim'),
   reset:!c.querySelector('[data-cover-default]').hidden,resetText:c.querySelector('[data-cover-default]').textContent,text:c.innerText};});
 let c=await card();
 assert.equal(c.title,'悬浮框','the card is called 悬浮框');
 assert.doesNotMatch(c.text,/遮盖/,'nothing in it says 遮盖');
 assert.deepEqual([c.frost,c.corner,c.edge,c.tint,c.dim],[true,true,true,false,false],'paper: blur, corner, rim');
 assert.equal(c.reset,true,'changed settings: 恢复默认 is offered');assert.equal(c.resetText,'恢复默认');
 await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [data-cover-look=panel]').click());await settle(page);
 c=await card();
 assert.deepEqual([c.frost,c.corner,c.edge,c.tint,c.dim],[true,true,true,true,false],'glass: its colour too');
 await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [data-cover-default]').click());await settle(page);
 const p=await page.evaluate(()=>window.__megulitChinese.galPreferences());
 assert.deepEqual([p.coverFrame,p.coverFrameLook,p.coverFrameFrost,p.coverFrameCorner,p.coverFrameEdge,p.coverFrameAlpha,p.coverFrameX],[true,'',20,0,true,80,0],'every frame setting back, the frame still on');
 assert.equal((await card()).reset,false,'nothing left to put back');
 for(const [lang,title] of [['en','Floating box'],['ja','フローティング枠']]){
  await page.evaluate(l=>window.__megulitI18n.set(l),lang);await settle(page);
  assert.equal((await card()).title,title,lang);
 }
});

/* 2026-12-23 the frame on any game (悬浮框兜底): a game that tells no place for its box */
const answered=(page,m)=>page.evaluate(m=>window.__megulitChinese.coverPlate({type:'coverPlate',cw:1280,ch:720,reader:'ocr',...m}),m).then(()=>settle(page));
const textBox=page=>page.evaluate(()=>{const r=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token,.megulit-hook-reader .megulit-cn-output')].map(e=>{const g=document.createRange();g.selectNodeContents(e);return g.getBoundingClientRect();}).filter(r=>r.width&&r.height);
 return {left:Math.min(...r.map(x=>x.left)),top:Math.min(...r.map(x=>x.top)),right:Math.max(...r.map(x=>x.right)),bottom:Math.max(...r.map(x=>x.bottom))};});
const holds=(v,text,what)=>assert.ok(text.left>=v.box.left&&text.right<=v.box.left+v.box.width&&text.top>=v.box.top-1&&text.bottom<=v.box.top+v.box.height+1,what+': the text lies in the frame '+JSON.stringify([v.box,text]));
const onGame=(v,what)=>assert.ok(v.box.left>=0&&v.box.top>=0&&v.box.left+v.box.width<=1280&&v.box.top+v.box.height<=720,what+': the frame lies on the game '+JSON.stringify(v.box));

test('悬浮框 where nothing tells the game\'s box: the text lies in the frame, a move ends at the game\'s edge, and the place given once stays whatever is found later',{skip:!findBrowser()&&'Edge not installed',timeout:180000},async t=>{
 const page=await reader(t);
 for(const look of ['panel','paper','blur']){
  await prefs(page,{coverFrame:true,coverFrameLook:look});await answered(page,{located:null});
  const v=await seen(page);assert.equal(v.visible,true,look);
  if(look!=='blur')holds(v,await textBox(page),look);
 }
 await prefs(page,{coverFrameLook:'panel'});
 /* past the game's edge: it ends there, with its text */
 await prefs(page,{coverFrameX:-40,coverFrameY:40});
 let v=await seen(page);onGame(v,'moved far out');holds(v,await textBox(page),'moved far out');
 await prefs(page,{coverFrameX:0,coverFrameY:0});
 /* dragged in Alt+T to where this game has its box */
 await openOnMask(page);
 const start=await seen(page),from={x:start.hit.left+40,y:start.hit.bottom-16};
 for(const [type,x,y] of [['mouseMoved',from.x,from.y],['mousePressed',from.x,from.y],['mouseMoved',from.x+20,from.y-120],['mouseMoved',from.x+38,from.y-216],['mouseReleased',from.x+38,from.y-216]])
  await page.c.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 await settle(page);
 const put=await seen(page),saved=await page.evaluate(()=>{const p=window.__megulitChinese.galPreferences();return {place:p.coverFramePlace,x:p.coverFrameX,y:p.coverFrameY};});
 assert.equal(put.box.top-start.box.top,-216,'dragged up by 30% '+JSON.stringify([start.box,put.box]));holds(put,await textBox(page),'dragged');
 await page.evaluate(()=>window.__megulitChinese.toggleGalMenu());
 await page.waitForFunction(()=>!document.querySelector('.megulit-cn-dialog[open],.megulit-cn-dialog[data-leaving]'));
 await prefs(page,{coverFramePlace:saved.place,coverFrameX:saved.x,coverFrameY:saved.y});
 /* the next scenes: something is found, elsewhere, then nothing again */
 for(const located of [{x:90,y:560,width:700,height:120,page:false,perLine:false,lines:[{x:110,y:580,width:600,height:30}]},{x:300,y:80,width:500,height:200,page:false,perLine:false,lines:[]},null]){
  await answered(page,{located});v=await seen(page);
  assert.deepEqual([v.box.left,v.box.top,v.box.width],[put.box.left,put.box.top,put.box.width],'the frame stays where the user put it, found '+JSON.stringify(located));
  holds(v,await textBox(page),'after another answer');
 }
 /* a game remembers it: the same settings on a page that has just started, before the bridge has answered */
 await profile(page,{});v=await seen(page);
 assert.deepEqual([v.visible,v.box.left,v.box.top,v.box.width],[true,put.box.left,put.box.top,put.box.width],'the work\'s own place from the start');
 /* offsets from before 2026-12-23 (no place saved): counted from the scene's box as they were */
 await prefs(page,{coverFramePlace:'',coverFrameX:0,coverFrameY:-10});
 await answered(page,{located:{x:200,y:520,width:880,height:150,page:false,perLine:false,lines:[]}});v=await seen(page);
 assert.equal(v.box.top,520-72,'an older offset still counts from the box found '+JSON.stringify(v.box));
});

test('悬浮框 on a found box wider than the panel: the game\'s rows never show past its sides',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 await answered(page,{located:{x:60,y:520,width:1160,height:160,page:false,perLine:false,lines:[{x:80,y:540,width:1120,height:32},{x:80,y:584,width:900,height:32}]}});
 const v=await seen(page);
 assert.ok(v.box.left<=80&&v.box.left+v.box.width>=1200,'both ends of the game\'s row are covered '+JSON.stringify(v.box));
 holds(v,await textBox(page),'found');
});

test('悬浮框: the game switched to a screen of another shape, the frame is on the game\'s picture before the next line, 原位换字\'s patch with it',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 const layout=c=>page.evaluate(c=>window.__megulitChinese.galLayout({readerX:c.x+c.w*.04,readerY:c.y+c.h*.7,readerWidth:c.w*.92,readerHeight:c.h*.27,clientX:c.x,clientY:c.y,clientWidth:c.w,clientHeight:c.h}),c).then(()=>settle(page));
 /* a 4:3 window, its box found, then full screen with bars at the sides: 640 x 480 at 1.5 in 1280 x 720 is 960 wide from 160 */
 await layout({x:0,y:0,w:640,h:480});
 const located={x:60,y:340,width:520,height:120,page:false,perLine:false,lines:[{x:80,y:356,width:400,height:24}]};
 await page.evaluate(l=>window.__megulitChinese.coverPlate({type:'coverPlate',cw:640,ch:480,located:l}),located);await settle(page);
 await layout({x:0,y:0,w:1280,h:720});
 let v=await seen(page);
 assert.ok(Math.abs(v.box.top-510)<=2&&v.box.left>=160&&v.box.left<=280&&v.box.left+v.box.width>=1000&&v.box.left+v.box.width<=1120,'on the picture, not across its bars '+JSON.stringify(v.box));
 /* scaled by Magpie: the bridge reads the game's own window (1280 x 720), shown here at half */
 await prefs(page,{coverFrameLook:'blend'});await layout({x:0,y:0,w:640,h:360});
 await page.evaluate(jp=>{const c=document.createElement('canvas');c.width=700;c.height=90;window.__megulitChinese.coverPlate({type:'coverPlate',cw:1280,ch:720,source:jp,inplace:{x:260,y:556,width:700,height:90,png:c.toDataURL('image/png').split(',')[1],rows:[{x:270,y:566,width:660,height:32}],size:30,pitch:32,color:[240,240,240],refine:'none',stage:1}});},JP);await settle(page);
 v=await seen(page);
 assert.deepEqual([v.look,v.box.left,v.box.top,v.box.width,v.box.height],['inplace',130,278,350,45],'the patch lies on the scaled game '+JSON.stringify(v.box));
});

test('悬浮框 at the user\'s own place and size: the frame and its line stay whole on the game, on another size of it too',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);await prefs(page,{coverFrame:true,coverFrameLook:'panel'});await answered(page,{located:null});
 /* near the right and bottom edges, then made wider and taller than the room there */
 await prefs(page,{coverFramePlace:'900,600,360,110,1280,720',coverFrameX:0.5,coverFrameY:0,coverFrameW:80,coverFrameH:60});
 let v=await seen(page);onGame(v,'sized at the corner');assert.deepEqual([v.box.width,v.box.height],[1024,432],'the size the user gave');
 holds(v,await textBox(page),'sized at the corner');
 await prefs(page,{coverFrameW:100,coverFrameH:100});v=await seen(page);
 assert.deepEqual([v.box.left,v.box.top,v.box.width,v.box.height],[0,0,1280,720],'as large as the game at most');
 /* at the other side, held by the game's edge there, and pulled by its right edge: the left one stays */
 await prefs(page,{coverFramePlace:'20,600,360,110,1280,720',coverFrameW:40,coverFrameH:30});await openOnMask(page);v=await seen(page);
 assert.deepEqual([v.box.left,v.box.width],[0,512],'against the left edge');const right=v.box.width,y=v.box.top+v.box.height/2;
 for(const [type,x] of [['mouseMoved',right-1],['mousePressed',right-1],['mouseMoved',right+60],['mouseMoved',right+99],['mouseReleased',right+99]])
  await page.c.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 await settle(page);const wide=await seen(page);
 assert.ok(Math.abs(wide.box.left)<=2&&Math.abs(wide.box.left+wide.box.width-right-100)<=2,'the edge pulled moves, the other stays '+JSON.stringify([v.box,wide.box]));
});

const shownAt=(page,c)=>page.evaluate(c=>window.__megulitChinese.galLayout({readerX:c.x+c.w*.04,readerY:c.y+c.h*.7,readerWidth:c.w*.92,readerHeight:c.h*.27,clientX:c.x,clientY:c.y,clientWidth:c.w,clientHeight:c.h,gameWidth:c.gw,gameHeight:c.gh}),c).then(()=>settle(page));
test('悬浮框 on a 4:3 game Magpie stretches over a wide screen: the frame covers the game\'s rows from end to end, the patch lies on its own',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 const located={x:64,y:560,width:896,height:180,page:false,perLine:false,lines:[{x:80,y:580,width:860,height:36},{x:80,y:630,width:600,height:36}]};
 const covers=(v,what)=>assert.ok(v.box.left<=100&&v.box.left+v.box.width>=1175,what+': both ends of the game\'s rows are under the frame '+JSON.stringify(v.box));
 await answered(page,{cw:1024,ch:768,located});let v=await seen(page);covers(v,'a bridge that does not tell the game\'s size');holds(v,await textBox(page),'stretched');
 /* read in the window, then Magpie on: the game's own size is as it was, so the bridge does not read again */
 await shownAt(page,{x:0,y:0,w:1024,h:768,gw:1024,gh:768});await answered(page,{cw:1024,ch:768,located});
 await shownAt(page,{x:0,y:0,w:1280,h:720,gw:1024,gh:768});v=await seen(page);covers(v,'Magpie turned on');holds(v,await textBox(page),'Magpie turned on');
 await prefs(page,{coverFrameLook:'blend'});
 await page.evaluate(jp=>{const c=document.createElement('canvas');c.width=512;c.height=96;window.__megulitChinese.coverPlate({type:'coverPlate',cw:1024,ch:768,source:jp,inplace:{x:128,y:576,width:512,height:96,png:c.toDataURL('image/png').split(',')[1],rows:[{x:136,y:584,width:480,height:32}],size:30,pitch:32,color:[240,240,240],refine:'none',stage:1}});},JP);await settle(page);
 v=await seen(page);assert.deepEqual([v.look,v.box.left,v.box.top,v.box.width,v.box.height],['inplace',160,540,640,90],'the patch lies on the rows it erases '+JSON.stringify(v.box));
});

test('悬浮框 at a place kept from a 4:3 window: on the picture where the game leaves bars, on the whole window where the bridge sees none',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);await prefs(page,{coverFrame:true,coverFrameLook:'panel',coverFramePlace:'64,560,896,150,1024,768',coverFrameX:0.5});
 const sides=async()=>{const {box}=await seen(page);return [box.left,box.left+box.width];},near=(a,z,what)=>assert.ok(a.every((x,i)=>Math.abs(x-z[i])<=8),what+' '+JSON.stringify([a,z]));
 await answered(page,{located:null,bars:{x:160,y:0}});near(await sides(),[225,1065],'bars at the sides');
 await answered(page,{located:null,bars:{x:0,y:0}});near(await sides(),[86,1206],'the game fills its window');
 await answered(page,{located:null,bars:{x:200,y:0}});near(await sides(),[86,1206],'a scene dark at its sides changes nothing');
 /* stretched by Magpie, the game's own window still 4:3 */
 await shownAt(page,{x:0,y:0,w:1280,h:720,gw:1024,gh:768});near(await sides(),[86,1206],'Magpie');
});

test('悬浮框: the game switched to another size, the bridge is told the box for it, and what it read stays until it answers',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 await answered(page,{located:{x:60,y:520,width:1000,height:160,page:false,perLine:false,lines:[{x:80,y:540,width:800,height:32}]}});
 const before=await asked(page);assert.deepEqual([before.locate,before.cw,before.ch],[true,1280,720]);
 await shownAt(page,{x:0,y:0,w:960,h:540,gw:960,gh:540});const after=await asked(page),v=await seen(page);
 assert.deepEqual([after.locate,after.cw,after.ch],[true,960,540],'the box for the new size');
 assert.ok(v.visible&&Math.abs(v.box.top-390)<=2,'the frame stays on the game\'s box '+JSON.stringify(v.box));
});

test('悬浮框 in exclusive full screen: Alt+T says what to do in three languages, and nothing is switched',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);await prefs(page,{coverFrame:true,coverFrameLook:'panel'});await answered(page,{located:null});await openOnMask(page);
 const state=()=>page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [data-cover-frame-state]').textContent);
 const notice=new Function(fs.readFileSync(path.join(ROOT,'web/cover-exclusive-notice.js'),'utf8').replace(/export /g,'')+';return NOTICE;')();
 assert.equal(await state(),'');const before=await page.evaluate(()=>JSON.stringify(window.__megulitChinese.galPreferences()));
 await page.evaluate(()=>window.__megulitChinese.coverExclusive({type:'coverExclusive',on:true}));
 for(const [lang,says] of [['zh',/全屏.*Alt\+Enter/],['en',/full screen.*Alt\+Enter/],['ja',/フルスクリーン.*Alt\+Enter/]]){
  await page.evaluate(l=>{document.documentElement.lang=l;dispatchEvent(new CustomEvent('megulit-language-change'));},lang);assert.match(await state(),says);
  assert.equal(await state(),notice[lang],'the words the main window says');}
 assert.equal(await page.evaluate(()=>JSON.stringify(window.__megulitChinese.galPreferences())),before,'the user\'s way of showing the text stays');
 await page.evaluate(()=>window.__megulitChinese.coverExclusive({type:'coverExclusive',on:false}));assert.equal(await state(),'');
});

test('悬浮框 keys: the place is kept with the work, and anything that is not one reads as none',()=>{
 for(const dir of ['core','web/reader/modules']){const style=require(path.join(ROOT,dir,'game-style.js')),profile=require(path.join(ROOT,dir,'game-profile.js'));
  assert.equal(style.clean({}).coverFramePlace,'');assert.equal(style.clean({coverFramePlace:'115,504,1050,194,1280,720'}).coverFramePlace,'115,504,1050,194,1280,720');
  for(const bad of ['1,2,3','0,0,0,0,0,0','a,b,c,d,e,f',5,null])assert.equal(style.clean({coverFramePlace:bad}).coverFramePlace,'');
  assert.deepEqual(profile.pick({coverFramePlace:'115,504,1050,194,1280,720'},'embed'),{coverFramePlace:'115,504,1050,194,1280,720'});}
});

test('悬浮框 in exclusive full screen: the main window is told what the player uses, and says it once when the player is back',async()=>{
 const {Reader}=require('../services/reader.cjs'),sent=[];
 const say=coverFrame=>Reader.prototype.event.call(Object.assign(Object.create(Reader.prototype),{root:path.join(__dirname,'no-such-root'),gal:{preferences:{coverFrame},state:{},hooks:{}},immersion:null,emit:(e,d)=>sent.push([coverFrame,e,d?.frame]),logVisibility(){},runtime:{config:()=>({}),emit(){}}}),{type:'coverExclusive',on:true});
 try{say(true);}catch{}try{say(false);}catch{}
 assert.deepEqual(sent.filter(([,e])=>e==='cover-exclusive'),[[true,'cover-exclusive',true],[false,'cover-exclusive',false]]);
 const src=fs.readFileSync(path.join(ROOT,'web/cover-exclusive-notice.js'),'utf8').replace(/export /g,''),heard=[],waits=[],said=[];let focus=false;
 const doc={hasFocus:()=>focus},win={__TAURI_INTERNALS__:{transformCallback:f=>(heard.push(f),1)}};
 new Function('window','document','addEventListener','opts',src+';listenCoverExclusive(opts);')(win,doc,(_,f)=>waits.push(f),{invoke:async()=>{},toast:m=>said.push(m),locale:()=>'en'});
 heard[0]({});assert.deepEqual(said,[],'not while the game is in front');waits[0]();heard[0]({});waits.forEach(f=>f());
 assert.equal(said.length,1);assert.match(said[0],/Alt\+Enter/);
});

/* 2026-12-23 (装甲悪鬼村正（装甲恶鬼村正） live): the game's text stands in a column in the middle of the window, the engine told the place of
   every character and the reader drew them there, and the frame lay empty at the bottom, on the reader's text box: no box of the
   game's is known, and while the hide is asked for the bridge is not sent to look for one */
test('悬浮框 with the reader\'s line on the places the game gave: the frame lies under the line, not on the empty text box',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await page.evaluate(()=>window.__megulitChinese.galStatus({processAttached:true,hookProfile:'embed',hookCheckState:'checking',hookHide:true}));
 await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 const put=(x,y,step)=>page.evaluate(([text,x,y,step,c])=>{const b=window.__megulitChinese;b.textPlaceMode({on:true});
  b.textPlacePage({awake:true,armed:true,engineRows:true,client:[c.width,c.height],lines:[{id:'n2:1',text,vertical:true,rects:[...text].map((_,i)=>[x-Math.floor(i/14)*40,y+i%14*step,step,step])}]});},[JP,x,y,step,CLIENT]).then(()=>settle(page));
 await put(700,90,26);
 const state=()=>page.evaluate(()=>{const f=document.querySelector('.megulit-cover-frame'),r=f.getBoundingClientRect(),t=[...document.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')].map(e=>e.getBoundingClientRect());
  return {placed:document.body.classList.contains('megulit-placed'),shown:!f.hidden,frame:[r.left,r.top,r.right,r.bottom],text:[Math.min(...t.map(x=>x.left)),Math.min(...t.map(x=>x.top)),Math.max(...t.map(x=>x.right)),Math.max(...t.map(x=>x.bottom))],corner:parseFloat(getComputedStyle(f).borderTopLeftRadius)};});
 const v=await state();
 assert.deepEqual([v.placed,v.shown],[true,true],JSON.stringify(v));
 assert.ok(v.frame[0]<=v.text[0]&&v.frame[1]<=v.text[1]&&v.frame[2]>=v.text[2]&&v.frame[3]>=v.text[3],'the whole line is on the frame '+JSON.stringify(v));
 assert.ok(v.frame[2]-v.frame[0]<CLIENT.width*.4,'no wider than the column needs '+JSON.stringify(v));
 assert.ok(v.corner<=(v.frame[2]-v.frame[0])*.25+1,'a narrow frame is a rounded panel, not a pill '+JSON.stringify(v));
});

test('a line the game draws itself (a game being calibrated): nothing of the reader over it; the floating box, which covers it, still shows; the next hidden line is the reader\'s',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),host=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page));
 assert.equal((await seen(page)).lineVisible,true);
 await host({type:'hookStatus',hookGameDraws:true});
 assert.equal((await seen(page)).lineVisible,false,'the original alone');
 await profile(page,{coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130}});await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 let v=await seen(page);assert.deepEqual([v.visible,v.lineVisible],[true,true],'the box the user turned on covers the original');
 await prefs(page,{coverFrame:false});assert.equal((await seen(page)).lineVisible,false);
 await host({type:'hookStatus',hookGameDraws:false});
 assert.equal((await seen(page)).lineVisible,true);
});

test('an emulator\'s hidden line, laid out from the learned layout: on the height and in the rows of the game\'s own, its translation under it',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),send=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page)),EM=36,PITCH=40,X=40,Y=590;
 await profile(page,require('../core/profiles/index.cjs').profileFor({exe:'PPSSPPWindows64.exe'}).placement);await prefs(page,{x:20,y:76,width:60,height:24,sizeSource:''});
 await send({type:'textPlaceMode',on:true,game:'test'});
 const one='今なお、それは降り続け、僕の体を白く覆っていく。',two=['毎日学校に通い、授業を受け、友達とだべり、そして','帰りたくもない家に帰る。'];let n=80;
 for(const rows of [[one],two]){
  const text=rows.join(''),rects=rows.flatMap((r,k)=>[...r].map((_,i)=>[X+i*EM,Y+k*PITCH,EM,EM]));
  await send({hookSource:text,hookSequence:++n,hookSourceOrigin:'live',hookActive:true});await send({type:'hookStatus',hookGameDraws:false});
  await send({type:'textPlace',id:'layout:'+n,engine:'layout',text,client:[1280,720],rects});await page.evaluate(text=>window.__megulitChinese.deliverBackfill(text,'这一句的译文。','better',{source:'machine',target:'zh'}),text);await settle(page);
  const v=await page.evaluate(()=>{const w=document.querySelector('.megulit-hook-reader'),c=[...w.querySelectorAll('.sentence-text:not(.megulit-old-line) .char-token')].map(e=>e.getBoundingClientRect()).filter(r=>r.width),cn=w.querySelector('.megulit-cn-row').getBoundingClientRect();return {tops:[...new Set(c.map(r=>Math.round(r.top)))],mid:(c[0].top+c[0].bottom)/2,left:c[0].left,bottom:Math.max(...c.map(r=>r.bottom)),cn:[cn.top,cn.bottom]};});
  assert.equal(v.tops.length,rows.length,'as many rows as the game has '+JSON.stringify(v));assert.ok(Math.abs(v.left-X)<=2,JSON.stringify(v));
  if(rows.length===1)assert.ok(Math.abs(v.mid-(Y+EM/2))<=4,'on the game\'s own height '+JSON.stringify(v));
  assert.ok(v.cn[0]>=v.bottom-12&&v.cn[1]<=CLIENT.height+1,'the translation under the line, inside the game '+JSON.stringify(v));
 }
});

test('choices of an emulated game, one string with the game\'s own row breaks: every row stays by the game\'s row, where its bar shows which one is chosen',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),send=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page)),EM=36,PITCH=40,X=40,Y=590;
 await profile(page,require('../core/profiles/index.cjs').profileFor({exe:'PPSSPPWindows64.exe'}).placement);await prefs(page,{x:20,y:76,width:60,height:24,sizeSource:''});
 await send({type:'textPlaceMode',on:true,game:'test'});
 for(const [i,rows] of [['上書きで何か吹き込む','やめておく'],['部屋に戻る','外へ出る','誰かを待つ']].entries()){
  const text=rows.join('\n'),flat=rows.join(''),rects=rows.flatMap((r,k)=>[...r].map((_,i)=>[X+i*EM,Y+k*PITCH,EM,EM]));
  await send({hookSource:text,hookSequence:90+i,hookSourceOrigin:'live',hookActive:true});await send({type:'hookStatus',hookGameDraws:false});
  await send({type:'textPlace',id:'layout:'+(90+i),engine:'layout',listed:true,text:flat,client:[1280,720],rects});await page.evaluate(text=>window.__megulitChinese.deliverBackfill(text,'覆盖录一段\n还是算了','better',{source:'machine',target:'zh'}),text);await settle(page);
  const mids=await page.evaluate(()=>[...new Set([...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(e=>e.getBoundingClientRect()).filter(r=>r.width).map(r=>Math.round((r.top+r.bottom)/2)))]);
  assert.equal(mids.length,rows.length,JSON.stringify(mids));
  const nearest=mids.map(y=>rows.map((_,k)=>Math.abs(y-(Y+k*PITCH+EM/2))).reduce((b,d,k,a)=>d<a[b]?k:b,0));
  assert.deepEqual(nearest,rows.map((_,k)=>k),'each row nearest to its own '+JSON.stringify(mids));assert.ok(Math.abs(mids[0]-(Y+EM/2))<=5,JSON.stringify(mids));
 }
});

test('an emulator\'s line whose place is not known yet: the whole reader is painted away from the game\'s text, line by line; then it is on its place',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),send=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page));
 const at=()=>page.evaluate(()=>{const w=document.querySelector('.megulit-hook-reader'),r=w.getBoundingClientRect(),paint=q=>[...w.querySelectorAll(q)].some(e=>e.getBoundingClientRect().width&&e.checkVisibility({visibilityProperty:true,opacityProperty:true})&&getComputedStyle(e).webkitTextFillColor!=='rgba(0, 0, 0, 0)');
  const ink=[...w.querySelectorAll('.sentence-text:not(.megulit-old-line) .char-token,.megulit-cn-output')].map(e=>e.getBoundingClientRect()).filter(b=>b.width);
  return {jp:paint('.char-token'),cn:paint('.megulit-cn-output'),top:Math.min(...ink.map(b=>b.top)),bottom:Math.max(...ink.map(b=>b.bottom)),left:Math.min(...ink.map(b=>b.left)),right:Math.max(...ink.map(b=>b.right)),bg:getComputedStyle(w).backgroundColor,text:window.__megulitChinese.current};});
 await send({type:'textPlaceMode',on:true,game:'test'});
 for(const [side,readonly] of [['top',false],['bottom',false],['top',true]])for(const [i,jp] of ['昨日の豪雨が嘘のように晴れ渡り、','最初の尋問対象は、警備員だった。'].entries()){
  await page.evaluate(v=>document.body.classList.toggle('megulit-readonly-hook',v),readonly);
  await send({type:'hookStatus',hookGameDraws:true,hookGameLinePlaced:false,hookGameAside:side});
  await send({hookSource:jp,hookSequence:60+i,hookSourceOrigin:'live',hookActive:true});
  await send({type:'textPlace',visible:true,text:jp,hiding:true});
  await page.evaluate(jp=>window.__megulitChinese.deliverBackfill(jp,'第'+jp.length+'句的译文。','better',{source:'machine',target:'zh'}),jp);await settle(page);
  const v=await at(),say=side+readonly+i+JSON.stringify(v);
  assert.deepEqual([v.text,v.jp,v.cn],[jp,true,true],say);
  if(side==='top')assert.ok(v.top>=0&&v.bottom<CLIENT.height*.5,say);else assert.ok(v.top>CLIENT.height*.5&&v.bottom<=CLIENT.height,say);
  assert.ok(v.left>=0&&v.right<=CLIENT.width,say);assert.equal(v.bg,'rgba(0, 0, 0, 0)','no plate');
 }
 await page.evaluate(()=>document.body.classList.remove('megulit-readonly-hook'));
 const hidden='窓の外では雨が降り続いていた。';
 await send({hookSource:hidden,hookSequence:70,hookSourceOrigin:'live',hookActive:true});
 await send({type:'hookStatus',hookGameDraws:false,hookGameAside:''});
 await send({type:'textPlace',id:'layout:70',engine:'layout',text:hidden,client:[1280,720],rects:[...hidden].map((c,i)=>[80+i*24,447,24,24])});
 let v=await at();assert.ok(v.jp&&Math.abs(v.left-80)<=3&&v.top>430&&v.top<460,JSON.stringify(v));
 const next='時計の音だけが響いていた。';
 await send({hookSource:next,hookSequence:71,hookSourceOrigin:'live',hookActive:true});await send({type:'hookStatus',hookGameDraws:true,hookGameAside:'top'});
 v=await at();assert.ok(v.jp&&v.top>=0&&v.bottom<CLIENT.height*.5,'let through for a check: no character stays on the last place '+JSON.stringify(v));
 await send({type:'gameClosed'});assert.equal(await page.evaluate(()=>document.body.classList.contains('megulit-game-aside')),false);
});

test('a line nobody can place (a notice in the middle of the screen, before the first dialogue): the game keeps it, and no part of a translation is painted anywhere',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),host=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page)),jp='この物語はフィクションです。',zh='这个故事是虚构的。';
 await host({type:'hookStatus',hookGameDraws:true,hookTranslationApart:'top'});
 await host({hookSource:jp,hookSequence:31,hookSourceOrigin:'live',hookActive:true});
 await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[jp,zh]);await settle(page);
 const painted=()=>page.evaluate(zh=>[...document.querySelectorAll('body *')].filter(e=>e.textContent.trim()===zh&&e.checkVisibility({visibilityProperty:true,opacityProperty:true})&&e.getClientRects().length).map(e=>e.className),zh);
 assert.deepEqual(await painted(),[]);assert.equal((await seen(page)).lineVisible,false,'the original is the game\'s alone');
 await host({type:'hookStatus',hookGameDraws:false,hookTranslationApart:''});assert.ok((await painted()).length>0,'with a place: the translation is there');
});

test('a game that was given up on (no line can be placed): the player reads once, over the game, that the game keeps its text and where to tell us; nothing is turned on',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),host=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page));
 const notice=()=>page.evaluate(()=>{const all=[...document.querySelectorAll('.megulit-hook-notice')].filter(e=>e.checkVisibility({visibilityProperty:true,opacityProperty:true})),r=all[0]?.getBoundingClientRect();
  return {count:all.length,text:all[0]?.textContent||'',top:r?.top,bottom:r?.bottom,left:r?.left,right:r?.right,clicks:all[0]&&getComputedStyle(all[0]).pointerEvents};});
 /* what the core sends, from the learner that gives up */
 const {LayoutLearn,GIVE_UP}=require('../core/layout-learn.cjs'),core=fs.readFileSync(path.join(__dirname,'../core/hook-native.cjs'),'utf8'),hints=[];
 const learn=new LayoutLearn({hint:code=>hints.push(code)});for(let i=0;i<GIVE_UP;i++)learn.missed('no rows',{text:'一二三四五六七八'});assert.deepEqual(hints,['layoutOff']);
 const sent=[];new Function('code',core.match(/hint:code=>(\{const text=.*?hookNoticeAt:this\.now\(\)\}\);\})/)[1]).call({notify:m=>sent.push(m),now:()=>1},hints[0]);assert.equal(sent.length,1);
 for(let i=0;i<3;i++){await host({type:'hookStatus',hookGameDraws:true});await host({type:'hook',hookSource:'まだ学習中の台詞です。'+i,hookSequence:40+i,hookSourceOrigin:'live',hookActive:true});assert.equal((await notice()).count,0,'learning: nothing said');}
 await host({type:'hook',...sent[0]});let n=await notice();
 assert.equal(n.count,1,'seen while the game draws its own lines');assert.match(n.text,/原文照常显示.*点这里反馈/);assert.doesNotMatch(n.text,/悬浮框/);assert.equal(n.clicks,'none');
 assert.ok(n.top>=0&&n.bottom<CLIENT.height*.6&&n.left>=0&&n.right<=CLIENT.width,'off the dialogue: '+JSON.stringify(n));
 await host({type:'hook',hookSource:'次の台詞です。',hookSequence:50,hookSourceOrigin:'live',hookActive:true});assert.equal((await notice()).count,1,'the next line does not take it away');
 for(const [lang,word] of [['en',/at the top of the main window/],['ja',/メイン画面上部/]]){await page.evaluate(l=>window.__megulitI18n.set(l),lang);await settle(page);assert.match((await notice()).text,word,lang);}
 assert.equal(await page.evaluate(()=>window.__megulitChinese.galPreferences().coverFrame===true||document.body.classList.contains('megulit-cover-frame-on')),false,'nothing is turned on');
 await page.waitForFunction(()=>!document.querySelector('.megulit-hook-notice'),null,{timeout:20000});
});

test('no line of the game was read: the player reads what to do over the game; the first line takes the notice away',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),host=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page)),{TEXT}=require('../core/first-line-watch.cjs');
 const notice=()=>page.evaluate(()=>[...document.querySelectorAll('.megulit-hook-notice')].filter(e=>e.checkVisibility({visibilityProperty:true,opacityProperty:true})).map(e=>e.textContent).join('|'));
 await host({type:'hook',hookNotice:TEXT,hookNoticeFor:'noLine',hookNoticeAt:1});assert.equal(await notice(),TEXT);
 for(const [lang,word] of [['en',/Retry memory reading/],['ja',/メモリ読み取りを再試行/]]){await page.evaluate(l=>window.__megulitI18n.set(l),lang);await settle(page);assert.match(await notice(),word,lang);}
 await host({type:'hook',hookSource:'ようやく読めた台詞です。',hookSequence:3,hookSourceOrigin:'live',hookActive:true});assert.equal(await notice(),'');
});

test('the notices about the game\'s text: over the game\'s own picture, off the reader\'s text and off other notices, and a click or the wheel on them is the game\'s',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),host=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page)),{TEXT}=require('../core/first-line-watch.cjs');
 const look=()=>page.evaluate(()=>{const box=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round);},own=document.querySelector('.megulit-hook-notice[data-for]'),o=box(own),x=(o[0]+o[2])/2,y=(o[1]+o[3])/2;
  window.__sent.length=0;window.__megulitHitRegionsRefresh?.(true);window.__megulitResolveWheel(1,x,y);
  return new Promise(r=>setTimeout(r,300)).then(()=>{const on=(window.__sent.filter(m=>m.type==='galHitRegions').at(-1)?.regions||[]).filter(g=>g.x<=x&&g.x+g.width>=x&&g.y<=y&&g.y+g.height>=y);
   return {own:o,others:[...document.querySelectorAll('.megulit-shared-notice,.megulit-chinese-notice')].map(box),text:[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token,.megulit-hook-reader .megulit-cn-output')].filter(e=>e.checkVisibility({visibilityProperty:true})).map(box).filter(b=>b[2]>b[0]),
    painted:on.length>0,eats:on.filter(g=>!g.pass),game:on.every(g=>g.pass===true&&g.toGame===true),wheel:window.__sent.find(m=>m.type==='galWheelDecision')};});});
 const meet=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1],inside=(a,g)=>a[0]>=g[0]&&a[1]>=g[1]&&a[2]<=g[2]&&a[3]<=g[3];
 for(const [name,game] of [['full screen',[0,0,1280,720]],['a window in the corner',[620,300,1260,660]]])for(const side of ['','top','bottom'])for(const about of ['layout','noLine']){
  await page.evaluate(([c,g])=>window.__megulitChinese.galLayout({readerX:g[0]+10,readerY:g[1]+(g[3]-g[1])*.72,readerWidth:g[2]-g[0]-20,readerHeight:(g[3]-g[1])*.26,clientX:g[0],clientY:g[1],clientWidth:g[2]-g[0],clientHeight:g[3]-g[1]}),[CLIENT,game]);
  await host({type:'hookStatus',hookGameDraws:!!side,hookGameLinePlaced:false,hookGameAside:side});
  await host({type:'hook',hookNotice:TEXT,hookNoticeFor:about,hookNoticeAt:1,sharedAdaptation:Math.random()+1});
  const v=await look(),say=[name,side,about,JSON.stringify(v)].join(' ');
  assert.ok(v.text.length&&v.others.length===1,say);assert.ok(v.painted&&v.game,'a click goes through '+say);assert.equal(v.wheel.panel||v.wheel.panelUp,false,'the wheel too '+say);
  assert.ok(inside(v.own,game),'on the picture '+say);assert.ok(!v.others.some(o=>meet(o,v.own)),'apart '+say);
  if(side)assert.ok(!v.text.some(b=>meet(b,v.own)),'off the line '+say);
 }
});

test('the reader beside a game\'s text goes when the player shows nothing, in the game\'s own LOG, and for a line that is not readable',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),host=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page));
 const painted=()=>page.evaluate(()=>[...document.querySelectorAll('.megulit-hook-reader .char-token,.megulit-hook-reader .megulit-cn-output')].some(e=>e.getBoundingClientRect().width&&e.checkVisibility({visibilityProperty:true,opacityProperty:true})));
 await host({type:'textPlaceMode',on:true,game:'test'});await host({type:'hookStatus',hookGameDraws:true,hookGameAside:'top'});await host({type:'textPlace',visible:true,text:JP,hiding:true});assert.equal(await painted(),true);
 for(const [what,on,off] of [['LOG',{hookNativeLog:true},{hookNativeLog:false}],['unreadable',{hookLineUnreadable:true},{hookLineUnreadable:false}],['cover off',{coverEnabled:false},{coverEnabled:true}]]){
  await host({type:'hook',...on});assert.equal(await painted(),false,what);await host({type:'hook',...off});assert.equal(await painted(),true,what+' over');}
 await prefs(page,{display:'none'});assert.equal(await painted(),false,'nothing shown');await prefs(page,{display:'bilingual'});assert.equal(await painted(),true);
});

test('a calibrated game, line by line as the core sends it: while the game draws a line nothing of ours is seen, the translation neither; the first hidden line stands on its place',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),send=m=>page.evaluate(m=>window.__host(m),m).then(()=>settle(page)),cn=(jp,zh)=>page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[jp,zh]).then(()=>settle(page));
 await prefs(page,{x:20,y:76,width:60,height:24});
 const at=()=>page.evaluate(()=>{const show=q=>{const e=[...document.querySelectorAll('.megulit-hook-reader '+q)].find(n=>n.getBoundingClientRect().width);return !!e&&e.checkVisibility({visibilityProperty:true,opacityProperty:true});},r=[...document.querySelectorAll('.megulit-hook-reader .char-token')].find(n=>n.getBoundingClientRect().width)?.getBoundingClientRect();
  return {jp:show('.char-token'),cn:show('.megulit-cn-output'),x:r&&Math.round(r.x),y:r&&Math.round(r.y),cls:document.body.className,win:document.querySelector('.megulit-hook-reader').getAttribute('style')};});
 const drawn='昨日の豪雨が嘘のように晴れ渡り、',hidden='最初の尋問対象は、警備員だった。';
 await send({type:'textPlaceMode',on:true,game:'test'});
 await send({type:'hookStatus',hookGameDraws:true});
 await send({hookSource:drawn,hookSequence:21,hookSourceOrigin:'live',hookActive:true});
 await send({type:'textPlace',visible:true,text:drawn,hiding:true});await cn(drawn,'昨天的暴雨像假的一样放晴了，');
 let v=await at();assert.deepEqual([v.jp,v.cn],[false,false],'the original alone');
 await send({hookSource:hidden,hookSequence:22,hookSourceOrigin:'live',hookActive:true});
 await send({type:'hookStatus',hookGameDraws:false});
 await send({type:'textPlace',id:'layout:22',engine:'layout',text:hidden,client:[1280,720],rects:[...hidden].map((c,i)=>[80+i*24,447,24,24])});await cn(hidden,'第一个讯问的对象是警卫。');
 v=await at();assert.equal(v.jp,true);assert.ok(Math.abs(v.x-80)<=2&&Math.abs(v.y-447)<=8,JSON.stringify(v));
 /* a paragraph that opens with a blank: the blank is not drawn, and the line stood in the reader's own box (its first character had no width) */
 const indented='　彼を含む十数名の警備員は、映像を見返していた。';
 await send({hookSource:indented,hookSequence:23,hookSourceOrigin:'live',hookActive:true});
 await send({type:'textPlace',id:'layout:23',engine:'layout',text:indented,client:[1280,720],rects:[...indented].map((c,i)=>[80+i*24,447,24,24])});await cn(indented,'包括他在内的十几名警卫反复查看了录像。');
 v=await at();assert.equal(v.jp,true);assert.ok(Math.abs(v.x-80)<=2&&Math.abs(v.y-447)<=8,JSON.stringify(v));
 /* a line whose rows are only guessed (approx) still starts there. Left unplaced, it was taken for a broken copy of the line before and hidden: nobody showed it */
 const long='監視カメラの映像を見る限り、男性患者はそのまま船着場までぼんやりと見守り続けていたのだという。';
 await send({hookSource:long,hookSequence:24,hookSourceOrigin:'live',hookActive:true});
 await send({type:'textPlace',id:'layout:24',engine:'layout',approx:true,text:long,client:[1280,720],rects:[...long].map((c,i)=>[80+i%26*24,447+32*Math.floor(i/26),24,24])});await cn(long,'从监控录像来看。');
 v=await at();assert.equal(v.jp,true);assert.ok(Math.abs(v.x-80)<=2&&Math.abs(v.y-447)<=8,JSON.stringify(v));
});

/* 2026-12-23 live test (沙耶の唄 (沙耶之歌), a full page of text the reader lays on the engine's own places, the game's hidden): the frame
   lay empty over the reader's default box while the text was elsewhere, a click on its glass did not reach the game, and after full
   screen and back it lay over the wrong corner. */
async function placedPage(t){
 const page=await reader(t);
 const show=(text,rows,client,more={})=>page.evaluate(([text,rows,client,more,seq])=>{const b=window.__megulitChinese;
  b.galLayout({readerX:client.left,readerY:client.top,readerWidth:client.width,readerHeight:client.height,clientX:client.left,clientY:client.top,clientWidth:client.width,clientHeight:client.height});
  b.textPlaceAnchor?.(false);b.textPlaceMode({on:true});
  const lay=(text,row)=>[...text].map((c,i)=>[60+(i%30)*22,66+(row+Math.floor(i/30))*36,22,24]);
  const lines=rows.map(([text,row],i)=>({id:i+1,text,rects:lay(text,row)}));
  if(b.current!==text)b.galStatus({hookActive:true,dialogVisible:true,hookSequence:seq,hookSourceOrigin:'live',hookSource:text});
  b.textPlacePage({awake:true,armed:true,client:[800,600],lines,...more});},[text,rows,client,more,++placedPage.n]).then(()=>page.waitForFunction(t=>window.__megulitChinese.current===t,text)).then(()=>page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[text,'目送马车远去。'])).then(()=>settle(page)).then(()=>settle(page));
 const text=()=>page.evaluate(()=>{const r=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(e=>e.getBoundingClientRect());
  return {left:Math.min(...r.map(x=>x.left)),top:Math.min(...r.map(x=>x.top)),right:Math.max(...r.map(x=>x.right)),bottom:Math.max(...r.map(x=>x.bottom))};});
 return {page,show,text};
}
placedPage.n=50;
const around=(h,r)=>h.left<=r.left+1&&h.top<=r.top+1&&h.right>=r.right-1&&h.bottom>=r.bottom-1;
test('悬浮框 on a page laid on the engine\'s places: the frame is about the text, says it follows it, its glass passes a click on, and it keeps its place through full screen and back',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const {page,show,text}=await placedPage(t),windowed={left:300,top:80,width:800,height:600},full={left:0,top:0,width:800,height:600};
 const one=JP.slice(0,14),two=JP.slice(14);
 await show(one,[[one,0]],windowed);
 await prefs(page,{coverFrame:true,coverFrameLook:'panel'});
 let v=await seen(page),at1=await text();
 assert.equal(v.visible,true,'shown '+JSON.stringify(v.rect));assert.ok(around(v.hit,at1),'about the text '+JSON.stringify([v.hit,at1]));
 assert.ok(v.hit.bottom<windowed.top+300,'not over the picture below it '+JSON.stringify(v.hit));
 const a=await asked(page);assert.ok(!a||a.locate!==true,'the bridge is not asked to find a box from hidden text');
 const free={x:v.hit.right-6,y:(v.hit.top+v.hit.bottom)/2};
 assert.ok(v.regions.some(r=>r.pass&&r.toGame&&at(r,free.x,free.y)),'a click on the glass beside the text goes to the game '+JSON.stringify(v.regions));
 await show(two,[[one,0],[two,3]],windowed);
 const page2=await seen(page);assert.ok(around(page2.hit,at1)&&around(page2.hit,await text()),'the next line of the page: one frame about both '+JSON.stringify(page2.hit));
 /* the line on its way to the next place is drawn by the game for a moment: the frame stays */
 await page.evaluate(()=>window.__megulitChinese.textPlacePage({awake:true,armed:true,client:[800,600],lines:[]}));await settle(page);
 assert.deepEqual((await seen(page)).hit,page2.hit,'no jump to a default box between two lines');
 await show(two,[[one,0],[two,3]],full);
 const wide=await seen(page);
 assert.deepEqual([wide.hit.left,wide.hit.top,wide.hit.right,wide.hit.bottom].map(Math.round),[page2.hit.left-300,page2.hit.top-80,page2.hit.right-300,page2.hit.bottom-80].map(Math.round),'full screen: the same frame on the game\'s new place');
 await show(two,[[one,0],[two,3]],windowed);
 const back=await seen(page);assert.deepEqual([back.hit.left,back.hit.top,back.hit.right,back.hit.bottom].map(Math.round),[page2.hit.left,page2.hit.top,page2.hit.right,page2.hit.bottom].map(Math.round),'and back');
 await openOnMask(page);
 const card=await page.evaluate(()=>{const c=document.querySelector('.megulit-cn-dialog[open] [data-cover-frame-card]');return {move:c.querySelector('[data-cover-move]').hidden,says:c.querySelector('[data-cover-frame-state]').textContent};});
 assert.equal(card.move,true,'no place to set where the text says it');assert.match(card.says,/悬浮框跟着字走/);
});
test('悬浮框 drag: a hover the system reports in the middle of it does not end it, and Alt+T closed ends it for good',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await profile(page,{coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130}});
 await prefs(page,{coverFrame:true,coverFrameLook:'panel'});await openOnMask(page);
 const start=await seen(page),from={x:start.hit.left+40,y:start.hit.bottom-16},left=()=>page.evaluate(()=>document.querySelector('.megulit-cover-frame').getBoundingClientRect().left);
 const mouse=(type,dx,buttons)=>page.c.send('Input.dispatchMouseEvent',{type,x:from.x+dx,y:from.y,button:type==='mouseMoved'&&!buttons?'none':'left',buttons,clickCount:type==='mouseMoved'?0:1});
 await mouse('mouseMoved',0,0);await mouse('mousePressed',0,1);await mouse('mouseMoved',20,1);
 /* the bridge relays the press; the system's own hover, no button down, comes in between and the page loses the pointer's capture */
 await page.evaluate(({x,y})=>{const n=document.elementFromPoint(x,y);for(const type of ['lostpointercapture','pointermove'])n.dispatchEvent(new PointerEvent(type,{pointerId:1,bubbles:true,clientX:x,clientY:y,buttons:0}));},{x:from.x+20,y:from.y});
 await mouse('mouseMoved',80,1);await settle(page);
 assert.ok(await left()-start.box.left>60,'the frame still follows '+await left());
 await page.evaluate(()=>window.__megulitChinese.toggleGalMenu());await settle(page);
 const closed=await left();await mouse('mouseMoved',140,1);await settle(page);
 assert.ok(Math.abs(await left()-closed)<=1,'closed: nothing goes on moving it');
 await mouse('mouseReleased',140,0);
});

/* 2026-12-24 live test (WHITE ALBUM2 (白色相簿2)): a row the game breaks itself is not wrapped by the reader and ran out of the frame's side */
test('悬浮框 where nothing tells the box: a line wider than the frame lies in it from end to end',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await page.evaluate(css=>{document.head.append(Object.assign(document.createElement('style'),{textContent:css}));},'body.megulit-gal-bound .megulit-hook-reader .sentence-text{white-space:pre!important;width:max-content!important;max-width:none!important}');
 await page.evaluate(()=>window.__megulitChinese.galStatus({processAttached:true,hookProfile:'embed',hookCheckState:'checking',hookHide:true}));
 await prefs(page,{coverFrame:true,coverFrameLook:'panel',x:10,width:30});
 await page.evaluate(c=>window.__megulitChinese.galLayout({readerX:c.width*.1,readerY:c.height*.7,readerWidth:c.width*.3,readerHeight:c.height*.27,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height}),CLIENT);
 await settle(page);await settle(page);
 const v=await seen(page),line=await textBox(page);
 assert.ok(line.right>1280*.4+20,'the line runs past the set width '+JSON.stringify(line));
 assert.ok(v.box.left<=line.left&&v.box.left+v.box.width>=line.right&&v.visible,"the frame holds it "+JSON.stringify([v.box,line]));
});

/* 2026-12-24 live test (装甲悪鬼村正 (装甲恶鬼村正)): the readings of the first column stood on the frame's edge, and after a page of narration
   the frame of a spoken line lay over the name plate the columns begin under */
test('悬浮框 on vertical text: the readings beside the first column lie in the frame, and a line under a name plate leaves the plate free',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const {page,show}=await placedPage(t),game={left:300,top:80,width:800,height:600};
 const columns=(text,top,id)=>({lines:[{id,text,vertical:true,rects:[...text].map((c,i)=>[560-Math.floor(i/18)*30,top+(i%18)*20,20,20])}]});
 await show(JP,[],game,columns(JP,60,1));
 await prefs(page,{coverFrame:true,coverFrameLook:'panel',furigana:true});
 const read=()=>page.evaluate(()=>{const r=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(e=>e.getBoundingClientRect());return {right:Math.max(...r.map(x=>x.right)),top:Math.min(...r.map(x=>x.top)),em:r[0].width,vertical:!!document.querySelector('.megulit-hook-reader .megulit-vertical')};});
 let v=await seen(page),l=await read();
 assert.equal(l.vertical,true);assert.equal(v.visible,true);
 assert.ok(v.hit.right-l.right>=l.em*.7,'room for a reading beside the first column '+JSON.stringify([v.hit,l]));
 const spoken='「'+JP.slice(0,12)+'」';
 await show(spoken,[],game,columns(spoken,160,2));
 v=await seen(page);l=await read();
 assert.ok(v.hit.top>=game.top+160-l.em*1.5&&v.hit.top<=l.top,'the frame begins at the columns, not at the page before '+JSON.stringify([v.hit,l]));
});
