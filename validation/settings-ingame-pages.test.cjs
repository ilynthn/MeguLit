// SPDX-License-Identifier: GPL-3.0-or-later
/* 游戏中 settings pages (2026-12-07, owner: 「有几个设置不如合在一起呢 太他妈空了 那个位置与ocr根本不知道干啥的 而且游戏内面板这个设置也是
   太乱根本看不懂要干啥」「热键这边的字体大小明显被锁了」「好多东西都是盲操」). The real web/ UI in headless Edge:
   - 内嵌与 Hook and 沉浸模式 are one page, 读取与显示; each setting is still found and saved to its own scope, and an old link
     or remembered section for 沉浸模式 opens it;
   - 阅读框位置 draws both areas on a picture of the game screen: a slider moves its box, dragging a box moves the sliders;
   - 游戏内面板 lists only the sliders of the chosen background style; its preview is the game's own Alt+T menu, dialogue log and
     lookup card (web/reader/panel-preview.html, owner 2026-12-08: 「这都是假的啊 我要真实的」), follows the unsaved values and marks
     the layer a slider changes;
   - 文字与注音 marks on the preview what the slider under the pointer changes (line boxes, the gap, the padding);
   - 读取与显示 shows the effect of 隐藏游戏原文 on a small game screen;
   - 热键 rows use the same name and help sizes as every other settings row, at every 界面尺寸, and say which modifiers are held. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');
const {fields}=require('../services/settings-schema.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));

async function openSettings(t,section='general',legacyText=null){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ingame-settings-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 if(legacyText){
  const settings=new (require('../services/settings.cjs').Settings)(root);
  fs.writeFileSync(settings.file('gal-preferences.json'),JSON.stringify(legacyText));
 }
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('megulit-settings-section',${JSON.stringify(section)})`});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(`(async()=>{const deadline=Date.now()+60000;window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
  window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
  window.__quiet=()=>document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
  window.__open=async id=>{__quiet();(await __wait(()=>document.querySelector('.settings-nav [data-section="'+id+'"]'),'the '+id+' button')).click();
   await __wait(()=>document.querySelector('.settings-nav [data-section="'+id+'"].active')&&(id==='hotkeys'?document.querySelector('.megu-hotkeys-row'):document.querySelector('.settings-content form [data-page-panel]')),id);await __sleep(300);__quiet();};
  window.__form=()=>document.querySelector('#advanced-settings-form');
  /* pointer events reach the page on animation frames, after the CDP call that sent them has returned: under load the box was read
     before the last pointermove moved it, and the next press missed the corner (1 in 6 runs on main, 2026-12-08). Wait until the box
     is no longer being dragged and stands still for two frames. */
  window.__settle=async sel=>{let last='',same=0;for(let i=0;i<120;i++){await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const b=document.querySelector(sel),r=b.getBoundingClientRect(),
   k=[r.left,r.top,r.width,r.height].map(Math.round).join();if(k===last&&!b.dataset.dragging){if(++same>=2)return;}else same=0;last=k;}throw Error(sel+' did not settle');};
  window.__hover=key=>{const row=__form().elements.namedItem(key).closest('.settings-row');row.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));};
  await window.__megulitTest.navigate('settings');await __wait(()=>document.querySelector('.settings-nav [data-section]'),'the settings');return 1;})()`);
 const saved=async()=>(await service.call({action:'settings_get'})).values;
 return {service,browser,saved};
}

test('沉浸模式 is part of 读取与显示: found, shown, saved to its own scope, old links land there',{skip:!hasEdge,timeout:300000},async t=>{
 /* a section remembered from an older MeguLit (the 沉浸模式 page) opens 读取与显示 */
 const {browser,saved}=await openSettings(t,'immersion');
 const landed=await browser.evaluate(`(async()=>{await __wait(()=>__form()?.classList.contains('settings-compact'),'the page');__quiet();
  return {active:document.querySelector('.settings-nav [aria-current=page]')?.dataset.section,title:document.querySelector('.settings-section-title').textContent,
   nav:[...document.querySelectorAll('.settings-nav [data-section]')].map(b=>b.dataset.section),
   immersion:!!__form().elements.namedItem('immersion')?.checkVisibility(),hookHide:!!__form().elements.namedItem('hookHide')?.checkVisibility(),
   groups:[...document.querySelectorAll('.settings-content .sc-title')].map(h=>h.textContent),intro:document.querySelector('.sc-page-intro')?.textContent||''};})()`);
 assert.equal(landed.active,'embedding');assert.equal(landed.title,'读取与显示');
 assert.ok(!landed.nav.includes('immersion'),'沉浸模式 has no page of its own: '+landed.nav);
 assert.deepEqual(landed.groups,['读取台词','隐藏原文与点击等待图标','点游戏里的选项','沉浸模式与对话框检测']);
 /* 后台准备加密剧本 (moved here from 翻译, still saved as translation.scriptColdRun) sits with the other 读取台词 switches */
 assert.equal(await browser.evaluate(`document.querySelector('[data-search-key=scriptColdRun]')?.closest('.sc-group')?.querySelector('.sc-title')?.textContent||''`),'读取台词');
 assert.ok(landed.immersion&&landed.hookHide);assert.match(landed.intro,/拿到游戏的台词/);

 /* every setting of the merged pages is found by the search, labelled with the page it is on, and shown when picked */
 const keys=fields.filter(f=>['embedding','immersion'].includes(f.scope)&&!f.globalOnly||f.key==='textRenderer').map(f=>[f.key,f.label.zh]);
 const found=await browser.evaluate(`(async()=>{const out={};for(const [key,label] of ${JSON.stringify(keys)}){__quiet();const s=document.querySelector('.settings-search');s.value=label;s.dispatchEvent(new Event('input'));
   const hit=[...document.querySelectorAll('.settings-search-results [data-result]')].find(b=>b.querySelector('span').textContent===label);if(!hit){out[key]='not found';continue;}
   const page=hit.querySelector('small').textContent;hit.click();let row=null;for(let i=0;i<200&&!(row&&row.checkVisibility());i++){await __sleep(50);row=__form()?.elements.namedItem(key)?.closest('.settings-row');}
   out[key]=page+(row?.checkVisibility()?' shown':' hidden');}return out;})()`);
 for(const [key] of keys)assert.equal(found[key],'游戏中 › 读取与显示 shown',key);

 /* each switch is saved to the scope it always had; the other scope is not touched */
 const before=await saved();
 await browser.evaluate(`(async()=>{const box=__form().elements.namedItem('immersion');box.checked=!box.checked;box.dispatchEvent(new Event('change',{bubbles:true}));await __sleep(1500);return 1;})()`);
 const after=await saved();
 assert.equal(after.immersion.immersion,!before.immersion.immersion,'沉浸模式 saved in the immersion scope');
 assert.deepEqual(after.embedding,before.embedding,'读取台词 values unchanged');
 await browser.evaluate(`(async()=>{const box=__form().elements.namedItem('hookHide');box.checked=!box.checked;box.dispatchEvent(new Event('change',{bubbles:true}));await __sleep(1500);return 1;})()`);
 const last=await saved();
 assert.equal(last.embedding.hookHide,!before.embedding.hookHide,'隐藏游戏原文 saved in the embedding scope');
 assert.deepEqual(last.immersion,after.immersion);

 /* the small game screen follows 隐藏游戏原文 */
 const demo=await browser.evaluate(`(async()=>{const read=()=>{const d=document.querySelector('.emb-demo');return {hidden:d.querySelector('.emb-game-text').hasAttribute('data-off'),caption:d.querySelector('.emb-caption').textContent};};
  const box=__form().elements.namedItem('hookHide');const a=read();box.checked=!box.checked;box.dispatchEvent(new Event('change',{bubbles:true}));await __sleep(200);const b=read();return {a,b,on:box.checked};})()`);
 assert.notEqual(demo.a.hidden,demo.b.hidden);
 assert.equal(demo.b.hidden,demo.on,'the game text is hidden exactly when 隐藏游戏原文 is on');
 assert.match(demo.b.caption,demo.on?/已隐藏/:/照常显示/);
});

test('阅读框位置: the boxes on the game screen and the sliders are one value both ways',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser,saved}=await openSettings(t);
 /* In an unfocused window boot-rise can be paused in its transparent, translated first frame.
    Even after focus, its delay looks stationary to __settle. Finish the entrance before aiming. */
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 const page=await browser.evaluate(`(async()=>{
  await __wait(()=>!document.documentElement.matches('.app-boot-pre,.app-boot'),'the end of startup');
  await __open('position');
  await __wait(()=>[document.querySelector('.settings-layout'),__form()].every(el=>el&&!el.getAnimations().some(a=>a.playState!=='finished')),'the settings entrance');
  const r=document.querySelector('.pos-rect[data-area=reader]'),o=document.querySelector('.pos-rect[data-area=ocr]');
  return {title:document.querySelector('.settings-section-title').textContent,tabs:document.querySelectorAll('.settings-content [data-page]').length,
   reader:r.style.cssText,ocr:o.style.cssText,x:__form().elements.namedItem('x').value,scanY:__form().elements.namedItem('scanY').value,
   notes:[...document.querySelectorAll('.sc-group-note')].map(n=>n.textContent)};})()`);
 assert.equal(page.title,'阅读框位置');assert.equal(page.tabs,0,'both areas on one page');
 assert.match(page.reader,new RegExp('left: '+page.x+'%'));assert.match(page.ocr,new RegExp('top: '+page.scanY+'%'));
 assert.match(page.notes[0],/字幕出现在游戏画面的哪里/);assert.match(page.notes[1],/无法 Hook 时/);

 /* slider → box */
 const moved=await browser.evaluate(`(async()=>{const r=__form().elements.namedItem('width');r.value='50';r.dispatchEvent(new Event('input',{bubbles:true}));await __sleep(50);
  return document.querySelector('.pos-rect[data-area=reader]').style.width;})()`);
 assert.equal(moved,'50%');

 /* box → sliders: drag the text area right and down by a tenth of the screen, then its bottom-right corner */
 const box=await browser.evaluate(`(async()=>{const s=document.querySelector('.pos-screen');s.scrollIntoView({block:'center'});await __settle('.pos-rect[data-area=reader]');const a=s.getBoundingClientRect(),b=document.querySelector('.pos-rect[data-area=reader]').getBoundingClientRect(),h=document.querySelector('.pos-rect[data-area=reader] [data-handle=se]').getBoundingClientRect();
  const f=__form().elements;return {w:a.width,h:a.height,x:b.left+b.width/2,y:b.top+12,hx:h.left+h.width/2,hy:h.top+h.height/2,start:{x:+f.x.value,y:+f.y.value,width:+f.width.value,height:+f.height.value}};})()`);
 const drag=async(x,y,dx,dy)=>{await browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=5;i++)await browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+dx*i/5,y:y+dy*i/5,button:'left',buttons:1});
  await browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+dx,y:y+dy,button:'left',buttons:0,clickCount:1});
  await browser.evaluate(`__settle('.pos-rect[data-area=reader]')`);};
 await drag(box.x,box.y,box.w*.1,-box.h*.1);
 const afterMove=await browser.evaluate(`(()=>{const f=__form().elements;return {x:+f.x.value,y:+f.y.value,width:+f.width.value,shown:document.querySelector('[data-slider-number=x]').value};})()`);
 assert.ok(Math.abs(afterMove.x-(box.start.x+10))<1.5,`x follows the drag: ${JSON.stringify(afterMove)} from ${JSON.stringify(box.start)}`);
 assert.ok(Math.abs(afterMove.y-(box.start.y-10))<1.5,`y follows the drag: ${JSON.stringify(afterMove)}`);
 assert.equal(afterMove.width,box.start.width,'moving keeps the size');assert.equal(afterMove.shown,String(Math.round(afterMove.x)),'the number beside the slider follows');
 const corner=await browser.evaluate(`(()=>{const handle=document.querySelector('.pos-rect[data-area=reader] [data-handle=se]'),h=handle.getBoundingClientRect();
  const x=h.left+h.width/2,y=h.top+h.height/2;return {x,y,hit:document.elementFromPoint(x,y)===handle};})()`);
 assert.ok(corner.hit,'the bottom-right handle is exposed at its centre');
 await drag(corner.x,corner.y,-box.w*.2,box.h*.05);
 const afterResize=await browser.evaluate(`(()=>{const f=__form().elements;return {x:+f.x.value,width:+f.width.value,height:+f.height.value};})()`);
 assert.ok(Math.abs(afterResize.width-(box.start.width-20))<1.5,`the corner resizes: ${JSON.stringify(afterResize)}`);
 assert.ok(Math.abs(afterResize.x-afterMove.x)<.01,'the left edge stays');
 const persisted=p=>Math.abs(p.x-afterResize.x)<.01&&Math.abs(p.width-afterResize.width)<.01;
 const deadline=Date.now()+60000;
 let stored=(await saved()).position;
 while(!persisted(stored)&&Date.now()<deadline){
  await browser.evaluate('new Promise(requestAnimationFrame)');
  stored=(await saved()).position;
 }
 assert.ok(persisted(stored),`saved: ${JSON.stringify(stored)} ${JSON.stringify(afterResize)}`);
});

test('游戏内面板 lists only the sliders of the chosen style and marks the layer on the preview',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser,saved}=await openSettings(t);
 const shown=await browser.evaluate(`(async()=>{await __open('panels');const panel=()=>document.querySelector('[data-page-panel=menu]');
  const groups=()=>[...panel().querySelectorAll('.sc-group[data-group]')].filter(g=>g.checkVisibility()).map(g=>g.dataset.group);
  const seg=panel().querySelector('.sc-seg');const out={label:panel().querySelector('.sc-group[data-group=surface] .settings-label').textContent,image:groups()};
  for(const v of ['glass','both','plain','image']){seg.querySelector('[data-value='+v+']').click();await __sleep(100);out[v]=groups();}
  seg.querySelector('[data-value=glass]').click();await __sleep(1500);
  __hover('panels.menu.glassBlur');await __sleep(50);const p=document.querySelector('.sp-preview');out.part=p.dataset.part;out.chip=p.querySelector('.sp-focus').textContent;
  const doc=()=>p.querySelector('iframe')?.contentDocument;await __wait(()=>doc()?.querySelector('.megulit-cn-dialog[open]')&&doc().body.dataset.part==='glass','the real menu marked');out.inside=doc().body.dataset.part;
  __hover('panels.menu.radius');await __sleep(50);out.part2=p.dataset.part;await __wait(()=>doc().body.dataset.part==='panel','the panel marked');
  out.notes=[...panel().querySelectorAll('.sc-group-note')].filter(n=>n.checkVisibility()).length;out.cap=p.querySelector('.sp-cap')?.textContent||'';out.drawn=!!p.querySelector('.pl-scene,.pl-panel');
  /* an unsaved slider reaches the real menu */
  const r=__form().elements.namedItem('panels.menu.radius');r.value='37';r.dispatchEvent(new Event('input',{bubbles:true}));
  await __wait(()=>getComputedStyle(doc().querySelector('.megulit-cn-dialog[open]')).borderTopLeftRadius==='37px','the radius in the menu');
  /* review on #1999: the panel fills the box and its body text stays readable (at least 11 px once scaled) */
  const fill=()=>{const st=p.querySelector('.sp-stage'),sc=st.querySelector('.sp-real-screen');return {text:Number(p.dataset.zoom)*p.querySelector('iframe').contentWindow.__megulitPanelPreview.bounds().font,
   covered:sc.getBoundingClientRect().width>=st.getBoundingClientRect().width-1};};
  out.fill={menu:fill()};
  out.surface=doc().documentElement.dataset.megulitMenuSurface;out.tabs=doc().querySelectorAll('.megulit-cn-dialog[open] .megulit-menu-tabs [data-menu-key]').length;
  /* the other two tabs show the real log and lookup card */
  for(const [page,sel] of [['log','.megulit-backlog[data-open] .megulit-log-item'],['card','body>.megulit-selection-card .megulit-word-heading']]){document.querySelector('.settings-content [data-page='+page+']').click();
   await __wait(()=>doc().querySelector(sel),'the real '+page);await __sleep(800);out[page]=doc().querySelectorAll(sel).length;out.fill[page]=fill();
   if(page==='log')out.logMotion=getComputedStyle(doc().querySelector('.megulit-backlog[data-open] .megulit-log-list')).animationDuration;}
  out.leak=localStorage.getItem('megulit-backlog-session');return out;})()`);
 assert.equal(shown.label,'背景样式');
 assert.deepEqual(shown.image,['surface','image','panel']);
 assert.deepEqual(shown.glass,['surface','glass','panel'],'毛玻璃 hides the picture sliders');
 assert.deepEqual(shown.both,['surface','image','glass','panel']);
 assert.deepEqual(shown.plain,['surface','panel']);
 assert.equal(shown.part,'glass');assert.match(shown.chip,/毛玻璃模糊/);assert.equal(shown.part2,'panel');
 assert.equal(shown.notes,2,'each shown group says what it changes');
 /* the caption line of the preview says how to use it; the layer is marked on the game's own menu */
 assert.equal(shown.cap,'先选上面的面板，指着哪条滑条，预览就标出它改的那一层');
 assert.equal(shown.inside,'glass','the real menu marks its glass layer');
 assert.equal(shown.drawn,false,'no drawn thumbnail');
 assert.equal(shown.surface,'glass');assert.ok(shown.tabs>=8,'the real category bar: '+shown.tabs);
 assert.equal(shown.log,4,'the real dialogue log with its lines');
 for(const [kind,f] of Object.entries(shown.fill)){assert.ok(f.text>=10.95,kind+': body text '+f.text.toFixed(2)+' px in the preview');assert.ok(f.covered,kind+': no empty sides');}assert.equal(shown.card,1,'the real lookup card');
 assert.equal(shown.leak,null,'the lines of the preview stay in the preview');
 assert.ok(parseFloat(shown.logMotion)>0,'the real dialogue log opens with its own animation, as in game: '+shown.logMotion);
 assert.equal((await saved()).panels['surfaces.menu'],'glass');
 /* 2026-12-08 acceptance: the preview was capped at 42% of the window height, so at 1360×860 the game screen was ~546 px wide in a
    927 px box and the panel's text ~5 px. The game screen now fills the box's width (1:1 at most), at every window size; the panels
    keep their own transitions; the box is the rounded glass card of the other Settings cards. */
 const size=async(w,h)=>{await browser.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
  return browser.evaluate(`(async()=>{document.querySelector('.settings-content [data-page=menu]').click();await __sleep(800);const p=document.querySelector('.sp-preview'),stage=p.querySelector('.sp-stage'),screen=stage.querySelector('.sp-real-screen');
   const doc=p.querySelector('iframe').contentDocument;await __wait(()=>doc.querySelector('.megulit-cn-dialog[open]'),'the menu');const s=stage.getBoundingClientRect(),r=screen.getBoundingClientRect(),m=doc.querySelector('.megulit-cn-dialog[open]');
   return {fill:r.width/s.width,scale:r.width/screen.offsetWidth,menu:m.getBoundingClientRect().width*r.width/screen.offsetWidth/s.width,radius:parseFloat(getComputedStyle(p).borderTopLeftRadius),card:(()=>{const c=document.createElement('div');c.className='ns-card';document.querySelector('.settings-content').append(c);const v=parseFloat(getComputedStyle(c).borderTopLeftRadius);c.remove();return v;})()};})()`);};
 for(const [w,h] of [[1360,860],[1280,720],[1920,1080]]){const fit=await size(w,h);
  assert.ok(fit.fill>.98,`${w}×${h}: the game screen fills the box's width: ${JSON.stringify(fit)}`);
  assert.ok(fit.scale>.75,`${w}×${h}: the panels are drawn at ≥75% of their size, so their text reads: ${JSON.stringify(fit)}`);
  assert.ok(fit.menu>=.4,`${w}×${h}: the Alt+T menu takes ≥40% of the box's width: ${JSON.stringify(fit)}`);
  assert.equal(fit.radius,fit.card,`the preview is the same rounded card as the other Settings cards: ${fit.radius} vs ${fit.card}`);assert.ok(fit.radius>=8,'the rounded card frame: '+fit.radius);}
});

