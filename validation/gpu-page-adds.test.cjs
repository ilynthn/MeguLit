// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A game that draws its whole page again on every frame, each new sentence at its end (native/gpuhide/GlyphPageAdds.h; the matching itself
   is tested by native/gpuhide/selftest/redraw.cpp): the GPU layer tells which sentences stand on one page, and the reader draws all of
   them on their own places, in a game whose profile says nothing about rows. */
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { OverlayPlacement } = require('../core/overlay-placement.cjs');
const { parseChars, formatChars } = require('../core/text-paths.cjs');

const row = (line, y, text, extra = '') => 'ToMe_CHARS engine=gpu line=' + line + ' hidden=1 sw=800 sh=600 vx=0 vy=0 vw=800 vh=600 n=' + text.length +
  ' rects=' + [...text].map((c, i) => [100 + i * 30, y, 30, 30].join()).join(';') + ' em=28.0' + extra + ' text=' + text;

test('the record says which page a sentence stands on', () => {
  const r = parseChars(row(2, 100, 'それは。', ' page=3 old=1'));
  assert.equal(r.page, 3); assert.equal(r.old, true); assert.equal(r.text, 'それは。');
  assert.equal(parseChars(row(2, 100, 'それは。', ' page=3')).old, undefined);
  assert.equal(parseChars(row(2, 100, 'それは。', ' page=3').replace('engine=gpu', 'engine=krkr')).page, undefined, 'only the GPU layer says so');
  assert.deepEqual(parseChars(formatChars(r)), r);
  const dim = parseChars(row(2, 100, 'それは。', ' page=3 old=1 solid=41')); assert.equal(dim.solid, 41); assert.equal(dim.text, 'それは。'); assert.deepEqual(parseChars(formatChars(dim)), dim);
});

const reader = () => {
  const sent = [], placement = new OverlayPlacement({ send: m => sent.push(m) });
  placement.on = true; placement.hiding = true; placement.client = [800, 600];
  return { sent, placement, say: (...a) => placement.hook(parseChars(row(...a))), page: () => sent.filter(m => m.type === 'textPlacePage').at(-1) };
};
test('every sentence of the page keeps its place, only the newest is the line, a new page drops them', () => {
  const { sent, say, page } = reader();
  say(1, 100, 'それは。'); assert.equal(page(), undefined, 'one sentence alone is no page');
  say(1, 100, 'それは。', ' page=1 old=1'); say(2, 140, '心臓を。', ' page=1');
  assert.deepEqual(page().lines.map(l => l.text), ['それは。', '心臓を。']); assert.equal(page().ownRows, true);
  assert.deepEqual(page().lines[1].rects[0], [100, 140, 30, 30]);
  assert.equal(sent.filter(m => m.type === 'textPlace' && m.rects).at(-1).text, '心臓を。');
  const lines = sent.filter(m => m.type === 'textPlace').length; say(1, 100, 'それは。', ' page=1 old=1');
  assert.equal(sent.filter(m => m.type === 'textPlace').length, lines, 'the sentence above never becomes the line again');
  // the second part of a sentence goes on in the same row; it stays on the page
  say(3, 140, '躱す。', ' page=1'); assert.equal(page().lines.length, 3);
  say(4, 100, '次の頁', ' page=2'); assert.deepEqual(page().lines.map(l => l.text), ['次の頁']);
  say(5, 300, '台詞だけ'); assert.equal(page().lines === null || page().lines.length === 0, true, 'a line without a page ends it');
});

test('while the GPU layer tells the page, the next sentence is not announced without places first', () => {
  const { sent, placement, say, page } = reader(), dots = (seq, text) => placement.glyph({ seq, text, dots: {} });
  placement.gpuHiding = Date.now(); placement.gpuPaged = false;
  say(1, 100, 'それは。', ' page=1 old=1'); say(2, 140, '心臓を。', ' page=1'); sent.length = 0;
  dots(3, '躱す。'); assert.deepEqual(sent, [], 'the sentences above stay as they are'); say(3, 180, '躱す。', ' page=1');
  assert.deepEqual(page().lines.map(l => l.id), ['gpu:1', 'gpu:2', 'gpu:3']);
  say(4, 300, '台詞だけ'); sent.length = 0; placement.current = null; dots(5, '次の台詞');
  assert.equal(sent.some(m => m.type === 'textPlace' && m.fallback), true, 'no page: as before');
});

