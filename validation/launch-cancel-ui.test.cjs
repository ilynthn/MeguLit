// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A start that takes long: the button on the game's page keeps saying it is starting past the old 48 s limit, becomes the cancel
   switch, and a page drawn again shows the running start. The real page in headless Edge; only the service answers are stand-ins. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const web=path.resolve(__dirname,'../web'),origin='http://launch-cancel.test';
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const words={zh:['启动中…','启动中，点击取消'],ja:['起動中…','起動中（クリックで中止）'],en:['Starting…','Starting… click to cancel']};

test('a long start stays on the button and can be cancelled there',async t=>{
 let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'launch-cancel-'));
 process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
 const store=require('../services/store.cjs'),db=store.openStore(root);
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:6});});
 const games=['moon','star'].map(id=>({id,title:id==='moon'?'月光邮局':'星の駅',available:true,readingSeconds:0,learnedWords:0,characters:0}));
 for(const g of games)db.prepare('INSERT INTO games(id,title) VALUES(?,?)').run(g.id,g.title);
 const home={...store.home(db,root),games};
 const browser=await chromium.launch({channel:'msedge',headless:true});t.after(()=>browser.close());
 const version=/VERSION\s*=\s*['"]([^'"]+)/.exec(fs.readFileSync(path.join(web,'about.js'),'utf8'))[1];
 for(const language of Object.keys(words))await t.test(language,async()=>{
  const page=await browser.newPage({viewport:{width:1480,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(20000);
  await page.clock.install();
  const calls=[];let end,start={id:'',running:false};
  const finish=answer=>{start={...start,running:false,action:answer.action||'',error:answer.error||''};end(answer);};
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),file=path.resolve(web,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
   if(url.origin!==origin||!file.startsWith(web+path.sep)||!fs.existsSync(file))return route.abort();
   return route.fulfill({path:file,contentType:types[path.extname(file)]||'application/octet-stream'});
  });
  await page.exposeFunction('testInvoke',async(command,{request:r}={})=>{
   if(command!=='service')return null;
   if(/^launch/.test(r.action))calls.push(r.action+':'+r.id);
   switch(r.action){
    case 'home':return {...home,preferences:{...home.preferences,language},launchDefaults:{learningMode:true,locked:false}};
    case 'launch_options':return {learningMode:true,mode:'play',saved:{mode:'play'},ask:false,studyTools:[]};
    case 'launch_prepare':return {mode:'play'};
    case 'launch':start={id:r.id,mode:'play',running:true,action:'',error:''};return new Promise(resolve=>{end=resolve;});
    case 'launch_running':return start;
    case 'launch_cancel':finish({error:'LAUNCH_CANCELLED'});return {cancelled:true};
    case 'launch_progress':return {p:.36,key:'request',state:'run',next:.5};
    case 'reader_status':return {ready:true};
    case 'game_detail':{const game=games.find(g=>g.id===r.id);return {game,info:{source:'本地'},counts:{sessions:0},sessions:[],sentences:[],words:[],reception:{reviews:[]},synopsis:{source:'',text:''}};}
    case 'tutorial_state':return {v:1,done:{},ever:{},step:{},asked:{},quiet:true};
    case 'site_updates':return [];
    case 'ui_state':return {'megulit-onboarding':'{"seen":true}'};
    case 'first_player':return {state:'off'};
    case 'game_enrich':return {};
    case 'game_reviews_summary':return {platforms:[]};
    default:return null;
   }
  });
  await page.addInitScript(v=>{
   localStorage.setItem('megulit.startupNoticeOff',v);
   window.__MEGULIT_TEST_TRANSPORT__=async(command,args)=>{const r=await window.testInvoke(command,args||{});if(r?.error)throw Error(r.error);return r;};
  },version);
  await page.goto(origin+'/');
  await page.waitForFunction(()=>window.__MEGULIT_READY__);
  const open=id=>page.evaluate(id=>{window.__megulitTest.navigate('library');window.__megulitTest.navigate('game',id);},id);
  const play=page.locator('.dh-bar .dh-primary'),label=play.locator('.dh-label');
  const says=text=>page.waitForFunction(text=>document.querySelector('.dh-bar .dh-primary .dh-label')?.textContent===text,text);
  /* the answer of the service comes in real time: on a busy machine after the page's clock was moved on, and the page then waits for the next step of it */
  const comes=async text=>{for(let i=0;i<40&&await label.textContent().catch(()=>'')!==text;i++){await page.clock.runFor(50);await new Promise(done=>setTimeout(done,50));}await says(text);};
  /* real time must not go on between two steps: on a busy machine the words have already changed when they are looked at */
  const hold=async()=>page.clock.pauseAt(await page.evaluate(()=>Date.now())+1000);
  await page.evaluate(()=>window.__megulitTest.navigate('game'));
  await play.waitFor();const idle=await label.textContent();await hold();
  await play.click();await says(words[language][0]);
  assert.equal(await play.isDisabled(),true,'a second click of a double click does nothing');
  await page.clock.fastForward(30000);await page.clock.fastForward(30000);await page.clock.runFor(1000);
  await says(words[language][1]);
  assert.equal(await page.locator('dialog[open]').count(),0,'no failure after a minute');
  assert.ok(await play.evaluate(b=>b.scrollWidth<=b.clientWidth),'the words fit the button');
  if(process.env.MEGULIT_LAUNCH_SCREENSHOTS)await page.screenshot({path:path.join(process.env.MEGULIT_LAUNCH_SCREENSHOTS,'cancel-'+language+'.png')});
  /* the page drawn again */
  await page.evaluate(()=>{window.__megulitTest.navigate('home');window.__megulitTest.navigate('game');});
  await page.clock.runFor(500);await says(words[language][0]);
  assert.equal(calls.filter(c=>c.startsWith('launch:')).length,1,'not started a second time');
  await page.clock.runFor(5000);await says(words[language][1]);
  await play.click();await page.clock.runFor(1000);await says(idle);
  assert.equal(calls.filter(c=>c.startsWith('launch_cancel')).length,1);
  assert.equal(await play.isDisabled(),false);
  assert.equal(await page.locator('dialog[open]').count(),0,'cancelling is not reported as a failure');
  /* the window loaded again while the service still waits for the game */
  const again=async()=>{await play.click();await says(words[language][0]);await page.clock.resume();await page.reload();await page.waitForFunction(()=>window.__MEGULIT_READY__);await hold();
   await page.evaluate(()=>window.__megulitTest.navigate('game'));await play.waitFor();await comes(words[language][0]);};
  await again();await page.clock.runFor(5000);await says(words[language][1]);
  await play.click();await page.clock.runFor(1000);await says(idle);
  assert.equal(calls.filter(c=>c.startsWith('launch_cancel')).length,2,'cancelled from the window loaded again');
  assert.equal(await page.locator('dialog[open]').count(),0);
  await again();finish({error:'GAME_PROCESS_EXITED'});await page.clock.runFor(1000);
  await page.locator('dialog[open] [data-launch-close]').waitFor();
  assert.equal(calls.filter(c=>c.startsWith('launch:')).length,3,'every start was asked for once');
  await page.close();
 });
});
