// SPDX-License-Identifier: GPL-3.0-or-later
// The song's spectrum, for the equalisers and the spectrum scrollbar. The songs stream from SoundCloud or NetEase, whose
// audio a page may not analyse, so each song's spectrum was measured once from a local copy (site/tools/spectrum.py:
// 16 bands, 24 frames a second) and is read here at the song's position. While the song is paused the levels fall to
// rest and stay there.

const base = new URL('../audio/', import.meta.url);

export function spectrum(audio) {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  let data = null, bands = 16, fps = 24, frames = 0, loading = '';
  const levels = new Float32Array(16);
  const subs = new Set();
  const load = async id => {
    if (!id || id === loading) return;
    loading = id; data = null;
    try {
      const r = await fetch(new URL(`${id}.spec`, base));
      if (!r.ok) return;
      const b = new Uint8Array(await r.arrayBuffer());
      if (loading !== id || b[0] !== 77 || b[3] !== 49) return;   // 'M' ... '1'
      bands = b[4]; fps = b[5]; data = b.subarray(6); frames = Math.floor(data.length / bands);
    } catch {}
  };
  addEventListener('megulit:track', () => { data = null; loading = ''; sync(); });
  // SoundCloud reports the position a few times a second: between reports it is carried on by the clock
  let lastT = 0, lastWall = 0;
  const onTime = () => { lastT = audio.currentTime; lastWall = performance.now(); };
  audio.addEventListener('timeupdate', onTime); audio.addEventListener('seeked', onTime); audio.addEventListener('play', onTime);
  const now = () => (audio.paused ? audio.currentTime : lastT + Math.min(1, (performance.now() - lastWall) / 1000));

  let moving = false, frame = false, raf = 0, resting = false;
  const sync = async () => {
    if (resting) return;
    if (!audio.paused && !document.hidden && !preference.matches && !data) await load(audio.dataset.track);
    if (!resting && !raf && !document.hidden && ((!audio.paused && data && !preference.matches) || moving)) raf = requestAnimationFrame(tick);
  };
  const tick = () => {
    raf = 0;
    if (document.hidden) return;
    const playing = !audio.paused && data && !preference.matches;
    let any = false;
    if (playing) {
      const f = now() * fps, i = Math.min(frames - 2, Math.max(0, Math.floor(f))), k = Math.min(1, Math.max(0, f - i));
      for (let b = 0; b < 16; b++) {
        const bi = Math.min(bands - 1, b), v = (data[i * bands + bi] * (1 - k) + data[(i + 1) * bands + bi] * k) / 255;
        levels[b] += (v - levels[b]) * (v > levels[b] ? .6 : .25);
      }
      any = true;
    } else {
      for (let b = 0; b < 16; b++) { if (levels[b] > .002) { levels[b] *= .85; any = true; } else levels[b] = 0; }
    }
    // Notify on alternate frames and always deliver the final resting state.
    if ((any && (frame = !frame)) || (!any && moving)) subs.forEach(fn => fn(levels, playing));
    moving = any;
    if (any) raf = requestAnimationFrame(tick);
  };
  const reset = () => {
    if (preference.matches || resting) {
      cancelAnimationFrame(raf); raf = 0;
      if (preference.matches) { moving = false; levels.fill(0); subs.forEach(fn => fn(levels, false)); }
    } else sync();
  };
  preference.addEventListener('change', reset);
  audio.addEventListener('play', sync);
  audio.addEventListener('pause', sync);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else sync();
  });
  sync();
  return { levels, on: fn => { subs.add(fn); fn(levels, false); }, setResting: value => { resting = value; reset(); } };
}

// small equaliser icons: each bar shows the mean of a share of the bands (bass on the left)
export function eqBars(spec, el, rest = .18) {
  const bars = [...el.querySelectorAll('i')];
  if (!bars.length) return;
  el.classList.add('live');
  const shown = bars.map(() => -1);
  spec.on(levels => {
    bars.forEach((bar, j) => {
      const a = Math.floor(j * 16 / bars.length), z = Math.floor((j + 1) * 16 / bars.length);
      let m = 0; for (let b = a; b < z; b++) m += levels[b];
      // a bar is restyled only when its height really changes
      const v = Math.round((rest + (1 - rest) * Math.min(1, m / (z - a) * 1.15)) * 40) / 40;
      if (v !== shown[j]) { shown[j] = v; bar.style.setProperty('--l', String(v)); }
    });
  });
}

