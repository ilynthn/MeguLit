// SPDX-License-Identifier: GPL-3.0-or-later
// Second motion layer. Original code; the ideas follow patterns seen on React Bits (scroll velocity, card stack,
// scroll reveal) and Aceternity UI (sticky scroll reveal, tracing beam, lamp, glowing edges).
import { atRest, onRest, phone, reducedMotion, watchViewport } from './motion.js';
import { animate, utils } from '../vendor/animejs-4.5.0/anime.esm.min.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export function run({ reduce, finePointer }) {
  featureSwitcher();
  deck(reduce);
  if (reduce) return;
  velocityTicker();
  revealWords();
  if (finePointer) glowEdges();
}

// ---- Feature switcher: one stage, six real clips; plays through them, or pick one ---------------------------------
function featureSwitcher() {
  const root = $('.feat');
  if (!root) return;
  const tabs = $$('.ft', root), items = $$('.feat-item', root);
  const MIN = 4800; // ms each feature stays up, short clips loop until then
  let cur = 0, visible = false, auto = true, parked = false, shown = 0;
  // the auto-advance clock: time already spent on this feature, and when it last started running (0 while stopped)
  let spent = 0, since = 0, clock = 0;
  const vids = i => $$('video', items[i]);
  const playVisible = restart => {
    for (const v of vids(cur)) {
      if (!v.poster) v.poster = v.dataset.poster;
      clearTimeout(v._rel);
      if (reducedMotion.matches) continue;
      if (!v.getAttribute('src')) {
        v.src = v.dataset.src;
        if (!restart && v.dataset.at) v.currentTime = Number(v.dataset.at);
      }
      if (restart) v.currentTime = 0;
      v.play().catch(() => {});
    }
  };
  const span = () => { const v = vids(cur)[0]; return Math.max(MIN, v && v.duration ? v.duration * 1000 : MIN); };
  // The bar steps 8 times a second on its own layer. A display-rate loop here (rAF, a running CSS or Web Animation, or
  // requestVideoFrameCallback) kept the whole page producing frames at the screen's refresh rate.
  const step = () => {
    const p = Math.min(1, (spent + performance.now() - since) / span());
    tabs[cur].style.setProperty('--p', p.toFixed(3));
    if (p >= 1) { stopClock(); next(); }
  };
  const runClock = () => { if (since || !auto || parked) return; since = performance.now(); clock = setInterval(step, 125); };
  const stopClock = () => { if (since) spent += performance.now() - since; since = 0; clearInterval(clock); };
  // After a whole round with nobody moving, stay on this feature: its clip plays to its end and keeps that frame.
  const next = () => {
    if (atRest() && shown >= tabs.length) { parked = true; return; }
    show((cur + 1) % tabs.length);
  };
  const show = (i, focus) => {
    tabs.forEach((t, k) => { const on = k === i; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; t.style.setProperty('--p', '0'); });
    items.forEach((it, k) => it.classList.toggle('on', k === i));
    // Keep the outgoing frame during the crossfade, then release its decoder.
    if (cur !== i) for (const v of vids(cur)) {
      v.pause(); clearTimeout(v._rel);
      v._rel = setTimeout(() => { if (v.getAttribute('src')) { v.removeAttribute('src'); v.load(); } }, 900);
    }
    cur = i; parked = false; shown++;
    stopClock(); spent = 0;
    if (focus) tabs[i].focus();
    if (visible) playVisible(true);
    if (visible && !reducedMotion.matches) runClock();
  };
  for (const it of items) for (const v of $$('video', it)) v.addEventListener('ended', () => {
    if (visible && !reducedMotion.matches && items[cur] === it && !parked && (auto || !atRest())) { v.currentTime = 0; v.play().catch(() => {}); }
  });
  const pick = (i, focus) => { auto = false; show(i, focus); tabs[cur].style.setProperty('--p', '1'); };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(i));
    t.addEventListener('keydown', e => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (step) { e.preventDefault(); pick((i + step + tabs.length) % tabs.length, true); }
    });
  });
  // Coming back: a parked round moves on, a picked clip that ran to its end plays again.
  const resume = () => {
    if (parked) show((cur + 1) % tabs.length);
    else if (!auto) for (const v of vids(cur)) if (v.paused && v.getAttribute('src')) v.play().catch(() => {});
  };
  onRest(rest => {
    if (rest) return;
    shown = 0;
    if (visible && !reducedMotion.matches) resume();
  });
  const sync = () => {
    if (visible) playVisible(false);
    if (visible && !reducedMotion.matches) {
      runClock();
      if (!atRest()) resume();
    } else {
      stopClock();
      for (const v of vids(cur)) {
        v.pause();
        clearTimeout(v._rel);
        const release = () => {
          if (!v.getAttribute('src')) return;
          v.dataset.at = String(v.currentTime);
          v.removeAttribute('src'); v.load();
        };
        if (reducedMotion.matches || phone.matches) release();
        else v._rel = setTimeout(release, 4000);
      }
    }
  };
  watchViewport(root, seen => { visible = seen; sync(); }, .35);
  reducedMotion.addEventListener('change', sync);
  show(0);
}

