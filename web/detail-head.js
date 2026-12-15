// SPDX-License-Identifier: GPL-3.0-or-later
/* The head of a work's page, one for games and books (2026-12-14, owner: 统一库的详情, Steam 式头部).
   A wide banner (the Steam hero on this PC, an unlocked CG, or the cover blown up and blurred), the 3D flip cover small at
   its lower left, the title over the banner, then one action bar: the primary capsule with where you are (上次 / 第 13 话)
   and a menu of other ways to start, same-size secondary capsules, the numbers, and the icons (设置 / 信息 / 收藏).
   When the bar scrolls out of the page a compact bar stays at the top with the same primary, the title and the icons.
   Everything is laid on a 12-column grid sized by the width of the page it sits in (container units), never the window,
   so the same head fits the unified library's right pane. Pages pass their own markup for the slots and keep their own
   handlers: the head only lays them out, opens its menus, keeps the 收藏 state and shows the compact bar. */

const WORDS = {
  zh: { favorite: '收藏', unfavorite: '取消收藏', settings: '设置', info: '作品资料', top: '回到顶部', more: '其他启动方式', back: '返回', favoriteFailed: '收藏没能保存，再试一次' },
  ja: { favorite: 'お気に入り', unfavorite: 'お気に入りから外す', settings: '設定', info: '作品情報', top: 'トップへ戻る', more: 'ほかの起動方法', back: '戻る', favoriteFailed: 'お気に入りを保存できませんでした。もう一度お試しください' },
  en: { favorite: 'Favorite', unfavorite: 'Remove from favorites', settings: 'Settings', info: 'Details', top: 'Back to top', more: 'Other ways to start', back: 'Back', favoriteFailed: 'Could not save the favorite. Try again.' }
};
export const detailHeadWords = locale => WORDS[locale] || WORDS.zh;

