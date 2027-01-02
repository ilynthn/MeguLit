// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置页套用规范 (2026-12-07, docs/settings-design.md; owner: 「设置这边是真的乱的没边了」「好多东西都是盲操」「能配和确实需要真实可互动可视化
   即时反馈更好的地方就都加上」). The real web/ UI in headless Edge: 复习, 阅读历史, Anki 制卡 and 游戏库 are grouped and much shorter, every
   setting of the pages this change laid out is still found and shown from the search, switches and segmented choices save the
   same keys and values, and each page whose settings show elsewhere has a stage that follows the controls at once and lights
   the part a pointed-at setting changes; 朗读语音 plays a line when speed or volume changes. */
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
const SCOPES=['study','reader','anki','library','online'];
/* not on any page by design: 阅读历史保留天数 was retired (unify.css), the AI profile rows show only for their provider, 话者样式 ID is
   picked through 语音角色 */
const HIDDEN=new Set(['history_span','aivisSpeaker',
 /* 2026-12-08 settings nothing reads (web/settings-layout.js RETIRED), and the two filters now on 界面与常规 (settings-review-explained.test.cjs) */
 'word_review_count','sentence_review_count','word_sentence_count','only_review_translated','default_dictionary_sort','safe_examples','safe_cg']);

async function openSettings(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-settings-apply-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('megulit-settings-section','general')"});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(`(async()=>{const deadline=Date.now()+60000;window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
  window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
  window.__quiet=()=>document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
  window.__open=async id=>{__quiet();(await __wait(()=>document.querySelector('.settings-nav [data-section="'+id+'"]'),'the '+id+' button')).click();
   await __wait(()=>document.querySelector('.settings-nav [data-section="'+id+'"].active')&&document.querySelector('.settings-content [data-page-head="'+id+'"]')&&document.querySelector('.settings-content form'),id);await __sleep(500);__quiet();};
  window.__set=(name,value)=>{const e=document.querySelector('.settings-content form').elements.namedItem(name);if(e.type==='checkbox')e.checked=value;else e.value=value;
   e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
  await window.__megulitTest.navigate('settings');await __wait(()=>document.querySelector('.settings-nav [data-section].active'),'the settings');return 1;})()`);
 return {service,browser};
}
const saved=async(service,scope,ok)=>{let values;for(let i=0;i<100;i++){values=(await service.call({action:'settings_get',profile:''})).values[scope];if(ok(values))break;await new Promise(r=>setTimeout(r,100));}return values;};

test('复习, 阅读历史, Anki and 游戏库 are grouped, much shorter, and every setting is found and shown',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser}=await openSettings(t);
 /* how far each page has to be scrolled at 1920×1080. Before: 复习 0, 阅读历史 0, Anki 301, 游戏库 523 (both one setting per line
    with every help text in full); 复习 and 阅读历史 now carry 学习目标 and a live stage and still fit;
    Anki also opens with what Anki is and, with no Anki running as here, the 「连接 Anki」 hint above the word book (2026-12-12), and how cards are sorted into decks (2026-12-31) */
 const pages=await browser.evaluate(`(async()=>{const out={};for(const id of ['study','reader','anki','library']){await __open(id);const c=document.querySelector('.settings-content');let box=c;while(box&&!(/auto|scroll/.test(getComputedStyle(box).overflowY)&&box.scrollHeight>box.clientHeight-1))box=box.parentElement;
  out[id]={scroll:box?box.scrollHeight-box.clientHeight:0,groups:[...c.querySelectorAll('form .sc-group>.sc-title')].map(h=>h.textContent),stage:!!c.querySelector('.sc-stage')};}return out;})()`);
 const limits={study:40,reader:40,anki:220,library:340};
 for(const [id,limit] of Object.entries(limits))assert.ok(pages[id].scroll<=limit,`${id} scrolls ${pages[id].scroll} px, expected at most ${limit}: ${JSON.stringify(pages)}`);
 assert.deepEqual(Object.fromEntries(Object.entries(pages).map(([id,p])=>[id,[p.groups,p.stage]])),{
  study:[[],true],reader:[['保存','对话记录的样子'],true],anki:[['连接 Anki','存进哪个单词本','卡片带什么','背词时'],true],library:[['去哪找游戏','库里显示什么','帮 MeguLit 改进适配'],true]});
 /* every setting of these pages comes up in the search and, picked, is shown on its page */
 const list=fields.filter(f=>SCOPES.includes(f.scope)&&!HIDDEN.has(f.key)&&!/^leaderboard/.test(f.key)).map(f=>[f.key,f.label.zh]);
 const missing=await browser.evaluate(`(async()=>{const out=[];for(const [key,label] of ${JSON.stringify(list)}){__quiet();const s=document.querySelector('.settings-search');s.value=label;s.dispatchEvent(new Event('input'));
   const hit=[...document.querySelectorAll('.settings-search-results [data-result]')].find(b=>b.querySelector('span').textContent===label);if(!hit){out.push(key+': not found');continue;}hit.click();
   let row=null;for(let i=0;i<120&&!(row&&row.checkVisibility());i++){await __sleep(50);row=document.querySelector('.settings-content form.settings-compact')?.elements.namedItem(key)?.closest('.settings-row');}
   if(!row?.checkVisibility())out.push(key+': not shown');}
  return out;})()`);
 assert.deepEqual(missing,[]);
});

test('switch tiles and segmented choices save the same keys and values',{skip:!hasEdge,timeout:180000},async t=>{
 const {service,browser}=await openSettings(t);
 const reader=await browser.evaluate(`(async()=>{await __open('reader');
  /* the switch itself: a row's text does not toggle it (E255) */document.querySelector('.settings-content form').elements.namedItem('sentence_window_inverted').click();return 1;})()`);
 assert.equal(reader,1);
 assert.equal((await saved(service,'reader',v=>v.sentence_window_inverted===true)).sentence_window_inverted,true);
 await browser.evaluate(`(async()=>{await __open('library');document.querySelector('.settings-content form').elements.namedItem('autoSeries').click();return 1;})()`);
 assert.equal((await saved(service,'library',v=>v.autoSeries===false)).autoSeries,false);
});

test('the stages follow the controls at once and light what a setting changes',{skip:!hasEdge,timeout:240000},async t=>{
 const {browser}=await openSettings(t);
 const got=await browser.evaluate(`(async()=>{const out={},stage=()=>document.querySelector('.settings-content .sc-stage');
  await __open('lookup');__set('word_highlight_enabled',true);__set('underline_mined_words',true);__set('word_level_colors.1','#112233');__set('status_underline_width','3');
  const w=stage().querySelector('.pv-w[data-level="1"]'),ws=getComputedStyle(w);out.lookup=[ws.textDecorationLine,ws.textDecorationColor,ws.textDecorationThickness];
  __set('underline_mined_words',false);out.lookupOff=getComputedStyle(w).textDecorationLine;
  await __open('library');const row=document.querySelector('.settings-content form').elements.namedItem('autoSeries').closest('.settings-row');row.dispatchEvent(new PointerEvent('pointerenter'));
  out.hot=[...stage().querySelectorAll('.is-hot')].map(e=>e.dataset.part);row.dispatchEvent(new PointerEvent('pointerleave'));out.cold=stage().querySelectorAll('.is-hot').length;
  await __open('reader');__set('history_font_size','24');__set('sentence_window_inverted',true);const log=stage().querySelector('.pv-log');out.reader=[getComputedStyle(log).fontSize,log.classList.contains('is-inverted')];
  await __open('anki');__set('ankiAudio',false);__set('ankiDeck','日语');out.anki=[stage().querySelector('.pv-audio').classList.contains('is-off'),stage().querySelector('.pv-deck-name').textContent.includes('日语')];
  await __open('library');__set('autoSeries',false);out.library=stage().querySelector('.pv-series-note').textContent;
  await __open('dictionary');out.dictionary=stage().querySelector('[data-src=def]').textContent;
  return out;})()`);
 assert.deepEqual(got,{lookup:['underline','rgb(17, 34, 51)','3px'],lookupOff:'none',hot:['series'],cold:0,reader:['24px',true],anki:[true,true],library:'4 部分开显示',dictionary:'释义 · MOJi 辞書'});
});

/* 2026-12-08 owner: 「下划线到 1 以下还是不行，就是厚度没变化了」. Chromium draws text-decoration-thickness at no less than one device
   pixel, so every width under 1 came out as thick as 1. The stage's underline is captured at 0.3, 0.6, 1 and 2 (glyphs hidden, the stage given an opaque
   background; the red line's ink is how much redder than green each pixel got against the same word drawn at 0) and must get heavier at every step. */
test('标记下划线宽度 under 1 draws a visibly lighter underline than 1',{skip:!hasEdge,timeout:240000},async t=>{
 const {browser}=await openSettings(t);
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await browser.evaluate(`(async()=>{await __open('lookup');__set('word_highlight_enabled',true);__set('underline_mined_words',true);__set('word_level_colors.1','#d03030');
  const css=document.head.appendChild(document.createElement('style'));
  /* The stage is translucent glass over the blurred home picture, and what headless Edge composites behind it is not the same in
     every capture: with nothing animating and the width unchanged, the whole clip came out in two brightnesses (every pixel 2-3
     levels apart, 5 switches in 60 captures), which the red-minus-green sum counts as ink. The CI failures were the first width's
     two captures landing on different sides of that. An opaque stage leaves only the underline to differ (60 captures, one image). */
  /* as page rules, so they hold for a stage the page draws anew as well */
  css.textContent='.settings-content .sc-stage{background:#808080!important}.settings-content .sc-stage .pv-w[data-level="1"]{-webkit-text-fill-color:transparent!important}';return 1;})()`);
 /* the word at width 0 and at the width, captured back to back at the same place. The settings page rises in (g-enter, boot-rise) and
    the page may scroll while settings save, so each capture waits until no animation moves the word and it sits still for two frames */
 const capture=async width=>{const shot=[];for(const value of [0,width]){const rect=await browser.evaluate(`(async()=>{__set('status_underline_width','${value}');
   const w=document.querySelector('.settings-content .sc-stage .pv-w[data-level="1"]');w.scrollIntoView({block:'center',behavior:'instant'});
   const box=()=>{const b=w.getBoundingClientRect();return JSON.stringify({x:Math.floor(b.left),y:Math.floor(b.top),width:Math.ceil(b.width),height:Math.ceil(b.height)+12});};
   const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));let last='';
   for(const end=Date.now()+30000;;){await frame();const moving=document.getAnimations().some(a=>a.playState!=='finished'&&a.effect?.target?.contains?.(w)),now=box();
    if(!moving&&now===last)break;last=now;if(Date.now()>end)throw Error('Timed out waiting for the underline stage to stop moving: '+now);}
   const b=w.getBoundingClientRect(),top=document.elementFromPoint(b.left+b.width/2,b.bottom-1),css=getComputedStyle(w);
   (window.__drawn||=[]).push(['${value}',css.textDecorationLine,css.textDecorationThickness,css.textDecorationColor,top===w?'on top':'under '+top?.tagName+'.'+top?.className].join(' '));
   return JSON.parse(last);})()`);
  if(shot[0])assert.deepEqual(rect,shot[0].rect,`the word stayed in place between the width 0 and width ${width} captures`);
  shot.push({rect,data:(await browser.send('Page.captureScreenshot',{format:'png',clip:{...rect,scale:1}})).data});}
  return shot.map(s=>s.data);};
 const shots={};for(const width of [0.3,0.6,1,2])shots[width]=await capture(width);
 const ink=await browser.evaluate(`(async()=>{const pixels=async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);return g.getImageData(0,0,c.width,c.height).data;};
  const shots=${JSON.stringify(shots)},out={};
  for(const [width,[blank,data]] of Object.entries(shots)){const base=await pixels(blank),p=await pixels(data);let sum=0;for(let i=0;i<p.length;i+=4)sum+=(p[i]-p[i+1])-(base[i]-base[i+1]);out[width]=sum;}
  return out;})()`);
 assert.ok(ink['0.3']>0,`0.3 still draws a line: ${JSON.stringify(ink)}, drawn as ${await browser.evaluate('JSON.stringify(window.__drawn)')}`);
 assert.ok(ink['0.3']<ink['0.6']&&ink['0.6']<ink['1']&&ink['1']<ink['2'],'underline ink grows with the width: '+JSON.stringify(ink));
});

test('朗读语音 plays a line when speed or volume changes, once voices are loaded',{skip:!hasEdge,timeout:180000},async t=>{
 const {browser}=await openSettings(t);
 const clicks=await browser.evaluate(`(async()=>{await __open('speech');const c=document.querySelector('.settings-content'),preview=c.querySelector('[data-preview]'),voice=c.querySelector('[data-voice]');
  let n=0;preview.addEventListener('click',e=>{n++;e.stopImmediatePropagation();},true);
  __set('aivisSpeed','1.2');const before=n;voice.disabled=false;__set('aivisSpeed','1.3');__set('aivisVolume','0.5');
  return {without:before,with:n-before,note:c.querySelector('.pv-auto')?.textContent};})()`);
 assert.deepEqual(clicks,{without:0,with:2,note:'改语速、音量后自动试听一句'});
});
