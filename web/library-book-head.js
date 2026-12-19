// SPDX-License-Identifier: GPL-3.0-or-later
/* 库里小说、漫画详情页的头部（2026-12-17，店主批的 v4 稿）。detail-head.js 的头部照旧画（主按钮、上次阅读、图标都不变），
   在库里（.lm-detail）给它加 dh-bookhead：左边一张清晰的原封面（不放大超过原图，不垫模糊），右边书名、读到哪、按钮。
   小说：正文上方一块「章节」，前后几章一行一章，读过的变淡，读到的那章标「读到这里」，点一行从那章开始读。
   漫画 PDF 记得页号时：读到的跨页铺在头部右边（pdf.js 渲染，只用渐变压暗），按钮下面一条页带，点一页从那页读；旧数据没有页号就不画。
   同一系列有几卷时：「这个系列」一排卷封面，当前这卷描金，点一卷换到那卷。 */

if (typeof document !== 'undefined' && !document.querySelector('link[data-library-book-head]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'library-book-head.css'; link.dataset.libraryBookHead = '';
  document.head.append(link);
}

const WORDS = {
  zh: { chapters: '章节', all: '全部章节', less: '收起', here: '读到这里', series: '这个系列', volumes: n => `共 ${n} 卷`, pages: n => `共 ${n} 页`, page: n => `第 ${n} 页`,
    chars: n => `${n.toLocaleString()} 字`, unread: '还没开始读', percent: p => `${p}%`, volume: n => `第 ${n} 卷`, opened: '翻开过', current: '正在看' },
  en: { chapters: 'Chapters', all: 'All chapters', less: 'Show less', here: 'You are here', series: 'In this series', volumes: n => `${n} volumes`, pages: n => `${n} pages`, page: n => `Page ${n}`,
    chars: n => `${n.toLocaleString()} chars`, unread: 'Not started', percent: p => `${p}% read`, volume: n => `Vol. ${n}`, opened: 'Opened', current: 'This volume' },
  ja: { chapters: '目次', all: 'すべての章', less: '閉じる', here: 'ここまで読んだ', series: 'このシリーズ', volumes: n => `全${n}巻`, pages: n => `全${n}ページ`, page: n => `${n}ページ`,
    chars: n => `${n.toLocaleString()}字`, unread: 'まだ読んでいません', percent: p => `${p}% まで`, volume: n => `第${n}巻`, opened: '開いただけ', current: '表示中' }
};
export const bookHeadWords = locale => WORDS[locale] || WORDS.zh;

/* pdf.js 和阅读器只在真要画页时才加载 */
const renderPdfPages = (...args) => import('./novel-pdf-reader.js').then(pdf => pdf.renderPdfPages(...args));
const COVER = 320, SERIES = 176, SPREAD = 440, STRIP = 124, ROWS = 8;
const paged = book => book.format === 'pdf' || book.format === 'comic';

/* 封面低清时按原图高度画 */
function capped(img, limit, set) {
  const apply = () => { if (img.naturalHeight && img.naturalHeight < limit) set(img.naturalHeight); };
  if (img.complete) apply(); else img.addEventListener('load', apply, { once: true });
}

/* 章节：读到的那章前面留两章，一共八行 */
export function chapterWindow(chapters, at) {
  if (chapters.length <= ROWS) return chapters;
  const start = Math.max(0, Math.min((at ?? 0) - 2, chapters.length - ROWS));
  return chapters.slice(start, start + ROWS);
}

/* 页带：读到的那页前四后五 */
export function stripPages(page, count = Infinity) {
  const first = Math.max(0, Math.min(page - 4, count - 10));
  return Array.from({ length: 10 }, (_, index) => first + index).filter(index => index >= 0 && index < count);
}

export function mountBookHead(head, { api, locale, esc, book, detail, progress, at = '', seriesOf, onSelectBook, openChapter, openPage }) {
  const grid = head?.querySelector('.dh-grid');
  if (!grid || !head.classList.contains('dh-bookhead') || !head.closest('.lm-detail')) return { update() {}, setCover() {}, dispose() {} };
  const w = bookHeadWords(locale), view = head.parentElement;
  let alive = true, startAt = progress || null, atText = at;

  /* 封面：原图，高度最多 320，原图更小就按原图 */
  const cover = document.createElement('div');
  cover.className = 'lbh-cover';
  /* PDF 首次打开时封面是后来渲染出来的、在线资料也可能稍后补上封面：详情页的 setCover 会再调这里 */
  const paintCover = src => {
    cover.style.setProperty('--lbh-h', COVER + 'px');
    if (src) {
      const img = new Image();
      img.alt = ''; img.decoding = 'async'; img.draggable = false; img.src = src;
      cover.replaceChildren(img);
      capped(img, COVER, h => cover.style.setProperty('--lbh-h', h + 'px'));
    } else cover.innerHTML = `<span class="lbh-plain"><b>${esc(book.title)}</b>${book.author ? `<i>${esc(book.author)}</i>` : ''}</span>`;
  };
  paintCover(book.cover);
  grid.prepend(cover);

  /* 书名下面：读到哪和一条进度 */
  const line = document.createElement('div');
  line.className = 'lbh-progress';
  grid.querySelector('.dh-title')?.append(line);
  let pageCount = 0;
  const paintLine = () => {
    const percent = Math.max(0, Math.min(1, Number(startAt?.percent) || 0));
    const total = pageCount ? `<small>${esc(w.pages(pageCount))}</small>` : '';
    const share = !pageCount && atText && percent > 0 ? `<small>${esc(w.percent(Math.max(1, Math.round(percent * 100))))}</small>` : '';
    line.innerHTML = startAt ? `<span>${esc(atText || w.percent(Math.round(percent * 100)))}</span>${total}${share}<span class="lbh-meter" aria-hidden="true"><i style="width:${(percent * 100).toFixed(1)}%"></i></span>`
      : `<span>${esc(w.unread)}</span>${total}`;
  };
  paintLine();

  /* 漫画：读到的跨页和页带。没有页号（旧数据）就都不画 */
  const page = Number.isInteger(startAt?.page) ? startAt.page : null;
  let strip = null;
  if (paged(book) && book.format === 'pdf' && page != null) {
    grid.classList.add('lbh-pages');
    const landscape = grid.querySelector('.dh-landscape');
    renderPdfPages(api, book.id, [page + 1, page], SPREAD).then(result => {
      if (!alive || !result || !landscape) return;
      pageCount = result.count; paintLine();
      const shown = result.pages.filter(Boolean);
      if (!shown.length) return;
      landscape.innerHTML = `<span class="lbh-spread">${shown.map(src => `<img src="${src}" alt="" draggable="false">`).join('')}</span>`;
      requestAnimationFrame(() => landscape.classList.add('is-ready'));
    }).catch(() => {});
    strip = document.createElement('div');
    strip.className = 'lbh-strip';
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', w.page(page + 1));
    grid.append(strip);
    /* 先按页号排好空格子，渲染回来再填图；超出总页数的格子去掉 */
    const indices = stripPages(page);
    const pageButton = (index, src = '') => `<button type="button" class="lbh-pg${index < page ? ' is-read' : ''}${index === page ? ' is-at' : ''}" data-lbh-page="${index}" aria-label="${esc(w.page(index + 1))}"${index === page ? ' aria-current="page"' : ''}>`
      + `<span class="lbh-pg-img">${src ? `<img src="${src}" alt="" draggable="false">` : ''}</span>${index === page ? `<em>${esc(w.page(index + 1))}</em>` : ''}</button>`;
    strip.innerHTML = indices.map(index => pageButton(index)).join('');
    renderPdfPages(api, book.id, indices, STRIP).then(result => {
      if (!alive || !result) return;
      strip.innerHTML = indices.map((index, at) => index < result.count ? pageButton(index, result.pages[at]) : '').join('');
    }).catch(() => {});
    strip.addEventListener('click', event => {
      const button = event.target.closest('[data-lbh-page]');
      if (button) openPage?.(Number(button.dataset.lbhPage));
    });
  }

  /* 正文上方：章节（小说）和这个系列（漫画）。放进 .nv-detail-layout 的最前面，跟着「作品资料」页签显示和隐藏 */
  const layout = view?.querySelector('.nv-detail-layout');
  const panels = document.createElement('div');
  panels.className = 'lbh-panels';
  const chapters = !paged(book) && book.format !== 'wish' && Array.isArray(detail?.chapters) ? detail.chapters : [];
  /* 全部章节：在这张表里原地展开成整张目录（超出的在表里滚），再点收起；不另外弹菜单 */
  let expanded = false;
  const paintChapters = () => {
    if (chapters.length < 2) return '';
    const current = startAt ? startAt.chapterIdx ?? 0 : -1;
    const rows = (expanded ? chapters : chapterWindow(chapters, current)).map(chapter => {
      const state = chapter.idx < current ? ' is-read' : chapter.idx === current ? ' is-at' : '';
      return `<li><button type="button" class="lbh-ch${state}" data-lbh-chapter="${chapter.idx}"${chapter.idx === current ? ' aria-current="true"' : ''}><span class="lbh-no">${chapter.idx + 1}</span><b>${esc(String(chapter.title || '').trim() || String(chapter.idx + 1))}</b>`
        + `${chapter.idx === current ? `<em>${esc(w.here)}</em>` : chapter.chars ? `<small>${esc(w.chars(chapter.chars))}</small>` : ''}</button></li>`;
    }).join('');
    const more = chapters.length > ROWS ? `<button type="button" class="lbh-all" data-lbh-all aria-expanded="${expanded}">${esc(expanded ? w.less : w.all)}</button>` : '';
    return `<section class="lbh-panel lbh-chapters"${expanded ? ' data-all' : ''}><header class="lbh-head"><h3>${esc(w.chapters)}</h3><small>${chapters.length}</small>`
      + `${more}</header><ol>${rows}</ol></section>`;
  };
  const group = typeof seriesOf === 'function' ? seriesOf(book.id) : null;
  const seriesHTML = () => {
    if (!group || group.books.length < 2) return '';
    const name = one => one.volume?.number != null ? w.volume(one.volume.number) : one.title;
    const state = one => one.bookId === book.id ? w.current : one.progress > 0 ? w.percent(Math.max(1, Math.round(one.progress * 100))) : one.opened ? w.opened : w.unread;
    const items = group.books.map(one => `<button type="button" class="lbh-vol${one.bookId === book.id ? ' is-at' : ''}" data-lbh-book="${esc(one.bookId)}" aria-label="${esc(one.title)}"${one.bookId === book.id ? ' aria-current="true"' : ''}>`
      + `<span class="lbh-vol-cv" style="--lbh-h:${SERIES}px">${one.cover ? `<img src="${esc(one.cover)}" alt="" decoding="async" draggable="false">` : `<span class="lbh-plain"><b>${esc(one.title)}</b></span>`}</span>`
      + `<b>${esc(name(one))}</b><i>${esc(state(one))}</i></button>`).join('');
    return `<section class="lbh-panel lbh-series"><header class="lbh-head"><h3>${esc(w.series)}</h3><small>${esc(w.volumes(group.books.length))}</small></header><div class="lbh-vols">${items}</div></section>`;
  };
  const paintPanels = () => {
    panels.innerHTML = paintChapters() + seriesHTML();
    panels.hidden = !panels.innerHTML;
    panels.querySelectorAll('.lbh-vol-cv img').forEach(img => capped(img, SERIES, h => img.parentElement.style.setProperty('--lbh-h', h + 'px')));
  };
  paintPanels();
  layout?.prepend(panels);
  /* 展开 / 收起：表的高度从原来的过渡到新的，读到的那章留在看得见的地方 */
  function toggleAll() {
    const before = panels.querySelector('.lbh-chapters ol')?.getBoundingClientRect().height || 0;
    expanded = !expanded;
    paintPanels();
    const list = panels.querySelector('.lbh-chapters ol');
    panels.querySelector('[data-lbh-all]')?.focus({ preventScroll: true });
    if (!list) return;
    const at = expanded && list.querySelector('.lbh-ch.is-at');
    if (at) list.scrollTop = Math.max(0, at.offsetTop - (list.clientHeight - at.offsetHeight) / 2);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const after = list.getBoundingClientRect().height;
    list.animate([{ height: before + 'px' }, { height: after + 'px' }], { duration: 280, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  panels.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.lbhChapter != null) openChapter?.(Number(target.dataset.lbhChapter));
    else if (target.dataset.lbhBook) { if (target.dataset.lbhBook !== book.id) onSelectBook?.(target.dataset.lbhBook); }
    else if (target.hasAttribute('data-lbh-all')) toggleAll();
  });

  return {
    /* 读完回来：进度、读到哪、章节都按新的进度重画 */
    update(next, nextAt = '') {
      if (!alive) return;
      startAt = next || null; atText = nextAt;
      paintLine();
      paintPanels();
    },
    setCover(src) { if (alive && src) paintCover(src); },
    dispose() { alive = false; cover.remove(); line.remove(); strip?.remove(); panels.remove(); grid.classList.remove('lbh-pages'); }
  };
}
