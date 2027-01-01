// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A page of columns (ToMe_CHARS dir=v, textPlacePage lines with vertical: true): every character stands in the cell the engine
   reported, readings stand right of their words, the translation goes left of the line in columns of its own. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch {}

const W = 1024, H = 576, SIZE = 20, PITCH = 29;
/* columns from x 575 leftwards, the first cell at y 55: the body text of a 1024x576 canvas with 20 px glyphs and 29 px column pitch */
const column = (text, col) => [...text].map((c, i) => [575 - col * PITCH - SIZE, 55 + i * SIZE, SIZE, SIZE]);
/* !? shares one cell of the column: the engine draws the pair side by side, upright */
const pair = rects => { const [x, y, w, h] = rects.at(-2); return [...rects.slice(0, -2), [x, y, w / 2, h], [x + w / 2, y, w / 2, h]]; };
const LINES = [
  { id: 'n2system:1', text: '彼は破壊を求めたわけではない。', col: 0 },
  { id: 'n2system:2', text: 'そこまで幼稚ではなかった。', col: 1 },
  { id: 'n2system:3', text: 'あくまでもそれは――消極的選択だったのだ!?', col: 2, pair: true },
].map(l => ({ id: l.id, text: l.text, vertical: true, rects: l.pair ? pair(column(l.text, l.col)) : column(l.text, l.col) }));
const TOKENS = {
  'あくまでもそれは――消極的選択だったのだ!?': [['あくまでも', '', '副詞'], ['それ', '', '代名詞'], ['は', '', '助詞'], ['――', '', '補助記号'],
    ['消極', 'しょうきょく', '名詞'], ['的', 'てき', '接尾辞'], ['選択', 'せんたく', '名詞'], ['だっ', '', '助動詞'], ['た', '', '助動詞'], ['の', '', '助詞'], ['だ', '', '助動詞'], ['!?', '', '補助記号']],
};

async function open(browser) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.route('http://reader.test/', route => route.fulfill({ contentType: 'text/html',
    body: `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}.sentence-window{position:fixed}.char-token{display:inline-block}</style>
      <main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row"><div class="megulit-cn-output" data-state="ready"></div></div></div></main>` }));
  await page.goto('http://reader.test/');
  await page.evaluate(tokens => {
    localStorage.setItem('megulit-gal-settings', JSON.stringify({ furigana: true, rubyScale: .5, japaneseFont: 'originalMincho', japaneseSize: 24, japaneseSpacingPx: 0 }));
    window.__megulitChinese = {
      setTranslationVisible() {},
      localLookup: (method, args) => { window.lastLookup = { method, ...args }; },
      localTokenize: async text => (tokens[text] || [[text, '', '名詞']]).map(([surface, reading, pos]) => ({ surface, reading, pos, source: 'SudachiDict Full' }))
    };
  }, TOKENS);
  for (const mod of ['furigana', 'ruby-layout', 'game-style', 'gal', 'text-place', 'selection']) await page.addScriptTag({ path: path.join(__dirname, '../web/reader/modules', mod + '.js') });
  await page.evaluate(({ W, H }) => {
    const b = window.__megulitChinese;
    b.galStatus({ layout: { clientX: 0, clientY: 0, clientWidth: W, clientHeight: H, readerX: 100, readerY: 400, readerWidth: 800, readerHeight: 150, surfaceWidth: W, surfaceHeight: H } });
    b.textPlaceMode({ on: true });
  }, { W, H });
  return page;
}
async function show(page, lines, translation) {
  return page.evaluate(async ({ lines, translation }) => {
    const b = window.__megulitChinese, sentence = document.querySelector('.sentence-text'), cur = lines[lines.length - 1];
    sentence.replaceChildren(...[...cur.text].map((c, i) => { const t = document.createElement('span'); t.className = 'char-token'; t.dataset.index = i; t.textContent = c; return t; }));
    document.querySelector('.megulit-cn-output').textContent = translation;
    b.textPlacePage({ awake: true, armed: true, engineRows: true, client: [1024, 576], lines });
    await b.prepareRuby(sentence);
    for (let i = 0; i < 30; i++) await new Promise(r => requestAnimationFrame(r));
    const rect = n => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
    const row = document.querySelector('.megulit-cn-row');
    return {
      vertical: sentence.classList.contains('megulit-vertical'),
      tokens: [...sentence.querySelectorAll('.char-token')].map(t => ({ text: t.textContent, rect: rect(t), mode: getComputedStyle(t).writingMode,
        hit: (() => { const r = t.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === t; })() })),
      readings: [...sentence.querySelectorAll('.megulit-ruby-base[data-megulit-reading]')].map(x => { const s = getComputedStyle(x, '::before');
        return { reading: x.dataset.megulitReading, base: rect(x), left: parseFloat(s.left), size: parseFloat(s.fontSize), mode: s.writingMode }; }),
      row: { rect: rect(row), vertical: row.classList.contains('megulit-vertical-row'), mode: getComputedStyle(row).writingMode, pitch: parseFloat(getComputedStyle(row).lineHeight), scroll: row.dataset.vscroll !== undefined,
        fits: row.scrollWidth <= row.clientWidth + 1, visible: row.checkVisibility({ visibilityProperty: true }) },
      old: [...document.querySelectorAll('.megulit-old-line')].map(o => ({ vertical: o.classList.contains('megulit-vertical') || !!o.querySelector('.megulit-vertical'),
        tokens: [...o.querySelectorAll('.char-token')].map(t => rect(t)) })),
    };
  }, { lines, translation });
}

