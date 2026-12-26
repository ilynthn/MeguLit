// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 2026-12-05: 「全面优化我网站 目标是不要让笔记本用户一打开网站风扇就狂转」. On megulit.com the hero video looped for as
   long as the page stayed open, and the feature switcher drove its progress bar from requestAnimationFrame, so a visitor who
   only sat on a section kept the page drawing at the screen's refresh rate. The features section has since become the
   journey below the hero (2026-12-17): six steps beside one sticky frame, whose current clip plays. This test serves site/public to a headless Edge
   (services/cardinal/cdp.cjs, its own temporary profile, every other origin blocked) and checks what a still visitor gets:
   the decorations rest while the hero video plays on (owner 2026-12-17), the journey produces no animation frames while
   its clip plays on, and the first pointer movement brings the decorations back. */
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

test('a still visitor gets a still page: the decorations rest, the hero video plays on, and the journey draws no frames', { timeout: 120000 }, async t => {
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
    // which rootMargin each journey observer was given (a percentage there resolves against the screen's width)
    await page.addInitScript(() => {
      const watch = IntersectionObserver.prototype.observe;
      window.__jrMargins = [];
      IntersectionObserver.prototype.observe = function (el) {
        if (el.matches?.('.jr-step, .jr-grid')) window.__jrMargins.push({ el: el.classList.contains('jr-grid') ? 'grid' : 'step', margin: this.rootMargin, h: innerHeight });
        return watch.call(this, el);
      };
    });
    await page.goto(`${origin}/?nointro&music=sc`);
    await page.waitForFunction(() => document.querySelector('.notice').open);
    await page.evaluate(() => document.querySelector('.notice').close());
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), false, 'the page sees a visitor with motion on');
    const heroPlaying = () => page.evaluate(() => { const v = document.querySelector('.hero-video'); return !!v.getAttribute('src') && !v.paused; });
    await page.waitForFunction(() => { const v = document.querySelector('.hero-video'); return !!v.getAttribute('src') && !v.paused && v.currentTime > 0; }, undefined, { timeout: 30000 });

    // Nobody touches the page: the decorations rest, but the hero video keeps playing for a visitor who only watches
    // (owner 2026-12-17: 「首页进去视频也会被暂停了 就是不动的话」).
    await page.waitForFunction(() => document.documentElement.classList.contains('decor-rest'), undefined, { timeout: 15000 });
    const before = await page.evaluate(() => document.querySelector('.hero-video').currentTime);
    const hero = await quiet(page, 3000);
    assert.equal(await heroPlaying(), true, 'the hero video keeps playing while the visitor is still');
    assert.ok(await page.evaluate(t => document.querySelector('.hero-video').currentTime > t + 1, before), 'the hero video advances while the page rests');
    assert.ok(hero.frames <= 2, `hero at rest: ${hero.frames} animation frames in 3 s ${hero.by}`);
    assert.ok(hero.taskMs < 150, `hero at rest: ${hero.taskMs} ms of main-thread work in 3 s (95% idle budget)`);
    // View timelines advance only on scroll. A time-based loop can keep the GPU busy even with no JS callbacks.
    const loops = () => page.evaluate(() => document.getAnimations().filter(a =>
      a.playState === 'running' && a.effect.getTiming().iterations === Infinity).map(a => a.animationName));
    assert.deepEqual(await loops(), [], 'no continuous compositor animation while reading');

    // A pointer movement brings the decorations back.
    await page.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 300 });
    await page.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 460, y: 330 });
    await page.waitForFunction(() => !document.documentElement.classList.contains('decor-rest'), undefined, { timeout: 3000 });
    assert.ok((await loops()).includes('kana-lane'), 'input brings the kana back');
    const focus = await page.evaluate(async () => {
      const player = document.querySelector('iframe.sc-frame');
      player.focus({ preventScroll: true });
      await new Promise(resolve => setTimeout(resolve, 50));
      return [document.activeElement === player, document.hasFocus(), !document.querySelector('.hero-video').paused];
    });
    assert.deepEqual(focus, [true, true, true], 'focusing the embedded player keeps the page active');

    // The journey: the step in the middle of the screen picks the frame's clip, which plays without per-frame script.
    const centre = k => page.evaluate(k => { const r = document.querySelectorAll('.jr-step')[k].getBoundingClientRect(); scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight / 2, behavior: 'instant' }); }, k);
    const journey = () => page.evaluate(() => {
      const on = document.querySelector('.jr-step.on')?.dataset.k, clips = [...document.querySelectorAll('.journey video')];
      return { on, playing: clips.filter(v => !v.paused).map(v => v.closest('.jr-shot').dataset.k), chapter: document.querySelector('.jr-bar a[data-on]')?.dataset.ch };
    });
    // the bands are pixels of the screen's height, not percentages, and follow a height change
    const margins = () => page.evaluate(() => { const last = el => window.__jrMargins.filter(m => m.el === el).at(-1); return { step: last('step'), grid: last('grid') }; });
    let m = await margins();
    assert.deepEqual([m.step.margin, m.grid.margin], ['-346px 0px -346px 0px', '0px 0px -660px 0px'], 'at 768 px high: a 45% band either side of the middle, the bar 86% down, in pixels');
    await page.c.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 600, deviceScaleFactor: 1, mobile: false });
    await page.waitForFunction(() => window.__jrMargins.at(-1).h === 600, undefined, { timeout: 3000 });
    m = await margins();
    assert.deepEqual([m.step.margin, m.grid.margin], ['-270px 0px -270px 0px', '0px 0px -516px 0px'], 'a shorter window rebuilds the bands');
    await centre(2);
    await page.waitForFunction(() => document.querySelector('.jr-step.on')?.dataset.k === '2', undefined, { timeout: 3000 });
    await page.c.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await page.waitForFunction(() => window.__jrMargins.at(-1).h === 768, undefined, { timeout: 3000 });
    await centre(3);
    await page.waitForFunction(() => { const v = document.querySelector('.jr-shot.on video'); return !!v && !v.paused && v.currentTime > 0; }, undefined, { timeout: 15000 });
    assert.deepEqual(await journey(), { on: '3', playing: ['3'], chapter: 'learn' }, 'the middle step shows its clip, the only one playing');
    // the section's entrance (heading scramble, scrollbar repaint) is over within two seconds of the scroll
    await sleep(2500);
    const path = await quiet(page, 3000);
    assert.ok(path.frames <= 2, `journey: ${path.frames} animation frames in 3 s while a clip plays ${path.by}`);
    assert.deepEqual((await journey()).playing, ['3'], 'the clip keeps playing for a visitor watching it');
    // the next step takes over the frame
    await centre(4);
    await page.waitForFunction(() => document.querySelector('.jr-step.on')?.dataset.k === '4' && !document.querySelector('.jr-shot.on video').paused, undefined, { timeout: 15000 });
    assert.deepEqual((await journey()).playing, ['4'], 'the previous clip stops');
    await centre(1);
    await page.waitForFunction(() => document.querySelector('.jr-step.on')?.dataset.k === '1');
    assert.deepEqual(await journey(), { on: '1', playing: [], chapter: 'keep' }, 'a step without a clip plays none');
    await centre(4);
    await page.waitForFunction(() => !document.querySelector('.jr-shot.on video').paused);
    await page.evaluate(() => {
      document.hasFocus = () => false;
      window.dispatchEvent(new Event('blur'));
    });
    await sleep(500);
    const paused = () => page.evaluate(() => [...document.querySelectorAll('video')].every(v => v.paused));
    assert.ok(await paused(), 'an unfocused window stops decoding clips');
    assert.deepEqual(await loops(), []);
    assert.ok((await quiet(page, 1000)).frames <= 2);
    await page.evaluate(() => { delete document.hasFocus; window.dispatchEvent(new Event('focus')); });
    await page.waitForFunction(() => !document.querySelector('.jr-shot.on video').paused);
    await page.c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.waitForFunction(() => [...document.querySelectorAll('video')].every(v => v.paused));
    assert.deepEqual(await loops(), []);
  } finally {
    await browser.close();
  }
});

