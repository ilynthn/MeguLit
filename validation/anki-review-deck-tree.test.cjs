// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 owner, on 学习 → 复习 → Anki 复习:
   「anki复习这边选择的抽屉应该做二级抽屉或者分类 告诉用户哪个才是我们玩游戏的时候加的卡」
   「载入当前卡片…完全不知道是干啥的」「每日上限…可以设置 我是吐槽这个设置本身」
   「这个学习界面常驻的成长窗口也不该一直这样在哪都挂最上面 非常丑」
   2027-01-01 owner, on the same page: 「不要做成这样的二级菜单 全面优化一下这个界面 我需要可以来了就直接点啊啥的」
   One page, nothing behind a link: the decks, the recommended decks and AnkiWeb
   are on the page, the daily limits are steppers, and 载入当前卡片, the picker, the 学习设置 fold and 「更多」 are gone.
   2027-01-02 owner, on that page: 「还是要把原来的anki做突出一点」「一般一个人也不会闲的无聊搞一堆anki账号吧」
   AnkiWeb is one line.
   2027-01-02, the page is now 背词: decks are ticked, one button studies all of them, and the recommended ones come after.
   Anki is never reached: AnkiConnect and the desktop transport are stubs. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {AnkiReviewer}=require('../services/anki-review.cjs');
const {openStore}=require('../services/store.cjs'),{catalog}=require('../services/anki-decks.cjs');

