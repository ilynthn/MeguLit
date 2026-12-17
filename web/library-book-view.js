// SPDX-License-Identifier: GPL-3.0-or-later
/* 库里只筛出小说或只筛出漫画、没有选中任何一本时，右栏的样子（2026-12-17，店主选定 v4 稿：小说「翻开的书」，漫画「系列大格」）。
   小说：读过的几本摊开放在上面，左边是真封面，右边一张纸印着读到的那一段（novel_progress_excerpt；网文正文不缓存时是这一话的标题页），
   下面一排是其余的书。漫画：一个系列占一大格，上次读到的跨页（pdf.js 渲染，清晰，只用渐变压暗）做横幅，各卷站在横幅下沿。
   封面一律用原图，不放大超过原图高度，不垫模糊；没有封面的是一张素纸，竖排书名和作者。
   这里只排版；打开一本交给库原来的 data-open-book，封面按库原来的 data-cover 懒加载。 */

/* 样式随模块进来（和 library-manage.css 一样，不改 index.html） */
if (typeof document !== 'undefined' && !document.querySelector('link[data-library-book-view]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'library-book-view.css'; link.dataset.libraryBookView = '';
  document.head.append(link);
}

import { itemKey } from './library-items.js';

const WORDS = {
  zh: {
    continue: '接着读', rest: '其余的小说', readTo: p => `读到 ${p}%`, atChapter: t => `读到${t}`, opened: '翻开过，从头开始', unread: '还没读',
    volume: n => `第 ${n} 卷`, volumes: n => `库里有 ${n} 卷`, atPage: (v, p) => `${v}读到第 ${p} 页`, atPercent: (v, p) => `${v}读到 ${p}%`, singles: '单本'
  },
  en: {
    continue: 'Continue reading', rest: 'More novels', readTo: p => `${p}% read`, atChapter: t => `At ${t}`, opened: 'Opened, at the start', unread: 'Not started',
    volume: n => `Vol. ${n}`, volumes: n => `${n} ${n === 1 ? 'volume' : 'volumes'} here`, atPage: (v, p) => `${v}: page ${p}`, atPercent: (v, p) => `${v}: ${p}% read`, singles: 'Single volumes'
  },
  ja: {
    continue: '続きを読む', rest: 'ほかの小説', readTo: p => `${p}% まで読んだ`, atChapter: t => `${t}まで読んだ`, opened: '開いただけ（冒頭から）', unread: '未読',
    volume: n => `第${n}巻`, volumes: n => `${n} 巻あり`, atPage: (v, p) => `${v}は ${p} ページまで`, atPercent: (v, p) => `${v}は ${p}% まで`, singles: '単巻'
  }
};
export const bookViewWords = locale => WORDS[locale] || WORDS.zh;

const STAGE = [300, 248, 248], SHELF = 168, VOLUME = 200, CURRENT_VOLUME = 236, BANNER = 440;
const percent = book => Math.max(1, Math.round((book.progress || 0) * 100));
const byRecent = (a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0);

/* 漫画按系列分：书架的摞（手动和自动，book-stacks.js）优先；其余按书名里的卷号（服务给的 volume.key）凑，两卷以上算一个系列。
   系列按最近读过的排在前面，卷按卷号排。库的详情页「这个系列」也用它。
   standalone：用户从摞里拆出来单放的书（书架布局的 standalone，可能记的是某个版本的 id），不再按卷号凑回系列。 */
export function comicSeries(books, stacks = [], standalone = new Set()) {
  const alone = book => standalone.has(book.bookId) || (book.editions || []).some(edition => standalone.has(edition.id));
  const comics = books.filter(book => book.kind === 'comic');
  const byId = new Map(comics.map(book => [book.bookId, book]));
  const taken = new Set(), series = [];
  for (const stack of stacks) {
    const members = (stack.books || []).map(id => byId.get(id)).filter(book => book && !taken.has(book.bookId));
    if (members.length < 2) continue;
    members.forEach(book => taken.add(book.bookId));
    series.push({ key: 'stack:' + stack.id, title: stack.title, books: members });
  }
  const loose = new Map();
  for (const book of comics) {
    if (taken.has(book.bookId) || !book.volume?.key || alone(book)) continue;
    if (!loose.has(book.volume.key)) loose.set(book.volume.key, { key: 'volume:' + book.volume.key, title: book.volume.name, books: [] });
    loose.get(book.volume.key).books.push(book);
  }
  for (const group of loose.values()) {
    if (group.books.length < 2) continue;
    group.books.forEach(book => taken.add(book.bookId));
    series.push(group);
  }
  for (const group of series) {
    group.books.sort((a, b) => (a.volume?.number ?? Infinity) - (b.volume?.number ?? Infinity) || a.title.localeCompare(b.title, 'ja', { numeric: true }));
    group.last = Math.max(0, ...group.books.map(book => book.lastPlayedAt || 0));
    group.current = [...group.books].filter(book => book.opened).sort(byRecent)[0] || null;
  }
  series.sort((a, b) => b.last - a.last || a.title.localeCompare(b.title, 'ja'));
  return { series, singles: comics.filter(book => !taken.has(book.bookId)) };
}

/* 封面：库的懒加载按 data-cover 填图；没有封面是一张素纸 */
function cover(book, height, esc, className = '') {
  const style = `--lbv-h:${height}px`;
  if (!book.cover) return `<span class="lbv-none ${className}" style="${style}"><b>${esc(book.title)}</b>${book.author ? `<i>${esc(book.author)}</i>` : ''}</span>`;
  return `<span class="lbv-cv ${className}" style="${style}"><img data-cover="${esc(book.id)}" alt="" decoding="async"></span>`;
}

/* 和库原来的卡一样能多选、右键、拖进收藏夹：带上 data-drag 和 draggable（library-manage.js 认 [data-drag]） */
const manage = (book, esc) => `data-open-book="${esc(book.bookId)}" draggable="true" data-drag="${esc(itemKey(book))}"`;
/* 读到的位置：变了就重新取纸上那一段 */
const stampOf = book => [book.chapterIdx ?? '', book.charOffset ?? '', book.progressAt ?? ''].join(':');

function novelHTML(books, { esc, locale }) {
  const w = bookViewWords(locale);
  const opened = books.filter(book => book.opened).sort(byRecent).slice(0, STAGE.length);
  const rest = books.filter(book => !opened.includes(book))
    .sort((a, b) => (a.author || '').localeCompare(b.author || '', 'ja') || a.title.localeCompare(b.title, 'ja', { numeric: true }));
  const state = book => book.progress > 0 ? `<i class="is-on">${esc(w.readTo(percent(book)))}</i>` : `<i>${esc(w.opened)}</i>`;
  const stage = opened.map((book, index) => `<button type="button" class="lbv-open${index ? '' : ' is-first'}" style="--lbv-h:${STAGE[index]}px" ${manage(book, esc)} aria-label="${esc(book.title)}">
      <span class="lbv-book">${cover(book, STAGE[index], esc)}<span class="lbv-paper" data-lbv-excerpt="${esc(book.bookId)}" data-lbv-at="${esc(stampOf(book))}" aria-hidden="true"></span></span>
      <span class="lbv-cap"><b>${esc(book.title)}</b>${state(book)}</span></button>`).join('');
  const item = (book, spill) => `<button type="button" class="lbv-item" style="--lbv-h:${SHELF}px" ${manage(book, esc)}${spill ? ` data-lbv-spill="${esc(book.bookId)}" hidden inert` : ''} aria-label="${esc(book.title)}">${cover(book, SHELF, esc)}
      <span class="lbv-cap"><b>${esc(book.title)}</b>${spill ? state(book) : `<i>${esc(book.author || (book.opened ? w.opened : w.unread))}</i>`}</span></button>`;
  /* 摊开的书一行放不下时（窄窗口），放不下的那几本挪到下面一排的最前面（mount 里按实际宽度切换），不另起一行摊开 */
  const shelf = opened.slice(1).map(book => item(book, true)).join('') + rest.map(book => item(book, false)).join('');
  const hidden = rest.length ? '' : ' hidden';
  return `<div class="lbv lbv-novels">${opened.length ? `<h3 class="lbv-sec">${esc(w.continue)}</h3><div class="lbv-row lbv-stage">${stage}</div>` : ''}
    ${shelf ? `${opened.length ? `<h3 class="lbv-sec lbv-rest"${hidden}>${esc(w.rest)}</h3>` : ''}<div class="lbv-row lbv-shelf"${hidden}>${shelf}</div>` : ''}</div>`;
}

function comicHTML(books, { esc, locale, stacks, standalone }) {
  const w = bookViewWords(locale);
  const { series, singles } = comicSeries(books, stacks, standalone);
  const name = book => book.volume?.number != null ? w.volume(book.volume.number) : book.title;
  const state = book => book.progress > 0 ? `<i class="is-on">${esc(w.readTo(percent(book)))}</i>` : `<i>${esc(book.opened ? w.opened : w.unread)}</i>`;
  const volume = (book, current) => `<button type="button" class="lbv-item${current ? ' is-current' : ''}" style="--lbv-h:${current ? CURRENT_VOLUME : VOLUME}px" ${manage(book, esc)} aria-label="${esc(book.title)}">${cover(book, current ? CURRENT_VOLUME : VOLUME, esc)}
      <span class="lbv-cap"><b>${esc(name(book))}</b>${state(book)}</span></button>`;
  const block = group => {
    const now = group.current, author = group.books.find(book => book.author)?.author || '';
    const at = now ? (now.page != null && now.format === 'pdf' ? w.atPage(name(now), now.page + 1) : w.atPercent(name(now), percent(now))) : '';
    const banner = now?.format === 'pdf' && now.page != null ? `<div class="lbv-banner" data-lbv-banner="${esc(now.bookId)}" data-page="${now.page}" aria-hidden="true"></div>` : '';
    return `<section class="lbv-series${banner ? ' has-banner' : ''}" data-lbv-series="${esc(group.key)}">${banner}
      <div class="lbv-series-head"><h2>${esc(group.title)}</h2><p>${esc([author, w.volumes(group.books.length)].filter(Boolean).join(locale === 'en' ? ', ' : '，'))}</p>${at ? `<p class="is-on">${esc(at)}</p>` : ''}</div>
      <div class="lbv-row lbv-volumes">${group.books.map(book => volume(book, book === now)).join('')}</div></section>`;
  };
  const single = singles.length ? `${series.length ? `<h3 class="lbv-sec">${esc(w.singles)}<small>${singles.length}</small></h3>` : ''}<div class="lbv-row lbv-shelf">${singles.sort(byRecent).map(book => volume(book, false)).join('')}</div>` : '';
  return `<div class="lbv lbv-comics">${series.map(block).join('')}${single}</div>`;
}

/* 纸上的字：缓存里的段落和注音区间（[字头, 字尾, 读音, 括号尾]），注音写成 <ruby>，括号里的读音不再重复出现 */
function excerptHTML(data, esc) {
  if (data?.paragraphs?.length) {
    return data.paragraphs.map(({ text, ruby }) => {
      let html = '', at = 0;
      for (const [start, end, reading, close] of Array.isArray(ruby) ? ruby : []) {
        if (!(start >= at && end > start && close >= end && close <= text.length)) continue;
        html += esc(text.slice(at, start)) + `<ruby>${esc(text.slice(start, end))}<rt>${esc(reading)}</rt></ruby>`;
        at = close;
      }
      return `<p class="lbv-text">${html + esc(text.slice(at))}</p>`;
    }).join('');
  }
  /* 没有正文：这一话的标题页。「第十二話「お嬢様の暴力」」拆成小字的话数和大字的题目 */
  const title = String(data?.chapterTitle || '').trim();
  const match = /^(第[^「『（(\s]+?[話章回節幕巻])[\s　]*[「『（(]?(.+?)[」』）)]?$/u.exec(title);
  return `<p class="lbv-chapter">${match ? `<small>${esc(match[1])}</small>${esc(match[2])}` : esc(title)}</p>`;
}

/* 纸上那一段：按书记住上次取到的（重画时先画出来不闪），读到的位置变了或隔了一会儿再挂上时重新取 */
const excerpts = new Map();
const EXCERPT_FRESH = 5000;
/* 开始画以后才做的事：小说纸上的字、漫画横幅的跨页、低清封面按原图高度、只排一次 */
function mount(root, { api, esc }) {
  let alive = true;
  /* 封面低清时不放大：按原图高度画，宽度随原比例 */
  const fit = img => {
    const box = img.closest('.lbv-cv'), want = parseFloat(box?.style.getPropertyValue('--lbv-h')) || 0;
    if (!img.naturalHeight || !want || img.naturalHeight >= want) return;
    for (const node of [box, box.closest('.lbv-open, .lbv-item')]) node?.style.setProperty('--lbv-h', img.naturalHeight + 'px');
  };
  const onLoad = event => { if (event.target.matches?.('.lbv-cv img')) fit(event.target); };
  root.addEventListener('load', onLoad, true);
  root.querySelectorAll('.lbv-cv img').forEach(img => { if (img.complete && img.naturalHeight) fit(img); });
  /* 摊开的书：和第一本不在同一行的（底边不齐）收起，换成下面一排里的那本 */
  const stage = root.querySelector('.lbv-stage');
  let observer = null;
  if (stage && typeof ResizeObserver === 'function') {
    let width = -1;
    const fitStage = () => {
      const books = [...stage.children];
      books.forEach(book => { book.hidden = book.inert = false; });
      const bottom = book => book.offsetTop + book.offsetHeight, line = books.length ? bottom(books[0]) : 0;
      const spilled = new Set(books.filter((book, index) => index && Math.abs(bottom(book) - line) > 2).map(book => book.dataset.openBook));
      /* 收起的那份同时 inert：多选（Ctrl+A、Shift 连选）只认看得见的那份 */
      books.forEach(book => { book.hidden = book.inert = spilled.has(book.dataset.openBook); });
      root.querySelectorAll('[data-lbv-spill]').forEach(copy => { copy.hidden = copy.inert = !spilled.has(copy.dataset.lbvSpill); });
      const shelf = root.querySelector('.lbv-shelf'), any = !!shelf && [...shelf.children].some(child => !child.hidden);
      if (shelf) shelf.hidden = !any;
      const head = root.querySelector('.lbv-rest');
      if (head) head.hidden = !any;
    };
    observer = new ResizeObserver(entries => {
      const next = Math.round(entries[0].contentRect.width);
      if (next !== width) { width = next; fitStage(); }
    });
    observer.observe(root);
  }
  for (const paper of root.querySelectorAll('[data-lbv-excerpt]')) {
    const id = paper.dataset.lbvExcerpt, stamp = paper.dataset.lbvAt || '', known = excerpts.get(id);
    const show = data => {
      paper.innerHTML = excerptHTML(data, esc);
      paper.classList.toggle('is-chapter', !data.paragraphs?.length);
    };
    if (known?.data) show(known.data);
    /* 刚取过：有结果就不再取；还在路上（上一次挂上去时发的，那张纸已被重画换掉）就等同一个请求，画到现在这张纸上 */
    const fresh = known && known.stamp === stamp && Date.now() - known.time < EXCERPT_FRESH;
    if (fresh && !known.request) continue;
    const request = fresh ? known.request : api('novel_progress_excerpt', { id }).catch(() => null);
    if (!fresh) excerpts.set(id, { ...known, stamp, time: Date.now(), request });
    request.then(data => {
      if (!data) return;
      if (excerpts.get(id)?.request === request) excerpts.set(id, { stamp, time: Date.now(), data });
      if (alive) show(data);
    });
  }
  for (const banner of root.querySelectorAll('[data-lbv-banner]')) {
    const page = Number(banner.dataset.page);
    /* 读到的那一页和它的对页（右开本：读到的在右，下一页在左） */
    import('./novel-pdf-reader.js').then(pdf => pdf.renderPdfPages(api, banner.dataset.lbvBanner, [page + 1, page], BANNER)).then(result => {
      if (!alive || !result) return;
      const shown = result.pages.filter(Boolean);
      if (!shown.length) return;
      banner.innerHTML = `<span class="lbv-spread">${shown.map(src => `<img src="${src}" alt="" draggable="false">`).join('')}</span>`;
      banner.classList.add('is-ready');
    }).catch(() => {});
  }
  return () => { alive = false; observer?.disconnect(); root.removeEventListener('load', onLoad, true); };
}

/* 主题注册表里的「按类型的视图」（library-themes.js 的 kindViews）：html 画出右栏主体，mount 补上要异步取的东西 */
export const novelView = { kind: 'novel', html: (books, ctx) => novelHTML(books, ctx), mount };
export const comicView = { kind: 'comic', html: (books, ctx) => comicHTML(books, ctx), mount };
