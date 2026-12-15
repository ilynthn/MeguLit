// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Alt+T 外观 (2026-12-07, owner: 「背景图……变成像油画一样的质感了 好多细节都没了」「还有这种残留在这」「这三个模块根本就没发生任何变化
   在这我也不知道到底在展示什么」「更多……非常乱不知道在干啥」). The real reader page in headless Edge with a stub Tauri transport:
   - the panel picture is rendered at the resolution a panel can show (not 640 px stretched), equal to the home picture at blur 0,
     and the highlight squeeze for readability no longer draws flat bands;
   - the three cards at the top show the real panels, small (2026-12-08, owner: 「这都是假的 我要真实的」): the reader's own Alt+T menu,
     dialogue log and lookup card drawn by web/reader/panel-preview.html, one page for all three; they follow the sliders, pick the
     panel the sliders below change, and cannot be clicked through to the panels or the game;
   - the sliders shown are those of the chosen background style, each group with one line on what it changes, no 更多;
   - switching the four styles, dragging sliders and closing the menu leaves nothing drawn outside the panel;
   - the cards' page is made once per overlay session, after the menu has finished opening (2026-12-10 review: every menu paid about
     1.5 s of page work the first time it showed 外观); a closed menu keeps it hidden and the next one shows the same page again. */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const zlib=require('node:zlib');
const test=require('node:test');
const {setTimeout:sleep}=require('node:timers/promises');
const {startEdge}=require('./library-views-perf.cjs');

const web=path.join(__dirname,'..','web');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const menu='.megulit-cn-dialog[open]';
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));

/* a PNG data URL: a vertical gradient from a to b, with a fine 17-pixel pattern on top when detail is set */
function picture(w,h,a,b,detail){
 const raw=Buffer.alloc((w*3+1)*h);
 for(let y=0;y<h;y++){raw[y*(w*3+1)]=0;const t=y/(h-1);for(let x=0;x<w;x++){const o=y*(w*3+1)+1+x*3;for(let k=0;k<3;k++)raw[o+k]=Math.max(0,Math.min(255,Math.round(a[k]*(1-t)+b[k]*t+(detail?((x*7+y*3)%17)-8:0))));}}
 const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
 const crc=buf=>{let c=0xffffffff;for(const byte of buf)c=crcTable[(c^byte)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
 const chunk=(type,data)=>{const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const td=Buffer.concat([Buffer.from(type),data]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([len,td,c]);};
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;
 return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}

function readerStub(fixture){
 return `<script>(${function({state,home}){
  localStorage.clear();
  window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
   if(cmd!=='service')return null;
   const {action,message}=args.request;
   if(action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
   if(action==='ui_state')return state;
   if(action==='reader_bootstrap')return {engines:[],native:{}};
   if(action==='reader_message'){
    if(message.type==='v4'){const result=message.action==='backgroundGet'?{image:message.args.slot==='game'?'':home}:{};return {replies:[{method:'v4Deliver',args:[message.id,result,'']}]};}
    return {replies:[]};
   }
   return {};
  }};
 }.toString()})(${JSON.stringify(fixture)});</script>`;
}

async function waitFor(cdp,condition,timeout=8000){
 const deadline=performance.now()+timeout;
 do{if(await cdp.evaluate(condition).catch(()=>false))return;await sleep(50);}while(performance.now()<deadline);
 assert.fail(`${condition} did not become true`);
}

async function withReader(run){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-altt-look-page-'));
 let fixture,cdp,page=0;
 const server=http.createServer((req,res)=>{
  const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.join(web,rel);
  if(!file.startsWith(web+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  const content=fs.readFileSync(file);
  res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});
  res.end(rel==='/reader/index.html'?String(content).replace('<head>','<head>'+readerStub(fixture)):content);
 });
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  cdp=await startEdge(path.join(temp,'edge'));
  async function load({home,panels={},surfaces={}}){
   fixture={home,state:{'megulit-menu-background':JSON.stringify({panels,surfaces})}};
   await cdp.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false,screenWidth:1366,screenHeight:768});
   await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html?fixture=${++page}`);
   await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});
    b.galLayout({clientX:0,clientY:0,clientWidth:innerWidth,clientHeight:innerHeight,surfaceWidth:innerWidth,surfaceHeight:innerHeight});})()`);
   if(home)await waitFor(cdp,`getComputedStyle(document.documentElement).getPropertyValue('--megulit-menu-image').startsWith('url(')`,15000);
  }
  await run(cdp,load);
 }finally{
  await cdp?.stop();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}
 }
}

