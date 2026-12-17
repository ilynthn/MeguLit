/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
const {legacyNamespace:prior}=require('../web/legacy-data.js');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-11-27 新手引导: the in-game tour shows at the first five game launches and never again, stops at once when skipped or finished,
   lights a real element of the reader at every step, names hotkeys through MeguLitHotkeys.label, and can be opened again
   from the main window's top bar (教程) and from the Alt+T menu.
   2026-12-05 (QQ: MeguLit's text sat on the game's own lines in WHITE ALBUM2 and the user did not know 校准当前句; owner: 「好多人不知道怎么调
   文本样式和那个译文根据窗口边缘自适应大小的开关」, 「每个关键操作单独一步并让用户亲手点一下」): the tour has a step for 校准当前句, 拖动文本框, the size
   slider, 译文放不下时自动缩小, the colour / spacing sub-tabs, the option font, furigana and translation, word lookup and drag selection, each done
   by hand on the real control; the illustrated tutorial has chapters for the bookshelf and for the user's own libraries and storage. The real reader page and the real main window (with the
   real local service on a temporary root) run in headless Edge; ui-state.json is the only memory between launches, as in
   the app, because every reader page starts with an empty localStorage here. Skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {startEdge,startService,startWeb,listenWeb}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json','.webp':'image/webp','.png':'image/png'};

/* The reader page with a stand-in for the desktop host: ui_state / preserve_ui read and write a ui-state.json on disk
   (the same file the service keeps), everything else answers empty. new_game_tip is off so the per-work tip stays out of the way. */
function readerServer(uiFile){
 const STUB=`<script>try{localStorage.clear();}catch{}window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(r.action==='ui_state')return await fetch('/__ui').then(x=>x.json());
  if(r.action==='preserve_ui'){await fetch('/__ui',{method:'POST',body:JSON.stringify(r.values||{})});return {};}
  if(r.action==='reader_bootstrap')return {engines:[],native:{new_game_tip:false}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
 const server=http.createServer(async(req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname);
  if(rel==='/__ui'){if(req.method==='POST'){let body='';for await(const c of req)body+=c;fs.writeFileSync(uiFile,body);res.writeHead(200);return res.end('{}');}
   res.writeHead(200,{'content-type':'application/json'});return res.end(fs.existsSync(uiFile)?fs.readFileSync(uiFile):'{}');}
  const file=path.join(WEB,rel);
  if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
  let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
  res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return listenWeb(server);
}
test('the reader tour page remains reachable after Chromium-restricted port assignments',async t=>{
 const address=http.Server.prototype.address,assigned=[6000,6669];
 t.mock.method(http.Server.prototype,'address',function(){
  const actual=address.call(this);
  return assigned.length?{...actual,port:assigned.shift()}:actual;
 });
 const server=await readerServer();
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const {port}=server.address();
 assert.ok(port!==6000&&port!==6669,'browser-restricted port: '+port);
 const response=await fetch('http://127.0.0.1:'+port+'/reader/index.html');
 assert.equal(response.status,200);
 assert.match(await response.text(),/window\.__TAURI_INTERNALS__/);
});

async function withReader(fn){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-tour-')),uiFile=path.join(temp,'ui-state.json');let server,cdp;
 try{server=await readerServer(uiFile);cdp=await startEdge(path.join(temp,'edge'));
  const url=`http://127.0.0.1:${server.address().port}/reader/index.html`;
  /* one game launch: a fresh reader page (empty localStorage), bound, a line on screen, then the status that names the launch */
  const launch=async(identity,{before=''}={})=>{await openAppPage(cdp, 'reader', url);
   await cdp.evaluate(`(()=>{window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');/* no real game here: keep the page bound */setInterval(()=>document.body.classList.add('megulit-gal-bound'),50);
    const line=document.querySelector('.sentence-window .sentence-text');line.innerHTML='<span class="char-token">今日は</span><span class="char-token">、いい</span><span class="char-token">天気ですね。</span>';
    setTimeout(()=>dispatchEvent(new CustomEvent('megulit-region-applied',{detail:{surfaceWidth:innerWidth*devicePixelRatio,surfaceHeight:innerHeight*devicePixelRatio}})),0);${before}
    window.__megulitChinese.localLookup=async(kind,args)=>kind==='lookup_at_position'?{start:args.position,end:args.position+2,entries:[]}:{entries:[]};
    const s={gameStyleState:'profile',gameStyleKey:'a'.repeat(64),gameStyleIdentity:${JSON.stringify(identity)},gameStyleGameName:'Test'};
    window.__megulitChinese.gameStyleStatus(s);setTimeout(()=>window.__megulitChinese.gameStyleStatus(s),300);return 1;})()`);
   await sleep(2200);};
  const tour=()=>cdp.evaluate(`(()=>{const c=document.querySelector('.mg-tour-card');if(!c||!c.getClientRects().length)return null;
   return {step:c.dataset.step,title:c.querySelector('.mg-tour-title')?.textContent||'',body:c.querySelector('.mg-tour-body')?.textContent||'',
    img:c.querySelector('.mg-tour-shot img')?.getAttribute('src')||'',dots:c.querySelectorAll('.mg-tour-dots i').length,
    skip:document.querySelector('.mg-tour-skip')?.textContent||''};})()`);
  const saved=()=>{try{return JSON.parse(JSON.parse(fs.readFileSync(uiFile,'utf8'))['megulit-onboarding']||'null');}catch{return null;}};
  await fn({cdp,launch,tour,saved,uiFile});
 }finally{await cdp?.stop();server?.close();await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
}

test('the tour shows at the first five game launches, once per launch, and not at the sixth',{skip:!hasEdge&&'Edge not installed',timeout:240000},async()=>{
 await withReader(async({cdp,launch,tour,saved})=>{
  for(let n=1;n<=6;n++){
   await launch('pid'+n+'|2026-11-27T10:0'+n);
   const t=await tour();
   if(n<=5){assert.ok(t,'launch '+n+': the tour is on screen');assert.equal(t.step,'capsule','launch '+n+' starts at the first step');
    assert.equal(saved()?.shown,n,'launch '+n+' is counted once in ui-state.json although its status came twice');
    }
   else{assert.equal(t,null,'launch 6: no tour');assert.equal(saved()?.shown,5);}
  }
 });
});

test('a replacement game process resumes the current tutorial card',{skip:!hasEdge&&'Edge not installed',timeout:120000},async()=>{
 await withReader(async({cdp,launch,tour})=>{
  await launch('launcher|1');
  assert.equal((await tour())?.step,'capsule');
  await cdp.evaluate("window.__megulitChinese.toggleGalMenu()");
  await sleep(1000);
  assert.equal((await tour())?.step,'hotkey');
  await launch('game|2');
  assert.equal((await tour())?.step,'hotkey','the replacement process resumes at Alt+T');
  await cdp.evaluate("document.querySelector('.mg-tour-skip').click()");
  await sleep(600);
  await launch('game|3');
  assert.equal(await tour(),null);
 });
});

