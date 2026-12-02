// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-12-01 星空鉄道とシロの旅（星空列车与白的旅行）, test pack combined-1201a, windowed 1280x720 at (320,191) on a 1920x1080 desktop:
   the reader's box ends at the client bottom; with two Japanese rows and a two-row translation the translation, already at 60 %, ran
   33 px past the game window (row bottom 944, client bottom 911). The layout, preferences and lines are the ones read from the live
   reader. Runs the real reader page in headless Edge with the host messages faked. */
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');

const CLIENT = {x:320, y:191, w:1280, h:720}, BOTTOM = CLIENT.y + CLIENT.h;
const LINES = [
  ['夜汽車の旅。', '夜间火车旅程。'],
  ['さわやかな風が吹いている。\n　吹いているというか……。', '一阵清爽的微风吹来。\n吹起来了...'],
  ['いいもんだな。旅に出るのも。', '那挺好的。要去旅行了。'],
];

test('星空鉄道とシロの旅: a two-row translation under two Japanese rows stays inside the game window', {skip:!findBrowser()}, async t => {
  const web = await startWeb({call(){}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport:{width:1920, height:1079}});
  t.after(() => browser.close());
  const {page} = browser;
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {transformCallback:() => 1, invoke:async (cmd, args) => {
      const r = args?.request || {};
      if (cmd === 'service' && r.action === 'home') return {preferences:{language:'zh', themeMode:'dark'}, games:[]};
      if (cmd === 'service' && r.action === 'reader_bootstrap') return {engines:[], native:{}};
      return {replies:[]};
    }};
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
  await page.evaluate(c => {
    const b = window.__megulitChinese;
    window.__megulitMode.set('translation');
    b.galLayout({readerX:576, readerY:738, readerWidth:768, readerHeight:173, clientX:c.x, clientY:c.y, clientWidth:c.w, clientHeight:c.h, workBottom:1032});
    b.galStatus({bound:true, hookActive:true, dialogVisible:true, interfaceMode:'translation'});
    b.applyGalPreferences({japaneseSize:34, translationSize:30, sizeSource:'user', autoScale:true, x:20, y:76, width:60, height:24,
      paddingX:20, paddingY:10, gap:-2, translationWidth:75, rubyScale:.55, rubyOffsetY:3, furigana:true, typewriter:false,
      translationAutoShrink:true, chineseFont:'notoSansSC'}, {persist:false});
  }, CLIENT);
  const shown = [];
  for (const [i, [jp, zh]] of LINES.entries()) {
    await page.evaluate(([hookSource, hookSequence]) => window.__megulitChinese.galStatus({hookActive:true, dialogVisible:true, hookSequence, hookSourceOrigin:'live', hookSource}), [jp, i + 1]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source:'machine', target:'zh'}), [jp, zh]);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
    shown.push(await page.evaluate(async () => {
      await document.fonts.ready;
      for (let n = 0; n < 4; n++) await new Promise(r => requestAnimationFrame(r));
      const win = document.querySelector('.megulit-hook-reader'), cn = win.querySelector('.megulit-cn-output');
      const glyphs = [...win.querySelectorAll('.sentence-text .char-token')].map(g => g.getBoundingClientRect()).filter(r => r.width > 0);
      const range = document.createRange(); range.selectNodeContents(cn);
      const ink = range.getBoundingClientRect(), box = cn.getBoundingClientRect();
      return {first:Math.round(glyphs[0].top), jpBottom:Math.max(...glyphs.map(r => r.bottom)), cnTop:box.top,
        cnBottom:getComputedStyle(cn).overflowY === 'visible' ? Math.max(box.bottom, ink.bottom) : box.bottom,
        rows:new Set(Array.from(range.getClientRects(), r => Math.round(r.top))).size, size:parseFloat(getComputedStyle(cn).fontSize),
        cut:cn.scrollHeight > cn.clientHeight + 1};
    }));
  }
  t.diagnostic(JSON.stringify(shown));
  const [before, two, after] = shown;
  assert.equal(two.rows, 2, 'the translation keeps its two rows');
  assert.ok(two.cnBottom <= BOTTOM, 'the translation ends inside the game window ' + JSON.stringify(two));
  assert.equal(two.cut, false, 'nothing of the translation is cut off');
  assert.ok(two.cnTop >= two.jpBottom - 1, 'Japanese on top, the translation under it');
  assert.ok(two.first >= CLIENT.y, 'the Japanese stays inside the client');
  assert.deepEqual([after.first, after.size], [before.first, before.size], 'the next line is back in its own place at its own size');
  assert.ok(before.cnBottom <= BOTTOM && after.cnBottom <= BOTTOM);
});
