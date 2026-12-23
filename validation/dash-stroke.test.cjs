// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Dashes in the reader (web/reader/modules/text-place.js, rule ".sentence-text .char-token.megulit-dash"), in a real
   browser (headless Edge via CDP; skipped only when Edge is not installed).
   2026-11-15 regression: 「――」 was fixed three times for in-place drawing only and the last version drew it thinner than the
   game; outside in-place mode the font's two short pieces were back. The rule now: every dash token, on every path, is one
   stroke across its whole box at mid height, 7 % of the size thick, joined to its neighbour; its glyph is not painted; the
   long-vowel mark ー is a letter and stays the font's.
   #1119 regression: when a new unread sentence containing dashes arrives while body.megulit-line-read / megulit-line-color still
   holds the previous read line's colour, pinning --megulit-dash-color to the initial computed colour froze the dash in the
   read colour after the sentence switched to unread. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');

const ROOT = path.join(__dirname, '..');
const code = fs.readFileSync(path.join(ROOT, 'web', 'reader', 'modules', 'text-place.js'), 'utf8');
const hasEdge = [
  process.env.MEGULIT_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].some(p => p && fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const tokens = [...'が――僕はコーヒー'].map(c => `<span class="char-token">${c}</span>`).join('');
const explicitFillHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
.sentence-window{position:fixed;left:100px;bottom:20px;width:800px;height:150px}
.sentence-text{font:32px/1.5 "MS Gothic",monospace;color:rgb(250,250,250);white-space:pre-wrap}
body .sentence-window .sentence-text .char-token{-webkit-text-fill-color:var(--test-fill,rgb(10,200,30))!important;text-shadow:0 0 2px #000}
body.alt-fill .sentence-window .sentence-text .char-token{-webkit-text-fill-color:rgb(255,255,255)!important}
body.same-fill .sentence-window .sentence-text .char-token{-webkit-text-fill-color:currentColor!important}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">${tokens}</div><div class="megulit-cn-row">x</div></div></main>
<script>window.__megulitChinese={};</script><script>${code}</script></body></html>`;

const readStateHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
:root{
  --megulit-gal-color:#ffffff;
  --megulit-gal-fill:currentColor;
  --megulit-gal-read-color:#ffff00;
  --megulit-gal-read-fill:currentColor;
  --megulit-gal-line-color:#ffffff;
}
body.megulit-line-read .sentence-window:not(.megulit-island-page){
  --megulit-gal-color:var(--megulit-gal-read-color);
  --megulit-gal-fill:var(--megulit-gal-read-fill);
}
body.megulit-line-color .sentence-window:not(.megulit-island-page){
  --megulit-gal-color:var(--megulit-gal-line-color);
  --megulit-gal-fill:currentColor;
}
.sentence-window{position:fixed;left:100px;bottom:20px;width:900px;height:150px}
.sentence-text{font:32px/1.5 "MS Gothic",monospace;color:var(--megulit-gal-color);white-space:pre-wrap}
.sentence-text .char-token{color:inherit;-webkit-text-fill-color:var(--megulit-gal-fill,currentColor)!important}
body.megulit-gal-bound:is(.megulit-line-read,.megulit-line-color) .sentence-window:not(.megulit-island-page) .sentence-text .char-token{color:var(--megulit-gal-color)!important}
</style></head><body class="megulit-gal-bound megulit-game-style megulit-line-read">
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row">x</div></div></main>
<script>window.__megulitChinese={};</script><script>${code}</script></body></html>`;

function servePages(pages) {
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (pages[p]) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(pages[p]);
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

const FRAME = 'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))';
const STROKES = `[...document.querySelectorAll('.sentence-text .char-token')].map(t => {
  const r = t.getBoundingClientRect(), a = getComputedStyle(t, '::after'), cs = getComputedStyle(t), px = v => parseFloat(v) || 0;
  const dash = t.classList.contains('megulit-dash');
  const top = r.top + px(a.top) + px(a.marginTop);
  return { c: t.textContent, dash, pinned: t.style.getPropertyValue('--megulit-dash-color').trim(), box: [r.left, r.top, r.width, r.height], font: px(cs.fontSize), color: cs.color, fill: cs.webkitTextFillColor, shadow: cs.textShadow,
    stroke: dash ? [r.left + px(a.left), r.right - px(a.right), top, top + px(a.height)] : null, bg: a.backgroundColor, content: a.content };
})`;

test('dash stroke geometry and explicit -webkit-text-fill-color', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async () => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-dash-stroke-'));
  let server;
  let cdp;
  try {
    server = await servePages({ '/explicit': explicitFillHtml });
    cdp = await startEdge(path.join(temp, 'edge'));
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/explicit` });
    await sleep(300);

    const check = (list, where, wantColor = 'rgb(10, 200, 30)') => {
      const d = list.filter(t => t.c === '―');
      const long = list.filter(t => t.c === 'ー');
      assert.equal(d.length, 2, where + ': two dash tokens');
      assert.equal(long.length, 2, where + ': two long-vowel marks');
      for (const t of long) {
        assert.equal(t.dash, false, where + ': ー is a letter, not a dash');
        assert.equal(t.fill, wantColor, where + ': ー keeps its glyph');
      }
      for (const t of d) {
        assert.equal(t.dash, true, where + ': ― is tagged');
        assert.equal(t.fill, 'rgba(0, 0, 0, 0)', where + ': the font glyph is not painted');
        assert.equal(t.shadow, 'none', where + ': nor its shadow');
        assert.equal(t.bg, wantColor, where + ': the stroke has the colour the glyph was filled with');
        const [l, r, top, bottom] = t.stroke;
        const thick = bottom - top;
        assert.ok(l <= t.box[0] && r >= t.box[0] + t.box[2], where + ': the stroke spans the whole box (' + [l, r, t.box] + ')');
        assert.ok(thick >= t.font * .06 && thick <= t.font * .085, where + ': about 7 % of the size thick, not a hairline (' + thick + ' at ' + t.font + ')');
        const mid = (top + bottom) / 2;
        const want = t.box[1] + t.box[3] / 2;
        assert.ok(Math.abs(mid - want) <= 1, where + ': at mid height of its box (' + mid + ' vs ' + want + ')');
      }
      assert.ok(d[0].stroke[1] >= d[1].stroke[0], where + ': the two strokes join into one line (' + d[0].stroke[1] + ' / ' + d[1].stroke[0] + ')');
      assert.ok(Math.abs((d[0].stroke[2] + d[0].stroke[3]) - (d[1].stroke[2] + d[1].stroke[3])) <= 1, where + ': at the same height');
    };

    await cdp.evaluate(FRAME);
    check(await cdp.evaluate(STROKES), 'reader box');

    await cdp.evaluate(`(() => { document.querySelector('.sentence-text').innerHTML = ${JSON.stringify(tokens)}; return 1; })()`);
    await cdp.evaluate(FRAME);
    check(await cdp.evaluate(STROKES), 'new sentence');

    // Body class switches explicit !important fill; dash stays hidden (transparent glyph) and stroke updates.
    await cdp.evaluate(`(() => { document.body.classList.add('alt-fill'); return 1; })()`);
    await cdp.evaluate(FRAME);
    check(await cdp.evaluate(STROKES), 'explicit fill changed on body class', 'rgb(255, 255, 255)');
    await cdp.evaluate(`(() => { document.body.classList.remove('alt-fill'); return 1; })()`);
    await cdp.evaluate(FRAME);

    // Root style variable change alone (without touching body.class) refreshes explicit fill colour.
    await cdp.evaluate(`(() => { document.documentElement.style.setProperty('--test-fill', 'rgb(80, 160, 240)'); return 1; })()`);
    await cdp.evaluate(FRAME);
    check(await cdp.evaluate(STROKES), 'explicit fill changed via root style', 'rgb(80, 160, 240)');
    await cdp.evaluate(`(() => { document.documentElement.style.removeProperty('--test-fill'); return 1; })()`);
    await cdp.evaluate(FRAME);

    // Switching from explicit fill back to currentColor clears --megulit-dash-color so later container color updates flow through.
    await cdp.evaluate(`(() => { document.body.classList.add('same-fill'); return 1; })()`);
    await cdp.evaluate(FRAME);
    await cdp.evaluate(`(() => { document.querySelector('.sentence-text').style.color = 'rgb(100, 180, 255)'; return 1; })()`);
    await cdp.evaluate(FRAME);
    const afterSameFill = await cdp.evaluate(STROKES);
    check(afterSameFill, 'switched back to currentColor', 'rgb(100, 180, 255)');
    for (const t of afterSameFill.filter(x => x.dash)) {
      assert.equal(t.pinned, '', 'returning to currentColor clears pinned --megulit-dash-color');
    }
    await cdp.evaluate(`(() => { document.body.classList.remove('same-fill'); document.querySelector('.sentence-text').style.removeProperty('color'); return 1; })()`);
    await cdp.evaluate(FRAME);

    await cdp.evaluate(`(() => { const b = window.__megulitChinese; b.textPlaceAnchor?.(false); b.textPlaceMode({ on: true });
      b.textPlace({ text: 'が――僕はコーヒー', client: [1280, 720], rects: [[100, 500, 32, 41], [132, 500, 16, 41], [148, 500, 16, 41], [164, 500, 32, 41], [196, 500, 32, 41], [228, 500, 32, 41], [260, 500, 32, 41], [292, 500, 32, 41], [324, 500, 32, 41]] }); return 1; })()`);
    await cdp.evaluate(FRAME);
    const placed = await cdp.evaluate(STROKES);
    check(placed, 'in place');
    const d = placed.filter(t => t.c === '―');
    assert.deepEqual(d.map(t => t.box.map(Math.round)), [[132, 500, 16, 41], [148, 500, 16, 41]], 'in place: on the game\'s cells');
    assert.ok(d[0].stroke[0] <= 132 && d[1].stroke[1] >= 164, 'in place: one line across both half cells (a full cell long)');
  } finally {
    await cdp?.stop();
    server?.close();
    await sleep(400);
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
  }
});

test('unread dashes follow read/unread line colour changes instead of freezing in read colour (#1119)', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async () => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-dash-read-'));
  let server;
  let cdp;
  try {
    server = await servePages({ '/read': readStateHtml });
    cdp = await startEdge(path.join(temp, 'edge'));
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/read` });
    await sleep(300);

    const lineHtml = [...'――——──━ーあ'].map(c => `<span class="char-token">${c}</span>`).join('');
    // 1. New unread sentence inserted while body.megulit-line-read is still true from the previous read line,
    //    then read state clears to unread (white).
    await cdp.evaluate(`(() => { document.querySelector('.sentence-text').innerHTML = ${JSON.stringify(lineHtml)}; return 1; })()`);
    await cdp.evaluate(FRAME);
    const whileRead = await cdp.evaluate(STROKES);
    for (const t of whileRead) {
      assert.equal(t.dash ? t.bg : t.color, 'rgb(255, 255, 0)', `read state for ${t.c}`);
      if (t.dash) assert.equal(t.pinned, '', `currentColor dash must not pin --megulit-dash-color (${t.c})`);
    }

    // Now the line switches to unread (megulit-line-read removed).
    await cdp.evaluate(`(() => { document.body.classList.remove('megulit-line-read'); return 1; })()`);
    await cdp.evaluate(FRAME);
    const afterUnread = await cdp.evaluate(STROKES);
    for (const t of afterUnread) {
      assert.equal(t.dash ? t.bg : t.color, 'rgb(255, 255, 255)', `unread state after read->unread for ${t.c}`);
      if (t.dash) assert.equal(t.pinned, '', `unread dash stays unpinned (${t.c})`);
    }

    // 2. Per-pair container colour change (megulit-island-page style, without mutating body or documentElement) flows via currentColor.
    await cdp.evaluate(`(() => {
      document.querySelector('.sentence-window').classList.add('megulit-island-page');
      document.querySelector('.sentence-window').style.setProperty('--megulit-gal-color', 'rgb(120, 210, 255)');
      return 1;
    })()`);
    await cdp.evaluate(FRAME);
    const afterPairColor = await cdp.evaluate(STROKES);
    for (const t of afterPairColor) {
      assert.equal(t.dash ? t.bg : t.color, 'rgb(120, 210, 255)', `container colour change without body mutation for ${t.c}`);
      if (t.dash) assert.equal(t.pinned, '', `container-coloured dash stays unpinned (${t.c})`);
    }
    await cdp.evaluate(`(() => {
      document.querySelector('.sentence-window').classList.remove('megulit-island-page');
      document.querySelector('.sentence-window').style.removeProperty('--megulit-gal-color');
      return 1;
    })()`);

    // 3. Stale megulit-line-read stays true, while per-line engine colour (megulit-line-color) arrives as unread white.
    await cdp.evaluate(`(() => {
      document.body.classList.add('megulit-line-read');
      document.body.classList.remove('megulit-line-color');
      document.querySelector('.sentence-text').innerHTML = ${JSON.stringify(lineHtml)};
      return 1;
    })()`);
    await cdp.evaluate(FRAME);
    await cdp.evaluate(`(() => {
      document.documentElement.style.setProperty('--megulit-gal-line-color', '#ffffff');
      document.body.classList.add('megulit-line-color');
      return 1;
    })()`);
    await cdp.evaluate(FRAME);
    const afterEngineColor = await cdp.evaluate(STROKES);
    for (const t of afterEngineColor) {
      assert.equal(t.dash ? t.bg : t.color, 'rgb(255, 255, 255)', `engine unread colour overrides stale read class for ${t.c}`);
    }

    // 4. Gradient transparent fill switching from read to unread also updates dashes via currentColor without pinning.
    await cdp.evaluate(`(() => {
      document.body.classList.remove('megulit-line-color');
      document.body.classList.add('megulit-line-read');
      document.documentElement.style.setProperty('--megulit-gal-fill', 'transparent');
      document.documentElement.style.setProperty('--megulit-gal-read-fill', 'transparent');
      document.querySelector('.sentence-text').innerHTML = ${JSON.stringify(lineHtml)};
      return 1;
    })()`);
    await cdp.evaluate(FRAME);
    await cdp.evaluate(`(() => { document.body.classList.remove('megulit-line-read'); return 1; })()`);
    await cdp.evaluate(FRAME);
    const afterGradientUnread = await cdp.evaluate(STROKES);
    for (const t of afterGradientUnread) {
      assert.equal(t.dash ? t.bg : t.color, 'rgb(255, 255, 255)', `gradient unread colour for ${t.c}`);
      if (t.dash) assert.equal(t.pinned, '', `gradient transparent dash stays unpinned (${t.c})`);
    }
  } finally {
    await cdp?.stop();
    server?.close();
    await sleep(400);
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
  }
});