// ---- Anki deck: drag the top card away to send it to the back, click to flip it to the scene ----------------------
function deck(reduce) {
  const root = $('.deck');
  if (!root) return;
  let order = $$('.dcard', root);
  const place = (instant) => {
    order.forEach((c, p) => {
      c.toggleAttribute('data-top', p === 0);
      c.style.zIndex = String(20 - p);
      const to = { x: p * 18, y: p * -10, rotate: p * 3.2, scale: 1 - p * .05, opacity: p > 3 ? 0 : 1 };
      if (instant || reduce) utils.set(c, to);
      else animate(c, { ...to, duration: 650, ease: 'outElastic(1, .75)' });
    });
  };
  place(true);
  const next = (dir = 1) => {
    const top = order[0];
    const out = { x: dir * Math.min(root.clientWidth * 1.3, 560), y: -40, rotate: dir * 24, opacity: 0 };
    const done = () => {
      top.querySelector('.dc-inner').classList.remove('flipped');
      order = [...order.slice(1), top];
      utils.set(top, { x: 60, y: -40, rotate: 10, scale: .8, opacity: 0 });
      place(false);
    };
    if (reduce) { done(); return; }
    animate(top, { ...out, duration: 380, ease: 'in(2)', onComplete: done });
  };
  const flip = () => order[0].querySelector('.dc-inner').classList.toggle('flipped');

  let drag = null;
  root.addEventListener('pointerdown', e => {
    const card = e.target.closest('.dcard');
    if (!card || card !== order[0]) return;
    drag = { card, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false, t: performance.now(), vx: 0, lx: e.clientX };
    card.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove', e => {
    if (!drag) return;
    drag.dx = e.clientX - drag.x0; drag.dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(drag.dx, drag.dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    const now = performance.now();
    drag.vx = (e.clientX - drag.lx) / Math.max(1, now - drag.t) * 1000; drag.lx = e.clientX; drag.t = now;
    utils.set(drag.card, { x: drag.dx, y: drag.dy * .6, rotate: drag.dx * .06, scale: 1.03 });
  });
  const end = () => {
    if (!drag) return;
    const { card, dx, moved, vx } = drag;
    drag = null;
    if (!moved) { flip(); return; }
    if (Math.abs(dx) > 90 || Math.abs(vx) > 650) next(Math.sign(dx || vx) || 1);
    else animate(card, { x: 0, y: 0, rotate: 0, scale: 1, duration: 700, ease: 'outElastic(1, .6)' });
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  root.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); next(1); }
  });
}

// ---- Ticker that answers the scroll: faster when you scroll, reversed when you scroll up, leaning with speed -----
function velocityTicker() {
  const tracks = $$('.tk-track');
  if (!tracks.length) return;
  document.documentElement.classList.add('fx-vel');
  const state = tracks.map((el, i) => ({ el, x: 0, dir: i % 2 ? 1 : -1, w: 0, fling: 0 }));
  const measure = () => state.forEach(s => { s.w = s.el.scrollWidth / 2; });
  measure();
  addEventListener('resize', measure);
  new ResizeObserver(measure).observe(tracks[0]);
  let lastY = scrollY, lastT = performance.now(), smooth = 0, skew = 0, visible = false, raf = 0;
  // drag the bands with the pointer
  let drag = null;
  const ticker = $('.ticker');
  ticker.style.pointerEvents = 'auto';
  ticker.addEventListener('pointerdown', e => { drag = { x: e.clientX, v: 0, t: performance.now() }; ticker.setPointerCapture(e.pointerId); });
  ticker.addEventListener('pointermove', e => {
    if (!drag) return;
    const now = performance.now(), dx = e.clientX - drag.x;
    state.forEach(s => { s.x += dx; });
    drag.v = dx / Math.max(1, now - drag.t) * 1000; drag.x = e.clientX; drag.t = now;
  });
  const release = () => { if (!drag) return; state.forEach(s => { s.fling = clamp(drag.v, -4000, 4000); }); drag = null; };
  ticker.addEventListener('pointerup', release);
  ticker.addEventListener('pointercancel', release);

  const frame = now => {
    const dt = Math.min(.05, (now - lastT) / 1000); lastT = now;
    const v = (scrollY - lastY) / Math.max(dt, .001); lastY = scrollY;
    smooth += (v - smooth) * (1 - Math.exp(-dt / .12));
    const factor = smooth / 1000 * 4;
    const sense = factor < 0 ? -1 : 1;
    skew += (clamp(smooth / 90, -11, 11) - skew) * (1 - Math.exp(-dt / .11));
    for (const s of state) {
      if (!drag) s.x += s.dir * sense * 70 * dt * (1 + Math.abs(factor));
      s.x += s.fling * dt;
      s.fling *= Math.exp(-dt / .42);
      if (Math.abs(s.fling) < 4) s.fling = 0;
      if (s.w) s.x = ((s.x % s.w) - s.w) % s.w;
      s.el.style.transform = `translate3d(${s.x.toFixed(1)}px,0,0) skewX(${(skew * s.dir).toFixed(2)}deg)`;
    }
    raf = requestAnimationFrame(frame);
  };
  const sync = () => {
    const active = visible && !document.documentElement.classList.contains('decor-rest') && !reducedMotion.matches;
    if (active && !raf) { lastY = scrollY; lastT = performance.now(); raf = requestAnimationFrame(frame); }
    if (!active) { cancelAnimationFrame(raf); raf = 0; }
  };
  watchViewport(ticker, seen => { visible = seen; sync(); });
  document.addEventListener('megulit:decor', sync);
}