test('主设置展示旧版注音行距，自动保存其他字段后仍能按显示值微调',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser,service}=await openSettings(t,'general',{lineHeight:.25,lineHeightMode:'offset',furigana:true});
 const change=async action=>browser.evaluate(`(async()=>{
  const form=__form(),line=form.elements.namedItem('lineHeight'),number=form.querySelector('[data-slider-number=lineHeight]');
  const edit=input=>{for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}));};
  ${action}
  await (await import('/settings-autosave.js')).flushSettings();
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  return {thumb:+line.value,number:+number.value,pitch:+document.querySelector('.sp-ja').style.lineHeight};
 })()`);
 const saved=async()=>{const data=await service.call({action:'settings_get'});return [data.values.text.lineHeight,data.lineHeightMode];};
 await browser.evaluate(`(async()=>{await __open('text');document.querySelector('.settings-content [data-page=spacing]').click();})()`);
 const opened=await change('');
 const kept=await change("const gap=form.elements.namedItem('gap');gap.value=1;edit(gap);");
 const raw=await saved();
 const plain=await change("form.elements.furigana.checked=false;edit(form.elements.furigana);");
 const ruby=await change("form.elements.furigana.checked=true;edit(form.elements.furigana);");
 const stillRaw=await saved();
 const raised=await change("number.value='0.90';edit(number);");
 const after=await saved();
 assert.deepEqual(opened,{thumb:.85,number:.85,pitch:2.8});
 assert.deepEqual(kept,opened);
 assert.deepEqual(raw,[.25,'offset']);
 assert.deepEqual(plain,{thumb:.25,number:.25,pitch:2.2});
 assert.deepEqual(ruby,opened);
 assert.deepEqual(stillRaw,raw);
 assert.deepEqual(raised,{thumb:.9,number:.9,pitch:2.85});
 assert.deepEqual(after,[.9,'pitch']);
});

