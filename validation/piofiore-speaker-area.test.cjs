// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-05, ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-, Artemis IET）: 「字幕有遮挡，位置会乱飘」. The game's dialogue box is
   at the bottom of a 1280×720 canvas (text rows from y 549, 38 px apart; the name plate at 60..370 × 445..505). A three-row line
   leaves no room under its Japanese, so its translation goes above the Japanese (game-fit.js) and landed on the name plate and the
   box's top edge. The version diff now names the plate (placement.speakerArea, measured on the game at 1280×720): a translation
   that has to go above stays clear of it. Replayed with the game's resolved profile through the whole reader page; one- and
   two-row lines keep their translation under the Japanese. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const Profiles = require('../core/profiles/index.cjs');

const EXE = '7a33f61c0c102d4c1b934dd0867e5a61199032f29aa32cf8646e89d19c28fd51';
// Lines and lengths from the user's reader-host.log (12-05).
const lines = [
  ['違います。俺はロベルトです。', '不是。我叫罗伯特。'],
  ['期日まで、まだ間がありますが……。\nローマのクエストゥーラに出す定期報告書を、\n仕上げてしまおうかと。', '虽然距离定好的日子还有时间……但我还是想把递交给罗马警察局（Questura）的定期报告书先完成。'],
  ['ああ、ロッビィ。おまえは経歴からして、\nぴっかぴかのエリートじゃねえか。', '啊啊，罗比。从你的履历来看，你可是闪闪发光的精英啊。'],
  ['だが……。', '但是……'],
];
const PLATE = {left: 60, top: 445, right: 370, bottom: 505};

test('the profile of this build names the game\'s name plate', () => {
  const p = Profiles.profileFor({engine: 'artemis', exe: 'C:\\games\\Ricordo.exe', title: 'ピオフィオーレの晩鐘 -Ricordo-', exeSha256: EXE});
  assert.deepEqual(JSON.parse(JSON.stringify(p.placement.speakerArea)), {x: 60, y: 445, w: 310, h: 60, client: [1280, 720]});
});

test('a translation that has to go above its Japanese stays off the name plate', {skip: !findBrowser()}, async t => {
  const profile = Profiles.profileFor({engine: 'artemis', exe: 'C:\\games\\Ricordo.exe', title: 'ピオフィオーレの晩鐘 -Ricordo-', exeSha256: EXE});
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
  await page.evaluate(profile => {
    const b = window.__megulitChinese, data = JSON.parse(profile);
    window.MeguLitProfile = {data, get: (key, fallback) => { let v = data; for (const k of key.split('.')) { if (v == null || typeof v !== 'object') return fallback; v = v[k]; } return v ?? fallback; }};
    window.__megulitMode.set('translation');
    // The text box measured on the game (x 20 %, y 76 %, 60 % wide), the game filling a 1280×720 client.
    b.galLayout({readerX: 256, readerY: 547, readerWidth: 768, readerHeight: 171, clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 720});
    b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
    b.applyGalPreferences({japaneseSize: 34, translationSize: 30, autoScale: false, x: 20, y: 76, width: 60, typewriter: false, furigana: true}, {persist: false});
  }, JSON.stringify(profile));
  for (const [i, [jp, zh]] of lines.entries()) {
    await page.evaluate(([s, i]) => window.__megulitChinese.galStatus({hookActive: true, dialogVisible: true, hookSequence: 10 + i, hookSourceOrigin: 'live', hookSource: s}), [jp, i]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source: 'machine', target: 'zh'}), [jp, zh]);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
    const m = await page.evaluate(async () => {
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const w = document.querySelector('.megulit-hook-reader'), j = w.querySelector('.sentence-text').getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(w.querySelector('.megulit-cn-output')); const c = range.getBoundingClientRect();
      return {jpTop: j.top, jpBottom: j.bottom, cn: {left: c.left, top: c.top, right: c.right, bottom: c.bottom}};
    });
    t.diagnostic(JSON.stringify({i, ...m}));
    const rows = jp.split('\n').length;
    if (rows < 3) { assert.ok(m.cn.top >= m.jpBottom - 1, 'under its Japanese ' + JSON.stringify({i, m})); continue; }
    assert.ok(m.cn.bottom <= m.jpTop + 1, 'a three-row line\'s translation goes above ' + JSON.stringify({i, m}));
    const overlaps = m.cn.left < PLATE.right && m.cn.right > PLATE.left && m.cn.top < PLATE.bottom && m.cn.bottom > PLATE.top;
    assert.equal(overlaps, false, 'off the name plate ' + JSON.stringify({i, m}));
    assert.ok(m.cn.top >= 0, 'inside the client ' + JSON.stringify({i, m}));
  }
});
