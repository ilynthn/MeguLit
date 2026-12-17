// SPDX-License-Identifier: GPL-3.0-or-later
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

test('fractional body resizes leave the scrollbar still until its scroll range changes', async t => {
  const { launch } = require('../services/cardinal/cdp.cjs');
  const browser = await launch({ viewport: { width: 800, height: 600 } });
  t.after(() => browser.close());
  const { page } = browser;
  const script = require('node:fs').readFileSync(path.resolve(__dirname, '../site/public/assets/js/spectrum.js'));
  page.route(url => new URL(url).pathname === '/spectrum.js'
    ? { body: script, headers: { 'content-type': 'text/javascript' } }
    : { body: '<!doctype html><style>body{margin:0;height:3000.1px}.spec-scroll{position:fixed;width:14px;height:100vh}</style>', headers: { 'content-type': 'text/html' } });
  await page.goto('https://spectrum.test/');
  const report = await page.evaluate(async () => {
    const next = window.requestAnimationFrame.bind(window);
    let frames = 0;
    window.requestAnimationFrame = cb => next(time => { frames++; cb(time); });
    // Allow layout to deliver ResizeObserver, its scheduled draw to run, and
    // only then take the next reading (independent of callback order).
    const paint = () => new Promise(resolve => next(() => next(() => next(resolve))));
    const { spectrumScrollbar } = await import('./spectrum.js');
    spectrumScrollbar({ on: notify => notify(new Float32Array(16)) });
    await paint();
    const canvas = document.querySelector('.spec-scroll');
    const pixels = () => canvas.toDataURL();
    const before = pixels(), range = document.documentElement.scrollHeight;
    const ranges = [];
    frames = 0;
    for (const height of [3000.25, 3000.1, 3000.25, 3000.1]) {
      document.body.style.height = height + 'px';
      await paint();
      ranges.push(document.documentElement.scrollHeight);
    }
    const idleFrames = frames, still = pixels() === before;
    document.body.style.height = '4000px';
    await paint();
    const resized = pixels();
    window.scrollTo(0, 800);
    await paint();
    return { range, ranges, idleFrames, still, resized: resized !== before, scrolled: pixels() !== resized };
  });
  assert.deepEqual(report.ranges, Array(4).fill(report.range));
  assert.equal(report.still, true);
  assert.equal(report.resized, true);
  assert.equal(report.scrolled, true);
  assert.equal(report.idleFrames, 0, 'identical scrollbar geometry needs no animation frame');
});

test('paused audio displays resting bands without waking the renderer and resumes on play', async t => {
  const page = new EventTarget();
  const preference = Object.assign(new EventTarget(), { matches: false });
  const callbacks = new Map();
  let nextId = 0;
  const samples = Uint8Array.from([77, 0, 0, 49, 16, 24, ...Array(48).fill(255)]);
  const globals = {
    addEventListener: page.addEventListener.bind(page), document: page, matchMedia: () => preference,
    requestAnimationFrame: fn => { callbacks.set(++nextId, fn); return nextId; },
    cancelAnimationFrame: id => callbacks.delete(id),
    fetch: async () => new Response(samples),
  };
  for (const [key, value] of Object.entries(globals)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => prev ? Object.defineProperty(globalThis, key, prev) : delete globalThis[key]);
  }
  const { spectrum } = await import(pathToFileURL(path.resolve(__dirname, '../site/public/assets/js/spectrum.js')));
  const audio = Object.assign(new EventTarget(), { paused: true, dataset: { track: 'fixture' }, currentTime: 0 });
  let amplitude;
  const spec = spectrum(audio);
  spec.on(levels => { amplitude = levels[0]; });
  function frame() {
    for (const [id, fn] of [...callbacks]) { callbacks.delete(id); fn(performance.now()); }
  }
  frame();
  assert.equal(amplitude, 0);
  assert.equal(callbacks.size, 0, 'silent page must stop scheduling animation frames');
  audio.paused = false;
  audio.dispatchEvent(new Event('play'));
  await new Promise(resolve => setImmediate(resolve));
  for (let i = 0; i < 4; i++) frame();
  assert.ok(amplitude > 0);
  const displayed = amplitude, bands = spec.levels.slice();
  spec.setResting(true);
  assert.equal(callbacks.size, 0);
  assert.equal(amplitude, displayed, 'reading freezes the last equaliser frame');
  assert.deepEqual(spec.levels, bands, 'the spectrum keeps its last values');
  preference.matches = true;
  preference.dispatchEvent(new Event('change'));
  assert.equal(amplitude, 0, 'reduced motion clears the bands even while resting');
  preference.matches = false;
  preference.dispatchEvent(new Event('change'));
  assert.equal(callbacks.size, 0);
  spec.setResting(false);
  for (let i = 0; i < 4; i++) frame();
  assert.ok(amplitude > 0, 'input brings back the live equaliser');
  audio.paused = true;
  audio.dispatchEvent(new Event('pause'));
  for (let i = 0; i < 80; i++) frame();
  assert.equal(amplitude, 0);
  assert.equal(callbacks.size, 0);
});
