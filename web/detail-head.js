// SPDX-License-Identifier: GPL-3.0-or-later
/* The head of a work's page, one for games and books (2026-12-14, owner: 统一库的详情, Steam 式头部).
   The 3D flip cover at the left right under the top bar, beside it the title and the work's tags (right under the title,
   2026-12-16 owner: 标签行和启动行对调), then one action bar: the
   primary capsule with where you are (上次 / 第 13 话) and a menu of other ways to start, same-size secondary capsules
   and the icons (设置 / 信息 / 收藏). The numbers stand in a column of their own at the right, one under another, as the
   page had them before (2026-12-16, owner: 「什么阅读字数 时间啥的还是和以前的版本一样去右边竖着放最好看」). Behind the top is the home page's own glow in the work's cover colours
   (grimoire.js paintGlow), not a banner of its own (2026-12-16, owner on 1.4.44: the blurred banner and the room above
   the cover 「丑爆了」「详情界面应该和主页一样是动态光晕的啊顶部」). No back button of its own: the title bar's ‹ › go back
   (2026-12-16, owner: 「我们顶部导航左上角都有返回了 要这个干啥啊」).
   When the bar scrolls out of the page a compact bar stays at the top with the same primary, the title and the icons.
   Everything is laid on a 12-column grid sized by the width of the page it sits in (container units), never the window,
   so the same head fits the unified library's right pane. Pages pass their own markup for the slots and keep their own
   handlers: the head only lays them out, opens its menus, keeps the 收藏 state and shows the compact bar. */

import {libraryArt,prepareTitleMark} from './library-art.js';
import {mountDifficulty} from './difficulty.js';
/* 书的头部（dh-bookhead）不画横图，只把透明书名标志放在书名那一栏，替掉书名文字（读屏照读书名）；配横图的标志离了横图不用 */
function bookTitleMark(grid, api, kind, id) {
  let active = true;
  if (api && id && kind === 'book') libraryArt(api)(id, 'book-mark').then(async art => {
    if (!active || !art?.logo || !art.independent) return;
    const mark = new Image();
    mark.alt = '';
    mark.src = art.logo;
    try {
      await mark.decode();
      if (!await prepareTitleMark(mark)) return;
    } catch { return; }
    const title = grid.querySelector('.dh-title');
    if (!active || !title) return;
    mark.className = 'dh-logo';
    title.prepend(mark);
    grid.classList.add('dh-independent');
  });
  return () => { active = false; };
}

/* The head in the library's right pane (2026-12-17, owner: 详情页统一到库 v3). A clear landscape picture across the top when the
   work has one: the store's library art on this PC first, else a VNDB screenshot rated 0 for sex and violence
   (detail_banner 'cg'). Never the cover blown up or blurred: a work without a landscape picture keeps the clear cover beside
   its title, the same layout without the picture. The cover stands at the left of the title either way. */
function libraryLandscape(head, api, kind, id) {
  const grid = head.querySelector('.dh-grid');
  if (!grid || !head.closest('.lm-detail')) return;
  const landscape = document.createElement('div');
  landscape.className = 'dh-landscape';
  landscape.setAttribute('aria-hidden','true');
  grid.prepend(landscape);
  const tabs = head.parentElement.querySelector('.detail-tabs');
  const notes = grid.querySelector('.dh-notes');
  if (tabs && notes) tabs.after(notes);
  const facts = grid.querySelector('.dh-eyebrow');
  if (facts) grid.append(facts);
  /* 小说、漫画在库里的头部（library-book-head.js）：左边是清晰的原封面，横幅里放读到的跨页，不放大封面当背景 */
  if (head.classList.contains('dh-bookhead')) return bookTitleMark(grid, api, kind, id);
  let active = true;
  /* only a picture clearly wider than tall is laid across the top */
  const paint = async (src, className = '') => {
    if (!src) return false;
    const img = new Image();
    img.alt = '';
    img.src = src;
    try { await img.decode(); } catch { return false; }
    if (!active || img.naturalWidth < img.naturalHeight * 1.2) return false;
    if (className) img.className = className;
    landscape.replaceChildren(img);
    grid.classList.add('dh-wide');
    return true;
  };
  const mark = async art => {
    const logo = new Image();
    logo.alt = '';
    logo.src = art.logo;
    try {
      await logo.decode();
      if (art.independent && !await prepareTitleMark(logo)) return;
    } catch { return; }
    if (!active) return;
    logo.className = 'dh-logo';
    landscape.append(logo);
    grid.classList.toggle('dh-independent',art.independent);
    grid.classList.add('dh-branded');
  };
  /* the work's title mark (a store logo, or a transparent one found for it) stands where the title would, picture or not */
  if (api && id && (kind === 'game' || kind === 'book')) {
    libraryArt(api)(id,kind === 'book' ? 'book-mark' : 'lead').then(async art => {
      if (!active) return;
      const wide = await paint(art?.src);
      if (!wide && kind === 'game') {
        const cg = await api('detail_banner',{ id, format:'cg' }).catch(() => null);
        if (active && cg?.data && /^image\/(jpeg|png|webp)$/.test(cg.mime)) await paint('data:' + cg.mime + ';base64,' + cg.data,'dh-cg');
      }
      if (active && art?.logo) await mark(art);
    });
  }
  return () => { active = false; };
}

