// SPDX-License-Identifier: GPL-3.0-or-later
const labels = {
  zh: { strip: '页面缩略图', page: n => `第 ${n} 页` },
  ja: { strip: 'ページのサムネイル', page: n => `${n} ページ` },
  en: { strip: 'Page thumbnails', page: n => `Page ${n}` }
};
/* one page per step: 64 px tiles 8 px apart, large enough to recognise the page */
const pitch = 72;

export function bindPdfFilmstrip(ui, { locale, signal, pickPage, previewPage, readThumb, canRender }) {
  const text = labels[locale] || labels.zh;
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const strip = document.createElement('nav');
  strip.className = 'nv-pdf-filmstrip';
  strip.setAttribute('aria-label', text.strip);
  strip.hidden = strip.inert = true;
  strip.innerHTML = '<div class="nv-filmstrip-pages"><div class="nv-filmstrip-track"></div></div>';
  const row = strip.firstElementChild;
  const track = row.firstElementChild;
  const centerTile = makeTile();
  centerTile.className = 'nv-filmstrip-center';
  row.append(centerTile);
  ui.append(strip);

  const cache = new Map();
  const items = new Map();
  let page = 1, total = 0, position = 1, reverse = false, gallery = false, shown = true;
  let drag, settling, slide, preview, dragged = false, width = 0, anchor = 1;
  let frame = 0, idle = 0, pending, wheelTimer, compactTimer;
  let compacting = false;
  const clamp = number => Math.max(1, Math.min(total || 1, number));
  const direction = () => reverse ? -1 : 1;
  const selected = () => Math.round(clamp(position));

  function makeTile() {
    const button = document.createElement('button');
    button.type = 'button';
    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    button.append(image, document.createElement('span'));
    return button;
  }

  function showImage(button, number) {
    const image = button.firstElementChild;
    const src = cache.get(number);
    if (src) {
      if (image.getAttribute('src') !== src) image.src = src;
    } else image.removeAttribute('src');
  }

  function labelTile(button, number) {
    button.dataset.filmPage = number;
    button.setAttribute('aria-label', text.page(number));
    button.title = text.page(number);
    button.lastElementChild.textContent = number;
    showImage(button, number);
  }

  function scheduleThumbnail() {
    if (strip.inert || idle || pending || signal.aborted) return;
    const current = selected();
    const next = [...items.keys()].filter(number => !cache.has(number) && !items.get(number).hasAttribute('data-retiring'))
      .sort((a, b) => Math.abs(a - current) - Math.abs(b - current))[0];
    if (!next) return;
    idle = requestIdleCallback(async () => {
      idle = 0;
      if (!canRender() || strip.inert || !items.has(next)) return;
      const controller = new AbortController();
      pending = { controller, number: next };
      try {
        const src = await readThumb(next, controller.signal);
        if (src == null || controller.signal.aborted || signal.aborted) return;
        if (cache.size >= 110) cache.delete([...cache.keys()].find(number => !items.has(number)));
        cache.set(next, src);
        if (items.has(next)) showImage(items.get(next), next);
        if (Number(centerTile.dataset.filmPage) === next) showImage(centerTile, next);
      } finally {
        pending = null;
        scheduleThumbnail();
      }
    }, { timeout: 220 });
  }

  function cancelPending() {
    cancelIdleCallback(idle);
    idle = 0;
    pending?.controller.abort();
  }

  function stopMotion() {
    if (drag && row.hasPointerCapture(drag.id)) row.releasePointerCapture(drag.id);
    drag = settling = null;
    clearTimeout(wheelTimer);
    clearTimeout(compactTimer);
    wheelTimer = compactTimer = 0;
    compacting = false;
  }

  function finish(number) {
    settling = null;
    position = number;
    if (motion.matches) {
      compacting = true;
      clearTimeout(compactTimer);
      compactTimer = setTimeout(() => { compacting = false; requestPaint(); }, 190);
    }
    if (number !== page) pickPage(number);
    requestPaint();
  }

  function settle(number) {
    const to = clamp(number);
    if (!motion.matches || Math.abs(to - position) < .015) { finish(to); return; }
    settling = { from: position, to, started: performance.now(),
      duration: Math.min(370, 190 + 12 * Math.abs(to - position)) };
    requestPaint();
  }

  function paint(now) {
    frame = 0;
    if (strip.inert) return;
    if (settling) {
      const progress = Math.min(1, (now - settling.started) / settling.duration);
      position = settling.from + (settling.to - settling.from) * (1 - (1 - Math.max(0, progress)) ** 3);
      if (progress >= 1) finish(settling.to);
      else requestPaint();
    }
    const current = selected();
    const dense = Boolean(drag?.active || settling || wheelTimer);
    const radius = Math.ceil(width / (2 * pitch)) + 2;
    const first = dense ? Math.max(1, current - radius) : Math.max(1, Math.min(current - 2, total - 4));
    const last = dense ? Math.min(total, current + radius) : Math.min(total, first + 4);
    for (const [number, tile] of items) {
      if (number >= first && number <= last) continue;
      if (compacting && !dense) tile.setAttribute('data-retiring', '');
      else { tile.remove(); items.delete(number); }
    }
    // Only mount the window around the playhead. Each step is exactly one real PDF page.
    for (let number = first; number <= last; number++) {
      if (items.has(number)) continue;
      const tile = makeTile();
      labelTile(tile, number);
      track.append(tile);
      items.set(number, tile);
    }
    if (Math.abs(current - anchor) > 64) anchor = current;
    for (const [number, tile] of items) {
      const centered = number === current;
      const offset = `${(number - anchor) * pitch * direction()}px`;
      if (tile.style.left !== offset) tile.style.left = offset;
      tile.toggleAttribute('data-centered', centered);
      if (centered) tile.setAttribute('aria-hidden', 'true');
      else tile.removeAttribute('aria-hidden');
      tile.tabIndex = -1;
      if (number >= first && number <= last) tile.removeAttribute('data-retiring');
    }
    track.style.transform = `translateX(${(anchor - position) * pitch * direction()}px)`;
    if (Number(centerTile.dataset.filmPage) !== current) labelTile(centerTile, current);
    centerTile.setAttribute('aria-current', current === page ? 'page' : 'false');
    strip.toggleAttribute('data-scrubbing', dense);
    setPreview(dense && current !== page ? current : null);
    if (pending && !items.has(pending.number)) pending.controller.abort();
    scheduleThumbnail();
  }

  function requestPaint() {
    if (!frame && !strip.inert && !signal.aborted) frame = requestAnimationFrame(paint);
  }

  function setPreview(number) {
    if (preview === number) return;
    preview = number;
    previewPage(number);
  }

  function syncVisibility(animate) {
    const hidden = !(gallery && shown && total);
    if (strip.inert === hidden && (slide || strip.hidden === hidden)) {
      if (!hidden) requestPaint();
      return;
    }
    const current = slide && getComputedStyle(strip);
    const from = current && { transform: current.transform, opacity: current.opacity };
    slide?.cancel();
    slide = null;
    strip.inert = hidden;
    if (hidden) {
      stopMotion();
      cancelPending();
      position = page;
      setPreview(null);
    }
    if (!animate || !motion.matches) {
      strip.hidden = hidden;
    } else {
      strip.hidden = false;
      const distance = strip.offsetHeight + parseFloat(getComputedStyle(strip).bottom) + 8;
      const parked = { transform: `translateY(${distance}px)`, opacity: 0 };
      const rest = { transform: 'translateY(0)', opacity: 1 };
      const animation = strip.animate([from || (hidden ? rest : parked), hidden ? parked : rest], {
        duration: hidden ? 235 : 285,
        easing: hidden ? 'cubic-bezier(.55,.03,.65,.55)' : 'cubic-bezier(.18,.78,.25,1)',
        fill: 'both'
      });
      slide = animation;
      animation.onfinish = () => {
        if (slide !== animation) return;
        slide = null;
        strip.hidden = hidden;
        animation.cancel();
      };
    }
    if (!hidden) requestPaint();
  }

  row.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    stopMotion();
    dragged = false;
    drag = { id: event.pointerId, start: event.clientX, from: position, active: false };
  }, { signal });
  row.addEventListener('click', event => {
    const tile = event.target.closest('[data-film-page]');
    if (!tile || (dragged && event.detail > 0)) return;
    settle(Number(tile.dataset.filmPage));
  }, { signal });
  window.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.start;
    if (!drag.active) {
      if (Math.abs(dx) < 4) return;
      row.setPointerCapture(event.pointerId);
      drag.active = dragged = true;
    }
    position = clamp(drag.from - dx * direction() / pitch);
    requestPaint();
  }, { signal, passive: true });
  function endDrag(event) {
    if (drag?.id !== event.pointerId) return;
    const { active, from: dragStart, start: pointerStart } = drag;
    drag = null;
    if (!active) {
      if (position !== page) settle(selected());
      return;
    }
    if (event.type === 'pointercancel') { settle(page); return; }
    position = clamp(dragStart - (event.clientX - pointerStart) * direction() / pitch);
    settle(selected());
  }
  window.addEventListener('pointerup', endDrag, { signal });
  window.addEventListener('pointercancel', endDrag, { signal });
  row.addEventListener('wheel', event => {
    if (drag || event.ctrlKey || total < 2) return;
    event.preventDefault();
    settling = null;
    const delta = event.deltaX || event.deltaY;
    const pixels = delta * (event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? width : 1);
    position = clamp(position + pixels * direction() / pitch);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => { wheelTimer = 0; settle(selected()); }, 135);
    requestPaint();
  }, { signal, passive: false });
  const resize = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width;
    requestPaint();
  });
  /* 2026-12-04（店主：「底部缩略图条一直盖住页面最下面一截，鼠标移开也不收起」）：缩略图条不常驻。
     打开书时露一会儿，之后收到页面外；指针移到底部这一带、或点一下页面中间再出来，指针离开一会儿就收回去。
     指针在条上、键盘焦点在条里、正在拖动或滚动选页时不收。 */
  const PEEK = 2600, LEAVE = 900, BAND = 136;
  let near = false, retreat = 0;
  const held = () => near || strip.matches(':hover') || strip.contains(document.activeElement) || Boolean(drag?.active || settling || wheelTimer);
  function scheduleRetreat(delay) {
    clearTimeout(retreat);
    if (!shown) return;
    retreat = setTimeout(() => {
      if (held()) { scheduleRetreat(LEAVE); return; }
      shown = false;
      syncVisibility(true);
    }, delay);
  }
  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const box = ui.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY <= box.bottom && event.clientY >= box.bottom - BAND;
    if (inside === near) return;
    near = inside;
    if (!near) { scheduleRetreat(LEAVE); return; }
    if (!gallery || !total) return;
    if (!shown) { shown = true; syncVisibility(true); }
    scheduleRetreat(LEAVE);
  }, { signal, passive: true });
  /* 指针从窗口边缘直接移出（或窗口失焦）时，不会再有窗口内的 pointermove 把 near 清掉，条会一直开着 */
  const left = () => { if (!near) return; near = false; scheduleRetreat(LEAVE); };
  document.addEventListener('pointerout', event => { if (!event.relatedTarget) left(); }, { signal, passive: true });
  window.addEventListener('blur', left, { signal });

  resize.observe(row);
  motion.addEventListener('change', () => {
    if (motion.matches) return;
    slide?.finish();
    if (settling) finish(settling.to);
  }, { signal });
  signal.addEventListener('abort', () => {
    stopMotion();
    cancelPending();
    clearTimeout(retreat);
    cancelAnimationFrame(frame);
    slide?.cancel();
    resize.disconnect();
  }, { once: true });

  return {
    strip,
    get scrubbing() { return Boolean(drag?.active || settling || wheelTimer); },
    cancelPending,
    cancelInteraction() {
      stopMotion();
      cancelPending();
      setPreview(null);
    },
    toggle() {
      if (!gallery || !total) return false;
      shown = !shown;
      syncVisibility(true);
      scheduleRetreat(PEEK);
      return true;
    },
    sync(number, count, mode) {
      if ((number !== page || reverse !== mode.reverse || gallery === mode.continuous) && (drag || settling || wheelTimer)) {
        stopMotion();
      }
      page = number;
      if (!drag?.active && !settling && !wheelTimer) position = page;
      /* 刚打开这本书：露一会儿让人知道底下有缩略图 */
      if (!total && count) scheduleRetreat(PEEK);
      total = count;
      gallery = !mode.continuous;
      reverse = mode.reverse;
      syncVisibility(gallery && shown);
      scheduleThumbnail();
    }
  };
}
