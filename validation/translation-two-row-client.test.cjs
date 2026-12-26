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
      translationAutoShrink:true,translationAutoPlace:true, chineseFont:'notoSansSC'}, {persist:false});
  }, CLIENT);
  const firstGlyph = () => page.evaluate(async () => {
    await document.fonts.ready;
    for (let n = 0; n < 4; n++) await new Promise(requestAnimationFrame);
    const win = document.querySelector('.megulit-hook-reader');
    const {x, y} = win.querySelector('.sentence-text .char-token').getBoundingClientRect();
    return {x:Math.round(x), y:Math.round(y)};
  });
  const shot = async name => {
    if (!process.env.MEGULIT_LAYOUT_SHOTS) return;
    const {data} = await page.c.send('Page.captureScreenshot', {format:'png',
      clip:{x:CLIENT.x, y:CLIENT.y, width:CLIENT.w, height:CLIENT.h, scale:1}});
    require('node:fs').writeFileSync(require('node:path').join(process.env.MEGULIT_LAYOUT_SHOTS, name + '.png'), Buffer.from(data, 'base64'));
  };
  const shown = [];
  for (const [i, [jp, zh]] of LINES.entries()) {
    await page.evaluate(([hookSource, hookSequence]) => window.__megulitChinese.galStatus({hookActive:true, dialogVisible:true, hookSequence, hookSourceOrigin:'live', hookSource}), [jp, i + 1]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    const pending = await firstGlyph();
    if (i === 1) await shot('pending');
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
    shown[i].pending = pending;
    shown[i].ready = await firstGlyph();
    if (i === 1) await shot('ready');
  }
  t.diagnostic(JSON.stringify(shown));
  const [before, two, after] = shown;
  await t.test('calibrated overlay keeps the first glyph when the two-row translation arrives', () => {
    for (const measure of shown) assert.deepEqual(measure.ready, measure.pending);
  });
  await t.test('inline translation at the bottom keeps the first glyph and every translated row inside the client', async t => {
    t.after(() => page.evaluate(() => {
      const b=window.__megulitChinese;
      b.applyGalPreferences({translationInline:false,translationAutoShrink:true,translationAutoPlace:true}, {persist:false});
      b.galLayout({readerX:576,readerY:738,readerWidth:768,readerHeight:173,clientX:320,clientY:191,clientWidth:1280,clientHeight:720,workBottom:1032});
    }));
    const source = '次の駅で降りる。';
    const translation = '列车到了下一站以后就下车，一起去看清晨的海。'.repeat(4);
    await page.evaluate(source => {
      const b = window.__megulitChinese;
      b.applyGalPreferences({translationInline:true, translationAutoShrink:false,translationAutoPlace:true}, {persist:false});
      b.galLayout({readerX:576, readerY:850, readerWidth:460, readerHeight:60, clientX:320, clientY:191, clientWidth:1280, clientHeight:720, workBottom:1032});
      b.galStatus({hookActive:true, hookSequence:21, hookSource:source, hookSourceOrigin:'live'});
    }, source);
    const pending = await firstGlyph();
    await page.evaluate(([source, translation]) => window.__megulitChinese.deliverBackfill(source, translation, 'better', {source:'machine', target:'zh'}), [source, translation]);
    await page.waitForFunction(translation => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === translation, translation);
    const ready = await firstGlyph();
    const bounds = await page.evaluate(() => {
      const output = document.querySelector('.megulit-hook-reader .megulit-cn-output');
      const range = document.createRange(); range.selectNodeContents(output);
      const rect = range.getBoundingClientRect();
      return {top:rect.top, bottom:rect.bottom, inline:document.body.classList.contains('megulit-inline-translation')};
    });
    t.diagnostic(JSON.stringify({inline:bounds, pending, ready}));
    await shot('inline');
    assert.equal(bounds.inline, true);
    assert.deepEqual(ready,pending);
    assert.ok(bounds.top >= CLIENT.y && bounds.bottom <= BOTTOM, 'translated ink inside the game client '+JSON.stringify(bounds));
  });
  const jp = '青い空を見上げる。', zh = '抬头看向天空。';
  const tmpBox = {engine:'unity_tmp_adv_v1', x0:200, y0:640, x1:700, y1:700, sw:1280, sh:720, size:26};
  for (const [path, sequence] of [['Unity TMP band', 4], ['KiriKiri placed glyphs', 5]]) {
    await t.test(path + ' keeps the first glyph as the translation grows', async () => {
      const source = jp + (sequence === 5 ? '風だ。' : '');
      await page.evaluate(([path, sequence, jp, tmpBox]) => {
        const b = window.__megulitChinese;
        b.textPlaceMode({on:true});
        b.textPlaceAnchor(path === 'Unity TMP band');
        if (path === 'Unity TMP band') b.applyGalPreferences({sizeSource:'',autoGameStyle:true}, {persist:false});
        b.textPosition(path === 'Unity TMP band' ? tmpBox : {engine:tmpBox.engine, clear:true});
        b.galStatus({hookActive:true, dialogVisible:true, hookSource:jp, hookSequence:sequence});
        if (path === 'KiriKiri placed glyphs') b.textPlace({engine:'kirikiri', text:jp, client:[1280,720],
          rects:[...jp].map((_, i) => [200 + i * 30, 600, 30, 30])});
      }, [path, sequence, source, tmpBox]);
      await page.waitForFunction(([source, cls]) => window.__megulitChinese.current === source &&
        document.querySelector('.megulit-hook-reader.' + cls + ' .char-token'),
        [source, path === 'Unity TMP band' ? 'megulit-dialogue-band' : 'megulit-place-window']);
      const before = await firstGlyph();
      const positions = [], layouts = [];
      if (path === 'Unity TMP band') await shot('tmp-pending');
      for (const translation of [zh, zh.repeat(18)]) {
        await page.evaluate(([source, translation]) => window.__megulitChinese.deliverBackfill(source, translation, 'better',
          {source:'machine', target:'zh'}), [source, translation]);
        await page.waitForFunction(s => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === s, translation);
        positions.push(await firstGlyph());
        if (path === 'Unity TMP band') {
          layouts.push(await page.evaluate(() => {
            const win = document.querySelector('.megulit-dialogue-band'), cn = win.querySelector('.megulit-cn-output');
            const box = cn.getBoundingClientRect(), clip = getComputedStyle(win).overflowY === 'hidden' ? win.getBoundingClientRect().bottom : innerHeight;
            return {top:box.top, bottom:box.bottom, clip, height:box.height, line:parseFloat(getComputedStyle(cn).lineHeight),
              jpSize:parseFloat(getComputedStyle(win.querySelector('.char-token')).fontSize)};
          }));
        }
      }
      if (path === 'Unity TMP band') await shot('tmp-ready');
      t.diagnostic(JSON.stringify({path, before, positions}));
      for (const pos of positions) assert.deepEqual(pos, before, path + ' first glyph');
      if (path === 'Unity TMP band') assert.ok(before.y >= CLIENT.y + tmpBox.y0 && before.y < CLIENT.y + tmpBox.y1,
        'the pending source starts in the engine box even after a long translation ' + JSON.stringify(before));
      for (const layout of layouts) {
        assert.equal(layout.jpSize, tmpBox.size, 'the Japanese retains the engine-reported em');
        assert.ok(layout.top >= CLIENT.y && layout.bottom <= Math.min(BOTTOM, layout.clip) + 1 &&
          layout.height >= layout.line - 1, 'translation fits a readable row ' + JSON.stringify(layout));
      }
    });
  }
  await t.test('embedded Japanese keeps its first glyph when a translation arrives', async () => {
    const text = '汽車が走っている。';
    await page.evaluate(text => {
      const b = window.__megulitChinese;
      b.textPlaceAnchor(true);
      b.galStatus({hookActive:true, dialogVisible:true, hookSequence:6, hookSource:text});
      b.textPlace({visible:true, hiding:false, embedded:1, text});
    }, text);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.body.classList.contains('megulit-place-game-drawn'), text);
    const pending = await firstGlyph();
    await page.evaluate(text => window.__megulitChinese.deliverBackfill(text, '列车正在行驶。', 'better', {source:'machine',target:'zh'}), text);
    await page.waitForFunction(() => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === '列车正在行驶。');
    assert.deepEqual(await firstGlyph(), pending);
  });
  assert.equal(two.rows, 2, 'the translation keeps its two rows');
  assert.ok(two.cnBottom <= BOTTOM, 'the translation ends inside the game window ' + JSON.stringify(two));
  assert.equal(two.cut, false, 'nothing of the translation is cut off');
  assert.ok(two.cnTop >= two.jpBottom - 1 || two.cnBottom <= two.first, 'translation clears the Japanese');
  assert.ok(two.first >= CLIENT.y, 'the Japanese stays inside the client');
  assert.deepEqual([after.first, after.size], [before.first, before.size], 'the next line is back in its own place at its own size');
  assert.ok(before.cnBottom <= BOTTOM && after.cnBottom <= BOTTOM);
});
