// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-11-28 (user: alt+t现在的外观设置还是非常不好用啊 很拥挤 而且 易读性很差 必须优化外观设置那边的排版): the Alt+T 外观 page is laid
   out by panel (Alt+T 菜单 / 对话记录 / 点读弹窗), each slider has a typed value beside it, the rarely used sliders sit under
   更多, and a preview strip repaints as values change. 2026-12-07: no 更多 (picture / glass / panel groups, each with a note),
   and the strip is three live cards that pick the panel (validation/altt-look-page.test.cjs). The real reader page runs in headless Edge with a stub Tauri
   transport. Every setting that was on the page is still there and still changes what it changed. Skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {startEdge,listenWeb}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB=`<script>window.__sent=[];window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message'){window.__sent.push(r.message);return {replies:[]};}return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return listenWeb(server);}

/* resolves when the condition holds, checked on every change of the page's DOM (and of the cards' page, when it is there); false
   when it never does. No fixed waits: the cards' page loads on the menu's thread and its timing varies with the machine. */
const appear=(cdp,condition,ms=30000)=>cdp.evaluate(`new Promise(ok=>{const holds=()=>{try{return !!(${condition});}catch{return false;}};if(holds())return ok(true);
 const seen=new Set(),watch=new MutationObserver(()=>{look();if(holds()){watch.disconnect();clearTimeout(timer);ok(true);}}),opts={subtree:true,childList:true,attributes:true,characterData:true};
 const look=()=>{for(const f of document.querySelectorAll('.megulit-look-real')){const d=f.contentDocument;if(d&&!seen.has(d)){seen.add(d);watch.observe(d,opts);}}};
 watch.observe(document,opts);look();const timer=setTimeout(()=>{watch.disconnect();ok(holds());},${ms});})`);

const PANELS=['menu','log','card'];
const SLIDERS={blur:[0,40],dim:[0,85],saturate:[0,200],alpha:[20,100],radius:[0,28],border:[0,40],glassBlur:[0,40],glassDim:[0,85],glassSaturate:[0,200]};
const EVERYDAY=['alpha','radius','border'];

test('Alt+T 外观: grouped by panel, every slider typed or dragged, preview follows, nothing lost',{skip:!hasEdge&&'Edge not installed',timeout:180000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-altt-look-'));let server,cdp;
 try{
  server=await serve();cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await openAppPage(cdp, 'reader', `http://127.0.0.1:${server.address().port}/reader/index.html`);
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});
   b.galLayout({clientX:0,clientY:0,clientWidth:1366,clientHeight:768,readerX:110,readerY:540,readerWidth:1140,readerHeight:170,surfaceWidth:1366,surfaceHeight:768});b.toggleGalMenu();})()`);
  assert.ok(await appear(cdp,`document.querySelector('.megulit-cn-dialog[open] [data-menu-key=misc]')`),'Alt+T menu opened');
  const fullWidth=await cdp.evaluate(`(async()=>{
   const dialog=document.querySelector('.megulit-cn-dialog[open]');
   // The host region can delay the unfold. The menu clears its inline opacity
   // on animationend, including its own reduced-motion completion path. It ends
   // its opening within about 1.2 s (menu-layout.js, interaction.js); a menu
   // that has not after 5 s fails here instead of hanging the evaluate.
   if(dialog.style.opacity==='0')await new Promise(resolve=>{
    const finished=new MutationObserver(()=>{
     if(dialog.style.opacity==='0')return;
     finished.disconnect();clearTimeout(timer);resolve();
    });
    finished.observe(dialog,{attributes:true,attributeFilter:['style']});
    const timer=setTimeout(()=>{finished.disconnect();resolve();},5000);
   });
   if(dialog.style.opacity==='0')return false;
   return dialog.getBoundingClientRect().width>=dialog.offsetWidth-1;
  })()`);
  assert.ok(fullWidth,'menu finished opening');
  await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] [data-menu-key=misc]').click()`);
  const built=await appear(cdp,`document.querySelector('.megulit-cn-dialog[open] [data-menu-category=misc]>.megulit-look')&&document.querySelector('.megulit-cn-dialog[open] .mg-cap-set')&&document.querySelector('.megulit-cn-dialog[open] .megulit-reset-zone')`);
  assert.ok(built,'外观 page built '+await cdp.evaluate(`JSON.stringify([!!document.querySelector('.megulit-cn-dialog[open] [data-menu-category=misc]>.megulit-look'),!!document.querySelector('.megulit-cn-dialog[open] .mg-cap-set'),!!document.querySelector('.megulit-cn-dialog[open] .megulit-reset-zone'),document.querySelector('[data-menu-category=misc]')?.firstElementChild?.className])`));

  // Structure: one group per panel, with a title; the everyday sliders on the group, the others under 更多; capsule and reset still there.
  const shape=await cdp.evaluate(`(()=>{const misc=document.querySelector('.megulit-cn-dialog[open] [data-menu-category=misc]');
   const groups=[...misc.querySelectorAll('.megulit-look-group')].map(g=>({panel:g.dataset.lookGroup,title:g.querySelector('.megulit-look-title')?.textContent,
    subs:[...g.querySelectorAll(':scope>.megulit-look-sub')].map(sub=>[sub.dataset.lookSub,[...sub.querySelectorAll('[data-game-key]')].map(i=>i.dataset.gameKey),!!sub.querySelector(':scope>small')?.textContent]),
    more:g.querySelectorAll('details.megulit-look-more').length,
    surface:!!g.querySelector('select[data-game-surface='+g.dataset.lookGroup+']'),chips:[...g.querySelectorAll('[data-surface-pick]')].map(c=>c.dataset.surfacePick)}));
   const order=[...misc.children].map(n=>n.classList.contains('megulit-look')?'look':n.classList.contains('mg-cap-set')?'capsule':n.classList.contains('megulit-reset-zone')?'reset':'other').filter(x=>x!=='other');
   const cap=misc.querySelector('.mg-cap-set');
   return {groups,order,tiles:[...misc.querySelectorAll('.megulit-look-tile')].map(t=>t.dataset.lookTile),
    capsule:{on:!!cap.querySelector('[data-cap-on]'),styles:cap.querySelectorAll('[data-cap-style]').length,reset:!!cap.querySelector('[data-cap-reset]'),dock:!!cap.querySelector('[data-cap-dock]')},
    reset:!!misc.querySelector('[data-reset-open]'),oldGrid:misc.querySelectorAll('.megulit-bg-grid output').length};})()`);
  assert.deepEqual(shape.groups.map(g=>[g.panel,g.title]),[['menu','Alt+T 菜单'],['log','对话记录'],['card','点读弹窗']],'three panel groups; the option settings live on 翻译 and 文字');
  for(const g of shape.groups){
   /* 2026-12-07 no 更多: picture, glass and panel groups, each with its one-line note; which show follows the background style */
   assert.deepEqual(g.subs,[['image',['blur','dim','saturate'],true],['glass',['glassBlur','glassDim','glassSaturate'],true],['panel',EVERYDAY,true]],g.panel+': three groups with notes');
   assert.equal(g.more,0,g.panel+': no 更多');assert.equal(g.surface,true);assert.deepEqual(g.chips,['image','glass','both','plain']);
  }
  assert.deepEqual(shape.order,['look','capsule','reset'],'panels first, then the capsule, the danger zone last');
  assert.deepEqual(shape.tiles,PANELS,'one preview tile per panel');
  assert.deepEqual(shape.capsule,{on:true,styles:3,reset:true,dock:true},'capsule settings unchanged');
  assert.equal(shape.reset,true,'reset all settings still on the page');

  // Readability at 1366: labels 14px left of their control, hints at least 12px, value field beside every slider, rows not squeezed.
  const read=await cdp.evaluate(`(()=>{const misc=document.querySelector('.megulit-cn-dialog[open] [data-menu-category=misc]');
   /* measure every row: show every panel's groups for the measurement (the page shows one panel and its style's groups) */
   for(const n of misc.querySelectorAll('.megulit-look-group,.megulit-look-sub'))n.hidden=false;
   const rows=[...misc.querySelectorAll(':scope>.megulit-look .megulit-look-row')].map(r=>{const l=r.querySelector('.megulit-look-label'),c=r.querySelector('.megulit-bg-range,.megulit-look-chips,.megulit-look-colour,select'),n=r.querySelector('[data-num-key],[data-choice-num]');
    const lr=l.getBoundingClientRect(),cr=c.getBoundingClientRect(),nr=n?.getBoundingClientRect(),range=r.querySelector('input[type=range]')?.getBoundingClientRect();
    return {label:l.textContent,size:parseFloat(getComputedStyle(l).fontSize),leftOf:lr.right<=cr.left+1,height:r.getBoundingClientRect().height,
     beside:n?(nr.left>=range.right&&Math.abs((nr.top+nr.bottom)/2-(range.top+range.bottom)/2)<6):true,numberType:n?n.type:''};});
   const hints=[...misc.querySelectorAll('.megulit-look .megulit-bg-hint')].map(h=>parseFloat(getComputedStyle(h).fontSize));
   let s=misc;while(s&&!(/(auto|scroll)/.test(getComputedStyle(s).overflowY)))s=s.parentElement;
   return {rows,hints,scrolls:!!s&&s.scrollHeight>s.clientHeight};})()`);
  assert.equal(read.rows.length,PANELS.length*(1+Object.keys(SLIDERS).length),'a background row and nine slider rows per panel');
  for(const r of read.rows){
   assert.ok(r.size>=14,`${r.label}: label at least 14px (${r.size})`);assert.ok(r.leftOf,`${r.label}: label left of its control`);
   assert.ok(r.height>=40,`${r.label}: row not squeezed (${r.height})`);assert.ok(r.beside,`${r.label}: value field beside the slider`);
  }
  assert.ok(read.hints.every(v=>v>=12),'hints at least 12px: '+read.hints);
  assert.equal(read.scrolls,true,'the page scrolls inside the panel instead of squeezing rows');

  // Every slider: typing a value (Enter) saves it, moves the slider and keeps the menu open; out of range is clamped;
  // dragging the slider shows the value in the field.
  for(const p of PANELS)for(const [k,[min,max]] of Object.entries(SLIDERS)){
   const want=Math.round(min+(max-min)*(PANELS.indexOf(p)+1)/5);
   const typed=await cdp.evaluate(`(()=>{const n=document.querySelector('.megulit-cn-dialog[open] [data-num-panel=${p}][data-num-key=${k}]');n.focus();n.value='${want}';
    n.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));const saved=JSON.parse(localStorage.getItem('megulit-menu-background'));
    const range=document.querySelector('.megulit-cn-dialog[open] [data-game-panel=${p}][data-game-key=${k}]');
    return {saved:saved?.panels.${p}.${k},range:Number(range.value),open:!!document.querySelector('.megulit-cn-dialog[open]')};})()`);
   assert.deepEqual(typed,{saved:want,range:want,open:true},`${p}.${k}: typed ${want}`);
   const clamped=await cdp.evaluate(`(()=>{const n=document.querySelector('.megulit-cn-dialog[open] [data-num-panel=${p}][data-num-key=${k}]');n.value='${max+500}';n.dispatchEvent(new Event('change',{bubbles:true}));
    const a=JSON.parse(localStorage.getItem('megulit-menu-background')).panels.${p}.${k};n.value='${min-500}';n.dispatchEvent(new Event('change',{bubbles:true}));
    const b=JSON.parse(localStorage.getItem('megulit-menu-background')).panels.${p}.${k};n.blur();return [a,b];})()`);
   assert.deepEqual(clamped,[max,min],`${p}.${k}: typed values stay in range`);
   const dragged=await cdp.evaluate(`(()=>{const r=document.querySelector('.megulit-cn-dialog[open] [data-game-panel=${p}][data-game-key=${k}]');r.value='${(min+max)/2+0.4}';r.dispatchEvent(new Event('input',{bubbles:true}));
    return [JSON.parse(localStorage.getItem('megulit-menu-background')).panels.${p}.${k},document.querySelector('.megulit-cn-dialog[open] [data-num-panel=${p}][data-num-key=${k}]').value];})()`);
   assert.deepEqual(dragged,[(min+max)/2+0.4,String(Math.round((min+max)/2+0.4))],`${p}.${k}: dragging shows the value`);
  }

  // A real Enter in a value field applies it at once and leaves the menu open.
  /* the page shows the panel picked on its card: pick 点读弹窗 to type into its field */
  await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] [data-look-tile=card]').click()`);
  /* CI 2026-12-13 (#2234: 'Enter applies the value' read 20.4, the dragged value, not the typed 12): the cards' page opens its own
     panels as it lays out the cards, and the menu's opening asks for focus for its first frames. That focus left this page: the field
     lost it and the typed 12 and the Enter went into the cards' page. The field is typed into here while that page opens its menu
     again: closed with toggleGalMenu, opened with openSettings, what toggleGalMenu opens it with (a second toggleGalMenu within 180 ms of
     the first is ignored, gal.js; on CI 2026-12-13 that left the menu closed).
     CI 2026-12-14 (#2273 shard 7, CDP_TIMEOUT Runtime.evaluate after 150 s): the close went through toggleGalMenu too. The cards page
     opens its menu with toggleGalMenu (panel-preview.js cells), and the wait below ends as soon as that menu is open: a close sent
     within 180 ms of that opening was ignored and the menu stayed open, so waiting for it to close never ended. The close is the
     menu's own cancel, what toggleGalMenu sends to an open menu, and the wait for it is bounded. */
  const real=`document.querySelector('.megulit-cn-dialog[open] .megulit-look-real')`;
  assert.ok(await appear(cdp,`${real}?.contentWindow?.__megulitPanelPreview?.ready&&${real}.contentDocument.querySelector('.megulit-cn-dialog[open]')`),'the cards page has opened its menu');
  const kept=await cdp.evaluate(`(async()=>{const w=${real}.contentWindow,b=w.__megulitChinese,frame=()=>new Promise(r=>requestAnimationFrame(r));
   w.document.querySelector('.megulit-cn-dialog[open]:not([data-leaving])').dispatchEvent(new w.Event('cancel',{cancelable:true}));
   for(let i=0;i<600&&w.document.querySelector('.megulit-cn-dialog[open]');i++)await frame();
   if(w.document.querySelector('.megulit-cn-dialog[open]'))return ['the cards page menu did not close'];
   const n=document.querySelector('.megulit-cn-dialog[open] [data-num-panel=card][data-num-key=border]');n.focus();n.select();
   w.localStorage.setItem('megulit-menu-tab','translate');b.openSettings();
   for(let i=0;i<600&&!w.document.querySelector('.megulit-cn-dialog[open]');i++)await frame();
   /* the opening asks for the panel's focus for up to 40 frames */
   for(let i=0;i<45;i++)await frame();
   return [!!w.document.querySelector('.megulit-cn-dialog[open]'),document.activeElement===n];})()`);
  assert.deepEqual(kept,[true,true],'the field keeps the focus while the cards page opens its menu');
  await cdp.send('Input.insertText',{text:'12'});
  for(const type of ['rawKeyDown','char','keyUp'])await cdp.send('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,...(type==='char'?{text:'\r'}:{})});
  await sleep(300);
  assert.deepEqual(await cdp.evaluate(`[!!document.querySelector('.megulit-cn-dialog[open]'),JSON.parse(localStorage.getItem('megulit-menu-background')).panels.card.border]`),[true,12],'Enter applies the value and keeps the menu open');

  // The capsule's section can mount after the panel groups and put itself first; the groups go back to the top.
  await cdp.evaluate(`(()=>{const misc=document.querySelector('.megulit-cn-dialog[open] [data-menu-category=misc]');misc.prepend(misc.querySelector(':scope>.mg-cap-set'));})()`);
  await sleep(800);
  assert.equal(await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] [data-menu-category=misc]').firstElementChild.classList.contains('megulit-look')`),true,'panel groups first again');

  // Preview: the tile of the panel follows its corner radius and opacity as they change.
  /* the card is the real panel (web/reader/panel-preview.html, drawn over the cards): its corners and opacity are the values */
  for(const p of PANELS){
   const sel={menu:'.megulit-cn-dialog[open]',log:'.megulit-backlog[data-open]',card:'body>.megulit-selection-card'}[p];
   const d=`document.querySelector('.megulit-cn-dialog[open] .megulit-look-real[data-ready]')?.contentDocument`;
   const read=`[parseFloat(getComputedStyle(${d}.querySelector('${sel}')).borderTopLeftRadius),getComputedStyle(${d}.documentElement).getPropertyValue('--megulit-${p}-alpha').trim()]`;
   const set=(k,v)=>cdp.evaluate(`(()=>{const n=document.querySelector('.megulit-cn-dialog[open] [data-num-panel=${p}][data-num-key=${k}]');n.value='${v}';n.dispatchEvent(new Event('change',{bubbles:true}));})()`);
   assert.ok(await appear(cdp,`${d}.querySelector('${sel}')`),`${p}: the real panel is in its card`);
   await set('radius',3);await set('alpha',30);
   assert.ok(await appear(cdp,`String(${read})==='3,0.3'`),`${p}: the real panel follows 3px, 30%: `+await cdp.evaluate(read));
   await set('radius',25);await set('alpha',90);
   assert.ok(await appear(cdp,`String(${read})==='25,0.9'`),`${p}: the real panel follows 25px, 90%: `+await cdp.evaluate(read));
  }

  // Background chips: one click picks the panel's background, saved and applied, and only that chip is selected.
  for(const p of PANELS)for(const v of ['glass','both','plain','image']){
   const picked=await cdp.evaluate(`(()=>{document.querySelector('.megulit-cn-dialog[open] [data-look-group=${p}] [data-surface-pick=${v}]').click();
    const g=document.querySelector('.megulit-cn-dialog[open] [data-look-group=${p}]');
    return {saved:JSON.parse(localStorage.getItem('megulit-menu-background')).surfaces.${p},applied:document.documentElement.dataset.megulit${p[0].toUpperCase()+p.slice(1)}Surface,
     selected:[...g.querySelectorAll('[data-surface-pick][aria-selected=true]')].map(c=>c.dataset.surfacePick)};})()`);
   assert.deepEqual(picked,{saved:v,applied:v,selected:[v]},`${p}: background ${v}`);
  }

  // Values typed here are the same values the rest of the app reads: a fresh page shows them.
  await cdp.evaluate(`(()=>{const n=document.querySelector('.megulit-cn-dialog[open] [data-num-panel=log][data-num-key=radius]');n.value='7';n.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  assert.equal(await cdp.evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--megulit-log-radius').trim()`),'7px','backlog radius applied');

  // Language: the group titles and 更多 follow the interface language.
  await cdp.evaluate(`window.__megulitI18n?.set?.('en')`);await sleep(900);
  const en=await cdp.evaluate(`[...document.querySelectorAll('.megulit-cn-dialog[open] [data-menu-category=misc] .megulit-look-title,.megulit-cn-dialog[open] [data-menu-category=misc] .megulit-look-sub>h6')].map(n=>n.textContent).slice(0,3)`);
  if(await cdp.evaluate(`typeof window.__megulitI18n?.set==='function'`))assert.deepEqual(en,['Alt+T menu','Picture','Frosted glass']);
 }finally{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});