// ---- Statement that sharpens piece by piece as it scrolls through the viewport ----------------------------------
function revealWords() {
  const els = $$('.reveal-words');
  if (!els.length) return;
  const split = el => {
    const text = el.textContent;
    el.setAttribute('aria-label', text);
    el.replaceChildren(...(text.match(/[A-Za-z0-9’'.,\-]+|\s+|./gu) || []).map(t => {
      if (/^\s+$/.test(t)) return document.createTextNode(t);
      const s = document.createElement('span');
      s.className = 'rw'; s.setAttribute('aria-hidden', 'true'); s.textContent = t;
      return s;
    }));
  };
  els.forEach(split);
  addEventListener('megulit:lang', () => { els.forEach(split); paint(); });
  let raf = 0;
  const visible = new Set();
  const paint = () => {
    raf = 0;
    // every box is read before any piece is written, so the writes cannot force a layout per element
    const boxes = [...visible].map(el => [el, el.getBoundingClientRect()]);
    for (const [el, r] of boxes) {
      const p = clamp((innerHeight * .88 - r.top) / (r.height + innerHeight * .45));
      const pieces = el.children, n = pieces.length, k = 10;
      for (let i = 0; i < n; i++) {
        const t = clamp((p * (n + k) - i) / k);
        pieces[i].style.opacity = (.12 + .88 * t).toFixed(3);
        pieces[i].classList.toggle('hot', t > .15 && t < .85);
      }
    }
  };
  for (const el of els) watchViewport(el, seen => {
    if (seen) { visible.add(el); paint(); }
    else visible.delete(el);
  });
  addEventListener('scroll', () => { if (visible.size && !raf) raf = requestAnimationFrame(paint); }, { passive: true });
  paint();
}

// ---- Glowing edges: the border lights up on the side nearest the pointer ------------------------------------------
function glowEdges() {
  const els = $$('.card, .dl-main');
  for (const el of els) { const g = document.createElement('span'); g.className = 'glow-edge'; g.setAttribute('aria-hidden', 'true'); el.append(g); }
  let raf = 0, px = -1e4, py = -1e4;
  const visible = new Set();
  for (const el of els) watchViewport(el, seen => {
    if (seen) visible.add(el);
    else { visible.delete(el); el.style.removeProperty('--glow-o'); }
  });
  const paint = () => {
    raf = 0;
    const boxes = [...visible].map(el => [el, el.getBoundingClientRect()]);
    for (const [el, r] of boxes) {
      const near = px > r.left - 80 && px < r.right + 80 && py > r.top - 80 && py < r.bottom + 80;
      el.style.setProperty('--glow-o', near ? '1' : '0');
      if (near) el.style.setProperty('--glow-a', `${(Math.atan2(py - (r.top + r.height / 2), px - (r.left + r.width / 2)) * 180 / Math.PI + 90).toFixed(1)}deg`);
    }
  };
  const queue = () => { if (visible.size && px !== -1e4 && !raf) raf = requestAnimationFrame(paint); };
  addEventListener('pointermove', e => { px = e.clientX; py = e.clientY; queue(); }, { passive: true });
  addEventListener('scroll', queue, { passive: true });
}