test('a page of columns: characters in their cells, readings right of the words, translation in columns left of the line', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await open(browser), cur = LINES[2];
    const got = await show(page, LINES, '说到底，那不过是——消极的选择罢了。');
    assert.equal(got.vertical, true);
    assert.equal(got.tokens.length, cur.rects.length);
    got.tokens.forEach((t, i) => {
      const [x, y, w, h] = cur.rects[i];
      /* the acceptance bound is 2 px per character; the cell itself is met to the sub-pixel */
      assert.ok(Math.abs(t.rect[0] - x) <= .5 && Math.abs(t.rect[1] - y) <= .5 && Math.abs(t.rect[2] - w) <= .5 && Math.abs(t.rect[3] - h) <= .5, t.text + ' ' + JSON.stringify(t.rect) + ' for ' + JSON.stringify(cur.rects[i]));
      assert.equal(t.hit, true, 'a click in the cell of ' + t.text + ' reaches its character');
    });
    /* full-width characters are set top to bottom; the two half cells of !? stay upright, side by side down the column */
    assert.equal(got.tokens[0].mode, 'vertical-rl');
    assert.deepEqual(got.tokens.slice(-2).map(t => t.mode), ['horizontal-tb', 'horizontal-tb']);
    assert.deepEqual(got.readings.map(r => r.reading), ['しょうきょく', 'てき', 'せんたく']);
    for (const r of got.readings) {
      assert.equal(r.mode, 'vertical-rl');
      assert.ok(r.left >= r.base[2] - .1, r.reading + ' stands right of its word: ' + r.left + ' ' + JSON.stringify(r));
      /* the column on its right ends at y 315: the first two words have it beside them, the third stands below its end */
      if (r.base[1] < 315) assert.ok(r.left + r.size <= r.base[2] + (PITCH - SIZE) + .5, r.reading + ' stays inside the gap to the next column: ' + JSON.stringify(r));
    }
    /* the earlier lines of the page keep their own columns */
    assert.equal(got.old.length, 2);
    got.old.forEach((o, n) => { assert.equal(o.vertical, true); o.tokens.forEach((r, i) => assert.ok(Math.abs(r[0] - LINES[n].rects[i][0]) <= .5 && Math.abs(r[1] - LINES[n].rects[i][1]) <= .5, JSON.stringify(r))); });
    /* translation: columns of its own, left of the line's column, starting at the top of the page's columns, inside the game */
    const left = Math.min(...cur.rects.map(r => r[0]));
    assert.equal(got.row.vertical, true);
    assert.equal(got.row.mode, 'vertical-rl');
    assert.ok(got.row.visible && got.row.rect[0] + got.row.rect[2] <= left + .5 && got.row.rect[0] >= 0, JSON.stringify(got.row));
    assert.ok(Math.abs(got.row.rect[1] - 55) <= 1 && got.row.rect[1] + got.row.rect[3] <= H, JSON.stringify(got.row));
    assert.equal(got.row.scroll, false);
  } finally { await browser.close(); }
});