test('before any dialogue (title screen) the click-a-word and drag steps do not trap the tour',{skip:!hasEdge&&'Edge not installed',timeout:120000},async()=>{
 await withReader(async({cdp,launch,tour})=>{
  /* the two line steps come first here, and the line is empty as on a title screen */
  await launch('pid1|a',{before:`line.innerHTML='';const S=window.MeguLitOnboarding.STEPS,i=S.findIndex(x=>x.id==='lookup');S.unshift(...S.splice(i,2));`});
  const nextShown=()=>cdp.evaluate(`!document.querySelector('.mg-tour-next').hidden`);
  for(const id of ['lookup','select']){
   assert.equal((await tour())?.step,id);let shown=false;
   for(let k=0;k<30&&!shown;k++){await sleep(150);shown=await nextShown();}
   assert.equal(shown,true,id+': with no line to use, 下一步 appears instead of leaving 跳过教程 as the only way on');
   await cdp.evaluate(`document.querySelector('.mg-tour-next').click()`);await sleep(700);
  }
  assert.notEqual((await tour())?.step,'select','下一步 moved past the line steps');
 });
});

test('skip stops the tour at once and for good',{skip:!hasEdge&&'Edge not installed',timeout:120000},async()=>{
 await withReader(async({cdp,launch,tour,saved})=>{
  await launch('pid1|a');const t=await tour();assert.ok(t,'first launch shows the tour');assert.match(t.skip,/跳过教程/);
  await cdp.evaluate(`document.querySelector('.mg-tour-skip').click()`);await sleep(80);
  assert.equal(await tour(),null,'gone right after the click');
  assert.equal(await cdp.evaluate(`!!document.querySelector('.megulit-cn-dialog[open]')`),false,'the menu the tour did not open stays closed');
  await sleep(600);assert.equal(saved()?.stopped,true,'the choice is in ui-state.json');
  await launch('pid2|b');assert.equal(await tour(),null,'second launch: no tour after skipping');
 });
});

