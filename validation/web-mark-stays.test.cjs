// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 (TyranoScript, a game nobody calibrated: each new sentence showed the game's own text for one or two frames before it was
   hidden). The page script marked the message as hidden only while it held text: the engine empties the message between two
   sentences, the mark came off, and the next sentence was marked by the scan 40 ms after its first character was on the page.
   hide.webMarkStays (on for a game nobody calibrated): the mark stays where the dialogue is drawn, so the sentence is hidden in the
   very task that inserts it. The real page script in a real page; the colour is read in the task that inserts the text, before
   any timer or scan of the page script can run. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const domTest=(name,fn)=>test(name,{skip:!chromium&&'playwright-core unavailable'},fn);
const W=require('../core/text-paths-web.cjs'),L=require('../core/text-paths-launch.cjs'),Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const {seededInput}=require('./helpers/kirikiri-seeded.cjs');
let browser;
test.before(async()=>{if(chromium)browser=await chromium.launch({channel:'msedge',headless:true});});
test.after(async()=>{await browser?.close();});
const html=`<!doctype html><style>body{margin:0}.tyrano_base{position:relative;width:1200px;height:720px}
.chara_name_area{position:absolute;left:100px;top:450px;font:24px/1 monospace;color:rgb(255,255,255);width:240px;height:30px}
.message_inner{position:absolute;left:120px;top:520px;font:28px/1.5 monospace;color:rgb(240,230,220);width:960px;min-height:84px}
</style><div class="tyrano_base"><div class="message_inner" id="active"></div></div>`;
const GAME='rgb(240, 230, 220)',CLEAR='rgba(0, 0, 0, 0)';

async function rig(cfg){
 const page=await browser.newPage({viewport:{width:1200,height:720}});
 await page.setContent(html);
 await page.evaluate(()=>{window.reports=[];window.__megulitReport=s=>reports.push(JSON.parse(s));
  window.TYRANO={kag:{stat:{is_adding_text:false},getMessageInnerLayer(){return [document.querySelector('#active')];},chara:{getCharaNameArea(){return document.querySelectorAll('.chara_name_area');}}}};});
 await page.addScriptTag({content:W.PAGE_SCRIPT});
 await page.evaluate(c=>{__megulitText.config(c);__megulitText.hide(true);},cfg);
 /* a timer of the page itself, queued after the page script's own (40 ms after a change, every 300 ms) */
 const settle=()=>page.evaluate(()=>new Promise(r=>setTimeout(r,450)));
 /* the engine starts a sentence: the message's paragraph is built anew and its first characters are put in. The colour those
    characters have in that same task is what the next frame paints. */
 const say=text=>page.evaluate(t=>{const inner=document.querySelector('#active');inner.innerHTML='<p><span class="current_span"></span></p>';
  const span=inner.querySelector('.current_span');span.textContent=t;return getComputedStyle(span).webkitTextFillColor;},text);
 /* the engine's [cm] between two sentences */
 const empty=()=>page.evaluate(()=>{document.querySelector('#active').innerHTML='';});
 const colour=()=>page.evaluate(()=>getComputedStyle(document.querySelector('#active .current_span')||document.querySelector('#active')).webkitTextFillColor);
 const body=()=>page.evaluate(()=>reports.filter(r=>!r.ui&&!r.status&&!r.engineName).at(-1));
 return {page,settle,say,empty,colour,body,close:()=>page.close()};
}

domTest('off (the kernel): the sentence after an emptied message is the game\'s colour until the next scan; on: it is hidden in the task that inserts it',async()=>{
 const off=await rig({line:true}),on=await rig({line:true,stay:true});
 try{
  for(const r of [off,on]){await r.say('ここはどこ');await r.settle();assert.equal(await r.colour(),CLEAR,'the line on the page is hidden once scanned');await r.empty();await r.settle();}
  assert.equal(await off.say('次の文です'),GAME,'the kernel: the mark left with the text');
  assert.equal(await on.say('次の文です'),CLEAR,'the new sentence is never painted in the game\'s colour');
  for(const r of [off,on]){await r.settle();assert.equal(await r.colour(),CLEAR);const b=await r.body();assert.equal(b.text,'次の文です');assert.equal(b.hidden,true,'the reader is told the line is hidden: it draws it');}
 }finally{await off.close();await on.close();}
});

