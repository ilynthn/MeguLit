// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 owner, on 学习 → 复习 → Anki 复习:
   「anki复习这边选择的抽屉应该做二级抽屉或者分类 告诉用户哪个才是我们玩游戏的时候加的卡」
   「载入当前卡片…完全不知道是干啥的」「每日上限…可以设置 我是吐槽这个设置本身」
   「这个学习界面常驻的成长窗口也不该一直这样在哪都挂最上面 非常丑」
   The deck picker is a tree of Anki's A::B::C decks (each row only its own name, with due / new counts), the deck MeguLit
   mines into comes first with the MeguLit logo before its name and is chosen by default, a search box filters. The page is one picker and one
   开始复习; 载入当前卡片 and the sync button are gone (the sync runs by itself), the daily limits sit in the 学习设置 fold and
   are still written to Anki, the rest is in 「更多」. The level sits on the 成长 tab instead of a bar over every tab.
   Anki is never reached: AnkiConnect and the desktop transport are stubs. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {AnkiReviewer}=require('../services/anki-review.cjs');
const {openStore}=require('../services/store.cjs');

test('the deck list says which deck MeguLit mines into and how many cards each deck has today',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-deck-tree-'));const db=openStore(path.join(root,'store.sqlite'));
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 const calls=[];const ids={'MeguLit':1700000000003,'JLPT':1600000000000,'JLPT::N1':1600000000001,'Default':1};
 const reply={version:6,deckNamesAndIds:ids,getNumCardsReviewedToday:12,
  getDeckStats:{1700000000003:{deck_id:1700000000003,name:'MeguLit',new_count:10,learn_count:3,review_count:20},1600000000001:{deck_id:1600000000001,name:'N1',new_count:5,learn_count:0,review_count:4}}};
 const fetcher=async(url,init)=>{const {action,params}=JSON.parse(init.body);calls.push({action,params});
  return {ok:true,headers:{get:()=>'application/json'},json:async()=>({result:reply[action]??null,error:null})};};
 const reviewer=new AnkiReviewer({db,config:{ankiDeck:'MeguLit'},fetcher});
 const s=await reviewer.status();
 assert.equal(s.mining,'MeguLit','the word book MeguLit adds cards to');
 assert.equal(s.defaultDeck,'MeguLit');
 assert.deepEqual(s.counts,{'MeguLit':{due:23,new:10},'JLPT::N1':{due:4,new:5}},'counts by full deck name, matched through the deck ids');
 assert.equal(s.reviewedToday,12);
 assert.deepEqual(calls.find(c=>c.action==='getDeckStats').params.decks.sort(),Object.keys(ids).sort());
 calls.length=0;
 const light=await reviewer.status({counts:false});
 assert.equal(light.connected,true);assert.equal(light.counts,undefined);
 assert.ok(!calls.some(c=>c.action==='getDeckStats'),'the connection poll does not ask for counts');
 assert.ok(!calls.some(c=>/^(createDeck|changeDeck|deleteDecks|saveDeckConfig)$/.test(c.action)),'reading the decks changes nothing in Anki');
});

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
test('复习 → Anki: a deck tree with the mining deck first, one 开始复习, settings in a fold, the level on the 成长 tab',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),WEB=path.join(__dirname,'..','web');
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname);const file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});r.end(fs.readFileSync(file));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-deck-tree-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));
 const decks=['MeguLit','TCF French','eggrolls-JLPT10k-v3','eggrolls-JLPT10k-v3::1-N5','eggrolls-JLPT10k-v3::1-N5::1-高频','eggrolls-JLPT10k-v3::4-N1','eggrolls-JLPT10k-v3::4-N1::1-高频','蓝宝书N1-N5','蓝宝书N1-N5::例文カード','蓝宝书N1-N5::例文カード::N1','Default'];
 const counts=Object.fromEntries(decks.map((d,i)=>[d,{due:d==='MeguLit'?23:i,new:d==='MeguLit'?10:1}]));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__ctrl={calls:[]};const STATUS=${JSON.stringify({connected:true,version:6,decks,defaultDeck:'MeguLit',mining:'MeguLit',counts,reviewedToday:12})};
  window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};__ctrl.calls.push({action:q.action,...q});switch(q.action){
   case 'home':return {games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}};
   case 'anki_status':return STATUS;case 'anki_current':case 'anki_practice':return {done:true};
   case 'anki_start':return {done:true,finished:true,deck:q.deck,total:3,reviewedToday:12};
   case 'anki_sync':return {imported:0,reviews:0};
   case 'anki_deck_config':return {deck:q.deck,preset:'Default',newPerDay:10,revPerDay:200};
   case 'anki_deck_limits':return {deck:q.deck,preset:'Default',newPerDay:q.newPerDay,revPerDay:q.revPerDay};
   case 'hidden_games':return [];case 'grammar_report':return {progress:{}};
   case 'learning_rewards':case 'xp_growth':case 'xp_state':return {level:17,into:14,need:600,today:8,album:3,element:'',section:q.section?{id:q.section,today:0,reviewed:0}:null};
   case 'learning_level':return {level:'N3'};case 'learning_goal':return {goal:{goals:['fun']}};case 'update_required_status':return null;
   case 'vocabulary':case 'unknown_words':case 'learning_activity':return [];default:return {};}};`});
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');
 const until=async(expr,label)=>{for(let i=0;i<300;i++){if(await browser.evaluate(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label);};
 const ev=expr=>browser.evaluate(expr);
 await ev("document.querySelector('[data-route=\"learning\"]').click()");
 await until("!!document.querySelector('#review-content [data-start]')",'the Anki deck view');
 // The start button can be ready before the SVG. A broken image also completes, so still check naturalWidth below.
 await until("document.querySelector('#review-content .adp-value img.adp-mark')?.complete",'the deck logo request to finish');
 const page=JSON.parse(await ev(`JSON.stringify({tree:!!document.querySelector('#review-content .adp-trigger'),select:!!document.querySelector('#review-content select[data-deck]'),
  current:!!document.querySelector('#review-content [data-current]'),links:!!document.querySelector('#review-content .anki-tools'),
  text:document.querySelector('#review-content').innerText,shown:document.querySelector('#review-content .adp-value')?.textContent||'',
  deck:document.querySelector('#review-content [data-deck]')?.value||'',mark:(m=>m?{src:m.getAttribute('src'),loaded:m.complete&&m.naturalWidth>0,w:m.getBoundingClientRect().width,h:m.getBoundingClientRect().height,first:m.nextElementSibling?.tagName}:null)(document.querySelector('#review-content .adp-value img.adp-mark')),buttons:[...document.querySelectorAll('#review-content .anki-home button')].filter(b=>b.checkVisibility()).map(b=>b.textContent.trim()||b.getAttribute('aria-label'))})`));
 assert.ok(page.tree,'the deck picker is a tree, not the flat list of full deck paths');
 assert.ok(!page.select&&!page.current&&!page.links,'no flat select, no 载入当前卡片, no row of small links');
 assert.doesNotMatch(page.text,/载入当前卡片|同步单词与复习记录|DECK/,'nothing the owner could not read');
 assert.equal(page.deck,'MeguLit','the deck MeguLit mines into is chosen');
 assert.ok(page.mark&&/assets\/megulit-logo\.svg$/.test(page.mark.src)&&page.mark.loaded,'the picker marks it with the MeguLit logo the app already ships: '+JSON.stringify(page.mark));
 assert.ok(page.mark.h>=12&&page.mark.h<=16&&page.mark.w>0&&page.mark.first==='B','a small logo right before the deck name: '+JSON.stringify(page.mark));
 assert.equal(page.shown.trim(),'MeguLit','no wording added next to the deck name');
 assert.doesNotMatch(page.text,/游戏里加的|玩游戏时加的|From your games|ゲームで追加/,'no explanation label');
 assert.match(page.text,/今天复习了 12 张/,'today\'s reviews are said on the review page itself');
 assert.ok(page.buttons.some(b=>/^开始复习\s*33$/.test(b)),'one 开始复习 with the cards left today: '+JSON.stringify(page.buttons));
 assert.ok(page.buttons.length<=3,'picker, 开始复习 and 更多 only: '+JSON.stringify(page.buttons));
 await until("__ctrl.calls.some(c=>c.action==='anki_sync')",'words and reviews come over from Anki by themselves');

 await ev("document.querySelector('#review-content .adp-trigger').click()");
 await until("!!document.querySelector('.adp-pop .adp-row')",'the deck tree opens');
 const rows=()=>ev("JSON.stringify([...document.querySelectorAll('.adp-pop .adp-row')].map(r=>({path:r.dataset.path,name:r.querySelector('.adp-name').textContent,mark:!!r.querySelector('.adp-name img.adp-mark[src$=\"assets/megulit-logo.svg\"]'),selected:r.getAttribute('aria-selected'),level:r.getAttribute('aria-level'),open:r.getAttribute('aria-expanded'),due:r.querySelector('.adp-due')?.textContent,align:getComputedStyle(r.querySelector('.adp-due')).textAlign,nums:getComputedStyle(r.querySelector('.adp-due')).fontVariantNumeric})))").then(JSON.parse);
 let list=await rows();
 assert.equal(list[0].path,'MeguLit','the mining deck comes first');assert.equal(list[0].name,'MeguLit','with its plain name');
 assert.equal(list[0].selected,'true','and is the one chosen');
 assert.deepEqual(list.filter(r=>r.mark).map(r=>r.path),['MeguLit'],'only the mining deck carries the MeguLit logo');
 assert.deepEqual(list.map(r=>r.path),['MeguLit','TCF French','eggrolls-JLPT10k-v3','蓝宝书N1-N5','Default'],'top-level decks, subdecks folded');
 assert.ok(list.every(r=>!r.name.includes('::')),'each row shows only its own name');
 assert.equal(list.find(r=>r.path==='eggrolls-JLPT10k-v3').open,'false');
 assert.ok(list.every(r=>r.align==='right'&&/tabular-nums/.test(r.nums)),'counts in a right-aligned column of tabular figures');
 assert.equal(list[0].due,'23');
 await ev("document.querySelector('.adp-row[data-path=\"eggrolls-JLPT10k-v3\"] button.adp-twist').click()");
 list=await rows();
 assert.deepEqual(list.filter(r=>r.path.startsWith('eggrolls')).map(r=>[r.name,r.level]),[['eggrolls-JLPT10k-v3','1'],['1-N5','2'],['4-N1','2']],'a deck opens into its subdecks');
 await ev("(()=>{const s=document.querySelector('.adp-search');s.value='n1';s.dispatchEvent(new Event('input'));return 1})()");
 list=await rows();
 assert.ok(list.some(r=>r.path==='eggrolls-JLPT10k-v3::4-N1::1-高频')&&list.some(r=>r.path==='蓝宝书N1-N5::例文カード::N1'),'typing filters across every level');
 assert.ok(!list.some(r=>r.path==='TCF French'||r.path==='Default'),'and hides the rest');
 await ev("document.querySelector('.adp-row[data-path=\"eggrolls-JLPT10k-v3::4-N1\"]').click()");
 assert.equal(await ev("document.querySelector('#review-content [data-deck]').value"),'eggrolls-JLPT10k-v3::4-N1');
 assert.equal(await ev("document.querySelector('#review-content .adp-value').textContent"),'eggrolls-JLPT10k-v3 › 4-N1');
 assert.equal(await ev("!!document.querySelector('.adp-pop')"),false,'choosing closes the list');

 /* 学习设置: the daily limits in a fold of this page, still written to the deck's options in Anki */
 await ev("document.querySelector('#review-content [data-study-settings]>summary').click()");
 await until("document.querySelector('#review-content [data-new]')?.value==='10'",'the limits load in the fold');
 assert.ok(await ev("!!document.querySelector('#review-content .anki-home [data-start]')"),'the fold opens inside the deck view, not on a page of its own');
 /* 小窗口展开学习设置后，牌组首页要能从标题滚到最后一行，答题卡仍用自己的滚动区 */
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1280,height:600,deviceScaleFactor:1,mobile:false});
 const scroll=await ev(`(() => {const area=document.querySelector('#review-content'),card=area.querySelector('.anki-home');
  const top=card.getBoundingClientRect().top>=area.getBoundingClientRect().top;
  area.scrollTo({top:area.scrollHeight,behavior:'instant'});
  return {moved:area.scrollTop>0,top,bottom:card.getBoundingClientRect().bottom<=area.getBoundingClientRect().bottom+1,
   overflow:getComputedStyle(area).overflowY};})()`);
 assert.deepEqual(scroll,{moved:true,top:true,bottom:true,overflow:'auto'});
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await ev("document.querySelector('#review-content [data-step=\"new\"][data-d=\"1\"]').click()");
 await until("__ctrl.calls.some(c=>c.action==='anki_deck_limits')",'the change is saved to Anki');
 assert.deepEqual(await ev("JSON.stringify(__ctrl.calls.filter(c=>c.action==='anki_deck_limits').map(c=>[c.deck,c.newPerDay,c.revPerDay]))").then(JSON.parse),[['eggrolls-JLPT10k-v3::4-N1',15,200]]);

 await ev("document.querySelector('#review-content [data-more]').click()");
 assert.deepEqual(await ev("JSON.stringify([...document.querySelectorAll('.adp-menu [role=menuitem]')].map(b=>b.textContent))").then(JSON.parse),['在 Anki 中打开','插件管理','隐藏 Anki','同步单词和复习记录']);
 await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));document.querySelector('.adp-menu')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");

 /* the level: on the 成长 tab, no bar over the tab's content */
 await until("!!document.querySelector('#main>.tabs [data-tab=\"growth\"] [data-xp-tab]')",'the level on the 成长 tab');
 assert.match(await ev("document.querySelector('#main>.tabs [data-tab=\"growth\"]').textContent"),/成长\s*Lv\.17/);
 assert.match(await ev("document.querySelector('#main>.tabs [data-tab=\"growth\"] [data-xp-tab]').title"),/14 \/ 600 经验/);
 assert.equal(await ev("document.querySelectorAll('#learning-content .xp-bar,#learning-content .xp-slot').length"),0,'no level bar over the tab');

 await ev("document.querySelector('#review-content [data-start]').click()");
 await until("__ctrl.calls.some(c=>c.action==='anki_start')",'开始复习');
 assert.equal(await ev("__ctrl.calls.find(c=>c.action==='anki_start').deck"),'eggrolls-JLPT10k-v3::4-N1','开始复习 reviews the deck chosen in the tree');

 /* Switching pages must leave a single level on the same tab, with no meter line under it (2026-12-16 owner: 这里咋有个红线). */
 for(const [tab,content] of [['grammar','.gm-page [data-album]'],['growth','.xp-growth'],['grammar','.gm-page [data-album]']]){
  await ev(`document.querySelector('#main>.tabs [data-tab="${tab}"]').click()`);
  await until(`!!document.querySelector('#learning-content ${content}')`,tab);
  if(tab==='grammar')assert.equal(await ev("document.querySelector('.gm-page [data-album]').innerText.trim()"),'台词收藏 3');
  assert.equal(await ev("document.querySelectorAll('#main [data-xp-bar]').length"),1,tab);
  const meter=await ev(`(()=>{const badge=document.querySelector('#main>.tabs [data-tab="growth"] [data-xp-tab]');
   return !!badge&&!badge.querySelector('[data-xp-fill],.xp-tab-meter')&&badge.title;})()`);
  assert.match(meter,/Lv\.17 .*14 \/ 600 经验 .*今日 \+8/,tab);
  if(tab==='growth')assert.ok((await ev("document.querySelector('.xp-growth-head').innerText")).includes(meter));
 }
});

test('the review page speaks Chinese, English and Japanese',()=>{
 const src=fs.readFileSync(path.join(__dirname,'..','web','anki-review.js'),'utf8'),picker=fs.readFileSync(path.join(__dirname,'..','web','anki-deck-picker.js'),'utf8');
 const same=(obj,label)=>{const k=o=>Object.keys(o).sort().join();assert.ok(obj?.zh&&obj.en&&obj.ja,label);assert.equal(k(obj.en),k(obj.zh),label+' en');assert.equal(k(obj.ja),k(obj.zh),label+' ja');for(const l of ['en','ja'])for(const [key,v] of Object.entries(obj[l]))assert.ok(String(v).trim(),label+' '+l+'.'+key);};
 const home=/const home=(\{zh:[\s\S]*?\}\})\[locale\];/.exec(src)?.[1];same(home&&new Function('return '+home)(),'review page');
 const words=/const WORDS=(\{[\s\S]*?\}\});/.exec(picker)?.[1];same(words&&new Function('return '+words)(),'deck picker');
});