test('the spotlight: every step lights its real control and waits until the user has used it; what a step turned on is put back; nothing reaches the game',{skip:!hasEdge&&'Edge not installed',timeout:240000},async()=>{
 await withReader(async({cdp,launch,tour,saved})=>{
  await launch('pid1|a');
  const step=async()=>(await tour())?.step;
  /* the hole (the undimmed place) against the element it lights: the capsule reports its drawn shape, others their box */
  const hole=()=>cdp.evaluate(`(()=>{const h=document.querySelector('.mg-tour-hole');if(!h||h.hidden)return null;const sel=h.dataset.target;
   const box=x=>x.id==='mg-cap'?(c=>c&&{left:c.x,top:c.y,right:c.x+c.w,bottom:c.y+c.h,width:c.w,height:c.h})(window.__megulitCapsule.rect()):x.getBoundingClientRect();
   const el=[...document.querySelectorAll(sel)].find(x=>{const b=box(x);return b&&b.width>4&&b.height>4;});const r=h.getBoundingClientRect(),e=el&&box(el);
   const dim=getComputedStyle(h).boxShadow;
   return {sel,exists:!!el,r:{x:r.left,y:r.top,w:r.width,h:r.height},e:e&&{x:e.left,y:e.top,w:e.width,h:e.height},dims:/200vmax|\\d{3,}px/.test(dim),
    next:!document.querySelector('.mg-tour-next').hidden,wait:!document.querySelector('.mg-tour-wait').hidden};})()`);
  /* the hole moves with a short animation and the menu opens with one: wait until it has settled on its element */
  const settled=async name=>{let h;for(let k=0;k<20;k++){h=await hole();if(h&&h.exists&&h.e&&['x','y','w','h'].every(q=>Math.abs(h.r[q]-(h.e[q]+(q==='x'||q==='y'?-6:12)))<=2.5))return h;await sleep(150);}
   assert.fail(name+': the hole is not on its element '+JSON.stringify(h));};
  const click=async(x,y)=>{for(const type of ['mouseMoved','mousePressed','mouseReleased'])await cdp.send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',clickCount:1});await sleep(250);};
  const centre=h=>[h.r.x+h.r.w/2,h.r.y+h.r.h/2];
  const menuOpen=()=>cdp.evaluate(`!!document.querySelector('.megulit-cn-dialog[open]')`);
  const altT=async()=>{for(const type of ['keyDown','keyUp'])await cdp.send('Input.dispatchKeyEvent',{type,modifiers:1,key:'t',code:'KeyT',windowsVirtualKeyCode:84});await sleep(500);};
  const lookupOpen=()=>cdp.evaluate(`!!document.querySelector('.megulit-selection-card')`);
  const next=async()=>{await cdp.evaluate(`document.querySelector('.mg-tour-next').click()`);await sleep(700);};

  /* 1 capsule: a click step */
  assert.equal(await step(),'capsule');let h=await settled('capsule');
  assert.ok(h.dims,'the screen around the hole is dimmed');assert.equal(h.next,false,'no 下一步 before the capsule is clicked');assert.equal(h.wait,true,'the card says what to do');
  const line=await cdp.evaluate(`(()=>{const r=document.querySelector('.sentence-text .char-token').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];})()`);
  await click(...line);assert.equal(await lookupOpen(),false,'a click on the dimmed line looks nothing up');
  await click(60,60);assert.equal(await step(),'capsule','a click on the dim does not move on');assert.equal(await menuOpen(),false);
  await click(...centre(h));await sleep(700);
  assert.equal(await menuOpen(),true,'clicking the lit capsule opens the menu');assert.equal(await step(),'hotkey','and the tour moves on');

  /* 2 hotkey: only the real hotkey moves on; the lit capsule is not clickable here */
  h=await settled('hotkey');assert.equal(h.next,false);
  await click(...centre(h));assert.equal(await menuOpen(),true,'the lit place does not take clicks in the hotkey step');assert.equal(await step(),'hotkey');
  assert.match((await tour()).body,/Alt\+T/,'the hotkey named by MeguLitHotkeys');
  await cdp.evaluate(`(()=>{window.__realHotkeys=window.MeguLitHotkeys;window.MeguLitHotkeys={label:a=>({menu:'Ctrl+Q',cover:'Ctrl+W'})[a]||''};dispatchEvent(new Event('megulit-hotkeys-changed'));return 1;})()`);
  await sleep(200);const changed=await tour();assert.match(changed.body,/Ctrl\+Q[\s\S]*Ctrl\+W/,'a rebound hotkey shows at once');assert.doesNotMatch(changed.body,/Alt\+T|Alt\+H/,'no hotkey written into the words');
  await cdp.evaluate(`(()=>{window.MeguLitHotkeys=window.__realHotkeys;dispatchEvent(new Event('megulit-hotkeys-changed'));return 1;})()`);
  await altT();assert.equal(await menuOpen(),false,'Alt+T closes the menu');assert.equal(await step(),'hotkey','one press is not enough');
  await altT();assert.equal(await menuOpen(),true,'Alt+T opens it again');await sleep(500);assert.equal(await step(),'pages','the real hotkey moved the tour on');

  /* 3 pages: an explaining step, 下一步 moves on; 上一步 goes back to a done step without asking again */
  h=await settled('pages');assert.equal(h.next,true);
  await cdp.evaluate(`document.querySelector('.mg-tour-prev').click()`);await sleep(400);assert.equal(await step(),'hotkey');assert.equal((await hole()).next,true,'a step already done keeps 下一步');
  await next();assert.equal(await step(),'pages');
  await next();
  const menuTab=()=>cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open]').dataset.menuTab`);
  const has=sel=>cdp.evaluate(`!!document.querySelector(${JSON.stringify(sel)})`);

  /* 4 calibrate: 字没对上 → the 校准 page; only the lit tab takes the click */
  assert.equal(await step(),'calibrate');h=await settled('校准 tab');assert.match(h.sel,/data-menu-key="calibrate"/);assert.equal(h.next,false);
  assert.match((await tour()).title,/字没对上/,'the step says what the page is for');
  const other=await cdp.evaluate(`(()=>{const r=document.querySelector('.megulit-cn-dialog[open] [data-menu-key="voice"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];})()`);
  await click(...other);assert.notEqual(await menuTab(),'voice','a dimmed tab does not take the click');
  await click(...centre(h));assert.equal(await menuTab(),'calibrate','the lit tab took the click');await sleep(500);

  /* 5 校准当前句: the real button, clicked by the user; during a calibration capture the tour is not drawn and comes back after it */
  assert.equal(await step(),'sync','clicking 校准 moves on by itself');h=await settled('校准当前句');assert.match(h.sel,/data-game-style-sync/);assert.equal(h.next,false,'no 下一步 before 校准当前句 is clicked');
  assert.equal(await cdp.evaluate(`document.querySelector(${JSON.stringify(h.sel)}).textContent`),'校准当前句','the lit control is the real 校准当前句 button');
  await cdp.evaluate(`(()=>{window.__syncClicks=0;document.querySelector('.megulit-cn-dialog[open] [data-game-style-sync]').addEventListener('click',()=>window.__syncClicks++);return 1;})()`);
  await click(...centre(h));await sleep(300);assert.equal(await cdp.evaluate('window.__syncClicks'),1,'the click reached the button');
  h=await hole();assert.equal(h.next,true,'下一步 once it was clicked');
  await cdp.evaluate(`document.body.classList.add('megulit-style-probing')`);await sleep(400);
  assert.equal(await tour(),null,'the tour is not drawn while the calibration reads the screen');
  await cdp.evaluate(`document.body.classList.remove('megulit-style-probing')`);await sleep(400);
  assert.equal(await step(),'sync','and is back on the same step after it');
  await next();

  /* 6 拖动文本框: the button starts the drag frame, the light moves onto it and lets the pointer through; leaving the step confirms the position */
  assert.equal(await step(),'drag');h=await settled('拖动文本框');assert.match(h.sel,/data-gal-drag/);assert.equal(h.next,false);
  const dragging=()=>cdp.evaluate(`document.body.classList.contains('megulit-box-dragging')`);
  await click(...centre(h));await sleep(600);assert.equal(await dragging(),true,'clicking the lit button starts dragging the text box');
  h=await settled('drag frame');assert.match(h.sel,/megulit-subtitle-drag-guide/,'the light moved onto the frame over the line');assert.equal(h.next,true);
  assert.ok(await cdp.evaluate(`document.elementFromPoint(${line[0]},${line[1]})?.classList.contains('megulit-subtitle-drag-guide')`),'the frame under the light takes the pointer where the line is');
  await next();assert.equal(await dragging(),false,'下一步 confirms the position: the drag frame is gone');

  /* 7 文字 tab, 8 字号: the slider is moved with the mouse */
  assert.equal(await step(),'text');h=await settled('文字 tab');assert.match(h.sel,/data-menu-key="text"/);await click(...centre(h));assert.equal(await menuTab(),'text');await sleep(500);
  assert.equal(await step(),'size');h=await settled('字号');assert.match(h.sel,/galJapaneseSize/);assert.equal(h.next,false,'no 下一步 before the slider is moved');
  const size=()=>cdp.evaluate(`Number(document.querySelector('.megulit-cn-dialog[open] [name="galJapaneseSize"]').value)`);
  const slider=await cdp.evaluate(`(()=>{const r=document.querySelector('.megulit-cn-dialog[open] [name="galJapaneseSize"]').getBoundingClientRect();return [r.left,r.top+r.height/2,r.width];})()`),before=await size();
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:slider[0]+slider[2]*.5,y:slider[1]});
  await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x:slider[0]+slider[2]*.5,y:slider[1],button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=5;i++){await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:slider[0]+slider[2]*(.5+.06*i),y:slider[1],button:'left',buttons:1});await sleep(40);}
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:slider[0]+slider[2]*.8,y:slider[1],button:'left',clickCount:1});await sleep(500);
  assert.notEqual(await size(),before,'dragging in the light moved the real 日文字号 slider');assert.equal((await hole()).next,true);
  await next();

  /* 9 译文放不下时自动缩小: the switch is flipped by the user and put back when the step is left */
  assert.equal(await step(),'shrink');h=await settled('自动缩小');assert.match(h.sel,/galTranslationAutoShrink/);assert.equal(h.next,false);
  assert.match(await cdp.evaluate(`document.querySelector(${JSON.stringify(h.sel)}).textContent`),/译文放不下时自动缩小/,'the lit row is the real switch');
  const shrink=()=>cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] [name="galTranslationAutoShrink"]').checked`),was=await shrink();
  const sw=await cdp.evaluate(`(()=>{const r=document.querySelector('.megulit-cn-dialog[open] [name="galTranslationAutoShrink"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];})()`);
  await click(...sw);assert.equal(await shrink(),!was,'the click in the light flipped the switch');assert.equal((await hole()).next,true);
  await next();assert.equal(await shrink(),was,'leaving the step puts the switch back');

  /* 10 the sub-tabs: 颜色 is clicked, its pane shows and is lit */
  assert.equal(await step(),'styles');h=await settled('颜色 sub-tab');assert.match(h.sel,/data-ac-key="colours"/);assert.equal(h.next,false);
  await click(...centre(h));await sleep(500);
  assert.ok(await cdp.evaluate(`(()=>{const p=document.querySelector('.megulit-cn-dialog[open] [data-text-colours]');return !!p&&!p.classList.contains('megulit-ac-off')&&p.getBoundingClientRect().height>40;})()`),'the colour settings show');
  h=await settled('colour settings');assert.match(h.sel,/megulit-cm|mg-subtabs/);assert.equal(h.next,true);
  await next();

  /* 11 选项字体和配色, 12 选项注音, 13 选项译文: each is lit where it really is */
  assert.equal(await step(),'choice');h=await settled('选项与菜单');assert.match(h.sel,/data-ac-key="menu"/);assert.equal(h.next,false);
  await click(...centre(h));await sleep(500);
  h=await settled('选项字体');assert.match(h.sel,/data-megulit-choice-fields/);
  assert.ok(await has('.megulit-cn-dialog[open] [data-megulit-choice-fields] [name="galChoiceFont"]'),'选项字体 is inside the lit block');
  await next();
  assert.equal(await step(),'choiceRuby');assert.equal(await menuTab(),'text');
  h=await settled('选项注音');assert.match(h.sel,/choice-ruby/,'the light moved onto 选项注音');
  assert.equal(await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] [data-look-group="choice-ruby"] .megulit-look-title').textContent`),'选项注音');
  await next();
  assert.equal(await step(),'choiceCn');assert.equal(await menuTab(),'text');
  h=await settled('选项译文');assert.match(h.sel,/choice-cn/,'the light moved onto 选项译文');
  assert.equal(await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] [data-look-group="choice-cn"] .megulit-look-title').textContent`),'选项译文');
  await next();

  /* 14 lookup: a real click on a word of the lit line opens the card; 15 select: dragging across the line */
  assert.equal(await step(),'lookup');assert.equal(await menuOpen(),false,'the menu the tour opened is out of the way');h=await settled('line');assert.match(h.sel,/sentence-text/);assert.equal(h.next,false);
  await click(...line);await sleep(500);assert.equal(await lookupOpen(),true,'a click on a word in the light looks it up');
  h=await hole();assert.match(h.sel,/megulit-selection-card/,'the light moved onto the lookup card');assert.equal(h.next,true);
  await next();assert.equal(await lookupOpen(),false,'leaving the step closes the card');
  assert.equal(await step(),'select');h=await settled('line');assert.equal(h.next,false);
  /* headless Edge turns a mouse drag over text into a file-style drag (pointercancel), so the drag is given as pointer events on the characters
     that are under the light */
  assert.ok(await cdp.evaluate(`(()=>{const r=document.querySelector('.sentence-text .char-token').getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.classList.contains('char-token');})()`),'the line under the light takes the pointer');
  await cdp.evaluate(`(()=>{const ts=[...document.querySelectorAll('.sentence-text .char-token')],p=(type,t,buttons)=>{const r=t.getBoundingClientRect();t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,composed:true,pointerId:1,pointerType:'mouse',button:0,buttons,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));};
   p('pointerdown',ts[0],1);p('pointermove',ts[2],1);p('pointerup',ts[2],0);return 1;})()`);await sleep(700);
  assert.equal(await lookupOpen(),true,'dragging across the line opens the card for the selection');assert.equal((await hole()).next,true);
  await next();await sleep(300);

  /* 16 help */
  assert.equal(await step(),'help');h=await settled('help');assert.match(h.sel,/data-menu-key="calibrate"/);
  const t=await tour();assert.equal(t.dots,16,'a dot for each of the sixteen steps');assert.match(t.img,/assets\/onboarding\/help\.webp$/);
  assert.ok(await cdp.evaluate(`(async()=>{const i=document.querySelector('.mg-tour-shot img');if(!i.complete)await new Promise(r=>{i.onload=i.onerror=r;});return i.naturalWidth>300;})()`),'the picture loads');
  assert.ok(await cdp.evaluate(`(()=>{const c=document.querySelector('.mg-tour-card').getBoundingClientRect(),d=document.querySelector('.megulit-cn-dialog[open]').getBoundingClientRect();return c.left>=0&&c.top>=0&&c.right<=innerWidth&&c.bottom<=innerHeight&&(c.right<=d.left||c.left>=d.right);})()`),'the card is on screen and beside the menu');
  await next();
  assert.equal(await tour(),null,'开始玩 closes the tour');assert.equal(await menuOpen(),false,'and the menu opened during the tour');
  await sleep(600);assert.equal(saved()?.stopped,true,'a finished tour is stopped like a skipped one');
  await launch('pid2|b');assert.equal(await tour(),null,'second launch after finishing: no tour');

  /* Alt+T menu → 教程 opens it again, also after the five launches are used up */
  await cdp.evaluate(`(()=>{localStorage.setItem('megulit-onboarding',JSON.stringify({shown:5,stopped:true,seen:true}));window.__megulitChinese.toggleGalMenu();return 1;})()`);await sleep(1200);
  assert.ok(await cdp.evaluate(`!!document.querySelector('.megulit-cn-dialog[open] #mg-menu-tour')`),'the menu has a 教程 button');
  await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] #mg-menu-tour').click()`);await sleep(900);
  assert.equal(await step(),'capsule','教程 in the Alt+T menu starts the tour again');
  assert.equal((await hole()).next,true,'with the menu already open the capsule step is done');
 });
});

