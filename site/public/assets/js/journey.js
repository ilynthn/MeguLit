// SPDX-License-Identifier: GPL-3.0-or-later
// Below the hero, the path from download to learning: six text steps scroll past one sticky frame. The step in the middle
// of the screen picks what the frame shows and which chapter (download / keep / learn) the bar above marks. Everything is
// driven by IntersectionObserver, so nothing runs while the page sits still; only the current step's clip plays, and only
// while the frame can be seen. Reduced motion lays the steps out flat, each beside its own picture, with no autoplay.
import { phone, reducedMotion, watchViewport } from './motion.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function journey() {
  const root = $('.journey');
  if (!root) return;
  const steps = $$('.jr-step', root), shots = $$('.jr-shot', root), links = $$('.jr-bar a', root), line = $('.jr-line', root);
  const frame = $('.jr-frame', root), bar = $('.jr-bar', root);
  const clip = k => shots[k]?.querySelector('video');
  for (const v of $$('video', root)) v.poster = v.dataset.poster;

  if (reducedMotion.matches) {
    root.classList.add('flat');
    for (const s of steps) { const shot = shots[+s.dataset.k]; if (shot) s.append(shot); }
    return;
  }

  let current = -1, frameSeen = false;
  // a clip that is not needed lets go of its file a little later (at once on a phone, which decodes one video at a time)
  const release = v => {
    v.pause();
    clearTimeout(v._rel);
    const drop = () => { if (!v.getAttribute('src')) return; v.dataset.at = String(v.currentTime || 0); v.removeAttribute('src'); v.load(); };
    if (phone.matches) drop(); else v._rel = setTimeout(drop, 4000);
  };
  const play = () => {
    shots.forEach((s, k) => { const v = clip(k); if (v && (k !== current || !frameSeen || reducedMotion.matches)) release(v); });
    const v = clip(current);
    if (!v || !frameSeen || reducedMotion.matches) return;
    clearTimeout(v._rel);
    if (!v.getAttribute('src')) { v.src = v.dataset.src; if (v.dataset.at) v.currentTime = Number(v.dataset.at); }
    v.play().catch(() => {});
  };
  const mark = () => {
    const ch = steps[current]?.dataset.ch;
    for (const a of links) a.toggleAttribute('data-on', a.dataset.ch === ch);
    const on = links.find(a => a.dataset.ch === ch);
    if (on && line) line.style.transform = `translateX(${on.offsetLeft}px) scaleX(${on.offsetWidth})`;
  };
  const show = k => {
    if (k === current) return;
    current = k;
    shots.forEach((s, i) => s.classList.toggle('on', i === k));
    steps.forEach((s, i) => s.classList.toggle('on', i === k));
    mark();
    play();
  };

  /* The bands are in pixels of the screen's height: the specification resolves a percentage rootMargin against the root's
     width, so '-45%' top and bottom on a landscape screen would leave no band at all. A height change (window resize, a
     phone's address bar) rebuilds them. */
  let watchers = [], watchedH = 0;
  const watch = () => {
    const h = innerHeight;
    if (h === watchedH) return;
    watchedH = h;
    for (const o of watchers) o.disconnect();
    const band = Math.round(h * .45);
    // the step crossing the middle band of the screen is the current one
    const middle = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) show(+e.target.dataset.k); }, { rootMargin: `-${band}px 0px -${band}px 0px` });
    for (const s of steps) middle.observe(s);
    // the chapter bar shows once the steps reach the top of the screen, and goes with them
    const top = new IntersectionObserver(([e]) => bar.classList.toggle('in', e.isIntersecting), { rootMargin: `0px 0px -${Math.round(h * .86)}px 0px` });
    top.observe($('.jr-grid', root));
    watchers = [middle, top];
  };
  let resizing = 0;
  addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(watch, 150); });
  watch();
  watchViewport(frame, seen => { frameSeen = seen; play(); });
  reducedMotion.addEventListener('change', play);
  show(0);
  addEventListener('megulit:lang', mark);
}
