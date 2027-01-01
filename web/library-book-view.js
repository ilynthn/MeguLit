// SPDX-License-Identifier: GPL-3.0-or-later
/* 读到的那一页长什么样：小说是一张纸，印着读到的那一段（novel_progress_excerpt；取不到正文时是这一话的标题页），
   漫画是上次读到的跨页（pdf.js 渲染，清晰，不垫模糊）。库的小说、漫画分区里「最近」那张大卡用它（library-sections.js）。
   漫画怎么凑成系列也在这里，库的详情页「这个系列」用。 */

import { webPlaces } from './novel-web-place.js';

/* 样式随模块进来（和 library-manage.css 一样，不改 index.html） */
if (typeof document !== 'undefined' && !document.querySelector('link[data-library-book-view]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'library-book-view.css'; link.dataset.libraryBookView = '';
  document.head.append(link);
}

const SPREAD = 440;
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

/* 网文在这一话里停在哪一段；记的是别的话就不算 */
const webPlace = book => {
  const at = book.webId ? webPlaces()[book.webId] : null;
  return at?.text && at.chapter === book.chapterIdx ? { text: at.text, nth: at.nth || 0 } : null;
};
/* 读到的位置：变了就重新取纸上那一段 */
const stampOf = (book, place) => [book.chapterIdx ?? '', book.charOffset ?? '', book.progressAt ?? '', place ? place.nth + place.text : ''].join(':');
/* 这一本读到的那一页的位置；没有页号的漫画（旧数据、不是 PDF）没有跨页，返回空 */
export function pageHTML(book, esc) {
  if (book.kind !== 'comic') {
    const place = webPlace(book);
    return `<span class="lbv-paper" data-lbv-excerpt="${esc(book.bookId)}" data-lbv-at="${esc(stampOf(book, place))}"${place ? ` data-lbv-place="${esc(JSON.stringify(place))}"` : ''} aria-hidden="true"></span>`;
  }
  return book.format === 'pdf' && book.page != null ? `<span class="lbv-spread" data-lbv-spread="${esc(book.bookId)}" data-page="${book.page}" aria-hidden="true"></span>` : '';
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
const excerpts = new Map(), spreads = new Map();
const EXCERPT_FRESH = 5000;
/* 画好以后补上要现取的：纸上的字、跨页。返回清理函数 */
export function mountPages(root, { api, esc }) {
  let alive = true;
  for (const paper of root.querySelectorAll('[data-lbv-excerpt]')) {
    const id = paper.dataset.lbvExcerpt, stamp = paper.dataset.lbvAt || '', known = excerpts.get(id);
    const show = data => {
      paper.innerHTML = excerptHTML(data, esc);
      paper.classList.toggle('is-chapter', !data.paragraphs?.length);
      /* 一张纸放不下：往左淡出去 */
      paper.classList.toggle('is-cut', !!data.paragraphs?.length && paper.scrollWidth > paper.clientWidth);
    };
    if (known?.data) show(known.data);
    /* 刚取过：有结果就不再取；还在路上（上一次挂上去时发的，那张纸已被重画换掉）就等同一个请求，画到现在这张纸上 */
    const fresh = known && known.stamp === stamp && Date.now() - known.time < EXCERPT_FRESH;
    if (fresh && !known.request) continue;
    const request = fresh ? known.request : api('novel_progress_excerpt', { id, ...(paper.dataset.lbvPlace ? { place: JSON.parse(paper.dataset.lbvPlace) } : {}) }).catch(() => null);
    if (!fresh) excerpts.set(id, { ...known, stamp, time: Date.now(), request });
    request.then(data => {
      if (!data) return;
      if (excerpts.get(id)?.request === request) excerpts.set(id, { stamp, time: Date.now(), data });
      if (alive) show(data);
    });
  }
  for (const box of root.querySelectorAll('[data-lbv-spread]')) {
    const id = box.dataset.lbvSpread, page = Number(box.dataset.page), key = id + ':' + page;
    const show = pages => { box.innerHTML = pages.map(src => `<img src="${src}" alt="" draggable="false">`).join(''); box.classList.add('is-ready'); };
    if (spreads.has(key)) { show(spreads.get(key)); continue; }
    /* 读到的那一页和它的对页（右开本：读到的在右，下一页在左） */
    import('./novel-pdf-reader.js').then(pdf => pdf.renderPdfPages(api, id, [page + 1, page], SPREAD)).then(result => {
      const shown = (result?.pages || []).filter(Boolean);
      if (!shown.length) return;
      spreads.clear(); spreads.set(key, shown);
      if (alive) show(shown);
    }).catch(() => {});
  }
  return () => { alive = false; };
}
