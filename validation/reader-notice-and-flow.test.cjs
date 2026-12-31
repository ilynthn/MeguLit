// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Two reports on 1.4.48, replayed through the whole reader page in headless Edge.
   蒼の彼方のフォーリズム（苍之彼方的四重奏）: the notice 「这个游戏暂时不能隐藏原文」 stood across the end of the translation.
   大穢（大秽）: the script breaks its lines by hand, the translation came back with the same break, and a wider text box changed nothing. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const CLIENT = {width:1280, height:720};

async function reader(t) {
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
  let sequence = 100;
  const show = async (jp, zh, box) => {
    await page.evaluate(([c,box])=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');
      b.galLayout({readerX:c.width*box.x/100,readerY:c.height*box.y/100,readerWidth:c.width*box.width/100,readerHeight:c.height*box.height/100,clientX:0,clientY:0,clientWidth:c.width,clientHeight:c.height});
      b.applyGalPreferences({japaneseSize:30,translationSize:28,sizeSource:'user',autoScale:false,furigana:false,typewriter:false,display:'bilingual',...box},{persist:false});},[CLIENT,box]);
    await page.evaluate(([hookSource,hookSequence])=>window.__megulitChinese.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation',hookSequence,hookSourceOrigin:'live',hookSource}),[jp,sequence++]);
    await page.waitForFunction(text=>window.__megulitChinese.current===text&&document.querySelector('.megulit-hook-reader .char-token'),jp);
    await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[jp,zh]);
    await page.waitForFunction(end=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent.endsWith(end),zh.slice(-4));
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  };
  return {page, show};
}

test('日文手动换行时，译文按框宽换行', {skip:!findBrowser()}, async t => {
  const {page, show} = await reader(t);
  const translationRows = () => page.evaluate(()=>{const range=document.createRange();range.selectNodeContents(document.querySelector('.megulit-hook-reader .megulit-cn-output'));
    return new Set([...range.getClientRects()].filter(r=>r.width>1).map(r=>Math.round(r.top/10))).size;});

  const jp = '若者たちは流行りの服に身を包み、\n涼しい色合いをして居並んでいる。', zh = '年轻人们穿着时髦衣服，\n清一色地裹着冷色调衣衫。';
  await show(jp, zh, {x:12,y:60,width:78,height:30});
  assert.equal(await translationRows(), 1, 'the wide box holds the whole translation in one row');
  await show(jp, zh, {x:12,y:60,width:30,height:30});
  assert.equal(await translationRows(), 2, 'a narrow box still turns it');
  await show('花が咲く。\n鳥が歌う。', '花开了。\n鸟在歌唱。', {x:12,y:60,width:78,height:30});
  assert.equal(await translationRows(), 2, 'the author\'s break after a finished sentence stays');
});

test('提示条不压住台词和译文', {skip:!findBrowser()}, async t => {
  const {page, show} = await reader(t);
  // The three notices, with the line in its box at the bottom of the picture.
  await show('「両足を前後に緩く開いて」', '「两只脚一前一后站着，脚稍微张开一点」', {x:3,y:78,width:94,height:20});
  await page.evaluate(()=>window.__megulitChinese.galStatus({gameProcessId:7,gameStarted:'1',hookEmbedUnsupported:true,sourceChinese:true,sharedAdaptation:5}));
  const boxes = await page.evaluate(()=>{const of=s=>[...document.querySelectorAll(s)].map(n=>n.getBoundingClientRect()).filter(r=>r.width&&r.height).map(r=>[r.left,r.top,r.right,r.bottom]);
    return {notices:of('.megulit-embed-feedback,.megulit-chinese-notice,.megulit-shared-notice'),text:of('.megulit-hook-reader .char-token,.megulit-hook-reader .megulit-cn-output')};});
  const meet = (a,b) => a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
  assert.equal(boxes.notices.length, 3); assert.ok(boxes.text.length > 5);
  for (const n of boxes.notices) {
    assert.ok(!boxes.text.some(r => meet(n, r)), 'a notice covers the text '+JSON.stringify(boxes));
    assert.ok(n[0] >= 0 && n[1] >= 0 && n[2] <= CLIENT.width && n[3] <= CLIENT.height, 'inside the picture '+JSON.stringify(n));
  }
  assert.ok(!boxes.notices.some((a,i) => boxes.notices.some((b,j) => i < j && meet(a, b))), 'notices do not cover one another '+JSON.stringify(boxes.notices));
});
