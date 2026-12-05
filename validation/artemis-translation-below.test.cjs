// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 owner, live on ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-, Artemis IET）: the three-row line 「期日まで…」 had its translation
   moved above the Japanese, onto the portraits and the name plate (「译文怎么飞上面去了」). Artemis puts its message box at the bottom
   with the characters above it, so the engine diff sets placement.translationAbove false: the translation stays under its Japanese.
   Only with 译文超出窗口边缘自动缩小 on does it give way (owner: 「这都是开启自适应才会这样的」): smaller down to 55 % of the Japanese
   size, then tighter, then wider rows; with it off it keeps the user's size. Replayed with the game's resolved profile through the
   whole reader page, at the owner's settings and the live session's geometry. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const Profiles = require('../core/profiles/index.cjs');

const EXE = '7a33f61c0c102d4c1b934dd0867e5a61199032f29aa32cf8646e89d19c28fd51';
// The Chinese patch's own lines, with its own breaks, as the live session showed them.
const lines = [
  ['違います。俺はロベルトです。', '不是。我叫罗伯特。'],
  ['期日まで、まだ間がありますが……。\nローマのクエストゥーラに出す定期報告書を、\n仕上げてしまおうかと。', '虽然距离定好的日子还有时间……\n但我还是想把递交给罗马警察局（Questura）\n的定期报告书写完。'],
  ['ああ、ロッビィ。おまえは経歴からして、\nぴっかぴかのエリートじゃねえか。', '啊，罗比。从你的履历上看，\n你可是个光彩夺目的精英啊。'],
];

test('Artemis keeps the translation under its Japanese; other engines keep the kernel rule', () => {
  assert.equal(Profiles.profileFor({engine: 'artemis', exe: 'C:\\g\\Ricordo.exe', title: 'ピオフィオーレの晩鐘 -Ricordo-', exeSha256: EXE}).placement.translationAbove, false);
  assert.equal(Profiles.profileFor({engine: 'kirikiri', exe: 'C:\\g\\a.exe', title: 'x'}).placement.translationAbove, true);
});

for (const autoShrink of [true, false]) test('a three-row line keeps its translation under the Japanese (自适应 ' + (autoShrink ? 'on' : 'off') + ')', {skip: !findBrowser()}, async t => {
  const profile = Profiles.profileFor({engine: 'artemis', exe: 'C:\\g\\Ricordo.exe', title: 'ピオフィオーレの晩鐘 -Ricordo-', exeSha256: EXE});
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
  await page.evaluate(([profile, autoShrink]) => {
    const b = window.__megulitChinese, data = JSON.parse(profile);
    window.MeguLitProfile = {data, get: (key, fallback) => { let v = data; for (const k of key.split('.')) { if (v == null || typeof v !== 'object') return fallback; v = v[k]; } return v ?? fallback; }};
    window.__megulitMode.set('translation');
    /* the live session on DISPLAY2: a 1280×720 game at 150 %, read back in CSS px (client 853×480 at 112,93; reader box 277,459, 665 wide) */
    b.galLayout({readerX: 277, readerY: 459, readerWidth: 665, readerHeight: 114, clientX: 112, clientY: 93, clientWidth: 853, clientHeight: 480, workBottom: 720});
    b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
    b.applyGalPreferences({japaneseSize: 27.461, translationSize: 23.316, sizeSource: 'user', lineHeight: -1.243, autoScale: true, x: 20, y: 76, width: 60,
      typewriter: false, furigana: true, translationBlur: false, translationAutoShrink: autoShrink}, {persist: false});
  }, [JSON.stringify(profile), autoShrink]);
  for (const [i, [jp, zh]] of lines.entries()) {
    await page.evaluate(([s, i]) => window.__megulitChinese.galStatus({hookActive: true, dialogVisible: true, hookSequence: 10 + i, hookSourceOrigin: 'live', hookSource: s}), [jp, i]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source: 'machine', target: 'zh'}), [jp, zh]);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
    const m = await page.evaluate(async () => {
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const w = document.querySelector('.megulit-hook-reader'), jp = w.querySelector('.sentence-text'), cn = w.querySelector('.megulit-cn-output');
      const range = document.createRange(); range.selectNodeContents(cn); const c = range.getBoundingClientRect();
      return {jpBottom: jp.getBoundingClientRect().bottom, jpSize: parseFloat(getComputedStyle(jp).fontSize), cnTop: c.top, cnBottom: c.bottom, cnSize: parseFloat(getComputedStyle(cn).fontSize)};
    });
    t.diagnostic(JSON.stringify({i, ...m}));
    assert.ok(m.cnTop >= m.jpBottom - 1, 'under its Japanese ' + JSON.stringify({i, m}));
    if (autoShrink) assert.ok(m.cnSize >= m.jpSize * .55 - .05, 'never under 55 % of the Japanese ' + JSON.stringify({i, m}));
    else assert.ok(Math.abs(m.cnSize - 23.316 * 853 / 1280) < .1, 'the user\'s size, untouched ' + JSON.stringify({i, m}));
  }
});