async function openLook(cdp){
 await cdp.evaluate(`window.__megulitChinese.toggleGalMenu()`);
 await waitFor(cdp,`!!document.querySelector('${menu} [data-menu-key=misc]')`);
 await waitFor(cdp,`(()=>{const d=document.querySelector('${menu}');return d&&d.style.opacity!=='0'&&!d.classList.contains('megulit-menu-enter');})()`);
 await cdp.evaluate(`document.querySelector('${menu} [data-menu-key=misc]').click()`);
 await waitFor(cdp,`!!document.querySelector('${menu} [data-menu-category=misc]>.megulit-look')`);
 await sleep(300);
}

/* the picture a panel shows, read back from its CSS variable; the source drawn at the same size for comparison */
const readPicture=`(async(variable,source)=>{
 const url=getComputedStyle(document.documentElement).getPropertyValue(variable).trim().replace(/^url\\("?|"?\\)$/g,'');
 const load=src=>new Promise((ok,fail)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=fail;i.src=src;});
 const shown=await load(url),orig=source?await load(source):null,w=shown.naturalWidth,h=shown.naturalHeight;
 const pixels=img=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.drawImage(img,0,0,w,h);return x.getImageData(0,0,w,h).data;};
 const a=pixels(shown),out={w,h};
 if(orig){const b=pixels(orig);let sum=0,sq=0,n=0;for(let i=0;i<a.length;i+=4)for(let k=0;k<3;k++){const d=a[i+k]-b[i+k];sum+=Math.abs(d);sq+=d*d;n++;}
  out.mean=sum/n;out.psnr=10*Math.log10(255*255/(sq/n||1e-9));out.sourceW=orig.naturalWidth;}
 /* what the eye sees is the local average: 4x4 blocks down the middle. A band is a long run of blocks with one average */
 const x0=Math.floor(w/2)&~3,means=[];for(let y=0;y+4<=h;y+=4){let sum=0;for(let dy=0;dy<4;dy++)for(let dx=0;dx<4;dx++)sum+=a[((y+dy)*w+x0+dx)*4];means.push(sum);}
 let run=1,longest=1;for(let i=1;i<means.length;i++){if(means[i]===means[i-1]){run++;longest=Math.max(longest,run);}else run=1;}
 out.band=longest/means.length;out.levels=new Set(means).size;
 const panel=document.querySelector('${menu}')?.getBoundingClientRect();if(panel)out.panel={w:panel.width*devicePixelRatio,h:panel.height*devicePixelRatio};
 return out;})`;

test('the panel picture keeps the home picture\'s detail and draws smooth highlights',{skip:!hasEdge,timeout:180000},async()=>{
 await withReader(async(cdp,load)=>{
  /* blur 0: the picture the panel shows is the home picture itself, at a size that covers the panel */
  const detailed=picture(1366,768,[24,36,70],[70,80,96],true);
  await load({home:detailed,panels:{menu:{blur:0,dim:0,saturate:100,alpha:100}}});
  await openLook(cdp);
  const sharp=await cdp.evaluate(`${readPicture}('--megulit-menu-image',${JSON.stringify(detailed)})`);
  assert.ok(sharp.w>=sharp.sourceW,`the picture is not shrunk: ${sharp.w} px wide for a ${sharp.sourceW} px home picture`);
  assert.ok(sharp.w>=sharp.panel.w&&sharp.h>=sharp.panel.h,`the picture covers the panel without stretching: ${JSON.stringify(sharp)}`);
  assert.ok(sharp.mean<1&&sharp.psnr>40,`at blur 0 the panel shows the home picture: mean difference ${sharp.mean.toFixed(2)}, PSNR ${sharp.psnr.toFixed(1)} dB`);

  /* a bright gradient is squeezed for readable text; the squeezed picture still changes smoothly instead of in flat bands */
  const bright=picture(1366,768,[60,60,60],[250,250,250],false);
  await load({home:bright,panels:{menu:{blur:0,dim:0,saturate:100,alpha:100}}});
  await waitFor(cdp,`getComputedStyle(document.documentElement).getPropertyValue('--megulit-menu-readable-image').startsWith('url(')`,15000);
  const squeezed=await cdp.evaluate(`${readPicture}('--megulit-menu-readable-image',null)`);
  assert.ok(squeezed.band<.03,`no flat band taller than 3% of the picture: the longest is ${(squeezed.band*100).toFixed(1)}% (${JSON.stringify(squeezed)})`);
  assert.ok(squeezed.h>=768,`the squeezed picture keeps its height: ${squeezed.h}`);
 });
});

