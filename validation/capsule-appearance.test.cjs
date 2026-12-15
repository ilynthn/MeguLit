// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {profileFor}=require('../core/profiles/index.cjs'),{clean}=require('../core/profiles/domains.cjs');
const capsule=require('../web/reader/modules/capsule.js');
const root=path.join(__dirname,'..'),base='http://megulit.test/web/reader/index.html';
const layout=profileFor({}).layout;

test('capsule defaults preserve the old size, opacity and hover behaviour unless the player overrides them',()=>{
 assert.deepEqual(capsule.appearance({},layout),{scale:100,opacity:100,expand:'hover'});
 const game=profileFor({official:{layout:{capsuleScale:110,capsuleOpacity:70,capsuleExpand:'click'}}});
 assert.deepEqual(capsule.appearance({opacity:55},game.layout),{scale:110,opacity:55,expand:'click'});
 for(const [key,value] of [['capsuleScale',0],['capsuleOpacity',101],['capsuleExpand','never']])
  assert.deepEqual(clean({layout:{[key]:value}}).rejected,['layout.'+key]);
});

let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const frames=p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const work=(p,key)=>p.evaluate(key=>window.readerEvent({type:'gameStyleStatus',gameStyleState:'profile',
 gameStyleKey:key,gameStyleIdentity:'launch-'+key,gameStyleEffectivePrefs:{}}),key);
const reply=(p,state,index)=>p.evaluate(([state,index])=>{
 const m=window.saves.at(index);
 window.readerEvent({type:'gameStyleStatus',gameStyleState:state,gameStyleSaveId:m.saveId,
  gameStyleKey:m.key,gameStyleEffectivePrefs:m.prefs,gameStyleSavedAt:Date.now()});
},[state,index]);
const bind=async p=>{
 await p.waitForFunction(()=>window.__MEGULIT_READER_READY__);
 await p.evaluate(()=>window.readerEvent({type:'bound',bound:true,regionAck:true,interfaceMode:'translation'}));
 await work(p,'one');
 await p.waitForFunction(()=>window.__megulitCapsule?.state().visible&&+getComputedStyle(document.querySelector('.mg-cap-b')).opacity>0);
 await p.evaluate(()=>document.fonts.ready);
};
const prefs=p=>p.evaluate(()=>window.__megulitCapsule.prefs());
const reader=(name,run)=>test(name,{skip:!chromium&&'no playwright-core'},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1.5,reducedMotion:'reduce'});
  await p.route('**/*',route=>{
   const url=new URL(route.request().url()),f=path.join(root,decodeURIComponent(url.pathname));
   return url.origin===new URL(base).origin&&f.startsWith(path.join(root,'web')+path.sep)&&fs.existsSync(f)
    ?route.fulfill({path:f}):route.fulfill({status:404,body:''});
  });
  await p.addInitScript(layout=>{
   const callbacks=[];window.saves=[];
   if(!localStorage.getItem('megulit-capsule'))localStorage.setItem('megulit-capsule',JSON.stringify({a:{x:.35}}));
   window.__TAURI_INTERNALS__={transformCallback:f=>callbacks.push(f),invoke:async(cmd,args)=>{
    if(args?.event==='reader-event')window.readerEvent=payload=>callbacks[args.handler-1]({payload});
    if(cmd!=='service')return;
    const {action,message:m}=args.request;
    if(action==='home')return {preferences:{language:'zh'},games:[]};
    if(action==='ui_state')return {'megulit-onboarding':JSON.stringify({stopped:true})};
    if(action==='reader_bootstrap')return {engines:[],native:{new_game_tip:false},readerLayout:layout};
    if(action!=='reader_message')return {};
    if(m.type==='gameStyleConfirm')window.saves.push(m);
    if(m.type==='configure')return {replies:[{method:'configured',args:[true,'',m.configureId]}]};
    if(m.type==='galHitRegions'){
     window.regions=m.regions;
     if(m.seq)return {replies:[{method:'galStatus',args:[{type:'regionShown',seq:m.seq}]}]};
    }
    return {replies:[]};
   }};
  },layout);
  await p.goto(base);await bind(p);await run(p);
 }finally{await browser.close();}
});
const number=async(p,key,value)=>{
 const input=p.locator('[data-cap-num='+key+']');
 await input.fill(String(value));await input.press('Enter');
};
async function openSettings(p){
 await p.evaluate(()=>window.__megulitChinese.openSettings());
 await p.locator('.megulit-cn-dialog[open] [data-menu-key=misc]').first().click();
 await p.waitForSelector('[data-menu-category=misc]>.megulit-look',{state:'attached'});
 const tab=p.locator('[data-ac-id=appearance] [data-ac-key=capsule]');
 if(await tab.count())await tab.click();
}

