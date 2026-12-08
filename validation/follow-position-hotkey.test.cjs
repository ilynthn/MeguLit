// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-05: 「这种情况能不能默认我上次放的位置呀，我好像没有找到修改位置，然后可以搞个快捷键恢复跟随原位置」. Dragging the subtitles
   (Alt+T 校准 → 拖动文本框) already keeps the place with the game; what was missing is a key back to the game's own text place. The
   hotkey set gets 回到原文位置 (Alt+B by default since 2026-12-06, Alt+R before, changeable in the 热键 panel, held only while the bound game is in front); the bridge
   sends followHotkey and the reader does what the calibration buttons do. Replayed through the whole reader page in headless Edge. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const H = require('../web/hotkeys.js');

test('回到原文位置 is a hotkey like the others, in three languages, held while the game is in front', () => {
  assert.equal(H.clean({}).follow, 'Alt+B');
  assert.equal(H.SCOPE.follow, 'game');
  assert.deepEqual(['zh', 'en', 'ja'].map(l => H.actionName('follow', l)), ['回到原文位置', 'Back to the game text position', '元の文字位置に戻す']);
  const spec = H.nativeSpec({});
  assert.deepEqual([spec.followMods, spec.followKey, spec.followMouse], [1, 0x42, 0]);
  assert.equal(H.clean({follow: 'Alt+T'}).follow, 'Alt+B', 'a key another action keeps is refused');
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'core', 'gal-native.cjs'), 'utf8'), /message\.type === 'followHotkey'/, 'the bridge event reaches the page');
});

test('after a drag the follow key puts the line back on the game text and keeps that with the game', {skip: !findBrowser()}, async t => {
  const web = await startWeb({call() {}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport: {width: 1600, height: 1000}});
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
  /* 2026-12-08 (CI, only on a busy runner: back on the game's text at y 570, the first placement at 571). The line was put on the
     game's glyph boxes inside the 0.3 s entrance of switching to translation (megulit-box-in scales the box), measured scaled,
     and stayed off by that much. The page's animations play at a quarter speed so every run places the line inside it. */
  await page.c.send('Animation.enable');
  await page.c.send('Animation.setPlaybackRate', {playbackRate: 0.25});
  const text = '違います。俺はロベルトです。';
  await page.evaluate(text => {
    const b = window.__megulitChinese;
    window.__megulitMode.set('translation');
    b.galLayout({readerX: 300, readerY: 700, readerWidth: 900, readerHeight: 200, clientX: 100, clientY: 50, clientWidth: 1280, clientHeight: 720});
    b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
    b.applyGalPreferences({japaneseSize: 30, translationSize: 26, autoScale: false, typewriter: false, furigana: false, anchorDX: 0, anchorDY: 0}, {persist: false});
    window.__saved = []; b.saveGameProfileFromMenu = p => window.__saved.push({dx: p.anchorDX, dy: p.anchorDY});
    window.__resync = []; b.gameStyleResync = part => window.__resync.push(part);
    b.galStatus({hookActive: true, dialogVisible: true, hookSequence: 1, hookSourceOrigin: 'live', hookSource: text});
  }, text);
  await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), text);
  const first = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {
    const t = document.querySelector('.megulit-hook-reader .sentence-text .char-token').getBoundingClientRect(); r([Math.round(t.left), Math.round(t.top)]); }))));

  // The reader's own box (no engine places): the key measures the game's text place again, like 同步位置.
  await page.evaluate(() => window.__megulitChinese.galStatus({type: 'followHotkey'}));
  assert.deepEqual(await page.evaluate(() => window.__resync), ['position']);

  // On the game's places (glyph boxes, game client px 280,520 = page 380,570).
  const n = [...text].length;
  await page.evaluate(([text, n]) => { const b = window.__megulitChinese; b.textPlaceMode({on: true}); b.textPlaceAnchor(true);
    const rects = []; for (let i = 0; i < n; i++) rects.push([280 + i * 30, 520, 30, 30]); b.textPlace({text, client: [1280, 720], rects}); }, [text, n]);
  const home = await first();
  assert.deepEqual(home, [380, 570], 'the first character sits on the game\'s first glyph box');
  assert.equal(await page.evaluate(() => window.__megulitChinese.textPlaceAnchorActive()), true);
  // The user's drag: an offset from the game's place (client %), kept with the game.
  await page.evaluate(() => window.__megulitChinese.applyGalPreferences({anchorDX: -12, anchorDY: -30}, {persist: false}));
  const dragged = await first();
  assert.ok(Math.abs(dragged[0] - home[0]) > 100 && Math.abs(dragged[1] - home[1]) > 100, 'the drag moved it ' + JSON.stringify({home, dragged}));
  // The next line stays where it was put.
  await page.evaluate(([text, n]) => { const b = window.__megulitChinese; const rects = []; for (let i = 0; i < n; i++) rects.push([280 + i * 30, 520, 30, 30]); b.textPlace({text, client: [1280, 720], rects}); }, [text, n]);
  assert.deepEqual(await first(), dragged, 'a dragged place stays');
  // 回到原文位置.
  await page.evaluate(() => window.__megulitChinese.galStatus({type: 'followHotkey'}));
  assert.deepEqual(await first(), home, 'back on the game\'s own text');
  assert.deepEqual(await page.evaluate(() => window.__saved), [{dx: 0, dy: 0}], 'kept with the game');
  assert.deepEqual(await page.evaluate(() => [window.__megulitChinese.galPreferences().anchorDX, window.__megulitChinese.galPreferences().anchorDY]), [0, 0]);
});