/* #1649 and the maintainer's run of 2026-12-03 (two displays: the tour card, 跳过教程 and the Alt+T menu sat where the user could not see them,
   the capsule took no click, the tour was stuck). While bound the layer spans the whole desktop, the bounding box of every monitor; the tour,
   the menu it opens and the per-work tip must stay on the game's monitor, and 跳过教程 must be on it, uncovered and clickable at every step.
   The page is the desktop here; the steps are walked with real mouse clicks and the real hotkey. */
function twoScreens(cdp){
 /* the card, the light and 跳过教程 slide to each step (left/top over .32 s, longer on a busy machine): measure once they have stopped,
    or a click aimed at 跳过教程 lands where it was mid-slide (the pulsing light loops forever and is not waited for) */
 const settled='Promise.all(document.getAnimations().filter(a=>a.playState==="running"&&a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>new Promise(r=>requestAnimationFrame(()=>r())))';
 const rects=()=>cdp.evaluate(`${settled}.then(()=>{const r=s=>{const e=document.querySelector(s);if(!e||!e.getClientRects().length)return null;const b=e.getBoundingClientRect();return {left:b.left,top:b.top,right:b.right,bottom:b.bottom};};
  return {card:r('.mg-tour-card'),skip:r('.mg-tour-skip'),next:r('.mg-tour-next'),prev:r('.mg-tour-prev'),hole:r('.mg-tour-hole:not([hidden])'),menu:r('.megulit-cn-dialog[open]'),tip:r('.megulit-first-run')};})`);
 const onScreen=(screen,name,b)=>{assert.ok(b,name+' is shown');assert.ok(b.left>=screen.left&&b.top>=screen.top&&b.right<=screen.right&&b.bottom<=screen.bottom,
  name+' lies on the game’s monitor '+JSON.stringify(screen)+', not '+JSON.stringify(b));};
 const click=async(screen,name,b)=>{onScreen(screen,name,b);const x=(b.left+b.right)/2,y=(b.top+b.bottom)/2;
  for(const type of ['mouseMoved','mousePressed','mouseReleased'])await cdp.send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',clickCount:1});await sleep(700);};
 /* 跳过教程 at this step: on the monitor, big enough, over nothing it should not cover (centred when the middle is free), and the topmost element at its centre */
 const skipOk=async(screen,label,{centre=false}={})=>{await sleep(450);const r=await rects(),s=r.skip;onScreen(screen,label+': 跳过教程',s);
  assert.ok(s.bottom-s.top>=38,label+': 跳过教程 is a large button ('+(s.bottom-s.top)+' px tall)');
  if(centre)assert.ok(Math.abs((s.left+s.right)/2-(screen.left+screen.right)/2)<=2,label+': 跳过教程 is centred on the monitor');
  if(r.card&&r.hole)assert.ok(r.card.right<=r.hole.left||r.card.left>=r.hole.right||r.card.bottom<=r.hole.top||r.card.top>=r.hole.bottom,label+': the card does not cover the lit place');
  for(const k of ['hole','card','menu'])if(r[k])assert.ok(s.right<=r[k].left||s.left>=r[k].right||s.bottom<=r[k].top||s.top>=r[k].bottom,label+': 跳过教程 does not cover the '+k);
  assert.ok(await cdp.evaluate(`(()=>{const b=document.querySelector('.mg-tour-skip').getBoundingClientRect();return document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest('.mg-tour-skip')!=null;})()`),label+': 跳过教程 takes the click');
  return r;};
 const altT=async()=>{for(const type of ['keyDown','keyUp'])await cdp.send('Input.dispatchKeyEvent',{type,modifiers:1,key:'t',code:'KeyT',windowsVirtualKeyCode:84});await sleep(500);};
 return {rects,onScreen,click,skipOk,altT};
}
test('two monitors (#1649): the tour, 跳过教程 at every step, the menu it opens and the first-run tip stay on the game’s monitor',{skip:!hasEdge&&'Edge not installed',timeout:240000},async()=>{
 /* the 1920x1080 page is the desktop: the game's monitor is its lower-left 1280x720 (taskbar from y 1040), the other monitor sits above-right */
 const SCREEN={left:0,top:360,right:1280,bottom:1040};
 const layout={clientX:160,clientY:400,clientWidth:960,clientHeight:540,magpie:false,readerX:256,readerY:800,readerWidth:768,readerHeight:120,workBottom:1040,
  workX:0,workY:360,workWidth:1280,workHeight:680,surfaceWidth:1920,surfaceHeight:1080};
 await withReader(async({cdp,launch,tour})=>{
  const {rects,onScreen,click,skipOk,altT}=twoScreens(cdp),step=async()=>(await tour())?.step;
  await launch('pid1|a',{before:`window.__megulitChinese.galLayout(${JSON.stringify(layout)});`});
  assert.equal(await step(),'capsule','the tour starts');
  let r=await skipOk(SCREEN,'capsule',{centre:true});onScreen(SCREEN,'the card',r.card);
  const capsule=await cdp.evaluate(`(c=>c&&{left:c.x,top:c.y,right:c.x+c.w,bottom:c.y+c.h})(window.__megulitCapsule.rect())`);
  await click(SCREEN,'the lit capsule',capsule);assert.equal(await step(),'hotkey','clicking the capsule moves the tour on');
  r=await skipOk(SCREEN,'hotkey');onScreen(SCREEN,'the Alt+T menu the tour opened',r.menu);onScreen(SCREEN,'the card beside the menu',r.card);
  await altT();await altT();await sleep(500);assert.equal(await step(),'pages');
  r=await skipOk(SCREEN,'pages');onScreen(SCREEN,'the card',r.card);await click(SCREEN,'下一步',r.next);assert.equal(await step(),'calibrate','下一步 is clickable');
  r=await skipOk(SCREEN,'calibrate');await click(SCREEN,'上一步',r.prev);assert.equal(await step(),'pages','上一步 is clickable');
  r=await rects();await click(SCREEN,'下一步',r.next);r=await skipOk(SCREEN,'calibrate');await click(SCREEN,'the lit 校准 tab',r.hole);assert.equal(await step(),'sync');
  r=await skipOk(SCREEN,'sync');await click(SCREEN,'the lit 校准当前句',r.hole);r=await skipOk(SCREEN,'sync done');await click(SCREEN,'下一步',r.next);assert.equal(await step(),'drag');
  /* the other steps: the light, the card and 跳过教程 stay on the game's monitor wherever the control is (the menu's scrolling page, the line) */
  const ids=require('../web/onboarding-steps.js').STEPS.map(s=>s.id);
  for(const id of ['drag','size','shrink','choice','choiceRuby','choiceCn','lookup','select']){await cdp.evaluate(`(()=>{window.__megulitTour.show(${ids.indexOf(id)},false);return 1;})()`);await sleep(1300);
   assert.equal(await step(),id);r=await skipOk(SCREEN,id);onScreen(SCREEN,id+': the card',r.card);onScreen(SCREEN,id+': the lit place',r.hole);}
  await cdp.evaluate(`(()=>{window.__megulitTour.show(${ids.indexOf('help')},false);return 1;})()`);await sleep(1300);
  r=await skipOk(SCREEN,'help');await click(SCREEN,'不再显示',r.skip);assert.equal(await tour(),null,'the corner button of the last step ends the tour');

  /* the per-work first-run tip (game-style-sync-ui.js), which the tour waits for, sits on the game’s monitor too */
  await cdp.evaluate(`(()=>{const d=document.createElement('div');d.className='megulit-first-run';d.innerHTML='<b>t</b><p>p</p><button type="button">ok</button>';document.body.append(d);return 1;})()`);
  await sleep(100);onScreen(SCREEN,'the first-run tip',(await rects()).tip);
 });
});
test('high display scaling (QQ 2026-12-10, 新手引导卡在第一步): at 1080p 175% and 1366x768 125% the card never covers the lit capsule, the capsule takes the click, 跳过教程 ends the tour',{skip:!hasEdge&&'Edge not installed',timeout:240000},async()=>{
 /* the screen in physical pixels, its scale, the taskbar and the game's client area (physical); the page is the screen in CSS px */
 for(const [label,W,H,dpr,taskbar,game] of [['1920x1080 at 175%',1920,1080,1.75,48,{x:320,y:180,w:1280,h:720}],['1366x768 at 125%',1366,768,1.25,40,{x:171,y:100,w:1024,h:576}]]){
  await withReader(async({cdp,launch,tour})=>{
   const {rects,onScreen,click,skipOk}=twoScreens(cdp),step=async()=>(await tour())?.step;
   const SCREEN={left:0,top:0,right:W/dpr,bottom:(H-taskbar)/dpr};
   const layout={clientX:game.x,clientY:game.y,clientWidth:game.w,clientHeight:game.h,magpie:false,readerX:game.x+100,readerY:game.y+game.h-160,readerWidth:game.w-200,readerHeight:120,
    workBottom:H-taskbar,workX:0,workY:0,workWidth:W,workHeight:H-taskbar,surfaceWidth:W,surfaceHeight:H};
   await cdp.send('Emulation.setDeviceMetricsOverride',{width:Math.round(W/dpr),height:Math.round(H/dpr),deviceScaleFactor:dpr,mobile:false});
   /* over a game the menu opens folded until the bridge confirms the window region (menu-layout.js, interaction.js); here the
      test confirms it when it wants, so the steps below see the menu folded and then unfolded every time */
   await launch('pid1|a',{before:`window.__megulitChinese.galLayout(${JSON.stringify(layout)});window.__megulitWaitForSurface=(node,ready)=>{window.__confirmRegion=ready;};`});
   assert.equal(await cdp.evaluate('devicePixelRatio'),dpr);
   assert.equal(await step(),'capsule',label+': the tour starts');
   /* skipOk: the card does not cover the lit place, 跳过教程 is on the screen and takes the click */
   const r=await skipOk(SCREEN,label);onScreen(SCREEN,label+': the card',r.card);onScreen(SCREEN,label+': the lit capsule',r.hole);
   const x=(r.hole.left+r.hole.right)/2,y=(r.hole.top+r.hole.bottom)/2;
   assert.equal(await cdp.evaluate(`!!document.elementFromPoint(${x},${y})?.closest('#mg-cap')`),true,label+': the capsule, not the card, is under the pointer at its middle');
   await click(SCREEN,label+': the lit capsule',r.hole);assert.equal(await step(),'hotkey',label+': clicking the capsule moves the tour on');
   /* CI 2026-12-13 (1080p at 175%): the tour placed 跳过教程 beside the folded menu, a 17 px strip; when the menu unfolded over it, it
      slid away, and a click aimed at it landed on the menu. It is placed beside the menu's open size from the start. */
   assert.equal(await cdp.evaluate(`!!document.querySelector('.megulit-cn-dialog[open]')?.dataset.surfacePending`),true,label+': the menu is still folded');
   const folded=await skipOk(SCREEN,label+' (menu folded)');
   await cdp.evaluate(`(()=>{window.__confirmRegion();return new Promise(done=>{const d=document.querySelector('.megulit-cn-dialog[open]'),look=()=>!d.dataset.surfacePending&&!d.classList.contains('megulit-menu-enter')&&!d.getAnimations().length?done(1):requestAnimationFrame(look);look();});})()`);
   await sleep(400);/* the tour places its card and 跳过教程 again every 120 ms */
   const unfolded=await skipOk(SCREEN,label+' (menu open)');
   assert.deepEqual(unfolded.skip,folded.skip,label+': 跳过教程 stays where it was when the menu unfolds');
   await click(SCREEN,label+': 跳过教程',unfolded.skip);assert.equal(await tour(),null,label+': 跳过教程 ends the tour');
  });
 }
});
test('a press relayed over the game lands where the page drew it: the page’s own devicePixelRatio turns it back into CSS px, also when the window scale says otherwise; reader-pointer.log says how long it waited',{skip:!hasEdge&&'Edge not installed',timeout:240000},async t=>{
 /* the pointer gate keeps a press on MeguLit's layer from the game and relays it (native/ReaderPointerGate.cs -> services/reader.cjs ->
    desktop/src/reader_pointer.rs -> DevTools, which takes CSS px). Here the page is at 175% while the desktop window says 100%
    (Windows and WebView2 disagreeing on the layer's monitor): dividing by the window scale put the click far from 跳过教程 */
 const {Reader}=require('../services/reader.cjs'),logSink=require('../core/log-sink.cjs');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-relay-'));fs.mkdirSync(path.join(root,'logs'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const emitted=[],service=Object.assign(Object.create(Reader.prototype),{root,active:()=>true,runtime:{emit:(event,data)=>emitted.push([event,data])}});
 const W=1920,H=1080,dpr=1.75,windowScale=1;
 await withReader(async({cdp,launch,tour})=>{
  const {rects}=twoScreens(cdp);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:Math.round(W/dpr),height:Math.round(H/dpr),deviceScaleFactor:dpr,mobile:false});
  await launch('pid1|a',{before:`window.__megulitChinese.galLayout(${JSON.stringify({clientX:320,clientY:180,clientWidth:1280,clientHeight:720,magpie:false,readerX:420,readerY:740,readerWidth:1080,readerHeight:120,workBottom:1032,workX:0,workY:0,workWidth:W,workHeight:1032,surfaceWidth:W,surfaceHeight:H})});`});
  assert.equal(await cdp.evaluate('devicePixelRatio'),dpr);
  /* the hit regions the page reports, as the service receives them */
  const regions=JSON.parse(await cdp.evaluate(`new Promise(done=>{const send=window.__megulitTranslateRequest;window.__megulitTranslateRequest=p=>{try{const m=JSON.parse(p);if(m.type==='galHitRegions'){window.__megulitTranslateRequest=send;done(p);}}catch{}return send?.(p);};window.__megulitHitRegionsRefresh(true);})`));
  assert.equal(regions.dpr,dpr,'the page sends its devicePixelRatio with its hit regions');
  await service.message(regions);
  const skip=(await rects()).skip,physical={x:Math.round((skip.left+skip.right)/2*dpr),y:Math.round((skip.top+skip.bottom)/2*dpr)};
  assert.ok(physical.x/windowScale>skip.right||physical.y/windowScale>skip.bottom,'the window scale alone would miss 跳过教程');
  for(const kind of ['mousePressed','mouseReleased'])service.event({type:'readerPointer',kind,...physical,button:0,buttons:kind==='mousePressed'?1:0,modifiers:0,sent:Date.now()-40});
  const relayed=emitted.filter(([event])=>event==='reader-pointer-input').map(([,data])=>data);
  assert.equal(relayed.length,2);
  for(const press of relayed){
   assert.ok(press.cssX>skip.left&&press.cssX<skip.right&&press.cssY>skip.top&&press.cssY<skip.bottom,'the relayed point is on 跳过教程: '+JSON.stringify(press));
   await cdp.send('Input.dispatchMouseEvent',{type:press.kind,x:press.cssX,y:press.cssY,button:'left',clickCount:1});}
  await sleep(500);assert.equal(await tour(),null,'the relayed click on 跳过教程 ends the tour');
 });
 await logSink.settled(path.join(root,'logs'));
 const lines=fs.readFileSync(path.join(root,'logs','reader-pointer.log'),'utf8').trim().split('\n').map(l=>JSON.parse(l));
 assert.deepEqual(lines.map(l=>l.kind),['mousePressed','mouseReleased']);
 for(const l of lines){assert.equal(l.type,'relay');assert.ok(l.waitMs>=40&&l.waitMs<5000,'waitMs: from the gate to the service');assert.ok(Number.isInteger(l.loopMaxMs),'loopMaxMs: the longest the service thread was held');assert.equal(l.ratio,dpr);
  assert.deepEqual(Object.keys(l).sort(),['at','button','kind','loopMaxMs','ratio','type','waitMs'],'numbers only, no path or text');}
});
test('the maintainer’s run (2026-12-03): with the menu opened before the tour and a second display on the right, everything stays on the game’s screen and the tour goes on',{skip:!hasEdge&&'Edge not installed',timeout:240000},async()=>{
 /* reader-pointer.log of that run: the layer was 4308x1667 (a 1920x1080 screen and a 2388x1667 display to its right); a click on the
    capsule opened the Alt+T menu before the tour began, so the capsule step was already done and waited for 下一步 */
 const SCREEN={left:0,top:0,right:1920,bottom:1032};
 const layout={clientX:192,clientY:150,clientWidth:1536,clientHeight:864,magpie:false,readerX:400,readerY:860,readerWidth:1100,readerHeight:120,workBottom:1032,
  workX:0,workY:0,workWidth:1920,workHeight:1032,surfaceWidth:4308,surfaceHeight:1667};
 await withReader(async({cdp,launch,tour})=>{
  const {rects,onScreen,click,skipOk}=twoScreens(cdp),step=async()=>(await tour())?.step;
  await launch('pid1|a',{before:'window.__megulitChinese.toggleGalMenu();'});
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:4308,height:1667,deviceScaleFactor:1,mobile:false});await sleep(300);
  await cdp.evaluate(`(()=>{window.__megulitChinese.galLayout(${JSON.stringify(layout)});return 1;})()`);await sleep(600);
  assert.deepEqual(await cdp.evaluate('[innerWidth,innerHeight]'),[4308,1667]);
  assert.equal(await step(),'capsule');
  let r=await skipOk(SCREEN,'capsule, menu already open');onScreen(SCREEN,'the Alt+T menu',r.menu);onScreen(SCREEN,'the card',r.card);
  await click(SCREEN,'下一步',r.next);assert.equal(await step(),'hotkey','下一步 is on the screen and moves the tour on');
  r=await skipOk(SCREEN,'hotkey');await click(SCREEN,'跳过教程',r.skip);assert.equal(await tour(),null,'跳过教程 is on the screen and ends the tour');
 });
});