test('the deck list says which deck MeguLit mines into and how many cards each deck has today',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-deck-tree-'));const db=openStore(path.join(root,'store.sqlite'));
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 const calls=[];const ids={'MeguLit':1700000000003,'JLPT':1600000000000,'JLPT::N1':1600000000001,'Default':1};
 const reply={version:6,deckNamesAndIds:ids,getNumCardsReviewedToday:12,
  getDeckStats:{1700000000003:{deck_id:1700000000003,name:'MeguLit',new_count:10,learn_count:3,review_count:20,total_in_deck:40},1600000000001:{deck_id:1600000000001,name:'N1',new_count:5,learn_count:0,review_count:4}}};
 const fetcher=async(url,init)=>{const {action,params}=JSON.parse(init.body);calls.push({action,params});
  return {ok:true,headers:{get:()=>'application/json'},json:async()=>({result:reply[action]??null,error:null})};};
 const reviewer=new AnkiReviewer({db,config:{ankiDeck:'MeguLit'},fetcher});
 const s=await reviewer.status();
 assert.equal(s.mining,'MeguLit','the word book MeguLit adds cards to');
 assert.equal(s.defaultDeck,'MeguLit');
 assert.deepEqual(s.counts,{'MeguLit':{due:23,new:10,total:40},'JLPT::N1':{due:4,new:5,total:0}},'counts by full deck name, matched through the deck ids');
 assert.equal(s.reviewedToday,12);
 assert.deepEqual(calls.find(c=>c.action==='getDeckStats').params.decks.sort(),Object.keys(ids).sort());
 calls.length=0;
 const light=await reviewer.status({counts:false});
 assert.equal(light.connected,true);assert.equal(light.counts,undefined);
 assert.ok(!calls.some(c=>c.action==='getDeckStats'),'the connection poll does not ask for counts');
 assert.ok(!calls.some(c=>/^(createDeck|changeDeck|deleteDecks|saveDeckConfig)$/.test(c.action)),'reading the decks changes nothing in Anki');
});

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
/* the page with everything Anki, the services and the desktop would answer stubbed; __ctrl holds what the test changes */
async function openReview(t,{decks,counts,places={},language='zh',width=1920,height=1080}){
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),WEB=path.join(__dirname,'..','web');
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname);const file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});r.end(fs.readFileSync(file));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-deck-tree-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));
 const status={connected:true,version:6,decks,defaultDeck:'MeguLit',mining:'MeguLit',languages:{},counts,reviewedToday:12,tenRecap:true},{groups}=require('../services/recommended-decks.json');
 const languages=catalog().map(({language,decks})=>({language,decks:decks.map(({file,decks:names,license:_,...deck})=>({...deck,names,added:false,...(file&&{bytes:file.size})}))}));
 await browser.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__ctrl={calls:[],picks:[],graded:0,today:90,places:${JSON.stringify(places)},limits:{},curve:{available:true,on:true,ask:true},status:${JSON.stringify(status)},account:{connected:true,profile:'Anna',profiles:['Anna','Ben'],login:'out',syncedAt:0},job:{phase:'idle'},list:${JSON.stringify({connected:true,groups,languages})}};
  const rootOf=d=>d.split('::')[0],limit=d=>__ctrl.limits[d]||={deck:d,preset:'Default',newPerDay:10,revPerDay:200};
  const mixed=()=>__ctrl.picks.reduce((n,d)=>({decks:__ctrl.picks,due:n.due+(__ctrl.status.counts[d]?.due||0),new:n.new+(__ctrl.status.counts[d]?.new||0)}),{decks:[],due:0,new:0});
  const face=(shown)=>{const n=__ctrl.graded+1;return {cardId:n,deck:'T',html:shown?'back':'front',css:'',answerShown:shown,buttons:[1,2,3,4],intervals:['','','',''],word:'語'+n,reading:'ご'+n};};
  const tidy={cards:7,unknown:3,token:'seen',undo:null,works:[{deck:'MeguLit::游戏::A',kind:'game',title:'作品A',cards:5},{deck:'MeguLit::小说::D',kind:'novel',title:'作品D',cards:2}]};
  window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};__ctrl.calls.push({...q});switch(q.action){
   case 'home':return {games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'${language}',accent:'#ad1539'}};
   case 'anki_status':return {...structuredClone(__ctrl.status),mix:mixed()};case 'anki_current':case 'anki_practice':return {done:true};
   case 'anki_start':return face(false);case 'anki_show_answer':return face(true);case 'anki_grade':__ctrl.graded++;return face(false);
   case 'anki_mix':__ctrl.picks=q.decks;return mixed();case 'anki_works':return __ctrl.places;case 'anki_work_covers':return Object.fromEntries(q.works.map(w=>[w,'']));
   case 'anki_outlook':return {decks:q.decks,days:[31,28,0,9,4,6],today:__ctrl.today,limits:[...new Set(q.decks.map(rootOf))].map(d=>({...limit(d)}))};
   case 'anki_curve':return {...__ctrl.curve};case 'anki_curve_set':if(__ctrl.curveFails)throw Error('ANKI_FAILED');return __ctrl.curve=q.on?{available:true,on:true,waiting:true}:{available:true,on:false};
   case 'anki_tidy':return tidy;case 'anki_tidy_apply':__ctrl.status.tidied=true;return {...tidy,works:[],cards:0,moved:7,undo:{id:'run-1',cards:7}};case 'anki_tidy_undo':__ctrl.status.tidied=false;return {...tidy,back:6,kept:1};
   case 'anki_sync':return {imported:0,reviews:0};
   case 'anki_decks':return {...structuredClone(__ctrl.list),job:__ctrl.job};
   case 'anki_deck_add':__ctrl.job={id:q.id,phase:'downloading',received:2,total:10};return __ctrl.job;case 'anki_deck_status':return __ctrl.job;
   case 'anki_account':return __ctrl.account;case 'anki_account_switch':__ctrl.account={...__ctrl.account,profile:q.profile};return {profile:q.profile};
   case 'settings_get':return {fields:['ankiWebAutoSync','ankiAutoStart','ankiAutoClose'].map(key=>({scope:'anki',key,label:{zh:key,en:key,ja:key}})),values:{anki:{}}};
   case 'anki_deck_config':return {deck:q.deck,preset:'Default',newPerDay:10,revPerDay:200};
   case 'anki_deck_limits':return Object.assign(limit(q.deck),{newPerDay:q.newPerDay,revPerDay:q.revPerDay});
   case 'hidden_games':return [];case 'grammar_report':return {progress:{}};
   case 'learning_rewards':case 'xp_growth':case 'xp_state':return {level:17,into:14,need:600,today:8,album:3,element:'',section:q.section?{id:q.section,today:0,reviewed:0}:null};
   case 'learning_level':return {level:'N3'};case 'learning_goal':return {goal:{goals:['fun']}};case 'update_required_status':return null;
   case 'vocabulary':case 'unknown_words':case 'learning_activity':return [];default:return {};}};`});
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');
 const ev=expr=>browser.evaluate(expr),until=async(expr,label)=>{for(let i=0;i<300;i++){if(await ev(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label);};
 const json=expr=>ev(`JSON.stringify(${expr})`).then(JSON.parse),click=sel=>ev(`document.querySelector(${JSON.stringify(sel)}).click(),1`),calls=action=>json(`__ctrl.calls.filter(c=>c.action==='${action}')`);
 await click('[data-route="learning"]');
 await until("!!document.querySelector('#review-content :is(.ad-kinds,.ad-first)')&&!!document.querySelector('#review-content .ad-deck')&&!!document.querySelector('#review-content [data-account] .ad-sync')",'the review page');
 return {browser,ev,until,json,click,calls};
}
const DECKS=['MeguLit','MeguLit::游戏','MeguLit::游戏::A','MeguLit::游戏::B','MeguLit::游戏::C','MeguLit::小说','MeguLit::小说::D','TCF French','JLPT','JLPT::N5','JLPT::N5::1-高频','JLPT::N1','JLPT::N1::1-高频','蓝宝书','蓝宝书::例文','蓝宝书::例文::N1','Default'];
const COUNTS=Object.fromEntries([['MeguLit',25,9,2],['MeguLit::游戏',18,6,0],['MeguLit::游戏::A',12,4,30],['MeguLit::游戏::B',6,2,30],['MeguLit::游戏::C',0,0,8],['MeguLit::小说',5,3,0],['MeguLit::小说::D',5,3,9],['TCF French',0,0,50],['JLPT',7,2,0],['JLPT::N5',4,1,0],['JLPT::N5::1-高频',4,1,80],['JLPT::N1',3,1,0],['JLPT::N1::1-高频',3,1,80],['蓝宝书',2,1,0],['蓝宝书::例文',2,1,0],['蓝宝书::例文::N1',2,1,9],['Default',0,0,0]].map(([k,due,fresh,total])=>[k,{due,new:fresh,total}]));
const at=(kind,title)=>({language:'ja',kind,...(title&&{title,work:kind+':'+title})});
const PLACES={'MeguLit::游戏':at('game'),'MeguLit::游戏::A':at('game','作品A'),'MeguLit::游戏::B':at('game','作品B'),'MeguLit::游戏::C':at('game','作品C'),'MeguLit::小说':at('novel'),'MeguLit::小说::D':at('novel','作品D')};
const skip=!hasEdge&&'Edge not installed';
const HEAD="(h=>({name:[...h.querySelectorAll('h1 span')].map(n=>n.textContent),due:h.querySelector('.ad-big.is-due').hidden?null:h.querySelector('[data-due]').textContent,fresh:h.querySelector('.ad-big.is-new').hidden?null:h.querySelector('[data-new-count]').textContent,clear:!h.querySelector('[data-do=clear]').hidden,start:(b=>[b.textContent,b.disabled])(document.querySelector('[data-start]'))}))(document.querySelector('.ad-title'))";
const ROW=id=>`.ad-kind[data-row="${id}"]`;

test('背词: 勾几副，一个按钮一起背；什么都不勾就背最上面写着的那副',{skip,timeout:180000},async t=>{
 const {browser,ev,until,json,click,calls}=await openReview(t,{decks:DECKS,counts:COUNTS,places:PLACES});
 const settled=(due,label)=>until(`document.querySelector('[data-due]').textContent==='${due}'`,label);
 assert.deepEqual(await json(HEAD),{name:['MeguLit'],due:'25',fresh:'9',clear:false,start:['开始背词',false]});
 const rows=await json("[...document.querySelectorAll('.ad-kind')].map(r=>[r.querySelector('strong').textContent,[...r.querySelectorAll('.ad-open .ad-nums b')].map(n=>n.textContent).join(' '),r.querySelector('.ad-sum').textContent,r.querySelector('.ad-all').getAttribute('aria-checked'),r.querySelector('.ad-panel').hidden])");
 assert.deepEqual(rows,[['我的 Anki 卡组','9 3','共 3 副','false',true],['游戏','18 6','共 3 部','false',true],['小说','5 3','共 1 部','false',true],['没分作品的卡','2','整理旧卡','false',true]]);
 const page=await json("({today:document.querySelector('[data-reviewed-today]').textContent,tab:document.querySelector('#main>.tabs [data-tab=review]').textContent.trim(),text:document.querySelector('#review-content').innerText,hidden:document.querySelectorAll('#review-content :is(select,details,[aria-haspopup],[data-more])').length,strip:[...document.querySelectorAll('.ad-it')].map(b=>b.title)})");
 assert.deepEqual([page.today,page.tab,page.hidden,page.strip],['今天已背 12','背词',0,['作品A','作品B','作品D']],'今天有卡的作品在上面那一条里');
 assert.doesNotMatch(page.text,/载入当前卡片|学习难度|难度/);
 assert.doesNotMatch(await ev("document.querySelector('[data-decks-region]').innerText"),/[·|]|\d[，,]/,'并列的小字分开放，不用逗号、点、竖线');

 /* 什么都不勾，和在 Anki 里点开那副一样 */
 await click('[data-start]');
 await until("!!document.querySelector('.anki-hud .hud-primary')",'the review');
 assert.deepEqual((await calls('anki_start')).map(c=>[c.deck,c.decks]),[['MeguLit',undefined]]);
 await click('#review-content [data-stop]');
 await until("!!document.querySelector('.ad-kinds')",'back on the page');

 /* 勾两部：张数是合起来的，名字写在最上面，整类是半勾 */
 await click('.ad-it[data-pick="MeguLit::游戏::B"]');await settled(6,'one work');
 await click(ROW('MeguLit::游戏')+' .ad-open');
 assert.equal(await ev(`document.querySelector('${ROW('MeguLit::游戏')} .ad-panel').hidden`),false,'在页内展开');
 await click('.ad-work[data-pick="MeguLit::游戏::A"]');await settled(18,'two works');
 assert.deepEqual(await json(HEAD),{name:['作品A','作品B'],due:'18',fresh:'6',clear:true,start:['开始背词',false]});
 const state=id=>json(`(r=>[r.querySelector('.ad-all').getAttribute('aria-checked'),r.querySelector('.ad-on').textContent])(document.querySelector('${ROW(id)}'))`);
 assert.deepEqual(await state('MeguLit::游戏'),['mixed','勾了 2']);

 /* 整类一起勾，再加一副自己的；四样以上写「等 N 副」 */
 await click(ROW('MeguLit::游戏')+' .ad-all');await click(ROW('MeguLit::小说')+' .ad-all');
 await click(ROW('decks')+' .ad-open');await click('.ad-deck-line[data-pick="JLPT"]');await click('.ad-deck-line[data-pick="蓝宝书"]');await settled(32,'four of them');
 assert.deepEqual(await state('MeguLit::游戏'),['true','勾了 3']);
 const head=await json(HEAD);assert.equal(head.name.length,1);assert.match(head.name[0],/ 等 4 副$/);
 assert.deepEqual((await calls('anki_mix')).at(-1).decks.sort(),['JLPT','MeguLit::小说','MeguLit::游戏','蓝宝书']);

 /* 一个按钮一起开始，回来还勾着 */
 await click('[data-start]');
 await until("!!document.querySelector('.anki-hud .hud-primary')",'the review of all four');
 assert.deepEqual((await calls('anki_start')).at(-1).decks.sort(),['JLPT','MeguLit::小说','MeguLit::游戏','蓝宝书']);
 await click('#review-content [data-stop]');
 await until("!!document.querySelector('.ad-kinds')",'back on the page');
 assert.equal(await ev("document.querySelectorAll('.ad-deck-line[aria-pressed=true]').length"),2);

 /* 一处清空 */
 await click('[data-do=clear]');await settled(25,'nothing ticked');
 assert.deepEqual([(await json(HEAD)).name,(await calls('anki_mix')).at(-1).decks,await ev("document.querySelectorAll('[data-pick][aria-pressed=true]').length")],[['MeguLit'],[],0]);

 /* 自己的牌组：一层层展开，也能搜 */
 await click('.ad-twist[data-value="JLPT"]');
 assert.deepEqual(await json("[...document.querySelectorAll('.ad-deck-list li[data-path=\"JLPT\"] ul .ad-deck-line')].map(b=>b.dataset.pick)"),['JLPT::N5','JLPT::N1']);
 await ev("(()=>{const s=document.querySelector('.ad-search');s.value='n1';s.dispatchEvent(new Event('input'));return 1})()");
 assert.deepEqual(await json("[...document.querySelectorAll('.ad-deck-line')].map(b=>b.dataset.pick).sort()"),['JLPT::N1','JLPT::N1::1-高频','蓝宝书::例文::N1']);
 await click('.ad-deck-line[data-pick="JLPT::N1"]');await settled(3,'a deck found by its name');
 await click('[data-do=clear]');await settled(25,'nothing ticked again');

 /* 今天的都背完了：不给空的开始按钮，牌组还在 */
 await ev("for(const c of Object.values(__ctrl.status.counts))c.due=c.new=0;1");
 await click('#main>.tabs [data-tab="grammar"]');await until("!!document.querySelector('.gm-page')",'another tab');
 await click('#main>.tabs [data-tab="review"]');await until("!!document.querySelector('.ad-kinds')&&document.querySelector('[data-start]').disabled",'nothing left');
 assert.deepEqual(await json(HEAD),{name:['今天的都背完了'],due:null,fresh:null,clear:false,start:['今天没有了',true]});
 assert.equal(await ev("document.querySelectorAll('.ad-kind').length"),4);
 await ev('__ctrl.status.counts='+JSON.stringify(COUNTS)+';1');

 /* AnkiWeb 一行一个按钮，Anki 里别的用户不列出来 */
 assert.deepEqual(await json("(a=>[a.textContent,[...a.querySelectorAll('button')].map(b=>b.dataset.do),a.getBoundingClientRect().height<48])(document.querySelector('[data-account]'))"),['AnkiWeb没登录登录',['sign-in'],true]);
 assert.doesNotMatch(await ev("document.querySelector('#review-content').innerText"),/Anna|Ben/);
 assert.equal(await ev("!!document.querySelector('#main>.tabs [data-tab=\"growth\"]')"),false,'成长 is not a learning tab');

 /* 小窗口能滚到底，横向不溢出；减少动态效果时没有位移动画 */
 await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 for(const [width,height] of [[1280,600],[700,800],[2560,1440]]){
  await browser.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  const fit=await json(`(()=>{const area=document.querySelector('#review-content'),desk=area.querySelector('.anki-desk');area.scrollTo({top:area.scrollHeight,behavior:'instant'});
   return {side:area.scrollWidth-area.clientWidth,end:desk.getBoundingClientRect().bottom<=area.getBoundingClientRect().bottom+1,out:[...desk.querySelectorAll('button:not(.ad-it),p,h1,h2,h3')].filter(e=>e.getClientRects().length&&(e.getBoundingClientRect().right>innerWidth||e.getBoundingClientRect().left<0)).map(e=>e.textContent)}})()`);
  assert.deepEqual(fit,{side:0,end:true,out:[]},width+'×'+height);
 }
 await click(ROW('MeguLit::小说')+' .ad-open');
 assert.equal(await ev("document.getAnimations().filter(a=>!(a instanceof CSSAnimation)&&!(a instanceof CSSTransition)&&a.effect.target.closest('.anki-desk')).length"),0);
});

test('背词: 每天的量给出真数，点了才存进 Anki；在 Anki 里自己改过的数不盖掉',{skip,timeout:120000},async t=>{
 const {ev,until,json,click,calls}=await openReview(t,{decks:DECKS,counts:COUNTS,places:PLACES});
 await until("!document.querySelector('[data-pace-box]').hidden",'the daily numbers');
 const paces=()=>json("[...document.querySelectorAll('[data-do=pace]')].map(b=>[b.textContent,b.getAttribute('aria-checked')].join(' '))"),saved=async()=>(await calls('anki_deck_limits')).map(c=>[c.deck,c.newPerDay,c.revPerDay]);
 const reopen=async()=>{await click('#main>.tabs [data-tab="grammar"]');await until("!!document.querySelector('.gm-page')",'another tab');const n=(await calls('anki_outlook')).length;await click('#main>.tabs [data-tab="review"]');await until(`!!document.querySelector('.ad-kinds')&&!document.querySelector('[data-pace-box]').hidden&&__ctrl.calls.filter(c=>c.action==='anki_outlook').length>${n}`,'back on the page');};
 /* 今天共 90 张复习：1:4、1:3、1:2 */
 assert.deepEqual(await paces(),['只复习0 false','复习为主23 false','均衡30 false','多学新词45 false','自定义10 true']);
 assert.deepEqual(await json("[...document.querySelectorAll('[data-days] span b')].map(b=>b.textContent)"),['25','31','28','0','9','4','6'],'接下来几天的量');
 assert.deepEqual(await saved(),[],'没点就不写');
 await click('[data-do=pace][data-value=even]');
 await until("__ctrl.calls.some(c=>c.action==='anki_deck_limits')&&/已保存到 Anki/.test(document.querySelector('.ad-saved').textContent)",'saved to Anki');
 assert.deepEqual(await saved(),[['MeguLit',30,200]],'只换新词数，复习上限不动');
 assert.equal(await ev("document.querySelector('.ad-steps [data-new]').value"),'30');

 /* 改一个数就是自定义；选过比例再回来，自己的数还在 */
 await click('[data-step=new][data-d="1"]');await until("__ctrl.calls.filter(c=>c.action==='anki_deck_limits').length===2",'the number itself');
 assert.equal((await paces()).at(-1),'自定义35 true');
 await click('[data-do=pace][data-value=review]');await until("__ctrl.calls.filter(c=>c.action==='anki_deck_limits').length===3",'a template');
 assert.equal((await paces()).at(-1),'自定义35 false');
 await click('[data-do=pace][data-value=own]');await until("__ctrl.calls.filter(c=>c.action==='anki_deck_limits').length===4",'their own number');
 assert.deepEqual((await saved()).map(one=>one[1]),[30,35,23,35]);

 /* 第二天的复习量变了：选着比例的跟着变；在 Anki 里改过数的就听 Anki 的 */
 await click('[data-do=pace][data-value=even]');await until("__ctrl.calls.filter(c=>c.action==='anki_deck_limits').length===5&&/已保存/.test(document.querySelector('.ad-saved').textContent)",'balanced again');
 await ev('__ctrl.today=120;1');await reopen();
 await until("__ctrl.calls.filter(c=>c.action==='anki_deck_limits').length===6",'the new day');
 assert.equal((await saved()).at(-1)[1],40);
 await until("/已保存/.test(document.querySelector('.ad-saved').textContent)",'saved');
 await ev('__ctrl.limits.MeguLit.newPerDay=12;__ctrl.today=60;1');await reopen();
 await until("document.querySelector('[data-do=pace][data-value=own]').getAttribute('aria-checked')==='true'",'changed in Anki itself');
 await new Promise(r=>setTimeout(r,800));
 assert.equal((await saved()).length,6,'不写回去');assert.equal((await paces()).at(-1),'自定义12 true');
});

test('背词: 记忆曲线默认开，说明过、点了「好」才真的动；没生效时照实写',{skip,timeout:120000},async t=>{
 const {ev,until,json,click,calls}=await openReview(t,{decks:DECKS,counts:COUNTS,places:PLACES});
 const look=()=>json("(c=>c.hidden?null:[c.querySelector('[role=switch]').getAttribute('aria-checked'),c.querySelector('p').textContent,!document.querySelector('[data-curve-note]').hidden])(document.querySelector('[data-curve]'))"),sets=async()=>(await calls('anki_curve_set')).map(c=>c.on);
 const reopen=async curve=>{await ev('__ctrl.curve='+JSON.stringify(curve)+';1');await click('#main>.tabs [data-tab="grammar"]');await until("!!document.querySelector('.gm-page')",'another tab');const n=(await calls('anki_curve')).length;await click('#main>.tabs [data-tab="review"]');await until(`!!document.querySelector('.ad-kinds')&&__ctrl.calls.filter(c=>c.action==='anki_curve').length>${n}`,'back');await new Promise(r=>setTimeout(r,200));};
 await until("!document.querySelector('[data-curve]').hidden",'the switch');
 assert.deepEqual(await look(),['true','点「好」后开启',true]);
 assert.equal(await ev("document.querySelector('[data-curve-note] p').textContent"),'记忆曲线也会用在你自己的卡组上。到期日不变。随时能关。');
 assert.deepEqual(await sets(),[],'说明之前什么都不写');
 await click('[data-do=curve-ok]');await until("document.querySelector('[data-curve-note]').hidden",'agreed');
 assert.deepEqual([await look(),await sets()],[['true','重启 Anki 后生效',false],[true]]);
 await click('[data-do=curve]');await until("document.querySelector('[data-curve] [role=switch]').getAttribute('aria-checked')==='false'",'off');
 assert.deepEqual([await look(),await sets()],[['false','按默认间隔来排',false],[true,false]]);
 await reopen({available:true,on:true,live:true,working:true});assert.deepEqual(await look(),['true','默认曲线',false]);
 /* Anki 算好以后，停在这一页也会换过来 */
 await ev('__ctrl.curve={available:true,on:true,live:true,personal:true};1');await until("document.querySelector('[data-curve] p').textContent==='按你自己的记录'",'their own curve');
 await ev('__ctrl.curveFails=true;1');await click('[data-do=curve]');await until("!document.querySelector('[data-do=curve]').disabled",'refused');
 assert.equal((await look())[0],'true','没关成就还是开');await ev('__ctrl.curveFails=false;1');
 await reopen({available:false});assert.equal(await look(),null,'Anki 不支持时不放假开关');
 /* 没点「好」，直接开始背词：照旧背，不打开 */
 await reopen({available:true,on:true,ask:true});await click('[data-start]');const before=(await sets()).length;await until("!!document.querySelector('.hud-primary')",'the review');
 assert.equal((await sets()).length,before);assert.equal((await calls('anki_start')).length,1);
});

test('背词: 整理旧卡先列出来，点了才搬，能放回去',{skip,timeout:120000},async t=>{
 const {until,json,click,calls}=await openReview(t,{decks:DECKS,counts:COUNTS,places:PLACES});
 await click(ROW('loose')+' .ad-open');
 await until("!!document.querySelector('[data-do=tidy]')",'the list');
 const panel=()=>json("(p=>({said:[...p.querySelectorAll('[role=status] span')].map(n=>n.textContent),works:[...p.querySelectorAll('li')].map(li=>[...li.children].map(n=>n.textContent)),do:[...p.querySelectorAll('button')].map(b=>b.textContent)}))(document.querySelector('[data-tidy]'))");
 assert.deepEqual(await panel(),{said:['搬 7 张，只换牌组，排期不变','3 张认不出作品，留在原处'],works:[['游戏','作品A','5 张'],['小说','作品D','2 张']],do:['搬过去']});
 assert.equal((await calls('anki_tidy_apply')).length,0);
 await click('[data-do=tidy]');await until("!!document.querySelector('[data-do=tidy-back]')",'moved');
 assert.deepEqual((await calls('anki_tidy_apply')).map(c=>c.token),['seen']);
 assert.deepEqual((await panel()).said,['搬好了，共 7 张','3 张认不出作品，留在原处']);
 await click('[data-do=tidy-back]');await until("/6 张放回原处了/.test(document.querySelector('[data-tidy]')?.textContent)",'back');
 assert.deepEqual([(await calls('anki_tidy_undo')).map(c=>c.id),(await panel()).said.slice(0,2)],[['run-1'],['6 张放回原处了','1 张你后来挪过，没动']]);
});

test('背词时每 10 张看一眼刚背的词，只是看；设置里关了就没有',{skip,timeout:120000},async t=>{
 const {browser,ev,until,json,click,calls}=await openReview(t,{decks:DECKS,counts:COUNTS,places:PLACES});
 const grade=async n=>{for(let i=0;i<n;i++){await until("!!document.querySelector('.hud-primary')",'the front');await click('.hud-primary');await until("!!document.querySelector('.anki-rating:not(:disabled)')",'the back');const done=(await calls('anki_grade')).length;await click('.rating-'+(i===4?1:3));await until(`__ctrl.calls.filter(c=>c.action==='anki_grade').length===${done+1}&&!document.querySelector('.anki-rating:disabled')||!!document.querySelector('.anki-recap')`,'the next card');}};
 await click('[data-start]');await grade(10);
 await until("!!document.querySelector('.anki-recap')",'the recap');
 const recap=await json("(r=>({title:r.querySelector('h2').textContent,words:[...r.querySelectorAll('li')].map(li=>[...li.children].map(n=>n.textContent)),do:[...r.querySelectorAll('button')].map(b=>b.textContent)}))(document.querySelector('.anki-recap'))");
 assert.deepEqual([recap.title,recap.words.length,recap.words[0],recap.words[1],recap.do],['刚背的 10 个',10,['語5','ご5','重来'],['語1','ご1','良好'],['继续']],'没记住的排前面，只有一个继续');
 for(const type of ['rawKeyDown','keyUp'])await browser.send('Input.dispatchKeyEvent',{type,key:'3',code:'Digit3',windowsVirtualKeyCode:51});
 assert.equal((await calls('anki_grade')).length,10,'看的时候不评分');
 await click('.anki-recap button');await until("!document.querySelector('.anki-recap')&&!!document.querySelector('.hud-primary')",'the next card');
 await click('#review-content [data-stop]');await until("!!document.querySelector('.ad-kinds')",'back on the page');
 await ev('__ctrl.status.tenRecap=false;1');
 await click('#main>.tabs [data-tab="grammar"]');await until("!!document.querySelector('.gm-page')",'another tab');await click('#main>.tabs [data-tab="review"]');await until("!!document.querySelector('.ad-kinds')",'the page');
 await click('[data-start]');await grade(10);
 assert.equal(await ev("!!document.querySelector('.anki-recap')"),false);
});

test('背词 with no deck yet: the first one is a press away, its progress shows in place, and then it is a deck to start',{skip,timeout:120000},async t=>{
 const {ev,until,json,click,calls}=await openReview(t,{decks:['Default'],counts:{Default:{due:0,new:0,total:0}}});
 const first=(await json("document.querySelector('[data-first] [data-do=add]').dataset.value"));
 assert.ok(require('../services/anki-decks.cjs').find(first).file,'a deck MeguLit can add by itself');
 /* and then the recommended decks are what the page is for, at full size */
 assert.deepEqual(await json("[document.querySelector('.anki-desk').classList.contains('is-first'),getComputedStyle(document.querySelector('.ad-recommended h2')).fontSize]"),[true,'17px']);
 /* languages and exams are both one press */
 await click('[data-recommended] [data-do=language][data-value=en]');
 assert.equal(await ev("document.querySelector('[data-recommended] [data-do=language][aria-pressed=true]').dataset.value"),'en');
 const exams=await json("[[...document.querySelectorAll('.ad-jump button')].map(b=>b.textContent),[...document.querySelectorAll('.ad-groups h3')].map(b=>b.textContent)]");
 assert.ok(exams[0].includes('雅思'));assert.deepEqual(exams[0],exams[1],'each exam name jumps to its group');
 await ev("(()=>{const s=document.querySelector('#review-content');s.scrollTop=0;window.__at=()=>document.querySelector('.ad-groups [data-group=\"talk\"]').getBoundingClientRect().bottom;return 1})()");
 await click('.ad-jump [data-value=talk]');
 await until("document.querySelector('.ad-groups [data-group=talk]').getBoundingClientRect().top<innerHeight*.9",'the group comes into view');
 await click('[data-recommended] [data-do=language][data-value=ja]');
 await click(`[data-recommended] [data-do=add][data-value="${first}"]`);
 await until("/正在下载 20%/.test(document.querySelector('[data-recommended] .ad-progress')?.textContent)",'progress in that row');
 assert.deepEqual((await calls('anki_deck_add')).map(c=>c.id),[first]);
 await ev(`(()=>{const c=__ctrl,name='My first deck';c.status.decks=['Default',name];c.status.counts[name]={due:0,new:20,total:100};for(const l of c.list.languages)for(const d of l.decks)if(d.id==='${first}'){d.added=true;d.names=[name];}c.job={id:'${first}',phase:'done',cards:100,profile:'Anna'};return 1})()`);
 await until("document.querySelector('.ad-title h1')?.textContent==='My first deck'",'the new deck is at the top, ready to start');
 const row=await json(`(r=>[r.textContent.includes('已导入到「Anna」，共 100 张卡片'),r.querySelector('[data-do=start]').dataset.value])(document.querySelector('[data-deck="${first}"]'))`);
 assert.deepEqual(row,[true,'My first deck']);
 /* the author puts out a new version: one press updates the deck that is already here */
 await ev(`(()=>{const c=__ctrl;c.job={phase:'idle'};for(const l of c.list.languages)for(const d of l.decks)if(d.id==='${first}')d.update=true;return 1})()`);
 await ev("document.querySelector('[data-recommended] [data-do=language][data-value=ja]').click(),window.__megulitTest.navigate('home'),1");await until("!document.querySelector('#review-content')",'left the page');await click('[data-route="learning"]');
 await until(`document.querySelector('[data-deck="${first}"] [data-do=update]')?.textContent==='更新'`,'the update button');
 await click(`[data-deck="${first}"] [data-do=update]`);
 await until("/正在下载/.test(document.querySelector('[data-recommended] .ad-progress')?.textContent)",'progress in that row again');
 assert.deepEqual((({id,update})=>({id,update}))((await calls('anki_deck_add')).at(-1)),{id:first,update:true});
 await ev(`__ctrl.list.languages.forEach(l=>l.decks.forEach(d=>delete d.update)),__ctrl.job={id:'${first}',update:true,phase:'done',updated:true,fresh:3,mine:2,profile:'Anna'},1`);
 await until(`/更新好了，复习进度都还在.*新增 3 条.*你改过的 2 条没动/s.test(document.querySelector('[data-deck="${first}"]')?.textContent)`,'what the update did');
});

test('the review page speaks Chinese, English and Japanese',async()=>{
 const read=file=>fs.readFileSync(path.join(__dirname,'..','web',file),'utf8');
 const same=(obj,label)=>{const k=o=>Object.keys(o).sort().join();assert.ok(obj?.zh&&obj.en&&obj.ja,label);assert.equal(k(obj.en),k(obj.zh),label+' en');assert.equal(k(obj.ja),k(obj.zh),label+' ja');for(const l of ['en','ja'])for(const [key,v] of Object.entries(obj[l]))typeof v==='object'?assert.equal(k(v),k(obj.zh[key]),label+' '+key):assert.ok(String(v).trim(),label+' '+l+'.'+key);};
 const home=/const home=(\{zh:[\s\S]*?\}\})\[locale\];/.exec(read('anki-review.js'))?.[1];same(home&&new Function('return '+home)(),'review page');
 const words=/const WORDS = (\{[\s\S]*?\n\});/.exec(read('anki-decks.js'))?.[1];same(words&&new Function('return '+words)(),'decks');
 same((await import('../web/recommended-decks.js')).WORDS,'recommended decks and AnkiWeb');
});
