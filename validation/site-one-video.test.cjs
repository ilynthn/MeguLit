// SPDX-License-Identifier: GPL-3.0-or-later
// A phone decodes one video at a time (site/public/assets/js/motion.js). Picking the last feature panel (#fp-5) starts
// its two clips in the same task, so two play events arrive back to back. The first one stops the second clip; the
// second, now stale, event must not then stop the first clip too, or the panel shows no moving clip at all.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('a phone keeps one clip playing when two clips start in the same task', async t => {
  const listeners = [], queued = [];
  class HTMLVideoElement {
    constructor(name) { this.name = name; this.paused = true; this.currentTime = 3; this.attrs = { src: `${name}.mp4` }; this.dataset = {}; }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    load() {}
    // as in a browser, play() flips paused at once and the play event follows in a later task
    play() { this.paused = false; queued.push(this); return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const videos = [];
  const document = {
    addEventListener: (type, fn) => { if (type === 'play') listeners.push(fn); },
    querySelectorAll: sel => { assert.equal(sel, 'video[src]'); return videos.filter(v => v.getAttribute('src')); },
  };
  const globals = { document, HTMLVideoElement, matchMedia: q => ({ matches: q.includes('pointer: coarse'), addEventListener() {} }) };
  for (const [name, value] of Object.entries(globals)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => prev ? Object.defineProperty(globalThis, name, prev) : delete globalThis[name]);
  }
  const { oneVideoAtATime } = await import(pathToFileURL(path.resolve(__dirname, '../site/public/assets/js/motion.js')));
  oneVideoAtATime();

  const hero = new HTMLVideoElement('hero'), stats = new HTMLVideoElement('stats'), history = new HTMLVideoElement('history');
  videos.push(hero, stats, history);
  hero.paused = false;
  // featureSwitcher() shows #fp-5 and starts both of its clips
  stats.play(); history.play();
  while (queued.length) { const target = queued.shift(); for (const fn of listeners) fn({ target }); }

  const playing = videos.filter(v => v.getAttribute('src') && !v.paused).map(v => v.name);
  assert.deepEqual(playing, ['stats'], 'exactly one clip of the panel keeps playing');
  assert.equal(hero.getAttribute('src'), null, 'the clip that was playing before lets go of its file');
  assert.equal(history.getAttribute('src'), null, 'the other clip of the panel lets go of its file');
  assert.equal(history.dataset.at, '3', 'the released clip keeps its position');
});