test('the 教程 button in the Alt+T menu carries a red dot until the tour has been seen once',{skip:!hasEdge&&'Edge not installed',timeout:120000},async()=>{
 await withReader(async({cdp,launch,saved})=>{
  await launch('pid1|a',{before:"localStorage.setItem('megulit-onboarding',JSON.stringify({shown:5}));"});
  await cdp.evaluate(`(()=>{window.__megulitChinese.toggleGalMenu();return 1;})()`);await sleep(1200);
  const dot=()=>cdp.evaluate(`(()=>{const b=document.querySelector('.megulit-cn-dialog[open] #mg-menu-tour');if(!b)return null;const a=getComputedStyle(b.querySelector('span'),'::after');return {data:b.hasAttribute('data-new'),painted:a.content!=='none'&&parseFloat(a.width)>0,label:b.textContent.trim(),h:b.getBoundingClientRect().height,close:document.querySelector('.megulit-cn-dialog[open] .megulit-menu-close').getBoundingClientRect().height};})()`);
  let d=await dot();assert.ok(d,'教程 button');assert.equal(d.label,'教程');assert.ok(d.data&&d.painted,'red dot before the tour was ever seen');assert.ok(Math.abs(d.h-d.close)<=1,'the height of ×');
  await cdp.evaluate(`document.querySelector('#mg-menu-tour').click()`);await sleep(700);
  d=await dot();assert.equal(d.data,false,'the dot goes once the tour is on screen');await sleep(600);assert.equal(saved()?.seen,true,'remembered in ui-state.json');
 });
});

