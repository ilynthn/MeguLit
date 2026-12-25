// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (cloud runs, every engine): a line the engine had placed whole was asked for 220 ms after it was shown, and of two rows that came
   92 ms apart the upper one was asked for only by the log, three seconds later. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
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
    window.__megulitTranslateRequest = value => { const m = JSON.parse(value); if (m.text && (m.id || m.type === 'translateGuard')) window.sent.push(m.text); if (m.id) window.standing = m.standing; };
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
    standing: () => page.evaluate(() => window.standing),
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
    assert.deepEqual(await r.standing(), [A], 'the upper one is still wanted');
    await r.wait(500); await r.place('e:2', C); await r.page([C]); await r.say(C);
    assert.deepEqual(await r.standing(), [], 'a new page: neither is');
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

/* the whole reader page, as the app sends it: every new line also refreshes the translation (hook-reader.js paint) */
test('the reader page asks for a placed line, and for two rows of a page, without the wait', { skip: !chromium && 'no playwright-core' }, async t => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1024, height: 576 } });
  await page.route('http://reader.test/**', route => { const asset = path.join(__dirname, '../web', new URL(route.request().url()).pathname); return fs.existsSync(asset) ? route.fulfill({ path: asset }) : route.fulfill({ status: 404 }); });
  await page.addInitScript(() => { let handler; window.asked = {};
    window.__TAURI_INTERNALS__ = { transformCallback(fn) { handler = fn; return 1; }, async invoke(cmd, args) {
      if (args?.event === 'reader-event') { const l = handler; window.readerEvent = m => l({ payload: m }); }
      const r = args?.request, m = r?.message;
      if (r?.action === 'home') return { preferences: { language: 'zh', themeMode: 'dark' }, games: [] };
      if (r?.action === 'reader_bootstrap') return { engines: [], native: {} };
      if (r?.action === 'reader_message') { if (m?.text && (!m.type || m.type === 'translateGuard')) window.asked[m.text] ??= performance.now(); return { replies: [] }; }
      return {}; } }; });
  await require('./helpers/edge-page-ready.cjs').openAppPage(page, 'reader', 'http://reader.test/reader/index.html');
  const waits = await page.evaluate(async () => {
    const b = window.__megulitChinese, send = window.readerEvent, wait = ms => new Promise(r => setTimeout(r, ms)), client = [1024, 576], said = {};
    window.__megulitMode.set('translation'); send({ bound: true });
    b.galLayout({ clientX: 0, clientY: 0, clientWidth: 1024, clientHeight: 576, readerX: 40, readerY: 400, readerWidth: 900, readerHeight: 150 });
    b.galStatus({ bound: true, interfaceMode: 'translation', dialogVisible: true, hookActive: true }); b.textPlaceMode({ on: true, game: '1' }); await wait(300);
    const row = ([id, text, x]) => ({ id: 'n2system:' + id, text, vertical: true, rects: [...text].map((c, i) => [x, 75 + i * 20, 20, 20]) });
    const say = rows => { const now = rows.at(-1); send({ type: 'textPlace', engine: 'n2system', client, ...row(now) });
      send({ type: 'textPlacePage', awake: true, armed: true, engineRows: true, own: 0, client, lines: rows.map(row) });
      said[now[1]] = performance.now(); send({ hookActive: true, hookSource: now[1], hookSequence: now[0], hookSourceOrigin: 'live', hookSourceEngine: 'nitroplus' }); };
    const A = [1, '今日は晴れです。', 545], B = [2, '駅まで走ろう。', 545], C = [3, '海が見える。', 516];
    say([A]); await wait(700); say([B]); await wait(90); say([B, C]); await wait(700);
    return Object.entries(said).map(([text, at]) => Math.round(window.asked[text] - at));
  });
  assert.equal(waits.length, 3);
  assert.ok(waits.every(ms => ms < 90), 'asked after ' + waits + ' ms');
});
