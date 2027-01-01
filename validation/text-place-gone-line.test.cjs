// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 魔法使いの夜（魔法使之夜）, fast-forward and a change of language: a sentence was placed and cleared at once, the next one came,
   and 0.45 s later the cleared one was drawn from its placement, without readings. It stood under every sentence after it, up to the title
   screen. A sentence the game took off its page is never drawn for want of a reader; one it still shows is (KiriKiri options). */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { test } = require('node:test');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch {}
const code = fs.readFileSync(path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js'), 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>.sentence-window{position:fixed;left:100px;bottom:20px;width:700px;height:150px}
.sentence-text{font-size:22px}</style></head><body><main><div class="sentence-window megulit-hook-reader">
<div class="sentence-text"></div><div class="megulit-cn-row"></div></div></main><script>window.__megulitChinese={};</script></body></html>`;
const GONE = '甲高い悲鳴が響く。', NEXT = '数分後。';

test('a sentence the game cleared is not drawn again once the next one has come', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const run = async cleared => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.setContent(html); await page.addScriptTag({ content: code });
      return page.evaluate(async ({ cleared, GONE, NEXT }) => {
        const b = window.__megulitChinese, sleep = ms => new Promise(r => setTimeout(r, ms));
        b.galLayoutInfo = () => ({ clientX: 200, clientY: 100, clientWidth: 804, clientHeight: 604, workBottom: 1000 });
        b.textPlaceAnchor(true); b.textPlaceMode({ on: true, game: '1' });
        const place = (id, text, top) => b.textPlace({ id, text, client: [804, 604], rects: [...text].map((c, i) => [220 + i * 22, top, 20, 22]) });
        place('hunex:28', GONE, 200);
        if (cleared) b.textPlace({ gone: true, text: GONE });
        place('hunex:29', NEXT, 300);
        document.querySelector('.sentence-text').replaceChildren(...[...NEXT].map(c => { const s = document.createElement('span'); s.className = 'char-token'; s.textContent = c; return s; }));
        const drawn = () => [...document.querySelectorAll('#megulit-place-extras .megulit-place-line')].map(n => n.textContent);
        await sleep(700);
        /* one that is to come is waited for: a busy machine draws it later */
        for (let i = 0; !cleared && !drawn().length && i < 80; i++) await sleep(100);
        return drawn();
      }, { cleared, GONE, NEXT });
    };
    assert.deepEqual(await run(true), [], 'the cleared sentence stays away');
    assert.deepEqual(await run(false), [GONE], 'one the game still shows is drawn at its place');
  } finally { await browser.close(); }
});

/* The same game, back from its settings: the engine tells its whole page again as one line. The sentence above the reader's own lost its readings.
   A few characters that only the reader's source lacks are no sentence: nobody asks how they are read. */
test('the sentence above keeps its readings when the page is told again as one line', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const run = async (above, text) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.setContent(html); await page.addScriptTag({ content: code });
      return page.evaluate(async ({ above, text }) => {
        const b = window.__megulitChinese, sleep = ms => new Promise(r => setTimeout(r, ms));
        const on = new Set(['page.engineRows', 'page.oldLineRuby', 'page.rowsAsTyped', 'page.pageVerdict']);
        window.MeguLitProfile = { get: (key, other) => on.has(key) ? true : other };
        b.galLayoutInfo = () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 900 }); b.galPreferences = () => ({ furigana: true });
        /* gal.js: the readings are painted on the line that asked */
        b.prepareRuby = async node => {
          const first = node.querySelector('.char-token'), base = document.createElement('span'); base.className = 'megulit-ruby-base'; base.dataset.megulitReading = 'よみ';
          first.replaceWith(base); base.append(first); return true;
        };
        b.textPlaceAnchor(true); b.textPlaceMode({ on: true, game: '1' });
        document.querySelector('.sentence-text').replaceChildren(...[...text].map(c => { const s = document.createElement('span'); s.className = 'char-token'; s.textContent = c; return s; }));
        const rects = [...above].map((c, i) => [100 + i * 30, 200, 30, 30]).concat([...text].map((c, i) => [100 + i * 30, 300, 30, 30]));
        b.textPlacePage({ awake: true, armed: true, engineRows: true, client: [1280, 720], lines: [{ id: 'hunex:3', text: above + text, rects }] });
        await sleep(400);
        const line = document.querySelector('.megulit-line-rest'), box = line?.querySelector('.char-token')?.getBoundingClientRect();
        return { text: line?.textContent, read: line?.querySelectorAll('[data-megulit-reading]').length, at: box && [Math.round(box.left / 30), Math.round(box.top / 100)] };
      }, { above, text });
    };
    const sentence = 'その子の影になったのは冬のこと。', piece = '青子', own = '厳かな朝の出来事だ。';
    assert.deepEqual(await run(sentence, own), { text: sentence, read: 1, at: [3, 2] }, 'read, and on its own place');
    assert.equal((await run(piece, own)).read, 0, 'a piece is not read');
  } finally { await browser.close(); }
});

/* 2027-01-02 マブラヴ（Muv-Luv）, a full page after a fast-forward: the game told its page again as one line while 「心臓止まったよ。」 was still the
   reader's sentence, then the reader went on. The rows above had their readings, this one never got any */
test('the sentence the reader just left is read too when the rows above it have their readings', { skip: !chromium }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.setContent(html); await page.addScriptTag({ content: code });
    const read = await page.evaluate(async () => {
      const b = window.__megulitChinese, sleep = ms => new Promise(r => setTimeout(r, ms));
      const on = new Set(['page.engineRows', 'page.oldLineRuby', 'page.rowsAsTyped', 'page.pageVerdict']);
      window.MeguLitProfile = { get: (key, other) => on.has(key) ? true : other };
      b.galLayoutInfo = () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 900 }); b.galPreferences = () => ({ furigana: true });
      /* gal.js: every kanji without a reading gets one */
      b.prepareRuby = async node => {
        for (const t of node.querySelectorAll('.char-token')) if (/[一-龯]/.test(t.textContent) && !t.closest('.megulit-ruby-base')) {
          const base = document.createElement('span'); base.className = 'megulit-ruby-base'; base.dataset.megulitReading = 'よみ'; t.replaceWith(base); base.append(t);
        }
        return true;
      };
      b.textPlaceAnchor(true); b.textPlaceMode({ on: true, game: '1' });
      const say = text => document.querySelector('.sentence-text').replaceChildren(...[...text].map(c => { const s = document.createElement('span'); s.className = 'char-token'; s.textContent = c; return s; }));
      const rows = ['番号見れなかった。', '心臓止まったよ。', '本気で、まじで。'], text = rows.join(''), rects = rows.flatMap((r, y) => [...r].map((c, i) => [100 + i * 30, 200 + y * 40, 30, 30]));
      const kanji = () => { const line = document.querySelector('.megulit-line-rest'); return [...line?.querySelectorAll('.megulit-ruby-base') || []].map(n => n.textContent).join(''); };
      say(rows[1]); b.textPlacePage({ awake: true, armed: true, engineRows: true, client: [1280, 720], lines: [{ id: 'rugp:38', text, rects }] });
      await sleep(400); const before = kanji();
      say(rows[2]); b.textPlacePage({ awake: true, armed: true, engineRows: true, client: [1280, 720], lines: [{ id: 'rugp:38', text, rects: rects.map(r => [...r]) }] });
      await sleep(1000); return [before, kanji()];
    });
    assert.deepEqual(read, ['番号見', '番号見心臓止']);
  } finally { await browser.close(); }
});