reader('Alt+T previews the capsule, cancels edits and commits only the confirmed work on reload',async p=>{
 const start=await prefs(p),height=await p.evaluate(()=>window.__megulitCapsule.rect().h);
 assert.equal(start.a.x,.35,'the old draggable position still applies');
 await openSettings(p);
 await number(p,'scale',130);
 await number(p,'opacity',45);
 await p.locator('[data-cap-align="1"]').click();
 await p.locator('[data-cap-expand=click]').click();await frames(p);
 const appearance=await p.evaluate(()=>[document.querySelector('[data-cap-range=scale]').value,
  getComputedStyle(document.querySelector('.mg-cap-b')).opacity,window.__megulitCapsule.rect().h,
  document.querySelector('[data-cap-align="1"]').getAttribute('aria-selected'),window.__megulitChinese.calibrationState().preview]);
 assert.deepEqual(appearance,['130','0.45',height*1.3,'true',true]);
 await p.locator('[data-cancel]').first().click();
 assert.deepEqual(await prefs(p),start);
 await p.locator('[data-cap-range=scale]').press('End');
 await p.locator('[data-cap-expand=click]').click();
 const submit=p.locator('footer button[type=submit]'),saved=await prefs(p);
 assert.equal(saved.scale,150);
 await submit.click();await reply(p,'saveFailed',0);
 assert.equal(await p.evaluate(()=>window.__megulitChinese.calibrationState().preview),true);
 await submit.click();await reply(p,'saved',0);
 assert.equal(await p.evaluate(()=>window.__megulitChinese.calibrationState().saving),true);
 assert.equal(await p.evaluate(()=>localStorage.getItem('megulit-capsule:one')),null);
 await reply(p,'saved',1);
 await work(p,'two');assert.deepEqual(await prefs(p),start);
 await work(p,'one');assert.deepEqual(await prefs(p),saved);
 await p.locator('[data-cap-style=c]').click();
 assert.equal(await p.locator('[data-cap-field=expand]').isVisible(),false);
 assert.equal(await p.locator('[data-cap-field=align]').isVisible(),false);
 await p.keyboard.press('Escape');await p.waitForSelector('.megulit-cn-dialog',{state:'detached'});
 assert.deepEqual(await prefs(p),saved);
 await p.reload();await bind(p);assert.deepEqual(await prefs(p),saved);
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('megulit-capsule'))),{a:{x:.35}});
});

reader('a scaled click-to-open capsule stays within the applied window, including a narrow game',async p=>{
 await p.clock.install();
 for(const style of ['a','b','c']){
  await p.mouse.move(600,650);
  await p.evaluate(style=>window.__megulitCapsule.set({style,scale:150,opacity:60,expand:'click'},{rebuild:true}),style);
  await frames(p);
  const r=await p.evaluate(()=>window.__megulitCapsule.rect());
  const x=r.x+r.w/2,y=r.y+r.h/2;
  await p.mouse.move(x,y);
  // The original hover path uses a short intent delay. Move the test clock past it.
  await p.clock.fastForward(300);
  assert.equal(await p.evaluate(()=>window.__megulitCapsule.state().state),'rest');
  await p.mouse.click(x,y);
  await p.waitForFunction(()=>window.__megulitCapsule.state().state==='open'&&
   getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='1');
  await frames(p);
  const result=await p.evaluate(()=>{
   const s=document.querySelector('.mg-cap-s'),r=s.getBoundingClientRect(),d=devicePixelRatio;
   return {visible:window.regions.some(g=>g.x<=r.left*d&&g.y<=r.top*d&&g.x+g.width>=r.right*d&&g.y+g.height>=r.bottom*d),
    menu:!!document.querySelector('.megulit-cn-dialog[open]'),scale:getComputedStyle(s).scale};
  });
  assert.deepEqual(result,{visible:true,menu:false,scale:'1.5'},style);
 }
 await p.mouse.move(600,650);
 await p.setViewportSize({width:420,height:540});
 await p.evaluate(()=>{window.__megulitCapsule.set({style:'a'});window.__megulitCapsule.hold('open');});
 await p.waitForFunction(()=>window.__megulitCapsule.state().state==='open'&&getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='1');
 const r=await p.locator('#mg-cap .mg-cap-s').boundingBox();
 assert.ok(r.x>=9&&r.x+r.width<=411,'the complete bar fits without clipping either end');
 assert.equal((await prefs(p)).scale,150,'fitting a small window does not overwrite the preference');
});
