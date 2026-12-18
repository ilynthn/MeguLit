// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function scene() {
  const document = new EventTarget(), window = new EventTarget();
  // A fake clock: the glow's steps run only when the test moves time on.
  let now = 0, serial = 0;
  const timers = new Map(), delays = [], embers = [];
  const clock = {
    setTimeout(fn, ms) { delays.push(ms); timers.set(++serial, { fn, at: now + ms }); return serial; },
    clearTimeout(id) { timers.delete(id); },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]); now = next[1].at; next[1].fn();
      }
      now = end;
    }
  };
  const motion = new EventTarget(), layer = { classList: { toggle() {} }, append() {} };
  const animations = [], observed = new Set(), observers = [];
  let focused = true, requests = 0, closed = 0;
  const pixel = { data: [255, 32, 48, 255] };
  document.hasFocus = () => focused;
  document.documentElement = { dataset: {} };
  document.querySelector = () => layer;
  document.createElement = name => name === 'canvas' ? {
    getContext: () => ({ drawImage() {}, getImageData: () => pixel })
  } : name === 'i' ? (embers.push({ style: { setProperty() {} }, animate(frames, timing) {
      const a = { frames, timing, running: true, play() { this.running = true; },
        pause() { this.running = false; }, cancel() { this.running = false; } };
      animations.push(a);
      return a;
    } }), embers[embers.length - 1]) : {
    style: { setProperty() {} },
    animate(frames, timing) {
      const a = { frames, timing, running: true, play() { this.running = true; },
        pause() { this.running = false; }, cancel() { this.running = false; } };
      animations.push(a);
      return a;
    }
  };
  class IntersectionObserver {
    constructor(notify) { this.notify = notify; observers.push(this); }
    observe(el) { this.target = el; observed.add(el); }
    disconnect() { observed.delete(this.target); this.target = null; }
  }
  const context = vm.createContext({
    document, window, IntersectionObserver, MutationObserver: class { observe() {} },
    addEventListener: window.addEventListener.bind(window),
    matchMedia: () => motion, getComputedStyle: () => ({ getPropertyValue: () => 1 }),
    fetch: async () => { requests++; return { ok: true, blob: async () => ({}) }; },
    createImageBitmap: async () => ({ close() { closed++; } }),
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, performance: { now: () => now }
  });
  // Run the actual focus/visibility gate and glow together. No animation clock or real cover data.
  const source = ['idle-gate.js', 'grimoire.js'].map(file =>
    fs.readFileSync(path.join(__dirname, '..', 'web', file), 'utf8')
      .replace(/^import .+$/gm, '').replace(/^export /gm, '')).join('\n');
  const { paintGlow, coverPalette, paletteCache } =
    vm.runInContext(source + '\n;({ paintGlow, coverPalette, paletteCache })', context);
  return {
    paintGlow, coverPalette, paletteCache, animations, embers, delays, advance: clock.advance,
    // how many blobs moved in the next half second
    moving() {
      const before = embers.map(e => e.style.transform + '|' + e.style.opacity);
      clock.advance(500);
      return embers.filter((e, i) => e.style.transform + '|' + e.style.opacity !== before[i]).length;
    },
    bitmaps: () => ({ requests, closed }),
    focus(on) { focused = on; window.dispatchEvent(new Event(on ? 'focus' : 'blur')); },
    hide(on) { document.hidden = on; document.dispatchEvent(new Event('visibilitychange')); },
    reduce(on) { motion.matches = on; motion.dispatchEvent(new Event('change')); },
    intersect(on) {
      for (const o of observers) if (o.target === layer && observed.has(layer))
        o.notify([{ target: layer, isIntersecting: on }]);
    }
  };
}

/* 2026-12-18 (perf) six large blurred blobs as compositor animations made the GPU process draw every vsync while the home page sat
   idle (about 3 % of a 16-thread PC). They now step by script, at most 30 times a second, and only while the window is in front. */
test('封面光晕只在前台可见时走动，每秒最多 30 步，不交给合成器逐帧动画；暂停后从原处接着走', async () => {
  const s = scene();
  s.paintGlow('');
  await new Promise(setImmediate);
  assert.equal(s.embers.length, 6);
  assert.equal(s.animations.length, 0, '光斑不应是逐帧绘制的合成器动画');
  assert.equal(s.moving(), 6);
  assert.ok(s.delays.length && s.delays.every(ms => ms >= 1000 / 30), '步进间隔 ' + [...new Set(s.delays)].join(','));
  for (const e of s.embers) assert.match(e.style.transform, /^translate\(-50%,-?[\d.]+%\) scale\([\d.]+,[\d.]+\)$/);
  for (let i = 0; i < 80; i++) {
    s.focus(false);
    const paused = s.embers.map(e => e.style.transform);
    assert.equal(s.moving(), 0, '后台窗口仍在绘制');
    s.hide(true);
    s.focus(true);
    assert.equal(s.moving(), 0);
    s.hide(false);
    assert.deepEqual(s.embers.map(e => e.style.transform), paused, '恢复时从暂停处接着走');
    assert.equal(s.moving(), 6);
    s.intersect(false);
    assert.equal(s.moving(), 0, '移出视口仍在绘制');
    s.reduce(true);
    s.intersect(true);
    assert.equal(s.moving(), 0);
    s.reduce(false);
    assert.equal(s.moving(), 6);
  }
  // a whole pulse (2.2–5.2 s at speed 1) ends where it was headed and the next one starts from there
  s.advance(6000);
  assert.equal(s.moving(), 6);
  assert.equal(s.animations.length, 0);
});

test('切换大量封面后调色板有界，位图释放，最近封面复用、淘汰后可重新取色', async () => {
  const s = scene();
  const first = await s.coverPalette('cover-0');
  for (let i = 1; i < 512; i++) await s.coverPalette('cover-' + i);
  assert.ok(s.paletteCache.size <= 128, '缓存里还剩 ' + s.paletteCache.size + ' 张封面');
  await s.coverPalette('cover-511');
  assert.deepEqual(s.bitmaps(), { requests: 512, closed: 512 });
  assert.deepEqual(await s.coverPalette('cover-0'), first);
  assert.deepEqual(s.bitmaps(), { requests: 513, closed: 513 });
});