/* Fate/stay night, 2027-01-01: the second sentence of a page stood for 0.45 s in the row of the first, then went to its own */
test('the second sentence of a page is never drawn where the first one stands; one the GPU layer says nothing of still comes', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e6 });
  const { sent, placement, say, page } = reader(); placement.profile = { hide: { gpuPageAdds: true } };
  const dots = (seq, text) => placement.glyph({ seq, text, dots: {} }), moved = () => sent.filter(m => m.type === 'textPlace' && m.fallback).map(m => m.text);
  say(1, 100, 'それは。'); t.mock.timers.tick(3000); sent.length = 0;
  dots(2, '　心臓を。'); t.mock.timers.tick(100); assert.deepEqual(moved(), [], 'its place is on the way');
  say(1, 100, 'それは。', ' page=1 old=1'); say(2, 140, '心臓を。', ' page=1'); t.mock.timers.tick(2000);
  assert.deepEqual(moved(), []); assert.deepEqual(page().lines.map(l => [l.text, l.rects[0][1]]), [['それは。', 100], ['心臓を。', 140]]);
  say(3, 300, '台詞だけ'); t.mock.timers.tick(3000); sent.length = 0;
  dots(4, '隠れたままの台詞'); dots(4, '隠れたままの台詞'); t.mock.timers.tick(700); assert.deepEqual(moved(), ['隠れたままの台詞'], 'the game draws nothing: the reader does');
  /* and the layer may have stopped telling for good: each sentence came 0.6 s late */
  dots(5, '次の台詞'); assert.deepEqual(moved(), ['隠れたままの台詞', '次の台詞'], 'one wait for nothing is enough'); t.mock.timers.tick(2000); assert.equal(moved().length, 2);
  say(6, 300, '位置のある台詞'); dots(7, 'また待つ台詞'); assert.equal(moved().length, 2, 'it tells places again: waited for again');
  placement.stop(); t.mock.timers.tick(2000); assert.equal(moved().length, 2);
});

test('the skip key ends the page: its sentences do not come back over the game\'s own text when the key is let go', () => {
  const { say, page, placement } = reader();
  say(1, 100, 'それは。', ' page=1 old=1'); say(2, 140, '心臓を。', ' page=1');
  const host = Object.create(require('../core/gal-native.cjs').GalNative.prototype); Object.assign(host, { placement, hooks: { pageOver: false }, state: {}, send() {} });
  host.visualEvent({ type: 'readerInput', skipHeld: true });
  assert.deepEqual([page().armed, page().lines], [true, []]);
  say(7, 100, '止まった頁。', ' page=2'); assert.deepEqual(page().lines.map(l => l.text), ['止まった頁。']);
});

test('a wait mark that changes on the last sentence does not take the page away; the GPU layer saying the text is gone does', () => {
  const { Immersion } = require('../core/immersion.cjs');
  const run = paged => {
    const { say, placement } = reader(); let now = 1000; const im = new Immersion(() => {}, () => now);
    im.configure({ immersion: true, dialogDetection: 'marker' }); im.enginePage = () => placement.enginePage();
    const wait = ms => { for (let i = 0; i < ms; i += 100) { now += 100; im.tick(); } };
    say(1, 100, 'それは。', paged ? ' page=1 old=1' : ''); im.source('それは。', 'gpu', 'hook'); wait(2000); im.marker(true); wait(1000);
    im.input(); im.marker(false); say(2, 140, '心臓を。', paged ? ' page=1' : ''); im.source('心臓を。', 'gpu', 'hook'); wait(400); im.marker(true); wait(300); im.marker(false); wait(5000);
    return { im, wait };
  };
  const a = run(true); assert.equal(a.im.visible, true, 'the page still stands in the game');
  a.im.evidence(false, 'engine'); a.wait(1000); assert.equal(a.im.visible, false, 'the game cleared it');
  assert.equal(run(false).im.visible, false, 'a line without a page: as before');
});

