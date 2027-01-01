// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 没校准过的游戏：对话框一行放 28 个字，译文却按 34 个字的宽度排，长译文冲出对话框右边。断言用户看到的：游戏在某处换过行以后，
   同一个对话框里的译文（这一句，以及后面只有一行的句子）不超过那个宽度。 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch {}
const code = fs.readFileSync(path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js'), 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
.sentence-window{position:fixed;left:100px;bottom:20px;width:800px;height:150px}
.megulit-cn-row{display:block;position:fixed;line-height:21px}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row"><span class="megulit-cn-output"></span></div></div></main></body></html>`;
const SIZE = 25, X = 273, CELLS = 28;
async function right(page, id, text) {
  await page.evaluate(([id, text, size, x, cells]) => {
    document.querySelector('.sentence-text').innerHTML = [...text].map(c => `<span class="char-token">${c}</span>`).join('');
    document.querySelector('.megulit-cn-output').textContent = '我没有告诉身边的任何人这件事情不过众所周知我们从小一起长大'.repeat(3);
    window.__megulitChinese.textPlacePage({ awake: true, armed: true, engineRows: true, client: [1280, 720],
      lines: [{ id, text, rects: [...text].map((c, i) => [x + (i % cells) * size, 149 + Math.floor(i / cells) * 36, size, size]) }] });
  }, [id, text, SIZE, X, CELLS]);
  await page.waitForTimeout(500);
  return page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.megulit-cn-output')); return Math.max(...[...r.getClientRects()].map(b => b.right)); });
}
test('译文不超过游戏自己换行的宽度', { skip: !chromium && 'no playwright-core', timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    for (const on of [true, false]) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await page.setContent(html);
      await page.evaluate(on => { window.MeguLitProfile = { get: (k, d) => k === 'page.engineRowsFit' ? on : d }; const b = window.__megulitChinese = {}; b.galPreferences = () => ({}); b.galLayoutInfo = () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720 }); }, on);
      await page.addScriptTag({ content: code });
      await page.evaluate(() => { const b = window.__megulitChinese; b.textPlaceMode({ on: true }); b.textPlaceAnchor(true); });
      const edge = X + CELLS * SIZE + SIZE, long = await right(page, 'u:1', 'あ'.repeat(40)), short = await right(page, 'u:2', 'い'.repeat(9));
      if (on) { /* 剧本自己在句读处换的行不是对话框的宽度：译文照旧有地方 */
        const other = await browser.newPage({ viewport: { width: 1280, height: 720 } }); await other.setContent(html);
        await other.evaluate(() => { window.MeguLitProfile = { get: (k, d) => k === 'page.engineRowsFit' ? true : d }; const b = window.__megulitChinese = {}; b.galPreferences = () => ({}); b.galLayoutInfo = () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720 }); });
        await other.addScriptTag({ content: code }); await other.evaluate(() => { const b = window.__megulitChinese; b.textPlaceMode({ on: true }); b.textPlaceAnchor(true); });
        const scripted = await right(other, 'u:3', 'あ'.repeat(CELLS - 1) + '、' + 'い'.repeat(6)); assert.ok(scripted > edge, '剧本换的行 ' + scripted); await other.close(); }
      if (on) { assert.ok(long <= edge, '换了行的那一句 ' + long); assert.ok(short <= edge, '后面只有一行的句子 ' + short); }
      else assert.ok(long > edge, '有种子的游戏照旧 ' + long);
      await page.close();
    }
  } finally { await browser.close(); }
});

/* 3days（三天） 2026-12-25：两行的句子下面没有地方，译文接在第二行右边，一直排到窗口右边，压在对话框外的时钟上 */
/* 2026-12-25 规则：行尾右边不再放译文。宽度不出对话框。2027-01-01 维护者重申：默认一直在台词下面，
   下面不够一行时贴着游戏窗口底边露一行 */