test('the top bar 教程 opens the tutorial center; 进游戏后带我走一遍 on an in-game topic asks the next game for the tour from that step; the bookshelf asks once whether to take its tour',{skip:!hasEdge&&'Edge not installed',timeout:240000},async()=>{
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-tour-main-'));fs.mkdirSync(path.join(root,'data'),{recursive:true});
 const uiFile=path.join(root,'data','ui-state.json');fs.writeFileSync(uiFile,JSON.stringify({'megulit-onboarding':JSON.stringify({shown:2,stopped:true,last:'pid0|x'})}));
 let service,web,cdp;
 /* 2026-12-18 (CI of #2562, #2533): the page sends 'asked' without waiting for it, and a busy service answered after the file was read
    (ENOENT). The file is read once the service has answered that save: it writes the file before it answers. */
 let askedSaved;const askedAnswer=new Promise(resolve=>askedSaved=resolve);
 try{service=startService(root);
  const call=service.call;service.call=(request,...rest)=>{const answer=call(request,...rest);
   if(request?.action==='tutorial_save'&&request.change?.op==='asked'&&request.change.id==='novel')answer.then(askedSaved,askedSaved);return answer;};
  web=await startWeb(service);cdp=await startEdge(path.join(root,'edge'));
  await openAppPage(cdp, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
  let ok=false;for(let i=0;i<120&&!ok;i++){await sleep(250);ok=await cdp.evaluate('!!document.querySelector("[data-top-guide]")').catch(()=>false);}
  assert.ok(ok,'main window with its top bar');await sleep(1500);
  await cdp.evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});document.querySelector('.tut-ask')?.remove();return 1;})()`);await sleep(300);
  await cdp.evaluate(`document.querySelector('[data-top-guide]').click()`);await sleep(900);
  const center=()=>cdp.evaluate(`(()=>{const c=document.querySelector('dialog[open] .tut-center');if(!c||!c.getClientRects().length)return null;
   const t=c.querySelector('[data-tut-topic]:not([hidden])');return {view:c.dataset.view,cards:[...c.querySelectorAll('.tut-card:not([hidden])')].map(x=>x.dataset.topic),progress:c.querySelector('[data-tut-progress]')?.textContent||'',
    title:t?.querySelector('h3')?.textContent||'',steps:t?t.querySelectorAll('[data-tut-step]').length:0,demo:t?t.querySelectorAll('.td-canvas .td-view *').length:0,
    game:t?.querySelector('[data-tut-game]')?.textContent||'',tour:!!t?.querySelector('[data-tut-start]')};})()`);
  let c=await center();assert.ok(c,'教程 in the top bar shows the tutorial center');assert.ok(c.cards.length>=30,'every topic is listed: '+c.cards.length);assert.match(c.progress,/已学会\s*0\s*\/\s*\d+/);
  await cdp.evaluate(`(()=>{const i=document.querySelector('dialog[open] [data-tut-search]');i.value='没有字';i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);await sleep(300);
  assert.equal((await center()).cards[0],'no-text','searching 没有字 finds 游戏里没有字 first');
  await cdp.evaluate(`(()=>{const i=document.querySelector('dialog[open] [data-tut-search]');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('dialog[open] .tut-card[data-topic="calibrate"]').click();return 1;})()`);await sleep(900);
  c=await center();assert.match(c.title,/校准/);assert.ok(c.steps>=4,'its steps are listed');assert.ok(c.demo>20,'the demo draws the game and the MeguLit panel, not an empty frame');
  assert.equal(c.game,'✦ 进游戏后带我走一遍','an in-game topic is walked through in the game');assert.equal(c.tour,false,'and not on the main window');
  await cdp.evaluate(`document.querySelector('dialog[open] [data-tut-game]').click()`);
  let state=null;for(let i=0;i<40&&!state?.replay;i++){await sleep(150);try{state=JSON.parse(JSON.parse(fs.readFileSync(uiFile,'utf8'))['megulit-onboarding']);}catch{}}
  assert.equal(state?.replay,true,'进游戏后带我走一遍 is saved in ui-state.json for the next game');
  assert.equal(state?.from,'calibrate','from the step the topic is about');assert.equal(state?.shown,2,'the launch count is kept');
  /* the first visit to the bookshelf: one quiet line asks about its tour, once (the 书架 tab is folded into the library tab in the manage
     view since 2026-12-15, so the bookshelf page is opened directly, the way its tours open it) */
  /* a fresh root also has the first-run panels (正在开发中 → The Seed → 教程): the question waits until no dialog is open */
  for(let i=0;i<4;i++){await cdp.evaluate(`(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());return 1;})()`);await sleep(500);}
  const ask=()=>cdp.evaluate(`(e=>e?e.querySelector('p').textContent:'')(document.querySelector('.tut-ask:not(.tut-ask-out)'))`);
  await cdp.evaluate(`window.__megulitGo('novel','')`);
  let line='';for(let i=0;i<40&&!line;i++){await sleep(150);line=await ask();}
  assert.match(line,/第一次来「书架」[\s\S]*30 秒引导/,'the first visit to the bookshelf asks once: '+await cdp.evaluate(`JSON.stringify([location.hash.slice(0,40),[...document.querySelectorAll('dialog[open]')].map(d=>d.className+'#'+d.id)])`));
  await cdp.evaluate(`document.querySelector('.tut-ask [data-ask="later"]').click()`);await sleep(400);
  await cdp.evaluate(`document.querySelector('.top-tab[data-route="home"]').click()`);await sleep(600);
  await cdp.evaluate(`window.__megulitGo('novel','')`);await sleep(1600);
  assert.equal(await ask(),'','the second visit says nothing');
  await askedAnswer;
  const progress=JSON.parse(fs.readFileSync(path.join(root,'data','tutorial-progress.json'),'utf8'));
  assert.equal(progress.asked.novel,1,'and that it asked is kept by the service, not in the page');
 }finally{await cdp?.stop();web?.close();await service?.stop();await sleep(400);try{fs.rmSync(root,{recursive:true,force:true});}catch{}}
 /* that ui-state.json at the next launch: the tour shows although it was skipped before, and only that once */
 await withReader(async({cdp,launch,tour,saved,uiFile:file})=>{
  fs.writeFileSync(file,JSON.stringify({'megulit-onboarding':JSON.stringify({shown:2,stopped:true,last:'pid0|x',replay:true,from:'calibrate'})}));
  await launch('pid1|a');
  /* from the step the tutorial asked for; the menu already on 校准 counts that step as done, so it may have gone on to 校准当前句 */
  assert.ok(['calibrate','sync'].includes((await tour())?.step),'the asked-for replay shows, from the step the tutorial asked for, not from the capsule');
  await sleep(700);
  assert.deepEqual({replay:saved()?.replay,stopped:saved()?.stopped,shown:saved()?.shown},{replay:false,stopped:true,shown:2},'a replay is used once and does not count');
  await launch('pid2|b');assert.equal(await tour(),null,'and the next launch stays quiet');
 });
});