test('every column has readings of one size, the first one too, though nothing stands on its right', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await open(browser), text = '選択を消極は選択だったのだがそこに選択があった。';
    /* one line over two columns: the same word in the first and in the second */
    const rects = [...text].map((c, i) => column(text.slice(0, 13), i < 13 ? 0 : 1)[i % 13]);
    await page.evaluate(text => { const old = window.__megulitChinese.localTokenize; window.__megulitChinese.localTokenize = async t => t !== text ? old(t) : [['選択', 'せんたく'], ['を', ''], ['消極', 'しょうきょく'], ['は', ''], ['選択', 'せんたく'], ['だったのだがそこに', ''], ['選択', 'せんたく'], ['があった。', '']].map(([surface, reading]) => ({ surface, reading, pos: '名詞', source: 'SudachiDict Full' })); }, text);
    const got = await show(page, [{ id: 'n2system:9', text, vertical: true, rects }], '');
    assert.equal(got.readings.length, 4);
    assert.ok(new Set(got.readings.map(r => Math.round(r.base[0]))).size === 2, 'both columns have readings: ' + JSON.stringify(got.readings));
    assert.deepEqual([...new Set(got.readings.map(r => r.size))].length, 1, JSON.stringify(got.readings.map(r => [r.reading, r.size])));
  } finally { await browser.close(); }
});

test('a translation longer than the room left of the columns shows what fits and scrolls for the rest', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await open(browser);
    const shift = n => LINES.map(l => ({ ...l, rects: l.rects.map(r => [r[0] - n * PITCH, r[1], r[2], r[3]]) }));
    const far = shift(12);
    const got = await show(page, far, '长'.repeat(400));
    assert.equal(got.row.vertical, true);
    assert.equal(got.row.scroll, true);
    assert.ok(Math.abs(got.row.rect[2] / got.row.pitch - Math.round(got.row.rect[2] / got.row.pitch)) < .02, 'whole columns, none cut down the middle: ' + JSON.stringify(got.row));
    assert.ok(got.row.rect[0] >= 0 && got.row.rect[0] + got.row.rect[2] <= Math.min(...far[2].rects.map(r => r[0])) + .5, JSON.stringify(got.row));
    /* the wheel itself is interaction.js's, for every translation that scrolls (validation/page-translation-fit.test.cjs, columns) */
    const rest = await page.evaluate(() => { const row = document.querySelector('.megulit-cn-row'); row.scrollLeft = -1e6; const r = row.getBoundingClientRect(), out = row.querySelector('.megulit-cn-output') || row, range = document.createRange(); range.selectNodeContents(out);
      const last = [...range.getClientRects()].at(-1); return [row.scrollLeft, last.left - r.left]; });
    assert.ok(rest[0] < 0 && rest[1] >= -1, 'its last column comes into view ' + JSON.stringify(rest));
    /* the page has reached the left edge of the game: the translation stands right of the page's first column */
    const edge = shift(17), beside = await show(page, edge, '说到底，那不过是消极的选择罢了。');
    assert.ok(beside.row.visible && beside.row.rect[0] >= Math.max(...edge[0].rects.map(r => r[0] + r[2])) && beside.row.rect[0] + beside.row.rect[2] <= W, JSON.stringify(beside.row));
  } finally { await browser.close(); }
});

test('a page of rows is laid out as before', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await open(browser);
    const text = 'あくまでも', rects = [...text].map((c, i) => [200 + i * 24, 420, 24, 24]);
    const got = await show(page, [{ id: 'krkr:1', text, rects }], '说到底');
    assert.equal(got.vertical, false);
    assert.equal(got.tokens[0].mode, 'horizontal-tb');
    assert.equal(got.row.vertical, false);
    assert.ok(got.row.rect[1] >= 444, JSON.stringify(got.row));
  } finally { await browser.close(); }
});

