// SPDX-License-Identifier: GPL-3.0-or-later
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('silent kana retain their pixels on scroll and only render live while visible with music', async t => {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { documentElement: { dataset: {} }, hidden: false });
  const pref = Object.assign(new EventTarget(), { matches: false });
  const frames = new Map();
  let nextId = 0, visible, draws = 0;
  // The layer only needs drawing primitives. Count complete repaints, independent of the random ink.
  const context = Object.fromEntries(['scale', 'fillText', 'setTransform', 'save', 'restore', 'translate', 'rotate', 'drawImage'].map(k => [k, () => {}]));
  context.clearRect = () => draws++;
  document.createElement = () => ({ getContext: () => context });
  const globals = {
    document, innerWidth: 1024, innerHeight: 768, devicePixelRatio: 1, scrollY: 0,
    addEventListener: window.addEventListener.bind(window), matchMedia: () => pref,
    MutationObserver: class { observe() {} },
    IntersectionObserver: class {
      constructor(notify) { visible = on => notify([{ isIntersecting: on, intersectionRatio: +on }]); }
      observe() {}
    },
    requestAnimationFrame: cb => { frames.set(++nextId, cb); return nextId; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  for (const [name, value] of Object.entries(globals)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => prev ? Object.defineProperty(globalThis, name, prev) : delete globalThis[name]);
  }
  const { kana } = await import(pathToFileURL(path.resolve(__dirname, '../site/public/assets/js/spell.js')));
  const audio = Object.assign(new EventTarget(), { paused: true });
  const layer = { getContext: () => context, style: {}, classList: { toggle() {} } };
  kana(layer, { audio, deep: true });
  visible?.(true);
  function render() {
    for (const [id, cb] of [...frames]) { frames.delete(id); cb(performance.now()); }
  }
  render();
  assert.ok(draws > 0);
  assert.equal(frames.size, 0, 'silent kana must settle after the initial paint');
  const beforeScroll = draws;
  globalThis.scrollY = 100;
  window.dispatchEvent(new Event('scroll'));
  render();
  assert.equal(draws, beforeScroll);
  assert.ok(layer.style.translate);
  audio.paused = false;
  audio.dispatchEvent(new Event('play'));
  render();
  assert.ok(draws > beforeScroll);
  assert.equal(frames.size, 1);
  visible(false);
  assert.equal(frames.size, 0);
  visible(true);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frames.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frames.size, 1);
  pref.matches = true;
  pref.dispatchEvent(new Event('change'));
  assert.equal(frames.size, 0);
});
