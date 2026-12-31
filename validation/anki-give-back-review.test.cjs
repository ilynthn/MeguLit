// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (user report: Anki cannot be opened while MeguLit runs) when the user opens the Anki MeguLit had in the background, the
   review in MeguLit steps aside until 继续: ratings already given count once, no further one reaches the user's Anki, and it goes on
   with the card Anki is on. Windows and processes: anki-give-back.test.cjs. AnkiConnect is a mock here. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const realFetch=globalThis.fetch;

/* AnkiConnect, as far as a review needs it */
function ankiConnect(){
 const state={cards:[101,102,103],side:'question',answers:[],calls:[],hold:null};
 const handlers={guiCurrentCard:()=>state.cards.length?{cardId:state.cards[0],deckName:'MeguLit',question:'q'+state.cards[0],answer:'a'+state.cards[0],buttons:[1,2,3,4]}:null,
  guiShowAnswer:()=>{state.side='answer';return true;},
  guiAnswerCard:async({ease})=>{await state.hold;if(state.side!=='answer')return false;state.answers.push([state.cards.shift(),ease]);state.side='question';return true;},
  deckNames:()=>['MeguLit'],guiDeckReview:()=>true,guiDeckBrowser:()=>null};
 state.fetch=async(url,options)=>{const {action,params}=JSON.parse(options.body);state.calls.push(action);if(!handlers[action])throw Error('unexpected '+action);const result=await handlers[action](params||{});return {ok:true,json:async()=>({result,error:null})};};
 return state;
}
function service(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-give-back-review-')),{openStore}=require('../services/store.cjs'),{AnkiProcess}=require('../core/anki-process.cjs');
 const db=openStore(root),anki=ankiConnect();globalThis.fetch=anki.fetch;
 t.after(()=>{globalThis.fetch=realFetch;db.close();fs.rmSync(root,{recursive:true,force:true});});
 let taken=null;const runner=new AnkiProcess({config:()=>({}),anki:{call:async()=>6},windowControl:async()=>1,watcher:(_,pid,open)=>{taken=open;return {kill(){}};}});
 runner.watchOwned(4242);runner.started=true;runner.hidden=true;
 const runtime={ankiRunner:runner,ankiProcess:()=>runner,emit(){}},actions=require('../services/anki-actions.cjs'),store=require('../services/store.cjs');
 return {anki,runner,userOpens:()=>taken?.(),ask:(action,more={})=>actions.handle(db,root,{action,...more},runtime,{require:id=>require(id.replace(/^\.\//,'../services/').replace(/^\.\.\/core/,'../core')),path,store,findAnki:async()=>''})};
}
test('the review steps aside: nothing is graded in the user\'s Anki until 继续, which starts from the card Anki is on',async t=>{
 const s=service(t);
 assert.equal((await s.ask('anki_start',{deck:'MeguLit'})).cardId,101);
 await s.ask('anki_show_answer',{cardId:101});
 assert.equal((await s.ask('anki_grade',{cardId:101,ease:3,operationId:'first-rating'})).cardId,102);
 await s.ask('anki_show_answer',{cardId:102});
 s.userOpens();
 const refused=await s.ask('anki_grade',{cardId:102,ease:3,operationId:'after-open'});
 assert.equal(refused.handedOver,true);assert.equal(refused.deck,'MeguLit');
 assert.equal((await s.ask('anki_show_answer',{cardId:102})).handedOver,true);
 assert.equal((await s.ask('anki_current')).handedOver,true,'coming back to the page waits as well');
 assert.deepEqual(s.anki.answers,[[101,3]],'the rating given before counts once, and no other is made');
 /* the user graded 102 in Anki; Anki shows the question of 103 */
 s.anki.cards.shift();s.anki.side='question';
 const next=await s.ask('anki_current',{resume:true});
 assert.equal(next.cardId,103);assert.equal(next.answerShown,false);assert.ok(!next.handedOver);
 await s.ask('anki_show_answer',{cardId:103});await s.ask('anki_grade',{cardId:103,ease:4,operationId:'after-resume'}).catch(()=>{});
 assert.deepEqual(s.anki.answers,[[101,3],[103,4]]);
});
test('a card whose answer was open starts from its question after 继续, as Anki shows it',async t=>{
 const s=service(t);await s.ask('anki_start',{deck:'MeguLit'});await s.ask('anki_show_answer',{cardId:101});
 s.userOpens();s.anki.side='question';
 const card=await s.ask('anki_current',{resume:true});
 assert.equal(card.cardId,101);assert.equal(card.answerShown,false);assert.match(card.html,/q101/);
});
test('a rating on its way when the user opens Anki is finished and counted once',async t=>{
 const s=service(t);await s.ask('anki_start',{deck:'MeguLit'});await s.ask('anki_show_answer',{cardId:101});
 let release;s.anki.hold=new Promise(r=>{release=r;});
 const rating=s.ask('anki_grade',{cardId:101,ease:3,operationId:'on-its-way'});
 while(!s.anki.calls.includes('guiAnswerCard'))await new Promise(r=>setImmediate(r));
 s.userOpens();release();
 const result=await rating;
 assert.equal(result.handedOver,true);assert.ok(!result.refused,'the page counts it');
 assert.equal((await s.ask('anki_grade',{cardId:101,ease:3,operationId:'on-its-way'})).handedOver,true);
 assert.deepEqual(s.anki.answers,[[101,3]]);
});
test('中断学习 leaves the Anki the user opened where it is; without a review nothing is interrupted',async t=>{
 const s=service(t);await s.ask('anki_start',{deck:'MeguLit'});s.userOpens();
 await s.ask('anki_stop');assert.ok(!s.anki.calls.includes('guiDeckBrowser'),'Anki is not sent back to its deck list');
 assert.deepEqual(await s.ask('anki_current'),{done:true});
 const idle=service(t);idle.userOpens();assert.deepEqual(await idle.ask('anki_current'),{done:true});
 assert.equal((await idle.ask('anki_start',{deck:'MeguLit'})).cardId,101,'a review can still be started');
});

/* the real page in headless Edge: the message from the service puts the panel up, 继续 asks Anki again */
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
test('复习 page: says Anki is the user\'s now and continues with the card Anki is on',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),http=require('node:http'),WEB=path.join(__dirname,'..','web');
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json'};
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-give-back-page-'));let browser;
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname),file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});r.end(fs.readFileSync(file));});
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__calls=[];(()=>{const on={};let last=0;const fns={};const card=(id,shown)=>({done:false,cardId:id,deck:'MeguLit',answerShown:shown,buttons:[1,2,3,4],intervals:[],html:'<p>card '+id+'</p>'});
  window.__event=payload=>on['reader-event']?.({payload});window.__theirs=false;
  window.__TAURI_INTERNALS__={transformCallback(fn){fns[++last]=fn;return last;},async invoke(c,a){
   if(c==='plugin:event|listen'){on[a.event]=fns[a.handler];return 1;}if(c!=='service')return {};const q=a?.request||{};__calls.push(q);switch(q.action){
   case 'home':return {games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:new URLSearchParams(location.search).get('l'),accent:'#ad1539'}};
   case 'anki_status':return {connected:true,decks:['MeguLit'],defaultDeck:'MeguLit'};
   case 'anki_current':if(q.resume){window.__theirs=false;return card(103,false);}return window.__theirs?{handedOver:true,deck:'MeguLit'}:card(102,true);
   case 'update_required_status':return null;case 'vocabulary':case 'unknown_words':case 'learning_activity':return [];default:return {};}}};})();`});
 for(const [language,said,button] of [['zh',/Anki 已经交给你了/,/继续/],['en',/Anki is all yours now/,/Continue/],['ja',/Anki をお渡ししました/,/続ける/]]){
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/?l='+language);
 const until=async(expr,label)=>{for(let i=0;i<300;i++){if(await browser.evaluate(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label);};
 await browser.evaluate("document.querySelector('[data-route=\"learning\"]').click()");
 await until("document.querySelectorAll('#review-content .anki-rating').length===4",'a card with its answer open');
 await browser.evaluate("window.__theirs=true;__event({type:'ankiHandedOver'})");
 await until("!!document.querySelector('#review-content [data-resume]')",'the panel');
 const page=await browser.evaluate("({text:document.querySelector('#review-content').textContent,button:document.querySelector('[data-resume]').textContent,rating:!!document.querySelector('.anki-rating')})");
 assert.match(page.text,said);assert.match(page.button,button);assert.equal(page.rating,false,'the old card can no longer be graded');
 await browser.evaluate("document.querySelector('[data-resume]').click()");
 await until("!!document.querySelector('#review-content .hud-primary')&&!document.querySelector('[data-resume]')",'the question of the card Anki is on');
 assert.deepEqual(await browser.evaluate("__calls.filter(q=>q.action==='anki_current').at(-1)"),{action:'anki_current',resume:true});
 assert.equal(await browser.evaluate("__calls.some(q=>q.action==='anki_grade')"),false);
 }
});
