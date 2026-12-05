// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 2026-12-05: 「全面优化我网站 目标是不要让笔记本用户一打开网站风扇就狂转」. On megulit.com the hero video looped for as
   long as the page stayed open, and the feature switcher drove its progress bar from requestAnimationFrame, so a visitor who
   only sat on a section kept the page drawing at the screen's refresh rate. This test serves site/public to a headless Edge
   (services/cardinal/cdp.cjs, its own temporary profile, every other origin blocked) and checks what a still visitor gets:
   the hero video comes to a stop, the features section produces no animation frames while its clips play on, and the
   first pointer movement brings the hero video back. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { launch } = require('../services/cardinal/cdp.cjs');
const root = path.join(__dirname, '..', 'site', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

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

/* Counts animation-frame callbacks from page scripts, before any of them runs, and which script line asked for each. */
const countFrames = () => {
  const raf = window.requestAnimationFrame.bind(window);
  window.__frames = 0; window.__frameBy = {};
  window.requestAnimationFrame = cb => {
    const at = ((new Error().stack || '').split('\n')[2] || '').replace(/^.*\/([^/]+:\d+):\d+\)?$/, '$1');
    return raf(t => { window.__frames++; window.__frameBy[at] = (window.__frameBy[at] || 0) + 1; cb(t); });
  };
};

/* Main-thread work and animation frames over a quiet window, with no input at all. */
async function quiet(page, ms) {
  const metric = async () => (await page.c.send('Performance.getMetrics')).metrics.find(m => m.name === 'TaskDuration').value;
  await page.evaluate('window.__frameBy = {}');
  const f0 = await page.evaluate('window.__frames'), t0 = await metric();
  await sleep(ms);
  return { frames: await page.evaluate('window.__frames') - f0, by: await page.evaluate('JSON.stringify(window.__frameBy)'), taskMs: Math.round((await metric() - t0) * 1000) };
}

test('a still visitor gets a still page: the hero video stops and the features section draws no frames', { timeout: 120000 }, async t => {
  const server = await serve(), origin = `http://127.0.0.1:${server.address().port}`;
  // a browser that fails to start must not leave the server listening (the runner would hang)
  t.after(() => server.close());
  const browser = await launch({ viewport: { width: 1366, height: 768 } }), page = browser.page;
  try {
    page.route(url => url.startsWith(origin) || url.startsWith('data:') ? null : 'abort');
    await page.c.send('Performance.enable');
    /* CI 2026-12-05: the Windows runner has animations off, so headless Edge reports prefers-reduced-motion: reduce, and the
       site keeps every video stopped for such a visitor (the hero never got a src and the wait below timed out). This test
       is about a visitor with motion on, so it says so instead of inheriting the machine's setting. */
    await page.c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await page.addInitScript(countFrames);
    await page.goto(`${origin}/?nointro`);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), false, 'the page sees a visitor with motion on');
    const heroPlaying = () => page.evaluate(() => { const v = document.querySelector('.hero-video'); return !!v.getAttribute('src') && !v.paused; });
    await page.waitForFunction(() => { const v = document.querySelector('.hero-video'); return !!v.getAttribute('src') && !v.paused && v.currentTime > 0; }, undefined, { timeout: 30000 });

    // Nobody touches the page: the hero video slows to a stop on its frame.
    await page.waitForFunction(() => document.querySelector('.hero-video').paused, undefined, { timeout: 15000 })
      .catch(() => assert.fail('the hero video still plays 15 s after the page went still'));
    const hero = await quiet(page, 3000);
    assert.equal(await heroPlaying(), false, 'the hero video stays stopped while the visitor is still');
    assert.ok(hero.frames <= 2, `hero at rest: ${hero.frames} animation frames in 3 s ${hero.by}`);
    assert.ok(hero.taskMs < 300, `hero at rest: ${hero.taskMs} ms of main-thread work in 3 s`);

    // A pointer movement brings it back.
    await page.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 300 });
    await page.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 460, y: 330 });
    await page.waitForFunction(() => !document.querySelector('.hero-video').paused, undefined, { timeout: 3000 });

    // The features section: its clip plays and the progress bar moves, without per-frame script.
    await page.evaluate(() => document.querySelector('.feat').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForFunction(() => { const v = document.querySelector('.feat-item.on video'); return !!v && !v.paused && v.currentTime > 0; }, undefined, { timeout: 15000 });
    // the section's entrance (heading scramble, scrollbar repaint) is over within two seconds of the scroll
    await sleep(2500);
    const bar = () => page.evaluate(() => { const t = document.querySelector('.ft[aria-selected="true"]'); return { id: t.id, p: Number(t.style.getPropertyValue('--p') || 0) }; });
    const p0 = await bar();
    const feat = await quiet(page, 3000);
    const p1 = await bar();
    assert.ok(p1.id !== p0.id || p1.p > p0.p, `the progress bar moves (${JSON.stringify(p0)} -> ${JSON.stringify(p1)})`);
    assert.ok(feat.frames <= 2, `features section: ${feat.frames} animation frames in 3 s while a clip plays ${feat.by}`);
    assert.equal(await page.evaluate(() => !document.querySelector('.feat-item.on video').paused), true, 'the clip keeps playing for a visitor watching it');
    // It moves on to the next feature by itself.
    const first = await page.evaluate(() => document.querySelector('.ft[aria-selected="true"]').id);
    await page.waitForFunction(id => document.querySelector('.ft[aria-selected="true"]').id !== id, first, { timeout: 15000 });
  } finally {
    await browser.close();
  }
});
