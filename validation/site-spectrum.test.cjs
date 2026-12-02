// SPDX-License-Identifier: GPL-3.0-or-later
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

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
  spectrum(audio).on(levels => { amplitude = levels[0]; });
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
  audio.paused = true;
  audio.dispatchEvent(new Event('pause'));
  for (let i = 0; i < 80; i++) frame();
  assert.equal(amplitude, 0);
  assert.equal(callbacks.size, 0);
});