test('welcome poster and background music let the renderer rest without stopping playback', { timeout: 60000 }, async t => {
  const server = await serve(), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  const browser = await launch({ viewport: { width: 1366, height: 768 } }), page = browser.page;
  t.after(() => browser.close());
  page.route(url => url.startsWith(origin + '/') || url.startsWith('blob:') || url.startsWith('data:') ? null : 'abort');
  await page.c.send('Performance.enable');
  await page.c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await page.addInitScript(countFrames);
  // Keep real audio timing, lyric files, beat map and spectrum. Substitute a silent 30 s mono WAV for the stream.
  await page.addInitScript(() => {
    const wav = new Uint8Array(44 + 8000 * 30).fill(128);
    const view = new DataView(wav.buffer);
    const label = (at, s) => wav.set(new TextEncoder().encode(s), at);
    label(0, 'RIFF'); label(8, 'WAVEfmt '); label(36, 'data');
    for (const [at, value] of [[4, wav.length - 8], [16, 16], [24, 8000], [28, 8000], [40, wav.length - 44]]) view.setUint32(at, value, true);
    for (const at of [20, 22, 32, 34]) view.setUint16(at, at === 34 ? 8 : 1, true);
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
    Object.defineProperty(HTMLAudioElement.prototype, 'src', {
      get: src.get, set() {
        window.__track = this;
        src.set.call(this, URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
      },
    });
  });
  await page.goto(`${origin}/?nointro&music=ne`);
  await page.waitForFunction(() => document.querySelector('.notice').open);
  await sleep(500);
  const behind = await page.evaluate(() => {
    const v = document.querySelector('.hero-video');
    return { poster: !!v.poster, loading: !!v.getAttribute('src') };
  });
  const button = await page.evaluate(() => {
    const r = document.querySelector('.nt-close').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  // Under the open notice the page rests too. Its close event comes a task after the click and wakes the page: the rest measured is the one after that.
  await page.evaluate(() => document.querySelector('.notice').addEventListener('close', () => { window.__noticeClosed = true; }));
  for (const type of ['mousePressed', 'mouseReleased']) await page.c.send('Input.dispatchMouseEvent', { type, ...button, button: 'left', clickCount: 1 });
  await page.waitForFunction(() => window.__noticeClosed && !document.querySelector('.np').hidden && document.documentElement.classList.contains('decor-rest'));
  const time = () => page.evaluate(() => document.querySelector('.np-now').textContent);
  const start = await time(), song = await quiet(page, 3000);
  assert.notEqual(await time(), start, 'the song continues');
  assert.ok(song.frames <= 8, `music at rest: ${song.frames} callbacks in 3 s ${song.by}`);
  assert.ok(song.taskMs < 300, `music at rest: ${song.taskMs} ms of main-thread work in 3 s`);
  assert.deepEqual(behind, { poster: true, loading: false }, 'the notice only needs the hero poster');
  await page.evaluate(() => {
    window.__sky = document.querySelector('canvas.kana-sky').toDataURL();
    // Hold the same lyric across the wake and the next progress event, even on a busy runner.
    window.__track.playbackRate = 0;
    window.__track.currentTime = 12;
  });
  await page.waitForFunction(() => !window.__track.seeking && !!document.querySelector('.np-line:not(.out)')?.textContent, undefined, { timeout: 5000 });
  assert.ok(await page.evaluate(() => document.querySelector('canvas.kana-sky').toDataURL() !== window.__sky),
    'a lyric change updates the still background');
  await page.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 240 });
  await page.waitForFunction(() => !document.documentElement.classList.contains('decor-rest'), undefined, { timeout: 3000 });
  const visibility = await page.evaluate(() => {
    const visible = () => {
      const letters = [...document.querySelectorAll('.np-line:not(.out) > span')];
      return letters.length > 2 && letters.every(el => getComputedStyle(el).opacity === '1');
    };
    const woke = visible();
    window.__track.dispatchEvent(new Event('timeupdate'));
    const progressed = visible();
    window.__track.playbackRate = 1;
    return { woke, progressed };
  });
  assert.deepEqual(visibility, { woke: true, progressed: true }, 'the current lyric stays visible through wake and the next progress event');
  assert.ok((await quiet(page, 500)).frames > 8, 'interaction restarts live music effects');
  await page.evaluate(() => new Promise(resolve => {
    const seek = document.querySelector('.np-seek');
    window.__track.addEventListener('seeked', () => resolve(), { once: true });
    seek.value = 0;
    seek.dispatchEvent(new Event('input'));
    seek.dispatchEvent(new Event('change'));
  }));
  assert.equal(await page.evaluate(() => document.querySelector('.np-line:not(.out)')?.textContent || ''), '',
    'seeking back into the instrumental intro clears the previous lyric');
});
