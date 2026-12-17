// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {Reader}=require('../services/reader.cjs');

async function capture(page,name,selector){
 const dir=process.env.MEGULIT_PERMISSION_SHOTS;
 if(!dir)return;
 fs.mkdirSync(dir,{recursive:true});
 const clip=await page.evaluate(s=>{
  if(s==='.megulit-hook-permission-notice'){
   const {left:x,top:y,width,height}=window.__megulitChinese.gameArea();
   return {x,y,width,height:Math.min(height,320),scale:1};
  }
  const r=document.querySelector(s).getBoundingClientRect(),x=Math.max(0,r.x-22),y=Math.max(0,r.y-22);
  return {x,y,width:Math.min(innerWidth-x,r.width+44),height:Math.min(innerHeight-y,r.height+44),scale:1};
 },selector);
 fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from((await page.c.send('Page.captureScreenshot',{format:'png',clip})).data,'base64'));
}

test('the home permission dialog recovers from a cancelled request and from a launch that did not take over',{skip:!findBrowser()},async t=>{
 let attempts=0;
 const web=await startWeb({async call(r){
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark',accent:'#ad1539'},games:[],stats:{},recent:[],series:[]};
  if(r.action==='reader_status')return {hookPermission:{gameId:'fixture'}};
  if(r.action==='elevation_status')return {available:true,elevated:false,silent:false};
  if(r.action==='elevation_relaunch')return {started:++attempts===2};
  return {};
 }});t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({timeouts:{exit:10000},viewport:{width:1280,height:800}});t.after(()=>browser.close());
 const {page}=browser;
 await openAppPage(page, 'home', 'http://127.0.0.1:'+web.address().port+'/');
 await page.waitForFunction(()=>{if(!document.querySelector('dialog.elevation-dialog'))window.dispatchEvent(new Event('megulit:hook-permission'));return !!document.querySelector('dialog.elevation-dialog[open]');});
 if(process.env.MEGULIT_PERMISSION_SHOTS)await page.evaluate(()=>{
  for(const animation of document.querySelector('.elevation-dialog').getAnimations())if(Number.isFinite(animation.effect.getComputedTiming().endTime))animation.finish();
 });
 await capture(page,'home','.elevation-dialog');
 await page.evaluate(()=>{const el=document.querySelector('.elevation-dialog');el.querySelector('[data-elevation-always]').checked=false;el.querySelector('[data-elevation-go]').click();});
 await page.waitForFunction(()=>!document.querySelector('[data-elevation-go]').disabled&&!!document.querySelector('.elevation-note').textContent);
 await page.evaluate(()=>document.querySelector('[data-elevation-go]').click());
 await page.waitForFunction(()=>!document.querySelector('[data-elevation-go]').disabled&&!document.querySelector('.elevation-note').textContent.includes('正在'),undefined,{timeout:16000});
 assert.equal(attempts,2);
 const buttons=await page.evaluate(()=>{
  const style=key=>getComputedStyle(document.querySelector('.elevation-dialog [data-elevation-'+key+']'));
  return {fill:style('go').backgroundColor,radii:['go','later','steam'].map(key=>parseFloat(style(key).borderRadius))};
 });
 assert.equal(buttons.fill,'rgb(173, 21, 57)');
 assert.ok(buttons.radii.every(r=>r>=100),JSON.stringify(buttons));
});

