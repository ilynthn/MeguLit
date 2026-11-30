// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { startEdge } = require('./library-views-perf.cjs');
const web = path.join(__dirname, '..', 'web');
const edgeInstalled = [
  process.env.MEGULIT_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].some(file => file && fs.existsSync(file));
const html = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/daily.css"><link data-novel-style rel="stylesheet" href="/novel.css"><style>body{margin:0}#host{height:100vh}</style><div id="host"></div><main id="main"></main><script type="module" src="/test.mjs"></script>';
const jpParagraphs = ['夕凪図書館に着いた。時計塔へ向かう途中で見えた屋根の向こうには、細い川と石畳の道が続き、遠くの坂の上には朝日に染まった家々が並んでいた。', '橋を渡った。'];
const js = [
 "import {openReader} from '/novel-reader.js'; import {paintDiscoveryDetail,discoverMessages} from '/novel-discover.js'; import {mountNovel} from '/novel-page.js';",
 "const h=document.getElementById('host');",
 "const esc=s=>String(s??''); const w=new Proxy({}, {get:(_x,k)=>k==='chapters'?n=>n:String(k)});",
 "const paragraphs=Array.from({length:50},(_,i)=>'Paragraph '+i+'. '+'A short sentence of test reading material. '.repeat(10));",
 "const calls=[];window.calls=calls; let illustrated=false; let acceptChapter; let acceptImage; const waitingImages=new Map();",
 "window.releaseChapter=()=>acceptChapter(); window.releaseImage=(name='fixture.png',color='#173458')=>{const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=3200;const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,2400,3200);waitingImages.get(name)({mime:'image/png',data:canvas.toDataURL().split(',')[1]});};",
 "const api=async (action,args)=>{calls.push([action,args]);switch(action){case 'novel_detail':return illustrated==='bilingual'?{book:{languages:'ja',chapterCount:1},editions:[{languages:'zh',format:'epub'}]}:{book:{languages:'en',chapterCount:3}};case 'novel_bookmarks':return [];case 'novel_chapter':if(illustrated===true&&args.index===1)await new Promise(resolve=>acceptChapter=resolve);return {idx:args.index,paragraphs:illustrated==='bilingual'?"+JSON.stringify(jpParagraphs)+":(illustrated==='adjacent'?[]:illustrated&&args.index===0?paragraphs.slice(0,1):paragraphs).map(text=>'CH'+args.index+' '+text),images:illustrated==='adjacent'&&args.index===0?[{after:0,file:'first.png'},{after:0,file:'second.png'}]:illustrated===true&&args.index===1?[{after:0,file:'fixture.png'}]:[]};case 'novel_bilingual':return {available:true,sentences:{'0:10':'向时钟塔走去。','0:0':'到了夕凪图书馆。','1:0':'过了桥。'}};case 'daily_translate':if(args.mode==='google') await new Promise(resolve=>{window.releaseTranslation=resolve;});return {texts:args.texts.map(text=>args.mode ? args.mode+' '+text : '默认译文：'+text)};case 'novel_image':return new Promise(resolve=>{acceptImage=resolve;waitingImages.set(args.name,resolve);});default:return {};}};",
 "window.mount=async (turn,hasIllustration=false,position={})=>{window.reader?.exit();illustrated=hasIllustration;acceptChapter=acceptImage=null;waitingImages.clear();if(!position.keepPrefs)localStorage.setItem('megulit-novel-reader',JSON.stringify({turn,spread:'single'}));window.reader=await openReader(h,{api,esc,w,id:'fixture',...position,toast:message=>{window.err=message},onExit:()=>h.replaceChildren()});};",
 "window.turnState=()=>{const r=h.querySelector('.novel-reader'),b=r.querySelector('[data-nr-body]');return {x:Number(/-?[0-9.]+/.exec(b.style.transform)?.[0]||0),active:r.getAnimations({subtree:true}).length,first:b.querySelector('p')?.textContent.slice(0,3),paper:getComputedStyle(r).backgroundColor,ink:getComputedStyle(r).color}};",
 "window.mountRuby=async (reset,embedded=true,language=embedded?'jpn':'ja')=>{window.reader?.exit();if(reset)localStorage.removeItem('megulit-novel-reader');window.rubyCalls=0;const api=async (action,args)=>{if(action==='novel_annotate')window.rubyCalls++;if(action==='speech_preview'){window.voicePhrase=args.text;return {};}if(action==='novel_detail')return {book:{languages:language,chapterCount:1}};if(action==='novel_bookmarks')return [];if(action==='novel_chapter')return {idx:0,paragraphs:['図書館（としょかん）（ここ）へ行く。'],ruby:embedded?[[[0,3,'としょかん',10]]]:undefined};if(action==='novel_annotate')return {available:true,paragraphs:embedded?[[[0,3,'としょかん',10],[15,16,'い']]]:[[[15,16,'い']]],words:[[[0,2],[2,3],[4,9],[15,17]]]};return {};};window.reader=await openReader(h,{api,esc,w,id:'ruby',toast:message=>{window.err=message},onExit:()=>h.replaceChildren()});};",
 `window.mountLongSpeech=async()=>{
   window.reader?.exit();
   localStorage.removeItem('megulit-novel-reader');
   const longLine=window.longSpeechText='山道を歩く'.repeat(24)+'。'+'川の音を聞く'.repeat(21)+'、'+'雲の流れを眺める'.repeat(26)+'終';
   const originalAudio=window.Audio;
   let current;
   window.speechRequests=[];window.speechPlayed=[];window.speechPaused=0;
   window.finishClip=()=>current.dispatchEvent(new Event('ended'));
   window.Audio=class extends EventTarget{
     constructor(src){super();this.index=Number(atob(src.split(',')[1]));}
     play(){current=this;window.speechPlayed.push(this.index);return Promise.resolve();}
     pause(){window.speechPaused++;}
   };
   const api=async(action,args)=>{
     if(action==='novel_detail')return {book:{languages:'ja',chapterCount:1}};
     if(action==='novel_bookmarks')return [];
     if(action==='novel_chapter')return {idx:0,paragraphs:[longLine]};
     if(action==='speech_preview'){
       if(args.text.length>200)throw Error('INVALID_PREVIEW_TEXT');
       return {data:btoa(String(window.speechRequests.push(args.text)-1))};
     }
     return {};
   };
   window.reader=await openReader(h,{api,esc,w,id:'speech',toast:message=>{window.err=message},
     onExit:()=>{window.Audio=originalAudio;h.replaceChildren();}});
 };`,
 "window.wheel=(dy)=>h.querySelector('[data-nr-stage]').dispatchEvent(new WheelEvent('wheel',{deltaY:dy,bubbles:true,cancelable:true}));",
 "window.key=(key,repeat=false)=>window.dispatchEvent(new KeyboardEvent('keydown',{key,repeat,cancelable:true}));",
 "window.glyph=(i)=>{const word=h.querySelectorAll('p:first-of-type .nr-word')[i],r=word.getBoundingClientRect();return {x:r.x+r.width*.44,y:r.y+r.height/2};};",
 "window.panelTitle=()=>h.querySelector('.nr-pop strong')?.textContent||'';",
 "window.hasReader=()=>Boolean(h.querySelector('.novel-reader'));",
 "window.hasHighlight=()=>Boolean(h.querySelector('.nr-selection-layer span')); window.picture=()=>h.querySelector('.nr-viewport figure :is(img,canvas)'); window.picturePending=()=>typeof acceptImage==='function'; window.adjacentRequests=()=>[...waitingImages.keys()];",
 "window.unhandled=[];window.addEventListener('unhandledrejection',event=>window.unhandled.push(event.reason?.message));window.addEventListener('error',event=>window.unhandled.push(event.error?.stack));",
 "window.versionFixture=()=>{window.reader?.exit();const editions=[{id:'1',hash:'aaa111',title:'Clock 2',language:'Japanese',extension:'epub',downloadable:true},{id:'2',hash:'bbb222',title:'时钟 第二卷',language:'Chinese',extension:'epub',downloadable:true}];let controller;window.chosenDownload=null;const run=book=>{controller?.abort();controller=new AbortController();const service=async(action,args)=>{if(action==='novel_source_editions')return {books:editions};if(action==='novel_source_download_start'){window.chosenDownload=args;return {phase:'done',bookId:'fixture'};}if(action==='novel_source_download_status')return {phase:'idle'};return {};};paintDiscoveryDetail(h,{selection:{origin:'https://books.example.org',provider:'book-site',book,editions},signal:controller.signal,api:service,esc,w:discoverMessages('zh'),locale:'zh',backButton:()=>'<button data-nv-back>Back</button>',onImported:()=>{},onEdition:run});};run(editions[0]);};",
 "window.mountShelfFixture=async view=>{window.disposeShelf?.();localStorage.setItem('megulit-novel-view',view);const rows=[{id:'v1',title:'夢のシリーズ 1'},{id:'v2',title:'夢のシリーズ 2'}].map(book=>({...book,author:'作家',format:'epub',chapterCount:1,chars:30}));const api=async action=>action==='novel_shelf'?{books:rows,collections:[{id:'collection-test',title:'夢のシリーズ',books:['v1','v2']}]}:{};window.disposeShelf=await mountNovel(document.querySelector('#main'),{api,invoke:async()=>{},esc,locale:'zh',toast:()=>{}});};",
 "window.mountEditionShelf=async()=>{window.disposeShelf?.();localStorage.setItem('megulit-novel-view','list');h.hidden=true;const editions=[{id:'jp',title:'山の図書館',languages:'ja',format:'epub'},{id:'cn',title:'山间图书馆',languages:'zh',format:'epub'}];const api=async(action,args)=>{if(action==='novel_shelf')return {books:[{...editions[0],chapterCount:1,chars:15,editions}]};if(action==='novel_detail'){if(args.id==='cn')await new Promise(resolve=>{window.releaseEdition=resolve;});return {book:{...editions.find(book=>book.id===args.id),chapterCount:1,chars:15,localPath:'fixture.epub'},editions,chapters:[{idx:0,title:args.id,chars:15}]};}return {};};window.disposeShelf=await mountNovel(document.querySelector('#main'),{api,invoke:async()=>{},esc,locale:'zh',toast:()=>{}});};",
 "window.dragFixture=async (view,newVolume=false)=>{window.disposeShelf?.();h.replaceChildren();h.hidden=true;const main=document.querySelector('#main');main.style.cssText='height:100vh;overflow:auto';localStorage.setItem('megulit-novel-view',view);const titles=['Alpha','Bravo','Charlie','Delta','Series 1','Series 2'];if(newVolume)titles.push('Series 3','Echo');const rows=titles.map((title,index)=>({id:'drag-'+index,title,author:'Writer',format:'epub',chapterCount:2,chars:500}));const series=['drag-4','drag-5'];if(newVolume)series.push('drag-6');const api=async action=>action==='novel_shelf'?{books:rows,collections:[{id:'drag-series',title:'Series',books:series}]}:{};window.disposeShelf=await mountNovel(main,{api,invoke:async()=>{},esc,locale:'zh',toast:()=>{}});};",
 "window.wrapFixture=async (view,light=false,width=300,height=200)=>{window.disposeShelf?.();const main=document.querySelector('#main');localStorage.setItem('megulit-novel-view',view);const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');ctx.fillStyle='#9d2125';ctx.fillRect(0,0,140,200);ctx.fillStyle=light?'#eee':'#151515';ctx.fillRect(140,0,20,200);ctx.fillStyle='#23853c';ctx.fillRect(160,0,140,200);const book={id:'wrap',title:'Wrap',cover:canvas.toDataURL(),format:'epub',chapterCount:1,chars:90};const api=async action=>action==='novel_shelf'?{books:[book]}:{book,seconds:0,images:[],chapters:[]};window.wrapSource=book.cover;window.disposeShelf=await mountNovel(main,{api,invoke:async()=>{},esc,locale:'zh',toast:()=>{}});};",
 "window.ready=true;",
].join('\n');
const files=new Set(['novel.css','novel-reader.js','novel-reader-controls.js','novel-reader-turn.js','novel-reader-image-worker.js','novel-reader-selection.js','novel-discover.js','novel-i18n.js','novel-page.js','novel-online.js','novel-shelf.js','novel-shelf-drag.js','novel-flow-liquid.js','novel-pdf-reader.js','novel-pdf-settings.js','novel-pdf-favorites.js','novel-comic.js','novel-comic-layout.js','capsule-spring.js','game-reception.js','synopsis-view.js','novel-web.js','daily-view.js','novel-source-look.js','novel-reader-type.js']);
const server = http.createServer((req,res) => {
 if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html);return;}
 if(req.url==='/test.mjs'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(js);return;}
 const file=req.url.slice(1);
 if(!files.has(file)&&file!=='daily.css'){res.writeHead(404).end();return;}
 res.writeHead(200,{'Content-Type':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'});
 fs.createReadStream(path.join(web,file)).pipe(res);
});
test('文库点读、选句、Escape 和三种翻页模式', { skip: !edgeInstalled && 'Edge not installed', timeout: 60000 }, async () => {
 const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-reader-regression-'));
 let browser;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await startEdge(path.join(temp, 'edge'));
  await browser.send('Emulation.setDeviceMetricsOverride',{width:940,height:760,deviceScaleFactor:1,mobile:false});
  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline && !await browser.evaluate('window.ready===true')) await sleep(100);
  assert.equal(await browser.evaluate('window.ready===true'), true);
  await browser.evaluate('(async()=>{await mount("curl");return true})()');
  const entry = 'document.querySelector(".nr-entry-progress")';
  assert.match(await browser.evaluate(`${entry}.querySelector('strong').textContent`), /^第 1 章 · 第 1 \/ \d+ 页$/);
  assert.deepEqual(await browser.evaluate(`[${entry}.getAttribute('role'),
    ${entry}.querySelector('.nr-entry-percent').textContent, getComputedStyle(${entry}).pointerEvents]`),
    ['status','0%','none']);
  assert.deepEqual(await browser.evaluate(`[getComputedStyle(${entry}).left,getComputedStyle(${entry}).borderRadius]`),
    ['0px','0px'], '新阅读位置提示紧贴左边并使用直角');
  const first=await browser.evaluate('glyph(1)');
  const last=await browser.evaluate('glyph(4)');
  const mouse=(type,point,button='none',buttons=0)=>browser.send('Input.dispatchMouseEvent',{type,...point,button,buttons,clickCount:1});
  await mouse('mousePressed',first,'left',1);
  await mouse('mouseReleased',first,'left');
  await sleep(70);
  assert.equal(await browser.evaluate('panelTitle()'),'Paragraph',JSON.stringify(await browser.evaluate('window.unhandled')));
  await browser.evaluate('key("Escape");key("Escape",true)');
  assert.equal(await browser.evaluate('panelTitle()'),'');
  assert.equal(await browser.evaluate('hasReader()'),true);
  await mouse('mousePressed',first,'left',1);
  await mouse('mouseMoved',last,'none',1);
  await mouse('mouseReleased',last,'left');
  await sleep(70);
  assert.equal(await browser.evaluate('panelTitle()'),'sentence');
  assert.equal(await browser.evaluate('hasHighlight()'),true);
  assert.deepEqual(await browser.evaluate('window.unhandled'),[]);
  for(const mode of ['slide','fade','curl']){
    assert.equal(await browser.evaluate('(async()=>{await mount("'+mode+'");return !!window.reader})()'),true);
    const steps=await browser.evaluate('(()=>{const a=turnState();wheel(100);const b=turnState();wheel(100);const c=turnState();key("ArrowRight",true);return [a,b,c,turnState()]})()');
    assert(await browser.evaluate('document.querySelectorAll(".nr-page-turn [data-off]").length < 15'),
      mode+' animated only the visible page instead of the chapter');
    assert(steps[1].x<0,mode+' accepted the first input immediately');
    assert.equal(steps[2].x,steps[1].x*2,mode+' accepted the second input immediately');
    assert.equal(steps[3].x,steps[2].x,mode+' ignored repeated keydown');
    assert(steps[1].active>0,mode+' animated with the page switch');
    await sleep(365);
    assert.equal((await browser.evaluate('turnState()')).x,steps[2].x,mode+' did not replay delayed inputs');
    assert.equal(await browser.evaluate('turnState().active'),0,mode+' released its transition after the burst');
    const smooth=await browser.evaluate('(()=>{const a=turnState();wheel(-12);wheel(-14);wheel(-16);wheel(-8);const b=turnState();return [a,b]})()');
    assert.equal(smooth[1].x,steps[1].x,mode+' smooth input and inertial tail caused one page');
    await browser.evaluate('key("ArrowRight")');
    await browser.evaluate('key("a")');
    const colors=await browser.evaluate('(()=>{document.querySelector("[data-setting=paper][data-value=night]").click();return turnState()})()');
    assert.equal(colors.paper,'rgb(20, 18, 22)');
    assert.equal(colors.ink,'rgb(215, 210, 204)');
    assert.equal(colors.x,steps[2].x);
    await browser.evaluate('key("Escape")');
    await browser.evaluate('key("End")');
    await browser.evaluate('key("ArrowRight")');
    for(let i=0;i<25&&(await browser.evaluate('turnState()')).first!=='CH1';i++)await sleep(20);
    assert.equal((await browser.evaluate('turnState()')).first,'CH1');
    assert.equal((await browser.evaluate('turnState()')).x,0);
    await browser.evaluate('key("ArrowLeft")');
    for(let i=0;i<25&&(await browser.evaluate('turnState()')).first!=='CH0';i++)await sleep(20);
    assert.equal((await browser.evaluate('turnState()')).first,'CH0');
    assert((await browser.evaluate('turnState()')).x<0);
  }
  await browser.evaluate('(async()=>{await mount("slide",false,{chapterIdx:1,startPage:2});key("a");return true})()');
  const initial = await browser.evaluate(`[${entry}.querySelector('strong').textContent,${entry}.querySelector('.nr-entry-percent').textContent]`);
  const resume = /^第 2 章 · 第 3 \/ (\d+) 页$/.exec(initial[0]);
  assert(resume, '进入阅读器显示恢复的章节和页码');
  assert.equal(initial[1], Math.round((1 + 2 / Number(resume[1])) / 3 * 100)+'%');
  const sizeState = `(() => {
    const slider = document.querySelector('[data-reader-size]');
    const root = document.querySelector('.novel-reader');
    return [slider.value, slider.nextElementSibling.value, slider.style.getPropertyValue('--v'),
      slider.style.getPropertyValue('--range-fill'), root.style.getPropertyValue('--nr-size')];
  })()`;
  const settledSize = await browser.evaluate(`(() => {
    const more = document.querySelector('[data-font-step="1"]');
    const slider = document.querySelector('[data-reader-size]');
    more.click();
    const firstStep = ${sizeState};
    slider.value = '27';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    return [firstStep, ${sizeState}];
  })()`);
  assert.deepEqual(settledSize, [
    ['20','20px',String(5/15*100)+'%',String(5/15*100)+'%','19px'],
    ['27','27px','80%','80%','19px']
  ], '按钮与滑块及时同步，拖动期间合并正文重排');
  for(let i=0;i<20&&(await browser.evaluate(sizeState))[4]!=='27px';i++) await sleep(20);
  assert.equal((await browser.evaluate(sizeState))[4], '27px');
  await browser.evaluate(`document.querySelector('[data-setting="typography"]').click();`);
  await browser.evaluate(`(() => {
    const size = document.querySelector('[data-type-field="size"] input');
    size.value = '30';
    size.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.nr-custom-back').click();
  })()`);
  assert.deepEqual(await browser.evaluate(sizeState), ['30','30px','100%','100%','30px'], '详细排版与主题设置使用同一字号');
  assert.equal(await browser.evaluate('document.querySelector(\'[data-font-step="1"]\').disabled'), true);
  await browser.evaluate('key("Escape");key("ArrowRight")');
  assert.equal(await browser.evaluate(`${entry}.querySelector('strong').textContent`), initial[0], '翻页期间仅显示原进场提示');
  const dismissDeadline = Date.now() + 4500;
  while (Date.now() < dismissDeadline && await browser.evaluate(`Boolean(${entry})`)) await sleep(80);
  assert.equal(await browser.evaluate(`Boolean(${entry})`), false, '进场提示自动收起');
  assert.deepEqual(await browser.evaluate(`(() => {
    const exit = document.querySelector('.nr-exit-trigger');
    const menu = document.querySelector('.nr-menu-trigger');
    menu.click();
    const a = exit.getBoundingClientRect();
    const b = menu.getBoundingClientRect();
    const frame = exit.closest('.nr-reader-ui').getBoundingClientRect();
    const result = [a.right === b.right, a.width === a.height && a.width === b.width,
      a.bottom < b.top && Math.abs((a.top - frame.top) - (frame.bottom - b.bottom)) < 1];
    exit.click();
    return result.concat(hasReader());
  })()`), [true,true,true,false], '退出按钮放在右上角，与右下角菜单纵向对齐，打开菜单时也能直接退出');
  await browser.evaluate(`(async()=>{
    const actions = window.fullscreenActions = [];
    const windowAction = async action => actions.push(action);
    await mount('slide',false,{windowAction});
    document.querySelector('[data-reader-action=full]').click();
    document.querySelector('.nr-exit-trigger').click();
    await mount('slide',false,{windowAction,keepPrefs:true});
    return true;
  })()`);
  assert.equal(await browser.evaluate('document.querySelector("#host").classList.contains("nr-fullscreen")'),true);
  assert.deepEqual(await browser.evaluate('fullscreenActions'),['fullscreen_on','fullscreen_off','fullscreen_on'],
    '退出阅读器释放全屏窗口，再进入保留上次选择');
  await browser.evaluate('document.querySelector(".nr-exit-trigger").click()');
  await browser.evaluate('(async()=>{await mount("curl",true);return !!window.reader})()');
  await browser.evaluate('wheel(100);wheel(100);wheel(100);releaseChapter()');
  for(let i=0;i<25&&(await browser.evaluate('turnState()')).first!=='CH1';i++)await sleep(20);
  const afterBurst=await browser.evaluate('turnState()');
  assert.equal(afterBurst.first,'CH1','an unfinished illustration did not block the next chapter');
  assert(afterBurst.x<0,'turns during the chapter request were applied');
  const pageAfter=await browser.evaluate('turnState().x');
  await browser.evaluate('key("Home")');
  for(let i=0;i<25&&!await browser.evaluate('picturePending()');i++)await sleep(20);
  await browser.evaluate('releaseImage()');
  for(let i=0;i<25&&!await browser.evaluate('Boolean(picture()?.matches("canvas") || picture()?.complete)');i++)await sleep(20);
  assert.equal(await browser.evaluate('Boolean(picture()?.naturalWidth || picture()?.width)'),true,'the high-resolution illustration arrived in its page');
  assert.equal(await browser.evaluate('turnState().x'),0,'decoding the picture did not move the reader');
  await browser.evaluate('wheel(100);wheel(100)');
  assert.equal(await browser.evaluate('turnState().x'),pageAfter,'the same inputs returned to the same page after loading the image');

  await browser.evaluate('(async()=>{await mount("fade","adjacent");return true})()');
  for (let i=0;i<20&&(await browser.evaluate('adjacentRequests()')).length<2;i++) await sleep(20);
  assert.deepEqual(await browser.evaluate('adjacentRequests()'),['first.png','second.png'],
    'both adjacent illustrations began loading before either one decoded');
  await browser.evaluate(`releaseImage('second.png','#da5534'); releaseImage('first.png','#173458')`);
  for (let i=0;i<35&&(await browser.evaluate('document.querySelectorAll(".nr-viewport figure canvas").length'))<2;i++) await sleep(20);
  assert.equal(await browser.evaluate('document.querySelectorAll(".nr-viewport figure canvas").length'),2,
    'both illustration surfaces were prepared before turning');
  assert.equal(await browser.evaluate('getComputedStyle(picture()).boxShadow'),'none','illustrations have no simulated drop shadow');
  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  const visible = await browser.evaluate(`(()=>{
    const viewport=document.querySelector('.nr-viewport');
    const atCenter=()=>document.elementFromPoint(innerWidth/2,160)?.closest('figure')?.dataset.nrImg;
    const turns=[];
    for(const input of [100,-100,100,-100]){
      wheel(input);
      const fade=viewport.getAnimations()[0];
      if(fade){fade.pause();fade.currentTime=32;}
      const leaving=viewport.querySelector('canvas').getAnimations()[0] || [...viewport.querySelectorAll('canvas')].at(-1).getAnimations()[0];
      if(leaving){leaving.pause();leaving.currentTime=32;}
      const prior=leaving?.effect.target;
      turns.push({file:atCenter(),opacity:Number(getComputedStyle(viewport).opacity),outgoing:prior&&Number(getComputedStyle(prior).opacity)});
    }
    return turns;
  })()`);
  assert.deepEqual(visible.map(turn=>turn.file),['second.png','first.png','second.png','first.png'],
    'every input selected the correct illustration in that input frame');
  assert(visible.every(turn=>turn.opacity<.85),'quick fade-ins remained visible on consecutive turns');
  assert(visible.every(turn=>turn.outgoing>0 && turn.outgoing<.88),'the previous illustration faded out on its existing surface');
  const samplePaint = async () => {
    const {data} = await browser.send('Page.captureScreenshot',{format:'png',clip:{x:465,y:155,width:10,height:10,scale:1}});
    return browser.evaluate(`(async()=>{
      const image=new Image();
      image.src="data:image/png;base64,${data}";
      await image.decode();
      const canvas=document.createElement("canvas");
      const ctx=canvas.getContext("2d");
      ctx.drawImage(image,0,0);
      return [...ctx.getImageData(5,5,1,1).data].slice(0,3);
    })()`);
  };
  const blended = await samplePaint();
  await browser.evaluate('document.querySelector(".nr-viewport").getAnimations({subtree:true}).forEach(animation=>animation.finish())');
  const settled = await samplePaint();
  assert.deepEqual(settled,[23,52,88],'the final painted page contains the original blue illustration');
  assert(blended[0]>settled[0]+35 && blended[2]<200,'the captured in-between frame blends the outgoing orange illustration with the blue destination');
  await browser.evaluate('(async()=>{await mount("slide","bilingual");calls.length=0;return true})()');
  const sourceLayout = `(()=>{
    const paragraph=document.querySelector('.nr-body p');
    const box=paragraph.getBoundingClientRect();
    return {indent:getComputedStyle(paragraph).textIndent,wordBoxes:[...paragraph.querySelectorAll('.nr-word')].map(word=>{
      const rect=word.getBoundingClientRect();
      return [rect.x-box.x,rect.y-box.y,rect.width,rect.height];
    })};
  })()`;
  const originalLayout = await browser.evaluate(sourceLayout);
  assert(new Set(originalLayout.wordBoxes.map(([, y]) => y)).size > 1, 'the source paragraph wraps naturally');
  await browser.evaluate('document.querySelector("[data-reader-action=language]").click()');
  const pairs = 'Array.from(document.querySelectorAll(".nr-body p[data-i]")).map(para=>[para.textContent,para.nextElementSibling?.closest("[data-nr-translation]")?.textContent])';
  for(let i=0;i<40&&!(await browser.evaluate(pairs))[0]?.[1];i++) await sleep(20);
  assert.deepEqual(await browser.evaluate(pairs), [[jpParagraphs[0],'到了夕凪图书馆。向时钟塔走去。'],[jpParagraphs[1],'过了桥。']],
    'each original paragraph keeps all its sentences and is followed by a single combined translation');
  assert.deepEqual(await browser.evaluate(sourceLayout), originalLayout, 'bilingual mode preserves the original line breaks and indentation');
  assert.equal(await browser.evaluate('Boolean(document.querySelector(".nr-translation"))'),false);
  assert.equal(await browser.evaluate('calls.filter(item=>item[0]==="daily_translate").length'),0,'offline mode did not call the software translator');
  const dragSentence = async (first, last) => {
    await mouse('mousePressed',first,'left',1);
    await mouse('mouseMoved',last,'none',1);
    await mouse('mouseReleased',last,'left');
  };
  await dragSentence(await browser.evaluate('glyph(0)'), await browser.evaluate('glyph(2)'));
  const selectionTranslation = await browser.evaluate('calls.find(item=>item[0]==="daily_translate")?.[1] || null');
  assert.equal(selectionTranslation?.texts[0], await browser.evaluate('document.querySelector(".nr-card-text")?.textContent'),
    '学习面板只翻译实际选中的文字');
  assert.equal(selectionTranslation.mode, undefined, '学习面板使用软件默认翻译');
  assert.equal(await browser.evaluate('document.querySelector(".nr-card-trans")?.textContent'), '默认译文：'+selectionTranslation.texts[0]);
  assert.deepEqual(await browser.evaluate(`(()=>{
    const card=document.querySelector('.nr-pop'), mark=document.querySelector('.nr-selection-layer span');
    const a=card.getBoundingClientRect(),b=mark.getBoundingClientRect();
    return [Number(getComputedStyle(card).zIndex)>Number(getComputedStyle(mark.parentNode).zIndex),
      a.right<=b.left || a.left>=b.right || a.bottom<=b.top || a.top>=b.bottom,
      a.left>=0 && a.top>=0 && a.right<=innerWidth && a.bottom<=innerHeight];
  })()`), [true,true,true], '学习面板压在高亮之上，能避开选区时不遮挡选区');
  await browser.evaluate('key("Escape")');
  await browser.evaluate('key("a");document.querySelector("[data-setting=custom]").click()');
  assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll("[data-setting=translationSource]"),button=>button.dataset.value)'),
    ['edition','google','model','api'], 'custom settings show all four translation modes');
  const selectTranslation = mode => browser.evaluate(`document.querySelector('[data-setting=translationSource][data-value="${mode}"]').click()`);
  await selectTranslation('google');
  assert(await browser.evaluate('Array.from(document.querySelectorAll(".nr-paragraph-translation")).every(span=>!span.hidden&&!span.textContent&&span.clientHeight>0)'),
    'waiting translations already occupy one line per source paragraph');
  const callsFor = mode => browser.evaluate(`calls.filter(([action,args])=>action==='daily_translate'&&args.mode==='${mode}').at(-1)?.[1].texts`);
  for(let i=0;i<60&&!await callsFor('google');i++) await sleep(25);
  assert.deepEqual(await callsFor('google'),jpParagraphs);
  for(const mode of ['model','api']){
    await selectTranslation(mode);
    for(let i=0;i<60&&!(await browser.evaluate(pairs))[0]?.[1]?.startsWith(mode+' ');i++) await sleep(25);
    assert.deepEqual(await callsFor(mode),jpParagraphs);
    assert.deepEqual((await browser.evaluate(pairs)).map(pair=>pair[1]),jpParagraphs.map(text=>mode+' '+text));
  }
  await browser.evaluate('releaseTranslation()');
  await sleep(160);
  assert.equal((await browser.evaluate(pairs))[0][1], 'api '+jpParagraphs[0], 'a late result cannot overwrite the selected mode');
  await browser.evaluate('key("Escape")');
  await browser.evaluate('(async()=>{await mountRuby(true,false);return true})()');
  for (let i=0;i<60&&!await browser.evaluate('Boolean(document.querySelector(".nr-body rt"))');i++) await sleep(20);
  assert.equal(await browser.evaluate('document.querySelector(".nr-body rt")?.textContent'), 'い',
    '无插图的正文页也能应用自动注音');
  assert.deepEqual(await browser.evaluate('window.unhandled'), []);

  await browser.evaluate('(async()=>{await mountRuby(true);key("a");return true})()');
  const rubySwitch = 'document.querySelector("[data-reader-ruby]")';
  const openCustom = 'document.querySelector("[data-setting=custom]").click()';
  assert.equal(await browser.evaluate(`Boolean(${rubySwitch})`), false);
  await browser.evaluate(openCustom);
  const rubyReading = 'document.querySelector(".nr-body rt")';
  assert.equal(await browser.evaluate(`${rubyReading}?.textContent`), 'としょかん', '原书注音跨分词边界且直接出现在汉字上方');
  assert.equal(await browser.evaluate(`${rubySwitch}.getAttribute("aria-checked")`), 'true');
  assert.equal(await browser.evaluate('document.querySelector(".nr-body p").innerText.includes("（としょかん）")'), false);
  assert.equal(await browser.evaluate('document.querySelector(".nr-body p").innerText.includes("（ここ）")'), true);
  await browser.evaluate(`${rubySwitch}.click()`);
  assert.equal(await browser.evaluate(`getComputedStyle(${rubyReading}).display`), 'none');
  for (let i=0;i<50&&(await browser.evaluate('document.querySelectorAll(".nr-body rt").length'))<2;i++) await sleep(20);
  assert.equal(await browser.evaluate('document.querySelectorAll(".nr-body rt").length'), 2, '面板打开时后台注音也能到达');
  assert.equal(await browser.evaluate(`getComputedStyle(${rubyReading}).display`), 'none', '晚到的注音沿用关闭状态');
  await browser.evaluate('(async()=>{await mountRuby(false);key("a");return true})()');
  await browser.evaluate(openCustom);
  assert.equal(await browser.evaluate(`${rubySwitch}.getAttribute("aria-checked")`), 'false');
  await browser.evaluate(`${rubySwitch}.click()`);
  assert(await browser.evaluate(`${rubyReading}.getBoundingClientRect().height > 0`), '开启后原书注音立即可见');
  await browser.evaluate('key("Escape")');
  const firstRubyGlyph = await browser.evaluate(`(()=>{
    const first=document.querySelector('.nr-body ruby').firstChild;
    const range=document.createRange();
    range.setStart(first,0);range.setEnd(first,1);
    const rect=range.getBoundingClientRect();
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
  })()`);
  await dragSentence(firstRubyGlyph, await browser.evaluate(`(()=>{
    const word=document.querySelector('.nr-body p .nr-word:last-child');
    const rect=word.getBoundingClientRect();
    return {x:Math.floor(rect.left+rect.width/2),y:Math.floor(rect.top+rect.height/2)};
  })()`));
  assert.equal(await browser.evaluate('document.querySelector(".nr-card-text")?.textContent.includes("としょかん")'), false);
  await browser.evaluate('document.querySelector("[data-nr-speak]").click()');
  for(let i=0;i<15&&!await browser.evaluate('Boolean(window.voicePhrase)');i++) await sleep(20);
  assert.match(await browser.evaluate('window.voicePhrase'), /^図書館（ここ）へ/u, '朗读忽略注音并保留正文括号');
  await browser.evaluate(`(async()=>{
    const prefs=JSON.parse(localStorage.getItem('megulit-novel-reader'));
    prefs.bilingual=true;
    localStorage.setItem('megulit-novel-reader',JSON.stringify(prefs));
    await mountRuby(false,true,'zh-Hant');
    document.querySelector('[data-reader-action=language]').click();
    return true;
  })()`);
  assert.deepEqual(await browser.evaluate(`(()=>{
    const button=document.querySelector('[data-reader-action=language]');
    return [button.disabled,button.getAttribute('aria-pressed'),document.querySelector('.novel-reader').dataset.bilingual,
      JSON.parse(localStorage.getItem('megulit-novel-reader')).bilingual];
  })()`),[true,'false','false',true], '阅读中文版时按钮不可用，日文书的双语偏好仍保留');

  await browser.evaluate('key("a")');
  await browser.evaluate(openCustom);
  assert.deepEqual(await browser.evaluate(`[${rubySwitch}.disabled,${rubySwitch}.getAttribute('aria-checked'),
    document.querySelector('.novel-reader').dataset.ruby,document.querySelectorAll('.nr-body rt').length,rubyCalls]`),
    [true,'false','off',0,0], '中文书关闭假名并跳过后台注音');
  await browser.evaluate(`${rubySwitch}.click()`);
  assert.equal(await browser.evaluate('JSON.parse(localStorage.getItem("megulit-novel-reader")).ruby'), 'on');
  assert.equal(await browser.evaluate('document.querySelector(".nr-body p").innerText'), '図書館（ここ）へ行く。',
    '有原书注音的中文版本保留正文，滤掉已标记的假名读音');
  await browser.evaluate('(async()=>{await mountRuby(false);key("a");return true})()');
  await browser.evaluate(openCustom);
  assert.equal(await browser.evaluate(`${rubySwitch}.getAttribute('aria-checked')`), 'true', '返回日文书时恢复偏好');

  await browser.evaluate('(async()=>{await mountLongSpeech();return true})()');
  const textEnds = await browser.evaluate(`(()=>{
    const walker=document.createTreeWalker(document.querySelector('.nr-body p'),NodeFilter.SHOW_TEXT);
    const nodes=[];
    while(walker.nextNode())nodes.push(walker.currentNode);
    return [[nodes[0],0],[nodes.at(-1),nodes.at(-1).length-1]].map(([node,index])=>{
      const range=document.createRange();
      range.setStart(node,index);range.setEnd(node,index+1);
      const rect=range.getBoundingClientRect();
      return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
    });
  })()`);
  await dragSentence(...textEnds);
  assert.equal(await browser.evaluate('document.querySelector(".nr-card-text")?.textContent'), await browser.evaluate('longSpeechText'));
  await browser.evaluate('document.querySelector("[data-nr-speak]").click()');
  assert.deepEqual(await browser.evaluate('speechPlayed'), [0], '第一段开始后等它播完才播下一段');
  assert.equal(await browser.evaluate('document.querySelector("[data-nr-speak]").disabled'), true);
  for (const index of [1,2,3]) {
    await browser.evaluate('finishClip()');
    for(let i=0;i<15&&(await browser.evaluate('speechPlayed.length'))<=index;i++) await sleep(20);
    assert.deepEqual(await browser.evaluate('speechPlayed'), Array.from({length:index+1},(_,i)=>i));
  }
  assert.equal(await browser.evaluate('speechRequests.join("")'), await browser.evaluate('longSpeechText'), '分段之后仍读完整段落');
  await browser.evaluate('finishClip()');
  assert.equal(await browser.evaluate('document.querySelector("[data-nr-speak]").disabled'), false, '读完才恢复发音按钮');
  await browser.evaluate('document.querySelector("[data-nr-speak]").click()');
  assert.deepEqual(await browser.evaluate('speechPlayed'), [0,1,2,3,0]);
  await browser.evaluate('key("Escape")');
  assert.equal(await browser.evaluate('speechPaused'), 1, '关闭学习面板时停止当前朗读');
  await browser.evaluate('finishClip()');
  assert.deepEqual(await browser.evaluate('speechPlayed'), [0,1,2,3,0], '关闭后不再播放后续音频');
  await browser.evaluate('key("Escape")');

  const download = await browser.evaluate(`(async()=>{
    versionFixture();
    document.querySelector('[data-source-download]').click();
    await new Promise(resolve=>setTimeout(resolve,0));
    return { picker:!!document.querySelector('[data-nv-edition]'), args:chosenDownload };
  })()`);
  assert.equal(download.picker,false);
  assert.equal(download.args.id,'1');
  assert.equal(download.args.hash,'aaa111','the download belongs to the individual discovery card');
  await browser.evaluate('(async()=>{await mountEditionShelf();return true})()');
  for(let i=0;i<35&&!await browser.evaluate('Boolean(document.querySelector("[data-nv-book=jp]"))');i++) await sleep(20);
  await browser.evaluate('document.querySelector("[data-nv-book=jp]").click()');
  for(let i=0;i<35&&!await browser.evaluate('Boolean(document.querySelector("#main [data-nv-edition]"))');i++) await sleep(20);
  assert.deepEqual(await browser.evaluate(`(() => {
    const detail = document.querySelector('#main .nv-detail');
    return {
      hasContents: Boolean(detail.querySelector('.nv-chapters')),
      hasFolderButton: Boolean(detail.querySelector('[data-nv-reveal-file]')),
      canRead: Boolean(detail.querySelector('[data-nv-read]'))
    };
  })()`), { hasContents: false, hasFolderButton: false, canRead: true },
    '书籍详情省略目录和文件夹按钮，保留阅读入口');
  const chooseEdition = id => browser.evaluate(`(()=>{
    const picker=document.querySelector('#main [data-nv-edition]');
    picker.focus();
    picker.value='${id}';
    picker.dispatchEvent(new Event('change',{bubbles:true}));
    return [document.querySelector('#main .nv-detail h2')?.textContent,!!document.querySelector('#main .nv-loading')];
  })()`);
  assert.deepEqual(await chooseEdition('cn'), ['山の図書館',false], '语言版本切换等待期间保留已显示的详情');
  await chooseEdition('jp');
  await browser.evaluate('releaseEdition()');
  await sleep(50);
  assert.equal(await browser.evaluate('document.querySelector("#main .nv-detail h2").textContent'),'山の図書館',
    '返回当前版本后，迟到的请求不会覆盖详情');
  await chooseEdition('cn');
  await browser.evaluate('releaseEdition()');
  for(let i=0;i<35&&(await browser.evaluate('document.querySelector("#main .nv-detail h2")?.textContent'))!=='山间图书馆';i++) await sleep(20);
  assert.equal(await browser.evaluate('document.querySelector("#main .nv-detail h2").textContent'),'山间图书馆');
  assert.equal(await browser.evaluate('document.activeElement.dataset.nvEdition === ""'),true, '语言版本选择器保留焦点');
  for (const layout of ['cover','list','flow']) {
    await browser.evaluate(`(async()=>{await mountShelfFixture("${layout}");return true})()`);
    const rendered = `document.querySelector('[data-nv-layout="${layout}"] [data-nv-collection-card]')`;
    for(let i=0;i<35&&!await browser.evaluate('Boolean(' + rendered + ')');i++) await sleep(20);
    assert.equal(await browser.evaluate('Boolean(' + rendered + ')'),true,layout+' exposes a collection card');
    await browser.evaluate(rendered + '.click()');
    assert.equal(await browser.evaluate('document.querySelector("[data-nv-collection-head] h2")?.textContent'),'夢のシリーズ');
    assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll("#main [data-nv-book]"),node=>node.dataset.nvBook)'),['v1','v2']);
    if (layout === 'flow') {
      const active = 'document.querySelector(".nv-flow-rail [data-active]")?.dataset.nvBook';
      assert.equal(await browser.evaluate(active), 'v1', 'entering a collection selects its first volume');
      await browser.evaluate('document.querySelector("#main").dispatchEvent(new WheelEvent("wheel",{deltaY:100,bubbles:true,cancelable:true}))');
      assert.equal(await browser.evaluate(active), 'v2', 'one wheel notch selects the next volume in the collection');
    }
    await browser.evaluate('document.querySelector("[data-nv-collection-head] button").click()');
    assert.equal(await browser.evaluate('Boolean(' + rendered + ')'),true,layout+' returns to the grouped shelf');
    if (layout === 'flow') {
      assert.equal(await browser.evaluate('document.querySelector(".nv-flow-rail [data-active]")?.dataset.nvBook'),
        'collection-test', 'returning to the shelf restores the collection card as the selection');
    }
  }
  const ordered = 'Array.from(document.querySelector("[data-nv-layout]")?.children||[],card=>card.dataset.nvBook)';
  const mountDrag = async (mode, newVolume = false) => {
    await browser.evaluate(`(async()=>{await dragFixture("${mode}",${newVolume});return true})()`);
    for(let i=0;i<35&&!(await browser.evaluate(ordered)).length;i++) await sleep(20);
  };
  const pointOn = (id, u, v, inner = '.nv-cover') => browser.evaluate(`(()=>{
    const card=document.querySelector('[data-nv-book="${id}"]');
    const rect=("${inner}" ? card.querySelector("${inner}") : card).getBoundingClientRect();
    return {x:Math.round(rect.x+${u}*rect.width),y:Math.round(rect.y+${v}*rect.height)};
  })()`);
  const dragTo = async (from, to) => {
    await mouse('mousePressed',from,'left',1);
    await mouse('mouseMoved',to,'none',1);
    await sleep(95);
    assert(await browser.evaluate('Boolean(document.querySelector("[data-nv-sorting]"))'),'dragging creates an insertion slot');
  };
  await mountDrag('cover');
  assert.deepEqual(await browser.evaluate(ordered),['drag-series','drag-0','drag-1','drag-2','drag-3']);
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-collection-card]").innerText'),'');
  const firstCover = await pointOn('drag-0',.13,.5);
  await dragTo(await pointOn('drag-1',.5,.5),firstCover);
  assert.deepEqual((await browser.evaluate(ordered)).slice(0,3),['drag-series','drag-1','drag-0'],'cards move before the drop');
  await mouse('mouseReleased',firstCover,'left');
  await mountDrag('list');
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-collection-card] .nv-list-copy").textContent.replace(/\\s+/g," ").trim()'),
    'Series Writer 2 册', 'the list shows the collection title, shared author and number of volumes');
  assert(await browser.evaluate(`(()=>{
    const row=document.querySelector('[data-nv-collection-card]');
    return row.querySelector('.nv-collection-stack').getBoundingClientRect().right <
      row.querySelector('.nv-list-copy').getBoundingClientRect().left;
  })()`), 'the stacked books have their own space beside the collection metadata');
  assert.deepEqual((await browser.evaluate(ordered)).slice(0,3),['drag-series','drag-1','drag-0'],'manual order survives switching views');
  await browser.evaluate('document.querySelector("input[name=nv-sort][value=title]").click()');
  assert.deepEqual((await browser.evaluate(ordered)).slice(0,3),['drag-series','drag-1','drag-0'],'manual placement takes precedence over the selected automatic sort');
  const beforeFirstRow = await pointOn('drag-1',.6,.12,'');
  await dragTo(await pointOn('drag-0',.5,.5),beforeFirstRow);
  await mouse('mouseReleased',beforeFirstRow,'left');
  assert.deepEqual((await browser.evaluate(ordered)).slice(0,3),['drag-series','drag-0','drag-1']);
  await mountDrag('cover');
  const groupTarget = await pointOn('drag-2',.5,.5);
  await dragTo(await pointOn('drag-3',.5,.5),groupTarget);
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-group-drop]")?.dataset.nvBook'),'drag-2');
  await mouse('mouseReleased',groupTarget,'left');
  assert.equal(await browser.evaluate('document.querySelector(".nv-collection-dialog button[type=submit]").disabled'),true);
  await browser.evaluate(`(()=>{
    const form=document.querySelector('.nv-collection-dialog form');
    const input=form.elements.title;
    input.value='自定义合集';
    input.dispatchEvent(new Event('input'));
    form.requestSubmit();
  })()`);
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-collection-card]").ariaLabel'),'自定义合集 · 2 册');
  await mountDrag('flow');
  const arrangement = await browser.evaluate(`Array.from(document.querySelectorAll('.nv-flow-book'),card=>[card.dataset.nvBook,card.querySelector('[data-nv-number]').textContent])`);
  assert.deepEqual(arrangement.map(([,number])=>number),['01','02','03','04']);
  assert(arrangement[0][0].startsWith('custom-'));
  assert.equal(await browser.evaluate('document.querySelector(".nv-flow-title").textContent'),'');
  await sleep(760);
  assert.equal(await browser.evaluate('document.querySelector(".nv-flow-feature") === null'),true,'a selected collection stays in its stack');
  const clipped = await browser.evaluate(`(()=>{
    const rail=document.querySelector('.nv-flow-rail');
    const volume=rail.querySelector('[data-active] .nv-flow-volume');
    const rear=document.createElement('span');
    rear.style.cssText='position:absolute;inset:0;transform:'+getComputedStyle(volume,'::before').transform;
    volume.append(rear);
    const clipped=rear.getBoundingClientRect().top<rail.getBoundingClientRect().top;
    rear.remove();
    return clipped;
  })()`);
  assert.equal(clipped,false,'the rear book in a selected stack fits above the rail');
  await browser.evaluate('document.querySelector("[data-nv-book=drag-0]").click()');
  for(let i=0;i<55&&!await browser.evaluate('Boolean(document.querySelector(".nv-flow-feature[data-open]"))');i++) await sleep(20);
  const face = await browser.evaluate(`(()=>{
    const rect=document.querySelector('.nv-flow-feature[data-open] .nv-flow-face-info').getBoundingClientRect();
    return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)};
  })()`);
  const afterFinalSpine = await pointOn('drag-1',.85,.58,'');
  await dragTo(face,afterFinalSpine);
  await mouse('mouseReleased',afterFinalSpine,'left');
  assert.deepEqual((await browser.evaluate(ordered)).slice(2),['drag-1','drag-0'],'the lifted book follows the drag and takes the final slot');
  assert.deepEqual(await browser.evaluate(`Array.from(document.querySelectorAll('.nv-flow-book'),card=>card.querySelector('[data-nv-number]').textContent)`),
    ['01','02','03','04'],'spine numbers follow the new order');

  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  const fading = await browser.evaluate(`(()=>{
    document.querySelector('.nv-flow-book[data-nv-collection-card]').click();
    return document.getAnimations().filter(animation=>animation.id==='nv-collection-exit').length;
  })()`);
  assert.equal(fading,3,'the three other books fade before the collection opens');
  for(let i=0;i<40&&!await browser.evaluate('Boolean(document.querySelector("[data-nv-collection-head]"))');i++) await sleep(10);
  assert.deepEqual(await browser.evaluate(ordered),['drag-2','drag-3']);
  assert(await browser.evaluate('document.getAnimations().some(animation=>animation.id==="nv-collection-fan")'),'the volumes fan out from the stack');
  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  for(let i=0;i<20&&await browser.evaluate('document.getAnimations().some(animation=>animation.id==="nv-collection-fan")');i++) await sleep(10);
  assert.equal(await browser.evaluate('document.getAnimations().some(animation=>animation.id==="nv-collection-fan")'),false);
  assert.equal(await browser.evaluate('getComputedStyle(document.querySelector(".nv-flow-volume")).transitionDuration'),'0s');
  for(let i=0;i<55&&!await browser.evaluate('Boolean(document.querySelector(".nv-flow-feature[data-open]"))');i++) await sleep(20);
  const insideFace = await browser.evaluate(`(()=>{
    const bounds=document.querySelector('.nv-flow-feature[data-open] .nv-flow-face-info').getBoundingClientRect();
    return {x:Math.round(bounds.x+bounds.width*.5),y:Math.round(bounds.y+bounds.height*.5)};
  })()`);
  const leftEdge = {x:5,y:insideFace.y};
  await dragTo(insideFace,leftEdge);
  assert.equal(await browser.evaluate('Boolean(document.querySelector(".nv-drag-ghost[data-nv-extract]"))'),true);
  await mouse('mouseReleased',leftEdge,'left');
  assert.equal(await browser.evaluate('Boolean(document.querySelector("[data-nv-collection-head]"))'),false);
  assert((await browser.evaluate(ordered)).includes('drag-2'),'the dragged volume returns to the shelf');

  await mountDrag('cover');
  await browser.evaluate('document.querySelector("[data-nv-book=drag-series]").click()');
  assert.deepEqual(await browser.evaluate(ordered),['drag-4','drag-5']);
  const rightSource = await pointOn('drag-4',.5,.5);
  const rightEdge = {x:935,y:rightSource.y};
  await dragTo(rightSource,rightEdge);
  await mouse('mouseReleased',rightEdge,'left');
  await mountDrag('flow');
  assert((await browser.evaluate(ordered)).includes('drag-4'),'an extracted automatic volume stays on the main shelf after remounting');
  assert(!(await browser.evaluate(ordered)).includes('drag-series'),'an automatic series with one remaining volume is dissolved');

  await browser.evaluate('localStorage.removeItem("megulit-novel-shelf-layout")');
  await mountDrag('cover');
  const seriesCenter = await pointOn('drag-series',.5,.55);
  await dragTo(await pointOn('drag-0',.5,.5),seriesCenter);
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-group-drop]")?.dataset.nvBook'),'drag-series',
    'a book can be dropped on the center of an existing automatic collection');
  await mouse('mouseReleased',seriesCenter,'left');
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-book=drag-series]").ariaLabel'),'Series · 3 册');
  assert.equal(await browser.evaluate('document.querySelector(".nv-collection-dialog") === null'),true);
  await mountDrag('list',true);
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-book=drag-series]").ariaLabel'),'Series · 4 册',
    'the edited automatic collection still accepts a newly discovered series volume');
  await browser.evaluate('document.querySelector("[data-nv-book=drag-series]").click()');
  assert.deepEqual((await browser.evaluate(ordered)).sort(),['drag-0','drag-4','drag-5','drag-6']);

  await browser.evaluate(`(()=>{
    const key='megulit-novel-shelf-layout';
    const saved=JSON.parse(localStorage.getItem(key));
    saved.collections.push({id:'custom-existing',title:'手选合集',books:['drag-2','drag-3']});
    localStorage.setItem(key,JSON.stringify(saved));
  })()`);
  await mountDrag('list',true);
  const handmadeCenter = await pointOn('custom-existing',.5,.5);
  await dragTo(await pointOn('drag-1',.5,.5),handmadeCenter);
  await mouse('mouseReleased',handmadeCenter,'left');
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-book=custom-existing]").ariaLabel'),'手选合集 · 3 册');

  await mountDrag('flow',true);
  await browser.evaluate('document.querySelector("[data-nv-book=drag-7]").click()');
  for(let i=0;i<55&&!await browser.evaluate('Boolean(document.querySelector(".nv-flow-feature[data-open]"))');i++) await sleep(20);
  const lifted = await browser.evaluate(`(()=>{
    const rect=document.querySelector('.nv-flow-feature[data-open] .nv-flow-face-info').getBoundingClientRect();
    return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)};
  })()`);
  const collectionTarget = await pointOn('custom-existing',.5,.55,'');
  await dragTo(lifted,collectionTarget);
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-group-drop]")?.dataset.nvBook'),'custom-existing');
  await mouse('mouseReleased',collectionTarget,'left');
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-book=custom-existing]").ariaLabel'),'手选合集 · 4 册');
  await browser.evaluate('document.querySelector("[data-nv-book=custom-existing]").click()');
  assert.deepEqual((await browser.evaluate(ordered)).sort(),['drag-1','drag-2','drag-3','drag-7']);

  const front = 'document.querySelector("[data-nv-book=wrap] img")?.getAttribute("src")';
  const coverFor = async (view, light = false) => {
    await browser.evaluate(`(async()=>{await wrapFixture("${view}",${light});return true})()`);
    for (let i=0;i<50&&!await browser.evaluate(`Boolean(${front} && ${front} !== wrapSource)`);i++) await sleep(20);
    return browser.evaluate(front);
  };
  const listed = await coverFor('list');
  assert.notEqual(listed, await browser.evaluate('wrapSource'), 'the list shows the right panel of a wrap cover');
  const sample = await browser.evaluate(`(async()=>{
    const cover=document.querySelector('[data-nv-book=wrap] img');
    await cover.decode();
    const canvas=document.createElement('canvas');
    canvas.width=1; canvas.height=1;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(cover,0,0,1,1);
    return [...ctx.getImageData(0,0,1,1).data].slice(0,3);
  })()`);
  assert(sample[1] > sample[0] * 2,'the extracted front comes from the right-hand green panel');
  assert.equal(await coverFor('cover'),listed,'the cover grid uses the same crop');
  assert.equal(await coverFor('flow'),listed,'the 3D front uses the same crop');
  const wrap = '.nv-flow-volume[data-nv-wrap-cover]';
  assert.equal(await browser.evaluate(`getComputedStyle(document.querySelector("${wrap} .nv-flow-spine")).color`),'rgb(255, 255, 255)');
  assert(await browser.evaluate(`getComputedStyle(document.querySelector("${wrap} .nv-flow-back")).backgroundImage.startsWith('url')`));
  for (let i=0;i<55&&!await browser.evaluate('Boolean(document.querySelector(".nv-flow-art"))');i++) await sleep(20);
  assert.equal(await browser.evaluate('document.querySelector(".nv-flow-art").getAttribute("src")'),listed);
  await coverFor('flow',true);
  assert.equal(await browser.evaluate(`getComputedStyle(document.querySelector("${wrap} .nv-flow-spine")).color`),'rgb(0, 0, 0)');
  for (const [width, height, label] of [[320, 180, '16:9'], [300, 280, 'nearly square'], [400, 200, '2:1']]) {
    await browser.evaluate(`(async()=>{await wrapFixture("list",false,${width},${height});return true})()`);
    await browser.evaluate('document.querySelector("[data-nv-book=wrap] img").decode().catch(()=>{})');
    await sleep(300);
    assert.equal(await browser.evaluate(front), await browser.evaluate('wrapSource'), `a ${label} landscape cover is shown whole, not cut into back, spine and front`);
  }
 }finally{
  await browser?.stop();
  await new Promise(resolve=>server.close(resolve));
  fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});
 }
});
