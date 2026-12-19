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
  let focused = true, decoded = 0, fetched = 0;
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
    // the app's CSP refuses fetch() of the data: URL covers; the palette must not depend on it
    fetch: async () => { fetched++; throw TypeError('Refused to connect: connect-src'); },
    createImageBitmap: async () => ({ close() {} }),
    Image: class {
      set src(v) { this.url = v; if (this.onload) queueMicrotask(() => this.onload()); }
      decode() { decoded++; return Promise.resolve(); }
    },
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, performance: { now: () => now }
  });
  // Run the actual focus/visibility gate and glow together. No animation clock or real cover data.
  const source = ['idle-gate.js', 'grimoire.js'].map(file =>
    fs.readFileSync(path.join(__dirname, '..', 'web', file), 'utf8')
      .replace(/^import .+$/gm, '').replace(/^export /gm, '')).join('\n');
  const { paintGlow, coverPalette, paletteCache } =
    vm.runInContext(source + '\n;({ paintGlow, coverPalette, paletteCache })', context);
  return {
    paintGlow, coverPalette, paletteCache, animations, embers, delays, advance: clock.advance, pending: () => timers.size,
    // how many blobs moved in the next 1.5 s (the last half second of a long pulse can round to no change)
    moving() {
      const before = embers.map(e => e.style.transform + '|' + e.style.opacity);
      clock.advance(1500);
      return embers.filter((e, i) => e.style.transform + '|' + e.style.opacity !== before[i]).length;
    },
    loads: () => ({ decoded, fetched }),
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

/* 2026-12-19 店主：库里搜索结果多时往下滑非常卡。Each pulse that ended started the next one, and that one's play() set a timer
   the step then overwrote: one more timer chain per ended pulse. After a minute the page restyled the blobs about 2000 times a
   second, on the same thread that scrolls. */
test('光晕开着十分钟后仍然只有一条步进，每秒最多 30 步', async () => {
  const s = scene();
  s.paintGlow('');
  await new Promise(setImmediate);
  for (let t = 0; t < 600000; t += 10000) {
    s.advance(10000);
    assert.ok(s.pending() <= 1, `开了 ${(t + 10000) / 1000} 秒挂着 ${s.pending()} 个步进定时器`);
  }
  const before = s.delays.length;
  s.advance(1000);
  assert.ok(s.delays.length - before <= 30, '一秒走了 ' + (s.delays.length - before) + ' 步');
  assert.equal(s.moving(), 6);
});

/* 2026-12-18 (perf) covers are data: URLs; fetch() of them is refused by the page's CSP, and the fallback decoded the cover on the main
   thread right before the first paint. The palette decodes each cover off the main thread and never fetches. */
test('切换大量封面后调色板有界，封面在主线程外解码、不走被 CSP 拒绝的 fetch，最近封面复用、淘汰后可重新取色', async () => {
  const s = scene();
  const first = await s.coverPalette('cover-0');
  assert.notEqual(first[0].c, '#b22730', '取色失败退回了默认色');
  for (let i = 1; i < 512; i++) await s.coverPalette('cover-' + i);
  assert.ok(s.paletteCache.size <= 128, '缓存里还剩 ' + s.paletteCache.size + ' 张封面');
  await s.coverPalette('cover-511');
  assert.deepEqual(s.loads(), { decoded: 512, fetched: 0 });
  assert.deepEqual(await s.coverPalette('cover-0'), first);
  assert.deepEqual(s.loads(), { decoded: 513, fetched: 0 });
});