/* 2026-12-23 (euphoria, a gradient text style: 「――…………。」 showed two lines, the upper one paler than the rest of the sentence).
   A gradient style paints each glyph with a background clipped to the text; hiding the dash's fill left that glyph on screen and the
   stroke over it was drawn in the plain text colour. Read from the pixels, with the reader's own stylesheet (gal.js). */
test('a dash under a gradient style is one line in the colour of its neighbours; none where the game draws the text', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async () => {
  const { decodePNG } = require('./contrast-check.cjs');
  const gal = fs.readFileSync(path.join(ROOT, 'web', 'reader', 'modules', 'gal.js'), 'utf8');
  const from = gal.indexOf('style.textContent = `') + 'style.textContent = `'.length;
  const sheet = gal.slice(from, gal.indexOf('`;', from));
  assert.ok(from > 100 && sheet.includes('--megulit-gal-gradient'), 'the reader stylesheet was found in gal.js');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${sheet}</style><style>
html,body{background:#000;margin:0}
:root{--megulit-gal-jp-font:"MS Gothic",monospace;--megulit-gal-jp-size:60px;--megulit-gal-jp-spacing:0px;--megulit-gal-color:#fffaf2;--megulit-gal-shadow:none;
  --megulit-gal-gradient:linear-gradient(to bottom, rgb(255,40,40) 0%, rgb(40,40,255) 100%);--megulit-gal-fill:transparent}
.sentence-window{position:fixed;left:60px;top:200px;width:1000px}</style></head><body class="megulit-game-style">
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">${[...'■――■'].map(c => `<span class="char-token">${c}</span>`).join('')}</div><div class="megulit-cn-row"></div></div></main>
<script>window.__megulitChinese={};</script><script>${code}</script></body></html>`;
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-dash-gradient-'));
  let server;
  let cdp;
  try {
    server = await servePages({ '/gradient': html });
    cdp = await startEdge(path.join(temp, 'edge'));
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/gradient` });
    await sleep(300);
    const BOXES = `[...document.querySelectorAll('.sentence-text .char-token')].map(t => { const r = t.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, parseFloat(getComputedStyle(t).fontSize)]; })`;
    const shoot = async () => { const r = await cdp.send('Page.captureScreenshot', { format: 'png' }); return decodePNG(Buffer.from(r.data, 'base64')); };
    const at = (img, x, y) => [0, 1, 2].map(k => img.px[(y * img.w + x) * 3 + k]);
    const lit = c => Math.max(...c) > 70;
    /* the rows of a column strip that hold ink, as bands [first row, last row] */
    const bands = (img, x0, x1, y0, y1) => {
      const out = [];
      for (let y = y0; y <= y1; y++) {
        let ink = false;
        for (let x = x0; x <= x1 && !ink; x++) ink = lit(at(img, x, y));
        if (ink && out.length && out[out.length - 1][1] === y - 1) out[out.length - 1][1] = y;
        else if (ink) out.push([y, y]);
      }
      return out;
    };

    await cdp.evaluate(FRAME);
    const boxes = await cdp.evaluate(BOXES);
    let img = await shoot();
    const [block, d1, d2] = boxes, size = d1[4];
    const x0 = Math.ceil(d1[0]) + 2, x1 = Math.floor(d2[0] + d2[2]) - 2, y0 = Math.floor(d1[1]) - 4, y1 = Math.ceil(d1[1] + d1[3]) + 4;
    const found = bands(img, x0, x1, y0, y1);
    assert.equal(found.length, 1, 'one line across the two dashes, found bands at rows ' + JSON.stringify(found));
    const thick = found[0][1] - found[0][0] + 1;
    assert.ok(thick >= size * .06 - 1 && thick <= size * .085 + 1, 'the line is one stroke thick, about 7 % of the size (' + thick + ' px at ' + size + ')');
    /* every pixel of the line has the colour the neighbouring ■ has on the same rows */
    const mid = Math.round((found[0][0] + found[0][1]) / 2);
    const neighbour = at(img, Math.round(block[0] + block[2] / 2), mid);
    assert.ok(lit(neighbour) && neighbour[0] - neighbour[1] > 40 && neighbour[2] - neighbour[1] > 40, 'the neighbour is painted with the gradient at that height (' + neighbour + ')');
    for (let y = found[0][0]; y <= found[0][1]; y++) {
      for (const x of [x0 + 4, Math.round((x0 + x1) / 2), x1 - 4]) {
        const c = at(img, x, y);
        if (!lit(c)) continue; /* an antialiased edge row */
        const far = Math.max(...c.map((v, k) => Math.abs(v - neighbour[k])));
        assert.ok(far <= 40, 'the dash at ' + [x, y] + ' is ' + c + ', its neighbour ' + neighbour);
      }
    }

    /* where the hook cannot hide the game's text the game's own dash is on screen: the reader paints neither glyph nor stroke.
       The bound reader's page is transparent: with nothing painted the whole picture is one colour. */
    await cdp.evaluate(`(() => { document.documentElement.style.setProperty('--megulit-gal-color', '#00a000'); document.body.className = 'megulit-gal-bound megulit-readonly-hook'; return 1; })()`);
    await cdp.evaluate(FRAME);
    const again = await cdp.evaluate(BOXES);
    assert.ok(again.length === 4 && again.every(r => r[2] > 0 && r[3] > 0), 'the sentence is still laid out for look-ups');
    img = await shoot();
    const blank = at(img, 0, 0);
    let painted = 0;
    for (let i = 0; i < img.px.length; i++) if (img.px[i] !== blank[i % 3]) painted++;
    assert.equal(painted, 0, 'the reader paints nothing over the game\'s own line');
  } finally {
    await cdp?.stop();
    server?.close();
    await sleep(400);
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
  }
});
