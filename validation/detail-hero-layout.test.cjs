// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {launch}=require('../services/cardinal/cdp.cjs');
const web=path.join(__dirname,'../web'),read=f=>fs.readFileSync(path.join(web,f),'utf8');
const styles=[...read('index.html').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>m[1]).concat('detail-story.css');
/* 2026-12-14 the game page's head is the shared one (web/detail-head.js): the page builds its slots, then the head's markup */
const gameSource=read('game-detail.js');
const helpers=gameSource.slice(gameSource.indexOf('const chineseNameOf='),gameSource.indexOf('export '));
const headStart=gameSource.indexOf(' /* 2026-12-14 the shared head'),headLines=gameSource.slice(headStart,gameSource.indexOf('\n',gameSource.indexOf(' main.innerHTML=',headStart)));
const original={zh:'换成日文',ja:'日本語版へ',en:'Switch to Japanese'};
const zero={zh:'零延迟翻译',ja:'ゼロ遅延翻訳',en:'Zero-latency translation'};
const edit={zh:'编辑作品',ja:'作品を編集',en:'Edit game'};
/* the page's own short label wins where it has one (English: Zero latency) */
const zeroAction={zh:'零延迟翻译',ja:'ゼロ遅延翻訳',en:'Zero latency'};
const languageUI=read('game-language.js');
const {localeToggleHTML}=vm.runInNewContext(languageUI.slice(languageUI.indexOf('const localeWords='),languageUI.indexOf('export function bindLocaleToggle')).replaceAll('export ','')+'\n({localeToggleHTML})');
const durationSource=read('detail-sessions.js').split(/\r?\n/);
const durationStart=durationSource.findIndex(line=>line.startsWith('export function durHTML'));
const durHTML=vm.runInNewContext(durationSource.slice(durationStart,durationStart+2).join('\n').replace('export ','')+'\ndurHTML');
/* the template calls the real workTags (web/library-filters.js) and the real head (web/detail-head.js); loaded once before the first hero() */
let workTags,head,talkTab;
async function loadModules(){
 const url=file=>require('node:url').pathToFileURL(path.join(web,file)).href;
 ({workTags}=await import(url('library-filters.js')));head=await import(url('detail-head.js'));({talkTab}=await import(url('talk-door.js')));
}
function hero(locale,title,kind='pending',{learningMode=true,startTab=''}={}){
 const context={main:{},info:{developer:'Studio Sample'},game:{id:'g1',title,available:true,engine:'KiriKiri',readingSeconds:137520,characters:412906,learnedWords:1284,lastPlayedAt:1797000000,aliases:['海市蜃楼之馆 中文名']},data:{counts:{sessions:57}},learningMode,startTab,locale,embed:{kind},hook:'未测',
  esc:s=>String(s??''),cover:()=>'<div class="cover"></div>',icon:()=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 9 6-9 6Z"/></svg>',relativeTime:()=>'3 天前',originalLabel:()=>original[locale],zeroLatencyLabel:()=>zero[locale],zeroActivityLabel:()=>'',
  localeToggleHTML,versions:[],launchReason:()=>'',launchShort:()=>'',launchRestorable:()=>false,durHTML,number:String,workTags,talkTab,detailHeadHTML:head.detailHeadHTML,detailTabsHTML:head.detailTabsHTML,detailStickyHTML:head.detailStickyHTML};
 // The production slots, labels and head are used without starting the app or a game
 vm.runInNewContext(helpers+'\nconst w=labels[locale];'+headLines,context);
 return context.main.innerHTML;
}
async function assertLaunchMotion(page){
 await page.evaluate(html=>{document.querySelector('main').innerHTML=html;},hero('zh','海市蜃楼之馆'));
 const center=await page.evaluate(()=>{
  const {x,y,width,height}=document.querySelector('.detail-launch').getBoundingClientRect();
  return {x:x+width/2,y:y+height/2};
 });
 const move=point=>page.c.send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
 const motion=()=>page.evaluate(()=>{
  const button=document.querySelector('.detail-launch'),star=button.querySelector('svg'),dust=getComputedStyle(button,'::after');
  return {hover:button.matches(':hover'),turn:getComputedStyle(star).transform,dust:dust.animationName,paint:dust.backgroundImage};
 });
 await page.c.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await move(center);
 const hover=await motion();
 assert.equal(hover.hover,true);
 assert.equal(hover.dust,'detail-launch-stardust');
 assert.match(hover.paint,/radial-gradient/);
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.detail-launch .detail-launch-mark')).transform==='matrix(0, 1.2, -1.2, 0, 0, 0)');
 await page.c.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 const reduced=await motion();
 assert.equal(reduced.turn,'none');
 assert.equal(reduced.dust,'none');
 const app=read('app.js');
 await page.evaluate(app.slice(app.indexOf('const LAUNCHING='),app.indexOf('async function startGame'))+
  '\nconst locale="zh";markLaunching(document.querySelector(".detail-launch"),true);');
 const progress=await page.evaluate(()=>{
  const button=document.querySelector('.detail-launch'),label=button.querySelector('span');
  button.disabled=true;
  return [.25,.75].map(value=>{
   button.style.setProperty('--lp-progress',value);
   const overlay=getComputedStyle(button,'::before');
   return {
    scale:new DOMMatrix(overlay.transform).a,
    fullHeight:parseFloat(overlay.height)===button.clientHeight,
    paint:overlay.backgroundColor,
    belowLabel:overlay.zIndex==='-1'&&getComputedStyle(button).isolation==='isolate',
    label:label.textContent
   };
  });
 });
 assert.deepEqual(progress.map(state=>state.scale),[.25,.75]);
 for(const state of progress){
  assert.equal(state.fullHeight,true);
  assert.equal(state.belowLabel,true);
  assert.equal(state.paint,'rgba(237, 181, 110, 0.22)');
  assert.equal(state.label,'启动中…');
 }
 await move({x:0,y:0});
}
async function assertMemoriesScrollbars(page){
 const results=await page.evaluate(()=>{
  const host=document.querySelector('main');
  host.innerHTML='<div class="story-ending-list"></div><div class="story-page"></div><div class="megulit-selection-card"></div>';
  return ['dark','light'].map(theme=>{
   document.documentElement.dataset.theme=theme;
   return [...host.children].map(el=>{
    const style=getComputedStyle(el),bar=getComputedStyle(el,'::-webkit-scrollbar'),thumb=getComputedStyle(el,'::-webkit-scrollbar-thumb');
    return [style.scrollbarWidth,style.scrollbarColor,bar.width,bar.height,thumb.backgroundColor];
   });
  });
 });
 for(const [index,thumb] of ['rgba(255, 255, 255, 0.42)','rgba(0, 0, 0, 0.38)'].entries()){
  assert.deepEqual(results[index][0],['auto','auto','12px','12px',thumb],'horizontal ending list');
  assert.deepEqual(results[index][1],['auto','auto','12px','12px',thumb],'vertical memories viewport');
  assert.deepEqual(results[index][2],['auto','auto','12px','12px',thumb],'selection overlay');
 }
}