let chromium; try { ({ chromium } = require('./helpers/playwright.cjs')); } catch {}
/* Fate/stay night（命运之夜）: what has been read is drawn at 41 %, the newest sentence whole. The reader's copies stood in full white beside it */
test('a sentence the game dims once it is read is dimmed by the reader, told again with the same places', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.setContent('<meta charset="utf-8"><main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">' + [...'心臓を。'].map(c => '<span class="char-token">' + c + '</span>').join('') + '</div></div></main>');
    await page.evaluate(() => { window.__megulitChinese = {}; });
    for (const name of ['text-place', 'text-position']) await page.addScriptTag({ path: path.join(__dirname, '../web/reader/modules/' + name + '.js') });
    const { say, page: told } = reader(); say(1, 100, 'それは。', ' page=1 old=1'); say(2, 140, '心臓を。', ' page=1');
    const draw = m => page.evaluate(async m => { const b = window.__megulitChinese; b.textPlaceMode({ on: true }); b.textPlacePage(m); await new Promise(r => setTimeout(r, 400)); const at = q => getComputedStyle(document.querySelector(q)).opacity; return [at('.megulit-old-line'), at('.sentence-text:not(.megulit-old-line)')]; }, m);
    assert.deepEqual(await draw(told()), ['1', '1']); say(1, 100, 'それは。', ' page=1 old=1 solid=41');
    assert.deepEqual(await draw(told()), ['0.41', '1']);
  } finally { await browser.close(); }
});

test('the reader draws the sentences above on their places and keeps the translation off them', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.setContent('<meta charset="utf-8"><style>.sentence-window{position:fixed;width:800px;height:600px}.char-token{position:absolute}</style><main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">' +
      [...'心臓を。'].map(c => '<span class="char-token">' + c + '</span>').join('') + '</div><div class="megulit-cn-row">心脏</div></div></main>');
    await page.evaluate(() => { window.__megulitChinese = {}; });
    await page.addScriptTag({ path: path.join(__dirname, '../web/reader/modules/text-place.js') });
    const { say, page: told } = reader(); say(1, 100, 'それは。', ' page=1 old=1'); say(2, 140, '心臓を。', ' page=1');
    const seen = await page.evaluate(async m => {
      const b = window.__megulitChinese; b.textPlaceMode({ on: true }); const before = b.textPlaceEngineRowsActive(); b.textPlacePage(m);
      await new Promise(r => setTimeout(r, 500));
      const box = n => { const r = n.getBoundingClientRect(); return [r.left, r.top].map(Math.round); };
      return { before, rows: b.textPlaceEngineRowsActive(), old: [...document.querySelectorAll('.megulit-old-line .char-token')].map(n => n.textContent + box(n)), now: [...document.querySelectorAll('.sentence-text:not(.megulit-old-line) .char-token')].map(n => n.textContent + box(n)) };
    }, told());
    assert.equal(seen.before, false); assert.equal(seen.rows, true);
    /* the middle of the letters, not of the font's line, is in the middle of the game's cell: both rows by the same pixel or two */
    const y = Number(seen.old[0].split(',')[1]); assert.ok(Math.abs(y - 100) <= 2, String(seen.old));
    assert.deepEqual(seen.old, ['そ100,' + y, 'れ130,' + y, 'は160,' + y, '。190,' + y]);
    assert.deepEqual(seen.now, ['心100,' + (y + 40), '臓130,' + (y + 40), 'を160,' + (y + 40), '。190,' + (y + 40)]);
  } finally { await browser.close(); }
});

/* Fate/stay night at every page turn (recorded 2026-12-25): the layer reported the new sentence, undrawn on the game's page, and 13 ms later its text window was
   back; the reader drew the sentence 170-230 ms after that, while the game's wait mark already stood behind it */
