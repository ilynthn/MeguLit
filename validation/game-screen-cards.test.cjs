// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 (owner, two monitors): ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）on DISPLAY2, the left monitor (-2560,-509, 2560x1600 at 150 %),
   the primary DISPLAY1 (0,0, 1920x1080 at 100 %) on the right; MeguLit's 新游戏提示 card popped up in the middle of the primary, where
   the owner was watching a video. While bound the reading layer spans the whole desktop (-2560,-509 .. 1920,1090), so a card centred
   on the layer (left:50%) or kept at its bottom-right corner lands on or across the other monitor.
   Every card MeguLit shows over a game sits on the work area of the game's monitor (GalWindowBridge layout workX/Y/Width/Height ->
   gal.js gameScreen -> --megulit-screen-*): the 新游戏提示, the story-language warning, the bind result, the Alt+H hint, the 重置设置
   dialog and its undo bar. Replayed through the whole reader page in headless Edge at the owner's geometry.
   The layer's resize can come after the 600 ms hold (WebView2 rescaling to 150 %): the cards still end on the game's monitor. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');

/* the owner's desktop in physical px: the layer is the virtual screen minus one pixel at the bottom (GalWindowBridge Track) */
const DESK = {left: -2560, top: -509, right: 1920, bottom: 1090};
const SECOND = {left: -2560, top: -509, width: 2560, height: 1528}; /* DISPLAY2's work area (taskbar excluded) */
const GAME = {left: -2392, top: -369, width: 1280, height: 720};    /* Ricordo's client area on DISPLAY2 */
const DPR = 1.5;
const layout = () => {
  const x = v => v - DESK.left, y = v => v - DESK.top;
  return {clientX: x(GAME.left), clientY: y(GAME.top), clientWidth: GAME.width, clientHeight: GAME.height,
    readerX: x(GAME.left) + 100, readerY: y(GAME.top) + 500, readerWidth: 1080, readerHeight: 200,
    workX: x(SECOND.left), workY: y(SECOND.top), workWidth: SECOND.width, workHeight: SECOND.height, workBottom: y(SECOND.top + SECOND.height),
    surfaceWidth: DESK.right - DESK.left, surfaceHeight: DESK.bottom - DESK.top};
};
/* the work area of DISPLAY2 in CSS px of the layer */
const work = {left: (SECOND.left - DESK.left) / DPR, top: (SECOND.top - DESK.top) / DPR, right: (SECOND.left + SECOND.width - DESK.left) / DPR, bottom: (SECOND.top + SECOND.height - DESK.top) / DPR};
const CARDS = ['.megulit-first-run', '.megulit-language-warning', '.megulit-bind-hint', '.megulit-cover-hint', '.megulit-reset-dialog', '.megulit-reset-undo'];