const WORDS = {
  zh: { favorite: '收藏', unfavorite: '取消收藏', settings: '设置', info: '作品资料', top: '回到顶部', more: '其他启动方式', favoriteFailed: '收藏没能保存，再试一次' },
  ja: { favorite: 'お気に入り', unfavorite: 'お気に入りから外す', settings: '設定', info: '作品情報', top: 'トップへ戻る', more: 'ほかの起動方法', favoriteFailed: 'お気に入りを保存できませんでした。もう一度お試しください' },
  en: { favorite: 'Favorite', unfavorite: 'Remove from favorites', settings: 'Settings', info: 'Details', top: 'Back to top', more: 'Other ways to start', favoriteFailed: 'Could not save the favorite. Try again.' }
};
export const detailHeadWords = locale => WORDS[locale] || WORDS.zh;

export const STAR_MARK = '<svg aria-hidden="true" viewBox="0 0 12 12" class="dh-mark detail-launch-mark"><path d="M6 0c.7 3.6 2.4 5.3 6 6-3.6.7-5.3 2.4-6 6-.7-3.6-2.4-5.3-6-6 3.6-.7 5.3-2.4 6-6Z"/></svg>';
const ICONS = {
  caret: '<path d="m7 10 5 5 5-5"/>',
  gear: '<path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>'
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" class="dh-icon">${ICONS[name]}</svg>`;
const attrs = (values, esc) => Object.entries(values || {}).filter(([, value]) => value !== false && value != null)
  .map(([key, value]) => value === true ? ` ${key}` : ` ${key}="${esc(value)}"`).join('');

/* primary: {label, at, last, className, attrs, disabled}; at is where you are (第 13 话, the version it starts), drawn as a
   quiet second half of the capsule. last: {label, value, attrs}, 上次游玩 / 上次阅读 set as a two-line note right beside the
   capsule (Steam's LAST PLAYED beside PLAY), on games and books alike.
   The label is the capsule's last text, so app.js markLaunching can put 「启动中…」 in its place. */
function primaryHTML(primary, menu, esc, words, sticky = false) {
  const at = primary.at ? `<span class="dh-at" data-at="${esc(primary.at)}" aria-hidden="true"></span>` : '';
  const button = sticky
    ? `<button type="button" class="dh-primary" data-dh-proxy="primary"${primary.disabled ? ' disabled' : ''}>${STAR_MARK}<span class="dh-label">${esc(primary.label)}</span></button>`
    : `<button type="button" class="dh-primary ${primary.className || ''}"${attrs(primary.attrs, esc)}${primary.disabled ? ' disabled' : ''}>${STAR_MARK}<span class="dh-label">${esc(primary.label)}</span>${at}</button>`;
  const caret = menu ? (sticky
    ? `<button type="button" class="dh-caret" data-dh-proxy="launch" aria-label="${esc(words.more)}" title="${esc(words.more)}" aria-haspopup="menu">${icon('caret')}</button>`
    : `<details class="dh-menu" data-dh-menu="launch"><summary class="dh-caret" aria-label="${esc(words.more)}" title="${esc(words.more)}" aria-haspopup="menu">${icon('caret')}</summary><div class="dh-pop" role="menu">${menu}</div></details>`) : '';
  const last = !sticky && primary.last?.value ? `<p class="dh-last"><small>${esc(primary.last.label)}</small><span${attrs(primary.last.attrs, esc)}>${esc(primary.last.value)}</span></p>` : '';
  return `<div class="dh-primary-group${menu ? ' has-menu' : ''}">${button}${caret}</div>${last}`;
}

/* a title with a subtitle between dashes or after a colon (「無職転生　- 異世界行ったら本気だす -」, 「ATRI -My Dear Moments-」)
   is set as the title and a smaller line under it, instead of breaking wherever the width runs out */
export function splitTitle(title) {
  const text = String(title || '').trim();
  const match = /^(.+?)[\s\u3000]+[-‐－―–—~〜～][\s\u3000]*(.+?)[\s\u3000]*[-‐－―–—~〜～]?$/u.exec(text)
    || /^(.+?)[\s\u3000]*[:：][\s\u3000]+(.+)$/u.exec(text) || /^(.+?)：(.+)$/u.exec(text);
  return match && [...match[1]].length >= 3 && [...match[2]].length >= 2 ? [match[1], match[2]] : [text, ''];
}
const nameHTML = (title, esc) => {
  const [main, sub] = splitTitle(title);
  return sub ? `${esc(main)}<span class="dh-name-sub">${esc(sub)}</span>` : esc(main);
};

/* the tabs of every work's page, in one order (2026-12-16, owner: one detail page for games, novels and manga), drawn as the
   library's segmented control (.mg-seg, 2026-12-17);
   a page passes those that have something for its kind. tabs: [{id, label, value?}], value is what the page's own attribute holds */
const TAB_ORDER = ['overview', 'activity', 'sessions', 'words', 'sentences', 'progress', 'archive', 'memories', 'flowchart'];
export function detailTabsHTML({ esc, tabs, current, attr = 'data-detail-tab', className = '' }) {
  const shown = tabs.filter(tab => TAB_ORDER.includes(tab.id)).sort((a, b) => TAB_ORDER.indexOf(a.id) - TAB_ORDER.indexOf(b.id));
  return `<div class="settings-page-tabs detail-tabs mg-seg ${className}" role="tablist">${shown.map(tab =>
    `<button type="button" role="tab" ${attr}="${esc(tab.value ?? tab.id)}" aria-selected="${tab.id === current}">${esc(tab.label)}</button>`).join('')}</div>`;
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
export function detailHeadHTML({ esc, locale, kind, cover, coverRatio = '3 / 4', eyebrow = '', title, titleTag = 'h1', sub = '',
  tags = '', notes = '', primary, launchMenu = '', secondary = [], stats = null, settings = '', info = true, favorite = true, className = '' }) {
  const words = detailHeadWords(locale);
  const second = secondary.map(button => `<button type="button" class="dh-secondary ${button.className || ''}"${attrs(button.attrs, esc)}>${button.icon || ''}<span>${esc(button.label)}</span></button>`).join('');
  const numbers = stats ? `<dl class="dh-stats ${stats.className || ''}"${attrs(stats.attrs, esc)}>${stats.html || ''}</dl>` : '';
  return `<section class="dh ${className}" data-dh-kind="${esc(kind)}" style="--dh-cover-ratio:${esc(coverRatio)}">
    <div class="dh-grid">
      <div class="dh-cover">${cover}</div>
      <div class="dh-title">${eyebrow ? `<div class="dh-eyebrow">${eyebrow}</div>` : ''}<${titleTag} class="dh-name" aria-label="${esc(title)}">${nameHTML(title, esc)}</${titleTag}><p class="dh-sub">${sub}</p></div>
      <div class="dh-tags">${tags}</div>
      <div class="dh-bar">${primaryHTML(primary, launchMenu, esc, words)}<div class="dh-actions" data-dh-actions>${second}</div>${iconsHTML({ settings, info, favorite }, esc, words)}</div>
      <div class="dh-notes">${notes}</div>
      ${numbers}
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
  // The library scrolls its right pane. Avoid flushing styles while the detail is still being built.
  if (element.parentElement?.matches('.lm-main > .lm-detail')) return element.parentElement.parentElement;
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return node;
  }
  return document.scrollingElement;
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Wires one head: menus, 收藏, the compact bar and the glow. Returns dispose().
   options: {api, kind, id, locale, toast, onInfo, sticky, glow: the cover whose colours the home glow takes ('' for none yet)} */
export function bindDetailHead(head, { api, kind, id, locale, toast, onInfo, sticky, glow = '' } = {}) {
  const words = detailHeadWords(locale);
  const scroller = scrollerOf(head);
  const cleanups = [];
  // An untouched cover has no animation frame to notice it left the page.
  const stopTilt = head.querySelector('.dh-cover .tv-holo')?.__tiltStop;
  if (stopTilt) cleanups.push(stopTilt);
  const disposeLandscape = libraryLandscape(head, api, kind, id);
  if (disposeLandscape) cleanups.push(disposeLandscape);
  /* 难度是数字那一列里的一格，查到才有 */
  let open = true;
  cleanups.push(() => { open = false; });
  /* 库里的小说页在接线之前就把这一列挪进了右侧资料栏（placeWorkPanel） */
  const numbers = head.querySelector('.dh-stats') || panels.get(head)?.querySelector('.dh-stats');
  if (id) void mountDifficulty(numbers, { api, item: kind + ':' + id, locale, isCurrent: () => open });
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

  /* the compact bar reaches from where its parent's content starts to the scrolling page's edges, past its padding */
  if (sticky) {
    const bleed = () => {
      const frame = scroller === document.scrollingElement ? { left: 0, right: innerWidth } : scroller.getBoundingClientRect();
      const scrollbar = scroller === document.scrollingElement ? 0 : scroller.offsetWidth - scroller.clientWidth;
      const parent = sticky.parentElement, room = parent.getBoundingClientRect(), page = getComputedStyle(parent);
      sticky.style.setProperty('--dh-bleed-l', Math.max(0, Math.round(room.left + parseFloat(page.paddingLeft) - frame.left)) + 'px');
      sticky.style.setProperty('--dh-bleed-r', Math.max(0, Math.round(frame.right - scrollbar - room.right + parseFloat(page.paddingRight))) + 'px');
    };
    // The first observation runs after layout and before paint, with the actual scrollbar width.
    if (window.ResizeObserver) {
      const resize = new ResizeObserver(bleed);
      resize.observe(head);
      if (scroller !== document.scrollingElement) resize.observe(scroller);
      cleanups.push(() => resize.disconnect());
    } else bleed();
  }

  /* the top: the home page's glow (one layer under the top bar, grimoire.js) in this work's cover colours, let go with the page */
  paintDetailGlow(glow);
  cleanups.push(() => { void glowModule().then(module => module.stopGlow()).catch(() => {}); });

  return () => { for (const cleanup of cleanups.splice(0)) cleanup(); };
}

/* grimoire.js is the home page's module; it is loaded when the glow is wanted, so this file stays importable on its own */
const glowModule = () => import('./grimoire.js');
/* paints the glow in a cover's colours; a page whose cover arrives later (a book found in 发现) calls it again */
export function paintDetailGlow(cover) {
  if (!cover) return;
  void glowModule().then(module => module.paintGlow(cover)).catch(() => {});
}

// Move the live statistics (including updates from enrichment) as one unit across tab renders.
const panels = new WeakMap();
export function placeWorkPanel(root, overview, records, story) {
  const head = root.querySelector('.dh');
  if (!head?.closest('.lm-detail')) return;
  let panel = panels.get(head);
  if (!panel) {
    panel = document.createElement('section');
    panel.className = 'work-meta';
    panels.set(head,panel);
    for (const node of head.querySelectorAll('.dh-stats,.dh-tags,.dh-eyebrow')) panel.append(node);
    const link = tab => {
      const original = root.querySelector('[data-detail-tab="'+tab+'"],[data-nv-tab="'+tab+'"]');
      if (!original) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'work-link';
      const name = document.createElement('strong');
      name.textContent = original.textContent;
      const value = document.createElement('span');
      button.append(name,value);
      button.onclick = () => original.click();
      panel.append(button);
      return value;
    };
    const experience = root.querySelector('[data-xp-work]');
    if (experience) panel.append(experience);
    const location = root.querySelector('.nv-file-row');
    if (location) panel.append(location);
    const sessions = link('sessions'), words = link('words'), progress = link('progress');
    Promise.resolve().then(()=>typeof records === 'function' ? records() : records).then(data => {
      const start = data?.sessions?.[0]?.started_at;
      if (sessions && start) sessions.textContent = new Date(start*1000).toLocaleDateString(document.documentElement.lang || undefined);
      if (words) words.textContent = (data?.words || []).slice(0,4).map(x => x.spelling).filter(Boolean).join(' · ');
      /* 进度：排在最前的来源（services/game-progress.cjs 的 rank），总数未知时只写完成数 */
      const reached = data?.game?.progress?.[0];
      if (progress && reached) progress.textContent = reached.total > 0 ? reached.done + ' / ' + reached.total : String(reached.done);
    }).catch(() => {});
    if (story) {
      const strip = link('memories');
      if (strip) story(strip,panel).catch(() => {});
    }
  }
  let aside = overview.querySelector('.detail-aside');
  if (!aside) {
    aside = document.createElement('aside');
    aside.className = 'detail-aside';
    overview.classList.remove('is-single');
    overview.append(aside);
  }
  aside.prepend(panel);
}
