// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const { after, before } = test;

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { assertReaderDetailsCollapse, openReaderFixture, readerClock, waitForReader } = require('./helpers/novel-reader-test.cjs');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const web = path.join(__dirname, '..', 'web');
const edgeInstalled = [
  process.env.MEGULIT_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].some(file => file && fs.existsSync(file));
// The desktop app and launch styles both force hidden elements out of layout.
const html = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/daily.css"><link data-novel-style rel="stylesheet" href="/novel.css"><style>body{margin:0}#host{height:100vh}body [hidden]{display:none!important}</style><div id="host"></div><main id="main"></main><script type="module" src="/test.mjs"></script>';
const jpParagraphs = ['夕凪図書館に着いた。時計塔へ向かう途中で見えた屋根の向こうには、細い川と石畳の道が続き、遠くの坂の上には朝日に染まった家々が並んでいた。', '橋を渡った。'];
const js = [
 "import {openReader} from '/novel-reader.js'; import {paintDiscoveryDetail,discoverMessages} from '/novel-discover.js'; import {mountNovel} from '/novel-page.js';",
 "const h=document.getElementById('host');",
 "const esc=s=>String(s??''); const w=new Proxy({}, {get:(_x,k)=>k==='chapters'?n=>n:String(k)});",
 "const paragraphs=Array.from({length:50},(_,i)=>'Paragraph '+i+'. '+'A short sentence of test reading material. '.repeat(10));",
 "const calls=[];window.calls=calls; let illustrated=false; let acceptChapter; let acceptImage; const waitingImages=new Map();",
 "window.releaseChapter=()=>acceptChapter(); window.releaseImage=(name='fixture.png',color='#173458')=>{const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=3200;const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,2400,3200);waitingImages.get(name)({mime:'image/png',data:canvas.toDataURL().split(',')[1]});};",
 "const api=async (action,args)=>{calls.push([action,args]);switch(action){case 'novel_history_status':return {enabled:window.recordNovelHistory===true};case 'novel_detail':return illustrated==='raw'?{book:{languages:'ja',chapterCount:1,title:'原書'}}:illustrated==='english'?{book:{languages:'en',chapterCount:1,title:'English'}}:illustrated==='bilingual'?{book:{languages:'ja',chapterCount:1},editions:[{languages:'zh',format:'epub'}]}:{book:{languages:'en',chapterCount:3}};case 'novel_bookmarks':return [];case 'novel_chapter':if(illustrated===true&&args.index===1)await new Promise(resolve=>acceptChapter=resolve);return {idx:args.index,title:'测试章节 '+(args.index+1),paragraphs:illustrated==='bilingual'||illustrated==='raw'?"+JSON.stringify(jpParagraphs)+":(illustrated==='adjacent'?[]:illustrated&&args.index===0?paragraphs.slice(0,1):paragraphs).map(text=>'CH'+args.index+' '+text),images:illustrated==='adjacent'&&args.index===0?[{after:0,file:'first.png'},{after:0,file:'second.png'}]:illustrated===true&&args.index===1?[{after:0,file:'fixture.png'}]:[]};case 'novel_bilingual':if(window.delayLocalTranslation){await new Promise(resolve=>{window.releaseLocalTranslation=resolve;});return {available:true,sentences:{'0:0':'迟到的译文。'.repeat(60)}};}return {available:true,sentences:{'0:10':'向时钟塔走去。','0:0':'到了夕凪图书馆。','1:0':'过了桥。'}};case 'novel_translate':return window.apiMissing?Promise.reject(Error('NOVEL_TRANSLATION_API_NOT_CONFIGURED')):window.apiRefused?Promise.reject(Error(window.apiRefused)):window.apiFail?Promise.reject(Error('NOVEL_TRANSLATION_FAILED')):{texts:args.items.map(item=>'api '+(window.longMachineTranslation ? item.text.repeat(12) : item.text))};case 'daily_translate':if(args.mode==='google') await new Promise(resolve=>{window.releaseTranslation=resolve;});return {texts:args.texts.map(text=>args.mode ? args.mode+' '+(window.longMachineTranslation ? text.repeat(12) : text) : '默认译文：'+text)};case 'novel_image':return new Promise(resolve=>{acceptImage=resolve;waitingImages.set(args.name,resolve);});default:return {};}};",
 "window.mount=async (turn,hasIllustration=false,position={})=>{await window.reader?.exit();illustrated=hasIllustration;acceptChapter=acceptImage=null;waitingImages.clear();if(!position.keepPrefs)localStorage.setItem('megulit-novel-reader',JSON.stringify({turn,spread:'single'}));window.reader=await openReader(h,{api,esc,w,id:'fixture',...position,toast:message=>{window.err=message},onExit:()=>h.replaceChildren()});};",
 "window.turnState=()=>{const r=h.querySelector('.novel-reader'),b=r.querySelector('[data-nr-body]');return {x:Number(/-?[0-9.]+/.exec(b.style.transform)?.[0]||0),active:r.getAnimations({subtree:true}).filter(a=>!a.effect?.target?.closest?.('.nr-entry-progress')).length+r.querySelectorAll('.page-curl').length,first:b.querySelector('p')?.textContent.slice(0,3),paper:getComputedStyle(r).backgroundColor,ink:getComputedStyle(r).color}};",
 "window.mountRuby=async (reset,embedded=true,language=embedded?'jpn':'ja',sourceText='図書館（としょかん）（ここ）へ行く。')=>{await window.reader?.exit();if(reset)localStorage.removeItem('megulit-novel-reader');window.rubyCalls=0;window.studyCalls=[];window.lookupCalls=[];const api=async (action,args)=>{if(['novel_lookup','dictionary'].includes(action))window.lookupCalls.push([action,args.operationId]);if(['novel_annotate','novel_lookup','novel_bilingual','daily_translate','dictionary'].includes(action))window.studyCalls.push(action);if(action==='novel_annotate'){window.rubyCalls++;if(window.delayRuby)await new Promise(resolve=>{window.releaseRuby=resolve;});}if(action==='speech_preview'){window.voicePhrase=args.text;return {};}if(action==='novel_detail')return {book:{languages:language,chapterCount:1}};if(action==='novel_bookmarks')return [];if(action==='novel_chapter')return {idx:0,paragraphs:[sourceText],ruby:embedded?[[[0,3,'としょかん',10]]]:undefined};if(action==='novel_annotate')return {available:true,paragraphs:embedded?[[[0,3,'としょかん',10],[15,16,'い']]]:[[[15,16,'い']]],words:[[[0,2],[2,3],[4,9],[15,17]]]};return {};};window.reader=await openReader(h,{api,esc,w,id:'ruby',windowAction:async()=>{},toast:message=>{window.err=message},onExit:()=>h.replaceChildren()});};",
 `window.mountReadingRuby=async (mode, cached=true)=>{
   await window.reader?.exit();
   localStorage.setItem('megulit-novel-reader',JSON.stringify({ruby:'on',turn:mode,spread:'single'}));
   const text=Array.from({length:36},(_,i)=>'本の行'+i+'。'+('本を静かに読みます。'.repeat(16)));
   const paragraphs=text.map(()=>[[0,1,'ほん']]);
   const words=text.map(()=>[[0,1]]);
   window.readingRubyCalls=[];
   const api=async (action,args)=>{
     if(action==='novel_detail')return {book:{languages:'ja',chapterCount:2}};
     if(action==='novel_bookmarks')return [];
     if(action==='novel_chapter')return {idx:args.index,
       paragraphs:args.index?text.map(line=>line.replace('本の行','本の次')):text,
       annotations:cached&&args.includeRuby?{paragraphs,words}:undefined};
     if(action==='novel_annotate'){
       window.readingRubyCalls.push(args);
       if(!args.range)await new Promise(resolve=>{window.finishFullRuby=resolve;});
       if(window.holdNextRuby&&args.range)await new Promise(resolve=>{window.finishNextRuby=resolve;});
       const {from=0,to=text.length}=args.range||{};
       return {available:true,paragraphs:paragraphs.slice(from,to),words:words.slice(from,to)};
     }
     return {};
   };
   window.reader=await openReader(h,{api,esc,w,id:'reading-ruby',
     beforeExit:()=>window.holdRubyExit?new Promise(resolve=>{window.finishRubyExit=resolve;}):undefined,
     onExit:()=>h.replaceChildren()});
 };`,
 "window.wheel=(dy)=>h.querySelector('[data-nr-stage]').dispatchEvent(new WheelEvent('wheel',{deltaY:dy,bubbles:true,cancelable:true}));",
 "window.key=(key,repeat=false)=>window.dispatchEvent(new KeyboardEvent('keydown',{key,repeat,cancelable:true}));",
 `window.wordBoxes=para=>{
    const node=para.firstChild,range=document.createRange(),boxes=[];
    for(const {index,segment,isWordLike} of new Intl.Segmenter('ja',{granularity:'word'}).segment(node.data)){
      if(!isWordLike)continue;
      range.setStart(node,index);range.setEnd(node,index+segment.length);
      boxes.push(range.getBoundingClientRect());
    }
    return boxes;
  };
  window.glyph=i=>{const r=wordBoxes(h.querySelector('.nr-body p'))[i];return {x:r.x+r.width*.44,y:r.y+r.height/2};};`,
 /* 点读框是游戏阅读层那一张（web/lookup-host.js）；这里用假的宿主接住请求：英文按整词、汉字按连续汉字算一个词 */
 `const {useLookupHost}=await import('/lookup-host.js');
  let openLookup=null;const closedFns=new Set();window.lookups=[];
  const wordAround=(text,position)=>{const chars=[...text],kind=c=>{const n=(c||'').codePointAt(0)||0;return n>=65&&n<=90||n>=97&&n<=122?1:n>=0x4e00&&n<=0x9fff?2:0;},k=kind(chars[position]);
    let start=position,end=position+1;if(k){while(start>0&&kind(chars[start-1])===k)start--;while(end<chars.length&&kind(chars[end])===k)end++;}return {start,end};};
  let lookupContext={};
  useLookupHost({setContext:value=>{lookupContext=value;},setArea(){},capsule:(shown,inset)=>{window.capsuleState={shown,inset};},solid:()=>false,menuOpen:()=>false,closeMenu(){},
   word:async request=>{const found=wordAround(request.text,request.position);openLookup={kind:'word',text:request.text,...found,context:lookupContext};window.lookups.push(openLookup);
    openLookup.rects=typeof request.rects==='function'?request.rects(found.start,found.end).length:request.rects.length;return found;},
   range:request=>{openLookup={kind:'range',text:request.text,start:request.start,end:request.end,rects:request.rects.length,context:lookupContext};window.lookups.push(openLookup);},
   close:()=>{if(!openLookup)return;openLookup=null;for(const fn of closedFns)fn();},isOpen:()=>!!openLookup,onClosed:fn=>{closedFns.add(fn);}});
  window.openLookup=()=>openLookup;
  window.selectedText=()=>openLookup?[...openLookup.text].slice(openLookup.start,openLookup.end).join(''):null;
  window.panelTitle=()=>!openLookup?'':openLookup.kind==='range'?'sentence':window.selectedText();`,
 "window.hasReader=()=>Boolean(h.querySelector('.novel-reader'));",
 "window.hasHighlight=()=>Boolean(h.querySelector('.nr-selection-layer span')); window.picture=()=>h.querySelector('.nr-viewport figure :is(img,canvas)'); window.picturePending=()=>typeof acceptImage==='function'; window.adjacentRequests=()=>[...waitingImages.keys()];",
 "window.unhandled=[];window.addEventListener('unhandledrejection',event=>window.unhandled.push(event.reason?.message));window.addEventListener('error',event=>window.unhandled.push(event.error?.stack));",
 "window.versionFixture=()=>{window.reader?.exit();const editions=[{id:'1',hash:'aaa111',title:'Clock 2',language:'Japanese',extension:'epub',downloadable:true},{id:'2',hash:'bbb222',title:'时钟 第二卷',language:'Chinese',extension:'epub',downloadable:true}];let controller;window.chosenDownload=null;const run=book=>{controller?.abort();controller=new AbortController();const service=async(action,args)=>{if(action==='novel_source_editions')return {books:editions};if(action==='novel_source_download_start'){window.chosenDownload=args;return {phase:'done',bookId:'fixture'};}if(action==='novel_source_download_status')return {phase:'idle'};return {};};paintDiscoveryDetail(h,{selection:{origin:'https://books.example.org',provider:'book-site',book,editions},signal:controller.signal,api:service,esc,w:discoverMessages('zh'),locale:'zh',backButton:()=>'<button data-nv-back>Back</button>',onImported:()=>{},onEdition:run});};run(editions[0]);};",
 "window.mountShelfFixture=async view=>{window.disposeShelf?.();localStorage.setItem('megulit-novel-view',view);const rows=[{id:'v1',title:'夢のシリーズ 1'},{id:'v2',title:'夢のシリーズ 2'}].map(book=>({...book,author:'作家',format:'epub',chapterCount:1,chars:30}));const api=async action=>action==='novel_shelf'?{books:rows,collections:[{id:'collection-test',title:'夢のシリーズ',books:['v1','v2']}]}:{};window.disposeShelf=await mountNovel(document.querySelector('#main'),{api,invoke:async()=>{},esc,locale:'zh',toast:()=>{}});};",
 "window.mountEditionShelf=async()=>{window.disposeShelf?.();localStorage.setItem('megulit-novel-view','list');h.hidden=true;const editions=[{id:'jp',title:'山の図書館',languages:'ja',format:'epub'},{id:'cn',title:'山间图书馆',languages:'zh',format:'epub'}];const api=async(action,args)=>{if(action==='novel_shelf')return {books:[{...editions[0],chapterCount:1,chars:15,editions}]};if(action==='novel_detail'){if(args.id==='cn')await new Promise(resolve=>{window.releaseEdition=resolve;});return {book:{...editions.find(book=>book.id===args.id),chapterCount:1,chars:15,localPath:'fixture.epub'},editions,chapters:[{idx:0,title:args.id,chars:15}]};}return {};};window.disposeShelf=await mountNovel(document.querySelector('#main'),{api,invoke:async()=>{},esc,locale:'zh',toast:()=>{}});};",
 "window.dragFixture=async (view,newVolume=false,readLast=null)=>{window.disposeShelf?.();h.replaceChildren();h.hidden=true;const main=document.querySelector('#main');main.style.cssText='height:100vh;overflow:auto';localStorage.setItem('megulit-novel-view',view);const titles=['Alpha','Bravo','Charlie','Delta','Series 1','Series 2'];if(newVolume)titles.push('Series 3','Echo');const rows=titles.map((title,index)=>({id:'drag-'+index,title,author:'Writer',format:'epub',chapterCount:2,chars:500}));if(readLast!==null){const cover=color=>{const canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,canvas.width,canvas.height);return canvas.toDataURL()};rows[4].cover=cover('#f00');rows[5].cover=cover('#00f');rows[4].addedAt=400;rows[5].addedAt=300;if(readLast){rows[4].lastOpenedAt=100;rows[5].lastOpenedAt=200;}window.expectedCollectionCover=rows[readLast?5:4].cover;}const series=['drag-4','drag-5'];if(newVolume)series.push('drag-6');const api=async action=>action==='novel_shelf'?{books:rows,collections:[{id:'drag-series',title:'Series',books:series}]}:{};window.disposeShelf=await mountNovel(main,{api,invoke:async()=>{},esc,locale:'zh',toast:()=>{}});};",
 "window.wrapFixture=async (view,light=false,width=300,height=200)=>{window.disposeShelf?.();const main=document.querySelector('#main');localStorage.setItem('megulit-novel-view',view);const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');ctx.fillStyle='#9d2125';ctx.fillRect(0,0,140,200);if(window.transparentWrapBack)ctx.clearRect(50,50,60,100);ctx.fillStyle=light?'#eee':'#151515';ctx.fillRect(140,0,20,200);ctx.fillStyle='#23853c';ctx.fillRect(160,0,140,200);const book={id:'wrap',title:'Wrap',cover:canvas.toDataURL(),format:'epub',chapterCount:1,chars:90};window.bookActions=[];const api=async (action,args)=>{window.bookActions.push(action);if(action==='novel_shelf')return {books:[book]};if(action==='novel_bookmarks')return window.bookBookmarks?.() ?? [];if(action==='novel_progress_save')return args;if(action==='novel_chapter')return window.bookChapter?.() ?? {idx:0,paragraphs:['The book is open.']};return {book,seconds:0,images:[],chapters:[]};};window.wrapSource=book.cover;window.disposeShelf=await mountNovel(main,{api,invoke:async(cmd,args)=>window.bookWindowAction?.(cmd,args),esc,locale:'zh',toast:()=>{}});};",
].join('\n');
const files=new Set(['buttons.css','anki-queue.js','result-rank.js','page-nav.js','novel-plain-cover.css','book-stacks.js','book-search.js','novel-web-import.js','novel-web-place.js','novel-translation-source.js','book-archive.js','detail-archive.js','lookup-host.js','history-view.js','history-i18n.js','novel.css','novel-filter.js','novel-reader.js','novel-language-pair.js','novel-language-download.js','novel-reader-controls.js','novel-reader-glass.js','gsap-loader.js','vendor/gsap.min.js','vendor/liquid-glass-web/refraction.js','novel-reader-turn.js','novel-reader-image-worker.js','novel-reader-selection.js','novel-discover.js','novel-import-dialog.js','novel-captcha.js','novel-i18n.js','novel-page.js','novel-hosted.js','novel-folder-import.js','novel-picture-document.js','novel-categories.js','novel-online.js','novel-page-view.js','novel-pairing.js','novel-shelf.js','novel-shelf-drag.js','novel-flow-liquid.js','novel-pdf-reader.js','novel-pdf-filmstrip.js','novel-pdf-settings.js','novel-pdf-favorites.js','novel-comic.js','novel-comic-layout.js','comic-pair.js','comic-pair-match.js','comic-pair-worker.js','game-reception.js','synopsis-view.js','holo-card.js','detail-head.js', 'difficulty.js','library-book-head.js','library-book-head.css','library-art.js','detail-activity.js','detail-collect.js','example-ruby.js','select-control.js','novel-web.js','novel-web-book.js','novel-web-book.css','novel-web-themes.js','novel-seg.js','daily-view.js','mini-facts.js','novel-source-look.js','novel-reader-type.js','novel-search.js','novel-search.css','novel-downloads.js','novel-download-panel.js','novel-acquire.js','novel-failure.js','novel-ranking.js','novel-ranking.css','novel-page-curl.js','novel-page-curl.css','novel-presets.js','list-problems.js']);
const server = http.createServer((req,res) => {
 if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html);return;}
 if(req.url==='/test.mjs'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(js);return;}
 const file=req.url.slice(1);
 if(!files.has(file)&&file!=='daily.css'){res.writeHead(404).end();return;}
 res.writeHead(200,{'Content-Type':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'});
 fs.createReadStream(path.join(web,file)).pipe(res);
});
/* 本文件的用例共用一个 Edge：文件开头的 before 里启动，末尾的 after 里关，都不算进用例的时限。之前每个用例各启动一个：
   缺译用例平时 4 s，CI 2026-12-17（#2551 首次运行 shard 1/2）却过了 30 s 的时限；本地 16 路并发时它最大的一块就是启动 Edge
   （1.3～5.3 s），而 startEdge 在 runner 上最多会等 60 s，后一个 Edge 又紧跟在前一个用例的 Edge 被结束之后启动 */
