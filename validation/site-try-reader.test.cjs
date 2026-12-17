// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17: the redesign put the homepage's 試一試 reader into the left column of a two-column row (from 60rem up), while
   its text still scaled with the window, so at 1024 px the translation ran past the bottom of the scene and was cut off.
   Every sample line and its translation, in every language, has to sit inside the scene at desktop and phone widths.
   This test serves site/public to a headless Edge (services/cardinal/cdp.cjs, its own temporary profile) and blocks every
   other origin. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { launch } = require('../services/cardinal/cdp.cjs');
const root = path.join(__dirname, '..', 'site', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(root) || !fs.existsSync(file) || path.extname(file) === '.mp4') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

// steps through every sample line and reports the ones whose text leaves the scene
function overflow(page) {
  return page.evaluate(async () => {
    const reader = document.querySelector('.try .tr-reader'), scene = reader.querySelector('.tr-scene');
    reader.scrollIntoView({ block: 'center', behavior: 'instant' });
    await document.fonts.ready;
    const out = [], seen = new Set();
    for (let i = 0; i < 20; i++) {
      const line = reader.querySelector('.tr-line'), trans = reader.querySelector('.tr-trans');
      if (seen.has(line.textContent)) break;
      seen.add(line.textContent);
      const s = scene.getBoundingClientRect(), l = line.getBoundingClientRect(), t = trans.getBoundingClientRect();
      if (l.top < s.top - .5 || t.bottom > s.bottom + .5 || !trans.textContent) out.push({ line: line.textContent.slice(0, 12), sceneW: Math.round(s.width), over: Math.round(t.bottom - s.bottom) });
      document.querySelector('.try .tr-next').click();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    return { out, lines: seen.size };
  });
}

test('megulit.com 試一試: every sample line and its translation stay inside the reader scene', { timeout: 120000 }, async t => {
  const server = await serve(), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  const browser = await launch({ viewport: { width: 1024, height: 768 } }), page = browser.page;
  try {
    page.route(url => url.startsWith(origin) || url.startsWith('data:') ? null : 'abort');
    await page.c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    for (const [width, height, mobile] of [[1024, 768, false], [1280, 800, false], [1440, 900, false], [1920, 1080, false], [800, 900, false], [390, 844, true]]) {
      await page.c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
      for (const lang of ['zh', 'ja', 'en']) {
        await page.goto(`${origin}/?nointro&lang=${lang}`);
        await page.waitForFunction(() => document.querySelector('.try .tr-line')?.textContent, undefined, { timeout: 15000 });
        const r = await overflow(page);
        assert.ok(r.lines > 1, `${width}px ${lang}: the reader has its sample lines`);
        assert.deepEqual(r.out, [], `${width}px ${lang}: text that leaves the scene`);
      }
    }
  } finally {
    await browser.close();
  }
});