test('the launch count and the pictures: five launches, a repeated status counts once, skip and replay, a picture and words per step, page and language',()=>{
 const O=require('../web/onboarding-steps.js');
 let s={};const shown=[];for(const id of ['a','a','b','c','d','e','f']){const r=O.launch(s,id);shown.push(r.show);s=r.state;}
 assert.deepEqual(shown,[true,false,true,true,true,true,false]);assert.equal(s.shown,5);
 assert.equal(O.launch(O.stop({}),'x').show,false,'skipped before the first count: never');
 const again=O.launch(O.replay(O.stop({shown:5})),'y');assert.deepEqual([again.show,again.state.replay,again.state.shown],[true,false,5],'a replay shows once without counting');
 assert.deepEqual(O.clean('{"shown":99,"stopped":"yes"}'),{shown:5,stopped:false,last:'',replay:false,seen:false},'bad stored values are cleaned');
 for(const s of O.STEPS)for(const l of ['zh','en','ja']){const f=path.join(WEB,'assets','onboarding',O.image(s.image,l));assert.ok(fs.existsSync(f)&&fs.statSync(f).size>1500,s.id+' '+l+' picture');
  assert.ok(O.TEXT[l].steps[s.id][0]&&O.TEXT[l].steps[s.id][1],s.id+' '+l+' words');}
 /* the steps the users asked for exist, in an order that puts 校准当前句 before the styling */
 const ids=O.STEPS.map(s=>s.id);assert.deepEqual(ids,['capsule','hotkey','pages','calibrate','sync','drag','text','size','shrink','styles','choice','choiceRuby','choiceCn','lookup','select','help']);
 for(const l of ['zh','en','ja']){const w=O.TEXT[l];
  for(const act of new Set(O.STEPS.map(s=>s.act).filter(Boolean)))assert.ok(w.act[act],l+': what to do for '+act);
  for(const s of O.STEPS.filter(s=>s.after&&s.act!=='tab'))assert.ok(w.steps[s.id][2],l+' '+s.id+': words for what shows once the act is done');
  assert.equal(O.CHAPTERS.length,3);
  for(const c of O.CHAPTERS){assert.ok(w.chapters[c],l+' chapter '+c);const pages=O.chapter(l,c);assert.ok(pages.length>=4,l+' '+c+' has pages');
   for(const p of pages){assert.ok(p.title&&p.body.length>20,l+' '+c+' '+p.id+' words');const f=path.join(WEB,'assets','onboarding',O.image(p.image,l));assert.ok(fs.existsSync(f)&&fs.statSync(f).size>1500,l+' '+c+' '+p.id+' picture');}}
  assert.ok(w.visit.shelf&&w.visit.cloud,l+' first-visit lines');
  /* hotkeys are named through MeguLitHotkeys.label, never written into the words */
  assert.doesNotMatch(JSON.stringify(w),/Alt\s*\+\s*[A-Z]\b/,l+': no hotkey written into the words');}
});