// the page's scrollbar as a spectrum: a strip at the right edge, one row per few pixels from bass (bottom) to treble
// (top), each row as long as its band is loud; the part of the strip that stands for the screen is the thumb. Drag the
// thumb or click the strip to scroll, as with a scrollbar.
export function spectrumScrollbar(spec) {
  if (!matchMedia('(pointer: fine)').matches) return;
  const c = document.createElement('canvas');
  c.className = 'spec-scroll'; c.setAttribute('aria-hidden', 'true');
  document.body.append(c);
  document.documentElement.classList.add('spec-on');
  const g = c.getContext('2d');
  let W = 0, H = 0, dpr = 1, hover = false, drag = null, last = null, raf = 0;
  const invalidate = () => {
    if (!raf && last && !document.hidden) raf = requestAnimationFrame(() => { raf = 0; draw(last); });
  };
  const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); W = c.clientWidth; H = c.clientHeight; c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); invalidate(); };
  size();
  addEventListener('resize', size);
  const thumb = () => {
    const doc = document.documentElement.scrollHeight, vh = innerHeight;
    const h = Math.max(28, H * vh / doc), top = (H - h) * (scrollY / Math.max(1, doc - vh));
    return { top, h, doc, vh };
  };
  addEventListener('scroll', invalidate, { passive: true });
  let drawnDocumentHeight;
  const draw = levels => {
    const { top, h, doc, vh } = thumb();
    drawnDocumentHeight = doc;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (doc <= vh + 1) return;
    // the thumb's ground
    g.fillStyle = `rgba(240,195,106,${hover || drag ? .16 : .08})`; g.fillRect(0, top, W, h);
    const step = 4, rows = Math.floor(H / step);
    // With no spectrum, the 1.5px bars have just two colours. Change the
    // canvas style only at the thumb boundaries, even during a fast scroll.
    const silent = !levels.some(Boolean);
    let gold;
    for (let r = 0; r < rows; r++) {
      const y = H - (r + 1) * step;
      const inThumb = y + step > top && y < top + h;
      if (silent) {
        if (gold !== inThumb) g.fillStyle = inThumb ? 'rgba(240,195,106,.5)' : 'rgba(165,29,45,.35)';
        gold = inThumb;
        g.fillRect(W - 1.5, y + 1, 1.5, step - 1.5);
        continue;
      }
      const f = (r / Math.max(1, rows - 1)) * 15, b = Math.floor(f), k = f - b;
      const v = levels[b] * (1 - k) + levels[Math.min(15, b + 1)] * k;
      const w = 1.5 + v * (W - 2.5);
      // Megumin's colours: crimson along the strip, warming to her bright red when loud; the thumb in her gold
      g.fillStyle = inThumb ? `rgba(240,195,106,${.5 + v * .5})` : (v > .55 ? `rgba(224,80,92,${.45 + v * .55})` : `rgba(165,29,45,${.35 + v * .7})`);
      g.fillRect(W - w, y + 1, w, step - 1.5);
    }
    // the thumb's edge
    g.fillStyle = 'rgba(255,217,143,.95)'; g.fillRect(W - 2, top, 2, h);
  };
  spec.on(levels => { last = levels; invalidate(); });
  document.addEventListener('visibilitychange', invalidate);
  // The feature crossfade can resize the body by a fraction of a CSS pixel
  // while the integer scroll range used by thumb() stays exactly the same.
  new ResizeObserver(() => {
    if (document.documentElement.scrollHeight !== drawnDocumentHeight) invalidate();
  }).observe(document.body);
  // scrolling with it
  const toScroll = y => { const { h, doc, vh } = thumb(); scrollTo({ top: (y / Math.max(1, H - h)) * (doc - vh), behavior: 'instant' }); };
  c.addEventListener('pointerdown', e => {
    e.preventDefault();
    const { top, h } = thumb();
    const y = e.offsetY;
    drag = { off: y >= top && y <= top + h ? y - top : h / 2 };
    toScroll(y - drag.off);
    c.setPointerCapture(e.pointerId); invalidate();
  });
  c.addEventListener('pointermove', e => { if (drag) toScroll(e.offsetY - drag.off); });
  const end = () => { drag = null; invalidate(); };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  c.addEventListener('pointerenter', () => { hover = true; invalidate(); });
  c.addEventListener('pointerleave', () => { hover = false; invalidate(); });
}