test('a choice of columns: each option gets its translation as a column close on its left, inside the game, the option itself uncovered', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await open(browser);
    await page.addScriptTag({ path: path.join(__dirname, '../web/reader/modules/art-text.js') });
    const boxes = await page.evaluate(async () => {
      document.body.classList.add('megulit-ui-translation');
      const b = window.__megulitChinese, option = (id, x, text, translation) => b.artText({ type: 'artText', id, visible: true, source: 'engine', role: 'choice', text, translation, sw: 1024, sh: 576,
        rows: [{ text, x, y: 90, w: 20, h: [...text].length * 20, vertical: true }] });
      option('ui:choice:b5:1', 580, '自分は善を行う', '我行善'); option('ui:choice:b6:2', 480, '自分は悪を行う', '我去做一件非常非常长的坏事而且还要一直说到画面的下面去为止这样才能看出换列以后是不是还在画面里面');
      for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r));
      return [...document.querySelectorAll('.megulit-art-cn')].map(n => { const r = n.getBoundingClientRect(); return { mode: getComputedStyle(n).writingMode, text: n.textContent, x: r.left, y: r.top, right: r.right, bottom: r.bottom }; });
    });
    assert.equal(boxes.length, 2);
    for (const [i, x] of [[0, 580], [1, 480]]) {
      assert.equal(boxes[i].mode, 'vertical-rl');
      assert.ok(boxes[i].right <= x && boxes[i].right > x - 8, 'close on the left of its option: ' + JSON.stringify(boxes[i]));
      assert.ok(Math.abs(boxes[i].y - 90) < 1 && boxes[i].bottom <= 576, 'from the same height, inside the game: ' + JSON.stringify(boxes[i]));
    }
  } finally { await browser.close(); }
});

/* the whole reader page: its own ruby passes, and the regions it paints in (the Windows region of the overlay clips the rest) */
async function reader(browser) {
  const fs = require('node:fs'), root = path.join(__dirname, '..');
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.route('http://reader.test/**', route => { const asset = path.join(root, 'web', new URL(route.request().url()).pathname); return fs.existsSync(asset) ? route.fulfill({ path: asset }) : route.fulfill({ status: 404 }); });
  await page.addInitScript(() => {
    let handler; window.sentMessages = [];
    window.__TAURI_INTERNALS__ = { transformCallback(fn) { handler = fn; return 1; }, async invoke(cmd, args) {
      if (args?.event === 'reader-event') { const l = handler; window.readerEvent = m => l({ payload: m }); }
      const q = args?.request;
      if (q?.action === 'reader_message') window.sentMessages.push(q);
      switch (q?.action) { case 'home': return { preferences: { language: 'zh', themeMode: 'dark' }, games: [] }; case 'reader_bootstrap': return { engines: [], native: {} }; case 'reader_message': return { replies: [] }; default: return {}; }
    } };
  });
  await require('./helpers/edge-page-ready.cjs').openAppPage(page, 'reader', 'http://reader.test/reader/index.html');
  await page.evaluate(() => {
    const b = window.__megulitChinese, words = [['破壊', 'ハカイ'], ['求', 'モト'], ['幼稚', 'ヨウチ'], ['消極的', 'ショウキョクテキ'], ['選択', 'センタク']];
    b.localTokenize = async text => { await new Promise(r => setTimeout(r, 60)); const out = []; for (let i = 0; i < text.length;) { const w = words.find(([x]) => text.startsWith(x, i)); if (w) { out.push({ surface: w[0], reading: w[1], pos: '名詞', source: 'SudachiDict Full' }); i += w[0].length; } else out.push({ surface: text[i], reading: '', pos: '助詞', source: 'SudachiDict Full' }), i++; } return out; };
    window.__megulitMode.set('translation');
  });
  return page;
}
async function paragraphs(page, oldLineRuby) {
  return page.evaluate(async ({ LINES, W, H, oldLineRuby }) => {
    const b = window.__megulitChinese, send = window.readerEvent, wait = ms => new Promise(r => setTimeout(r, ms));
    send({ bound: true }); send({ gameProfile: { engine: 'nitroplus', gameKey: 'x', page: { engineRows: true, oldLineRuby } } });
    b.galLayout({ clientX: 0, clientY: 0, clientWidth: W, clientHeight: H, readerX: 200, readerY: 400, readerWidth: 700, readerHeight: 150 });
    b.galStatus?.({ bound: true, interfaceMode: 'translation', dialogVisible: true, hookActive: true });
    b.applyGalPreferences({ furigana: true, japaneseSize: 20, rubyScale: .5, typewriterSpeed: 0 }, { persist: false });
    b.textPlaceMode({ on: true, game: '1' });
    /* the engine lays out one paragraph after the other within a moment: the first two leave the reader before their readings come */
    LINES.forEach((l, i) => {
      send({ hookActive: true, hookSource: l.text, hookSequence: i + 1, hookSourceOrigin: 'live', hookSourceEngine: 'n2system', hookSourceLine: i + 1, hookSourceRuby: i ? [] : [['破壊', 'こわし']] });
      b.textPlacePage({ awake: true, armed: true, engineRows: true, client: [W, H], lines: LINES.slice(0, i + 1) });
    });
    await wait(1500);
    const sentence = n => [...n.querySelectorAll('.megulit-ruby-base')].map(x => { const r = x.getBoundingClientRect(), s = getComputedStyle(x, '::before');
      return { word: x.textContent, reading: x.dataset.megulitReading, right: r.right + parseFloat(s.left) - r.width + parseFloat(s.fontSize), left: r.left, top: r.top, bottom: r.bottom }; });
    const last = [...window.sentMessages].reverse().map(q => { try { return JSON.parse(q.message ?? q.raw ?? q.payload ?? 'null') || q; } catch { return q; } }).find(m => JSON.stringify(m).includes('galHitRegions'));
    const regions = (function find(o) { if (Array.isArray(o?.regions)) return o.regions; if (typeof o === 'string') { try { return find(JSON.parse(o)); } catch { return null; } } if (o && typeof o === 'object') for (const v of Object.values(o)) { const r = find(v); if (r) return r; } return null; })(last);
    return { current: sentence(document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)')), old: [...document.querySelectorAll('.megulit-old-line')].map(n => ({ text: n.textContent, bases: sentence(n) })), regions };
  }, { LINES, W, H, oldLineRuby });
}

/* 2026-12-23 (装甲悪鬼村正 live): the first of two paragraphs that come within one step had no readings, though it has kanji */
test('page.oldLineRuby: a paragraph that left the reader before its readings came gets them on its place, the game\'s own first', { skip: !chromium, timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await reader(browser), on = await paragraphs(page, true);
    const words = text => on.old.find(o => o.text === text)?.bases.map(x => [x.word, x.reading]);
    assert.deepEqual(words(LINES[0].text), [['破壊', 'こわし'], ['求', 'もと']], JSON.stringify(on.old));
    assert.deepEqual(words(LINES[1].text), [['幼稚', 'ようち']]);
    assert.deepEqual(on.current.map(x => x.word), ['消極的', '選択']);
    await page.close();
    const other = await reader(browser), off = await paragraphs(other, false);
    assert.equal(off.old.flatMap(o => o.bases).length, 0, 'off: as before ' + JSON.stringify(off.old));
  } finally { await browser.close(); }
});