test('at a page turn the sentence the GPU layer keeps undrawn brings the reader back at once; in a game whose profile does not add pages it waits as before', () => {
  const { HookNative } = require('../core/hook-native.cjs'), { Immersion } = require('../core/immersion.cjs'), Profiles = require('../core/profiles/index.cjs');
  for (const [adds, at] of [[true, 0], [false, 200]]) {
    let now = 5000; const shown = [], order = [];
    const input = { engine: 'nobody-knows', exe: 'D:/g/Game.exe' }, h = Object.create(HookNative.prototype);
    Object.assign(h, { state: {}, target: { pid: 7 }, gamePid: () => 7, now: () => now, serial: 1, lastSource: '', emit(m) { if (m.type === 'hookPageLine') im.lineDrawn(); else if (m.type === 'hookCharRects') order.push('page'); }, send() {}, trace() {}, notify() {}, drawLog() {}, layoutGlyph() {},
      deliverSource(t) { this.lastSource = t; im.source(t, 'mbtowc'); } });
    h.setProfile(Profiles.profileFor({ ...input, user: { hide: { gpuPageAdds: adds } } }), input, '7:1');
    assert.equal(h.profile.hide.gpuPageAdds, adds); assert.equal(h.profile.source.drawnOnly, true);
    const im = new Immersion(m => { if (typeof m.dialogVisible === 'boolean') { shown.push([now, m.dialogVisible]); order.push('shown'); } }, () => now);
    im.configure({ immersion: true, dialogDetection: 'hook' });
    im.engine(true, 'gpu'); h.charRects(row(7, 300, '前の頁の文。', ' page=2')); assert.equal(h.undrawn('前の頁の文。', 'live', {}), false); h.deliverSource('前の頁の文。'); now += 3000; im.engine(false, 'gpu'); now += 700; im.tick();
    assert.equal(im.visible, false, 'the page turned'); shown.length = order.length = 0; const start = now;
    assert.equal(h.undrawn('次の頁の文。', 'live', {}), true, 'held until the game draws it');
    im.engine(true, 'gpu'); h.charRects(row(8, 100, '次の頁の文。', ' page=3'));
    for (; now < start + 1500; now += 100) im.tick();
    assert.deepEqual(shown.map(([t, v]) => [t - start, v]), [[at, true]], 'gpuPageAdds=' + adds);
    assert.deepEqual(order, ['page', 'shown'], 'the new page is there before the reader shows: the old one does not flash');
  }
});

/* Fate/stay night, 2027-01-02: a white flash behind the page ended, the picture probe took it for a closed text window ("text window hidden: box 92%,
   picture 0%") 0.2 s after the GPU layer had the new sentence on the page, and the page stood empty until the next click */
test('the picture does not take a sentence away that the GPU layer says stands on the page; once the layer says it left, it does', () => {
  const { HookNative } = require('../core/hook-native.cjs'), { GalNative } = require('../core/gal-native.cjs'), Profiles = require('../core/profiles/index.cjs');
  const flash = { type: 'dialogScene', visible: false, box: true, reason: 'text window hidden: box 92%, picture 0%' };
  const game = adds => {
    const input = { engine: 'nobody-knows', exe: 'D:/g/Game.exe' }, h = Object.create(HookNative.prototype);
    Object.assign(h, { state: {}, target: { pid: 7 }, gamePid: () => 7, now: () => 5000, serial: 1, lastSource: '', emit() {}, send() {}, trace() {}, notify() {}, drawLog() {}, layoutGlyph() {}, deliverSource(t) { this.lastSource = t; } });
    h.setProfile(Profiles.profileFor({ ...input, user: { hide: { gpuPageAdds: adds } } }), input, '7:1');
    const host = Object.assign(Object.create(GalNative.prototype), { hooks: h });
    return { h, stays: (m = flash) => host.staleScene(m) };
  };
  const a = game(true); assert.equal(a.stays(), false, 'nothing on the page yet: the picture is asked');
  a.h.charRects(row(6, 366, '稲妻は、', ' page=2')); a.h.deliverSource('稲妻は、');
  assert.equal(a.stays(), true, 'the sentence is on the page');
  assert.equal(a.stays({ ...flash, box: undefined, reason: 'scene changed 90%' }), false, 'a menu over the scene still takes the reader away');
  a.h.charRects('ToMe_CHARS engine=gpu line=6 hidden=1 sw=800 sh=600 vx=0 vy=0 vw=800 vh=600 n=0 rects= text=');
  assert.equal(a.stays(), false, 'the player closed the text window: the layer said the sentence left');
  const b = game(false); b.h.charRects(row(6, 366, '稲妻は、')); b.h.deliverSource('稲妻は、');
  assert.equal(b.stays(), false, 'a game whose profile does not add pages: as before');
});
