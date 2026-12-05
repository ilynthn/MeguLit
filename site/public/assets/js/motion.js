// SPDX-License-Identifier: GPL-3.0-or-later
// Visibility belongs to the page, even for media which the intersection observer last saw on screen.
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function watchViewport(element, update, threshold = 0) {
  let seen = false, previous;
  const notify = () => {
    const visible = seen && !document.hidden;
    if (visible !== previous) { previous = visible; update(visible); }
  };
  const observer = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting && entry.intersectionRatio >= threshold;
    notify();
  }, { threshold });
  observer.observe(element);
  document.addEventListener('visibilitychange', notify);
  return () => {
    observer.disconnect();
    document.removeEventListener('visibilitychange', notify);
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

// The visitor is at rest after 3 s without pointer, key or scroll input, and whenever the page is hidden.
export const atRest = () => document.documentElement.classList.contains('decor-rest');
export function onRest(update) {
  const notify = () => update(atRest());
  document.addEventListener('megulit:decor', notify);
  return () => document.removeEventListener('megulit:decor', notify);
}

export function prepareDecorations() {
  const root = document.documentElement;
  let timer = 0, until = 0;
  const rest = () => {
    const left = until - performance.now();
    if (left > 0 && !document.hidden && !reducedMotion.matches) {
      timer = setTimeout(rest, left);
      return;
    }
    timer = 0;
    root.classList.add('decor-rest');
    document.dispatchEvent(new Event('megulit:decor'));
  };
  const wake = () => {
    if (document.hidden || reducedMotion.matches) {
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
  const visibility = () => { root.classList.toggle('page-hidden', document.hidden); wake(); };
  document.addEventListener('visibilitychange', visibility);
  reducedMotion.addEventListener('change', wake);
  const zones = new IntersectionObserver(entries => {
    for (const entry of entries) entry.target.classList.toggle('decor-offscreen', !entry.isIntersecting);
  });
  document.querySelectorAll('section, header.top, footer, .ticker, .sky').forEach(zone => zones.observe(zone));
  visibility();
}