/* 2026-12-23 (live): the readings right of the first column were cut off after 12 px */
test('the readings right of the rightmost column are inside what the overlay paints', { skip: !chromium, timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await reader(browser), got = await paragraphs(page, true);
    assert.ok(got.regions?.length, 'regions were sent');
    const all = [...got.old.flatMap(o => o.bases), ...got.current];
    assert.ok(all.length >= 5);
    for (const b of all) {
      const y = (b.top + b.bottom) / 2;
      assert.ok(got.regions.some(r => r.x <= b.left && r.x + r.width >= b.right && r.y <= y && r.y + r.height >= y), b.reading + ' reaches x ' + b.right + ': ' + JSON.stringify(got.regions));
    }
  } finally { await browser.close(); }
});

/* 2026-12-23 (live): with the answers for two paragraphs in one moment, the readings of the reader's own line took the first
   paragraph's away again before they were kept, and it stayed without */
test('page.oldLineRuby: the readings of an earlier paragraph stay when those of the reader\'s line come in the same moment', { skip: !chromium, timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await reader(browser);
    await page.evaluate(last => {
      const b = window.__megulitChinese, now = b.localTokenize, held = [];
      b.localTokenize = text => new Promise(done => held.push([text, done]));
      setTimeout(async () => { const out = []; for (const [text, done] of held) out.push([text, done, await now(text)]); out.sort((x, y) => (x[0] === last) - (y[0] === last)); for (const [, done, tokens] of out) done(tokens); b.localTokenize = now; }, 400);
    }, LINES[2].text);
    const got = await paragraphs(page, true);
    assert.deepEqual(got.old.map(o => o.bases.map(x => x.word)), [['破壊', '求'], ['幼稚']], JSON.stringify(got.old));
    assert.deepEqual(got.current.map(x => x.word), ['消極的', '選択']);
  } finally { await browser.close(); }
});

/* 2026-12-23 (装甲悪鬼村正 live): the first paragraph lost its readings when its line was put back on the page; the words were still
   bases, but what they read had been left behind by the copy */