domTest('on: the first sentence of the game is hidden too, and typing on goes on hidden',async()=>{
 const r=await rig({line:true,stay:true});
 try{
  await r.settle();
  assert.equal(await r.say('最'),CLEAR,'the engine names its message layer: marked before the first sentence');
  assert.equal(await r.page.evaluate(()=>{const s=document.querySelector('#active .current_span');s.textContent='最初の文';return getComputedStyle(s).webkitTextFillColor;}),CLEAR);
 }finally{await r.close();}
});

domTest('on: the mark is the game\'s again when the original is shown, while a menu is open, and for text that may not be hidden there',async()=>{
 const r=await rig({line:true,stay:true});
 try{
  await r.say('ここはどこ');await r.settle();await r.empty();await r.settle();
  /* a name area inside the message without the grant to hide names: the scan releases the layer, as before */
  await r.page.evaluate(()=>{document.querySelector('#active').innerHTML='<div class="chara_name_area" style="position:static">あかね</div><p><span class="current_span">こんにちは</span></p>';});
  await r.settle();assert.equal(await r.colour(),GAME,'a message that holds a name area is not hidden without the grant');
  await r.empty();await r.settle();
  await r.page.evaluate(()=>__megulitText.hide(false));
  assert.equal(await r.say('原文を見せる'),GAME,'Alt+H: the original is shown at once');
  await r.page.evaluate(()=>__megulitText.hide(true));await r.settle();await r.empty();await r.settle();
  await r.page.evaluate(()=>{const menu=document.createElement('div');menu.style.cssText='position:absolute;left:0;top:0;width:400px;height:300px';menu.innerHTML='<div>log</div>';document.body.append(menu);TYRANO.kag.layer={getMenuLayer:()=>[menu]};});
  await r.settle();assert.equal(await r.say('メニューの下'),GAME,'a menu is open: the message is the game\'s, as before');
 }finally{await r.close();}
});

domTest('on: a sentence that comes in the very task that closes the menu is hidden before it is painted; off: as before',async()=>{
 for(const [cfg,want] of [[{line:true},GAME],[{line:true,stay:true},CLEAR]]){
  const r=await rig(cfg);
  try{
   await r.say('ここはどこ');await r.settle();await r.empty();
   await r.page.evaluate(()=>{const menu=document.createElement('div');menu.id='menu';menu.style.cssText='position:absolute;left:0;top:0;width:400px;height:300px';menu.innerHTML='<div>log</div>';document.body.append(menu);TYRANO.kag.layer={getMenuLayer:()=>[document.querySelector('#menu')]};});
   await r.settle();
   /* the task's end: its microtasks (a mutation observer) have run, no frame and no timer yet */
   const colour=await r.page.evaluate(async()=>{const inner=document.querySelector('#active');document.querySelector('#menu').style.display='none';inner.innerHTML='<p><span class="current_span">次の文です</span></p>';
    await Promise.resolve();return getComputedStyle(inner.querySelector('.current_span')).webkitTextFillColor;});
   assert.equal(colour,want,JSON.stringify(cfg));
  }finally{await r.close();}
 }
});

test('the key is on for a game nobody calibrated, whatever its engine, off for a calibrated one and the kernel, and reaches the page script',t=>{
 for(const input of [{engine:'tyrano'},{engine:'rpgmaker'},{exe:'D:/g/Unknown.exe'}]){
  assert.equal(Profiles.profileFor(input).hide.webMarkStays,true,JSON.stringify(input));assert.equal(seededInput(input).hide.webMarkStays,false,'a seed knows it: '+JSON.stringify(input));}
 assert.equal(Profiles.profileFor({}).hide.webMarkStays,false);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-web-stay-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(root,file),'');
 const cfgOf=profile=>{
  const spawn=()=>{const c=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),exitCode:null});c.stdin.on('data',()=>{});c.stdin.on('finish',()=>{if(c.exitCode===null){c.exitCode=0;c.emit('exit',0);c.emit('close',0);}});return c;};
  const h=new HookNative({native:root,hook:root,logs:root},()=>{},spawn);clearInterval(h.timer);h.trace=()=>{};t.after(()=>h.stop());
  h.configure({hookAutoStart:true,bindEnabled:true,hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:123,gameStarted:'639000000000000001',gameHwnd:'789',processName:'game'});
  h.setProfile(profile,{engine:profile.engine});const web=new W.WebTextPath({port:1});L.attach({path:'web',session:web},h);h.drawSync();return web.drawCfg;};
 assert.equal(cfgOf(Profiles.profileFor({engine:'tyrano'})).stay,true);
 assert.equal('stay' in cfgOf(seededInput({engine:'tyrano'})),false,'a calibrated game: the page script is configured as before');
});