test('下面不够一行时译文仍在台词下面、不出窗口，不接在行尾，也不超过游戏自己换行的宽度', { skip: !chromium && 'no playwright-core', timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(html);
    await page.evaluate(() => { window.MeguLitProfile = { get: (k, d) => k === 'page.engineRowsFit' || k === 'page.rowsAsTyped' || k === 'placement.translationAboveFirst' ? true : d }; const b = window.__megulitChinese = {}; b.galPreferences = () => ({}); b.galLayoutInfo = () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720 }); });
    await page.addScriptTag({ content: code });
    /* 游戏自己换的行，和剧本在读点处换的行（对话框多宽没人知道，画面上看得到右边的时钟） */
    for (const [first, edge] of [['あ'.repeat(CELLS), X + CELLS * SIZE + SIZE], ['あ'.repeat(12) + '、', X + 20 * SIZE]]) {
    const got = await page.evaluate(([size, x, first]) => {
      const b = window.__megulitChinese; b.textPlaceMode({ on: true }); b.textPlaceAnchor(true); b.textPlaceDrawn({ rects: [], plain: 720, frame: 0, aside: x + 20 * size, client: [1280, 720] });
      const cells = first.length, text = first + 'あ'.repeat(6);
      document.querySelector('.sentence-text').innerHTML = [...text].map(c => `<span class="char-token">${c}</span>`).join('');
      document.querySelector('.megulit-cn-output').textContent = first.endsWith('、') ? '我没有告诉身边的任何人这件事情不过' : '我没有告诉身边的任何人这件事情不过众所周知我们从小一起长大'.repeat(2);
      b.textPlacePage({ awake: true, armed: true, engineRows: true, client: [1280, 720], lines: [{ id: 'g:1', text, rects: [...text].map((c, i) => [x + (i % cells) * size, 655 + Math.floor(i / cells) * 30, size, size]) }] });
      return new Promise(done => setTimeout(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.megulit-cn-output')); const rects = [...r.getClientRects()], row = document.querySelector('.megulit-cn-row'); done({ tail: row.classList.contains('megulit-cn-tail'), middle: (rects[0].top + rects[0].bottom) / 2, size: parseFloat(getComputedStyle(document.querySelector('.megulit-cn-output')).fontSize), right: Math.max(...rects.map(b => b.right)) }); }, 700));
    }, [SIZE, first.endsWith('、') ? X + 60 : X, first]);
    assert.equal(got.tail, false, '不接在行尾'); assert.ok(got.middle >= 710 && got.middle + got.size / 2 <= 721, '在台词下面、窗口里面 ' + JSON.stringify(got)); assert.ok(got.right <= edge + (first.endsWith('、') ? 60 : 0), '不出对话框 ' + got.right);
    }
  } finally { await browser.close(); }
});

test('一句话中间停过一次、又接着打下一行：译文排在已经打出来的最后一行下面，不压在字上', { skip: !chromium && 'no playwright-core', timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(html);
    await page.evaluate(() => { window.MeguLitProfile = { get: (k, d) => k === 'page.rowsAsTyped' || k === 'page.engineRowsFit' ? true : d }; const b = window.__megulitChinese = {}; b.galPreferences = () => ({}); b.galLayoutInfo = () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720 }); });
    await page.addScriptTag({ content: code });
    await page.evaluate(() => {
      const b = window.__megulitChinese; b.textPlaceMode({ on: true }); b.textPlaceAnchor(true);
      document.querySelector('.sentence-text').innerHTML = [...'ん……？'].map(c => `<span class="char-token">${c}</span>`).join('');
      document.querySelector('.megulit-cn-output').textContent = '嗯……？';
    });
    /* 忙的机器上 400 毫秒内还没排完，量到的是排版前的位置：等它排到 `place` 说的地方（一直没到就是错），再看它停在那里 */
    const top = async (typed, place) => {
      await page.evaluate(typed => window.__megulitChinese.textPlacePage({ awake: true, armed: true, engineRows: true, client: [1280, 720],
        lines: [{ id: 'r:1', text: 'ん……？' + typed, rects: [...'ん……？'].map((c, i) => [200 + i * 26, 500, 26, 26]).concat([...typed].map((c, i) => [200 + i * 26, 536, 26, 26])) }] }), typed);
      await page.waitForFunction(([over, under]) => { const y = document.querySelector('.megulit-cn-output').getBoundingClientRect().top; return y >= over && y < under; }, place, { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(400);
      return page.evaluate(() => document.querySelector('.megulit-cn-output').getBoundingClientRect().top);
    };
    assert.ok(await top('', [0, 540]) < 540, '停着的时候在第一行下面');
    const later = await top('ミミちゃん、ど', [562, 720]); assert.ok(later >= 562, '第二行打出来以后：' + later);
  } finally { await browser.close(); }
});
