// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function scene() {
  const document = new EventTarget(), window = new EventTarget();
  const motion = new EventTarget(), layer = { classList: { toggle() {} }, append() {} };
  const animations = [], observed = new Set(), observers = [];
  let focused = true, requests = 0, closed = 0;
  const pixel = { data: [255, 32, 48, 255] };
  document.hasFocus = () => focused;
  document.documentElement = { dataset: {} };
  document.querySelector = () => layer;
  document.createElement = name => name === 'canvas' ? {
    getContext: () => ({ drawImage() {}, getImageData: () => pixel })
  } : {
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
    createImageBitmap: async () => ({ close() { closed++; } })
  });
  // Run the actual focus/visibility gate and glow together. No animation clock or real cover data.
  const source = ['idle-gate.js', 'grimoire.js'].map(file =>
    fs.readFileSync(path.join(__dirname, '..', 'web', file), 'utf8')
      .replace(/^import .+$/gm, '').replace(/^export /gm, '')).join('\n');
  const { paintGlow, coverPalette, paletteCache } =
    vm.runInContext(source + '\n;({ paintGlow, coverPalette, paletteCache })', context);
  return {
    paintGlow, coverPalette, paletteCache, animations,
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

test('封面光晕只在前台可见时绘制，恢复沿用原有的六段动画和速度', async () => {
  const s = scene();
  s.paintGlow('');
  await new Promise(setImmediate);
  const running = () => s.animations.filter(a => a.running).length;
  assert.equal(running(), 6);
  for (const { timing } of s.animations) {
    assert.ok(timing.duration >= 2200 && timing.duration <= 5200);
    assert.equal(timing.easing, 'cubic-bezier(.4,0,.2,1)');
  }
  for (let i = 0; i < 80; i++) {
    s.focus(false);
    assert.equal(running(), 0, '后台窗口仍在绘制');
    s.hide(true);
    s.focus(true);
    assert.equal(running(), 0);
    s.hide(false);
    assert.equal(running(), 6);
    s.intersect(false);
    assert.equal(running(), 0, '移出视口仍在绘制');
    s.reduce(true);
    s.intersect(true);
    assert.equal(running(), 0);
    s.reduce(false);
    assert.equal(running(), 6);
  }
  assert.equal(s.animations.length, 6, '重新聚焦不应重启动画');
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