async function readerPage(t) {
  const web = await startWeb({call() {}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport: {width: 1600, height: 900}});
  t.after(() => browser.close());
  const {page} = browser;
  await page.addInitScript(() => {
    localStorage.clear();
    window.__TAURI_INTERNALS__ = {transformCallback: () => 1, invoke: async (cmd, args) => {
      const r = args?.request || {};
      if (cmd === 'service' && r.action === 'home') return {preferences: {language: 'zh', themeMode: 'dark'}, games: []};
      if (cmd === 'service' && r.action === 'reader_bootstrap') return {engines: [], native: {}};
      return {replies: []};
    }};
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
  await page.waitForFunction(() => window.__megulitChinese?.gameStyleStatus && window.__megulitChinese.bindHotkeyResult && window.__megulitChinese.settingsResetUndone);
  /* the layer as WebView2 shows it: the desktop in CSS px at 150 % */
  const desk = () => page.c.send('Emulation.setDeviceMetricsOverride', {width: Math.round((DESK.right - DESK.left) / DPR), height: Math.round((DESK.bottom - DESK.top) / DPR), deviceScaleFactor: DPR, mobile: false});
  return {page, desk};
}
/* each card MeguLit shows over a game, the way the bridge and the service bring them */
const showCards = page => page.evaluate(async () => {
  const b = window.__megulitChinese;
  b.gameStyleStatus({gameStyleState: 'profile', gameStyleKey: 'ricordo', gameStyleGameName: 'ピオフィオーレの晩鐘 -Ricordo-', gameStyleIdentity: '84672|1'});
  for (const n of [1, 2, 3, 4]) b.onSourceText('This translated story line number ' + n + ' is written in English, not Japanese.');
  b.bindHotkeyResult({ok: true, message: '已绑定：ピオフィオーレの晩鐘 -Ricordo-'});
  b.galStatus({coverEnabled: true}); b.galStatus({coverEnabled: false});
  const dialog = document.createElement('dialog'); dialog.className = 'megulit-reset-dialog'; dialog.textContent = '重置设置'; document.body.append(dialog); dialog.showModal();
  b.settingsResetUndone();
  await new Promise(r => setTimeout(r, 300));
});
const rects = (page, cards) => page.evaluate(cards => Object.fromEntries(cards.map(s => {
  const e = document.querySelector(s); if (!e) return [s, null];
  const r = e.getBoundingClientRect(); return [s, {left: r.left, top: r.top, right: r.right, bottom: r.bottom}];
})), cards);
function onSecond(found) {
  for (const [card, r] of Object.entries(found)) {
    assert.ok(r, card + ' is shown');
    assert.ok(r.left >= work.left - 1 && r.right <= work.right + 1 && r.top >= work.top - 1 && r.bottom <= work.bottom + 1,
      card + ' sits on the game\'s monitor ' + JSON.stringify(work) + ', not across the desktop: ' + JSON.stringify(r));
  }
}

test('cards over a game on the left monitor (negative coordinates, 150 %) stay on that monitor', {skip: !findBrowser()}, async t => {
  const {page, desk} = await readerPage(t);
  await desk();
  await page.evaluate(l => { const b = window.__megulitChinese; b.galStatus({bound: true, interfaceMode: 'translation'}); b.galLayout(l); }, layout());
  assert.deepEqual(await page.evaluate(() => [devicePixelRatio, !!window.__megulitChinese.gameScreen()]), [DPR, true]);
  await showCards(page);
  onSecond(await rects(page, CARDS));
  /* centred cards are centred on the game's monitor */
  const centre = (work.left + work.right) / 2, found = await rects(page, ['.megulit-first-run', '.megulit-language-warning', '.megulit-cover-hint']);
  for (const [card, r] of Object.entries(found)) assert.ok(Math.abs((r.left + r.right) / 2 - centre) < 2, card + ' centred on DISPLAY2 (' + centre + '): ' + JSON.stringify(r));
});

test('while the layer is being resized (layout and surface do not match yet) the cards keep the last work area', {skip: !findBrowser()}, async t => {
  const {page, desk} = await readerPage(t);
  await desk();
  await page.evaluate(l => { const b = window.__megulitChinese; b.galStatus({bound: true, interfaceMode: 'translation'}); b.galLayout(l); }, layout());
  assert.ok(await page.evaluate(() => !!window.__megulitChinese.gameScreen()), 'the work area of the game\'s monitor is known');
  /* a new layout for a larger surface (the layer about to be resized, WebView2 still at the old size): past the 600 ms hold the
     layer is laid out again while the sizes still differ */
  await page.evaluate(l => window.__megulitChinese.galLayout(l), {...layout(), surfaceWidth: layout().surfaceWidth + 600});
  await new Promise(r => setTimeout(r, 900));
  assert.equal(await page.evaluate(() => window.__megulitChinese.gameScreen()), null, 'the surface does not match its layout yet');
  assert.ok(Math.abs(parseFloat(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--megulit-screen-cx'))) - (work.left + work.right) / 2) < 1,
    'the last work area stays');
  await showCards(page);
  onSecond(await rects(page, ['.megulit-first-run', '.megulit-language-warning', '.megulit-cover-hint']));
});

test('the layer reaching the desktop size only after the 600 ms hold still puts the cards on the game\'s monitor', {skip: !findBrowser()}, async t => {
  const {page, desk} = await readerPage(t);
  /* bound: the layout for the desktop-wide layer arrives while the WebView still has its old size */
  await page.evaluate(l => { const b = window.__megulitChinese; b.galStatus({bound: true, interfaceMode: 'translation'}); b.galLayout(l); }, layout());
  await new Promise(r => setTimeout(r, 900));
  await desk();
  await page.waitForFunction(dpr => devicePixelRatio === dpr && !document.body.classList.contains('megulit-surface-pending'), DPR);
  await new Promise(r => setTimeout(r, 200));
  await showCards(page);
  onSecond(await rects(page, ['.megulit-first-run', '.megulit-language-warning', '.megulit-cover-hint']));
});
