// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (maintainer; #2947 a CLANNAD（克兰娜德） player picked 内嵌 and met the box after Alt+H): 悬浮框 is not offered for now
   (web/reader/modules/floating-box.js). What a player sees: no way in at a launch, in 启动选项 or in Alt+T; a game it was picked for shows
   its line in place; Alt+H only puts that line away and back; no text tells them to switch to it. The saved choice stays as it was. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),BOX=/悬浮框|floating box|フローティング枠/i;
const JP='去っていく馬車を見送りながら、懐のロザリオを握り締める。';

test('a launch no longer asks how the lines are shown, 启动选项 has no such row, and an earlier answer stays in the file',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'floating-box-hidden-'));process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
 const db=require('../services/store.cjs').openStore(root);t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:6});});
 const exe=path.join(root,'moon.exe'),file=path.join(root,'data','config','game-style-profiles.json');fs.writeFileSync(exe,'moon program');
 db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run('moon','月光邮局',exe);
 const key=await require('../core/auto-profile.cjs').exeKey(root,exe),display=require('../services/launch-display.cjs');
 const {chooseLaunch}=await import('../web/launch-options.js');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 for(const prefs of [{},{coverFrame:true,coverFrameSource:'user'}])for(const locale of ['zh','en','ja']){
  const saved=JSON.stringify({version:3,entries:{[key]:{name:'月光邮局',prefs}}});fs.writeFileSync(file,saved);
  const asked=[],shown=[],modal=html=>{shown.push(html);throw Error('shown');};
  const api=async(action,r)=>{asked.push(action);return action==='launch_display'?display.state(db,root,r.id):{title:'月光邮局',mode:'learn',ask:false,learningMode:true};};
  const start=options=>chooseLaunch({id:'moon',api,modal,locale,esc:String,embed:'pending',...options});
  assert.deepEqual(await start(),{mode:'learn'},'the game starts, nothing is asked');assert.equal(shown.length,0);
  await assert.rejects(start({settings:true}),/shown/);await assert.rejects(start({force:true}),/shown/);
  for(const html of shown){assert.doesNotMatch(html,BOX);assert.doesNotMatch(html,/data-launch-display/);}
  assert.ok(!asked.includes('launch_display_save'));assert.equal(fs.readFileSync(file,'utf8'),saved,'the earlier answer is kept');
 }
});

test('a game the box was picked for is read, hidden and drawn in place like every other',()=>{
 const {HookNative}=require('../core/hook-native.cjs');
 assert.equal(HookNative.inPlace({coverFrame:true,coverFrameSource:'user'}),true);
 assert.equal(HookNative.inPlace({textRenderer:'overlay',coverFrame:true}),false,'the reader window is not in place');
 for(const dir of ['core','web/reader/modules']){
  const kept=require(path.join(ROOT,dir,'game-style.js')).clean({coverFrame:true,coverFrameSource:'user'});
  assert.deepEqual([kept.coverFrame,kept.coverFrameSource],[true,'user'],'the choice is saved on as it was');}
});

test('the reader page: no box and no 悬浮框 in Alt+T with the choice saved, and Alt+H goes between 原位显示 and the game',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const web=await startWeb({call(){}});t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({viewport:{width:1280,height:720}});t.after(()=>browser.close());
 const {page}=browser,settle=()=>page.evaluate(()=>new Promise(r=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(r)),500)));
 await page.addInitScript(()=>{window.__sent=[];window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args?.request||{};
  if(cmd==='service'&&r.action==='reader_message'&&r.message)window.__sent.push(r.message);
  if(cmd==='service'&&r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(cmd==='service'&&r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 await page.evaluate(jp=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');window.__megulitReaderIntervals.setBound(true);
  b.galLayout({readerX:51,readerY:504,readerWidth:1178,readerHeight:194,clientX:0,clientY:0,clientWidth:1280,clientHeight:720});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
  b.applyGalPreferences({japaneseSize:30,translationSize:22,sizeSource:'user',autoScale:false,furigana:false,typewriter:false,display:'bilingual',x:4,y:70,width:92,height:27,coverFrame:true,coverFrameSource:'user',coverFrameLook:'panel'},{persist:false});
  b.galStatus({hookActive:true,dialogVisible:true,hookSequence:5,hookSourceOrigin:'live',hookSource:jp});},JP);
 await page.waitForFunction(jp=>window.__megulitChinese.current===jp&&document.querySelector('.megulit-hook-reader .char-token'),JP);await settle();
 const seen=()=>page.evaluate(()=>{const f=document.querySelector('.megulit-cover-frame');return {
  box:!!f&&f.checkVisibility({visibilityProperty:true,opacityProperty:true}),on:document.body.matches('.megulit-cover-frame-on,.megulit-cover-wait'),
  line:document.querySelector('.megulit-hook-reader .char-token').checkVisibility({visibilityProperty:true,opacityProperty:true}),
  /* what of the game the layer paints over, apart from the line's own band */
  whole:(window.__sent.filter(m=>m.type==='galHitRegions').at(-1)?.regions||[]).some(r=>r.width>=1200&&r.height>=300),
  asked:window.__sent.some(m=>m.type==='galCoverPlate'&&m.on)};});
 const place={box:false,on:false,line:true,whole:false,asked:false},game={...place,line:false};
 assert.deepEqual(await seen(),place,'原位显示');
 for(const on of [false,true,false,true]){await page.evaluate(v=>window.__megulitChinese.galStatus({type:'cover',coverEnabled:v}),on);await settle();assert.deepEqual(await seen(),on?place:game,'Alt+H '+on);}
 for(const lang of ['zh','en','ja']){
  await page.evaluate(l=>window.__megulitI18n.set(l),lang);
  await page.evaluate(()=>{localStorage.setItem('megulit-menu-tab','mask');if(!document.querySelector('.megulit-cn-dialog[open]'))window.__megulitChinese.toggleGalMenu();});
  await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] [data-menu-category=mask]')?.checkVisibility()&&document.querySelector('.megulit-cn-dialog[open]').innerText.length>40);await settle();
  const menu=await page.evaluate(()=>{const d=document.querySelector('.megulit-cn-dialog[open]'),card=d.querySelector('[data-cover-frame-card]');return {text:d.innerText,card:card?.checkVisibility()===true};});
  assert.equal(menu.card,false,lang);assert.doesNotMatch(menu.text,BOX,lang);
 }
 assert.deepEqual(await page.evaluate(()=>{const p=window.__megulitChinese.galPreferences();return [p.coverFrame,p.coverFrameSource,p.coverFrameLook];}),[true,'user','panel'],'the saved choice is not touched');
});
