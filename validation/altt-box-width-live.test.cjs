// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-06 (MeguLit 1.4.35, たいせつなきみのために、ぼくにできるいちばんのこと（为了重要的你，我能做到的最好的事）, no engine positions,
   fixed box; the user's recording 21-27-27): in Alt+T 校准 the user dragged 文字换行宽度 67 → 71 → 25 → 50 → 69 → 45 without saving.
   1. The translation kept its line breaks (fixed by #1950: it now wraps inside the box). Replayed here through the real slider, with
      the host's new box geometry after each step, so the live path stays covered.
   2. While dragging, the value bubble stood above the thumb, on the 文本框上边距 row, and read as that row's value. A slider whose row
      shows its own live value shows it only there; a slider without one keeps the bubble.
   The whole reader page in headless Edge with a stub transport. Skipped without Edge. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');

const JP = '事情はわからないけど複雑そうな話。そんな様子のカナちゃんに、僕は少し返事にためらう。';
const ZH = '虽然不清楚内情，但听起来很复杂。面对这样的郁奈多酱，我有些犹豫该如何回应。';
const CLIENT = {width:1280, height:720};

async function readerWithMenu(t) {
  const web = await startWeb({call(){}});
  t.after(()=>new Promise(resolve=>web.close(resolve)));
  const browser = await launch({viewport:CLIENT});
  t.after(()=>browser.close());
  const {page} = browser;
  await page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args?.request||{};
    if(cmd==='service'&&r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
    if(cmd==='service'&&r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
  await openAppPage(page, 'reader', 'http://127.0.0.1:'+web.address().port+'/reader/index.html');
  await page.evaluate(([c,jp])=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');
    b.galLayout({readerX:c.width*.03,readerY:c.height*.6,readerWidth:c.width*.77,readerHeight:c.height*.36,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height});
    b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
    // the user's switches: 日文原文只占一行 on, a 译文换行宽度 they had set (wider than the box), 自适应 off
    b.applyGalPreferences({japaneseSize:30,translationSize:40,sizeSource:'user',autoScale:false,translationAutoShrink:false,translationAutoPlace:true,furigana:false,typewriter:false,display:'bilingual',
      x:3,y:60,width:77,height:36,paddingX:20,paddingY:0,gap:0,japaneseOneLine:true,translationWidth:90},{persist:false});
    b.galStatus({hookActive:true,dialogVisible:true,hookSequence:5,hookSourceOrigin:'live',hookSource:jp});},[CLIENT,JP]);
  await page.waitForFunction(text=>window.__megulitChinese.current===text&&document.querySelector('.megulit-hook-reader .char-token'),JP);
  await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[JP,ZH]);
  await page.waitForFunction(zh=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh,ZH);
  await page.evaluate(()=>window.__megulitChinese.toggleGalMenu());
  await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] input[name=galWidth][type=range]'));
  // the 校准 tab, where the recording drags it
  await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] .megulit-menu-tabs [data-menu-key="calibrate"]').click());
  await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] input[name=galWidth]').getBoundingClientRect().height>4);
  return page;
}

test('dragging 文字换行宽度 in Alt+T (not saved) moves the translation\'s line breaks with the box at once', {skip:!findBrowser()}, async t => {
  const page = await readerWithMenu(t);
  const steps = [];
  for (const v of [67,71,25,50,69,45]) steps.push(await page.evaluate(async ([v,c])=>{
    const b=window.__megulitChinese,input=document.querySelector('.megulit-cn-dialog[open] input[name=galWidth]');
    input.value=String(v);input.dispatchEvent(new Event('input',{bubbles:true}));
    // the host answers a new box width with the box's new geometry (GalWindowBridge)
    const p=b.galPreferences();b.galLayout({readerX:c.width*p.x/100,readerY:c.height*p.y/100,readerWidth:c.width*p.width/100,readerHeight:c.height*p.height/100,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height});
    await new Promise(r=>setTimeout(r,250));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const win=document.querySelector('.megulit-hook-reader'),range=document.createRange();range.selectNodeContents(win.querySelector('.megulit-cn-output'));
    const ink=range.getBoundingClientRect();return {v,saved:p.width,boxRight:win.getBoundingClientRect().right,cnRight:ink.right,cnHeight:Math.round(ink.height)};
  },[v,CLIENT]));
  t.diagnostic(JSON.stringify(steps));
  for (const s of steps) {
    assert.equal(s.saved, s.v, 'the slider value is in effect without saving '+JSON.stringify(s));
    assert.ok(s.cnRight<=s.boxRight+.5, 'the translation wraps inside the box at '+s.v+' '+JSON.stringify(s));
  }
  const at = v => steps.find(s=>s.v===v);
  assert.ok(at(25).cnRight<at(45).cnRight-100&&at(25).cnHeight>at(71).cnHeight, 'a narrow value narrows the translation (more rows) '+JSON.stringify(steps));
});