test('page.oldLineRuby: an earlier paragraph put back on the page still has its readings', { skip: !chromium, timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await reader(browser); await paragraphs(page, true);
    const got = await page.evaluate(async ({ LINES, W, H }) => {
      const b = window.__megulitChinese, put = () => b.textPlacePage({ awake: true, armed: true, engineRows: true, client: [W, H], lines: LINES });
      for (let i = 0; i < 2; i++) { for (const n of document.querySelectorAll('.megulit-old-line')) n.remove(); put(); await new Promise(r => setTimeout(r, 300)); }
      return [...document.querySelectorAll('.megulit-old-line')].map(n => [...n.querySelectorAll('.megulit-ruby-base')].map(x => [x.textContent, x.dataset.megulitReading]));
    }, { LINES, W, H });
    assert.deepEqual(got, [[['破壊', 'こわし'], ['求', 'もと']], [['幼稚', 'ようち']]]);
  } finally { await browser.close(); }
});

/* 2026-12-23 (live, Alt+H off and on): the lines are placed again one after the other, then their page comes; the first line was
   drawn a second time from its placement, in the glyphs of a horizontal line over the column */
test('page.pageVerdict: a line of the page is not drawn a second time from its placement', { skip: !chromium, timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const again = async pageVerdict => {
      const page = await reader(browser); await paragraphs(page, true);
      const n = await page.evaluate(async ({ LINES, W, H, pageVerdict }) => {
        const b = window.__megulitChinese;
        window.readerEvent({ gameProfile: { engine: 'nitroplus', gameKey: 'x', page: { engineRows: true, oldLineRuby: true, pageVerdict } } });
        b.textPlacePage({ elsewhere: true });
        for (const l of LINES) b.textPlace({ id: l.id, text: l.text, rects: l.rects, client: [W, H], engine: 'n2system' });
        b.textPlacePage({ awake: true, armed: true, engineRows: true, client: [W, H], lines: LINES });
        await new Promise(r => setTimeout(r, 1200));
        return { twice: [...document.querySelectorAll('.megulit-place-line')].map(x => x.textContent), old: document.querySelectorAll('.megulit-old-line').length };
      }, { LINES, W, H, pageVerdict });
      await page.close(); return n;
    };
    assert.deepEqual(await again(true), { twice: [], old: 2 });
    assert.ok((await again(false)).twice.length > 0, 'off: as before');
  } finally { await browser.close(); }
});

/* 2026-12-24 (装甲悪鬼村正 live): Alt+H off and on, the paragraphs above the newest one were gone every other time */
test('the game hides the paragraphs of a page one after another: none of them stays blank', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await open(browser), game = l => ({ ...l, nativeCells: l.rects.map(() => true) });
    await show(page, LINES.map(game), '说到底');
    await show(page, [LINES[0], LINES[1], game(LINES[2])], '说到底');
    await show(page, LINES, '说到底');
    const seen = await page.evaluate(() => [...document.querySelectorAll('.sentence-text')].map(s => [s.textContent, getComputedStyle(s).opacity]));
    assert.deepEqual(seen.sort(), LINES.map(l => [l.text, '1']).sort());
  } finally { await browser.close(); }
});

/* 2027-01-01 (maintainer): over the Japanese is right of it on a page of columns */
test('译文位置 日文上面: the translation stands right of the columns, where a column of it fits', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await open(browser), right = Math.max(...LINES[0].rects.map(r => r[0] + r[2]));
    await page.evaluate(() => window.__megulitChinese.applyGalPreferences({ translationPlace: 'above' }, { persist: false }));
    const over = await show(page, LINES, '说到底，那不过是——消极的选择罢了。');
    assert.ok(over.row.visible && over.row.rect[0] >= right && over.row.rect[0] + over.row.rect[2] <= W, JSON.stringify(over.row));
    const shift = W - right - 10, full = LINES.map(l => ({ ...l, id: l.id + 'b', rects: l.rects.map(r => [r[0] + shift, r[1], r[2], r[3]]) }));
    const left = await show(page, full, '说到底，那不过是——消极的选择罢了。');
    assert.ok(left.row.visible && left.row.rect[0] + left.row.rect[2] <= Math.min(...full[2].rects.map(r => r[0])) + .5, JSON.stringify(left.row));
  } finally { await browser.close(); }
});