test('文字与注音: the most used settings come first and the preview marks what a slider changes',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser}=await openSettings(t);
 const out=await browser.evaluate(`(async()=>{await __open('text');const tab=id=>{document.querySelector('.settings-content [data-page='+id+']').click();};
  const vis=k=>!!__form().elements.namedItem(k)?.closest('.settings-row')?.checkVisibility();
  tab('display');await __sleep(200);const res={tabs:document.querySelectorAll('.settings-content [data-page]').length,first:['display','japaneseSize','translationSize','translationWidth'].every(vis)};
  const guide=async key=>{__hover(key);await __sleep(250);const g=document.querySelector('.sp-guides');return g?{kind:g.dataset.kind,marks:g.children.length,label:[...g.children].map(c=>c.dataset.label).filter(Boolean)[0]||''}:null;};
  res.width=await guide('translationWidth');
  tab('spacing');await __sleep(300);
  res.groups=[...document.querySelectorAll('[data-page-panel=spacing] .sc-title')].map(h=>h.textContent);
  res.help=__form().elements.namedItem('gap').closest('.settings-row').querySelector('.settings-help')?.checkVisibility()?__form().elements.namedItem('gap').closest('.settings-row').querySelector('.settings-help').textContent:'';
  res.lines=await guide('lineHeight');res.gap=await guide('gap');res.pad=await guide('paddingX');res.letters=await guide('japaneseSpacingPx');
  __form().dispatchEvent(new PointerEvent('pointerleave'));await __sleep(250);res.cleared=!document.querySelector('.sp-guides');
  return res;})()`);
 assert.equal(out.tabs,6,'six tabs as before');assert.ok(out.first,'显示内容, both sizes and the line width are on the first tab');
 assert.deepEqual(out.groups,['日文','译文','两者之间与边距']);
 assert.match(out.help,/日文最后一行和译文第一行之间/,'each slider says what it changes');
 assert.deepEqual({kind:out.lines.kind,label:out.lines.label},{kind:'lines',label:'行距'});assert.ok(out.lines.marks>=1);
 assert.deepEqual(out.gap,{kind:'gap',marks:1,label:'日文与译文的间距'});
 assert.deepEqual(out.pad,{kind:'padX',marks:2,label:'左右边距'});
 assert.equal(out.letters.kind,'letters');assert.ok(out.letters.marks>=6);
 assert.equal(out.width.kind,'width');assert.equal(out.width.label,'换行宽度');
 assert.ok(out.cleared,'the marks go when the pointer leaves');
});