test('dragging an Alt+T slider shows its value in its own row, no bubble over the row above', {skip:!findBrowser()}, async t => {
  const page = await readerWithMenu(t);
  const drag = selector => page.evaluate(async selector=>{
    const input=document.querySelector(selector),row=input.closest('label');
    input.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1}));
    input.value=String(Number(input.min||0)+(Number(input.max||100)-Number(input.min||0))*.81);input.dispatchEvent(new Event('input',{bubbles:true}));
    await new Promise(r=>setTimeout(r,400)); // the bubble's fade-in
    const bubble=[...document.querySelectorAll('.mg-bubble')].find(n=>Number(getComputedStyle(n).opacity)>.5);
    const shown=bubble?{text:bubble.textContent,top:bubble.getBoundingClientRect().top,bottom:bubble.getBoundingClientRect().bottom}:null;
    const result={value:input.value,output:row.querySelector('output.megulit-slider-value')?.textContent||null,row:{top:row.getBoundingClientRect().top,bottom:row.getBoundingClientRect().bottom},thumbY:input.getBoundingClientRect().top+input.getBoundingClientRect().height/2,bubble:shown};
    document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}));
    await new Promise(r=>requestAnimationFrame(r));
    return result;
  },selector);
  // the recording: 文字换行宽度, the last of the three box rows
  const width = await drag('.megulit-cn-dialog[open] input[name=galWidth]');
  t.diagnostic(JSON.stringify(width));
  assert.equal(width.output, String(Math.round(Number(width.value))), 'its own row shows the live value '+JSON.stringify(width));
  assert.ok(width.row.bottom-width.row.top>10, 'the row is on screen '+JSON.stringify(width));
  assert.equal(width.bubble, null, 'no value bubble standing over the row above '+JSON.stringify(width));
  // worked before: a slider without a value of its own in its row keeps the bubble above its thumb
  await page.evaluate(()=>{const label=document.createElement('label');label.id='bare-slider';label.innerHTML='<input type="range" min="0" max="100" value="10">';
    document.querySelector('.megulit-cn-dialog[open]').append(label);});
  const bare = await drag('#bare-slider input');
  t.diagnostic(JSON.stringify(bare));
  assert.ok(bare.bubble&&bare.bubble.text===String(Number(bare.value))&&bare.bubble.bottom<=bare.thumbY, 'a bare slider keeps its bubble '+JSON.stringify(bare));
});

/* 大穢（大秽）, KiriKiri, 1.4.48: the script breaks its lines by hand, the translation came back with the same break, and a text box dragged wider
   changed nothing */
test('亲手把文字换行宽度拉宽后，译文不再停在剧本的手动换行；没拉过的排版不变', {skip:!findBrowser()}, async t => {
  const page = await readerWithMenu(t), jp = '若者たちは流行りの服に身を包み、\n涼しい色合いをして居並んでいる。', zh = '年轻人们穿着时髦衣服，\n清一色地裹着冷色调衣衫。\n真热闹。';
  await page.evaluate(([jp])=>{const b=window.__megulitChinese;b.applyGalPreferences({translationSize:24,width:50},{persist:false});b.galStatus({hookActive:true,dialogVisible:true,hookSequence:6,hookSourceOrigin:'live',hookSource:jp});},[jp]);
  await page.waitForFunction(text=>window.__megulitChinese.current===text,jp);
  await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[jp,zh]);
  await page.waitForFunction(zh=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh,zh);
  const look = () => page.evaluate(async c=>{const b=window.__megulitChinese,p=b.galPreferences();
    b.galLayout({readerX:c.width*p.x/100,readerY:c.height*p.y/100,readerWidth:c.width*p.width/100,readerHeight:c.height*p.height/100,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height});
    await new Promise(r=>setTimeout(r,250));
    const cn=document.querySelector('.megulit-hook-reader .megulit-cn-output'),range=document.createRange();range.selectNodeContents(cn);
    return {rows:new Set([...range.getClientRects()].filter(r=>r.width>1).map(r=>Math.round(r.top/6))).size,spans:cn.querySelectorAll('.megulit-soft-break').length,text:cn.textContent,by:p.widthSource};},CLIENT);
  const kept = await look();
  assert.deepEqual(kept, {rows:3,spans:0,text:zh,by:''}, 'nobody dragged: the three rows as they came');
  await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({width:90},{persist:false}));
  assert.deepEqual(await look(), kept, 'a width that was measured or set by a profile is not the user\'s');
  await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({width:50},{persist:false}));
  const drag = v => page.evaluate(v=>{const i=document.querySelector('.megulit-cn-dialog[open] input[name=galWidth]');i.value=String(v);i.dispatchEvent(new Event('input',{bubbles:true}));},v);
  await drag(40);assert.equal((await look()).rows, 3, 'made narrower: as before');
  await drag(80);
  assert.deepEqual(await look(), {rows:2,spans:1,text:zh,by:'user'}, 'dragged wider: goes on after the comma, turns after the finished sentence');
});