async function assertDetailTheme(page){
 const failures=await page.evaluate(async()=>{
  const origin='https://detail.invalid/';
  const {sessionsView}=await import(origin+'detail-sessions.js');
  const {mountDetailDeveloper}=await import(origin+'developer.js');
  const {receiptView}=await import(origin+'seed-receipt.js');
  const main=document.querySelector('main'),root=document.documentElement;
  const opts={locale:'zh',esc:String,number:String,duration:n=>n+' 秒'};
  const receipt=receiptView({state:'bundled',bundled:{revision:1}},opts);
  const mount=body=>{main.innerHTML='<div class="game-detail-content">'+body+'</div>';};
  const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  const paint=color=>{ctx.fillStyle=color;ctx.fillRect(0,0,1,1);};
  const luminance=()=>{
   const v=[...ctx.getImageData(0,0,1,1).data].slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
   return .2126*v[0]+.7152*v[1]+.0722*v[2];
  };
  const results=[],style=selector=>getComputedStyle(main.querySelector(selector));
  root.dataset.theme='light';
  const check=(ink,surface)=>{
   const panel=style(surface),stops=panel.backgroundImage.match(/(?:rgba?|color)\([^)]*\)/g)||[];
   paint(getComputedStyle(root).getPropertyValue('--bg').trim());
   paint(stops.at(-1)||panel.backgroundColor);
   const back=luminance();
   paint(style(ink).color);
   const text=luminance(),ratio=(Math.max(text,back)+.05)/(Math.min(text,back)+.05);
   if(ratio<4.5)results.push({ink,surface,ratio});
  };
  mount('<div class="detail-overview"><div class="detail-main"><section class="first-player">'+receipt.html+'</section></div><aside class="detail-aside"></aside></div>');
  const api=async action=>action==='game_developer'?{pid:'p1',name:'Sample studio'}:
   action==='seed_producer'?{intro:'Sample description',source:'moegirl',links:[{kind:'vndb'}]}:null;
  mountDetailDeveloper({main,id:'7',api,...opts});
  await new Promise(resolve=>requestAnimationFrame(resolve));
  for(const ink of ['.dev-card-head small','.dev-card .sc-intro','.dev-card .sc-intro small','.dev-card .sc-link','.dev-card .dev-logo'])
   check(ink,'.dev-card');
  for(const ink of ['.first-player-from','.first-player-receipt-source'])check(ink,'.first-player');
  const now=Date.now(),started_at=Math.floor(now/1000)-120;
  mount(sessionsView([{started_at,active_seconds:90,characters:225,sentences:14}],{...opts,now}));
  for(const ink of ['.ds-fig>span','.ds-fig>strong','.ds-chart-k','.ds-bar b'])check(ink,'.ds-summary');
  for(const ink of ['.ds-time','.ds-dur','.ds-num','.ds-num small'])check(ink,'.ds-rows');
  mount(sessionsView([],opts));
  check('.ds-empty h3','.ds-empty');check('.ds-empty p','.ds-empty');
  root.dataset.theme='dark';
  return results;
 });
 assert.deepEqual(failures,[]);
}


