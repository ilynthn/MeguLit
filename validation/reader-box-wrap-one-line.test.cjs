// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-06 (MeguLit 1.4.35, たいせつなきみのために、ぼくにできるいちばんのこと（为了重要的你，我能做到的最好的事）, Ciel, no engine
   positions, the reader's fixed box): the translation, two rows at the user's size, ran past the box and the game's dialogue frame onto
   its Skip/Auto/Q-Save menu; 「文字换行」「调不了了」; 「开『中文紧随日文』中文就不会超过框，但是『日文原文只占一行』就失效了」.
   Two causes: the user 译文换行宽度 (% of the game client) was cut at the client's right edge only, so a box the user had narrowed to
   the game's frame (文字换行宽度) did not hold the translation; and with 中文紧随日文 the Japanese was set white-space:normal, so 日文原文只占一行
   wrapped it at the box and never shrank it. The whole reader page runs in headless Edge with a stub transport, at the user's layout:
   a box narrower than the client (the game's menu to its right), a long one-sentence Japanese line and its long translation, the
   automatic shrink (自适应) off. Skipped without Edge. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');

// The line on the user's screenshot.
const JP = '事情はわからないけど複雑そうな話。そんな様子のカナちゃんに、僕は少し返事にためらう。';
const ZH = '虽然不清楚内情，但听起来很复杂。面对这样的郁奈多酱，我有些犹豫该如何回应。';
const CLIENT = {width:1280, height:720};
// The box the user fitted to the game's dialogue frame: 3 %..80 % of the client (the menu is right of it).
const BOX = {x:3, y:60, width:77, height:36};

test('the translation wraps at 译文换行宽度 inside the box; 日文原文只占一行 holds with 中文紧随日文', {skip:!findBrowser()}, async t => {
  const web = await startWeb({call(){}});
  t.after(()=>new Promise(resolve=>web.close(resolve)));
  const browser = await launch({viewport:CLIENT});
  t.after(()=>browser.close());
  const {page} = browser;
  await page.addInitScript(()=>{
    window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
      const r=args?.request||{};
      if(cmd==='service'&&r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
      if(cmd==='service'&&r.action==='reader_bootstrap')return {engines:[],native:{}};
      return {replies:[]};
    }};
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:'+web.address().port+'/reader/index.html');
  await page.evaluate(([c,box])=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');
    b.galLayout({readerX:c.width*box.x/100,readerY:c.height*box.y/100,readerWidth:c.width*box.width/100,readerHeight:c.height*box.height/100,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height});
    b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});},[CLIENT,BOX]);
  const measure = () => page.evaluate(async()=>{
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const win=document.querySelector('.megulit-hook-reader'),s=win.querySelector('.sentence-text'),cn=win.querySelector('.megulit-cn-output');
    const rows=[];
    for(const t of s.querySelectorAll('.char-token')){if(!t.textContent.trim())continue;const r=t.getBoundingClientRect();const row=rows.find(x=>Math.abs(x.top-r.top)<r.height/2);if(row)row.n++;else rows.push({top:r.top,n:1});}
    const ink=n=>{const range=document.createRange();range.selectNodeContents(n);const rects=[...range.getClientRects()].filter(r=>r.width>0);
      return {left:Math.min(...rects.map(r=>r.left)),right:Math.max(...rects.map(r=>r.right)),top:Math.min(...rects.map(r=>r.top)),bottom:Math.max(...rects.map(r=>r.bottom))};};
    const box=win.getBoundingClientRect(),jp=ink(s),zh=ink(cn);
    return {boxLeft:box.left,boxRight:box.right,jpRows:rows.map(r=>r.n),jp,zh,zhSize:parseFloat(getComputedStyle(cn).fontSize)};
  });
  let sequence=100;
  const show = async () => {
    await page.evaluate(([hookSource,hookSequence])=>window.__megulitChinese.galStatus({hookActive:true,dialogVisible:true,hookSequence,hookSourceOrigin:'live',hookSource}),[JP,sequence++]);
    await page.waitForFunction(text=>window.__megulitChinese.current===text&&document.querySelector('.megulit-hook-reader .char-token'),JP);
    await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[JP,ZH]);
    await page.waitForFunction(zh=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh,ZH);
    return measure();
  };
  const settings = extra => page.evaluate(p=>window.__megulitChinese.applyGalPreferences(p,{persist:false}),{
    japaneseSize:30,translationSize:40,sizeSource:'user',autoScale:false,translationAutoShrink:false,translationAutoPlace:true,furigana:false,typewriter:false,display:'bilingual',
    ...BOX,paddingX:20,paddingY:0,gap:0,translationInline:false,japaneseOneLine:false,translationWidth:75,...extra});
  const boxRight = CLIENT.width*(BOX.x+BOX.width)/100;
  const results = [];
  const check = async (name, extra, expect) => {
    await settings(extra);
    const m = await show();
    t.diagnostic(name+' '+JSON.stringify(m));
    const where = name+' '+JSON.stringify(m);
    const failures = [];
    // The translation never runs past the box the user set (onto the game's menu right of it).
    if (!(m.zh.right<=m.boxRight+.5)) failures.push('translation past the box right edge ('+Math.round(m.zh.right)+' > '+Math.round(m.boxRight)+')');
    // 自适应 off: the translation keeps the user's size.
    if (!(Math.abs(m.zhSize-40)<.02)) failures.push('translation not at the user size ('+m.zhSize+')');
    if (expect.width && !(m.zh.right-m.zh.left<=CLIENT.width*expect.width/100+.5)) failures.push('translation wider than '+expect.width+' % of the client ('+Math.round(m.zh.right-m.zh.left)+')');
    if (expect.oneLine && m.jpRows.length!==1) failures.push('Japanese on '+m.jpRows.length+' rows');
    if (expect.oneLine && !(m.jp.right<=m.boxRight+.5)) failures.push('one-line Japanese past the box');
    if (expect.below && !(m.zh.top>=m.jp.bottom-1)) failures.push('translation not under the one-line Japanese');
    results.push([name,failures]);
    return m;
  };
  assert.ok(boxRight<CLIENT.width-100);

  // The user's layout: a wrap width set wider than the box (as saved before 1.4.35), every switch combination.
  await check('default, 译文换行宽度 95', {translationWidth:95}, {});
  await check('日文原文只占一行, 译文换行宽度 95', {translationWidth:95,japaneseOneLine:true}, {oneLine:true});
  await check('中文紧随日文, 译文换行宽度 95', {translationWidth:95,translationInline:true}, {});
  await check('both switches, 译文换行宽度 95', {translationWidth:95,translationInline:true,japaneseOneLine:true}, {oneLine:true,below:true});
  // Moving the slider narrows the translation in every combination.
  await check('default, 译文换行宽度 40', {translationWidth:40}, {width:40});
  await check('日文原文只占一行, 译文换行宽度 40', {translationWidth:40,japaneseOneLine:true}, {width:40,oneLine:true});
  await check('both switches, 译文换行宽度 40', {translationWidth:40,translationInline:true,japaneseOneLine:true}, {width:40,oneLine:true,below:true});
  // Worked before: the default width (75 = not set) and 0 follow the Japanese box.
  await check('default, 译文换行宽度 75', {translationWidth:75}, {});
  await check('both switches, 译文换行宽度 0', {translationWidth:0,translationInline:true,japaneseOneLine:true}, {oneLine:true,below:true});

  const failed = results.filter(([,f])=>f.length);
  assert.deepEqual(failed, [], failed.map(([n,f])=>n+': '+f.join('; ')).join('\n'));
});