let sharedEdge, edgeTemp, edgeBrowser;
function textBrowser() {
 sharedEdge ??= (async () => {
  edgeTemp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-reader-regression-'));
  await listenWeb(server);
  edgeBrowser = await startEdge(path.join(edgeTemp, 'edge'));
  return { browser: edgeBrowser, url: 'http://127.0.0.1:' + server.address().port + '/' };
 })();
 return sharedEdge;
}
before(async () => { if (edgeInstalled) await textBrowser(); });
after(async () => {
 if (!sharedEdge) return;
 await sharedEdge.catch(() => {});
 await edgeBrowser?.stop();
 await new Promise(resolve => server.close(() => resolve()));
 fs.rmSync(edgeTemp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
});
/* readerClock 打开的虚拟时间在预算用完后让页面停住，Chromium 也没有办法再关掉它：用过它的用例必须是本文件最后一个 */
let clockUsed = false;
function pausingClock(browser) {
 clockUsed = true;
 return readerClock(browser);
}
/* 换下一个用例前回到空白页并清掉这个源的存储，后一个用例看不到前一个留下的设置和阅读器 */
async function freshTextPage() {
 assert.equal(clockUsed, false, '用过虚拟时间的用例要放在本文件最后');
 const { browser, url } = await textBrowser();
 await browser.send('Page.navigate', { url: 'about:blank' });
 await browser.send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' });
 await browser.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
 await browser.send('Emulation.setEmulatedMedia', { features: [] });
 return { browser, url };
}
test('本地书迟到的缺译结果会整章切换来源，手动补译不混入 API 文本', { skip: !edgeInstalled && 'Edge not installed', timeout: 30000 }, async t => {
  const { browser, url } = await freshTextPage();
  /* 超时时说出还在等哪一个调用（CI 那次没有任何步骤可查） */
  t.after(() => { const pending = browser.pending(); if (pending.length) t.diagnostic('CDP still waiting: ' + JSON.stringify(pending)); });
  await openReaderFixture(browser, url, '/test.mjs');
  await browser.evaluate(`(async () => {
    window.openPair = async (configured, pairedSource = '') => {
      localStorage.setItem('megulit-novel-reader', JSON.stringify({ bilingual: !pairedSource, spread: 'single', autoChapterApi: !!pairedSource }));
      window.paid = [];
      await mount('slide', 'bilingual', { keepPrefs: true, pairedSource, api: async (action, args) => {
        if (action === 'novel_detail') return { book: { languages: 'ja', chapterCount: 2 }, editions: [{ languages: 'zh', format: 'epub' }] };
        if (action === 'novel_bookmarks') return [];
        if (action === 'novel_chapter' && args.index === 1) return { idx: 1, paragraphs: ['晴れた。'] };
        if (action === 'novel_chapter') return { idx: 0, paragraphs: ['朝だ。雨だ。夜だ。', '橋を渡った。'] };
        if (action === 'novel_bilingual' && args.index === 1)
          return { available: true, perfect: true, sentences: { '0:0': '天晴了。' } };
        if (action === 'novel_bilingual') {
          if (!args.correction) await new Promise(resolve => window.releasePair = resolve);
          const text = args.correction?.text;
          return { available: true, target: 'zh', perfect: !!text, missing: text ? [] : ['0:3'],
            corrected: text ? ['0:3'] : [], sentences: { '0:0': '早晨。', ...(text ? { '0:3': text } : {}), '0:6': '夜晚。', '1:0': '过了桥。' } };
        }
        if (action === 'novel_translate') {
          if (!configured) throw Error('NOVEL_TRANSLATION_API_NOT_CONFIGURED');
          paid.push(args.chapter);
          return { texts: args.items.map(item => 'API ' + item.text) };
        }
        return {};
      } });
      releasePair();
    };
    await openPair(false);
    return true;
  })()`);
  const line = 'document.querySelector(\'[data-nr-translation="0"]\')';
  await waitForReader(browser, line + '.textContent.includes("早晨")');
  assert.match(await browser.evaluate(line + '.textContent'), /早晨。.*补译.*夜晚。/);
  /* 缺译只是一个淡色记号，「补译」平时不显示 */
  assert.deepEqual(await browser.evaluate(`(() => { const gap = ${line}.querySelector('.nr-gap');
    return [gap.getAttribute('aria-label'), gap.getBoundingClientRect().width < 24, getComputedStyle(gap.querySelector('span')).display]; })()`),
    ['补译', true, 'none']);
  assert.equal(await browser.evaluate('paid.length'), 0);
  await browser.evaluate(line + '.querySelector(".nr-gap").click()');
  assert.match(await browser.evaluate('document.querySelector("dialog[open]").textContent'), /雨だ。/);
  const appearance = await browser.evaluate(`(async () => {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = '/buttons.css';
    await new Promise(resolve => { style.onload = resolve; document.head.append(style); });
    const dialog = document.querySelector('dialog[open]');
    const css = getComputedStyle(dialog);
    return [css.borderTopWidth, css.backdropFilter.includes('blur'),
      ...Array.from(dialog.querySelectorAll('button'), button => getComputedStyle(button).borderRadius)];
  })()`);
  assert.deepEqual(appearance, ['1px', true, '999px', '999px']);
  await browser.evaluate(`document.querySelector('dialog[open] textarea').value = '下雨了。';
    document.querySelector('dialog[open] button[type=submit]').click()`);
  await waitForReader(browser, line + '.textContent.includes("下雨了。")');
  assert.equal(await browser.evaluate('document.querySelector("[data-nr-source-notice]").hidden'), true);
  await browser.evaluate('openPair(true)');
  await waitForReader(browser, line + '.textContent.includes("补译") || ' + line + '.textContent.startsWith("API ")');
  assert.equal(await browser.evaluate('paid.length'), 0, '默认保留汉化，不能因为缺译就发付费请求');
  await browser.evaluate('key("a");document.querySelector("[data-setting=custom]").click()');
  assert.equal(await browser.evaluate('document.querySelector("[data-nr-chapter-api]").ariaChecked'), 'false');
  await browser.evaluate('document.querySelector("[data-nr-chapter-api]").click();key("Escape")');
  await waitForReader(browser, line + '.textContent.startsWith("API ")');
  assert.deepEqual(await browser.evaluate(`[...document.querySelectorAll('[data-nr-translation]')].map(node => node.textContent)`),
    ['API 朝だ。雨だ。夜だ。', 'API 橋を渡った。']);
  await browser.evaluate('dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }))');
  await waitForReader(browser, line + '.textContent === "天晴了。"');
  assert.deepEqual(await browser.evaluate('paid'), ['0'], '下一章有完整汉化，预读和翻页都不用 API');

  await browser.evaluate('openPair(true, "edition")');
  await waitForReader(browser, line + '.textContent.includes("补译") || ' + line + '.textContent.startsWith("API ")');
  assert.equal(await browser.evaluate('paid.length'), 0, '从配对结果打开对照时优先使用本地译本，即使已开启自动按章切换');
  await browser.evaluate('key("a");document.querySelector("[data-setting=custom]").click()');
  assert.equal(await browser.evaluate('document.querySelector("[data-setting=translationSource][data-value=edition]").ariaPressed'), 'true');
  await browser.evaluate('document.querySelector("[data-setting=translationSource][data-value=auto]").click();key("Escape")');
  await waitForReader(browser, line + '.textContent.startsWith("API ")');
  assert.deepEqual(await browser.evaluate('paid'), ['0'], '手动切回自动模式后，按章切换重新生效');
});

test('本地书漏译检查可选，合译中只提示可疑原句，忽略后仍显示原译文', { skip: !edgeInstalled && 'Edge not installed', timeout: 30000 }, async t => {
  const { browser, url } = await freshTextPage();
  t.after(() => { const pending = browser.pending(); if (pending.length) t.diagnostic('CDP still waiting: ' + JSON.stringify(pending)); });
  await openReaderFixture(browser, url, '/test.mjs');
  await browser.evaluate(`(async () => {
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ bilingual: true, autoChapterApi: true }));
    window.installs = window.paid = window.scans = window.stops = window.cancels = window.removes = 0;
    window.openScreenBook = () => mount('slide', 'bilingual', { keepPrefs: true, api: async (action, args) => {
      if (action === 'novel_detail') return { book: { languages: 'ja', chapterCount: 2 }, editions: [{ languages: 'zh', format: 'epub' }] };
      if (action === 'novel_bookmarks') return [];
      if (action === 'novel_chapter') return { idx: args.index, paragraphs: ['雨だ。夜だ。'] };
      if (action === 'novel_translate') window.paid++;
      if (action !== 'novel_bilingual') return {};
      if (args.screen === 'install') window.installs++;
      if (args.screen === 'cancel') { window.cancels++; return { state: 'absent' }; }
      if (args.screen === 'remove') { window.removes++; return { state: 'absent' }; }
      if (args.screen === 'stop') { window.stops++; window.resumeCheck?.(); return {}; }
      if (['install','status'].includes(args.screen)) return window.installs === 1
        ? { state: 'installing', stage: 'download', received: 25, total: 100 }
        : { state: window.installs ? 'ready' : 'absent' };
      if (args.screen === 'check') {
        window.scans++;
        if (window.scans === 3) await new Promise(resolve => { window.resumeCheck = resolve; });
        return { target: 'edition', hints: [{ key: '0:0', text: '雨だ。' }] };
      }
      return { available: true, target: 'edition', perfect: true, missing: [], joined: { '0:0': '0:3' }, sentences: { '0:3': '夜晚。' } };
    }});
    await openScreenBook();
  })()`);
  await waitForReader(browser, 'document.querySelector(".nr-translation-text")');
  assert.equal(await browser.evaluate('window.installs + window.scans'), 0);
  await waitForReader(browser, 'document.querySelector("[data-nr-screen-offer] button")');
  await browser.evaluate('document.querySelector("[data-nr-screen-offer] button").click()');
  await waitForReader(browser, 'document.querySelector("[data-nr-screen-offer] progress")?.value === 25');
  await browser.evaluate('document.querySelector("[data-nr-screen-offer] button").click()');
  await waitForReader(browser, 'window.cancels === 1 && !document.querySelector("[data-nr-screen-offer]")');
  await browser.evaluate('key("a");document.querySelector("[data-setting=custom]").click();document.querySelector("[data-nr-screen-install]").click()');
  await waitForReader(browser, 'document.querySelector(".nr-suspect")');
  await browser.evaluate('document.querySelector("[data-nr-screen-toggle]").click()');
  assert.equal(await browser.evaluate('document.querySelector(".nr-suspect")'), null);
  await browser.evaluate('document.querySelector("[data-nr-screen-toggle]").click();key("Escape")');
  await browser.evaluate('document.querySelector(".nr-suspect").click()');
  assert.equal(await browser.evaluate('document.querySelector("dialog[open] [lang=ja]").textContent'), '雨だ。');
  await browser.evaluate('document.querySelector("[data-nr-ignore]").click()');
  await browser.evaluate('openScreenBook()');
  await waitForReader(browser, 'window.scans === 2 && document.querySelector(".nr-translation-text")');
  assert.deepEqual(await browser.evaluate('[installs, paid, document.querySelector(".nr-translation-text").textContent, document.querySelectorAll(".nr-retry,.nr-suspect,[data-nr-screen-offer]").length]'), [2, 0, '夜晚。', 0]);
  await browser.evaluate('key("ArrowRight")');
  await waitForReader(browser, 'window.scans === 3');
  await browser.evaluate('key("ArrowLeft")');
  await waitForReader(browser, 'window.stops === 1');
  await browser.evaluate('key("a");document.querySelector("[data-setting=custom]").click();document.querySelector("[data-nr-screen-install]").click()');
  assert.equal(await browser.evaluate('window.removes'), 0);
  await browser.evaluate('document.querySelector("[data-nr-screen-remove]").click()');
  await waitForReader(browser, 'window.removes === 1 && document.querySelector("[data-nr-screen-toggle]").parentElement.hidden');
});

test('日文原书选英文译本对照时不提示也不做漏译检查', { skip: !edgeInstalled && 'Edge not installed', timeout: 30000 }, async t => {
  const { browser, url } = await freshTextPage();
  t.after(() => { const pending = browser.pending(); if (pending.length) t.diagnostic('CDP still waiting: ' + JSON.stringify(pending)); });
  await openReaderFixture(browser, url, '/test.mjs');
  await browser.evaluate(`(async () => {
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ bilingual: true, autoChapterApi: true, pairs: { ja: 'en' } }));
    window.screens = []; window.pairs = [];
    await mount('slide', 'bilingual', { keepPrefs: true, api: async (action, args) => {
      if (action === 'novel_detail') return { book: { languages: 'ja', chapterCount: 1 }, editions: [{ languages: 'zh', format: 'epub' }, { languages: 'en', format: 'epub' }] };
      if (action === 'novel_bookmarks') return [];
      if (action === 'novel_chapter') return { idx: args.index, paragraphs: ['雨だ。'] };
      if (action !== 'novel_bilingual') return {};
      if (args.screen) { window.screens.push(args.screen); return { state: 'absent' }; }
      window.pairs.push(args.to);
      return { available: true, target: 'edition', perfect: true, missing: [], joined: {}, sentences: { '0:0': 'It rains.' } };
    }});
  })()`);
  await waitForReader(browser, 'document.querySelector(".nr-translation-text")');
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual(await browser.evaluate('[window.pairs[0], window.screens, !!document.querySelector("[data-nr-screen-offer]")]'), ['en', [], false]);
});

test('文库点读、选句、Escape 和三种翻页模式', { skip: !edgeInstalled && 'Edge not installed', timeout: 90000 }, async t => {
 const started = performance.now();
 const phase = label => t.diagnostic(label + ' at ' + Math.round(performance.now() - started) + ' ms');
 {
  const { browser, url } = await freshTextPage();
  await browser.send('Emulation.setDeviceMetricsOverride',{width:940,height:760,deviceScaleFactor:1,mobile:false});
  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await openReaderFixture(browser, url, '/test.mjs');
  phase('Text reader fixture ready');
  const longChapter = await browser.evaluate(`(async () => {
    const segment = Intl.Segmenter.prototype.segment;
    let segmented = 0;
    Intl.Segmenter.prototype.segment = function (text) {
      if (text.includes('A short sentence')) segmented++;
      return segment.call(this, text);
    };
    try {
      await mount('slide');
      const body = document.querySelector('.nr-body');
      const first = body.querySelector('p');
      const before = first.getBoundingClientRect().left;
      wheel(100);
      return { first: first.textContent.startsWith('CH0 Paragraph 0'), turned: first.getBoundingClientRect().left < before,
        paragraphs: body.querySelectorAll('p').length, elements: body.childElementCount + body.querySelectorAll('p *').length, segmented };
    } finally { Intl.Segmenter.prototype.segment = segment; }
  })()`);
  assert.ok(longChapter.first && longChapter.turned && longChapter.paragraphs === 50, '长章能打开并翻到下一页');
  assert.ok(longChapter.elements <= 2 * longChapter.paragraphs && longChapter.segmented === 0,
    '开书和翻页无需逐词分段或为每个词排版节点 ' + JSON.stringify(longChapter));
  const requestedBeforeIdle = await browser.evaluate(`(async () => {
    const idle = window.requestIdleCallback;
    window.requestIdleCallback = () => 0;
    try {
      await mount("curl");
      return calls.some(([action, args]) => action === 'novel_chapter' && args.index === 1);
    } finally {
      window.requestIdleCallback = idle;
    }
  })()`);
  assert.equal(requestedBeforeIdle, true, 'the next chapter starts fetching without waiting for an idle callback');
  const entry = 'document.querySelector(".nr-entry-progress")';
  assert.match(await browser.evaluate(`${entry}.querySelector('strong').textContent`), /^第 1 章 · 第 1 \/ \d+ 页$/);
  assert.deepEqual(await browser.evaluate(`[${entry}.getAttribute('role'),
    ${entry}.querySelector('.nr-entry-percent').textContent, getComputedStyle(${entry}).pointerEvents]`),
    ['status','0%','none']);
  assert.deepEqual(await browser.evaluate(`[getComputedStyle(${entry}).left,getComputedStyle(${entry}).borderRadius]`),
    ['0px','0px'], '新阅读位置提示紧贴左边并使用直角');
  const triggerElement = 'document.querySelector(".nr-menu-trigger")';
  const menuElement = 'document.querySelector("[data-reader-menu]")';
  assert.deepEqual(await browser.evaluate(`(() => {
    ${triggerElement}.click();
    const menu = ${menuElement};
    const motion = menu.getAnimations()[0];
    const text = menu.querySelector('.nr-menu-row');
    motion.pause();
    const frames = [0, 70, 160, 230].map(time => {
      motion.currentTime = time;
      const ink = getComputedStyle(text);
      return [ink.filter, ink.textShadow, getComputedStyle(menu).backdropFilter.includes('nr-refraction-')];
    });
    motion.finish();
    ${triggerElement}.click();
    menu.getAnimations()[0].finish();
    return frames;
  })()`), Array.from({ length: 4 }, () => ['none', 'none', true]),
    'the first menu opening keeps text clear while retaining the refractive background');
  await waitForReader(browser, 'Boolean(window.gsap)');
  await browser.evaluate(`${triggerElement}.click(); ${triggerElement}.click();
    const closingMenu = ${menuElement}.getAnimations()[0];
    closingMenu.pause(); closingMenu.currentTime = 100;`);
  assert.equal(await browser.evaluate(`getComputedStyle(${menuElement}).display`), 'grid',
    'the desktop hidden rule must not remove the glass while it retracts');
  assert.deepEqual(await browser.evaluate(`[
    ${menuElement}.inert, ${triggerElement}.ariaExpanded,
    getComputedStyle(${menuElement}).backdropFilter.includes('nr-refraction-'),
    getComputedStyle(${menuElement}).clipPath.startsWith('inset(')
  ]`), [true, 'false', true, true], 'closing clips the same refractive glass surface');
  const edge = await browser.evaluate(`(() => {
    const rect = ${triggerElement}.getBoundingClientRect();
    return { x: Math.round(rect.right - 4), y: Math.round(rect.top + rect.height / 2) };
  })()`);
  await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...edge, button: 'left', buttons: 1, clickCount: 1 });
  await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...edge, button: 'left', buttons: 0, clickCount: 1 });
  assert.deepEqual(await browser.evaluate(`[${triggerElement}.ariaExpanded, ${menuElement}.inert]`),
    ['true', false], 'an actual pointer click can reopen the panel before the retraction finishes');
  await waitForReader(browser, `!${menuElement}.dataset.glassMoving`);
  assert(await browser.evaluate(`!${menuElement}.hidden && getComputedStyle(${menuElement}).backdropFilter.includes('nr-refraction-')`),
    'the cancelled close does not hide the reopened menu or leave its optics suspended');
  await browser.evaluate('(async()=>{await mount("curl");return true})()');
  const resumeCover = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="56"><path fill="#1965da" d="M0 0H40V56H0Z"/></svg>')}`;
  const first=await browser.evaluate('glyph(1)');
  const last=await browser.evaluate('glyph(4)');
  const mouse=(type,point,button='none',buttons=0)=>browser.send('Input.dispatchMouseEvent',{type,...point,button,buttons,clickCount:1});
  await mouse('mouseMoved',first);
  await waitForReader(browser, "document.querySelector('.nr-word-hover')?.getBoundingClientRect().width > 0");
  assert.equal(await browser.evaluate(`document.querySelector('.nr-word-hover').getBoundingClientRect().width`),
    await browser.evaluate(`wordBoxes(document.querySelector('.nr-body p'))[1].width`), '悬停线覆盖命中的整个词');
  assert.equal(await browser.evaluate(`(() => {
    wheel(100);
    const cleared = !document.querySelector('.nr-hover-layer .nr-word');
    wheel(-100);
    return cleared;
  })()`), true, '翻页不在新页上残留旧词的悬停线');
  await waitForReader(browser, 'turnState().active === 0');
  await mouse('mousePressed',first,'left',1);
  await mouse('mouseReleased',first,'left');
  await waitForReader(browser, "panelTitle() === 'Paragraph'");
  assert.equal(await browser.evaluate('panelTitle()'),'Paragraph',JSON.stringify(await browser.evaluate('window.unhandled')));
  await browser.evaluate('key("Escape");key("Escape",true)');
  assert.equal(await browser.evaluate('panelTitle()'),'');
  assert.equal(await browser.evaluate('hasReader()'),true);
  await mouse('mousePressed',first,'left',1);
  await mouse('mouseMoved',last,'none',1);
  await mouse('mouseReleased',last,'left');
  await waitForReader(browser, "panelTitle() === 'sentence'");
  assert.equal(await browser.evaluate('panelTitle()'),'sentence');
  assert.equal(await browser.evaluate('hasHighlight()'),true);
  assert.deepEqual(await browser.evaluate('window.unhandled'),[]);
  for(const mode of ['slide','fade','curl']){
    assert.equal(await browser.evaluate('(async()=>{await mount("'+mode+'");return !!window.reader})()'),true);
    const steps=await browser.evaluate('(()=>{const a=turnState();wheel(100);const b=turnState();wheel(100);const c=turnState();key("ArrowRight",true);return [a,b,c,turnState()]})()');
    assert(await browser.evaluate('Math.max(0, ...[...document.querySelectorAll(".nr-curl-deck .nr-curl-page")].map(page => page.querySelectorAll("[data-off]").length)) < 15'),
      mode+' animated only the visible page instead of the chapter');
    assert(steps[1].x<0,mode+' accepted the first input immediately');
    assert.equal(steps[2].x,steps[1].x*2,mode+' accepted the second input immediately');
    assert.equal(steps[3].x,steps[2].x,mode+' ignored repeated keydown');
    assert(steps[1].active>0,mode+' animated with the page switch');
    if (mode==='slide') assert(await browser.evaluate(`document.querySelector('.nr-body').getAnimations().length === 0 &&
      getComputedStyle(document.querySelector('.nr-body')).willChange === 'auto'`), 'sliding keeps the chapter-wide layer out of the animation');
    await waitForReader(browser, '!turnState().active');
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
    await waitForReader(browser, "turnState().first === 'CH1'");
    assert.equal((await browser.evaluate('turnState()')).first,'CH1');
    assert.equal((await browser.evaluate('turnState()')).x,0);
    await browser.evaluate('key("ArrowLeft")');
    await waitForReader(browser, "turnState().first === 'CH0'");
    assert.equal((await browser.evaluate('turnState()')).first,'CH0');
    assert((await browser.evaluate('turnState()')).x<0);
  }
  await browser.evaluate('(async()=>{await mount("scroll");key("End");return true})()');
  assert(await browser.evaluate('document.querySelector(".nr-stage").scrollTop > 0'), 'scroll mode reaches the end of the chapter');
  await browser.evaluate('wheel(100)');
  await waitForReader(browser, "turnState().first === 'CH1'");
  assert.equal(await browser.evaluate('turnState().first'),'CH1','scroll mode crosses the boundary without starting a page-turn effect');
  assert.equal(await browser.evaluate('document.querySelector(".nr-viewport").getAnimations().length'),0);
  await browser.evaluate(`mount("slide",false,{chapterIdx:1,startPage:2,cover:${JSON.stringify(resumeCover)}})`);
  const progress = await waitForReader(browser, `(() => {
    const card = ${entry};
    if (!card?.hasAttribute('data-entry-ready') || !card.querySelector('.nr-entry-icon img')) return false;
    const title = card.querySelector('strong').textContent;
    const percent = card.querySelector('.nr-entry-percent').textContent;
    const cover = card.querySelector('.nr-entry-icon img').getAttribute('src');
    const motion = [card, card.querySelector('.nr-entry-wash'), card.querySelector('.nr-entry-text')]
      .map(element => getComputedStyle(element).animationName);
    const color = card.style.getPropertyValue('--nr-entry-cover-color');
    key('ArrowRight');
    return {title, percent, cover, color, motion, afterTurn: ${entry}?.querySelector('strong').textContent};
  })()`);
  const resume = /^第 2 章 · 第 3 \/ (\d+) 页$/.exec(progress.title);
  assert(resume, '进入阅读器显示恢复的章节和页码');
  assert.equal(progress.percent, Math.round((1 + 2 / Number(resume[1])) / 3 * 100)+'%');
  assert.equal(progress.afterTurn, progress.title, '翻页期间仅显示原进场提示');
  assert.equal(progress.cover, resumeCover);
  assert.equal(progress.color, 'rgb(25 101 218)');
  assert.deepEqual(progress.motion, ['nr-progress-glass-enter', 'nr-progress-wash', 'nr-progress-content']);
  await browser.evaluate('key("a")');
  const panelGlass = `(() => {
    return ['.nr-exit-trigger', '.nr-menu-trigger', '.nr-panel:not([hidden])', '.nr-panel-close']
      .map(selector => getComputedStyle(document.querySelector(selector)).backdropFilter);
  })()`;
  const captureGlass = async name => {
    if (!process.env.MEGULIT_READER_GLASS_SHOTS) return;
    const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.MEGULIT_READER_GLASS_SHOTS, name+'.png'), Buffer.from(shot.data,'base64'));
  };
  if (process.env.MEGULIT_READER_GLASS_SHOTS) {
    for (const [time, name] of [[130, 'reader-entry-cover-color'], [400, 'reader-entry-morph'], [760, 'reader-entry-glass']]) {
      await browser.evaluate(`${entry}.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=${time}})`);
      await captureGlass(name);
    }
    await browser.evaluate(`${entry}.getAnimations({subtree:true}).forEach(a=>a.play())`);
  }
  const readyGlass = `Boolean(window.gsap) &&
    ${panelGlass}.every(filter => filter.includes('nr-refraction-'))`;
  await waitForReader(browser, readyGlass);
  assert(await browser.evaluate(readyGlass), 'GSAP and each optical surface are ready');
  assert.deepEqual((await browser.evaluate(panelGlass)).map(value=>value.match(/blur\(([^)]+)\)/)?.[1]), [
    '3.85px', '3.85px', '11px', '3.85px'
  ], 'buttons and the settings drawer use their respective glass thickness');
  const paperColors = await browser.evaluate(`(() => {
    const root = document.querySelector('.novel-reader');
    const panel = root.querySelector('.nr-panel');
    const light = getComputedStyle(panel).color;
    panel.querySelector('[data-setting="paper"][data-value="night"]').click();
    const dark = getComputedStyle(panel).color;
    panel.querySelector('[data-setting="paper"][data-value="cream"]').click();
    return [light, dark, getComputedStyle(panel).color, !panel.querySelector('[data-setting="chrome"]')];
  })()`);
  assert.deepEqual(paperColors, ['rgb(34, 34, 34)', 'rgb(245, 245, 245)', 'rgb(34, 34, 34)', true]);
  assert((await browser.evaluate(panelGlass)).every(filter => !/brightness|invert|contrast/.test(filter)),
    'glass preserves the tone of the page');
  assert(await browser.evaluate(`[...document.querySelectorAll('.nr-glass-optics filter')].some(filter =>
    filter.querySelector('feDisplacementMap') && filter.querySelector('feImage').getAttribute('href')?.startsWith('data:image/png'))`));
  if (process.env.MEGULIT_READER_GLASS_SHOTS) {
    await waitForReader(browser, `!document.querySelector('.nr-panel').dataset.glassMoving`);
    await captureGlass('reader-glass-panel');
  }
  const { glassClip, exitLens } = await browser.evaluate(`(() => {
    const pattern = document.createElement('div');
    pattern.id = 'glass-optics-pattern';
    pattern.style.cssText = 'position:absolute;inset:0;z-index:2;pointer-events:none;' +
      'background:repeating-linear-gradient(90deg,#d92931 0 20px,#214ad9 20px 40px)';
    document.querySelector('.novel-reader').prepend(pattern);
    const exit = document.querySelector('.nr-exit-trigger');
    const {left,top,width,height} = exit.getBoundingClientRect();
    return {glassClip:{x:Math.floor(left),y:Math.floor(top),width,height,scale:1},
      exitLens:exit.style.getPropertyValue('--nr-glass-refraction')};
  })()`);
  try {
    const sample = () => browser.send('Page.captureScreenshot',{format:'png',clip:glassClip});
    const exit = 'document.querySelector(".nr-exit-trigger")';
    const light = `getComputedStyle(${exit}, '::after')`;
    const unlit = await sample();
    await mouse('mouseMoved', { x: glassClip.x - 14, y: glassClip.y + glassClip.height / 2 });
    await waitForReader(browser, `${light}.getPropertyValue('--nr-glass-light-x') === '0%' && Number(${light}.opacity) > .6`);
    assert(await browser.evaluate(`Number(${light}.opacity) > .6`), 'the rim catches light before the pointer enters');
    assert.notEqual((await sample()).data, unlit.data, 'the moving highlight is rendered');
    await mouse('mouseMoved', { x: glassClip.x + glassClip.width / 2, y: glassClip.y - 8 });
    await waitForReader(browser, `${light}.getPropertyValue('--nr-glass-light-y') === '0%'`);
    await captureGlass('reader-glass-highlight');
    await mouse('mouseMoved', { x: glassClip.x - 170, y: glassClip.y + 120 });
    await waitForReader(browser, `${light}.opacity === '0'`);
    assert.equal(await browser.evaluate(`${light}.opacity`), '0', 'the rim fades as the pointer moves away');
    const refracted = await sample();
    await browser.evaluate('document.querySelector(".nr-exit-trigger").style.setProperty("--nr-glass-refraction", " ")');
    assert.notEqual((await sample()).data, refracted.data, 'the SVG changes the rendered backdrop pixels');
  } finally {
    // 只撤销像素对照用的覆盖，保留阅读器给退出按钮绑定的滤镜。
    await browser.evaluate(`document.querySelector('#glass-optics-pattern').remove();
      document.querySelector('.nr-exit-trigger').style.setProperty('--nr-glass-refraction', ${JSON.stringify(exitLens)}); true;`);
  }
  assert(await browser.evaluate(readyGlass), '像素对照结束后各控件仍使用原有折射效果');
  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  // CSS 媒体查询会先变，等 matchMedia 的 change 回调真正卸下滤镜再切回。
  await waitForReader(browser, `document.querySelector('.nr-reader-ui:not([data-reader-glass])') &&
    !document.querySelector('.nr-glass-optics')`);
  assert.deepEqual(await browser.evaluate(panelGlass), ['none','none','none','none'],
    'turning off Windows-style animations restores the original surfaces while the drawer is open');
  await captureGlass('reader-glass-original');
  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await waitForReader(browser, readyGlass);
  assert.match((await browser.evaluate(panelGlass))[2], /blur/);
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
  await waitForReader(browser, `${sizeState}[4] === '27px'`);
  assert.equal((await browser.evaluate(sizeState))[4], '27px');
  await browser.evaluate(`document.querySelector('[data-setting="typography"]').click();`);
  /* 收起只有两百来毫秒，点完当场看，机器忙的时候也不会错过 */
  assert(await browser.evaluate(`(() => {
    const size = document.querySelector('[data-type-field="size"] input');
    size.value = '30';
    size.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.nr-custom-back').click();
    const panel = document.querySelector('.nr-panel');
    return !panel.hidden && panel.inert && getComputedStyle(panel).display === 'flex';
  })()`), 'the typesetting drawer remains visible during its collapse');
  await waitForReader(browser, 'Boolean(document.querySelector(".nr-panel:not([hidden]) [data-reader-size]"))');
  assert.deepEqual(await browser.evaluate(sizeState), ['30','30px','100%','100%','30px'], '详细排版与主题设置使用同一字号');
  assert.equal(await browser.evaluate('document.querySelector(\'[data-font-step="1"]\').disabled'), true);
  await browser.evaluate('key("Escape")');
  await waitForReader(browser, `!${entry}`);
  assert.equal(await browser.evaluate(`Boolean(${entry})`), false, '进场提示自动收起');
  const openReaderMenu = 'document.querySelector(".nr-menu-trigger").click()';
  await browser.evaluate(openReaderMenu);
  assert(await browser.evaluate(`${menuElement}.getAnimations().some(a => a.effect.getKeyframes()[0].clipPath?.startsWith('inset(')) &&
    getComputedStyle(${menuElement}).backdropFilter.includes('nr-refraction-') &&
    getComputedStyle(${menuElement}).backgroundColor === 'rgba(0, 0, 0, 0)'`),
    'the opening menu reveals its actual lens at full size');
  assert.equal(await browser.evaluate(`${menuElement}.querySelector('.nr-glass-settings')`), null);
  const customDrawer = 'document.querySelector(".novel-reader[data-panel=custom] .nr-panel")';
  const openGlassCustom = 'key("a"); document.querySelector("[data-setting=custom]").click()';
  await browser.evaluate(openGlassCustom);
  const glassSettings = `${customDrawer}.querySelector('.nr-panel-body > .nr-glass-settings')`;
  assert(await browser.evaluate(`Boolean(${glassSettings})`));
  const changeGlassSettings = `values => {
    for (const [key, value] of Object.entries(values)) {
      const knob = ${glassSettings}.querySelector('[data-glass-setting="' + key + '"]');
      knob.value = value;
      knob.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }`;
  assert(await browser.evaluate(`new Promise(resolve => {
    const box = ${customDrawer};
    const initial = box.offsetHeight;
    const observer = new ResizeObserver(([entry]) => {
      const height = Math.round(entry.borderBoxSize[0].blockSize);
      if (height <= initial + 3) return;
      const id = box.style.getPropertyValue('--nr-glass-refraction').split('"')[1];
      observer.disconnect();
      clearTimeout(timeout);
      resolve(Number(document.querySelector(id + ' feImage').getAttribute('height')) === height);
    });
    const timeout = setTimeout(() => { observer.disconnect(); resolve(false); }, 1000);
    observer.observe(box);
    ${glassSettings}.querySelector('summary').click();
  })`), 'the visible map grows with the nested panel instead of clipping at the old height');
  assert.equal(await browser.evaluate(`${glassSettings}.open`), true);
  const exitRefraction = `document.querySelector(document.querySelector('.nr-exit-trigger')
    .style.getPropertyValue('--nr-glass-refraction').split('"')[1])`;
  const originalMap = await browser.evaluate(`${exitRefraction}.querySelector('feImage').getAttribute('href')`);
  await browser.evaluate(`(${changeGlassSettings})({ strength: 0, edge: 1.8, blur: 5 })`);
  await browser.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await waitForReader(browser, `!${customDrawer}.dataset.glassMoving`);
  assert.deepEqual(await browser.evaluate(`(() => {
    const style = getComputedStyle(${customDrawer});
    const filter = ${exitRefraction};
    return [style.backgroundColor.includes('0.94'), style.backdropFilter.includes('blur(5px)'),
      filter.querySelector('feDisplacementMap').getAttribute('scale'),
      filter.querySelector('feImage').getAttribute('href') !== ${JSON.stringify(originalMap)},
      [...${glassSettings}.querySelectorAll('output')].map(output => output.value),
      JSON.parse(localStorage.getItem('megulit-reader-glass'))];
  })()`), [true, true, '0', true, ['0%', '1.8×', '5px'], { strength: 0, edge: 1.8, blur: 5 }]);
  await browser.evaluate(`${glassSettings}.querySelector('[data-glass-reset]').click()`);
  assert.deepEqual(await browser.evaluate(`[...${glassSettings}.querySelectorAll('output')].map(output => output.value)`),
    ['100%', '1×', '11px']);
  if (process.env.MEGULIT_READER_GLASS_SHOTS) {
    await waitForReader(browser, `!${customDrawer}.dataset.glassMoving`);
    await captureGlass('reader-glass-custom');
  }
  await assertReaderDetailsCollapse(browser, glassSettings);
  await browser.evaluate(`(${changeGlassSettings})({ blur: 5 }); key('Escape'); ${openReaderMenu}`);
  assert(await browser.evaluate(`(() => {
    const before = turnState().x;
    ${openReaderMenu};
    key('ArrowRight');
    const closing = ${menuElement}.getAnimations()[0];
    closing.pause();
    closing.currentTime = 145;
    return turnState().x !== before && ${menuElement}.inert && !${menuElement}.hidden;
  })()`), 'page navigation remains available while the inert menu is retracting');
  assert(await browser.evaluate(`getComputedStyle(${menuElement}).transform.startsWith('matrix(')`));
  await browser.evaluate(`${menuElement}.getAnimations()[0].play()`);
  await waitForReader(browser, `getComputedStyle(${menuElement}).display === 'none'`);
  assert.equal(await browser.evaluate(`getComputedStyle(${menuElement}).display`), 'none');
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
  await browser.evaluate(openGlassCustom);
  await browser.evaluate(`${glassSettings}.querySelector('summary').click()`);
  assert.equal(await browser.evaluate(`${glassSettings}.querySelector('[data-glass-setting="blur"]').value`), '5');
  await browser.evaluate(`${glassSettings}.querySelector('[data-glass-reset]').click()`);
  await browser.evaluate('document.querySelector(".nr-exit-trigger").click()');
  await browser.evaluate('(async()=>{await mount("curl",true);return !!window.reader})()');
  await browser.evaluate('wheel(100);wheel(100);wheel(100);releaseChapter()');
  await waitForReader(browser, "turnState().first === 'CH1'");
  const afterBurst=await browser.evaluate('turnState()');
  assert.equal(afterBurst.first,'CH1','an unfinished illustration did not block the next chapter');
  assert(afterBurst.x<0,'turns during the chapter request were applied');
  const pageAfter=await browser.evaluate('turnState().x');
  await browser.evaluate('key("Home")');
  await waitForReader(browser, 'picturePending()');
  await browser.evaluate('releaseImage()');
  await waitForReader(browser, 'Boolean(picture()?.matches("canvas") || picture()?.complete)');
  assert.equal(await browser.evaluate('Boolean(picture()?.naturalWidth || picture()?.width)'),true,'the high-resolution illustration arrived in its page');
  assert.equal(await browser.evaluate('turnState().x'),0,'decoding the picture did not move the reader');
  await browser.evaluate('wheel(100);wheel(100)');
  assert.equal(await browser.evaluate('turnState().x'),pageAfter,'the same inputs returned to the same page after loading the image');

  await browser.evaluate(`mount('scroll', false, {api: async action => {
    if (action === 'novel_detail') return {book:{languages:'en',chapterCount:1}};
    if (action === 'novel_chapter') return {idx:0,paragraphs:['A quiet library.'],images:[{after:1,file:'late.png'}]};
    if (action === 'novel_image') return new Promise(resolve => {
      window.finishPicture = () => resolve({mime:'image/png',data:document.createElement('canvas').toDataURL().split(',')[1]});
    });
    if (action === 'novel_bookmarks') return [];
    return {};
  }})`);
  await waitForReader(browser, 'Boolean(window.finishPicture)');
  await mouse('mouseMoved',await browser.evaluate('glyph(1)'));
  await waitForReader(browser, "Boolean(document.querySelector('.nr-word-hover'))");
  await browser.evaluate('finishPicture()');
  await waitForReader(browser, 'Boolean(picture())');
  const stalePictureHover = await browser.evaluate("Boolean(document.querySelector('.nr-hover-layer .nr-word'))");

  await browser.evaluate('(async()=>{await mount("fade","adjacent");return true})()');
  await waitForReader(browser, 'adjacentRequests().length >= 2');
  assert.deepEqual(await browser.evaluate('adjacentRequests()'),['first.png','second.png'],
    'both adjacent illustrations began loading before either one decoded');
  await browser.evaluate(`releaseImage('second.png','#da5534'); releaseImage('first.png','#173458')`);
  await waitForReader(browser, 'document.querySelectorAll(".nr-viewport figure canvas").length >= 2');
  assert.equal(await browser.evaluate('document.querySelectorAll(".nr-viewport figure canvas").length'),2,
    'both illustration surfaces were prepared before turning');
  assert.equal(await browser.evaluate('getComputedStyle(picture()).boxShadow'),'none','illustrations have no simulated drop shadow');
  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  const visible = await browser.evaluate(`(()=>{
    const viewport=document.querySelector('.nr-viewport');
    const atCenter=()=>document.elementFromPoint(innerWidth/2,160)?.closest('figure')?.dataset.nrImg;
    const turns=[];
    for(const input of [100,-100,100,-100]){
      wheel(input);
      const veil=viewport.parentElement.querySelector('.nr-page-fade');
      const fade=veil?.getAnimations()[0];
      if(fade){fade.pause();fade.currentTime=32;}
      const leaving=viewport.querySelector('canvas').getAnimations()[0] || [...viewport.querySelectorAll('canvas')].at(-1).getAnimations()[0];
      if(leaving){leaving.pause();leaving.currentTime=32;}
      const prior=leaving?.effect.target;
      turns.push({file:atCenter(),veil:veil&&Number(getComputedStyle(veil).opacity),
        viewportOpacity:Number(getComputedStyle(viewport).opacity),outgoing:prior&&Number(getComputedStyle(prior).opacity)});
    }
    return turns;
  })()`);
  assert.deepEqual(visible.map(turn=>turn.file),['second.png','first.png','second.png','first.png'],
    'every input selected the correct illustration in that input frame');
  assert(visible.every(turn=>turn.veil>0&&turn.viewportOpacity===1),
    'quick fade-ins animate the paper without fading the entire chapter layer');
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
  await browser.evaluate('document.querySelector(".nr-stage").getAnimations({subtree:true}).forEach(animation=>animation.finish())');
  const settled = await samplePaint();
  assert.deepEqual(settled,[23,52,88],'the final painted page contains the original blue illustration');
  assert(blended[0]>settled[0]+35 && blended[2]<200,'the captured in-between frame blends the outgoing orange illustration with the blue destination');
  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await browser.evaluate(`(() => {
    wheel(100);
    return document.querySelector('.nr-stage').getAnimations({ subtree: true }).length;
  })()`), 0, 'quick fade follows the system animation setting');
  await browser.evaluate('(async()=>{await mount("slide","bilingual");calls.length=0;return true})()');
  const sourceLayout = `(()=>{
    const paragraph=document.querySelector('.nr-body p');
    const box=paragraph.getBoundingClientRect();
    return {indent:getComputedStyle(paragraph).textIndent,wordBoxes:wordBoxes(paragraph).map(rect=>{
      return [rect.x-box.x,rect.y-box.y,rect.width,rect.height];
    })};
  })()`;
  const originalLayout = await browser.evaluate(sourceLayout);
  assert(new Set(originalLayout.wordBoxes.map(([, y]) => y)).size > 1, 'the source paragraph wraps naturally');
  await browser.evaluate('document.querySelector("[data-reader-action=language]").click()');
  const pairs = 'Array.from(document.querySelectorAll(".nr-body p[data-i]")).map(para=>[para.textContent,para.nextElementSibling?.closest("[data-nr-translation]")?.textContent])';
  await waitForReader(browser, `${pairs}[0]?.[1]`);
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
  await waitForReader(browser, "openLookup()?.kind === 'range'");
  const picked = await browser.evaluate('({text:selectedText(),sentence:openLookup().text,context:openLookup().context,rects:openLookup().rects,marks:document.querySelectorAll(".nr-selection-layer span").length})');
  assert.ok(picked.text && jpParagraphs[0].includes(picked.text), '点读框只拿到实际选中的文字：' + picked.text);
  assert.ok(picked.sentence.includes(picked.text) && /[。！？]$/.test(picked.sentence), '连同整句作上下文');
  assert.equal(picked.context.sentence, picked.sentence);
  assert.equal(typeof picked.context.bookId, 'string');
  assert.equal(picked.context.excerpt.paragraph, 0, '收藏句子时记得住它在书里的位置');
  assert.ok(picked.marks > 0 && picked.rects === picked.marks, '选区留在页上，点读框按选区的位置摆');
  assert.equal(await browser.evaluate('calls.filter(item=>item[0]==="daily_translate").length'), 0, '选区翻译由点读框做，阅读页不另外调翻译');
  await browser.evaluate('key("Escape")');
  await browser.evaluate('key("a");document.querySelector("[data-setting=custom]").click()');
  assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll("[data-setting=translationSource]"),button=>button.dataset.value)'),
    ['auto','edition','google','model','api'], 'custom settings show automatic and the four translation sources');
  assert.equal(await browser.evaluate('document.querySelector("[data-setting=translationSource][data-value=google]").textContent'), '机翻（谷歌）', '免费机翻标明是机翻');
  const selectTranslation = mode => browser.evaluate(`document.querySelector('[data-setting=translationSource][data-value="${mode}"]').click()`);
  await selectTranslation('google');
  assert(await browser.evaluate('Array.from(document.querySelectorAll(".nr-paragraph-translation")).every(span=>!span.hidden&&!span.textContent&&span.clientHeight>0)'),
    'waiting translations already occupy one line per source paragraph');
  const callsFor = mode => browser.evaluate(mode === 'api' ? `calls.filter(([action])=>action==='novel_translate').at(-1)?.[1].items.map(item=>item.text)` : `calls.filter(([action,args])=>action==='daily_translate'&&args.mode==='${mode}').at(-1)?.[1].texts`);
  await waitForReader(browser, `calls.some(([action, args]) => action === 'daily_translate' && args.mode === 'google')`);
  assert.deepEqual(await callsFor('google'),jpParagraphs);
  for(const mode of ['model','api']){
    await selectTranslation(mode);
    await waitForReader(browser, `${pairs}[0]?.[1]?.startsWith(${JSON.stringify(mode + ' ')})`);
    assert.deepEqual(await callsFor(mode),jpParagraphs);
    assert.deepEqual((await browser.evaluate(pairs)).map(pair=>pair[1]),jpParagraphs.map(text=>mode+' '+text));
  }
  await browser.evaluate('releaseTranslation(); new Promise(resolve => requestAnimationFrame(resolve))');
  assert.equal((await browser.evaluate(pairs))[0][1], 'api '+jpParagraphs[0], 'a late result cannot overwrite the selected mode');
  await browser.evaluate('key("Escape")');
  await browser.evaluate(`(async()=>{
    localStorage.setItem('megulit-novel-reader',JSON.stringify({turn:'slide',spread:'single',bilingual:true,translationSource:'google'}));
    window.releaseTranslation = null;
    window.longMachineTranslation = true;
    await mount('slide','bilingual',{keepPrefs:true});
    return true;
  })()`);
  const paragraphPositions = `[...document.querySelectorAll('.nr-body p[data-i]')].map(node=>{
    const { x,y,width,height } = node.getBoundingClientRect(); return [x,y,width,height];
  })`;
  const beforeTranslation = await browser.evaluate(paragraphPositions);
  const beforeSlot = await browser.evaluate('document.querySelector("[data-nr-translation]").clientHeight');
  const beforePage = await browser.evaluate('turnState().x');
  await waitForReader(browser, 'Boolean(window.releaseTranslation)');
  assert(await browser.evaluate('Boolean(window.releaseTranslation)'), 'machine translation is still pending while the original is readable');
  await mouse('mouseMoved',await browser.evaluate('glyph(1)'));
  await waitForReader(browser, "Boolean(document.querySelector('.nr-word-hover'))");
  await browser.evaluate('releaseTranslation()');
  await waitForReader(browser, `${pairs}[0]?.[1]`);
  assert.deepEqual({picture:stalePictureHover,translation:await browser.evaluate("Boolean(document.querySelector('.nr-hover-layer .nr-word'))")},
    {picture:false,translation:false}, '迟到的插图和译文不保留旧位置的悬停线');
  assert((await browser.evaluate(pairs))[0][1].length > 300, 'the delayed long translation is displayed');
  assert.deepEqual(await browser.evaluate(paragraphPositions), beforeTranslation, 'late translation does not move the source text or change its wrapping');
  assert.equal(await browser.evaluate('turnState().x'), beforePage);
  assert.equal(await browser.evaluate('document.querySelector("[data-nr-translation]").clientHeight'), beforeSlot,
    'the translation viewport keeps its reserved size');
  assert(await browser.evaluate(`(() => {
    const box = document.querySelector('[data-nr-translation]');
    box.scrollTop = box.scrollHeight;
    return box.scrollTop > 0;
  })()`), 'the full translation remains accessible in an overflowing slot');
  await browser.evaluate('window.longMachineTranslation=false');

  await browser.evaluate(`(async()=>{
    localStorage.setItem('megulit-novel-reader',JSON.stringify({turn:'slide',dir:'v',bilingual:true,translationSource:'edition'}));
    window.delayLocalTranslation = true;
    await mount('slide','bilingual',{keepPrefs:true});
    return true;
  })()`);
  assert(await browser.evaluate('Boolean(window.releaseLocalTranslation)'), 'the chapter opens while its local edition is still aligning');
  const beforeAlignment = await browser.evaluate(paragraphPositions);
  await browser.evaluate('releaseLocalTranslation()');
  await waitForReader(browser, `${pairs}[0]?.[1]`);
  assert((await browser.evaluate(pairs))[0][1].startsWith('迟到的译文'));
  assert.deepEqual(await browser.evaluate(paragraphPositions), beforeAlignment, 'late local alignment leaves the vertical text in place');
  assert.equal(await browser.evaluate('document.querySelectorAll("[data-nr-translation]:not([hidden])").length'), 2,
    'an unmatched paragraph keeps its reserved space in the already visible chapter');
  await browser.evaluate('window.delayLocalTranslation=false');

  /* 没有汉化的书、来源「自动」：用用户配置的翻译 API（novel_translate，带书的信息和本章前文），不走免费机翻；
     没配 API：不显示译文，提示去配置（不偷偷退回机翻） */
  const openRaw = missing => browser.evaluate(`(async()=>{
    localStorage.setItem('megulit-novel-reader',JSON.stringify({turn:'slide',spread:'single',bilingual:true}));
    calls.length=0; window.apiMissing=${missing}; window.openedSettings='';
    await mount('slide','raw',{keepPrefs:true,openSettings:section=>{window.openedSettings=section;}});
    return true;
  })()`);
  await openRaw(false);
  await waitForReader(browser, `${pairs}[0]?.[1]?.startsWith('api ')`);
  const sentRaw = await browser.evaluate(`calls.find(([action])=>action==='novel_translate')[1]`);
  assert.deepEqual(sentRaw.book, {id:'fixture'}, '按书存档案和缓存');
  assert.equal(sentRaw.title, '原書');
  assert.deepEqual(sentRaw.items.map(item=>item.text), jpParagraphs, '没有汉化：自动用 API 翻译');
  assert.equal(await browser.evaluate('calls.filter(([action])=>action==="daily_translate").length'), 0, '不走免费机翻');
  assert.equal(await browser.evaluate('document.querySelector("[data-nr-source-notice]").hidden'), true, '配了 API：不提示');
  await openRaw(true);
  await waitForReader(browser, '!document.querySelector("[data-nr-source-notice]").hidden');
  assert.match(await browser.evaluate('document.querySelector("[data-nr-source-notice]").textContent'), /没有汉化，也还没有配置翻译 API/);
  assert.equal(await browser.evaluate('document.querySelectorAll("[data-nr-translation]:not([hidden])").length'), 0, '没配 API：不显示译文');
  assert.equal(await browser.evaluate('calls.filter(([action])=>action==="daily_translate").length'), 0, '没配 API 也不退回免费机翻');
  await browser.evaluate('document.querySelector("[data-nr-configure]").click()');
  await waitForReader(browser, 'window.openedSettings');
  assert.equal(await browser.evaluate('window.openedSettings'), 'translation', '「去配置」打开 设置 → 翻译');
  await browser.evaluate('window.apiMissing=false');

  /* API 中途失败：不存空串，这段给「点一下重试」的小提示，不弹窗；点了重新请求，取到就显示 */
  await browser.evaluate(`(async()=>{window.apiFail=true;window.err='';await window.reader?.exit();await new Promise(r=>setTimeout(r,50));
    localStorage.setItem('megulit-novel-reader',JSON.stringify({turn:'slide',spread:'single',bilingual:true}));calls.length=0;
    await mount('slide','raw',{keepPrefs:true});return true;})()`);
  await waitForReader(browser, 'document.querySelector("[data-nr-retry]")');
  assert.match(await browser.evaluate('document.querySelector("[data-nr-retry]").textContent'), /点一下重试/);
  assert.equal(await browser.evaluate('window.err || ""'), '', 'API 失败不弹提示打断阅读');
  await browser.evaluate('window.apiFail=false; document.querySelector("[data-nr-retry]").click()');
  await waitForReader(browser, `${pairs}.every(pair=>pair[1]?.startsWith('api '))`);
  assert.equal(await browser.evaluate('document.querySelectorAll("[data-nr-retry]").length'), 0, '重试取到后提示消失');

  /* 2026-12-14 無職転生（无职转生）：翻译 API 拒绝了密钥（DeepSeek 401）。整章一条提示写明原因，不在每段挂「重试」；
     阅读页停在后台进设置改好密钥（设置页发 megulit:translation-settings-saved），回来就重新请求、出现译文 */
  await browser.evaluate(`(async()=>{window.apiRefused='NOVEL_TRANSLATION_FAILED_KEY';await window.reader?.exit();await new Promise(r=>setTimeout(r,50));
    localStorage.setItem('megulit-novel-reader',JSON.stringify({turn:'slide',spread:'single',bilingual:true}));calls.length=0;
    await mount('slide','raw',{keepPrefs:true});return true;})()`);
  await waitForReader(browser, '!document.querySelector("[data-nr-source-notice]").hidden');
  assert.match(await browser.evaluate('document.querySelector("[data-nr-source-notice]").textContent'), /密钥无效/, '提示写明是密钥的问题');
  assert.equal(await browser.evaluate('document.querySelectorAll("[data-nr-retry]").length'), 0, '被拒：段落下不挂重试');
  await browser.evaluate(`window.apiRefused=null; dispatchEvent(new CustomEvent('megulit:translation-settings-saved')); true`);
  await waitForReader(browser, `${pairs}.length && ${pairs}.every(pair=>pair[1]?.startsWith('api '))`);
  assert.equal(await browser.evaluate('document.querySelector("[data-nr-source-notice]").hidden'), true, '设置改好后提示去掉');

  /* 英文书（自动）：不送付费 API，照旧免费机翻 */
  await browser.evaluate(`(async()=>{await window.reader?.exit();await new Promise(r=>setTimeout(r,50));
    localStorage.setItem('megulit-novel-reader',JSON.stringify({turn:'slide',spread:'single',bilingual:true}));calls.length=0;
    await mount('slide','english',{keepPrefs:true});return true;})()`);
  await waitForReader(browser, `calls.some(([action,args])=>action==='daily_translate'&&args.mode==='google')`);
  assert.equal(await browser.evaluate('calls.filter(([action])=>action==="novel_translate").length'), 0, '英文书自动时不送付费 API');
  await browser.evaluate('window.releaseTranslation?.()');

  await browser.evaluate('(async()=>{await mount("slide"); window.chapterProgressCard = document.querySelector(".nr-entry-progress"); return true})()');
  for (const next of [1, 2]) {
    await browser.evaluate('key("End");key("ArrowRight")');
    await waitForReader(browser, `turnState().first === 'CH${next}'`);
    assert.equal(await browser.evaluate('turnState().first'), 'CH'+next);
  }
  assert.deepEqual(await browser.evaluate(`[
    document.querySelectorAll('.nr-entry-progress').length,
    ${entry}===window.chapterProgressCard,
    ${entry}.querySelector('.nr-entry-text > span').textContent,
    ${entry}.querySelector('strong').textContent.startsWith('第 3 章'),
    ${entry}.querySelector('small').textContent,
    ${entry}.querySelector('.nr-entry-percent').textContent
  ]`), [1, true, '已切换章节', true, '测试章节 3', '67%'], 'rapid chapter switches update the same progress card with the latest chapter');
  const generatedRuby = 'document.querySelector(".nr-auto-ruby span, .nr-body rt")';
  const sourceBounds = `(() => {
    const paragraph = document.querySelector('.nr-body p');
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    return [...range.getClientRects()].map(({ x, y, width, height }) => [x,y,width,height]);
  })()`;
  for (const [dir, bilingual, fullscreen] of [['h', true, false], ['v', false, true], ['s', false, false]]) {
    await browser.evaluate(`(async () => {
      localStorage.setItem('megulit-novel-reader', JSON.stringify({ ruby:'on', dir:'${dir}', bilingual:${bilingual}, fullscreen:${fullscreen} }));
      window.delayRuby = true;
      await mountRuby(false,false);
      window.initialRubyParagraph = document.querySelector('.nr-body p');
    })()`);
    const before = await browser.evaluate(sourceBounds);
    assert.equal(await browser.evaluate("getComputedStyle(initialRubyParagraph).visibility"), 'hidden',
      `the first spread waits for its readings (${dir})`);
    await browser.evaluate('window.delayRuby = false; releaseRuby()');
    await waitForReader(browser, `Boolean(${generatedRuby})`);
    assert.deepEqual(await browser.evaluate(`[
      getComputedStyle(initialRubyParagraph).visibility,
      ${generatedRuby}?.textContent,
      ${generatedRuby} && getComputedStyle(${generatedRuby}).visibility
    ]`), ['visible', 'い', 'visible'], `the first spread and its ruby appear together (${dir})`);
    assert(await browser.evaluate("document.querySelector('.nr-body p') === initialRubyParagraph"),
      `late readings preserve the original paragraph (${dir})`);
    assert.deepEqual(await browser.evaluate(sourceBounds), before, `late readings preserve the glyph positions (${dir})`);
  }
  assert.deepEqual(await browser.evaluate('window.unhandled'), []);

  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  for (const mode of ['slide', 'fade', 'curl']) {
    await browser.evaluate(`mountReadingRuby('${mode}')`);
    assert.deepEqual(await browser.evaluate(`[window.readingRubyCalls.length,${generatedRuby}?.textContent]`),
      [0,'ほん'], 'a cached chapter shows its first spread without a second annotation request');
    const firstFrames = await browser.evaluate(`(async()=>{
      wheel(100);
      const root=document.querySelector('.novel-reader');
      const stage=root.querySelector('.nr-stage');
      const ruby=root.querySelector('.nr-auto-ruby');
      const state=()=>[ruby.parentElement===stage,!!ruby.firstElementChild,
        getComputedStyle(ruby).visibility,turnState().active>0];
      const beforeFrame=state();
      await new Promise(requestAnimationFrame);
      return [beforeFrame,state()];
    })()`);
    assert.deepEqual(firstFrames, [[true,true,'visible',true],[true,true,'visible',true]],
      mode+' paints both layers before the first animated frame');
  }

  await browser.evaluate('key("End"); key("ArrowRight")');
  await waitForReader(browser, "turnState().first === '本の次'");
  assert.deepEqual(await browser.evaluate(`[turnState().first,${generatedRuby}?.textContent,window.readingRubyCalls.length]`),
    ['本の次','ほん',0], 'the first spread of a cached next chapter also contains both layers');

  await browser.evaluate('mountReadingRuby("fade",false)');
  await waitForReader(browser, 'Boolean(window.finishFullRuby)');
  await browser.evaluate('window.holdNextRuby=true;wheel(100)');
  await waitForReader(browser, 'Boolean(window.finishNextRuby)');
  assert.equal(await browser.evaluate("getComputedStyle(document.querySelector('.nr-body p')).visibility"),
    'hidden','an uncached destination stays concealed together with its readings');
  await browser.evaluate('window.holdNextRuby=false; finishNextRuby()');
  await waitForReader(browser, `Boolean(${generatedRuby})`);
  assert.deepEqual(await browser.evaluate(`[getComputedStyle(document.querySelector('.nr-body p')).visibility,
    ${generatedRuby}?.textContent]`), ['visible','ほん'], 'the flipped page reveals when its visible paragraph readings are ready');
  await browser.evaluate(`window.holdNextRuby=true; window.finishNextRuby=undefined; key("End")`);
  await waitForReader(browser, 'Boolean(window.finishNextRuby)');
  await browser.evaluate("window.holdRubyExit=true; document.querySelector('.nr-exit-trigger').click(); finishFullRuby();");
  assert.equal(await browser.evaluate("getComputedStyle(document.querySelector('.nr-body p')).visibility"),
    'hidden','a late chapter-wide result cannot reveal pending text while closing');
  await browser.evaluate('window.holdNextRuby=false; window.holdRubyExit=false; finishNextRuby(); finishRubyExit();');
  assert.equal(await browser.evaluate('hasReader()'),false);

  await browser.evaluate(`(async () => {
    window.delayRuby = true;
    await mountRuby(false, false);
    document.querySelector('.nr-exit-trigger').click();
  })()`);
  await waitForReader(browser, '!hasReader()');
  assert.equal(await browser.evaluate('hasReader()'), false, 'closing remains responsive while initial ruby is pending');
  await browser.evaluate('window.delayRuby = false; releaseRuby()');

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
  assert.equal(await browser.evaluate('rubyCalls'), 1, '面板打开时也会请求后台注音');
  assert.equal(await browser.evaluate(`getComputedStyle(${rubyReading}).display`), 'none', '晚到的注音沿用关闭状态');
  await browser.evaluate('(async()=>{await mountRuby(false);key("a");return true})()');
  await browser.evaluate(openCustom);
  assert.equal(await browser.evaluate(`${rubySwitch}.getAttribute("aria-checked")`), 'false');
  await browser.evaluate(`${rubySwitch}.click()`);
  assert(await browser.evaluate(`${rubyReading}.getBoundingClientRect().height > 0`), '开启后原书注音立即可见');
  await browser.evaluate('key("Escape")');
  /* 面板关上，正文移回原位以后再量字的位置 */
  await waitForReader(browser, "!document.querySelector('.nr-stage').style.translate && !document.querySelector('.nr-stage').getAnimations().length");
  const firstRubyGlyph = await browser.evaluate(`(()=>{
    const first=document.querySelector('.nr-body ruby').firstChild;
    const range=document.createRange();
    range.setStart(first,0);range.setEnd(first,1);
    const rect=range.getBoundingClientRect();
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
  })()`);
  await dragSentence(firstRubyGlyph, await browser.evaluate(`(()=>{
    const node=document.querySelector('.nr-body p').lastChild;
    const range=document.createRange();
    range.setStart(node,node.data.indexOf('行'));range.setEnd(node,node.data.indexOf('行')+1);
    const rect=range.getBoundingClientRect();
    return {x:Math.floor(rect.left+rect.width/2),y:Math.floor(rect.top+rect.height/2)};
  })()`));
  await waitForReader(browser, "openLookup()?.kind === 'range'");
  assert.equal((await browser.evaluate('openLookup().text')).includes('としょかん'), false);
  assert.match(await browser.evaluate('selectedText()'), /^図書館（ここ）へ/u, '交给点读框的文字忽略注音并保留正文括号');
  await browser.evaluate('key("Escape")');
  const rubyWord = await browser.evaluate(`(() => {
    const node = document.querySelector('.nr-body ruby').firstChild;
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 1);
    const rect = range.getBoundingClientRect();
    return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
  })()`);
  await mouse('mouseMoved',rubyWord);
  await waitForReader(browser, "document.querySelector('.nr-word-hover')");
  assert.equal(await browser.evaluate(`document.querySelector('.nr-word-hover').getBoundingClientRect().width`),
    await browser.evaluate(`(() => {
      const range=document.createRange();
      range.selectNodeContents(document.querySelector('.nr-body ruby').firstChild);
      return range.getBoundingClientRect().width;
    })()`), '跨词注音按整组正文画线，不包含隐藏的括号读音');
  await mouse('mousePressed',rubyWord,'left',1);
  await mouse('mouseReleased',rubyWord,'left');
  await waitForReader(browser, "openLookup()?.kind === 'word'");
  assert.equal(await browser.evaluate('panelTitle()'), '図書館', 'the lookup card uses the base word without the printed ruby');
  assert.equal(await browser.evaluate('openLookup().text'), '図書館（ここ）へ行く。', '整句不带注音读音');
  assert.ok(await browser.evaluate('openLookup().rects') > 0, '查到的词在页上有位置');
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
  const plainReading = `(async () => {
    const text = document.querySelector('.nr-body p');
    const range = document.createRange();
    range.setStart(text.firstChild, 0);
    range.setEnd(text.firstChild, 1);
    const first = range.getBoundingClientRect();
    const gesture = { bubbles: true, cancelable: true, pointerType: 'mouse', pointerId: 22,
      button: 0, clientX: first.left + first.width / 2, clientY: first.top + first.height / 2 };
    text.dispatchEvent(new PointerEvent('pointermove', gesture));
    await new Promise(resolve => requestAnimationFrame(resolve));
    const hover = document.querySelectorAll('.nr-hover-layer .nr-word').length;
    const nativeSelection = text.dispatchEvent(new PointerEvent('pointerdown', gesture));
    text.dispatchEvent(new PointerEvent('pointerup', gesture));
    text.dispatchEvent(new PointerEvent('click', { ...gesture, pointerType: 'touch' }));
    return [nativeSelection, hover, window.openLookup()?1:0, studyCalls];
  })()`;
  await browser.evaluate('key("Escape")');
  assert.deepEqual(await browser.evaluate(plainReading), [true, 0, 0, []],
    'a Chinese edition keeps native selection and does not start word or sentence lookup');
  await browser.evaluate(`mountRuby(false,false,'','天色渐暗，远处的灯火在山间闪烁。她沿着河畔的石阶慢慢走回家。')`);
  assert.deepEqual(await browser.evaluate(plainReading), [true, 0, 0, []],
    'unlabelled Chinese text also opens without learning calls or clickable words');
  await browser.evaluate('(async()=>{await mountRuby(false);key("a");return true})()');
  await browser.evaluate(openCustom);
  assert.equal(await browser.evaluate(`${rubySwitch}.getAttribute('aria-checked')`), 'true', '返回日文书时恢复偏好');

  await browser.evaluate(`(async()=>{
    const {mountBookCovers}=await import('/history-view.js');
    const box=document.createElement('div');
    box.id='history-cover-fixture';
    box.innerHTML='<span class="history-cover" data-book-cover="fixture"></span>';
    document.body.prepend(box);
    const canvas=document.createElement('canvas');
    window.stopCoverFixture=mountBookCovers(box,async id=>id==='fixture'?canvas.toDataURL():'');
  })()`);
  const coverWidth = await waitForReader(browser, "document.querySelector('#history-cover-fixture img.history-cover')?.naturalWidth");
  assert(coverWidth > 0, 'the visible history placeholder is replaced by the decoded cover');
  await browser.evaluate("stopCoverFixture(); document.querySelector('#history-cover-fixture').remove()");
  const download = await browser.evaluate(`(async()=>{
    versionFixture();
    document.querySelector('[data-source-download]').click();
    document.querySelector('.nv-import-dialog [data-import-action=confirm]').click();
    await new Promise(resolve=>setTimeout(resolve,0));
    return { picker:!!document.querySelector('[data-nv-edition]'), args:chosenDownload };
  })()`);
  assert.equal(download.picker,false);
  assert.equal(download.args.id,'1');
  assert.equal(download.args.hash,'aaa111','the download belongs to the individual discovery card');
  await browser.evaluate('(async()=>{await mountEditionShelf();return true})()');
  await waitForReader(browser, 'Boolean(document.querySelector("[data-nv-book=jp]"))');
  await browser.evaluate('document.querySelector("[data-nv-book=jp]").click()');
  await waitForReader(browser, 'Boolean(document.querySelector("#main [data-nv-edition]"))');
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
  await browser.evaluate('releaseEdition(); new Promise(resolve => requestAnimationFrame(resolve))');
  assert.equal(await browser.evaluate('document.querySelector("#main .nv-detail h2").textContent'),'山の図書館',
    '返回当前版本后，迟到的请求不会覆盖详情');
  await chooseEdition('cn');
  await browser.evaluate('releaseEdition()');
  await waitForReader(browser, `document.querySelector('#main .nv-detail h2')?.textContent === '山间图书馆'`);
  assert.equal(await browser.evaluate('document.querySelector("#main .nv-detail h2").textContent'),'山间图书馆');
  assert.equal(await browser.evaluate('document.activeElement.dataset.nvEdition === ""'),true, '语言版本选择器保留焦点');
  for (const layout of ['cover','list','flow']) {
    await browser.evaluate(`(async()=>{await mountShelfFixture("${layout}");return true})()`);
    const rendered = `document.querySelector('[data-nv-layout="${layout}"] [data-nv-collection-card]')`;
    await waitForReader(browser, 'Boolean(' + rendered + ')');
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
    await waitForReader(browser, `${ordered}.length > 0`);
  };
  const pointOn = (id, u, v, inner = '.nv-cover') => browser.evaluate(`(()=>{
    const card=document.querySelector('[data-nv-book="${id}"]');
    const rect=("${inner}" ? card.querySelector("${inner}") : card).getBoundingClientRect();
    return {x:Math.round(rect.x+${u}*rect.width),y:Math.round(rect.y+${v}*rect.height)};
  })()`);
  const dragTo = async (from, to) => {
    await mouse('mousePressed',from,'left',1);
    await mouse('mouseMoved',to,'none',1);
    await waitForReader(browser, 'Boolean(document.querySelector("[data-nv-sorting]"))');
    await browser.evaluate('new Promise(resolve => requestAnimationFrame(resolve))');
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
  await waitForReader(browser, 'Boolean(document.querySelector(".nv-flow-feature[data-open]"))');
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
  await waitForReader(browser, 'Boolean(document.querySelector("[data-nv-collection-head]"))');
  assert.deepEqual(await browser.evaluate(ordered),['drag-2','drag-3']);
  assert(await browser.evaluate('document.getAnimations().some(animation=>animation.id==="nv-collection-fan")'),'the volumes fan out from the stack');
  await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await waitForReader(browser, `!document.getAnimations().some(animation => animation.id === 'nv-collection-fan')`);
  assert.equal(await browser.evaluate('document.getAnimations().some(animation=>animation.id==="nv-collection-fan")'),false);
  assert.equal(await browser.evaluate('getComputedStyle(document.querySelector(".nv-flow-volume")).transitionDuration'),'0s');
  /* 书只在点它时抽出来（novel-flow-select.test.cjs） */
  await browser.evaluate('document.querySelector(".nv-flow-book[data-active] .nv-flow-cover").click()');
  await waitForReader(browser, 'Boolean(document.querySelector(".nv-flow-feature[data-open]"))');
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
  await waitForReader(browser, 'Boolean(document.querySelector(".nv-flow-feature[data-open]"))');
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
    await waitForReader(browser, `Boolean(${front} && ${front} !== wrapSource)`);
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
  await browser.evaluate('document.querySelector(".nv-flow-book[data-active] .nv-flow-cover").click()');
  await waitForReader(browser, 'Boolean(document.querySelector(".nv-flow-art"))');
  assert.equal(await browser.evaluate('document.querySelector(".nv-flow-art").getAttribute("src")'),listed);
  await coverFor('flow',true);
  assert.equal(await browser.evaluate(`getComputedStyle(document.querySelector("${wrap} .nv-flow-spine")).color`),'rgb(0, 0, 0)');
  await browser.evaluate('window.transparentWrapBack = true');
  await coverFor('flow');
  const backClip = await browser.evaluate(`(() => {
    const flow = document.querySelector('.nv-flow');
    const field = document.createElement('div');
    field.id = 'test-wrap-back';
    field.style.cssText = 'position:absolute;left:20px;top:0;width:160px;height:180px;z-index:8;background:#ff00ff';
    const volume = flow.querySelector('${wrap}').cloneNode(true);
    volume.style.cssText += ';--nv-book-binding:#586471;--nv-book-height:140px;--nv-book-width:100px;left:30px;top:20px;transform:rotateY(180deg);transition:none';
    field.append(volume);
    flow.append(field);
    const back = volume.querySelector('.nv-flow-back').getBoundingClientRect();
    return { x: Math.round(back.left), y: Math.round(back.top), width: 100, height: 140, scale: 1 };
  })()`);
  const samplePixels = async (points, clip) => {
    const shot = await browser.send('Page.captureScreenshot', { format: 'png', clip });
    return browser.evaluate(`(async () => {
      const picture = new Image();
      picture.src = 'data:image/png;base64,${shot.data}';
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.width;
      canvas.height = picture.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(picture, 0, 0);
      return ${JSON.stringify(points)}.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3));
    })()`);
  };
  const rearPixels = await samplePixels([[20, 70], [50, 70]], backClip);
  assert(rearPixels[0][0] > rearPixels[0][1] * 2, 'the opaque artwork remains visible on the back cover');
  assert.deepEqual(rearPixels[1], [88, 100, 113], 'transparent wrap art shows the binding instead of the shelf');
  await browser.evaluate("document.getElementById('test-wrap-back').remove(); window.transparentWrapBack = false");

  await browser.evaluate('wrapFixture("flow", false, 140, 200)');
  await waitForReader(browser, "Boolean(document.querySelector('.nv-flow-book[data-active] .nv-flow-cover'))");
  await browser.evaluate('document.querySelector(".nv-flow-book[data-active] .nv-flow-cover").click()');
  await waitForReader(browser, "Boolean(document.querySelector('.nv-flow-feature[data-open]'))");
  const topSamples = await browser.evaluate(`(() => {
    const feature = document.querySelector('.nv-flow-feature[data-open]');
    feature.closest('.nv-flow-stage').style.background = '#ff00ff';
    feature.querySelector('.nv-flow-drift').dataset.frozen = '';
    for (const motion of feature.getAnimations({ subtree: true })) {
      if (Number.isFinite(motion.effect.getComputedTiming().endTime)) motion.finish();
    }
    const top = feature.querySelector('.nv-flow-boards-top');
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;left:50%;width:0;height:0';
    top.append(probe);
    const points = Array.from({ length: 25 }, (_, index) => {
      probe.style.top = (12 + index * 3) + '%';
      const { x, y } = probe.getBoundingClientRect();
      return [Math.floor(x), Math.floor(y)];
    });
    probe.remove();
    return points;
  })()`);
  const topPixels = await samplePixels(topSamples);
  assert(topPixels.every(([r, g, b]) => r - g < 60 || b - g < 60), 'the exposed book top does not show the shelf through its rear joint');

  for (const [width, height, label] of [[320, 180, '16:9'], [300, 280, 'nearly square'], [400, 200, '2:1']]) {
    await browser.evaluate(`(async()=>{await wrapFixture("list",false,${width},${height});return true})()`);
    await browser.evaluate(`(async () => {
      const image = document.querySelector('[data-nv-book=wrap] img');
      if (!image.complete) await new Promise((resolve, reject) => {
        image.addEventListener('load', resolve, {once:true});
        image.addEventListener('error', reject, {once:true});
      });
      await image.decode();
    })()`);
    assert.equal(await browser.evaluate(front), await browser.evaluate('wrapSource'), `a ${label} landscape cover is shown whole, not cut into back, spine and front`);
  }

  const setSystemMotion = value => browser.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value }]
  });
  await setSystemMotion('no-preference');
  await browser.evaluate('localStorage.removeItem("megulit-novel-reader");document.querySelector("[data-nv-book=wrap]").click()');
  await waitForReader(browser, 'Boolean(document.querySelector("[data-nv-read]"))');
  assert.deepEqual(await browser.evaluate(`[...document.querySelectorAll('.dh-cover, .nv-detail-cover img')]
    .map(node => getComputedStyle(node).boxShadow)`), ['none', 'none'], 'the detail cover sits directly on the page');
  const enterBook = `(() => {
    const cover = document.querySelector('.nv-detail-cover img');
    const source = cover.getBoundingClientRect();
    const scale = Math.min(source.width / cover.naturalWidth, source.height / cover.naturalHeight);
    const width = cover.naturalWidth * scale, height = cover.naturalHeight * scale;
    const expected = [source.x + (source.width - width) / 2, source.y + (source.height - height) / 2, width, height];
    document.querySelector('[data-nv-read]').click();
    const object = document.querySelector('.nr-book-object');
    const expansion = document.getAnimations().find(animation => animation.id === 'nr-book-expand');
    if (!object || !expansion) return { animated: Boolean(object), expands: false };
    const { x, y, width: w, height: h } = object.getBoundingClientRect();
    const reader = expansion.effect.target.getBoundingClientRect();
    const frames = expansion.effect.getKeyframes();
    const insets = frames[0].clipPath.slice(6).split(' ').slice(0, 4).map(parseFloat);
    const startsAtCover = [reader.top + insets[0], reader.right - insets[1],
      reader.bottom - insets[2], reader.left + insets[3]].every((edge, i) =>
      Math.abs(edge - [expected[1], expected[0] + width, expected[1] + height, expected[0]][i]) < 1);
    return { animated: document.getAnimations().some(animation => animation.id === 'nr-book-open'),
      expands: startsAtCover && frames.at(-1).clipPath === 'inset(0px)',
      atCover: [x, y, w, h].every((value, i) => Math.abs(value - expected[i]) < 1),
      detailVisible: document.querySelector('.nv-detail').getBoundingClientRect().width > 0,
      top: reader.top, bottom: reader.bottom };
  })()`;
  await browser.evaluate('document.querySelector(".nv-detail-cover img").decode()');
  await browser.evaluate(`window.detailsBeforeReading = bookActions.filter(action => action === 'novel_detail').length;
    window.bookBookmarks = () => new Promise(resolve => { window.releaseBookmarks = resolve; });`);
  const opening = await browser.evaluate(enterBook);
  await waitForReader(browser, 'Boolean(window.releaseBookmarks)');
  assert(await browser.evaluate(`window.releaseBookmarks && document.querySelector('.nr-host .nr-body').textContent.includes('The book is open.') &&
    bookActions.filter(action => action === 'novel_detail').length === detailsBeforeReading`),
    'the chapter is readable while bookmarks are still pending and uses the already loaded detail');
  await browser.evaluate('releaseBookmarks([]); window.bookBookmarks = null');
  assert.deepEqual(opening, { animated: true, expands: true, atCover: true, detailVisible: true,
    top: 62, bottom: await browser.evaluate('innerHeight') },
    'the front turns in place and the actual reading surface grows from its bounds');
  assert(await browser.evaluate(`getComputedStyle(document.querySelector('.nr-host .nr-menu-trigger')).backdropFilter.includes('nr-refraction-')`),
    'the first reader frame already has refraction');
  assert(await browser.evaluate(`(() => {
    const expansion = document.getAnimations().find(animation => animation.id === 'nr-book-expand');
    const view = expansion.effect.target;
    const scene = document.querySelector('.nr-book-opening');
    window.bookFrames = [expansion, ...scene.getAnimations({ subtree: true })];
    for (const frame of window.bookFrames) { frame.pause(); frame.currentTime = 305; }
    const inset = getComputedStyle(view).clipPath;
    return inset !== expansion.effect.getKeyframes()[0].clipPath && inset !== 'inset(0px)' && inset !== 'none';
  })()`), 'the real reader is partially visible in the expansion frame');
  await captureGlass('reader-book-expanding');
  await browser.evaluate('window.bookFrames.forEach(frame => frame.play()); true');
  await waitForReader(browser, '!document.querySelector(".nr-book-opening")');
  assert.equal(await browser.evaluate('document.querySelector(".nr-book-opening")'), null);
  assert.equal(await browser.evaluate('getComputedStyle(document.querySelector(".nr-host .nr-reader-ui")).visibility'), 'visible');
  const exitBook = `(() => {
    document.querySelector('.nr-host .nr-exit-trigger').click();
    return document.getAnimations().some(animation => animation.id === 'nr-book-close');
  })()`;
  assert(await browser.evaluate(exitBook), 'closing animates the reader before removing it');
  assert(await browser.evaluate('document.querySelector(".nv-detail").getBoundingClientRect().width > 0'),
    'the existing detail is already visible under the fading reader');
  await waitForReader(browser, '!document.querySelector(".nr-host")');
  assert.equal(await browser.evaluate('document.querySelector(".nr-host")'), null);

  await browser.evaluate(`localStorage.setItem('megulit-novel-reader', JSON.stringify({ fullscreen: true }))`);
  await browser.evaluate(`window.bookWindowAction = (command, args) => {
    if (command === 'window_action' && args.action === 'fullscreen_on') {
      return new Promise(resolve => { window.enterNativeBookWindow = resolve; });
    }
  }; window.fullChapterRequests = bookActions.filter(action => action === 'novel_chapter').length;`);
  const fullOpening = await browser.evaluate(enterBook);
  await waitForReader(browser, 'Boolean(window.enterNativeBookWindow)');
  assert(await browser.evaluate(`window.enterNativeBookWindow &&
    bookActions.filter(action => action === 'novel_chapter').length > fullChapterRequests &&
    !document.querySelector('.nr-host .nr-body').textContent`), 'fullscreen entry fetches text while the window changes and displays it after the viewport settles');
  await browser.evaluate('enterNativeBookWindow(); window.bookWindowAction = null');
  assert.deepEqual(fullOpening, { animated: true, expands: true, atCover: true, detailVisible: true,
    top: 0, bottom: await browser.evaluate('innerHeight') }, 'the open page fills the fullscreen viewport');
  await waitForReader(browser, '!document.querySelector(".nr-book-opening")');
  await browser.evaluate(`window.fullBookBody = document.querySelector('.nr-host .nr-body');
  window.fullLayoutWidth = fullBookBody.getBoundingClientRect().width;
  window.bookWindowAction = (command, args) => {
    if (command === 'window_action' && args.action === 'fullscreen_off') {
      return new Promise(resolve => { window.restoreBookWindow = resolve; });
    }
  }; ${exitBook}`);
  await waitForReader(browser, 'Boolean(window.restoreBookWindow)');
  assert(await browser.evaluate(`Boolean(window.restoreBookWindow && document.querySelector('.nr-host.nr-fullscreen')) &&
    document.querySelector('.nv-detail').getBoundingClientRect().width === 0`),
    'the detail stays hidden and the reader retains its fullscreen layout until the native window is restored');
  await browser.send('Emulation.setDeviceMetricsOverride',{width:870,height:700,deviceScaleFactor:1,mobile:false});
  assert(await browser.evaluate(`fullBookBody.getBoundingClientRect().width === fullLayoutWidth &&
    document.querySelector('.nr-host .nr-body') === fullBookBody`), 'restoring the window leaves the last visible page layout frozen during exit');
  await browser.evaluate(`restoreBookWindow();
    setTimeout(() => window.dispatchEvent(new Event('resize')), 35); true`);
  await waitForReader(browser, `document.getAnimations().some(animation => animation.id === 'nr-book-close')`);
  assert(await browser.evaluate(`document.getAnimations().some(animation => animation.id === 'nr-book-close') &&
    document.querySelector('.nv-detail').getBoundingClientRect().width > 0`),
    'the fade reveals the detail only after the viewport has settled');
  await waitForReader(browser, '!document.querySelector(".nr-host")');
  await browser.send('Emulation.setDeviceMetricsOverride',{width:940,height:760,deviceScaleFactor:1,mobile:false});
  await browser.evaluate('window.bookWindowAction = null; localStorage.removeItem("megulit-novel-reader")');

  await browser.evaluate(`window.detailBeforeExit = document.querySelector('.nv-detail');
    window.bookChapter = () => new Promise(resolve => { window.releaseBookChapter = resolve; });`);
  assert((await browser.evaluate(enterBook)).animated);
  await browser.evaluate(`document.getAnimations().filter(animation => animation.id === 'nr-book-expand' ||
    animation.effect.target?.closest('.nr-book-opening')).forEach(animation => {
      animation.pause();
      animation.currentTime = 280;
    });`);
  await waitForReader(browser, 'Boolean(window.releaseBookChapter)');
  assert(await browser.evaluate(`(async () => {
    const expansion = document.getAnimations().find(animation => animation.id === 'nr-book-expand');
    document.querySelector('.nr-host .nr-exit-trigger').click();
    releaseBookChapter({idx: 0, paragraphs: ['Late chapter text']});
    await expansion.ready;
    const reversed = expansion.playbackRate < 0;
    /* the way back takes under 0.3 s, and a busy machine needs longer to ask the next question: hold it there until it was asked */
    expansion.pause();
    window.heldExpansion = expansion;
    return reversed;
  })()`), 'exiting during the opening expansion reverses from the current frame');
  await browser.evaluate('new Promise(resolve => requestAnimationFrame(resolve))');
  assert(await browser.evaluate(`Boolean(document.querySelector('.nr-book-opening')) &&
    !document.querySelector('.nr-host').textContent.includes('Late chapter text')`),
    'a chapter that loads after exit begins cannot change the visible reader');
  await browser.evaluate('window.heldExpansion.play()');
  await waitForReader(browser, '!document.querySelector(".nr-host")');
  assert(await browser.evaluate(`!document.querySelector('.nr-host') &&
    document.querySelector('.nv-detail') === window.detailBeforeExit`));
  await browser.evaluate('window.bookChapter = null');

  await setSystemMotion('reduce');
  assert.deepEqual(await browser.evaluate(enterBook), { animated: false, expands: false });
  assert.equal(await browser.evaluate('getComputedStyle(document.querySelector(".nr-host .nr-menu-trigger")).backdropFilter'), 'none');
  assert.equal(await browser.evaluate(exitBook), false);
  assert.equal(await browser.evaluate('document.querySelector(".nr-host")'), null);

  await browser.evaluate('localStorage.removeItem("megulit-novel-shelf-layout")');
  for (const readLast of [false, true]) {
    await browser.evaluate(`(async()=>{await dragFixture("list",false,${readLast});return true})()`);
    await waitForReader(browser, 'Boolean(document.querySelector("[data-nv-book=drag-series] img"))');
    assert.equal(await browser.evaluate('document.querySelector("[data-nv-book=drag-series] img").src'),
      await browser.evaluate('window.expectedCollectionCover'),
      readLast ? 'the collection shows its most recently read book' : 'an unread collection keeps its first cover');
  }

  // All real-time pointer/animation checks are complete. Replay reading time on a clean page.
  await openReaderFixture(browser, url, '/test.mjs');
  await browser.evaluate('mountShelfFixture("flow")');
  await waitForReader(browser, 'Boolean(document.querySelector(".nv-flow-rail [data-active][data-nv-collection-card]"))');
  phase('Timed reader checks');
  const readFor = pausingClock(browser);
  await readFor(1000);
  assert.equal(await browser.evaluate('document.querySelector(".nv-flow-feature")'), null, 'a selected collection stays in its stack past the book preview delay');
  await browser.evaluate('window.disposeShelf()');
  await browser.evaluate(`(async()=>{
    window.recordNovelHistory = true;
    document.hasFocus = () => true;
    await mount('slide');
    calls.length=0;
  })()`);
  await readFor(4500);
  await browser.evaluate('reader.exit()');
  const seenHistory=await browser.evaluate(`calls.filter(([action])=>action==='novel_event').flatMap(([,row])=>row.history.passages)`);
  assert(seenHistory.some(row=>row.text.startsWith('CH0 Paragraph 0.')), 'the text reader records what was shown in front');
  assert(seenHistory.every(row=>row.text.length<=800 && !row.text.startsWith('CH0 Paragraph 49.')), 'offscreen chapter text stays out of history');
  await browser.evaluate(`(async()=>{
    await mount('slide','bilingual');
    calls.length=0;
  })()`);
  await readFor(4500);
  await browser.evaluate('document.querySelector("[data-reader-action=language]").click()');
  await readFor(4500);
  await browser.evaluate('reader.exit()');
  const readingModes = await browser.evaluate(`calls.filter(([action])=>action==='novel_event').map(([,row])=>row.history)`);
  const original = readingModes.find(row => !row.bilingual && row.passages.length);
  const bilingual = readingModes.find(row => row.bilingual && row.passages.some(p => p.translation));
  assert(original && bilingual);
  assert.notEqual(original.sessionId, bilingual.sessionId, 'changing mode separates original and bilingual history');
  assert.equal(original.passages[0].translation, '');
  assert.equal(bilingual.passages[0].text, '夕凪図書館に着いた。');
  assert.equal(bilingual.passages[0].translation, '到了夕凪图书馆。');
 }
});