test('热键 rows use the settings row sizes at every 界面尺寸 and show the held modifiers',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser}=await openSettings(t);
 /* 界面尺寸 zooms the whole WebView (set_ui_zoom); CSS zoom on the page is the same scaling for a browser */
 const sizes=await browser.evaluate(`(async()=>{const out={};const px=el=>Math.round(el.getBoundingClientRect().height*10)/10;
  for(const zoom of [0.85,1,1.15,1.3]){document.documentElement.style.zoom=String(zoom);
   await __open('anki');const label=document.querySelector('.settings-content form .settings-row .settings-label'),help=document.querySelector('.settings-content form .settings-row .settings-help');
   const ref={label:getComputedStyle(label).fontSize,help:getComputedStyle(help).fontSize,labelLine:px(label.firstChild.parentElement)};
   await __open('hotkeys');const name=document.querySelector('.megu-hotkeys-name b'),small=document.querySelector('.megu-hotkeys-name small');
   out[zoom]={ref,hotkey:{label:getComputedStyle(name).fontSize,help:getComputedStyle(small).fontSize},ratio:name.getBoundingClientRect().height/parseFloat(getComputedStyle(name).lineHeight)};}
  document.documentElement.style.zoom='';return out;})()`);
 for(const [zoom,v] of Object.entries(sizes)){
  assert.equal(v.hotkey.label,v.ref.label,`hotkey name size at ${zoom}`);assert.equal(v.hotkey.help,v.ref.help,`hotkey help size at ${zoom}`);
  assert.ok(Math.abs(v.ratio-Number(zoom))<.03,`the hotkey rows scale with 界面尺寸 ${zoom}: ${v.ratio}`);
 }
 /* 2026-12-16 (#2454) settings row labels are the library's 14 (scale 12/14/17/22); the hotkey names follow them */
 assert.equal(sizes[1].hotkey.label,'14px');
 const held=await browser.evaluate(`(async()=>{await __open('hotkeys');document.querySelector('.megu-hotkeys-row[data-action=menu] [data-record]').click();await __sleep(100);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Control',code:'ControlLeft',ctrlKey:true,bubbles:true}));await __sleep(50);
  const row=document.querySelector('.megu-hotkeys-row[data-action=menu]');const a={chip:row.querySelector('[data-record]').textContent,msg:row.querySelector('.megu-hotkeys-msg').textContent};
  document.dispatchEvent(new KeyboardEvent('keyup',{key:'Control',code:'ControlLeft',bubbles:true}));await __sleep(50);const b=row.querySelector('.megu-hotkeys-msg').textContent;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));return {a,b};})()`);
 assert.match(held.a.chip,/按下按键或鼠标键/,'still waiting for the key');assert.equal(held.a.msg,'已按住 Ctrl，再按一个键');assert.equal(held.b,'');
});
