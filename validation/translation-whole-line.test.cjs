// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (cloud runs, every engine): a line the engine had placed whole was asked for 220 ms after it was shown, and of two rows that came
   92 ms apart the upper one was asked for only by the log, three seconds later. */
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch {}

async function reader(t, browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  t.after(() => page.close());
  await page.route('http://megulit.test/', route => route.fulfill({ contentType: 'text/html', body:
    '<!doctype html><meta charset="utf-8"><main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div></div></main>' }));
  await page.goto('http://megulit.test/');
  await page.clock.install({ time: new Date('2026-12-25T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-25T00:01:00Z'));
  await page.evaluate(() => {
    window.sent = [];
    window.__megulitTranslateRequest = value => { const m = JSON.parse(value); if (m.text && (m.id || m.type === 'translateGuard')) window.sent.push(m.text); };
  });
  for (const f of ['inject.js', 'text-place.js']) await page.addScriptTag({ path: path.join(__dirname, '../web/reader/modules', f) });
  await page.evaluate(() => {
    const b = window.__megulitChinese;
    b.galPreferences = () => ({}); b.galLayoutInfo = () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720 });
    b.textPlaceMode({ on: true }); b.textPlaceAnchor(true);
    window.rects = (text, y) => [...text].map((c, i) => [200 + i * 30, y, 30, 30]);
  });
  return {
    say: text => page.evaluate(t => { document.querySelector('.sentence-text').replaceChildren(...[...t].map(c => Object.assign(document.createElement('span'), { className: 'char-token', textContent: c }))); }, text),
    place: (id, text, y = 500, typing = false) => page.evaluate(([id, text, y, typing]) => window.__megulitChinese.textPlace({ id, text, typing, client: [1280, 720], rects: window.rects(text, y) }), [id, text, y, typing]),
    page: rows => page.evaluate(rows => window.__megulitChinese.textPlacePage({ armed: true, awake: true, client: [1280, 720], lines: rows.map((text, i) => ({ id: 'e:' + i, text, rects: window.rects(text, 500 + i * 50) })) }), rows),
    wait: ms => page.clock.runFor(ms),
    asked: () => page.evaluate(() => window.sent.slice()),
  };
}

test('a line is asked for as soon as it is whole', { skip: !chromium && 'no playwright-core' }, async t => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  t.after(() => browser.close());
  const A = '今日は晴れです。', B = '駅まで走ろう。', C = '海が見える。';
  await t.test('placed by the engine, before or after its text: at once', async t => {
    const r = await reader(t, browser);
    await r.place('e:1', A); await r.say(A);
    assert.deepEqual(await r.asked(), [A]);
    await r.wait(500); await r.say(B); assert.deepEqual(await r.asked(), [A]);
    await r.place('e:2', B); assert.deepEqual(await r.asked(), [A, B]);
    await r.wait(400); assert.deepEqual(await r.asked(), [A, B], 'and once only');
  });
  await t.test('two rows of one page, 90 ms apart: both at once', async t => {
    const r = await reader(t, browser);
    await r.place('e:0', A); await r.page([A]); await r.say(A);
    await r.wait(90);
    await r.place('e:1', B); await r.page([A, B]); await r.say(B);
    assert.deepEqual(await r.asked(), [A, B]);
  });
  await t.test('an upper row that was never whole is asked for with the lower one', async t => {
    const r = await reader(t, browser);
    await r.page([A]); await r.say(A);
    await r.wait(90);
    await r.page([A, B]); await r.say(B);
    assert.deepEqual(await r.asked(), [A]);
    await r.wait(220); assert.deepEqual(await r.asked(), [A, B]);
  });
  await t.test('a line still being typed, or with no place, waits as before', async t => {
    const r = await reader(t, browser);
    await r.place('e:1', A.slice(0, 3), 500, true); await r.say(A.slice(0, 3));
    await r.wait(100); await r.say(A);
    await r.wait(219); assert.deepEqual(await r.asked(), []);
    await r.wait(1); assert.deepEqual(await r.asked(), [A]);
  });
  await t.test('a game whose placed line grows is given the wait back', async t => {
    const r = await reader(t, browser);
    for (let n = 1; n <= C.length; n++) { await r.place('e:1', C.slice(0, n)); await r.say(C.slice(0, n)); await r.wait(40); }
    await r.wait(220);
    assert.deepEqual(await r.asked(), [C.slice(0, 1), C]);
  });
  await t.test('nor is a piece of it that stood for a while, from the second line on', async t => {
    const r = await reader(t, browser);
    for (let n = 1; n <= A.length; n++) { await r.place('e:1', A.slice(0, n)); await r.wait(100); }
    await r.say(A); await r.wait(400);
    await r.place('e:2', B.slice(0, 1)); await r.say(B.slice(0, 1));
    assert.deepEqual(await r.asked(), [A]);
    await r.wait(219); assert.deepEqual(await r.asked(), [A]);
  });
  await t.test('lines skipped past are not asked for', async t => {
    const r = await reader(t, browser);
    for (const [i, text] of [A, B, C].entries()) { await r.place('e:' + i, text); await r.say(text); await r.wait(60); }
    await r.wait(220);
    assert.deepEqual(await r.asked(), [A, C]);
  });
});
