// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-11-30 (owner: 「还有很大位置的时候译文就全部缩小了」; a group member: the translation runs past the dialogue box): a placed line's
   translation keeps the user's size while it fits, shrinks only as far as needed when it does not, never runs past the client's
   bottom, and with Alt+T 「译文放不下时自动缩小」 off keeps the user's size and is cut inside the client instead.
   Runs the real reader page in headless Edge with the host messages faked. */
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { findBrowser, launch } = require('../services/cardinal/cdp.cjs');

const executable = findBrowser();
const BOTTOM = 720;

test('a placed translation shrinks only when it does not fit, and Alt+T can turn that off', { skip: !executable }, async t => {
  const browser = await launch({ executable, viewport: { width: 1280, height: BOTTOM } });
  t.after(() => browser.close());
  const { page } = browser;
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      invoke: async (command, args) => {
        const action = args?.request?.action;
        if (command === 'service' && action === 'home') return { preferences: { language: 'zh', themeMode: 'dark' }, games: [] };
        if (command === 'service' && action === 'ui_state') return {};
        if (command === 'service' && action === 'reader_bootstrap') return { engines: [], native: {} };
        return { replies: [] };
      }
    };
  });
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
  page.route(async url => {
    const { origin, pathname } = new URL(url);
    if (origin !== 'https://reader.test') return 'abort';
    const file = path.join(__dirname, '../web', pathname);
    try { return { body: await fs.readFile(file), headers: { 'content-type': mime[path.extname(file)] || 'application/octet-stream' } }; }
    catch (error) { if (error.code !== 'ENOENT') throw error; return { status: 404 }; }
  });
  await openAppPage(page, 'reader', 'https://reader.test/reader/index.html');
  const prefs = autoShrink => page.evaluate(autoShrink => window.__megulitChinese.applyGalPreferences({ japaneseSize: 40, translationSize: 24,
    sizeSource: 'user', autoScale: false, translationWidth: 100, chineseFont: 'notoSansSC', chineseSpacingPx: 0, display: 'bilingual',
    paddingX: 0, paddingY: 0, typewriter: false, furigana: false, translationAutoShrink: autoShrink,translationAutoPlace:true }, { persist: false }), autoShrink);
  await page.evaluate(() => {
    const b = window.__megulitChinese;
    window.__megulitMode.set('translation');
    b.galLayout({ readerX: 100, readerY: 500, readerWidth: 1080, readerHeight: 220, clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 720 });
    b.galStatus({ bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation' });
  });
  await prefs(true);
  await page.evaluate(() => window.__megulitChinese.textPlaceMode({ on: true }));
  const output = '.megulit-hook-reader .megulit-cn-output';
  let sequence = 0;
  async function measure(jp, zh, y) {
    sequence++;
    await page.evaluate(({ jp, sequence, y }) => {
      const b = window.__megulitChinese;
      b.galStatus({ hookActive: true, dialogVisible: true, hookSequence: sequence, hookSourceOrigin: 'live', hookSource: jp });
      b.textPlace({ text: jp, client: [1280, 720], nativeCells: [...jp].map(() => true), rects: [...jp].map((_, i) => [100 + i * 40, y, 40, 40]) });
    }, { jp, sequence, y });
    await page.waitForFunction(jp => window.__megulitChinese.current === jp && document.querySelector('.megulit-place-window .char-token'), jp);
    await page.evaluate(({ jp, zh }) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', { source: 'machine', target: 'zh' }), { jp, zh });
    await page.waitForFunction(({ output, zh }) => document.querySelector(output)?.textContent === zh, { output, zh });
    return page.evaluate(async output => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const cn = document.querySelector(output), row = cn.closest('.megulit-cn-row'), range = document.createRange();
      range.selectNodeContents(cn);
      const rect = row.getBoundingClientRect(), ink = range.getBoundingClientRect();
      const css = getComputedStyle(row);
      // the text past the row's box is drawn only when the row does not clip it
      const clips = css.overflowY !== 'visible';
      const result = { size: parseFloat(getComputedStyle(cn).fontSize), bottom: rect.bottom, inkBottom: clips ? rect.bottom : ink.bottom };
      // the height the translation needs at the user's 24 px, nothing reserved
      const oldRow = row.style.cssText, oldCn = cn.style.cssText;
      row.style.setProperty('font-size', '24px', 'important'); row.style.setProperty('line-height', '1.25', 'important'); row.style.setProperty('max-height', 'none', 'important');
      cn.style.setProperty('min-height', '0px', 'important'); cn.style.setProperty('max-height', 'none', 'important'); cn.style.setProperty('font-size', '24px', 'important');
      result.fullBottom = row.getBoundingClientRect().bottom;
      row.style.cssText = oldRow; cn.style.cssText = oldCn;
      return result;
    }, output);
  }
  const long = '今天出门散步顺路回家好'.repeat(8);
  // glyph ink may hang a few px under its line box (descenders); more than that is text drawn past the client
  const inside = m => assert.ok(m.bottom <= BOTTOM + .5 && m.inkBottom <= BOTTOM + 4, JSON.stringify(m));

  /* the kernel keeps 1.5 rows free above the client's bottom for a game's own buttons (placement.translationButtonRows): there a
     two-row translation is made smaller when .8 of its size shows all of it (2026-12-23); what is longer keeps its size and scrolls */
  const reserved = await measure('今日は晴れ', long, 570), little = await measure('明日も晴れ', long, 562);
  // a game whose diff says nothing sits under its text box gets the whole height
  const reserveLines = lines => page.evaluate(lines => { const p = window.MeguLitProfile || {}, get = p.get; window.MeguLitProfile = { ...p, get: (key, fallback) => key === 'placement.translationButtonRows' ? lines : get ? get.call(p, key, fallback) : fallback }; }, lines);
  await reserveLines(0);
  const fit = await measure('今日は晴れた', long, 590);
  const tight = await measure('明日は雨だ', long, 625);
  const after = await measure('天気を見た', '天晴了', 590);
  const control = await measure('窓を開けた', '天气不错', 450);
  await prefs(false);
  const off = await measure('雨が止んだ', long, 625);
  t.diagnostic(JSON.stringify({ reserved, fit, tight, after, control, off }));

  await t.test('the button reserve shrinks a two-row translation by at most 20 %, or leaves its size alone', () => {
    assert.ok(little.size < 24 && little.size >= Math.ceil(24 * .8), JSON.stringify(little));
    inside(little);
    assert.equal(reserved.size, 24, JSON.stringify(reserved));
    assert.ok(reserved.bottom <= BOTTOM - 1.5 * 40 + .5, JSON.stringify(reserved));
    inside(reserved);
  });
  await t.test('two rows that fit keep the configured size', () => {
    assert.ok(fit.fullBottom <= BOTTOM, JSON.stringify(fit));
    assert.equal(fit.size, 24);
    inside(fit);
  });
  await t.test('a translation that really overflows shrinks and stays inside the client', () => {
    assert.ok(tight.fullBottom > BOTTOM && tight.size < 24, JSON.stringify(tight));
    inside(tight);
  });
  await t.test('the next short line is back at the configured size', () => {
    assert.equal(after.size, 24, JSON.stringify(after));
    inside(after);
  });
  await t.test('a short line high on the screen was already fine', () => {
    assert.equal(control.size, 24, JSON.stringify(control));
    inside(control);
  });
  await t.test('with auto shrink off the size stays and the overflow is cut inside the client', () => {
    assert.ok(off.fullBottom > BOTTOM, JSON.stringify(off));
    assert.equal(off.size, 24);
    inside(off);
  });
});