const shot=async(cdp,name)=>{if(!process.env.MEGULIT_SHOTS)return;const r=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(process.env.MEGULIT_SHOTS,name+'.png'),Buffer.from(r.data,'base64'));};

/* the open panel of each kind inside the cards' page, and where the player sees it: the page is scaled into the cards */
const REAL=`(()=>{const f=document.querySelector('${menu} .megulit-look-real');const d=f?.contentDocument;if(!d)return null;const fr=f.getBoundingClientRect(),z=fr.width/f.offsetWidth;
 const sel={menu:'.megulit-cn-dialog[open]',log:'.megulit-backlog[data-open]',card:'body>.megulit-selection-card'},out={ready:f.hasAttribute('data-ready'),inert:f.inert,events:getComputedStyle(f).pointerEvents,focus:f.tabIndex};
 for(const [k,s] of Object.entries(sel)){const p=d.querySelector(s);if(!p){out[k]=null;continue;}const r=p.getBoundingClientRect(),t=document.querySelector('${menu} [data-look-tile='+k+'] .megulit-look-thumb').getBoundingClientRect(),cs=getComputedStyle(p);
  out[k]={x:fr.left+r.left*z,y:fr.top+r.top*z,w:r.width*z,h:r.height*z,thumb:{x:t.left,y:t.top,w:t.width,h:t.height},radius:cs.borderTopLeftRadius,border:cs.borderTopColor,
   items:p.querySelectorAll('.megulit-log-item').length,tabs:p.querySelectorAll('.megulit-menu-tabs [data-menu-key]').length,word:p.querySelector('.megulit-word-heading')?.textContent.trim()||''};}
 out.surface={menu:d.documentElement.dataset.megulitMenuSurface,log:d.documentElement.dataset.megulitLogSurface,card:d.documentElement.dataset.megulitCardSurface};
 out.alpha=getComputedStyle(d.documentElement).getPropertyValue('--megulit-menu-alpha').trim();
 out.drawn=document.querySelectorAll('${menu} .megulit-look-preview [class*="pl-"]').length;return out;})()`;