const STAR_MARK = '<svg aria-hidden="true" viewBox="0 0 12 12" class="dh-mark detail-launch-mark"><path d="M6 0c.7 3.6 2.4 5.3 6 6-3.6.7-5.3 2.4-6 6-.7-3.6-2.4-5.3-6-6 3.6-.7 5.3-2.4 6-6Z"/></svg>';
const ICONS = {
  caret: '<path d="m7 10 5 5 5-5"/>',
  gear: '<path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  back: '<path d="m14 6-6 6 6 6"/>'
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" class="dh-icon">${ICONS[name]}</svg>`;
const attrs = (values, esc) => Object.entries(values || {}).filter(([, value]) => value !== false && value != null)
  .map(([key, value]) => value === true ? ` ${key}` : ` ${key}="${esc(value)}"`).join('');

/* primary: {label, at, className, attrs, disabled}; at is where you are, drawn as a quiet second half of the capsule.
   The label is the capsule's last text, so app.js markLaunching can put 「启动中…」 in its place. */
function primaryHTML(primary, menu, esc, words, sticky = false) {
  const at = primary.at ? `<span class="dh-at" data-at="${esc(primary.at)}" aria-hidden="true"></span>` : '';
  const button = sticky
    ? `<button type="button" class="dh-primary" data-dh-proxy="primary"${primary.disabled ? ' disabled' : ''}>${STAR_MARK}<span class="dh-label">${esc(primary.label)}</span></button>`
    : `<button type="button" class="dh-primary ${primary.className || ''}"${attrs(primary.attrs, esc)}${primary.disabled ? ' disabled' : ''}>${STAR_MARK}<span class="dh-label">${esc(primary.label)}</span>${at}</button>`;
  const caret = menu ? (sticky
    ? `<button type="button" class="dh-caret" data-dh-proxy="launch" aria-label="${esc(words.more)}" title="${esc(words.more)}" aria-haspopup="menu">${icon('caret')}</button>`
    : `<details class="dh-menu" data-dh-menu="launch"><summary class="dh-caret" aria-label="${esc(words.more)}" title="${esc(words.more)}" aria-haspopup="menu">${icon('caret')}</summary><div class="dh-pop" role="menu">${menu}</div></details>`) : '';
  return `<div class="dh-primary-group${menu ? ' has-menu' : ''}">${button}${caret}</div>`;
}

function iconsHTML({ settings, info, favorite = true }, esc, words, sticky = false) {
  const gear = settings ? (sticky
    ? `<button type="button" class="dh-ico" data-dh-proxy="settings" aria-label="${esc(words.settings)}" title="${esc(words.settings)}" aria-haspopup="menu">${icon('gear')}</button>`
    : `<details class="dh-menu dh-menu-end" data-dh-menu="settings"><summary class="dh-ico" aria-label="${esc(words.settings)}" title="${esc(words.settings)}" aria-haspopup="menu">${icon('gear')}</summary><div class="dh-pop" role="menu">${settings}</div></details>`) : '';
  const infoButton = info ? `<button type="button" class="dh-ico" data-dh-info aria-label="${esc(words.info)}" title="${esc(words.info)}">${icon('info')}</button>` : '';
  const star = favorite ? `<button type="button" class="dh-ico dh-star" data-dh-favorite aria-pressed="false" aria-label="${esc(words.favorite)}" title="${esc(words.favorite)}">${icon('star')}</button>` : '';
  const up = sticky ? `<button type="button" class="dh-ico" data-dh-top aria-label="${esc(words.top)}" title="${esc(words.top)}">${icon('up')}</button>` : '';
  return `<div class="dh-icons">${up}${gear}${infoButton}${star}</div>`;
}

/* The page's head. Slots are the page's own markup (already escaped); kind is 'game' or 'book'.
   cover: the flip card markup; eyebrow / sub / tags / notes: lines; stats: {html, attrs} of the numbers' <dl>;
   primary / secondary / launchMenu / settings: the action bar; favorite: false for a work that is not in the library yet (a book in 发现). */
export function detailHeadHTML({ esc, locale, kind, back, cover, coverImage = '', coverRatio = '3 / 4', eyebrow = '', title, titleTag = 'h1', sub = '',
  tags = '', notes = '', primary, launchMenu = '', secondary = [], stats = null, settings = '', info = true, favorite = true, className = '' }) {
  const words = detailHeadWords(locale);
  const second = secondary.map(button => `<button type="button" class="dh-secondary ${button.className || ''}"${attrs(button.attrs, esc)}>${button.icon || ''}<span>${esc(button.label)}</span></button>`).join('');
  const numbers = stats ? `<dl class="dh-stats ${stats.className || ''}"${attrs(stats.attrs, esc)}>${stats.html || ''}</dl>` : '';
  return `<section class="dh ${className}" data-dh-kind="${esc(kind)}" style="--dh-cover-ratio:${esc(coverRatio)}">
    <div class="dh-banner" aria-hidden="true"><div class="dh-art dh-art-cover"${coverImage ? ` style="background-image:url(&quot;${esc(coverImage)}&quot;)"` : ''}></div><div class="dh-art dh-art-hero"></div></div>
    ${back ? `<button type="button" class="dh-back ${back.className || ''}"${attrs(back.attrs, esc)}>${icon('back')}<span>${esc(back.label || words.back)}</span></button>` : ''}
    <div class="dh-grid">
      <div class="dh-cover">${cover}</div>
      <div class="dh-title">${eyebrow ? `<div class="dh-eyebrow">${eyebrow}</div>` : ''}<${titleTag} class="dh-name">${esc(title)}</${titleTag}><p class="dh-sub">${sub}</p></div>
      <div class="dh-bar">${primaryHTML(primary, launchMenu, esc, words)}<div class="dh-actions" data-dh-actions>${second}</div>${numbers}${iconsHTML({ settings, info, favorite }, esc, words)}</div>
      <div class="dh-tags">${tags}</div>
      <div class="dh-notes">${notes}</div>
    </div>
  </section>`;
}

/* The compact bar that stays at the top once the action bar has scrolled away. It is placed first inside the page's own
   scrolling content (so position: sticky holds for the whole page) and takes no room: it only fades and slides in. */
export function detailStickyHTML({ esc, locale, title, thumb = '', primary, launchMenu = '', settings = '', info = true, favorite = true }) {
  const words = detailHeadWords(locale);
  return `<div class="dh-sticky" data-dh-sticky aria-hidden="true" inert>
    <div class="dh-sticky-in">${primaryHTML(primary, launchMenu, esc, words, true)}
      <span class="dh-sticky-work">${thumb ? `<img src="${esc(thumb)}" alt="" draggable="false">` : ''}<b>${esc(title)}</b></span>
      ${iconsHTML({ settings, info, favorite }, esc, words, true)}</div>
  </div>`;
}

const scrollerOf = element => {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return node;
  }
  return document.scrollingElement;
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Wires one head: menus, 收藏, the compact bar, the banner bleed and art. Returns dispose().
   options: {api, kind, id, locale, toast, onInfo, art: async () => 'data:…' | ''} */
export function bindDetailHead(head, { api, kind, id, locale, toast, onInfo, art, sticky } = {}) {
  const words = detailHeadWords(locale);
  const scroller = scrollerOf(head);
  const cleanups = [];
  const on = (target, type, handler, options) => { target.addEventListener(type, handler, options); cleanups.push(() => target.removeEventListener(type, handler, options)); };

  /* menus: one open at a time, placed under whatever opened them (the bar's own toggle or the compact bar's) */
  const menus = [...head.querySelectorAll('[data-dh-menu]')];
  const close = except => menus.forEach(menu => { if (menu !== except && menu.open) menu.open = false; });
  const place = (menu, anchor) => {
    const pop = menu.querySelector('.dh-pop');
    const rect = anchor.getBoundingClientRect();
    pop.style.top = Math.round(rect.bottom + 8) + 'px';
    if (menu.classList.contains('dh-menu-end')) { pop.style.left = ''; pop.style.right = Math.round(innerWidth - rect.right) + 'px'; }
    else { pop.style.right = ''; pop.style.left = Math.round(Math.min(rect.left - 8, innerWidth - pop.offsetWidth - 16)) + 'px'; }
  };
  for (const menu of menus) {
    on(menu, 'toggle', () => {
      if (!menu.open) return;
      close(menu);
      place(menu, menu.querySelector('summary').closest('.dh-primary-group') || menu.querySelector('summary'));
      /* a long list (a book's chapters) opens where you are */
      const pop = menu.querySelector('.dh-pop'), current = pop.querySelector('[aria-current]');
      if (current) pop.scrollTop = current.offsetTop - (pop.clientHeight - current.offsetHeight) / 2;
    });
    /* a plain action in a menu closes it; a switch or a picker inside it stays */
    on(menu.querySelector('.dh-pop'), 'click', event => {
      if (event.target.closest('button:not([aria-haspopup="listbox"]), a') && !event.target.closest('label, [data-dh-keep]')) menu.open = false;
    });
  }
  on(document, 'pointerdown', event => { if (!event.target.closest('.dh-menu, .dh-sticky, .select-popup')) close(); }, true);
  on(document, 'keydown', event => {
    if (event.key !== 'Escape') return;
    const open = menus.find(menu => menu.open);
    if (open) { open.open = false; open.querySelector('summary').focus(); }
  });
  on(scroller, 'scroll', () => close(), { passive: true });
  on(window, 'resize', () => close());

  /* 收藏: the star shows the saved state; a failed write puts it back and says so */
  const stars = () => [...head.querySelectorAll('[data-dh-favorite]'), ...(sticky?.querySelectorAll('[data-dh-favorite]') || [])];
  const paintStar = value => stars().forEach(star => {
    star.setAttribute('aria-pressed', String(value));
    star.title = star.ariaLabel = value ? words.unfavorite : words.favorite;
    star.setAttribute('aria-label', star.title);
  });
  let favorite = false;
  api?.('library_favorite', { kind, id }).then(state => { favorite = Boolean(state?.favorite); paintStar(favorite); }).catch(() => {});
  const toggleFavorite = async () => {
    const next = !favorite;
    favorite = next; paintStar(next);
    try { const state = await api('library_favorite_set', { kind, id, on: next }); favorite = Boolean(state?.favorite); paintStar(favorite); }
    catch { favorite = !next; paintStar(favorite); toast?.(words.favoriteFailed); }
  };
  on(head, 'click', event => {
    if (event.target.closest('[data-dh-favorite]')) void toggleFavorite();
    if (event.target.closest('[data-dh-info]')) onInfo?.();
  });

  /* the compact bar: shown while the action bar is above the top of the page; its buttons stand for the bar's own */
  if (sticky) {
    const bar = head.querySelector('.dh-bar');
    const show = value => {
      sticky.classList.toggle('is-shown', value);
      sticky.toggleAttribute('inert', !value);
      sticky.setAttribute('aria-hidden', String(!value));
    };
    const root = scroller === document.scrollingElement ? null : scroller;
    const observer = new IntersectionObserver(([entry]) => {
      const top = entry.rootBounds ? entry.rootBounds.top : 0;
      show(!entry.isIntersecting && entry.boundingClientRect.top < top);
    }, { root, threshold: 0 });
    observer.observe(bar);
    cleanups.push(() => observer.disconnect());
    on(sticky, 'click', event => {
      const proxy = event.target.closest('[data-dh-proxy]');
      if (event.target.closest('[data-dh-favorite]')) { void toggleFavorite(); return; }
      if (event.target.closest('[data-dh-info]')) { onInfo?.(); return; }
      if (event.target.closest('[data-dh-top]')) { scroller.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); return; }
      if (!proxy) return;
      const name = proxy.dataset.dhProxy;
      if (name === 'primary') { head.querySelector('.dh-bar .dh-primary')?.click(); return; }
      const menu = head.querySelector(`[data-dh-menu="${name}"]`);
      if (!menu) return;
      event.stopPropagation();
      const opening = !menu.open;
      close(menu);
      menu.open = opening;
      if (opening) requestAnimationFrame(() => place(menu, proxy.closest('.dh-primary-group') || proxy));
    });
    /* the compact primary follows the real one (disabled while it is, 启动中… while it launches) */
    const real = head.querySelector('.dh-bar .dh-primary'), copy = sticky.querySelector('.dh-primary');
    if (real && copy) {
      const sync = () => { copy.disabled = real.disabled; if (real.getAttribute('aria-busy') === 'true') copy.setAttribute('aria-busy', 'true'); else copy.removeAttribute('aria-busy'); copy.querySelector('.dh-label').textContent = real.querySelector('.dh-label')?.textContent || ''; };
      const watch = new MutationObserver(sync);
      watch.observe(real, { attributes: true, childList: true, subtree: true, characterData: true });
      cleanups.push(() => watch.disconnect());
      sync();
    }
  }

  /* the banner reaches the edges of the scrolling page, past its padding */
  const bleed = () => {
    const box = head.getBoundingClientRect(), frame = scroller === document.scrollingElement ? { left: 0, right: innerWidth } : scroller.getBoundingClientRect();
    const scrollbar = scroller === document.scrollingElement ? 0 : scroller.offsetWidth - scroller.clientWidth;
    head.style.setProperty('--dh-bleed-l', Math.max(0, Math.round(box.left - frame.left)) + 'px');
    head.style.setProperty('--dh-bleed-r', Math.max(0, Math.round(frame.right - scrollbar - box.right)) + 'px');
    const top = scroller === document.scrollingElement ? box.top + scrollY : box.top - frame.top + scroller.scrollTop;
    head.style.setProperty('--dh-bleed-t', Math.max(0, Math.round(top)) + 'px');
    /* the compact bar reaches from where its parent's content starts to the scrolling page's edges */
    if (sticky) {
      const parent = sticky.parentElement, room = parent.getBoundingClientRect(), page = getComputedStyle(parent);
      sticky.style.setProperty('--dh-bleed-l', Math.max(0, Math.round(room.left + parseFloat(page.paddingLeft) - frame.left)) + 'px');
      sticky.style.setProperty('--dh-bleed-r', Math.max(0, Math.round(frame.right - scrollbar - room.right + parseFloat(page.paddingRight))) + 'px');
    }
  };
  bleed();
  if (window.ResizeObserver) {
    const resize = new ResizeObserver(bleed);
    resize.observe(head);
    if (scroller !== document.scrollingElement) resize.observe(scroller);
    cleanups.push(() => resize.disconnect());
  }

  /* the art: shown once decoded, over the blurred cover that is there from the start */
  let alive = true;
  if (art) Promise.resolve().then(art).then(async source => {
    if (!alive || !source) return;
    const image = new Image();
    image.src = source;
    await image.decode().catch(() => {});
    if (!alive || !image.naturalWidth) return;
    const layer = head.querySelector('.dh-art-hero');
    layer.style.backgroundImage = `url("${source}")`;
    head.classList.add('has-hero');
  }).catch(() => {});
  cleanups.push(() => { alive = false; });

  return () => { for (const cleanup of cleanups.splice(0)) cleanup(); };
}

/* The art for a game: the Steam hero on this PC, else the first unlocked CG (game_cgs keeps the R18 filter), else none
   (the blurred cover stays). Books have no art of their own yet and keep the blurred cover. */
export async function gameBannerArt(api, id) {
  const steam = await api('detail_banner', { id }).catch(() => null);
  if (steam?.data) return `data:${steam.mime};base64,${steam.data}`;
  const list = await api('game_cgs', { id }).catch(() => null);
  const first = Array.isArray(list?.items) ? list.items[0] : '';
  if (!first) return '';
  const cg = await api('game_cg', { id, name: first }).catch(() => null);
  return cg?.data ? `data:${cg.mime};base64,${cg.data}` : '';
}
