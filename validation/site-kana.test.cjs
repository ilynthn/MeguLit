// SPDX-License-Identifier: GPL-3.0-or-later
// Without the song a kana layer paints its glyphs once onto two lane canvases that CSS carries up the screen, and keeps
// its full-screen canvas empty; scrolling only moves the lanes. Only a visible page with the song playing (and motion
// allowed) runs a per-frame loop on the full-screen canvas.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('silent kana paint their lanes once, keep them on scroll, and only render live while visible with music', async t => {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { documentElement: { dataset: {}, classList: new Set() }, hidden: false });
  document.documentElement.classList.contains = key => document.documentElement.classList.has(key);
  const media = q => Object.assign(new EventTarget(), { matches: false, query: q });
  const reduce = media('reduce'), phone = media('phone'), other = media('other');
  const frames = new Map();
  let nextId = 0, visible, paints = 0;
  // Each canvas gets its own context that counts the glyphs drawn onto it.
  const context = owner => Object.assign(Object.fromEntries(['scale', 'fillText', 'setTransform', 'save', 'restore', 'translate', 'rotate'].map(k => [k, () => {}])), {
    drawImage: () => { owner.drawn++; },
    clearRect: () => {},
  });
  const element = tag => {
    const el = {
      tag, style: {}, width: 0, height: 0, hidden: false, className: '', children: [], drawn: 0, attrs: {}, classes: new Set(),
      setAttribute(k, v) { this.attrs[k] = String(v); },
      replaceChildren(...kids) { this.children = kids; },
      get childElementCount() { return this.children.length; },
    };
    el.classList = { add: c => el.classes.add(c), remove: c => el.classes.delete(c), contains: c => el.classes.has(c) };
    const g = context(el);
    el.getContext = () => g;
    return el;
  };
  document.createElement = element;
  const globals = {
    document, innerWidth: 1024, innerHeight: 768, devicePixelRatio: 1, scrollY: 0,
    addEventListener: window.addEventListener.bind(window),
    matchMedia: q => q.includes('reduced-motion') ? reduce : q.includes('pointer') ? phone : other,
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
  // the layer's full-screen canvas: a repaint of it starts with clearRect
  const layer = element('canvas');
  layer.getContext = () => ({ ...context(layer), clearRect: () => { paints++; } });
  let float;
  layer.after = node => { float = node; };
  kana(layer, { audio, deep: true });
  visible?.(true);
  function render() {
    for (const [id, cb] of [...frames]) { frames.delete(id); cb(performance.now()); }
  }
  const silent = what => {
    assert.equal(layer.width * layer.height, 0, `${what}: the full-screen canvas holds no pixels without the song`);
    assert.equal(float.hidden, false, `${what}: the floating lanes show`);
    assert.equal(float.children.length, 2, `${what}: the glyphs float on two lanes`);
    for (const lane of float.children) {
      assert.ok(lane.width > 0 && lane.height > 0, `${what}: a lane has pixels`);
      assert.ok(lane.drawn > 0, `${what}: the glyphs are painted onto each lane`);
      assert.ok(lane.style.animationDuration, `${what}: CSS carries each lane up the screen`);
    }
  };

  render();
  silent('silent');
  assert.equal(paints, 0, 'nothing is drawn on the full-screen canvas without the song');
  assert.equal(frames.size, 0, 'silent kana must settle after the initial paint');
  const lanes = [...float.children], drawn = lanes.map(l => l.drawn);

  globalThis.scrollY = 100;
  window.dispatchEvent(new Event('scroll'));
  render();
  assert.equal(frames.size, 0, 'scrolling starts no per-frame loop');
  assert.deepEqual(float.children, lanes, 'scrolling keeps the painted lanes');
  assert.deepEqual(float.children.map(l => l.drawn), drawn, 'scrolling repaints no glyph');
  assert.equal(paints, 0);
  assert.ok(float.style.translate, 'scrolling moves the lanes for parallax');

  audio.paused = false;
  audio.dispatchEvent(new Event('play'));
  render();
  assert.ok(layer.width > 0 && layer.height > 0, 'the song brings the full-screen canvas back');
  assert.equal(float.hidden, true, 'the lanes give way to the live canvas');
  assert.ok(lanes.every(l => l.width === 0), 'the lanes give their pixels back');
  assert.ok(paints > 0, 'the song is drawn frame by frame');
  assert.equal(frames.size, 1);

  document.documentElement.classList.add('decor-rest');
  document.dispatchEvent(new Event('megulit:decor'));
  assert.equal(frames.size, 0, 'reading stops song frames');
  assert.ok(layer.width && layer.drawn, 'the last frame remains visible');
  document.documentElement.classList.delete('decor-rest');
  document.dispatchEvent(new Event('megulit:decor'));
  assert.equal(frames.size, 1, 'interaction resumes the song animation');

  visible(false);
  assert.equal(frames.size, 0, 'an off-screen layer stops its loop');
  silent('off screen');
  visible(true);
  assert.equal(frames.size, 1);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frames.size, 0, 'a hidden page stops the loop');
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frames.size, 1);
  reduce.matches = true;
  reduce.dispatchEvent(new Event('change'));
  assert.equal(frames.size, 0, 'reduced motion stops the loop');
  reduce.matches = false;
  reduce.dispatchEvent(new Event('change'));
  assert.equal(frames.size, 1);

  audio.paused = true;
  audio.dispatchEvent(new Event('pause'));
  assert.equal(frames.size, 0, 'pausing the song stops the loop');
  silent('paused');
});
