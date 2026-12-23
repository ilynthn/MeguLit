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
      row: { rect: rect(row), vertical: row.classList.contains('megulit-vertical-row'), mode: getComputedStyle(row).writingMode, scroll: row.dataset.vscroll !== undefined,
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
      assert.ok(r.left >= r.base[2], r.reading + ' stands right of its word: ' + r.left);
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

test('a translation longer than the room left of the columns shows what fits and scrolls with the wheel', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await open(browser);
    const shift = n => LINES.map(l => ({ ...l, rects: l.rects.map(r => [r[0] - n * PITCH, r[1], r[2], r[3]]) }));
    const far = shift(12);
    const got = await show(page, far, '长'.repeat(400));
    assert.equal(got.row.vertical, true);
    assert.equal(got.row.scroll, true);
    assert.ok(got.row.rect[0] >= 0 && got.row.rect[0] + got.row.rect[2] <= Math.min(...far[2].rects.map(r => r[0])) + .5, JSON.stringify(got.row));
    const moved = await page.evaluate(async () => {
      const row = document.querySelector('.megulit-cn-row'), before = row.scrollLeft, r = row.getBoundingClientRect();
      row.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true, clientX: r.left + 4, clientY: r.top + 4 }));
      return [before, row.scrollLeft];
    });
    assert.notEqual(moved[0], moved[1]);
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