/* The reader's remembered settings are stored under megulit-… names. A key the file only has under an older name is still picked up, and every save
   also writes the older names, so an older MeguLit that is installed again finds the same settings. */
test('remembered keys: the new names are written, older names are mirrored, an old-only key is picked up',{skip:!hasEdge&&'Edge not installed',timeout:240000},async()=>{
 await withReader(async({cdp,launch,uiFile})=>{
  fs.writeFileSync(uiFile,JSON.stringify({'megulit-run':'"nine"','tome-menu-tab':'tab2',[`${prior}-run`]:'"nine"'}));
  await launch('pid1|a');
  assert.equal(await cdp.evaluate(`localStorage.getItem('megulit-run')`),'"nine"');
  assert.equal(await cdp.evaluate(`localStorage.getItem('megulit-menu-tab')`),'tab2','a key that only exists under the oldest name is picked up');
  await cdp.evaluate(`localStorage.setItem('megulit-run','"ten"')`);
  let file={};for(let i=0;i<30&&file['megulit-run']!=='"ten"';i++){await sleep(200);file=JSON.parse(fs.readFileSync(uiFile,'utf8'));}
  assert.equal(file['megulit-run'],'"ten"');
  assert.equal(file[`${prior}-run`],'"ten"','the name an older MeguLit reads follows');
  assert.equal(file['megulit-run'],'"ten"');
  assert.equal(file['megulit-storage-v2'],'1','the file says the new names were written last');
 });
});
