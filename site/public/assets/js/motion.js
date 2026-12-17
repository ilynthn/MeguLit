// SPDX-License-Identifier: GPL-3.0-or-later
// Visibility belongs to the page, even for media which the intersection observer last saw on screen.
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Phones and tablets: a touch screen without hover. They get fewer layers, smaller bitmaps and one video at a time.
export const phone = matchMedia('(hover: none) and (pointer: coarse)');

// A second window can take focus without hiding this tab. The welcome dialog also
// covers the page from the entrance until the visitor dismisses it.
let blurred = false, covered = false;
const inactive = () => document.hidden || blurred || covered;

export function watchViewport(element, update, threshold = 0) {
  let seen = false, previous;
  const notify = () => {
    const visible = seen && !inactive();
    if (visible !== previous) { previous = visible; update(visible); }
  };
  const observer = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting && entry.intersectionRatio >= threshold;
    notify();
  }, { threshold });
  observer.observe(element);
  document.addEventListener('visibilitychange', notify);
  document.addEventListener('megulit:presence', notify);
  return () => {
    observer.disconnect();
    document.removeEventListener('visibilitychange', notify);
    document.removeEventListener('megulit:presence', notify);
  };
}

// Attach scroll work only while its section can be seen. Read layout once per displayed frame.
export function onVisibleScroll(element, paint) {
  let raf = 0;
  const queue = () => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); });
  };
  watchViewport(element, visible => {
    if (visible) {
      addEventListener('scroll', queue, { passive: true });
      addEventListener('resize', queue);
      queue();
    } else {
      removeEventListener('scroll', queue);
      removeEventListener('resize', queue);
      cancelAnimationFrame(raf);
      raf = 0;
    }
  });
}

// Scroll position for handlers that need nothing else: read once per displayed frame, before any of them writes,
// and handed to each. Reading scrollY in a scroll handler after another handler changed a style forces a layout.
const scrollUsers = new Set();
let scrollFrame = 0;
const scrollTick = () => { scrollFrame = 0; const y = scrollY; for (const use of scrollUsers) use(y); };
export function onScrollY(use) {
  if (!scrollUsers.size) addEventListener('scroll', () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(scrollTick); }, { passive: true });
  scrollUsers.add(use);
}

// Phones decode one video at a time: a video that starts playing stops every other one and lets go of its file and
// decoder (the poster stays, and the position is kept for when it plays again). A play event arrives a task after
// play(): when two clips start together, the first event already stopped the second clip, whose own event is then
// stale and must not stop the first one.
export function oneVideoAtATime() {
  document.addEventListener('play', e => {
    if (!phone.matches || !(e.target instanceof HTMLVideoElement)) return;
    if (e.target.paused || !e.target.getAttribute('src')) return;
    for (const v of document.querySelectorAll('video[src]')) {
      if (v === e.target) continue;
      clearTimeout(v._rel);
      v.dataset.at = String(v.currentTime || 0);
      v.pause(); v.removeAttribute('src'); v.load();
    }
  }, true);
}

// The visitor is at rest after 3 s without pointer, key or scroll input, and whenever the page is hidden.
export const atRest = () => document.documentElement.classList.contains('decor-rest');
export function onRest(update) {
  const notify = () => update(atRest());
  document.addEventListener('megulit:decor', notify);
  return () => document.removeEventListener('megulit:decor', notify);
}

export function prepareDecorations() {
  const root = document.documentElement;
  const notice = document.querySelector('.notice');
  covered = !!notice?.showModal;
  let timer = 0, until = 0;
  const rest = () => {
    const left = until - performance.now();
    if (left > 0 && !inactive() && !reducedMotion.matches) {
      timer = setTimeout(rest, left);
      return;
    }
    timer = 0;
    if (atRest()) return;
    root.classList.add('decor-rest');
    document.dispatchEvent(new Event('megulit:decor'));
  };
  const wake = () => {
    if (inactive() || reducedMotion.matches) {
      clearTimeout(timer);
      rest();
      return;
    }
    until = performance.now() + 3000;
    if (root.classList.contains('decor-rest')) {
      root.classList.remove('decor-rest');
      document.dispatchEvent(new Event('megulit:decor'));
    }
    if (!timer) timer = setTimeout(rest, 3000);
  };
  for (const event of ['pointermove', 'pointerdown', 'keydown', 'scroll']) addEventListener(event, wake, { passive: true });
  const visibility = () => { root.classList.toggle('page-hidden', document.hidden || blurred); wake(); };
  const presence = () => {
    visibility();
    document.dispatchEvent(new Event('megulit:presence'));
  };
  // Focus can move into the embedded player. Check after that transfer finishes.
  addEventListener('blur', () => setTimeout(() => {
    if (!document.hasFocus()) { blurred = true; presence(); }
  }, 0));
  addEventListener('focus', () => { blurred = false; presence(); });
  notice?.addEventListener('close', () => { covered = false; presence(); }, { once: true });
  document.addEventListener('visibilitychange', visibility);
  reducedMotion.addEventListener('change', wake);
  const zones = new IntersectionObserver(entries => {
    for (const entry of entries) entry.target.classList.toggle('decor-offscreen', !entry.isIntersecting);
  });
  document.querySelectorAll('section, header.top, footer, .ticker, .sky').forEach(zone => zones.observe(zone));
  visibility();
}
