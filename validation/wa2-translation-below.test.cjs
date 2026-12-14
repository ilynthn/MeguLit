// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 owner, on the live #2307 session of WHITE ALBUM2（白色相簿2）: 「又到上面去了」. The three-row line 「空港に着いたときから、…」 at the
   reader's default sizes (Japanese 34 px, translation 30 px) left no row under its Japanese inside the 1280×720 client, so the translation was
   moved above it, onto the background over the message box. The same thing the owner turned down on ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）
   (「译文怎么飞上面去了」, artemis-translation-below.test.cjs), where only the Artemis engine diff set placement.translationAbove false. WA2's
   message box is at the bottom with the picture above it too: its game diff sets the key, and the translation stays under its Japanese
   (smaller with 译文超出窗口边缘自动缩小 on, down to 55 % of the Japanese size, and where not even that fits under three 34 px rows, the
   reader's smallest readable size scrolling there inside the game; the user's size with it off). Replayed with the game's resolved profile
   through the whole reader page, at the live session's geometry, at the live session's settings (the reader's defaults) and at the owner's
   own WHITE ALBUM2 style. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const Profiles = require('../core/profiles/index.cjs');

const EXE = 'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b';
const game = {engine: 'leaf', exe: 'C:\\g\\WA2.exe', title: 'WHITE ALBUM2', exeSha256: EXE};
const lines = [
  ['とうとう、降ってきた。', '终于，下起来了。'],
  ['空港に着いたときから、\nいつ泣き出すかもしれなかった空は、\nちょっとだけ意地を張り、その涙を冷たい風で凍らせた。',
    '从抵达机场的那一刻起，\n那片不知何时就会哭出来的天空，\n稍稍逞了下强，用冰冷的风把眼泪冻住了。'],
];

test('WHITE ALBUM2 keeps the translation under its Japanese', () => {
  assert.equal(Profiles.profileFor(game).placement.translationAbove, false);
});

// the live session's settings: the reader's defaults for a game without a saved style
const defaults = {japaneseSize: 34, translationSize: 30, sizeSource: 'user', lineHeight: null, gap: -2, autoScale: true, x: 22.03125, y: 72.96, width: 60, height: 24,
  typewriter: false, furigana: true, rubyScale: .55, rubyOffsetY: 3, translationBlur: false};
// the owner's own WHITE ALBUM2 style
const owner = {japaneseSize: 28, translationSize: 21, sizeSource: 'user', lineHeight: -1.25, lineHeightMode: 'offset', translationLineHeight: -.5, japaneseSpacingPx: -2, gap: -14,
  translationWidth: 75, autoScale: true, x: 22, y: 74.4, width: 78, height: 27, typewriter: false, furigana: true, rubyScale: .442, rubyOffsetY: 9, translationBlur: false};
const CLIENT_BOTTOM = 174 + 720;

for (const [name, style, autoShrink] of [['defaults', defaults, true], ['defaults', defaults, false], ['owner', owner, true]]) test('WHITE ALBUM2: a three-row line keeps its translation under the Japanese (' + name + ', 自适应 ' + (autoShrink ? 'on' : 'off') + ')', {skip: !findBrowser()}, async t => {
  const web = await startWeb({call() {}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport: {width: 1920, height: 1080}});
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
  await page.evaluate(([profile, prefs]) => {
    const b = window.__megulitChinese, data = JSON.parse(profile);
    window.MeguLitProfile = {data, get: (key, fallback) => { let v = data; for (const k of key.split('.')) { if (v == null || typeof v !== 'object') return fallback; v = v[k]; } return v ?? fallback; }};
    window.__megulitMode.set('translation');
    /* the live session: a windowed 1280×720 game at 303,174 on a 1920×1080 desktop, the reader's default box (x 22 %, y 73 %, 60 % wide) */
    b.galLayout({readerX: 585, readerY: 699, readerWidth: 768, readerHeight: 173, clientX: 303, clientY: 174, clientWidth: 1280, clientHeight: 720, workBottom: 1032});
    b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
    b.applyGalPreferences(prefs, {persist: false});
  }, [JSON.stringify(Profiles.profileFor(game)), {...style, translationAutoShrink: autoShrink}]);
  for (const [i, [jp, zh]] of lines.entries()) {
    await page.evaluate(([s, i]) => window.__megulitChinese.galStatus({hookActive: true, dialogVisible: true, hookSequence: 10 + i, hookSourceOrigin: 'live', hookSource: s}), [jp, i]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source: 'machine', target: 'zh'}), [jp, zh]);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
    const m = await page.evaluate(async () => {
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const w = document.querySelector('.megulit-hook-reader'), jp = w.querySelector('.sentence-text'), cn = w.querySelector('.megulit-cn-output');
      const range = document.createRange(); range.selectNodeContents(cn); const c = range.getBoundingClientRect();
      return {jpTop: jp.getBoundingClientRect().top, jpBottom: jp.getBoundingClientRect().bottom, jpSize: parseFloat(getComputedStyle(jp).fontSize),
        cnTop: c.top, cnBottom: c.bottom, boxBottom: cn.getBoundingClientRect().bottom, scrolls: cn.scrollHeight > cn.clientHeight + 1, cnSize: parseFloat(getComputedStyle(cn).fontSize)};
    });
    t.diagnostic(JSON.stringify({i, ...m}));
    assert.ok(m.cnTop >= m.jpBottom - 1, 'under its Japanese, not above it ' + JSON.stringify({i, m}));
    if (!autoShrink) { assert.ok(Math.abs(m.cnSize - style.translationSize) < .1, 'the user\'s size, untouched ' + JSON.stringify({i, m})); continue; }
    assert.ok(m.boxBottom <= CLIENT_BOTTOM + 1, 'inside the game ' + JSON.stringify({i, m}));
    /* 55 % of the Japanese at least; only where that does not fit either, the smallest readable size, scrolling (game-fit.js) */
    if (m.cnSize < m.jpSize * .55 - .05) assert.ok(m.cnSize >= 12 - .05 && m.scrolls && name === 'defaults' && i === 1, 'the smallest readable size, scrolling ' + JSON.stringify({i, m}));
  }
});