test('外观: the cards are the real panels, small; they follow the sliders and pick the panel; only the chosen style\'s sliders show',{skip:!hasEdge,timeout:180000},async()=>{
 await withReader(async(cdp,load)=>{
  await load({home:picture(1366,768,[40,60,110],[220,170,140],true),panels:{menu:{alpha:80,radius:18,border:8}}});
  await openLook(cdp);
  const look=`document.querySelector('${menu} .megulit-look')`;
  const state=`(()=>{const box=${look},vis=n=>!!n&&n.checkVisibility();const group=[...box.querySelectorAll('.megulit-look-group')].filter(vis);
   return {tiles:[...box.querySelectorAll('[data-look-tile]')].map(t=>t.dataset.lookTile+':'+t.getAttribute('aria-selected')),
    groups:group.map(g=>g.dataset.lookGroup),subs:group.flatMap(g=>[...g.querySelectorAll('[data-look-sub]')].filter(vis).map(s=>s.dataset.lookSub)),
    sliders:group.flatMap(g=>[...g.querySelectorAll('input[type=range]')].filter(vis).map(i=>i.dataset.gamePanel+'.'+i.dataset.gameKey)),
    notes:group.flatMap(g=>[...g.querySelectorAll('[data-look-sub]>small')].filter(vis).map(n=>n.textContent)),
    more:box.querySelectorAll('details.megulit-look-more').length,pick:box.querySelector('.megulit-look-pick')?.textContent||''};})()`;
  const first=await cdp.evaluate(state);
  assert.deepEqual(first.tiles,['menu:true','log:false','card:false'],'three cards, Alt+T 菜单 chosen');
  assert.deepEqual(first.groups,['menu']);assert.deepEqual(first.subs,['image','panel'],'背景图 shows the picture and panel sliders');
  assert.deepEqual(first.sliders,['menu.blur','menu.dim','menu.saturate','menu.alpha','menu.radius','menu.border']);
  assert.equal(first.notes.length,2);assert.match(first.notes[0],/面板底下垫的那张图/);
  assert.equal(first.more,0,'no 更多');assert.equal(first.pick,'点选要调的面板，改动即时显示在卡片上');

  /* the cards are the reader's own panels: the real menu with its category bar, the real dialogue log with its lines, the real
     lookup card with its word; no drawn thumbnail */
  await waitFor(cdp,`(${REAL})?.ready&&!!(${REAL}).card`,30000);await sleep(400);
  const real=await cdp.evaluate(REAL);
  assert.equal(real.drawn,0,'no hand-drawn thumbnail (pl-*) in the cards');
  assert.ok(real.menu.tabs>=8,'the real Alt+T menu with its category bar: '+real.menu.tabs);
  assert.equal(real.log.items,4,'the real dialogue log with its lines');assert.match(real.card.word,/^漆黒/,'the real lookup card');
  /* each panel is drawn whole inside its own card, at a readable share of it */
  for(const k of ['menu','log','card']){const {x,y,w,h,thumb:t}=real[k];
   assert.ok(x>=t.x-1&&y>=t.y-1&&x+w<=t.x+t.w+1&&y+h<=t.y+t.h+1,`${k}: inside its card: ${JSON.stringify(real[k])}`);
   assert.ok(w>=t.w*.6||h>=t.h*.6,`${k}: fills its card: ${JSON.stringify(real[k])}`);}
  /* the cards' page cannot be clicked or focused: a click on a card is the card's */
  assert.deepEqual([real.inert,real.events,real.focus],[true,'none',-1]);
  const hit=await cdp.evaluate(`(()=>{const t=document.querySelector('${menu} [data-look-tile=log] .megulit-look-thumb').getBoundingClientRect();return document.elementFromPoint(t.left+t.width/2,t.top+t.height/2)?.closest('[data-look-tile]')?.dataset.lookTile||'';})()`);
  assert.equal(hit,'log','the pointer over a card is on the card, not on the page drawn over it');
  await shot(cdp,'look-menu');

  /* a slider changes the real panel at once */
  await cdp.evaluate(`(()=>{const set=(k,v)=>{const i=document.querySelector('${menu} input[data-game-panel=menu][data-game-key='+k+']');i.value=String(v);i.dispatchEvent(new Event('input',{bubbles:true}));};set('alpha',40);set('radius',4);set('border',40);})()`);
  await waitFor(cdp,`(${REAL}).menu.radius==='4px'`,8000);
  const after=await cdp.evaluate(REAL);
  assert.equal(after.alpha,'0.4','面板不透明度 reaches the real menu');assert.notEqual(after.menu.border,real.menu.border,'边框亮度 reaches the real menu');

  /* a card picks the panel; its style picks its sliders and reaches the real panel */
  await cdp.evaluate(`document.querySelector('${menu} [data-look-tile=log]').click()`);await sleep(150);
  const log=await cdp.evaluate(state);
  assert.deepEqual(log.tiles.map(t=>t.split(':')[1]),['false','true','false']);assert.deepEqual(log.groups,['log']);
  /* the chosen card shows it is chosen: its own rounded frame turns red (the menu's generic button rule must not paint the cards) */
  const frames=await cdp.evaluate(`[...document.querySelectorAll('${menu} [data-look-tile]')].map(t=>{const s=getComputedStyle(t);return {tile:t.dataset.lookTile,radius:s.borderTopLeftRadius,border:s.borderTopColor,shadow:s.boxShadow};})`);
  const chosen=frames.find(f=>f.tile==='log'),other=frames.find(f=>f.tile==='menu');
  assert.equal(chosen.radius,'12px','the cards keep their own 12px rounded frame: '+JSON.stringify(frames));
  assert.notEqual(chosen.border,other.border,'the chosen card frame differs from the others: '+JSON.stringify(frames));
  assert.match(chosen.shadow,/rgb\(/,'the chosen card is ringed: '+JSON.stringify(chosen));
  assert.ok(log.sliders.every(s=>s.startsWith('log.')),'the sliders below are the log\'s: '+log.sliders);
  const pick=async v=>{await cdp.evaluate(`document.querySelector('${menu} .megulit-look-group[data-look-group=log] [data-surface-pick=${v}]').click()`);await sleep(150);return cdp.evaluate(state);};
  assert.deepEqual((await pick('glass')).subs,['glass','panel'],'毛玻璃 hides the picture sliders');
  await waitFor(cdp,`(${REAL}).surface.log==='glass'`,8000);
  assert.deepEqual((await pick('both')).subs,['image','glass','panel']);
  assert.deepEqual((await pick('plain')).subs,['panel']);
  await pick('glass');await sleep(600);await shot(cdp,'look-log-glass');
  assert.equal(await cdp.evaluate(`JSON.parse(localStorage.getItem('megulit-menu-background')).surfaces.log`),'glass');
 });
});

test('外观: switching styles, dragging sliders and closing the menu leaves nothing drawn',{skip:!hasEdge,timeout:180000},async()=>{
 await withReader(async(cdp,load)=>{
  await load({home:picture(1366,768,[40,60,110],[220,170,140],true),panels:{menu:{alpha:20,radius:20}}});
  const frame=async()=>Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64');
  await cdp.evaluate(`(()=>{const f=document.createElement('div');f.style.cssText='position:fixed;inset:0;z-index:-2147483647;pointer-events:none;background:linear-gradient(135deg,#5d6fae,#efb38e)';document.body.prepend(f);})()`);
  await sleep(300);const blank=await frame();
  await openLook(cdp);
  for(const v of ['image','glass','both','plain','both']){
   await cdp.evaluate(`document.querySelector('${menu} .megulit-look-group[data-look-group=menu] [data-surface-pick=${v}]').click()`);await sleep(120);
   await cdp.evaluate(`(()=>{for(const [k,v] of [['alpha',${v==='plain'?100:20}],['radius',${v==='glass'?0:28}],['border',40]]){const i=document.querySelector('${menu} input[data-game-panel=menu][data-game-key='+k+']');i.value=String(v);i.dispatchEvent(new Event('input',{bubbles:true}));}})()`);await sleep(120);
  }
  await cdp.evaluate(`window.__megulitChinese.toggleGalMenu()`);
  await waitFor(cdp,`!document.querySelector('${menu}')`);await sleep(800);
  const left=await cdp.evaluate(`[...document.querySelectorAll('.megulit-cn-dialog,.megulit-menu-bg:not(.mg-cap-glass),.megulit-look,.megulit-look-real')].filter(n=>n.checkVisibility()).map(n=>n.className)`);
  assert.deepEqual(left,[],'no panel layer is still drawn');
  assert.deepEqual(await cdp.evaluate(`[...document.querySelectorAll('.megulit-look-real')].map(f=>!!f.closest('[hidden]'))`),[true],'the cards\' page is kept, hidden, for the next menu');
  const now=await frame();
  assert.ok(blank.equals(now)||(await cdp.evaluate(`(async(a,b)=>{const load=s=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.src='data:image/png;base64,'+s;});const [x,y]=await Promise.all([load(a),load(b)]);
   const px=i=>{const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);return g.getImageData(0,0,i.width,i.height).data;};const p=px(x),q=px(y);let diff=0;for(let k=0;k<p.length;k+=4)if(Math.abs(p[k]-q[k])+Math.abs(p[k+1]-q[k+1])+Math.abs(p[k+2]-q[k+2])>24)diff++;return diff;})(${JSON.stringify(blank.toString('base64'))},${JSON.stringify(now.toString('base64'))})`))===0,
   'after closing, the screen is what it was before the menu opened');
 });
});

test('外观: the cards\' page is made once, after the menu has opened, and the next menu shows the same page',{skip:!hasEdge,timeout:180000},async()=>{
 await withReader(async(cdp,load)=>{
  await load({home:picture(1366,768,[40,60,110],[220,170,140],true),panels:{menu:{alpha:80}}});
  /* the menu opens straight on 外观, so the cards are on screen while it unfolds; note the menu's state each time the page is put in */
  await cdp.evaluate(`(()=>{localStorage.setItem('megulit-menu-tab','misc');window.__lookPut=[];let made=0;
   new MutationObserver(list=>{for(const m of list)for(const n of m.addedNodes)if(n.classList?.contains('megulit-look-real')){const d=n.closest('dialog');n.__made??=++made;
    window.__lookPut.push({frame:n.__made,pending:!!d?.dataset.surfacePending,enter:!!d?.classList.contains('megulit-menu-enter'),folded:d?.style.opacity==='0',animations:d?d.getAnimations().length:-1});}}).observe(document.body,{childList:true,subtree:true});
   window.__megulitChinese.toggleGalMenu();})()`);
  await waitFor(cdp,`!!document.querySelector('${menu} [data-menu-category=misc]>.megulit-look')`);
  await waitFor(cdp,`!!document.querySelector('${menu} .megulit-look-real[data-ready]')`,30000);
  const first=await cdp.evaluate(`window.__lookPut`);
  assert.deepEqual(first,[{frame:1,pending:false,enter:false,folded:false,animations:0}],'made once, after the menu finished opening: '+JSON.stringify(first));
  await cdp.evaluate(`document.querySelector('${menu} .megulit-look-real').contentWindow.__kept=true`);

  /* closed: kept, hidden, the same document. The fold-away ends at once, as on a fast runner (its animationend comes in a later task) */
  await cdp.evaluate(`(()=>{window.__megulitChinese.toggleGalMenu();const d=document.querySelector('.megulit-cn-dialog[data-leaving]');setTimeout(()=>d?.dispatchEvent(new AnimationEvent('animationend')));})()`);
  await waitFor(cdp,`!document.querySelector('.megulit-cn-dialog')`);
  assert.deepEqual(await cdp.evaluate(`[...document.querySelectorAll('.megulit-look-real')].map(f=>[f.checkVisibility(),f.contentWindow?.__kept===true])`),[[false,true]],'hidden while the menu is closed, not reloaded');

  /* the next menu on 外观: the same page, shown at once, still following the sliders. Its visibility observer never reports here
     (CI 2026-12-10: on a busy runner its first report came too late and the cards stayed on their plain fill). Opened with
     openSettings, what toggleGalMenu calls when no menu is open: toggleGalMenu ignores a second press within 180 ms (gal.js), and
     the menu closed above can be gone sooner than that (CI 2026-12-10: the reopen was dropped and no menu opened) */
  await cdp.evaluate(`(()=>{window.IntersectionObserver=class{observe(){}unobserve(){}disconnect(){}takeRecords(){return [];}};window.__megulitChinese.openSettings();})()`);
  await waitFor(cdp,`!!document.querySelector('${menu} [data-menu-category=misc]>.megulit-look .megulit-look-preview')`);
  await waitFor(cdp,`!!document.querySelector('${menu} .megulit-look-real[data-ready]')`).catch(async error=>{
   error.message+=' '+await cdp.evaluate(`JSON.stringify({grid:document.querySelector('${menu} .megulit-look-preview')?.checkVisibility()??null,frames:[...document.querySelectorAll('.megulit-look-real')].map(f=>[f.parentElement?.className,f.hasAttribute('data-ready')])})`);throw error;});
  const again=await cdp.evaluate(`(()=>{const f=[...document.querySelectorAll('.megulit-look-real')];return {count:f.length,kept:f[0]?.contentWindow?.__kept===true,frames:[...new Set(window.__lookPut.map(p=>p.frame))]};})()`);
  assert.deepEqual(again,{count:1,kept:true,frames:[1]},'the second menu shows the same page, not a new one');
  await cdp.evaluate(`(()=>{const i=document.querySelector('${menu} input[data-game-panel=menu][data-game-key=alpha]');i.value='40';i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await waitFor(cdp,`(${REAL})?.alpha==='0.4'`,8000);
 });
});