test('Win32 5 before the first line leaves a clickable capsule and a dismissible permission card over the game',{skip:!findBrowser()},async t=>{
 const web=await startWeb({call(){}});t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({timeouts:{exit:10000},viewport:{width:1280,height:800}});t.after(()=>browser.close());
 const page=browser.page,events=[];
 const hook=new HookNative({native:__dirname},m=>events.push(m));
 clearInterval(hook.timer);hook.trace=()=>{};t.after(()=>hook.stop());
 hook.target={pid:42,started:'639000000000000001'};hook.pid=42;hook.started=hook.target.started;
 await page.addInitScript(()=>{
  window.actions=[];window.regions=[];
  window.__TAURI_INTERNALS__={transformCallback(fn){window.receive=payload=>fn({payload});return 1;},invoke:async(cmd,args)=>{
   const r=args?.request||{};
   if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
   if(r.action==='reader_bootstrap')return {engines:[],native:{}};
   if(r.action==='elevation_status')return {available:true,silent:false,elevated:false};
   if(r.action==='elevation_silent'){window.actions.push(r.action);return {silent:true};}
   if(r.action==='elevation_relaunch'){window.actions.push(r.action);return {started:false};}
   if(r.message?.type==='galHitRegions')window.regions=r.message.regions;
   return {};
  }};
 });
 await openAppPage(page, 'reader', 'http://127.0.0.1:'+web.address().port+'/reader/index.html');
 await page.evaluate(()=>{
  window.receive({type:'bound',bound:true,interfaceMode:'translation',gameHwnd:'12',gameProcessId:42,gameStarted:'639000000000000001'});
  window.receive({layout:{clientX:120,clientY:80,clientWidth:800,clientHeight:520,readerX:200,readerY:400,readerWidth:600,readerHeight:120}});
  window.receive({type:'dialogVisibility',visible:false});
  document.querySelector('.megulit-first-run button')?.click();document.querySelector('.mg-tour-skip')?.click();
 });
 hook.retry('Unable to open bound game',5,{gameElevated:true,bridgeElevated:false});
 const replay=events.find(m=>m.hookPermissionNotice);
 await page.evaluate(m=>window.receive(m),replay);
 await page.waitForFunction(()=>window.__megulitCapsule?.state().visible);
 assert.ok(await page.evaluate(()=>!!document.querySelector('.megulit-hook-permission-notice [data-elevation-go]')),'in-game permission card offers administrator restart');
 await page.waitForFunction(()=>{
  const card=document.querySelector('.megulit-hook-permission-notice');
  const inside=(x,y,pass)=>window.regions.some(r=>!!r.pass===pass&&x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
  const covered=(node,pass)=>{const r=node.getBoundingClientRect();return inside((r.left+r.width/2)*devicePixelRatio,(r.top+r.height/2)*devicePixelRatio,pass);};
  const r=card.getBoundingClientRect(),area=window.__megulitChinese.gameArea();
  return Math.abs(r.left+r.width/2-area.left-area.width/2)<2&&r.top>=area.top&&r.bottom<area.top+area.height/2&&
    covered(card.querySelector('p'),false)&&covered(card.querySelector('button[data-elevation-go]'),false)&&covered(document.querySelector('.mg-cap-hit'),false);
 });
 const screenshot=process.env.MEGULIT_PERMISSION_CARD_SHOT;
 if(screenshot)fs.writeFileSync(path.resolve(screenshot),Buffer.from((await page.c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await page.evaluate(()=>Promise.all(document.querySelector('.megulit-hook-permission-notice').getAnimations().map(a=>a.finished)));
 for(const lang of ['zh','en','ja']){
  await page.evaluate(lang=>{document.documentElement.lang=lang;dispatchEvent(new Event('megulit-language-change'));},lang);
  const shape=await page.evaluate(()=>{const card=document.querySelector('.megulit-hook-permission-notice'),r=card.getBoundingClientRect(),cap=window.__megulitCapsule.rect();return {width:r.width,gap:r.top-cap.y-cap.h,title:card.querySelector('h2')?.textContent};});
  assert.equal(shape.width,560);
  assert.ok(Math.abs(shape.gap-12)<1,JSON.stringify(shape));
  assert.equal(shape.title,{zh:'这个游戏以管理员权限运行',en:'This game is running as administrator',ja:'このゲームは管理者権限で起動しています'}[lang]);
  await capture(page,'game-'+lang,'.megulit-hook-permission-notice');
  await page.evaluate(()=>document.querySelector('[data-elevation-steam]').click());
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.megulit-hook-permission-notice ol:not([hidden]) li').length),3);
  await page.evaluate(()=>document.querySelector('[data-elevation-steam]').click());
 }
 assert.deepEqual(await page.evaluate(()=>[document.querySelector('[data-elevation-always]').checked,window.actions.length]),[true,0]);
 await page.evaluate(()=>document.querySelector('[data-elevation-go]').click());
 await page.waitForFunction(()=>window.actions.length===2&&!document.querySelector('[data-elevation-go]').disabled);
 assert.deepEqual(await page.evaluate(()=>window.actions),['elevation_silent','elevation_relaunch']);
 await page.evaluate(()=>{document.querySelector('[data-elevation-always]').click();document.querySelector('[data-elevation-go]').click();});
 await page.waitForFunction(()=>window.actions.length===3);
 assert.equal(await page.evaluate(()=>window.actions.at(-1)),'elevation_relaunch');
 await page.evaluate(m=>{document.querySelector('[data-elevation-close]').click();window.receive(m);},replay);
 assert.equal(await page.evaluate(()=>!!document.querySelector('.megulit-hook-permission-notice')),false);
 await page.evaluate(()=>document.querySelector('#mg-cap [data-act=menu]').click());
 await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] [data-calibrate-stream-status]')?.textContent.includes('Steam'));
 await page.evaluate(()=>window.receive({type:'gameClosed',bound:false,hookPermissionNotice:null}));
 await page.waitForFunction(()=>!window.__megulitCapsule.state().visible);
});

test('the native reading surface remains visible after access denial even while the game has no dialogue',()=>{
 const commands=[];
 const reader=Object.assign(Object.create(Reader.prototype),{
  active:()=>true,emit(){},immersion:{visible:false},
  runtime:{config:()=>({}),services:()=>({gameEvent:async()=>{}})},
  gal:{hooks:{state:{}},send:m=>commands.push(m)},
 });
 for(const failed of [true,false]){
  reader.gal.hooks.state.hookGaveUp=failed;
  reader.event({type:'hook',hookGaveUp:failed});
  assert.deepEqual(commands.at(-1),{type:'dialogVisibility',visible:failed});
  assert.equal(reader.immersion.visible,false);
 }
});

/* 2026-12-18 (player, 魔法少女ノ魔女裁判: security software denied MeguLit; the game was not elevated). That denial is no administrator case:
   the card over the game says security software may be blocking MeguLit and that it connects by itself once allowed; it offers no
   restart as administrator and no Steam steps, and goes when the hook attaches. */
test('access denied by security software shows its own card, without the administrator restart, and clears once attached',{skip:!findBrowser()},async t=>{
 const web=await startWeb({call(){}});t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({timeouts:{exit:10000},viewport:{width:1280,height:800}});t.after(()=>browser.close());
 const page=browser.page,events=[];
 const hook=new HookNative({native:__dirname},m=>events.push(m));
 clearInterval(hook.timer);hook.trace=()=>{};t.after(()=>hook.stop());
 hook.target={pid:42,started:'639000000000000001'};hook.pid=42;hook.started=hook.target.started;
 await page.addInitScript(()=>{
  window.__TAURI_INTERNALS__={transformCallback(fn){window.receive=payload=>fn({payload});return 1;},invoke:async(cmd,args)=>{
   const r=args?.request||{};
   if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
   if(r.action==='reader_bootstrap')return {engines:[],native:{}};
   if(r.action==='elevation_status')return {available:true,silent:false,elevated:false};
   return {};
  }};
 });
 await openAppPage(page, 'reader', 'http://127.0.0.1:'+web.address().port+'/reader/index.html');
 await page.evaluate(()=>{
  window.receive({type:'bound',bound:true,interfaceMode:'translation',gameHwnd:'12',gameProcessId:42,gameStarted:'639000000000000001'});
  window.receive({layout:{clientX:120,clientY:80,clientWidth:800,clientHeight:520,readerX:200,readerY:400,readerWidth:600,readerHeight:120}});
  document.querySelector('.megulit-first-run button')?.click();document.querySelector('.mg-tour-skip')?.click();
 });
 hook.retry('Unable to open bound game',5,{gameElevated:false,bridgeElevated:false});
 const blocked=events.find(m=>m.hookBlockedNotice);
 assert.ok(blocked&&!blocked.hookPermissionNotice,'the service sends the security-software notice, not the administrator one');
 await page.evaluate(m=>window.receive(m),blocked);
 await page.waitForFunction(()=>!!document.querySelector('.megulit-hook-permission-notice[data-kind=blocked]'));
 for(const lang of ['zh','en','ja']){
  await page.evaluate(lang=>{document.documentElement.lang=lang;dispatchEvent(new Event('megulit-language-change'));},lang);
  const card=await page.evaluate(()=>{const c=document.querySelector('.megulit-hook-permission-notice');return {title:c.querySelector('h2').textContent,text:c.querySelector('p').textContent,admin:!!c.querySelector('[data-elevation-go],[data-elevation-steam]')};});
  assert.equal(card.admin,false,'no administrator restart or Steam steps: '+lang);
  assert.match(card.text,{zh:/安全软件.*自动接上/,en:/[Ss]ecurity software.*connects on its own/,ja:/セキュリティソフト.*自動で接続/}[lang],JSON.stringify(card));
  assert.doesNotMatch(card.title+card.text,/管理员|administrator|管理者/,JSON.stringify(card));
 }
 /* the next bridge attaches: the card goes */
 await page.evaluate(()=>window.receive({processAttached:true,hookBlockedNotice:null}));
 await page.waitForFunction(()=>!document.querySelector('.megulit-hook-permission-notice'));
});
