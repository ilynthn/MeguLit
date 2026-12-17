// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 2026-12-05 (Android Chrome, after #1849): 「卡死我了啊 这个 而且现在不放歌背景字根本不动了 并且手机端一划快就直接死」.
   Fast swipes down megulit.com crashed the tab, and without the song the floating kana stood still once the visitor
   stopped. This test serves site/public to a headless Edge (services/cardinal/cdp.cjs, its own temporary profile, every
   other origin blocked) dressed as a phone (390 x 844 at 3x, touch, CPU slowed 4x), swipes the page up and down fast and
   checks what such a visitor gets: the 540p portrait video, at most one video playing and at most one holding a
   decoder at any moment, no pixels in the kana layers' song canvases while no song plays, a bounded script heap,
   and kana that rise on input and freeze in place at rest. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { launch } = require('../services/cardinal/cdp.cjs');
const root = path.join(__dirname, '..', 'site', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = 390, H = 844;

function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    const size = fs.statSync(file).size, range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    const head = { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'accept-ranges': 'bytes' };
    if (range) {
      const s = +range[1] || 0, e = range[2] ? +range[2] : size - 1;
      res.writeHead(206, { ...head, 'content-range': `bytes ${s}-${e}/${size}`, 'content-length': e - s + 1 });
      fs.createReadStream(file, { start: s, end: e }).pipe(res);
      return;
    }
    res.writeHead(200, { ...head, 'content-length': size });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

/* What the page holds right now: videos playing and videos with a file (a decoder), the full-screen kana bitmaps. */
const state = () => {
  const vids = [...document.querySelectorAll('video')];
  return {
    playing: vids.filter(v => v.getAttribute('src') && !v.paused).length,
    loaded: vids.filter(v => v.getAttribute('src')).length,
    kanaPixels: [...document.querySelectorAll('canvas.kana-deep, canvas.kana-sky, canvas.kana-top')].reduce((n, c) => n + c.width * c.height, 0),
    y: scrollY,
  };
};
/* Where the lanes that carry the floating glyphs are on screen. */
const lanes = () => [...document.querySelectorAll('.kana-float:not([hidden]) .kl')].map(l => Math.round(l.getBoundingClientRect().top));

test('a phone swiping fast keeps one video, empty song canvases and kana that keep floating', { timeout: 180000 }, async t => {
  const server = await serve(), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  const browser = await launch({ viewport: { width: W, height: H } }), page = browser.page;
  try {
    page.route(url => url.startsWith(origin) || url.startsWith('data:') ? null : 'abort');
    await page.c.send('Performance.enable');
    await page.c.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true });
    await page.c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await page.c.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
    // the CI runner has animations off; this visitor has them on (see site-idle-cpu.test.cjs)
    await page.c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await page.c.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto(`${origin}/?nointro`, 60000);
    await page.waitForFunction(() => document.querySelector('.notice').open);
    await page.evaluate(() => document.querySelector('.notice').close());
    assert.equal(await page.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches), true, 'the page sees a touch phone');
    await page.waitForFunction(() => { const v = document.querySelector('.hero-video'); return !!v.getAttribute('src') && !v.paused; }, undefined, { timeout: 30000 });
    assert.match(await page.evaluate(() => document.querySelector('.hero-video').getAttribute('src')), /megulit-p-540\.mp4$/, 'a phone gets the 540p portrait cut');

    // Fast swipes, down to the end of the page and back up, for 20 seconds.
    const heap = async () => (await page.c.send('Performance.getMetrics')).metrics.find(m => m.name === 'JSHeapUsedSize').value / 1048576;
    let worst = { playing: 0, loaded: 0, kanaPixels: 0 }, peakHeap = 0, lowest = 0, dir = 1, stop = false;
    const sampler = (async () => {
      while (!stop) {
        const s = await page.evaluate(state);
        for (const k of Object.keys(worst)) worst[k] = Math.max(worst[k], s[k]);
        lowest = Math.max(lowest, s.y);
        peakHeap = Math.max(peakHeap, await heap());
        await sleep(250);
      }
    })();
    const until = Date.now() + 20000;
    while (Date.now() < until) {
      const { y, max } = await page.evaluate(() => ({ y: scrollY, max: document.documentElement.scrollHeight - innerHeight }));
      if (y >= max - 5) dir = -1; else if (y <= 5) dir = 1;
      const y0 = dir > 0 ? 760 : 120, at = y => [{ x: W / 2, y }];
      await page.c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(y0) });
      for (let k = 1; k <= 8; k++) { await page.c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y0 - dir * k * 80) }); await sleep(12); }
      await page.c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(200);
    }
    stop = true;
    await sampler;
    assert.ok(lowest > 4000, `the swipes went down the page (deepest ${Math.round(lowest)} px)`);
    assert.ok(worst.playing <= 1, `at most one video plays at a time (saw ${worst.playing})`);
    assert.ok(worst.loaded <= 1, `at most one video holds a file and decoder at a time (saw ${worst.loaded})`);
    assert.equal(worst.kanaPixels, 0, 'the kana layers draw no full-screen song canvas while no song plays');
    assert.ok(peakHeap < 40, `script heap stays under 40 MB (peak ${peakHeap.toFixed(1)} MB)`);

    // The six painted lanes stay on screen when the visitor stops.
    await page.evaluate(() => scrollTo(0, 0));
    // decor-rest requests a CSS pause. Until the pending pause takes effect the
    // compositor can advance one more frame, even across a rounded pixel boundary.
    await page.waitForFunction(() => {
      if (!document.documentElement.classList.contains('decor-rest')) return false;
      const visible = [...document.querySelectorAll('.kana-float:not([hidden]) .kl')];
      return visible.length === 6 && visible.every(lane => lane.getAnimations().some(a =>
        a.animationName === 'kana-lane' && !a.pending && a.playState === 'paused'));
    }, undefined, { timeout: 15000 });
    const before = await page.evaluate(lanes);
    await sleep(1000);
    assert.deepEqual(await page.evaluate(lanes), before, 'the lanes freeze at rest');
    await page.evaluate(() => window.dispatchEvent(new Event('pointermove')));
    await sleep(1500);
    const after = await page.evaluate(lanes);
    assert.equal(before.length, 6, 'each of the three kana layers floats on two lanes');
    const rose = after.filter((y, i) => y < before[i] - 4).length;
    assert.ok(rose >= 5, `kana resume on input (${rose} of 6 lanes moved up)`);
  } finally {
    await browser.close();
  }
});
