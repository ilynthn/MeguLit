// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 owner: 「给译文加个滚轮可以上下滚不就行了 不使用自适应的话 这全游戏通用吧」. With 译文超出窗口边缘自动缩小 off a translation
   that does not fit keeps the user's size, stays under its Japanese (never above it) and scrolls there with the wheel; the wheel over
   it is MeguLit's, never the game's; a new line starts at the top. Any engine: the reader's own box with no game profile. Whole
   reader page in headless Edge, a real (CDP) wheel. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');

const long = ['期日まで、まだ間がありますが……。\nローマのクエストゥーラに出す定期報告書を、\n仕上げてしまおうかと。',
  '虽然距离定好的日子还有时间……\n但我还是想把递交给罗马警察局（Questura）\n的定期报告书写完。例によって，需要身为直属上司的您签字，请稍后过目。'];

test('自适应 off: a long translation scrolls under its Japanese at the user\'s size, and the wheel over it is MeguLit\'s', {skip: !findBrowser()}, async t => {
  const web = await startWeb({call() {}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport: {width: 1280, height: 720}});
  t.after(() => browser.close());
  const {page} = browser;
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {transformCallback: () => 1, invoke: async (cmd, args) => {
      const r = args?.request || {};
      if (cmd === 'service' && r.action === 'home') return {preferences: {language: 'zh', themeMode: 'dark'}, games: []};
      if (cmd === 'service' && r.action === 'reader_bootstrap') return {engines: [], native: {}};
      return {replies: []};
    }};
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
  await page.evaluate(() => {
    const b = window.__megulitChinese;
    window.__megulitMode.set('translation');
    b.galLayout({readerX: 256, readerY: 420, readerWidth: 768, readerHeight: 171, clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 720});
    b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
    b.applyGalPreferences({japaneseSize: 30, translationSize: 28, sizeSource: 'user', autoScale: false, x: 20, y: 75, width: 60, typewriter: false,
      furigana: false, translationBlur: false, translationAutoShrink: false,translationAutoPlace:true, gap: 0}, {persist: false});
    window.__asked = [];
    const send = window.__megulitTranslateRequest;
    window.__megulitTranslateRequest = raw => { try { const m = JSON.parse(raw); if (m.type === 'galWheelDecision') window.__asked.push(m); } catch {} return send?.(raw); };
  });
  const show = async ([jp, zh], i) => {
    await page.evaluate(([s, i]) => window.__megulitChinese.galStatus({hookActive: true, dialogVisible: true, hookSequence: 50 + i, hookSourceOrigin: 'live', hookSource: s}), [jp, i]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source: 'machine', target: 'zh'}), [jp, zh]);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
    return page.evaluate(async () => {
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
      const w = document.querySelector('.megulit-hook-reader'), jp = w.querySelector('.sentence-text').getBoundingClientRect(), cn = w.querySelector('.megulit-cn-output'), c = cn.getBoundingClientRect();
      return {jpTop: jp.top, jpBottom: jp.bottom, top: c.top, bottom: c.bottom, left: c.left, right: c.right, size: parseFloat(getComputedStyle(cn).fontSize),
        scroll: cn.scrollHeight - cn.clientHeight, scrollTop: cn.scrollTop, more: cn.hasAttribute('data-more'), fadeTop: cn.hasAttribute('data-fade-top'), bar: cn.offsetWidth - cn.clientWidth};
    });
  };
  const m = await show(long, 0);
  t.diagnostic(JSON.stringify(m));
  assert.ok(m.top >= m.jpBottom - 1, 'under its Japanese, never above ' + JSON.stringify(m));
  assert.ok(Math.abs(m.size - 28) < .05, 'the user\'s size ' + JSON.stringify(m));
  assert.ok(m.bottom <= 720 + .5, 'inside the game picture ' + JSON.stringify(m));
  assert.ok(m.scroll > 10, 'the rest scrolls ' + JSON.stringify(m));
  assert.equal(m.more, true, 'its bottom edge fades: there is more');
  assert.equal(m.bar, 0, 'no scroll bar');
  assert.equal(m.fadeTop, false, 'at the top its top edge does not fade');
  // The wheel over the translation belongs to MeguLit (the bridge asks; panel = not the game's).
  const x = Math.round((m.left + m.right) / 2), y = Math.round((m.top + m.bottom) / 2);
  await page.evaluate(([x, y]) => window.__megulitResolveWheel('w1', x, y), [x, y]);
  assert.deepEqual(await page.evaluate(() => window.__asked.map(a => a.panel)), [true], 'not the game\'s wheel');
  // A real wheel scrolls it.
  await page.c.send('Input.dispatchMouseEvent', {type: 'mouseWheel', x, y, deltaX: 0, deltaY: 120});
  await page.waitForFunction(() => document.querySelector('.megulit-hook-reader .megulit-cn-output').scrollTop > 0);
  // Scrolled to the end: the top edge fades, the bottom edge no longer does.
  await page.c.send('Input.dispatchMouseEvent', {type: 'mouseWheel', x, y, deltaX: 0, deltaY: 2000});
  await page.waitForFunction(() => { const n = document.querySelector('.megulit-hook-reader .megulit-cn-output'); return n.hasAttribute('data-fade-top') && !n.hasAttribute('data-more'); });
  // The next line starts at the top.
  const next = await show(['だが……。', '但是……'], 1);
  assert.equal(next.scrollTop, 0);
  await show(long, 2);
  assert.equal(await page.evaluate(() => document.querySelector('.megulit-hook-reader .megulit-cn-output').scrollTop), 0, 'a new long line starts at the top');
});