/* 2026-12-12 U2: a game no reader is adapted for says so next to 启动游戏 and offers 申请适配; an adapted or untested one does not */
test('an unsupported or unrecognised game shows 还没适配 · 申请适配 in three languages',async()=>{
 await loadModules();
 const pick=html=>(html.match(/data-detail-adapt>(.*?)<\/p>/)||[])[1]?.replace(/<[^>]+>/g,'')||'';
 assert.equal(pick(hero('zh','A','unsupported')),'还没适配 · 申请适配');
 assert.equal(pick(hero('zh','A','unknown')),'还没适配 · 申请适配');
 assert.equal(pick(hero('en','A','unknown')),'Not supported yet · Request support');
 assert.equal(pick(hero('ja','A','unsupported')),'まだ未対応 · 対応をリクエスト');
 assert.equal(pick(hero('zh','A','pending')),'');
 assert.equal(pick(hero('zh','A','verified')),'');
});
test('a saved words tab opens with learning mode both on and off',async()=>{
 await loadModules();
 const selected=learningMode=>hero('zh','A','verified',{learningMode,startTab:'words'}).match(/data-detail-tab="([^"]+)" aria-selected="true"/)?.[1];
 assert.equal(selected(true),'words');
 assert.equal(selected(false),'words');
});
test('the shared head: name, one action bar and the numbers fit every page width, in three languages',async()=>{
 await loadModules();
 const browser=await launch({viewport:{width:1360,height:900}}),page=browser.page;
 try{
  page.route(url=>{const u=new URL(url);if(u.origin!=='https://detail.invalid')return 'abort';const file=path.resolve(web,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return 'abort';return {body:fs.readFileSync(file),headers:{'content-type':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'application/octet-stream','access-control-allow-origin':'*'}};});
  const html='<!doctype html><html data-theme="dark"><head>'+styles.map(f=>`<link rel="stylesheet" href="https://detail.invalid/${f}">`).join('')+'</head><body><main class="main" data-kids="dtv-bg" style="width:calc(100% - 64px);margin:0 32px;padding:0"></main></body></html>';
  await page.goto('data:text/html;charset=utf-8,'+encodeURIComponent(html));
  await page.evaluate(read('primary-buttons.js').replace('export function ','function '));
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  await assertLaunchMotion(page);
  for(const width of [1600,1360,1101,1024,800,620,500]){
   await page.c.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
   for(const locale of ['zh','ja','en'])for(const title of ['海市蜃楼之馆','ファタモルガーナの館 — The House in Fata Morgana — 長い作品名の折り返し確認']){
    await page.evaluate(html=>{document.querySelector('main').innerHTML=html;decoratePrimaryButtons(document.querySelector('main'));},hero(locale,title));
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    const result=await page.evaluate(()=>{
     const main=document.querySelector('main'),q=s=>main.querySelector(s),r=e=>e.getBoundingClientRect(),box=s=>r(q(s)).toJSON();
     const name=q('.dh-name'),primary=q('.dh-bar .dh-primary'),label=primary.querySelector('.dh-label'),group=q('.dh-bar .dh-primary-group');
     /* the banner reaches the window's edges on purpose (and clips); closed menus are not shown */
     const beyond=[...main.querySelectorAll('.dh *')].filter(e=>!e.closest('.dh-banner, .dh-pop, .dh-sticky')&&r(e).width&&r(e).right>r(main).right+1)
      .slice(0,10).map(e=>[e.tagName,String(e.className),e.textContent.slice(0,40),Math.round(r(e).right)]);
     const stats=[...main.querySelectorAll('.dh-stats dd')].map(e=>{const range=document.createRange();range.selectNodeContents(e);return {box:r(e).toJSON(),text:range.getBoundingClientRect().toJSON()};});
     const pop=name=>q(`[data-dh-menu="${name}"] .dh-pop`);
     return {beyond,overflow:main.scrollWidth>main.clientWidth+1,name:box('.dh-name'),nameScroll:name.scrollHeight,nameHeight:name.clientHeight,main:r(main).toJSON(),grid:box('.dh-grid'),cover:box('.dh-cover'),bar:box('.dh-bar'),
      group:r(group).toJSON(),radius:parseFloat(getComputedStyle(group).borderTopLeftRadius),star:r(primary.querySelector('svg')).toJSON(),label:r(label).toJSON(),labelClip:label.scrollWidth>label.clientWidth+1,
      secondary:[...main.querySelectorAll('.dh-bar .dh-secondary')].map(e=>r(e).toJSON()),stats,icons:[...main.querySelectorAll('.dh-bar .dh-ico')].map(e=>r(e).toJSON()),
      launchMenu:[!pop('launch')&&pop('settings').querySelector('[data-locale]')&&'locale',main.querySelector('.dh-actions [data-jp-restore]')?.textContent,main.querySelector('.dh-actions [data-language]')?.textContent],
      settings:pop('settings').querySelector('[data-edit]')?.textContent,sticky:[q('[data-dh-sticky]').inert,q('[data-dh-sticky]').getAttribute('aria-hidden')],sub:q('.dh-sub').textContent};
    });
    const tag=width+'/'+locale+'/'+title;
    assert.equal(result.overflow,false,tag+' nothing runs past the page');assert.deepEqual(result.beyond,[],tag+' nothing in the head runs past the page');
    assert.ok(result.nameScroll<=result.nameHeight+1&&result.name.right<=result.main.right+1,tag+' the whole name is shown');
    assert.ok(result.bar.top>=result.name.bottom-1,tag+' the action bar sits under the name');
    assert.equal(result.sub,'海市蜃楼之馆 中文名',tag+' the Chinese name under the name');
    assert.ok(result.star.right+8<=result.label.left&&!result.labelClip&&result.label.right<=result.group.right,tag+' star and complete label inside the primary');
    /* 2026-12-19 owner (主按钮和次按钮一样大，看着优先级都低了): on the action bar the primary is one step above the 36px secondaries, 48px */assert.ok(Math.round(result.group.height)===48&&result.radius>=result.group.height/2,tag+' the primary is a 48px capsule');
    for(const button of result.secondary)assert.ok(Math.round(button.height)===36,tag+' secondary capsules are 36px, one step under the primary');
    for(const s of result.stats)assert.ok(s.text.right<=s.box.right+1,tag+' a number stays in its column');
    /* 2026-12-16 the numbers stand in a column at the head's right, one under another (owner: 「去右边竖着放最好看」); on a narrow page they make one row under the bar */
    if(width>=1101)assert.ok(result.stats.every((s,i,all)=>Math.abs(s.box.left-all[0].box.left)<=1&&(!i||s.box.top>all[i-1].box.top)&&s.box.left>=result.bar.right),tag+' the numbers stand in a column right of the bar');
    assert.equal(result.icons.length,3,tag+' settings, details and favorite');
    assert.ok(result.icons.every(i=>Math.abs(i.top-result.icons[0].top)<=1),tag+' the icons share one row');
    if(width>=1101){
     assert.ok(Math.abs(result.icons.at(-1).right-result.bar.right)<=1,tag+' the icons end the bar');
     /* the cover is 5% over its two columns (owner, 2026-12-16), into the gutter */
     assert.ok(result.name.left>=result.cover.right+12,tag+' the name sits right of the cover');
    }
    if(width<=800)assert.ok(Math.abs(result.bar.left-result.grid.left)<=1,tag+' on a narrow page the bar takes the whole row');
    assert.deepEqual(result.launchMenu,['locale',({zh:'日文原版切换',ja:'日本語版に切替',en:'Switch to Japanese'})[locale],zeroAction[locale]],tag+' locale sits in the gear menu (12-19 owner: launch options moved there; with one version there is no launch drop-down) and both script tools are directly accessible');
    assert.equal(result.settings?.trim(),edit[locale],tag+' settings hold 编辑作品');
    assert.deepEqual(result.sticky,[true,'true'],tag+' the compact bar is hidden until the bar scrolls away');
   }
  }
  /* 2026-12-14 owner (沙耶の唄 page): the tutorial's 「?」 does not belong in the action row; the real web/tutorial-help.js decorates the page as the app does */
  await page.evaluate(async()=>{const m=await import('https://detail.invalid/tutorial-help.js');m.bindHelp({locale:'zh',route:()=>({route:'game'})});window.__decorateHelp=m.decorate;return 1;});
  await page.evaluate(html=>{const main=document.querySelector('main');main.innerHTML=html;decoratePrimaryButtons(main);window.__decorateHelp(document);},hero('zh','沙耶の唄'));
  assert.equal(await page.evaluate(()=>document.querySelectorAll('main .tut-help').length),0,'no tutorial 「?」 in the game page head');
  await assertMemoriesScrollbars(page);
  const studio=await page.evaluate(async()=>{
   const {mountDetailDeveloper}=await import('https://detail.invalid/developer.js');
   const main=document.querySelector('main');
   const overview='<div class="lm-detail"><div class="game-detail-content"><div class="detail-overview"><div class="detail-main"></div><aside class="detail-aside"><div class="work-meta">Engine</div></aside></div></div></div>';
   main.innerHTML=overview;
   let resolve;
   const producer=new Promise(r=>{resolve=r;});
   const api=async action=>action==='game_developer'?producer:action==='seed_producer'?{intro:'Studio intro',links:[]}:null;
   const dev=mountDetailDeveloper({main,id:'7',api,library:true,developer:'Sample Studio',locale:'zh',esc:String});
   dev.place('overview');
   const title=()=>main.querySelector('.dev-card-head b')?.innerText;
   const before=title();
   resolve({pid:'p1',name:'Sample Studio'});
   await new Promise(r=>requestAnimationFrame(r));
   dev.place('words');
   main.innerHTML=overview;
   dev.place('overview');
   const card=main.querySelector('.dev-card'),meta=main.querySelector('.work-meta');
   return [before,title(),card?.innerText.includes('Studio intro'),card?.getBoundingClientRect().bottom<=meta.getBoundingClientRect().top,main.querySelectorAll('.dev-card').length];
  });
  assert.deepEqual(studio,['Sample Studio','Sample Studio',true,true,1]);
  await assertDetailTheme(page);
  const panes=await page.evaluate(()=>{
    const main=document.querySelector('main');
    main.innerHTML='<div class="lm-detail"><div class="game-detail-content"><div class="detail-overview"><div class="detail-main"><section class="panel synopsis-panel">简介</section></div><aside class="detail-aside"><section class="work-meta">统计</section></aside></div></div></div>';
    return [...main.querySelectorAll('.synopsis-panel,.work-meta')].map(el=>{
      const s=getComputedStyle(el);
      return [s.backgroundImage,s.boxShadow,s.paddingLeft];
    });
  });
  assert.deepEqual(panes,[['none','none','0px'],['none','none','0px']],'库内简介和阅读统计共用背景，无卡片边框和额外缩进');
 }finally{await browser.close();console.log('Detail layout headless browser closed: '+browser.pid);}
});
