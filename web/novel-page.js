// SPDX-License-Identifier: GPL-3.0-or-later
/* 文库页（route = novel）：书架 / 本地导入 / 发现。
   与主界面共用 invoke('service') 与主题令牌，不引框架、不建构建链。 */
import { bookStorageError, bookStorageMessages, editionOptions, novelMessages } from './novel-i18n.js';
import { bindNovelOnline, novelOnlineLabels } from './novel-online.js';
import { openReader } from './novel-reader.js';
import { bindBookArchiveButton } from './book-archive.js';
import { createPdfCover, openPdfReader } from './novel-pdf-reader.js';
import { bindPdfSavedPages, pdfSavedMessages } from './novel-pdf-favorites.js';
import { discoverMessages, novelImportError, paintDiscovery, paintDiscoveryDetail } from './novel-discover.js';
import { mountWebNovel, pairedEdition, webMessages } from './novel-web.js';
import { applyShelfFlowSettings, bindNovelCover, novelCoverSource, plainCover, bindShelfFlow, createCoverPreview, liftCoverForDetail, reducedMotion, shelfMotionPreference, readingDuration } from './novel-shelf.js';
import { hostedLabels, hostedShelf } from './novel-hosted.js';
import { folderControls, shelfEvents } from './novel-folder-import.js';
import { bindShelfDrag } from './novel-shelf-drag.js';
import { bindBookCategory, categoryMessages, createCategoryBar } from './novel-categories.js';
import { cardify } from './holo-card.js';
import { enhanceSelects } from './select-control.js';
import { lookupHost } from './lookup-host.js';
import { createUnifiedSearch } from './novel-search.js';
import { presetShelf } from './novel-presets.js';
import { createDownloadStore, downloadLabels, ringHtml, taskActive, updateRing } from './novel-downloads.js';
import { languageDownload } from './novel-language-download.js';
import { editionLanguage } from './novel-language-pair.js';
import { createDownloadManager } from './novel-download-panel.js';
import { mountRanking, rankingLabels } from './novel-ranking.js';
import { searchTerms, matchesBookSearch } from './book-search.js';
import { SHELF_LAYOUT_KEY, readShelfLayout, bookStacks } from './book-stacks.js';
import { detailHeadHTML, detailStickyHTML, detailTabsHTML, bindDetailHead } from './detail-head.js';
import { talkTab, talkReady, mountWorkTalk } from './talk-door.js';
import { mountBookHead } from './library-book-head.js';
import { activityHTML, mountActivity } from './detail-activity.js';
import { pageNav } from './page-nav.js';

/* the book's head (detail-head.js, 2026-12-14): the numbers and the chapter menu */
const bookHeadText = {
  zh: { progress: '阅读进度', last: '上次阅读', jump: '跳到章节', otherLanguage: '下载别的语言版本', activity: '动态', info: '作品资料', sessions: '阅读记录', words: '关联单词', sentences: '收录句子' },
  ja: { progress: '読書の進み', last: '前回の読書', jump: '章へ移動', otherLanguage: '別の言語の版をダウンロード', activity: 'アクティビティ', info: '作品情報', sessions: '読書履歴', words: '関連単語', sentences: '保存した例文' },
  en: { progress: 'Progress', last: 'Last read', jump: 'Go to a chapter', otherLanguage: 'Download another language', activity: 'Activity', info: 'About', sessions: 'Reading history', words: 'Linked words', sentences: 'Saved sentences' }
};

const SORT_KEY = 'megulit-novel-sort';
const VIEW_KEY = 'megulit-novel-view';
const DISCOVER_SOURCE_KEY = 'megulit-novel-discover-source';
const HUB_KEY = 'megulit-novel-hub';
/* 「发现」里列出来的来源。新来源（如自建书库）在这里加一项、在 syncHub 里接上内容，不另开入口。
   第一项「排行」是新读者进发现时默认看到的（novel-ranking.js）：小说家吧积分榜、青空文庫、少年ジャンプ＋ */
/* 配对来源不单独列：它是给成为小说家吧的作品配中文版用的（web/novel-web.js 打开作品时自动找） */
const hubSources = ['catalog', 'ranking', 'syosetu', 'hosted'];
const paged = book => book.format === 'pdf' || book.format === 'comic';
const sortKeys = ['recent', 'added', 'title', 'author', 'progress'];
const viewKeys = ['cover', 'list', 'flow'];
const icons = {
  add: '<path d="M12 5v14M5 12h14"/>',
  sort: '<path d="M4 6h16M7 12h10m-7 6h4"/>',
  recent: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  added: '<rect x="5" y="6" width="14" height="14" rx="2"/><path d="M8 4v4m8-4v4M5 10h14m-7 3v4m-2-2h4"/>',
  title: '<path d="M5 5h7a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H5zm10 3a3 3 0 0 1 3-3h1v12h-1a3 3 0 0 0-3 3"/>',
  author: '<circle cx="12" cy="8" r="3"/><path d="M6 19v-2a6 4 0 0 1 12 0v2"/>',
  progress: '<path d="M5 19v-4m7 4V9m7 10V5"/>',
  match: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/>',
  popular: '<path d="m12 4 2.5 5 5.5.8-4 4 .9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-4 5.5-.8z"/>',
  date: '<rect x="5" y="6" width="14" height="14" rx="2"/><path d="M8 4v4m8-4v4M5 10h14"/>',
  year: '<path d="M5 6h14M7 10h10m-8 4h6m-3 0v5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  cover: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 4v16"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.1M4 12h.1M4 18h.1"/>',
  flow: '<path d="M4 5h4v14H4zm6 0h4v14h-4zm6 1 3-1 4 13-3 1z"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  discover: '<path d="m18.5 5.5-4 13-3-6-6-3z"/><path d="m11.5 12.5 7-7"/>',
  back: '<path d="m14 6-6 6 6 6"/>',
  clear: '<path d="m7 7 10 10M17 7 7 17"/>'
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';

function readChoice(storageKey, options) {
  try {
    const key = localStorage.getItem(storageKey);
    if (options.includes(key)) return key;
  } catch { /* Storage can be unavailable. */ }
  return options[0];
}


/* 拖放：WebView2 的 File 带绝对路径（同 disc-install.js 的做法） */

/* 样式表用模块 URL 兜底挂载：index.html 里的 <link> 若被资源层拦掉，这里仍然能加载（同 detail-story.js 的做法） */
let stylePromise = null;
export function ensureNovelStyle() {
  if (stylePromise) return stylePromise;
  if (document.querySelector('link[data-novel-style]')) return Promise.resolve();
  /* 带时间戳：改了样式表立刻生效，避免 WebView 缓存旧版 */
  const href = new URL('./novel.css', import.meta.url).href + '?v=' + Date.now();
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset.novelStyle = '';
  stylePromise = new Promise(resolve => {
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', resolve, { once: true });
  });
  document.head.append(link);
  return stylePromise;
}

export async function mountNovel(main, ctx) {
  if (!main.isConnected) return;
  const { api, invoke, locale = 'zh', esc, toast, isCurrent = () => true, openSettings } = ctx;
  const w = novelMessages[locale] || novelMessages.zh;
  const sourceText = discoverMessages(locale);
  const storageText = bookStorageMessages(locale);
  const onlineLabels = novelOnlineLabels(locale);
  const webText = webMessages(locale);
  let webView;

  /* 上一次进阅读器可能留下布局类，这里先清一次 */
  main.classList.remove('nv-reading');
  main.closest('.workspace')?.classList.remove('nv-reading-ws');
  document.documentElement.classList.remove('nv-reading-root');
  const page = document.createElement('div');
  page.className = 'novel-page';
  main.replaceChildren(page);
  await ensureNovelStyle();
  if (!page.isConnected || !isCurrent()) return;

  let alive = true;
  let tab = 'shelf';
  const hostedText = hostedLabels(locale);
  let localBack = 'shelf';
  const discoverState = { page: 1, query: '', order: 'popular', source: readChoice(DISCOVER_SOURCE_KEY, Object.keys(sourceText.providers)), request: 0 };
  let discoverTimer;
  let discoverView;
  let discoverResult;
  let discoveredBook;
  /* 从「发现」导入完点「在 MeguLit 里阅读」：书架详情页画好就直接开读 */
  let readOnOpen = ctx.inLibrary && ctx.reading ? ctx.initialBookId || '' : '';
  /* ‹ › 带回到正在读的书：直接回到那一页，不再放一遍翻开书的动画 */
  let resumeReading = Boolean(readOnOpen);
  let sort = readChoice(SORT_KEY, sortKeys);
  let view = readChoice(VIEW_KEY, viewKeys);
  let shelfFlow;
  let stopDetailEntry;
  let detailRequest = 0;
  let disposeSavedPages;
  let disposeHead;
  /* 库里书的头部（library-book-head.js）跟着详情页的 DOM 走：开阅读器时 paint() 会调 disposeHead，但读完回来用的还是同一个详情页，
     头部不能在那时拆掉；换一本、离开书页时才拆 */
  let disposeBookHeadView;
  let flowBook;
  let query = '';
  let shelfRequest;
  let shelfCoverTimer;
  const triedPdfCovers = new Set();
  let pdfCoverJob;
  const collator = new Intl.Collator(['zh', 'en', 'ja'].includes(locale) ? locale : 'zh', {numeric: true, sensitivity: 'base'});
  let bookId = ctx.initialBookId || '';
  let shelf = null;
  let collectionId = '';
  const shelfLayout = readShelfLayout();
  let orderedShelf = [];
  let collectionDialog;
  let collectionMotion;
  const motionEvents = new AbortController();
  let rootShelfQuery = '';
  let renderedBooks = new Map();
  let scanning = false;
  let importing = false;
  let candidates = [];
  let pickTimer = null;
  /* 阅读器：reading 非空时整页交给 novel-reader.js，退出后回到这本书的详情 */
  let reading = null;
  /* A book or a 发现 result opened inside this page is a step in the title bar's ‹ › (web/page-nav.js): the detail page has no
     back button of its own since 2026-12-16 (owner: 「我们顶部导航左上角都有返回了 要这个干啥啊」). */
  let navReplay = false;
  const stopNav = ctx.inLibrary ? () => {} : pageNav.listen(state => {
    if (!aliveNow() || reading) return false;
    if (state?.found != null && state.pick) { if (discoveredBook?.index !== state.found) openFound(state.pick, state.found, false); return true; }
    if (discoveredBook && state?.found == null) { leaveDiscoveryDetail(); return true; }
    if (state?.book) {
      if (state.book !== bookId) { navReplay = true; try { navigateShelf('shelf', state.book); } finally { navReplay = false; } }
      return true;
    }
    if (bookId && !state) { bookId = ''; paint(); return true; }
    return false;
  });
  let readerOpen = false;
  let readerHost;
  let closeReader;
  let readerSuspended = false;
  let stopReaderTransition;

  const aliveNow = () => alive && !readerSuspended && isCurrent();
  const preview = createCoverPreview(page, { api, esc, w, locale, isCurrent: aliveNow });
  const options = (kind, keys, labels, selected) => keys.map(key =>
    `<label><input type="radio" name="nv-${kind}" value="${key}" ${key === selected ? 'checked' : ''}><span class="nv-sort-check">${icon('check')}</span>${icon(key)}<span>${esc(labels[key])}</span></label>`).join('');

  page.innerHTML = `
    <div class="nv-toolbar" data-nv-toolbar>
      <div class="nv-actions">
        <button type="button" class="nv-tool nv-shelf-back" data-nv-shelf-back>${icon('back')}<span>${esc(w.back)}</span></button>
        <div class="nv-search" role="search">
          ${icon('search')}
          <input type="search" data-nv-search placeholder="${esc(w.shelfSearch)}" aria-label="${esc(w.shelfSearch)}" autocomplete="off" spellcheck="false">
          <button type="button" class="nv-tool nv-clear" data-nv-clear hidden aria-label="${esc(w.clearSearch)}" title="${esc(w.clearSearch)}">${icon('clear')}</button>
          <div class="nv-browse" data-nv-browse hidden><p class="nv-browse-hint">${esc(w.browseHint)}</p><span class="nv-browse-label">${esc(w.browseLabel)}</span><div class="nv-browse-list" data-nv-browse-list></div></div>
        </div>
        <button type="button" class="nv-tool nv-choice" data-nv-sort popovertarget="nv-sort-options"></button>
        <button type="button" class="nv-tool nv-choice" data-nv-view popovertarget="nv-view-options"></button>
        <span class="nv-toolbar-gap" aria-hidden="true"></span>
        <button type="button" class="nv-tool nv-import" data-nv-add>${icon('add')}<span>${esc(w.importFiles)}</span></button>
      </div>
      <fieldset id="nv-sort-options" class="nv-sort-options" popover aria-label="${esc(w.sortBooks)}">
        ${options('sort', sortKeys, w.sort, sort)}
      </fieldset>
      <fieldset id="nv-view-options" class="nv-sort-options" popover aria-label="${esc(w.viewMode)}">
        ${options('view', viewKeys, w.views, view)}
      </fieldset>
    </div>
    <section class="nv-hosted" data-nv-libraries hidden></section><section class="nv-body" data-nv-body></section>`;

  const bodyEl = page.querySelector('[data-nv-body]');
  const hostedPanel = page.querySelector('[data-nv-libraries]');
  const hosted = hostedShelf(hostedPanel, { api, esc, locale, toast,
    onAdded: () => {
      shelf = null;
      if (aliveNow() && tab === 'shelf' && !bookId && !reading) void paintShelf();
    },
    onRead: async (id, current) => {
      const detail = await api('novel_detail', { id });
      if (!aliveNow() || !current()) return;
      const { book, progress } = detail;
      reading = { ...book, chapterIdx: progress?.chapterIdx || 0, charOffset: progress?.charOffset || 0, startPage: progress?.page || 0, detail };
      paint();
    } });
  hostedPanel.addEventListener('hosted-folder', e => {
    hubSource = 'hosted';
    persistChoice(HUB_KEY, hubSource);
    privateQuery = '';
    pendingFolder = e.detail;
    navigateShelf('discover');
  });
  const categories = createCategoryBar({ esc, locale, onChange: () => {
    if (!shelf || tab !== 'shelf' || bookId || reading) return;
    cancelCollectionMotion();
    renderShelf(true);
  } });
  /* 书架统一搜索：搜索框有字时在书架位置显示本地、联网、自建来源一起的结果（novel-search.js） */
  const downloads = createDownloadStore(api);
  const downloadText = downloadLabels(locale);
  const searchHost = document.createElement('section');
  page.insertBefore(searchHost, bodyEl);
  let pairedOpening;
  const openShelfBook = (id, wish, paired = false) => {
    pairedOpening = paired ? id : '';
    readOnOpen = wish ? '' : id;
    navigateShelf('shelf', id);
  };
  const presets = presetShelf({ api, esc, toast, locale, downloads, active: () => aliveNow() && !reading });
  const unifiedSearch = createUnifiedSearch(searchHost, { api, esc, locale, downloads, onOpenBook: openShelfBook, openSettings, toast });
  const stopDownloads = downloads.subscribe((state, finished) => {
    syncPending();
    if (!finished.length) return;
    shelf = null;
    unifiedSearch.refreshLocal();
    if (aliveNow() && tab === 'shelf' && !bookId && !reading && !unifiedSearch.active()) void paintShelf();
  });
  const toolbar = page.querySelector('[data-nv-toolbar]');
  /* 筛选收进工具栏：全部 / 小说 / 漫画 在搜索框里，筛选按钮紧跟搜索框，已选条件排在工具栏下面 */
  const searchBox = toolbar.querySelector('.nv-search');
  searchBox.append(categories.segment);
  searchBox.after(categories.toggle);
  toolbar.append(categories.picked, categories.panel);
  /* 统一搜索的筛选（同一个控件）：搜索时换到书架筛选的位置 */
  searchBox.append(unifiedSearch.filterBar.segment);
  categories.toggle.after(unifiedSearch.filterBar.toggle);
  toolbar.append(unifiedSearch.filterBar.picked, unifiedSearch.filterBar.panel);
  /* 工具栏（连同已选条件）的高度变了，书架流要重新量它能用的高度 */
  const categoryResize = new ResizeObserver(() => shelfFlow?.measure());
  categoryResize.observe(toolbar);
  const search = page.querySelector('[data-nv-search]');
  const clear = page.querySelector('[data-nv-clear]');
  const sortButton = page.querySelector('[data-nv-sort]');
  const sortOptions = page.querySelector('#nv-sort-options');
  const viewButton = page.querySelector('[data-nv-view]');
  const viewOptions = page.querySelector('#nv-view-options');
  const addButton = toolbar.querySelector('[data-nv-add]');
  /* 2026-12-14 (owner: 搜索功能就应该直接集成进这个搜索框): the search box is the one way in. Typing searches the shelf and the
     online sources together (novel-search.js); focusing it empty drops down a short list of places to browse (发现), and the
     discover page has 返回书架 in the toolbar where the old 「搜索小说漫画」 button was */
  const shelfBack = toolbar.querySelector('[data-nv-shelf-back]');
  const browse = toolbar.querySelector('[data-nv-browse]');
  /* 下载管理器：有任务时出现在「导入本地文件」左边（novel-download-panel.js） */
  const downloadManager = createDownloadManager({ api, esc, locale, downloads, onOpenBook: openShelfBook, openSettings, toast });
  addButton.before(downloadManager.button);
  toolbar.append(downloadManager.panel);
  toolbar.dataset.view = view;
  const shelfDrag = bindShelfDrag(bodyEl, main, {
    gridFor: () => tab === 'shelf' && !bookId && !reading ? bodyEl.querySelector('[data-nv-layout]') : null,
    flowCard: () => bodyEl.querySelector('.nv-flow-rail [data-active]'),
    originFor: (card, pressed) => pressed.closest('.nv-flow-feature :is(.nv-flow-volume, .nv-flow-art)') ||
      card.querySelector('.nv-flow-volume, .nv-cover'),
    canGroup: card => !card.hasAttribute('data-nv-collection-card'),
    canExtract: () => Boolean(collectionId),
    extractLabel: w.moveOutOfCollection,
    onStart: () => { preview.close(); shelfFlow?.beginReorder(); },
    onEnd: () => shelfFlow?.endReorder(),
    onMove: moveShelfBook,
    onGroup: groupShelfBook,
    onExtract: extractShelfBook
  });
  shelfMotionPreference.addEventListener('change', () => {
    if (!reducedMotion()) return;
    stopReaderTransition?.();
    if (collectionMotion?.pending) collectionMotion.animations.forEach(animation => animation.finish());
    else cancelCollectionMotion();
    for (const animation of bodyEl.getAnimations({ subtree: true })) {
      if (animation.id === 'nv-reorder' || animation.id === 'nv-detail-enter') animation.cancel();
    }
  }, { signal: motionEvents.signal });

  function recordBook(id) {
    if (ctx.onSelectBook) ctx.onSelectBook(id);
    else pageNav.push({ book: id });
  }

  function navigateShelf(next, targetId = '') {
    shelfDrag.cancel();
    cancelCollectionMotion();
    sortOptions.hidePopover();
    viewOptions.hidePopover();
    clearTimeout(discoverTimer);
    discoverView?.abort();
    rankingView?.destroy();
    rankingView = null;
    discoveredBook = null;
    hosted.hide();
    if (tab === 'discover' && next === 'shelf') shelf = null;
    if (targetId || next === 'discover') collectionId = '';
    if (next === 'local') localBack = tab;
    tab = next;
    bookId = targetId;
    search.value = query;
    clear.hidden = !search.value;
    sortButton.hidden = false;
    toolbar.dataset.tab = tab;
    toolbar.dataset.view = tab === 'discover' ? 'discover' : view;
    browse.hidden = true;
    updateSortOptions();
    paint();
    if (targetId && !navReplay) recordBook(targetId);
    if (next === 'shelf' && !targetId) addButton.focus();
    else bodyEl.querySelector('[data-nv-back]')?.focus();
  }

  addButton.onclick = () => navigateShelf('local');
  shelfBack.onclick = () => navigateShelf('shelf');
  const hubName = id => id === 'hosted' ? [hostedText.title, hostedText.hint] : id === 'ranking' ? rankingLabels(locale).tab : webText.hub[id];
  browse.querySelector('[data-nv-browse-list]').innerHTML = hubSources.map(id => `<button type="button" class="nv-browse-item" data-nv-browse-source="${id}">
    <strong>${esc(hubName(id)[0])}</strong><small>${esc(hubName(id)[1])}</small></button>`).join('');
  const browseWanted = () => document.activeElement === search && !search.value.trim() && tab === 'shelf' && !bookId && !reading;
  browse.querySelector('[data-nv-browse-list]').insertAdjacentHTML('beforeend',
    `<button type="button" class="nv-browse-item" data-nv-presets><strong>${esc(presets.w.title)}</strong><small>${esc(presets.w.hint)}</small></button>`);
  browse.querySelector('[data-nv-presets]').onclick = () => { search.blur(); void presets.browse(); };
  const syncBrowse = () => { browse.hidden = !browseWanted(); };
  /* a press inside the list keeps the focus in the search box, so the list does not close under the pointer */
  browse.addEventListener('pointerdown', event => event.preventDefault());
  browse.addEventListener('click', event => {
    const choice = event.target.closest('[data-nv-browse-source]');
    if (!choice) return;
    hubSource = choice.dataset.nvBrowseSource;
    persistChoice(HUB_KEY, hubSource);
    browse.hidden = true;
    search.blur();
    navigateShelf('discover');
  });
  search.addEventListener('focus', syncBrowse);
  search.addEventListener('blur', () => { browse.hidden = true; });
  function filterShelf() {
    if (tab !== 'shelf') return;
    cancelCollectionMotion();
    query = search.value;
    clear.hidden = !query;
    const wasSearching = unifiedSearch.active();
    syncUnified();
    if (unifiedSearch.active()) return;
    hosted.search(collectionId ? '' : query.trim());
    if (wasSearching && !shelf) void paintShelf();
    else if (shelf) renderShelf();
  }
  /* 书架根目录、搜索框有字：书架让位给统一搜索；合集里仍只筛这个合集 */
  function syncUnified() {
    const on = tab === 'shelf' && !bookId && !reading && !discoveredBook && !collectionId && Boolean(query.trim());
    if (on && !unifiedSearch.active()) {
      hosted.hide();
      releaseShelfFlow();
      bodyEl.replaceChildren();
    }
    if (on) {
      categories.close();
      categories.hidden = true;
      unifiedSearch.run(query);
    } else unifiedSearch.stop();
    bodyEl.hidden = on;
  }
  /* 书架上正在下载 / 导入的书：先放一本占位封面，环走进度，做完换成真书 */
  const pendingCovers = new Map();
  function pendingCard(task) {
    const cover = task.cover || pendingCovers.get(task.id);
    const art = cover ? `<img src="${esc(cover)}" alt="" draggable="false">` : plainCover({ title: task.title, author: task.author }, esc);
    const state = `<span class="nv-us-state">${ringHtml(task, downloadText)}</span>`;
    const label = `data-nv-pending="${esc(task.id)}" data-phase="${task.phase}" aria-label="${esc(task.title + ' · ' + (downloadText[task.phase] || ''))}"`;
    const html = view === 'list'
      ? `<div class="nv-card nv-list-row nv-card-pending" ${label}><span class="nv-cover">${art}${state}</span><span class="nv-list-copy">
        <span class="nv-card-title">${esc(task.title)}</span><span class="nv-card-author">${esc(task.sourceName || task.edition || '')}</span>
        <span class="nv-card-meta" data-nv-pending-text>${esc(downloadText[task.phase] || '')}</span></span></div>`
      : `<div class="nv-card nv-card-pending" ${label}><span class="nv-book-object"><span class="nv-book-block"><span class="nv-cover">${art}${state}</span></span></span></div>`;
    const template = document.createElement('template');
    template.innerHTML = html;
    const card = template.content.firstElementChild;
    if (!cover && task.coverFrom?.url && !pendingCovers.has(task.id)) {
      pendingCovers.set(task.id, '');
      const { url, ...from } = task.coverFrom;
      api('novel_source_cover', { url, ...from }).then(({ data }) => {
        if (!/^data:image\/(?:jpeg|png|webp|gif);base64,/.test(data)) return;
        pendingCovers.set(task.id, data);
        const slot = bodyEl.querySelector(`[data-nv-pending="${CSS.escape(task.id)}"] .nv-cover`);
        if (!slot) return;
        slot.querySelector('.nv-spine')?.remove();
        const image = new Image();
        image.alt = '';
        image.src = data;
        slot.prepend(image);
      }).catch(() => {});
    }
    return card;
  }
  const pendingTasks = () => downloads.state.tasks.filter(task => taskActive(task) || task.phase === 'paused');
  function syncPending() {
    const grid = tab === 'shelf' && !bookId && !reading && !collectionId ? bodyEl.querySelector('[data-nv-layout]') : null;
    if (!grid) return;
    const tasks = pendingTasks();
    if (view === 'flow') {
      /* 书架流的书列由 renderShelf 排：有任务开始或做完就重排，其余只更新环 */
      const shown = [...grid.querySelectorAll('[data-nv-pending]')].map(card => card.dataset.nvPending).join();
      if (shown !== tasks.map(task => task.id).join()) { if (shelf && !unifiedSearch.active()) renderShelf(); return; }
      for (const task of tasks) {
        const card = grid.querySelector(`[data-nv-pending="${CSS.escape(task.id)}"]`);
        card.dataset.phase = task.phase;
        updateRing(card.querySelector('.nv-dl-ring'), task, downloadText);
      }
      return;
    }
    for (const card of grid.querySelectorAll('[data-nv-pending]')) if (!tasks.some(task => task.id === card.dataset.nvPending)) card.remove();
    for (const task of [...tasks].reverse()) {
      const card = grid.querySelector(`[data-nv-pending="${CSS.escape(task.id)}"]`);
      if (!card) { grid.prepend(pendingCard(task)); continue; }
      card.dataset.phase = task.phase;
      updateRing(card.querySelector('.nv-dl-ring'), task, downloadText);
      const text = card.querySelector('[data-nv-pending-text]');
      if (text) text.textContent = downloadText[task.phase] || '';
    }
  }
  /* 「发现」的关键词各来源共用：换来源不用重输 */
  function setDiscoverQuery(next) {
    if (next === discoverState.query) return false;
    if (discoverState.order === 'popular' && !discoverState.query && next) discoverState.order = 'match';
    if (discoverState.order === 'match' && !next) discoverState.order = 'popular';
    discoverState.query = next;
    updateSortOptions();
    return true;
  }
  search.addEventListener('input', () => { filterShelf(); syncBrowse(); });
  clear.onclick = () => {
    search.value = '';
    filterShelf();
    search.focus();
    syncBrowse();
  };
  search.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing && search.value) {
      event.preventDefault();
      event.stopPropagation();
      search.value = '';
      filterShelf();
      syncBrowse();
    }
  });

  function bindChoices(button, panel, onChange) {
    panel.addEventListener('beforetoggle', event => {
      if (event.newState !== 'open') return;
      preview.close();
      const bounds = button.getBoundingClientRect();
      requestAnimationFrame(() => {
        if (!panel.matches(':popover-open')) return;
        const left = Math.max(8, Math.min(bounds.left, innerWidth - panel.offsetWidth - 8));
        const top = Math.max(8, Math.min(bounds.bottom + 8, innerHeight - panel.offsetHeight - 8));
        Object.assign(panel.style, { left: `${left}px`, top: `${top}px` });
      });
    });
    panel.addEventListener('change', event => {
      const value = event.target.value;
      panel.hidePopover();
      onChange(value);
      button.focus();
    });
  }
  /* 排序、视图按钮写出当前选的是什么 */
  function updateViewButton() {
    viewButton.innerHTML = `${icon(view)}<span>${esc(w.views[view])}</span>`;
    viewButton.title = `${w.viewMode} · ${w.views[view]}`;
  }
  function updateSortButton(key, label) {
    sortButton.innerHTML = `${icon(key)}<span>${esc(label)}</span>`;
    sortButton.title = `${w.sortBooks} · ${label}`;
  }
  const persistChoice = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  function updateSortOptions() {
    const onDiscovery = tab === 'discover';
    const provider = discoverResult?.provider || discoverState.source;
    const orders = provider === 'bangumi' ? ['match', 'popular'] : provider === 'syosetu' ? ['match', 'popular', 'date'] : provider === 'openlibrary' ? ['match', 'popular', 'year'] : Object.keys(sourceText.order);
    const current = onDiscovery ? (orders.includes(discoverState.order) ? discoverState.order : 'match') : sort;
    updateSortButton(current, onDiscovery ? sourceText.order[current] : w.sort[current]);
    sortOptions.innerHTML = onDiscovery
      ? options('sort', orders, sourceText.order, current)
      : options('sort', sortKeys, w.sort, sort) + (shelfLayout.order.has(collectionId)
        ? `<button class="nv-reset-order" type="button" data-nv-reset-order>${esc(w.resetManualOrder)}</button>` : '');
  }
  sortOptions.addEventListener('click', event => {
    if (!event.target.closest('[data-nv-reset-order]')) return;
    shelfLayout.order.delete(collectionId);
    saveShelfLayout();
    sortOptions.hidePopover();
    renderShelf(true);
  });
  updateViewButton();
  updateSortOptions();
  bindChoices(sortButton, sortOptions, value => {
    if (tab === 'discover') {
      discoverState.order = value;
      fetchDiscovery(1);
      return;
    }
    sort = value;
    persistChoice(SORT_KEY, value);
    if (shelf) renderShelf(true);
  });
  bindChoices(viewButton, viewOptions, value => {
    if (view === value) return;
    shelfDrag.cancel();
    cancelCollectionMotion();
    persistChoice(VIEW_KEY, value);
    view = value;
    toolbar.dataset.view = value;
    updateViewButton();
    if (shelf) renderShelf();
  });

  function backButton(label = w.back) {
    return `<button type="button" class="nv-tool nv-section-back" data-nv-back>${icon('back')}${esc(label)}</button>`;
  }

  function emptyState(title, sub, action = '') {
    return `<div class="nv-empty"><span class="nv-empty-mark" aria-hidden="true"></span>
      <h2>${esc(title)}</h2><p>${esc(sub)}</p>${action}</div>`;
  }

  /* ---------------- 书架 ---------------- */

  function loadShelf() {
    if (!shelfRequest) shelfRequest = api('novel_shelf', { locale }).finally(() => { shelfRequest = null; });
    return shelfRequest;
  }

  function bookCard(book) {
    const cover = book.cover
      ? `<img src="${esc(book.cover)}" alt="" loading="lazy" draggable="false"${book.coverCredit ? ` title="${esc(book.coverCredit)}"` : ''}>`
      /* 没有封面时用程序画的布面精装封面（novel-shelf.js 的 plainCover） */
      : plainCover(book, esc, view === 'flow' ? 'nv-flow-blank' : '');
    const percent = Math.round((book.progress?.percent || 0) * 100);
    const groupLabel = book.collection ? w.volumes(book.collection.books.length) : '';
    const label = `aria-label="${esc([book.title,groupLabel].filter(Boolean).join(' · '))}" data-nv-book="${esc(book.id)}"${book.collection ? ' data-nv-collection-card' : ''}`;
    const pending = book.pending ? ` data-nv-pending="${esc(book.pending.id)}" data-phase="${book.pending.phase}"` : '';
    if (view === 'flow') return `<button type="button" class="nv-flow-book" tabindex="-1" ${label}${pending}>
      <span class="nv-flow-book-render" aria-hidden="true"><span class="nv-flow-volume">
        <span class="nv-flow-spine"><span data-nv-number></span></span>
        <span class="nv-flow-cover">${cover}${book.pending ? `<span class="nv-us-state">${ringHtml(book.pending, downloadText)}</span>` : ''}</span>
        <span class="nv-flow-boards nv-flow-boards-top"></span>
        <span class="nv-flow-boards nv-flow-boards-bottom"></span>
        <span class="nv-flow-boards nv-flow-boards-edge"></span>
        <span class="nv-flow-back"></span>
      </span></span>
    </button>`;
    if (view === 'cover') return `<button type="button" class="nv-card" ${label}>
      <span class="nv-book-object"><span class="nv-book-block"><span class="nv-cover">${cover}</span></span></span>
    </button>`;
    if (book.collection) return `<button type="button" class="nv-card nv-list-row" ${label}>
      <span class="nv-collection-stack"><span class="nv-cover">${cover}</span></span>
      <span class="nv-list-copy"><span class="nv-card-title">${esc(book.title)}</span>
        ${book.author ? `<span class="nv-card-author">${esc(book.author)}</span>` : ''}
        <span class="nv-card-meta">${esc(groupLabel)}</span>
      </span>
    </button>`;
    return `<button type="button" class="nv-card nv-list-row" ${label}>
      <span class="nv-cover">${cover}</span><span class="nv-list-copy">
      <span class="nv-card-title">${esc(book.title)}</span>
      <span class="nv-card-author">${esc(book.author || w.noAuthor)}</span>
      <span class="nv-card-meta">${paged(book) ? (book.format === 'pdf' ? 'PDF' : esc(hostedText.comic)) : book.format === 'web' ? esc(w.webExtent(book.chapterCount)) : book.format === 'wish' ? esc(w.wishExtent) : `${esc(w.chapters(book.chapterCount))} · ${esc(w.chars(book.chars))}`}</span>
      </span>${percent ? `<span class="nv-card-progress">${esc(w.progress(percent / 100))}</span>` : ''}
    </button>`;
  }

  function cancelCollectionMotion() {
    const motion = collectionMotion;
    if (!motion) return;
    collectionMotion = null;
    if (motion.pending) {
      motion.rail.inert = false;
      shelfFlow?.endReorder();
    }
    motion.animations.forEach(animation => animation.cancel());
  }

  async function openShelfCollection(card, group) {
    const rail = view === 'flow' ? card.parentElement : null;
    const origin = rail && !reducedMotion() ? card.querySelector('.nv-flow-volume').getBoundingClientRect() : null;
    cancelCollectionMotion();
    if (origin) {
      rail.inert = true;
      shelfFlow?.beginReorder();
      const animations = [...rail.children].filter(book => book !== card).map(book =>
        book.animate([{ opacity: 1 }, { opacity: 0 }], { id: 'nv-collection-exit', duration: 155, fill: 'forwards' }));
      const pending = { rail, animations, pending: true };
      collectionMotion = pending;
      await Promise.allSettled(animations.map(animation => animation.finished));
      if (collectionMotion !== pending || !aliveNow()) return;
      cancelCollectionMotion();
    }

    releaseShelfFlow();
    collectionId = group.id;
    rootShelfQuery = query;
    query = search.value = '';
    clear.hidden = true;
    main.scrollTop = 0;
    renderShelf(false, group.books[0]);
    if (!origin || reducedMotion()) return;
    const nextRail = bodyEl.querySelector('.nv-flow-rail');
    if (!nextRail) return;
    const bounds = nextRail.getBoundingClientRect();
    const animations = [...nextRail.children].flatMap((book, index) => {
      const target = book.querySelector('.nv-flow-volume').getBoundingClientRect();
      if (target.right <= bounds.left || target.left >= bounds.right) return [];
      const x = origin.left + (origin.width - target.width) / 2 - target.left;
      const y = origin.top + (origin.height - target.height) / 2 - target.top;
      return [book.animate([
        { translate: `${x}px ${y}px`, scale: .8, opacity: index === 0 ? 1 : .36 },
        { translate: '0 0', scale: 1, opacity: 1 }
      ], { id: 'nv-collection-fan', duration: 300, delay: Math.min(index, 8) * 16, easing: 'cubic-bezier(.18,.76,.24,1)', fill: 'both' })];
    });
    const opening = { animations };
    collectionMotion = opening;
    await Promise.allSettled(animations.map(animation => animation.finished));
    if (collectionMotion === opening) cancelCollectionMotion();
  }

  function openBook(card) {
    if (bookId || collectionMotion?.pending || card.dataset.nvPending) return;
    preview.close();
    const target = renderedBooks.get(card.dataset.nvBook);
    if (target?.collection) {
      void openShelfCollection(card, target.collection);
      return;
    }
    cancelCollectionMotion();
    if (view === 'flow') flowBook = card.dataset.nvBook;
    bookId = card.dataset.nvBook;
    recordBook(bookId);
    const flow = bodyEl.querySelector('.nv-flow');
    const entry = flow && !reducedMotion()
      ? { flow, art: shelfFlow?.artFor(card) } : null;
    paint(entry);
  }

  async function paintShelf() {
    if (shelf) { renderShelf(); pollShelfCovers(); fillShelfPdfCovers(); return; }
    bodyEl.innerHTML = `<div class="nv-loading">${esc(w.loading)}</div>`;
    try {
      const data = await loadShelf();
      if (!aliveNow() || tab !== 'shelf' || bookId || reading) return;
      shelf = data;
      renderShelf();
      pollShelfCovers();
      fillShelfPdfCovers();
    } catch (error) {
      if (aliveNow() && tab === 'shelf' && !bookId) bodyEl.innerHTML = emptyState(w.fileError, String(error?.message || error));
    }
  }

  function fillShelfPdfCovers() {
    if (pdfCoverJob) return;
    pdfCoverJob = (async () => {
      while (aliveNow() && tab === 'shelf' && !bookId && !reading && shelf) {
        const book = shelf.books.find(book => book.format === 'pdf' && !book.cover && !triedPdfCovers.has(book.id));
        if (!book) break;
        triedPdfCovers.add(book.id);
        const cover = await createPdfCover(api, book.id);
        const current = shelf?.books.find(item => item.id === book.id);
        if (current && cover) {
          current.cover = cover;
          if (aliveNow() && tab === 'shelf' && !bookId && !reading) renderShelf();
        }
      }
    })().finally(() => { pdfCoverJob = null; });
  }

  function pollShelfCovers() {
    clearTimeout(shelfCoverTimer);
    if (!shelf?.books.some(book => book.coverPending || book.editionPending || book.classificationPending)) return;
    shelfCoverTimer = setTimeout(async () => {
      if (!aliveNow() || tab !== 'shelf' || bookId || reading) return;
      try {
        const next = await loadShelf();
        if (!aliveNow() || tab !== 'shelf' || bookId || reading) return;
        const signature = book => [book.cover, book.classificationPending, JSON.stringify(book.classifications || book.classification), ...(book.editions || []).map(edition => edition.id)].join('|');
        const previous = new Map(shelf?.books.map(book => [book.id, signature(book)]));
        shelf = next;
        if (previous.size !== next.books.length || next.books.some(book => previous.get(book.id) !== signature(book))) renderShelf();
        pollShelfCovers();
      } catch { /* A later shelf refresh can pick up the cached covers. */ }
    }, 1800);
  }

  function shelfEntries() {
    const data = new Map(shelf.books.map(book => [book.id, book]));
    /* 哪些书叠成一摞：和作品库共用 book-stacks.js */
    const collections = bookStacks(shelf, shelfLayout);
    const assigned = new Set(collections.flatMap(group => group.books));
    const opened = collections.find(group => group.id === collectionId);
    if (opened) return { collection: opened, books: opened.books.map(id => data.get(id)) };
    collectionId = '';
    const grouped = collections.map(group => {
      const members = group.books.map(id => data.get(id));
      let recent;
      let lastRead = 0;
      for (const book of members) {
        const readAt = book.lastOpenedAt || book.progress?.updatedAt || 0;
        if (readAt <= lastRead) continue;
        lastRead = readAt;
        recent = book;
      }
      const featured = recent || members.find(book => book.cover) || members[0];
      const authors = new Set(members.map(book => book.author).filter(Boolean));
      return { ...featured, id: group.id, title: group.title, author: authors.size === 1 ? authors.values().next().value : '', collection: group, progress: null,
        aliases: members.flatMap(book => [book.title, ...(book.aliases || [])]),
        lastOpenedAt: Math.max(...members.map(book => book.lastOpenedAt || book.addedAt || 0)),
        addedAt: Math.max(...members.map(book => book.addedAt || 0)) };
    });
    return { books: [...grouped, ...shelf.books.filter(book => !assigned.has(book.id))], collection: null };
  }

  function saveShelfLayout() {
    persistChoice(SHELF_LAYOUT_KEY, JSON.stringify({
      order: Object.fromEntries(shelfLayout.order), collections: shelfLayout.collections, standalone: [...shelfLayout.standalone]
    }));
  }

  function extractShelfBook(card) {
    const { collection } = shelfEntries();
    const id = card.dataset.nvBook;
    if (!collection?.books.includes(id)) return;
    const remaining = collection.books.filter(book => book !== id);
    shelfLayout.standalone.add(id);
    shelfLayout.collections = shelfLayout.collections.flatMap(group => group.id !== collection.id ? [group]
      : remaining.length > 1 ? [{ ...group, books: remaining }] : []);
    if (remaining.length < 2) shelfLayout.order.delete(collection.id);
    saveShelfLayout();
    releaseShelfFlow();
    collectionId = '';
    rootShelfQuery = query = search.value = '';
    clear.hidden = true;
    renderShelf(false, id);
  }

  function moveShelfBook(card, target, before) {
    const source = card.dataset.nvBook;
    const ids = orderedShelf.filter(book => book.id !== source).map(book => book.id);
    const index = ids.indexOf(target.dataset.nvBook);
    if (index < 0) { renderShelf(); return; }
    ids.splice(index + Number(!before), 0, source);
    shelfLayout.order.set(collectionId, ids);
    saveShelfLayout();
    renderShelf(false, source);
  }

  function placeInCollection(group) {
    const keys = new Set(group.books);
    for (const book of shelf.books) {
      if (keys.has(book.id)) for (const edition of book.editions || []) keys.add(edition.id);
    }
    const others = shelfLayout.collections.filter(existing => existing.id !== group.id).flatMap(existing => {
      const books = existing.books.filter(id => !keys.has(id));
      if (books.length > 1 || (existing.followsSeries && books.length)) return [{ ...existing, books }];
      shelfLayout.order.delete(existing.id);
      return [];
    });
    shelfLayout.collections = [group, ...others];
    saveShelfLayout();
  }

  function groupShelfBook(card, target) {
    const source = card.dataset.nvBook;
    const destination = renderedBooks.get(target.dataset.nvBook);
    if (!destination || !shelf.books.some(book => book.id === source)) return;
    if (destination.collection) {
      const group = destination.collection;
      if (group.books.includes(source)) return;
      placeInCollection({ ...group, followsSeries: (shelf.collections || []).some(item => item.id === group.id) || Boolean(group.followsSeries),
        books: [...group.books, source] });
      renderShelf(false, group.id);
      toast(w.addedToCollection(group.title));
      return;
    }
    createShelfCollection([destination.id, source]);
  }

  function createShelfCollection(books) {
    const dialog = document.createElement('dialog');
    dialog.className = 'nv-collection-dialog';
    dialog.setAttribute('aria-labelledby', 'nv-new-collection-title');
    dialog.innerHTML = `<form>
      <h2 id="nv-new-collection-title">${esc(w.createCollection)}</h2>
      <label><span>${esc(w.collectionName)}</span><input name="title" required maxlength="80" autocomplete="off"></label>
      <div><button type="button" class="nv-ghost" data-nv-cancel-group>${esc(w.close)}</button>
        <button type="submit" class="nv-primary" disabled>${esc(w.createCollection)}</button></div>
    </form>`;
    collectionDialog = dialog;
    page.append(dialog);
    const form = dialog.querySelector('form');
    const input = form.elements.title;
    const submit = form.querySelector('[type="submit"]');
    input.addEventListener('input', () => { submit.disabled = !input.value.trim(); });
    dialog.querySelector('[data-nv-cancel-group]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => { collectionDialog = null; dialog.remove(); }, { once: true });
    form.onsubmit = event => {
      event.preventDefault();
      const title = input.value.trim();
      if (!title || !aliveNow() || books.some(id => !shelf?.books.some(book => book.id === id))) return;
      const group = { id: 'custom-' + crypto.randomUUID(), title, books };
      placeInCollection(group);
      dialog.close();
      releaseShelfFlow();
      collectionId = '';
      rootShelfQuery = query = search.value = '';
      clear.hidden = true;
      renderShelf(false, group.id);
    };
    dialog.showModal();
    input.focus();
  }

  function drawCollectionHeader(collection) {
    bodyEl.querySelector('[data-nv-collection-head]')?.remove();
    if (!collection) return;
    const header = document.createElement('header');
    header.dataset.nvCollectionHead = '';
    header.className = 'nv-collection-head';
    header.innerHTML = `<button type="button" class="nv-back">‹ ${esc(w.back)}</button>
      <h2>${esc(collection.title)}</h2><span>${esc(w.volumes(collection.books.length))}</span>`;
    header.querySelector('button').onclick = () => {
      cancelCollectionMotion();
      releaseShelfFlow();
      flowBook = collection.id;
      collectionId = '';
      query = rootShelfQuery;
      search.value = query;
      clear.hidden = !query;
      main.scrollTop = 0;
      renderShelf();
    };
    bodyEl.prepend(header);
  }

  function renderShelf(animate = false, focusId) {
    if (shelfDrag.active() || collectionMotion?.pending || unifiedSearch.active()) return;
    preview.close();
    const { books, collection } = shelfEntries();
    renderedBooks = new Map(books.map(book => [book.id, book]));
    updateSortOptions();
    const shelved = new Map(shelf.books.map(book => [book.id, book]));
    const versionClasses = book => book?.classifications || [book?.classification];
    const classesOf = book => book.collection ? book.collection.books.flatMap(id => versionClasses(shelved.get(id))) : versionClasses(book);
    categories.hidden = Boolean(collection) || !books.length;
    if (!books.length) {
      orderedShelf = [];
      releaseShelfFlow();
      /* 空书架：工具栏收起，两条路摆在中间，搜书排在前面 */
      toolbar.hidden = true;
      bodyEl.innerHTML = emptyState(w.shelfEmpty, w.shelfEmptyGuide, `<div class="nv-empty-actions">
        <button type="button" class="nv-primary nv-empty-find" data-nv-go-discover><span class="nv-spark" aria-hidden="true">✦</span>${esc(w.findBooks)}</button>
        <button type="button" class="nv-ghost" data-nv-go-local>${esc(w.importFiles)}</button></div>`);
      bodyEl.querySelector('[data-nv-go-discover]').onclick = () => navigateShelf('discover');
      bodyEl.querySelector('[data-nv-go-local]').onclick = () => navigateShelf('local');
      return;
    }
    /* 空书架收起的工具栏在书架有书时放回来：监视文件夹、书库等直接重画书架的路径不经过 paint() */
    toolbar.hidden = false;
    const terms = searchTerms(query);
    const scope = new Map(books.filter(book => matchesBookSearch(book, terms)).map(book => [book.id, classesOf(book)]));
    if (!collection) {
      const pending = books.some(book => scope.has(book.id) && (book.collection
        ? book.collection.books.some(id => shelved.get(id)?.classificationPending) : book.classificationPending));
      categories.update([...scope.values()], shelf.categoryLabels, pending);
    }
    const byTitle = (a, b) => collator.compare(a.title, b.title);
    const comparators = {
      recent: (a, b) => (b.lastOpenedAt ?? b.addedAt ?? 0) - (a.lastOpenedAt ?? a.addedAt ?? 0),
      added: (a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0),
      title: byTitle,
      author: (a, b) => Number(!a.author) - Number(!b.author) || collator.compare(a.author || '', b.author || ''),
      progress: (a, b) => (b.progress?.percent ?? 0) - (a.progress?.percent ?? 0)
    };
    const order = new Map((shelfLayout.order.get(collectionId) || []).map((id, index) => [id, index]));
    const rank = book => order.get(book.id) ?? (book.collection ? -1 : Infinity);
    orderedShelf = [...books].sort((a, b) => {
      const left = rank(a), right = rank(b);
      if (left !== right) return left - right;
      return collection && sort === 'recent' ? 0 : comparators[sort](a, b) || byTitle(a, b) || collator.compare(a.id, b.id);
    });
    const matches = orderedShelf.filter(book => scope.has(book.id) && (collection || categories.matches(scope.get(book.id))));
    /* 书架流：下载中的书也排进书列（占位封面 + 进度环）；它不在 renderedBooks 里，所以不会被抽出来 */
    if (view === 'flow' && !collection) matches.unshift(...pendingTasks().map(task => ({ id: 'pending-' + task.id, title: task.title, author: task.author,
      cover: task.cover || pendingCovers.get(task.id) || '', pending: task })));
    if (!matches.length) {
      releaseShelfFlow();
      bodyEl.innerHTML = emptyState(w.noMatches, w.noMatchesHint);
      drawCollectionHeader(collection);
      return;
    }

    const currentFlowBook = focusId ?? shelfFlow?.id() ?? flowBook;
    let grid = view === 'flow' && !shelfFlow ? null : bodyEl.querySelector(`[data-nv-layout="${view}"]`);
    const move = animate && grid && view !== 'flow' && !reducedMotion();
    const oldCards = new Map(Array.from(grid?.children ?? [], card => [card.dataset.nvBook, card]));
    const positions = new Map();
    if (move) {
      for (const [id, card] of oldCards) {
        card.getAnimations().filter(animation => animation.id === 'nv-reorder').forEach(animation => animation.cancel());
        const rect = card.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < innerHeight) positions.set(id, rect);
      }
    }
    if (!grid) {
      releaseShelfFlow();
      grid = document.createElement('div');
      grid.dataset.nvLayout = view;
      grid.className = { cover: 'nv-grid', list: 'nv-list-view', flow: 'nv-flow-rail' }[view];
      if (view === 'flow') {
        main.classList.add('nv-flow-active');
        page.classList.add('nv-flow-active');
        bodyEl.classList.add('nv-flow-active');
        bodyEl.innerHTML = '<div class="nv-flow"><div class="nv-flow-stage"></div><h2 class="nv-flow-title" data-title></h2></div>';
        const flow = bodyEl.firstElementChild;
        applyShelfFlowSettings(flow, shelf.flowSettings);
        flow.prepend(grid);
        shelfFlow = bindShelfFlow(grid, { title: flow.querySelector('[data-title]'), main, openBook,
          getBook: id => renderedBooks.get(id), api, esc, w, locale });
      } else {
        grid.onclick = event => {
          const card = event.target.closest('[data-nv-book]');
          if (card) openBook(card);
        };
        bodyEl.replaceChildren(grid);
      }
    }
    const template = document.createElement('template');
    const cards = matches.map(book => {
      const old = oldCards.get(book.id);
      const count = String(book.collection?.books.length || 0);
      if (old && old.dataset.nvTitle === book.title && old.dataset.nvCount === count &&
          novelCoverSource(old.querySelector('.nv-cover img, .nv-flow-cover img')) === (book.cover || '')) return old;
      template.innerHTML = bookCard(book);
      const card = template.content.firstElementChild;
      card.dataset.nvTitle = book.title;
      card.dataset.nvCount = count;
      bindNovelCover(card.querySelector('.nv-cover img, .nv-flow-cover img'), card.querySelector('.nv-flow-volume'));
      if (view === 'cover') {
        const cover = card.querySelector('.nv-book-object');
        cover.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch' && !shelfDrag.active()) preview.open(book, cover); });
        cover.addEventListener('pointerleave', preview.close);
        card.addEventListener('focus', () => { if (card.matches(':focus-visible')) preview.open(book, cover); });
        card.addEventListener('blur', preview.close);
        card.addEventListener('keydown', event => { if (event.key === 'Escape') preview.close(); });
      }
      return card;
    });
    grid.replaceChildren(...cards);
    syncPending();
    drawCollectionHeader(collection);
    if (view === 'flow') {
      grid.parentElement.toggleAttribute('data-nv-has-collections', matches.some(book => book.collection));
      shelfFlow.reset(currentFlowBook);
    }
    if (move) {
      const movement = cards.flatMap(card => {
        const before = positions.get(card.dataset.nvBook);
        if (!before) return [];
        const after = card.getBoundingClientRect();
        const x = before.left - after.left, y = before.top - after.top;
        return (x || y) && after.bottom > 0 && after.top < innerHeight ? [{card, x, y}] : [];
      });
      for (const {card, x, y} of movement) {
        card.animate([{translate: x + 'px ' + y + 'px'}, {translate: '0 0'}],
          {id: 'nv-reorder', duration: 280, easing: 'cubic-bezier(.22,.8,.28,1)'});
      }
    }
  }

  function releaseShelfFlow() {
    if (!shelfFlow) return;
    flowBook = shelfFlow.id() ?? flowBook;
    shelfFlow.destroy();
    shelfFlow = null;
    main.classList.remove('nv-flow-active');
    page.classList.remove('nv-flow-active');
    bodyEl.classList.remove('nv-flow-active');
  }

  /* ---------------- 详情 ---------------- */

  async function paintDetail(id, entry, previous) {
    const request = ++detailRequest;
    const stale = () => cancelled || !aliveNow() || reading || bookId !== id || request !== detailRequest;
    const animations = [];
    let flight;
    let cancelled = false;
    function stop() {
      if (cancelled) return;
      cancelled = true;
      for (const animation of animations) animation.cancel();
      flight?.remove();
      entry.flow.inert = false;
      toolbar.inert = false;
      if (stopDetailEntry === stop) stopDetailEntry = null;
    }
    if (entry) {
      entry.flow.inert = true;
      toolbar.inert = true;
      stopDetailEntry = stop;
    } else if (!previous) {
      bodyEl.innerHTML = `<div class="nv-loading">${esc(w.loading)}</div>`;
    }
    let detail;
    try {
      detail = await api('novel_detail', { id });
    } catch (error) {
      if (stale()) return;
      if (previous) {
        bookId = previous.id;
        if (previous.picker) previous.picker.value = previous.id;
        toast(String(error?.message || error));
        return;
      }
      if (entry) {
        stop();
        releaseShelfFlow();
        toolbar.hidden = true;
        categories.hidden = true;
      }
      bodyEl.innerHTML = emptyState(w.notFound, String(error?.message || error));
      return;
    }
    if (stale()) return;
    if (readOnOpen === id && detail.book.format === 'web') {
      readOnOpen = '';
      openWebBook(detail.book, detail.progress?.chapterIdx);
      return;
    }
    if (entry) {
      if (!reducedMotion()) {
        flight = liftCoverForDetail(entry.art);
        for (const surface of [entry.flow, toolbar]) {
          animations.push(surface.animate([{ opacity: 1 }, { opacity: 0 }],
            { id: 'nv-detail-enter', duration: 135, easing: 'ease-in', fill: 'forwards' }));
        }
        await Promise.all(animations.map(animation => animation.finished.catch(() => {})));
      }
      if (stale()) return;
      releaseShelfFlow();
      toolbar.hidden = true;
      categories.hidden = true;
      toolbar.inert = false;
    }
    const book = detail.book;
    let startAt = detail.progress || null;
    let detailRefresh = 0;
    /* 库里的头部（library-book-head.js）：清晰封面、读到哪、章节、漫画页带、这个系列；bindDetailHead 之后才挂上 */
    let bookHeadView = null;
    const savedText = pdfSavedMessages[locale] || pdfSavedMessages.zh;
    const categoryText = categoryMessages(locale);
    const coverHtml = source => source
      ? `<img src="${esc(source)}" alt="" draggable="false">`
      : plainCover(book, esc, 'nv-spine-lg');
    const headWords = bookHeadText[locale] || bookHeadText.zh;
    const atOf = progress => progress && (paged(book) ? onlineLabels.atPage((progress.page || 0) + 1)
      : book.format === 'web' ? onlineLabels.atEpisode((progress.chapterIdx || 0) + 1) : onlineLabels.atChapter((progress.chapterIdx || 0) + 1));
    /* 头部书名下那一行：读到的那章的章名（主按钮上已经写着第几章 / 话），没有章名时是第几章 / 页 */
    const chapterAt = progress => {
      if (!progress) return '';
      const title = !paged(book) && String(detail.chapters?.find(chapter => chapter.idx === (progress.chapterIdx || 0))?.title || '').trim();
      return title || atOf(progress);
    };
    const readLabel = () => book.format === 'wish' ? sourceText.local : startAt ? w.continueReading : w.start;
    const bookPrimary = { label: readLabel(), at: atOf(startAt) || '', attrs: { 'data-nv-read': true } };
    /* the primary's menu: every chapter, the one you are in marked (paged books and wishes have no chapters to jump to) */
    const chapterList = !paged(book) && book.format !== 'wish' && Array.isArray(detail.chapters) ? detail.chapters : [];
    const chapterMenu = chapterList.length > 1 ? `<p class="dh-head">${esc(headWords.jump)}</p>${chapterList.map(chapter =>
      `<button type="button" data-nv-jump="${chapter.idx}"${chapter.idx === (startAt?.chapterIdx ?? -1) ? ' aria-current="true"' : ''}><span class="dh-item-n">${chapter.idx + 1}</span><span class="dh-item-t">${esc(chapter.title || atOf({ chapterIdx: chapter.idx }))}</span></button>`).join('')}` : '';
    const lastDate = seconds => seconds ? new Date(seconds * 1000).toLocaleDateString(locale === 'en' ? 'en-US' : locale === 'ja' ? 'ja-JP' : 'zh-CN', { month: 'short', day: 'numeric' }) : '—';
    const progressStat = () => {
      const total = paged(book) ? 0 : Number(book.chapterCount) || chapterList.length;
      const now = startAt ? (paged(book) ? (startAt.page || 0) + 1 : (startAt.chapterIdx || 0) + 1) : 0;
      const percent = Math.max(0, Math.min(1, Number(startAt?.percent) || (total ? now / total : 0)));
      return `<dt>${esc(headWords.progress)}</dt><dd>${now ? now : '—'}${total ? `<small>/ ${total}</small>` : ''}<span class="dh-progress" aria-hidden="true"><i style="width:${(percent * 100).toFixed(1)}%"></i></span></dd>`;
    };
    /* 上次阅读 sits beside 继续阅读 as on a game's page (Steam's LAST PLAYED beside PLAY), so the column keeps what the book is */
    bookPrimary.last = { label: headWords.last, value: startAt?.updatedAt ? lastDate(startAt.updatedAt) : '', attrs: { 'data-nv-last': true } };
    const bookStats = `<div data-nv-progress>${progressStat()}</div><div class="dh-stat-group" data-nv-category-facts></div>`;
    const bookSettings = `<div class="nv-category-edit" data-select-glass><label><span>${esc(categoryText.kind)}</span><select aria-label="${esc(categoryText.kind)}" data-nv-category-kind></select></label>
                  <span class="nv-category-note dh-help" data-nv-category-note role="status"></span></div><div class="dh-sep" role="separator"></div><button type="button" class="dh-danger" data-nv-remove data-dh-keep>${esc(w.remove)}</button>`;
    const bookCover = `<div class="nv-detail-cover tv-card tv-holo"><div class="tv-face">${coverHtml(book.cover)}<i class="tv-foil"></i><i class="tv-glare"></i></div></div>`;
    const bookNotes = `<p class="xp-work-line" data-xp-work hidden></p>
                ${book.source === 'syosetu' ? `<p data-nv-web-edition>${esc(webText.findingZh)}</p>` : ''}
                ${detail.editions?.length > 1 || ['txt', 'epub'].includes(book.format) ? `<div class="nv-edition-row">${detail.editions?.length > 1 ? editionOptions(detail.editions, id, locale, esc) : ''}${
                  ['txt', 'epub'].includes(book.format) ? `<button type="button" class="nv-edition-find" data-nv-find-language>${esc(headWords.otherLanguage)}</button>` : ''}</div>` : ''}
                ${book.format === 'wish' ? `<p class="nv-wish-note" role="note">${esc(w.wishNote)}</p>` : ''}
                ${book.localPath ? `<p class="nv-file-row"><span class="nv-file-label">${esc(storageText.location)}</span><span class="nv-file-path" title="${esc(book.localPath)}"><bdi>${esc(book.localPath)}</bdi></span><button type="button" class="nv-file-copy" data-nv-copy-path>${esc(storageText.copy)}</button></p>` : ''}`;
    /* 库里正文上方有整张章节表（library-book-head.js），主按钮不再挂一个同样的章节下拉（12-19 店主：多余） */
    const bookHead = { esc, locale, kind: 'book', title: book.title, primary: bookPrimary, launchMenu: ctx.inLibrary ? '' : chapterMenu, settings: bookSettings };
    const next = document.createElement('div');
    /* 作品资料 opens first (2026-12-16, owner: 「动态不要优先于作品资料啊」); a repaint of the same book keeps the tab it was on */
    const firstTab = previous?.tab || 'info';
    next.innerHTML = `
      <div class="nv-detail nv-book-detail">
        ${detailStickyHTML({ ...bookHead, thumb: book.cover || '' })}
        ${detailHeadHTML({ ...bookHead, cover: bookCover, coverRatio: '5 / 7', titleTag: 'h2', className: ctx.inLibrary ? 'dh-bookhead' : '',
          eyebrow: `<span class="nv-category-lead" data-nv-category-lead></span><span class="nv-detail-facts">${paged(book) ? `${book.format === 'pdf' ? 'PDF' : esc(hostedText.comic)} · ${esc(w.readingTime)} <span data-nv-time>${esc(readingDuration(detail.seconds, locale, w))}</span>` : book.format === 'web' ? `${esc(w.webExtent(book.chapterCount))} · ${esc((book.languages || '').toUpperCase())}` : book.format === 'wish' ? esc(w.wishExtent) : `${esc(w.chapters(book.chapterCount))} · ${esc(w.chars(book.chars))} · ${esc((book.languages || '').toUpperCase() || '—')}`}</span>`,
          sub: `<span class="nv-detail-author">${esc(book.author || book.catalog?.author || w.noAuthor)}</span>`,
          tags: '<div class="dh-tag-list" data-nv-category-tags></div>', notes: bookNotes, stats: { html: bookStats, attrs: { 'data-nv-category': true } } })}
        ${detailTabsHTML({ esc, attr: 'data-nv-tab', className: 'nv-detail-tabs', current: firstTab === 'info' ? 'overview' : firstTab,
          tabs: [['overview', 'info'], ['discuss'], ['activity'], ['sessions'], ['words'], ['sentences']].map(([id, value = id]) => ({ id, value, hidden: id === 'discuss', label: id === 'discuss' ? talkTab(locale) : headWords[value] })) })}
        <div class="nv-detail-activity" data-nv-activity${firstTab === 'activity' ? '' : ' hidden'}>${activityHTML({ esc, locale })}</div>
        <div class="nv-detail-records" data-nv-records hidden></div>
        <div class="nv-detail-records nv-detail-talk" data-nv-talk hidden></div>
        <div class="nv-detail-layout"${firstTab === 'info' ? '' : ' hidden'}>
          <div class="nv-detail-main">
            ${paged(book) ? `<section class="nv-detail-contents nv-saved-pages" data-nv-saved-pages aria-busy="true" aria-labelledby="nv-saved-heading">
              <h3 id="nv-saved-heading">${esc(savedText.title)}</h3>
              <ul data-nv-saved-list></ul><p class="settings-help" data-nv-saved-note role="status"></p>
            </section>` : ''}
          </div>
          <section class="nv-detail-side" aria-label="${esc(onlineLabels.info)}"></section>
        </div>
      </div>`;
    const detailView = next.firstElementChild;
    detailView.dataset.nvDetailId = book.id;
    /* 2026-12-12 the experience this book has brought (services/xp.cjs workXp: its reading, chapters and finish) */
    {
      const slot = detailView.querySelector('[data-xp-work]');
      if (slot) Promise.all([import('./xp.js'), api('xp_works', { works: ['book:' + book.id] })]).then(([m, r]) => {
        const n = Number(r?.['book:' + book.id]) || 0;
        if (n > 0) { slot.innerHTML = m.xpWorkHTML(n, { locale, esc, kind: 'book' }); slot.hidden = false; }
      }).catch(() => {});
    }
    const targetCover = detailView.querySelector('.nv-detail-cover img');
    const currentCover = previous?.view.querySelector('.nv-detail-cover img');
    if (previous && targetCover && novelCoverSource(currentCover) === book.cover) {
      targetCover.replaceWith(currentCover);
    } else {
      bindNovelCover(targetCover);
      if (previous && targetCover && !targetCover.complete) {
        let timeout;
        await Promise.race([targetCover.decode().catch(() => {}),
          new Promise(resolve => { timeout = setTimeout(resolve, 200); })]);
        clearTimeout(timeout);
        if (stale()) return;
      }
    }
    const keepFocus = previous?.picker === document.activeElement;
    disposeSavedPages?.();
    disposeSavedPages = undefined;
    disposeHead?.();
    disposeBookHeadView?.();
    disposeBookHeadView = undefined;
    bodyEl.replaceChildren(detailView);
    const webEdition = detailView.querySelector('[data-nv-web-edition]');
    if (webEdition) {
      api('novel_web_work', { id: book.remoteId }).catch(() => ({ error: 'WEBNOVEL_INTERNAL' })).then(work => {
        if (webEdition.isConnected) webEdition.textContent = pairedEdition(work, webText);
      });
    }
    const editionPicker = detailView.querySelector('[data-nv-edition]');
    if (keepFocus) editionPicker?.focus({ preventScroll: true });
    editionPicker?.addEventListener('change', () => {
      const nextId = editionPicker.value;
      if (bookId === nextId) return;
      bookId = nextId;
      if (nextId === book.id) {
        ++detailRequest;
        return;
      }
      paintDetail(nextId, null, { id: book.id, view: detailView, picker: editionPicker });
    });
    /* 封面是和游戏详情页同一张镭射卡（holo-card.js 的 cardify）：换图只换卡面里的图，光泽层留着 */
    const setCover = cover => {
      const face = detailView.querySelector('.nv-detail-cover .tv-face');
      face.querySelector('img, .nv-spine')?.remove();
      face.insertAdjacentHTML('afterbegin', coverHtml(cover));
      bindNovelCover(face.querySelector('img'));
      /* 库里看得见的是头部那张清晰封面 */
      bookHeadView?.setCover(cover);
    };
    if (book.format === 'pdf' && !book.cover) createPdfCover(api, book.id).then(cover => {
      if (!cover || !detailView.isConnected || !aliveNow()) return;
      book.cover = cover;
      setCover(cover);
      shelf = null;
    });
    bindBookCategory(detailView, { book, api, locale, toast, onChange: () => { shelf = null; } });
    const bookActions = detailView.querySelector('.dh-bar [data-dh-actions]');
    /* 小说缺的语言从「下载别的语言版本」去找，这里只留漫画按话找对应版本 */
    if (book.source === 'local' && paged(book)) presets.bindFind(bookActions, book.id);
    bindBookArchiveButton(bookActions, { api, book, locale, esc, toast, openSettings: openSettings && (() => openSettings('translation')) });
    /* the archive button is one of the head's same-size capsules */
    bookActions.querySelector('[data-nv-book-memory]')?.setAttribute('class', 'dh-secondary');
    enhanceSelects(detailView.querySelector('.nv-category-edit'));
    cardify(detailView.querySelector('.nv-detail-cover'));
    const refreshPairing = () => {
      shelf = null;
      if (detailView.isConnected && aliveNow() && !reading && bookId === book.id) {
        void paintDetail(book.id, null, { id: book.id, view: detailView, tab: 'info' });
      }
    };
    /* 缺的语言就地去找：下完连到这本书上（novel-language-download.js） */
    const findLanguage = () => languageDownload({ api, esc, locale, downloads, kind: 'novel', title: book.title, author: book.author,
      aliases: [book.originalTitle, ...(book.aliases || [])].filter(Boolean),
      partner: { id: book.id, language: editionLanguage(detail.editions.find(edition => edition.id === book.id) || book) },
      have: detail.editions.map(editionLanguage).filter(Boolean), onOpenBook: openShelfBook }).then(refreshPairing);
    detailView.querySelector('[data-nv-find-language]')?.addEventListener('click', () => void findLanguage());
    bindNovelOnline(detailView, { book, api, esc, locale, isCurrent: aliveNow, toast, pairing: detail, onPair: refreshPairing, onCover: cover => {
      if (cover) setCover(cover);
      // Returning to the shelf should pick up the new image even if polling paused here.
      shelf = null;
    } });
    if (entry && reducedMotion()) stop();
    else if (entry) {
      const target = bodyEl.querySelector('.nv-detail-cover img');
      /* 飞过来的封面是正的：落地时卡片先摆正，落稳后再转回镭射卡的小倾角 */
      const card = bodyEl.querySelector('.nv-detail-cover');
      if (flight) card.classList.add('nv-cover-landing');
      const incoming = bodyEl.querySelectorAll(flight ? '.dh-title, .dh-bar, .dh-tags, .dh-notes, .nv-detail-tabs, .nv-detail-activity:not([hidden]), .nv-detail-contents, .nv-detail-side' : '.nv-detail');
      const landing = flight?.land(target);
      for (const surface of incoming) {
        animations.push(surface.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }],
          { id: 'nv-detail-enter', duration: 310, easing: 'cubic-bezier(.16,1,.3,1)' }));
      }
      Promise.all([landing, ...animations.map(animation => animation.finished.catch(() => {}))]).then(() => {
        card.classList.remove('nv-cover-landing');
        stop();
      });
    }
    const open = (chapterIdx, charOffset, startPage) => {
      bookId = book.id;
      ++detailRefresh;
      reading = { id: book.id, title: book.title, format: book.format, cover: book.cover, chapterIdx: chapterIdx || 0, charOffset: charOffset || 0, startPage, detail, refreshDetail, resume: resumeReading };
      resumeReading = false;
      ctx.onReading?.(book.id, true);
      paint();
    };
    const readButton = detailView.querySelector('[data-nv-read]');
    /* 继续阅读后面用小字标出读到哪一话 / 章 / 页（CSS 用 data-nv-at 画出来，按钮文字不变） */
    function paintReadButton() {
      readButton.querySelector('.dh-label').textContent = readLabel();
      const at = atOf(startAt);
      let mark = readButton.querySelector('.dh-at');
      if (at) {
        readButton.dataset.nvAt = at;
        if (!mark) readButton.append(mark = Object.assign(document.createElement('span'), { className: 'dh-at' }));
        mark.setAttribute('aria-hidden', 'true');
        mark.dataset.at = at;
      } else {
        delete readButton.dataset.nvAt;
        mark?.remove();
      }
      const progress = detailView.querySelector('[data-nv-progress]');
      if (progress) progress.innerHTML = progressStat();
      const last = detailView.querySelector('[data-nv-last]');
      if (last) last.textContent = lastDate(startAt?.updatedAt);
      detailView.querySelectorAll('[data-nv-jump]').forEach(item => item.toggleAttribute('aria-current', Number(item.dataset.nvJump) === (startAt?.chapterIdx ?? -1)));
      bookHeadView?.update(startAt, chapterAt(startAt));
    }
    paintReadButton();
    readButton.onclick = () => book.format === 'wish' ? attachWishFile(book, readButton)
      : book.format === 'web' ? openWebBook(book, startAt?.chapterIdx)
      : open(startAt?.chapterIdx || 0, startAt?.charOffset || 0, startAt?.page || 0);
    detailView.querySelectorAll('[data-nv-jump]').forEach(item => item.onclick = () => {
      const chapterIdx = Number(item.dataset.nvJump) || 0;
      if (book.format === 'web') openWebBook(book, chapterIdx);
      else open(chapterIdx, 0, 0);
    });
    let disposeActivity = null;
    /* 阅读记录 / 关联单词 / 收录句子: a game's page's tabs and views (detail-sessions.js, detail-collect.js) on this book's
       sessions and the words and sentences saved while reading it (bridge book_records) */
    let records = null, disposeRecords = () => {};
    const collect = { words: {}, sentences: {} };
    const showRecords = async tab => {
      const host = detailView.querySelector('[data-nv-records]');
      disposeRecords(); disposeRecords = () => {};
      records ??= Promise.all([api('book_records', { id: book.id }), import('./detail-sessions.js'), import('./detail-collect.js')]);
      const [data, sessions, collected] = await records.catch(() => { records = null; return []; });
      if (!data || !aliveNow() || host.hidden || detailView.querySelector('[data-nv-tab][aria-selected="true"]')?.dataset.nvTab !== tab) return;
      if (tab === 'sessions') host.innerHTML = sessions.sessionsView(data.sessions, { locale, esc, number: n => Number(n || 0).toLocaleString(), duration: seconds => readingDuration(seconds, locale, w) });
      else if (tab === 'words') disposeRecords = collected.mountWords(host, { words: data.words, counts: data.counts?.words, locale, esc, state: collect.words, canLaunch: false }) || (() => {});
      else disposeRecords = collected.mountSentences(host, { sentences: data.sentences, locale, esc, state: collect.sentences, api, gameId: '', toast, canLaunch: false,
        onRemoved: id => { data.sentences = data.sentences.filter(one => one.id !== id); void showRecords('sentences'); } }) || (() => {});
    };
    /* 讨论（talk-view.js）：关着的时候整块拆掉，再打开是新的 */
    let stopTalk = () => {};
    const showTab = tab => {
      const talk = detailView.querySelector('[data-nv-talk]'); stopTalk(); stopTalk = () => {}; talk.replaceChildren(); talk.hidden = tab !== 'discuss';
      if (tab === 'discuss') stopTalk = mountWorkTalk(talk, { api, locale, esc, toast, isCurrent: aliveNow, work: { key: 'book:' + book.id, title: book.title } });
      detailView.querySelectorAll('[data-nv-tab]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.nvTab === tab)));
      detailView.querySelector('[data-nv-activity]').hidden = tab !== 'activity';
      detailView.querySelector('.nv-detail-layout').hidden = tab !== 'info';
      const record = ['sessions', 'words', 'sentences'].includes(tab);
      detailView.querySelector('[data-nv-records]').hidden = !record;
      if (record) void showRecords(tab);
      if (tab === 'activity' && !disposeActivity) disposeActivity = mountActivity(detailView.querySelector('[data-nv-activity]'), { api, kind: 'book', id: book.id, locale, esc, toast,
        title: book.title, cover: book.cover || '', chapters: detail.chapters?.length || book.chapterCount || 0,
        meta: startAt ? atOf(startAt) || '' : '', isCurrent: aliveNow });
    };
    detailView.querySelectorAll('[data-nv-tab]').forEach(button => { button.onclick = () => showTab(button.dataset.nvTab); });
    showTab(firstTab);
    void talkReady(api).then(ready => { const tab = detailView.querySelector('[data-nv-tab=discuss]'); if (ready && tab) tab.hidden = false; });
    const disposeBookHead = bindDetailHead(detailView.querySelector('.dh'), { api, kind: 'book', id: book.id, locale, toast, glow: book.cover || '',
      sticky: detailView.querySelector('[data-dh-sticky]'),
      onInfo: () => { showTab('info'); detailView.querySelector('.nv-detail-side')?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }); } });
    if (ctx.inLibrary) bookHeadView = mountBookHead(detailView.querySelector('.dh'), { api, locale, esc, book, detail, progress: startAt, at: chapterAt(startAt),
      seriesOf: ctx.seriesOf, onSelectBook: ctx.onSelectBook,
      openChapter: chapterIdx => book.format === 'web' ? openWebBook(book, chapterIdx) : open(chapterIdx, 0, 0),
      openPage: page => open(0, 0, page) });
    if (bookHeadView) disposeBookHeadView = () => bookHeadView.dispose();
    disposeHead = () => { disposeBookHead(); disposeActivity?.(); disposeRecords(); stopTalk(); };
    if (readOnOpen === book.id) {
      readOnOpen = '';
      if (book.format !== 'wish') readButton.click();
    }
    const savedPages = detailView.querySelector('[data-nv-saved-pages]');
    const savedPageList = savedPages && bindPdfSavedPages(savedPages, { id: book.id, locale, openPage: page => open(0, 0, page - 1) });
    disposeSavedPages = savedPageList || undefined;
    function refreshDetail(progressSaved) {
      const refresh = ++detailRefresh;
      void savedPageList?.refresh();
      void Promise.resolve(progressSaved).then(progress =>
        paged(book) ? api('novel_detail', { id: book.id }) : progress && { progress }
      ).then(current => {
        if (!current) return;
        if (refresh !== detailRefresh || !aliveNow() || reading || bookId !== book.id || !detailView.isConnected) return;
        startAt = current.progress || null;
        paintReadButton();
        const time = detailView.querySelector('[data-nv-time]');
        if (time) time.textContent = readingDuration(current.seconds, locale, w);
      }).catch(() => { /* Keep the current detail if refreshing its progress fails. */ });
    }
    const copyButton = detailView.querySelector('[data-nv-copy-path]');
    if (copyButton) copyButton.onclick = async () => {
      try {
        await navigator.clipboard.writeText(book.localPath);
        copyButton.textContent = storageText.copied;
      } catch (error) { toast(String(error?.message || error)); }
    };
    const removeButton = bodyEl.querySelector('[data-nv-remove]');
    removeButton.onclick = async () => {
      if (removeButton.dataset.armed !== '1') {
        removeButton.dataset.armed = '1';
        removeButton.textContent = w.removeConfirm;
        clearTimeout(pickTimer);
        pickTimer = setTimeout(() => { removeButton.dataset.armed = ''; removeButton.textContent = w.remove; }, 3200);
        return;
      }
      removeButton.disabled = true;
      try {
        await api('novel_remove', { id });
        shelf = null;
        bookId = '';
        toast(w.removed);
        if (ctx.onRemoved) ctx.onRemoved(id); else paint();
      } catch (error) {
        removeButton.disabled = false;
        toast(String(error?.message || error));
      }
    };
  }

  /* ---------------- 本地 ---------------- */

  function renderCandidates() {
    const list = bodyEl.querySelector('[data-nv-list]');
    if (!list) return;
    if (!candidates.length) { list.innerHTML = ''; return; }
    list.innerHTML = candidates.map((file, index) => `
      <label class="nv-file">
        <input type="checkbox" data-nv-pick="${index}" ${file.checked ? 'checked' : ''}>
        <span class="nv-file-name">${esc(file.name)}</span>
        <span class="nv-file-kind">${esc(file.kind === 'comic' ? hostedText.comic : /\.zip$/i.test(file.path) ? 'ZIP' : file.kind.toUpperCase())}</span>
        <span class="nv-file-size">${esc((file.size / 1024).toFixed(0))} KB</span>
      </label>`).join('');
    list.querySelectorAll('[data-nv-pick]').forEach(box => box.addEventListener('change', () => {
      const item = candidates[Number(box.dataset.nvPick)];
      if (item) item.checked = box.checked;
      updateImportBar();
    }));
    updateImportBar();
  }

  function updateImportBar() {
    const count = candidates.filter(file => file.checked).length;
    const info = bodyEl.querySelector('[data-nv-count]');
    const button = bodyEl.querySelector('[data-nv-import]');
    if (info) info.textContent = count ? w.selected(count) : '';
    if (button) button.disabled = !count || importing;
  }

  async function importSelected(paths = candidates.filter(file => file.checked).map(file => file.path)) {
    if (!paths.length || importing) return;
    importing = true;
    updateImportBar();
    const button = bodyEl.querySelector('[data-nv-import]');
    if (button) button.textContent = w.importing;
    try {
      const result = await api('novel_import', { paths });
      if (!aliveNow()) return;
      const done = result.imported.length;
      const skipped = result.skipped.length;
      const failed = result.failed.length;
      if (done) toast(w.importDone(done));
      else if (skipped && !failed) toast(w.importSkipped(skipped));
      else if (failed) toast(`${w.importFailed(failed)} · ${novelImportError(locale, result.failed[0].error)}`);
      shelf = null;
      candidates = [];
      navigateShelf('shelf');
      return;
    } catch (error) {
      toast(String(error?.message || error));
    } finally {
      importing = false;
      if (aliveNow()) {
        const again = bodyEl.querySelector('[data-nv-import]');
        if (again) again.textContent = w.import;
        updateImportBar();
      }
    }
  }

  function addCandidates(files) {
    const known = new Set(candidates.map(file => file.path));
    for (const file of files) {
      if (!file?.path || known.has(file.path)) continue;
      known.add(file.path);
      candidates.push({ ...file, checked: true });
    }
    renderCandidates();
  }

  function paintLocal() {
    const ok = candidates.length > 0;
    bodyEl.innerHTML = `
      <div class="nv-local nv-secondary">
        ${backButton()}
        <div class="nv-drop" data-nv-drop tabindex="0" role="button">
          <span class="nv-drop-icon" aria-hidden="true"></span>
          <strong>${esc(w.dropHint)}</strong>
          <span>${esc(w.dropSub)}</span>
        </div>
        <div class="nv-local-actions">
          <button type="button" class="nv-primary" data-nv-folder>${esc(w.pickFolder)}</button>
          <button type="button" class="nv-ghost" data-nv-file>${esc(w.pickFile)}</button>
          <span class="nv-hint">${esc(w.scanHint)}</span>
        </div>
        <div class="nv-folder-controls" data-nv-folders></div>
        <div class="nv-list" data-nv-list></div>
        <div class="nv-import-bar">
          <span class="nv-count" data-nv-count></span>
          <button type="button" class="nv-primary" data-nv-import ${ok ? '' : 'disabled'}>${esc(w.import)}</button>
        </div>
        <div class="nv-manual">
          <input type="text" data-nv-path placeholder="${esc(w.manualPath)}" spellcheck="false">
          <button type="button" class="nv-ghost" data-nv-addpath>${esc(w.addPath)}</button>
        </div>
      </div>`;
    bodyEl.querySelector('[data-nv-back]').onclick = () => navigateShelf(localBack);
    renderCandidates();

    const controls = folderControls(bodyEl.querySelector('[data-nv-folders]'), { api, invoke, locale, toast });
    bodyEl.querySelector('[data-nv-drop]').onclick = () => bodyEl.querySelector('[data-nv-folder]').click();

    bodyEl.querySelector('[data-nv-folder]').onclick = async () => {
      if (scanning) return;
      scanning = true;
      try {
        const folder = await controls.pick();
        if (!folder) return;
        const result = await api('novel_scan', { folder });
        if (!aliveNow()) return;
        addCandidates(result.files);
        await controls.render();
      } catch (error) {
        toast(String(error?.message === 'NOVEL_SCAN_EMPTY' ? w.scanEmpty : error?.message || error));
      } finally {
        scanning = false;
      }
    };

    /* 直接选一个文件（EPUB、PDF、TXT，漫画的 ZIP、CBZ、CBR、RAR、7Z），不用先选文件夹 */
    bodyEl.querySelector('[data-nv-file]').onclick = async () => {
      if (scanning) return;
      scanning = true;
      try {
        const file = await invoke?.('pick_patch_file', { title: w.pickFile });
        if (!file || !aliveNow()) return;
        const { files } = await api('novel_scan', { paths: [file] });
        if (!aliveNow()) return;
        if (files.length) addCandidates(files); else toast(w.fileError);
      } catch { toast(w.fileError); } finally { scanning = false; }
    };

    bodyEl.querySelector('[data-nv-import]').onclick = () => importSelected();

    const pathInput = bodyEl.querySelector('[data-nv-path]');
    bodyEl.querySelector('[data-nv-addpath]').onclick = async () => {
      const value = pathInput.value.trim().replace(/^"|"$/g, '');
      if (!value) return;
      try {
        const { files } = await api('novel_scan', { paths: [value] });
        if (!aliveNow() || !pathInput.isConnected) return;
        addCandidates(files);
        pathInput.value = '';
        await controls.render();
      } catch { toast(w.fileError); }
    };
    pathInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); bodyEl.querySelector('[data-nv-addpath]').click(); }
    });
  }

  function newDiscoveryView() {
    discoverView?.abort();
    discoverView = new AbortController();
    return discoverView.signal;
  }

  const discoverSettings = openSettings && (() => openSettings('novel-sources'));

  /* ---------------- 发现：统一入口 ----------------
     标题、来源栏、搜索框常驻；下面的内容按来源换：图书目录（paintDiscovery）或网文（mountWebNovel）。 */
  let hubSource = readChoice(HUB_KEY, hubSources);
  let rankingView = null;
  let privateQuery = '', pendingFolder;
  let pendingWork = null;

  function hubBody() {
    if (!bodyEl.querySelector('[data-hub-body]')) mountHub();
    return bodyEl.querySelector('[data-hub-body]');
  }

  function mountHub() {
    const name = id => id === 'hosted' ? [hostedText.title, hostedText.hint] : id === 'ranking' ? rankingLabels(locale).tab : webText.hub[id];
    bodyEl.innerHTML = `<div class="nv-hub">
      <div class="nv-hub-chrome">
        <header class="nv-hub-head"><h2>${esc(w.discover)}</h2>
          <div class="nv-discover-links"><button type="button" class="nv-ghost" data-source-presets>${esc(presets.w.title)}</button>
            <button type="button" class="nv-ghost" data-source-local>${esc(sourceText.local)}</button>
            ${discoverSettings ? `<button type="button" class="nv-ghost" data-source-settings>${esc(sourceText.settings)}</button>` : ''}</div></header>
        <fieldset class="nv-hub-sources" aria-label="${esc(webText.hub.label)}">${hubSources.map(id => `<label class="nv-hub-source">
          <input type="radio" name="nv-hub-source" value="${id}" ${id === hubSource ? 'checked' : ''}><strong>${esc(name(id)[0])}</strong><span>${esc(name(id)[1])}</span></label>`).join('')}</fieldset>
        <form class="nv-hub-search" role="search" data-hub-search><input type="search" name="q" autocomplete="off" spellcheck="false">
          <button class="nv-primary">${esc(webText.go)}</button></form>
      </div>
      <div data-hub-body></div></div>`;
    const form = bodyEl.querySelector('[data-hub-search]');
    form.elements.q.value = hubSource === 'hosted' ? privateQuery : discoverState.query;
    bodyEl.querySelector('[data-source-local]').onclick = () => navigateShelf('local');
    bodyEl.querySelector('[data-source-presets]').onclick = presets.browse;
    bodyEl.querySelector('[data-source-settings]')?.addEventListener('click', discoverSettings);
    bodyEl.querySelector('.nv-hub-sources').onchange = event => {
      const previous = hubSource;
      hubSource = event.target.value;
      persistChoice(HUB_KEY, hubSource);
      clearTimeout(discoverTimer);
      if (previous === 'hosted') {
        privateQuery = form.elements.q.value.trim();
        form.elements.q.value = discoverState.query;
      } else if (hubSource === 'hosted') {
        setDiscoverQuery(form.elements.q.value.trim());
        form.elements.q.value = privateQuery;
      } else setDiscoverQuery(form.elements.q.value.trim());
      syncHub(1);
    };
    form.oninput = event => {
      if (hubSource !== 'catalog' || event.isComposing) return;
      clearTimeout(discoverTimer);
      discoverTimer = setTimeout(() => { if (setDiscoverQuery(form.elements.q.value.trim())) fetchDiscovery(1); }, 400);
    };
    form.onsubmit = event => {
      event.preventDefault();
      clearTimeout(discoverTimer);
      if (hubSource === 'hosted') {
        privateQuery = form.elements.q.value.trim();
        syncHub(1);
        return;
      }
      const changed = setDiscoverQuery(form.elements.q.value.trim());
      if (hubSource === 'catalog') { if (changed) fetchDiscovery(1); }
      else if (discoverState.query) webView.search(discoverState.query, true);
      else webView.setSource(hubSource);
    };
  }

  function labelHub() {
    const input = bodyEl.querySelector('[data-hub-search] input');
    const ask = hubSource === 'hosted' ? hostedText.query : hubSource === 'catalog' ? sourceText.search : webText.ask[hubSource] || '';
    input.placeholder = ask;
    input.setAttribute('aria-label', ask);
    /* 排行页只逛不搜：搜索框收起（找书用书架顶部的统一搜索） */
    input.form.hidden = hubSource === 'ranking';
    for (const option of bodyEl.querySelectorAll('.nv-hub-sources input')) option.checked = option.value === hubSource;
    sortButton.hidden = hubSource !== 'catalog';
  }

  function syncHub(pageNumber) {
    const body = hubBody();
    labelHub();
    if (hubSource !== 'ranking') { rankingView?.destroy(); rankingView = null; }
    if (hubSource === 'ranking') {
      discoverView?.abort();
      ++discoverState.request;
      webView?.destroy();
      webView = null;
      hosted.hide();
      if (rankingView && body.querySelector('.nv-rank-page')) return;
      rankingView?.destroy();
      const holder = document.createElement('div');
      body.replaceChildren(holder);
      rankingView = mountRanking(holder, { api, esc, locale, downloads, toast, openSettings: discoverSettings && (() => discoverSettings()),
        onOpenBook: id => openShelfBook(id),
        /* 榜单上的网文：进成为小说家吧的作品页（和发现页点网文同一个），返回时回到排行 */
        onOpenWork: item => {
          hubSource = 'syosetu';
          pendingWork = { id: item.id, known: item, leave: () => {
            hubSource = 'ranking';
            toolbar.hidden = false;
            mountHub();
            syncHub(1);
          } };
          syncHub(1);
        } });
      return;
    }
    if (hubSource === 'hosted') {
      discoverView?.abort();
      ++discoverState.request;
      webView?.destroy();
      webView = null;
      if (hostedPanel.parentNode !== body) body.replaceChildren(hostedPanel);
      if (pendingFolder) bodyEl.querySelector('[data-hub-search] input').value = '';
      if (privateQuery) hosted.search(privateQuery, true);
      else void hosted.restore(pendingFolder);
      pendingFolder = undefined;
      return;
    }
    hosted.hide();
    if (hubSource === 'catalog') {
      webView?.destroy();
      webView = null;
      fetchDiscovery(pageNumber);
      return;
    }
    discoverView?.abort();
    ++discoverState.request;
    if (webView) webView.setSource(hubSource);
    else {
      const holder = document.createElement('div');
      body.replaceChildren(holder);
      const hub = bodyEl.querySelector('.nv-hub');
      webView = mountWebNovel(holder, { api, invoke, locale, esc, toast, source: hubSource, plainCover, openSettings: openSettings && (section => openSettings(section)),
        onView: shown => {
          /* 作品页和对照阅读占满页面：来源栏和工具栏先收起 */
          hub.toggleAttribute('data-hub-focus', shown !== 'home');
          toolbar.hidden = shown !== 'home';
        },
        onShelfChange: () => { shelf = null; }, onOpenBook: id => navigateShelf('shelf', id),
        lookup: word => { try { window.__megulitOpenLookup?.(word); } catch { /* 没挂上就算了 */ } } });
    }
    if (pendingWork) webView.openWork(pendingWork.id, pendingWork);
    else if (discoverState.query) webView.search(discoverState.query, false);
    pendingWork = null;
  }

  /* 待读书（发现里只有书目的书）：选一个已下载的文件接在这本书上，书号不变 */
  async function attachWishFile(book, button) {
    const file = await invoke?.('pick_patch_file', { title: w.wishPick }).catch(() => null);
    if (!file || !aliveNow()) return;
    button.disabled = true;
    try {
      const result = await api('novel_import', { paths: [file], attach: book.id });
      if (!aliveNow()) return;
      shelf = null;
      if (result.imported.length) { toast(w.wishAttached); paint(); return; }
      if (result.skipped.length) { toast(w.wishDuplicate); navigateShelf('shelf', result.skipped[0].id); return; }
      toast(novelImportError(locale, result.failed[0]?.error));
    } catch (error) {
      toast(novelImportError(locale, error?.message));
    } finally { if (button.isConnected) button.disabled = false; }
  }

  /* 书架上的网文：正文在来源上，从这本书直接进作品页（有进度就接着那一话读），返回时回到这本书 */
  function openWebBook(book, chapter) {
    hubSource = 'syosetu';
    ctx.onReading?.(book.id, true);
    pendingWork = { id: book.remoteId, chapter, leave: () => { ctx.onReading?.(book.id, false); navigateShelf('shelf', book.id); } };
    navigateShelf('discover');
  }

  /* 书架里看的网页是成为小说家吧的作品（novel-page-view.js）：进网文阅读器，返回时回到图书目录 */
  function openWebRoute(route) {
    discoveredBook = null;
    toolbar.hidden = false;
    hubSource = 'syosetu';
    pendingWork = { id: route.id, leave: () => {
      hubSource = 'catalog';
      toolbar.hidden = false;
      mountHub();
      syncHub(discoverState.page);
    } };
    mountHub();
    syncHub(1);
  }

  function renderDiscovery(result, signal) {
    paintDiscovery(hubBody(), {
      state: discoverState, result, api, esc, w: sourceText, locale, toast, signal, onWebNovel: openWebRoute,
      onImported: () => { shelf = null; }, onRead: id => navigateShelf('shelf', id),
      onProvider: source => {
        discoverState.source = source;
        persistChoice(DISCOVER_SOURCE_KEY, source);
        fetchDiscovery(1);
      },
      onRefresh: () => { void invoke?.('window_action', { action: 'show_home' }).catch(() => {}); fetchDiscovery(discoverState.page); }, onPage: fetchDiscovery,
      onBook: (book, preview, index) => {
        clearTimeout(discoverTimer);
        if (result.provider === 'syosetu') {
          hubSource = 'syosetu';
          pendingWork = { id: book.id, known: book, leave: () => {
            hubSource = 'catalog';
            toolbar.hidden = false;
            mountHub();
            syncHub(discoverState.page);
          } };
          syncHub(1);
          return;
        }
        openFound({ origin: result.host, provider: result.provider, catalog: result.catalog, website: result.website, book, preview, proxiedCovers: result.proxiedCovers }, index, true);
      },
    });
  }

  /* A 发现 result's ‹ › entry carries the result itself, not only its place in the list: › opens it again, and so does a page
     mounted afresh on that entry, when the list it came from is gone. */
  function openFound(pick, index, record) {
    clearTimeout(discoverTimer);
    hubSource = 'catalog';
    if (tab !== 'discover' || bookId) { navReplay = true; try { navigateShelf('discover'); } finally { navReplay = false; } }
    discoveredBook = { ...pick, index, scroll: main.scrollTop };
    main.scrollTop = 0;
    paint();
    if (record) pageNav.push({ found: index, pick });
  }

  function showDiscoveryDetail() {
    const selection = discoveredBook;
    paintDiscoveryDetail(bodyEl, {
      selection, api, esc, locale, toast, w: sourceText, signal: newDiscoveryView(), backButton, onWebNovel: openWebRoute,
      onLocal: () => navigateShelf('local'), onSettings: discoverSettings,
      onImported: () => { shelf = null; }, onRead: (id, options) => { readOnOpen = options?.read ? id : ''; navigateShelf('shelf', id); },
    });
  }

  function leaveDiscoveryDetail() {
    const selection = discoveredBook;
    discoveredBook = null;
    toolbar.hidden = false;
    mountHub();
    labelHub();
    if (discoverResult) renderDiscovery(discoverResult, newDiscoveryView());
    else fetchDiscovery(discoverState.page);
    main.scrollTop = selection.scroll;
    bodyEl.querySelector(`[data-source-open="${selection.index}"]`)?.focus({ preventScroll: true });
  }

  async function fetchDiscovery(pageNumber) {
    if (tab !== 'discover') return;
    const request = ++discoverState.request;
    discoverState.page = pageNumber;
    const signal = newDiscoveryView();
    renderDiscovery(null, signal);
    try {
      if (!discoverState.websites) {
        const { sites } = await api('novel_website_sources', { operation: 'list' });
        if (!aliveNow() || signal.aborted) return;
        discoverState.websites = sites;
        discoverState.source = readChoice(DISCOVER_SOURCE_KEY, [...Object.keys(sourceText.providers), ...sites.map(site => 'website-' + site.id)]);
      }
      const { query, order, source } = discoverState;
      const website = discoverState.websites.find(site => 'website-' + site.id === source);
      const preferred = pageNumber > 1 ? discoverResult?.requestedProvider || discoverResult?.provider : '';
      const result = website ? { website, proxiedCovers: true, ...await api('novel_website_sources', {
        operation: 'browse', id: website.id, query, order, page: pageNumber
      }) } : await api(query ? 'novel_search' : 'novel_discover', { source, query, order, page: pageNumber, preferred });
      if (aliveNow() && !signal.aborted && tab === 'discover' && request === discoverState.request) {
        discoverResult = result;
        updateSortOptions();
        renderDiscovery(result, signal);
      }
    } catch {
      if (aliveNow() && !signal.aborted && tab === 'discover' && request === discoverState.request) {
        renderDiscovery({ error: 'BOOK_SITE_UNAVAILABLE' }, signal);
      }
    }
  }

  /* ---------------- 调度 ---------------- */

  function paint(entry) {
    disposeHead?.();
    disposeHead = undefined;
    if (!reading) {
      disposeSavedPages?.();
      disposeSavedPages = undefined;
    }
    if (!alive) return;
    stopDetailEntry?.();
    cancelCollectionMotion();
    preview.close();
    syncUnified();
    if (reading || bookId || discoveredBook) hosted.hide();
    if (entry && bookId) { paintDetail(bookId, entry); return; }
    if (reading || bookId || tab !== 'shelf') releaseShelfFlow();
    const onHub = tab === 'discover' && !reading && !bookId && !discoveredBook;
    /* 网文的作品页或阅读页开着时重画不打断它 */
    if (onHub && webView && bodyEl.querySelector('[data-hub-body]')) return;
    webView?.destroy();
    webView = null;
    toolbar.hidden = Boolean(reading || bookId || tab === 'local' || discoveredBook);
    categories.hidden = true;
    if (reading) { openReading(); return; }
    if (bookId) { paintDetail(bookId); return; }
    if (discoveredBook) { showDiscoveryDetail(); return; }
    if (tab === 'local') { paintLocal(); return; }
    if (tab === 'discover') { syncHub(discoverState.page); return; }
    if (hostedPanel.parentNode !== page) page.insertBefore(hostedPanel, searchHost);
    if (unifiedSearch.active()) return;
    hosted.search(collectionId ? '' : query.trim());
    paintShelf();
  }

  /* ---------------- 阅读器 ---------------- */

  function setReadingLayout(active) {
    main.classList.toggle('nv-reading', active);
    main.closest('.workspace')?.classList.toggle('nv-reading-ws', active);
    document.documentElement.classList.toggle('nv-reading-root', active);
    document.body.classList.toggle('nv-reading-body', active);
  }

  function setReaderSuspended(next) {
    if (next) stopReaderTransition?.();
    readerSuspended = next;
    readerHost.inert = next;
    setReadingLayout(!next);
    readerHost.dispatchEvent(new Event('reader-visibilitychange'));
    /* 点读的胶囊和卡片跟着阅读器一起停放，不留在别的页面上 */
    lookupHost.suspend(next);
    if (next && readerHost.contains(document.fullscreenElement)) void document.exitFullscreen().catch(() => {});
  }

  async function openReading() {
    if (readerOpen) return;
    readerOpen = true;
    const target = reading;
    const detailView = bodyEl.querySelector('.nv-detail');
    const scroller = main.closest('.lm-main') || main;
    const detailScroll = scroller.scrollTop;
    let detailRestored = false;
    let bookOpening;
    const cover = detailView?.querySelector('.nv-detail-cover :is(img, .nv-spine)');
    const box = cover?.getBoundingClientRect();
    const animateOpening = !target.resume && !reducedMotion() && box?.width > 0 && box.height > 0 &&
      box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
    const hostEl = document.createElement('div');
    readerHost = hostEl;
    hostEl.className = 'nr-host';
    if (animateOpening) {
      page.inert = true;
      hostEl.dataset.readerOpening = '';
    } else showReader();
    document.body.append(hostEl); /* 放到 body 下：不受 .main 内层 transform 影响，才能真正按视口定位 */
    function playTransition(animations, complete) {
      const stop = () => {
        if (stopReaderTransition !== stop) return;
        stopReaderTransition = undefined;
        complete();
        for (const animation of animations) animation.cancel();
      };
      stopReaderTransition = stop;
      return Promise.allSettled(animations.map(animation => animation.finished)).then(stop);
    }

    function showReader() {
      delete hostEl.dataset.readerOpening;
      page.style.display = 'none';
      page.inert = false;
      if (!readerSuspended) setReadingLayout(true);
    }

    function openBook(preview) {
      if (!animateOpening || !hostEl.isConnected || hostEl.hasAttribute('data-reader-closing')) return false;
      const surface = hostEl.firstElementChild;
      if (!surface || reducedMotion()) { showReader(); return false; }
      const scene = document.createElement('div');
      scene.className = 'nr-book-opening';
      scene.setAttribute('aria-hidden', 'true');
      scene.innerHTML = '<div class="nr-book-leaf"></div><div class="nr-book-object"><div class="nr-book-front"></div></div>';
      const leaf = scene.querySelector('.nr-book-leaf');
      const object = scene.querySelector('.nr-book-object');
      const front = scene.querySelector('.nr-book-front');
      let { left, top, width, height } = box;
      if (cover.naturalWidth && cover.naturalHeight) {
        // Match the painted image within the detail page's object-fit: contain box.
        const scale = Math.min(width / cover.naturalWidth, height / cover.naturalHeight);
        left += (width - cover.naturalWidth * scale) / 2;
        top += (height - cover.naturalHeight * scale) / 2;
        width = cover.naturalWidth * scale;
        height = cover.naturalHeight * scale;
        const picture = cover.cloneNode();
        picture.src = cover.currentSrc || cover.src;
        front.append(picture);
      } else if (cover.matches('.nv-spine')) {
        front.append(cover.cloneNode(true));
      }
      leaf.style.backgroundColor = getComputedStyle(surface).backgroundColor;
      object.style.width = `${width}px`;
      object.style.height = `${height}px`;
      const coverVisibility = cover.style.visibility;
      cover.style.visibility = 'hidden';
      hostEl.append(scene);

      function revealFrames() {
        const host = hostEl.getBoundingClientRect();
        object.style.left = `${left - host.left}px`;
        object.style.top = `${top - host.top}px`;
        const reader = surface.getBoundingClientRect();
        const inset = `inset(${top - reader.top}px ${reader.right - left - width}px ${reader.bottom - top - height}px ${left - reader.left}px)`;
        return [
          { clipPath: inset, offset: 0 },
          { clipPath: inset, offset: .34, easing: 'cubic-bezier(.2,.74,.23,1)' },
          { clipPath: 'inset(0px)', offset: 1 }
        ];
      }

      function previewFrames() {
        const host = hostEl.getBoundingClientRect();
        const sheet = preview.sheet.getBoundingClientRect();
        const place = (x, y, sx, sy) =>
          `translate(${x - host.left}px, ${y - host.top}px) scale(${sx}, ${sy})`;
        const scale = Math.min(width / preview.canvas.width, height / preview.canvas.height);
        const startWidth = preview.canvas.width * scale;
        const startHeight = preview.canvas.height * scale;
        const start = place(left + (width - startWidth) / 2, top + (height - startHeight) / 2, scale, scale);
        return [
          { transform: start, offset: 0 },
          { transform: start, offset: .34, easing: 'cubic-bezier(.2,.74,.23,1)' },
          { transform: place(sheet.left, sheet.top, sheet.width / preview.canvas.width, sheet.height / preview.canvas.height), offset: .9 },
          { transform: place(sheet.left, sheet.top, sheet.width / preview.canvas.width, sheet.height / preview.canvas.height), offset: 1 }
        ];
      }

      const timing = { duration: paged(target) ? 545 : 360, fill: 'both' };
      const frames = revealFrames();
      const expansion = surface.animate(frames, { ...timing, id: 'nr-book-expand' });
      const paper = leaf.animate(frames, timing);
      let pageExpansion;
      if (preview) {
        preview.canvas.className = 'nr-book-page-preview';
        leaf.append(preview.canvas);
        pageExpansion = preview.canvas.animate(previewFrames(), { ...timing, id: 'nr-pdf-page-expand' });
      }
      // The reader can change size while entering native fullscreen.
      const resize = new ResizeObserver(() => {
        const next = revealFrames();
        expansion.effect.setKeyframes(next);
        paper.effect.setKeyframes(next);
        if (pageExpansion) pageExpansion.effect.setKeyframes(previewFrames());
      });
      resize.observe(surface);
      if (preview) resize.observe(preview.sheet);
      hostEl.dataset.readerOpening = 'active';

      const animations = [
        expansion, paper,
        leaf.animate(preview ? [{ opacity: 1 }, { opacity: 1, offset: .9 }, { opacity: 0 }]
          : [{ opacity: 1 }, { opacity: 1, offset: .36 }, { opacity: 0, offset: .9 }, { opacity: 0 }], timing),
        front.animate([
          { transform: 'rotateY(0deg)', opacity: 1, easing: 'cubic-bezier(.32,.06,.27,1)' },
          { transform: 'rotateY(-153deg)', opacity: 1, offset: .48 },
          { transform: 'rotateY(-166deg)', opacity: 0, offset: .78 },
          { transform: 'rotateY(-166deg)', opacity: 0 }
        ], { ...timing, id: 'nr-book-open' })
      ];
      if (pageExpansion) animations.push(pageExpansion);
      const finished = playTransition(animations, () => {
        bookOpening = undefined;
        resize.disconnect();
        if (hostEl.hasAttribute('data-reader-closing')) hostEl.style.visibility = 'hidden';
        else showReader();
        cover.style.visibility = coverVisibility;
        scene.remove();
      });
      bookOpening = { animations, finished };
      return true;
    }

    function waitForPdfPreview() {
      // Make the opened cover reveal the restored page even on the first visit.
      // Give up quickly on a slow load or a password prompt so the reader can show its controls.
      const controller = new AbortController();
      const stop = () => complete(null);
      const timer = setTimeout(stop, 480);
      stopReaderTransition = stop;
      function complete(preview) {
        if (stopReaderTransition !== stop) return false;
        stopReaderTransition = undefined;
        clearTimeout(timer);
        if (!preview) controller.abort();
        if (hostEl.hasAttribute('data-reader-closing')) return false;
        if (preview) return openBook(preview);
        showReader();
        return false;
      }
      return { signal: controller.signal, show: complete };
    }

    function beginExit() {
      if (!paged(target)) {
        // Preserve the current line wrapping while the native window or detail layout is restored.
        const bounds = hostEl.getBoundingClientRect();
        hostEl.style.setProperty('width', `${bounds.width}px`, 'important');
        hostEl.style.setProperty('height', `${bounds.height}px`, 'important');
      }
      hostEl.dataset.readerClosing = '';
      if (!bookOpening) stopReaderTransition?.();
      for (const animation of bookOpening?.animations || []) animation.pause();
    }

    function revealDetail() {
      page.style.display = '';
      if (!readerSuspended && !detailRestored) {
        setReadingLayout(false);
        scroller.scrollTop = detailScroll;
        detailRestored = true;
      }
    }

    function beforeExit() {
      const animate = !reducedMotion() && !readerSuspended && alive && hostEl.isConnected;
      revealDetail();
      page.inert = true;
      if (bookOpening) {
        if (animate && bookOpening.animations.every(animation => animation.currentTime > 0)) {
          for (const animation of bookOpening.animations) {
            animation.reverse();
            if (!paged(target)) animation.updatePlaybackRate(-Math.max(1, animation.currentTime / 135));
          }
          return bookOpening.finished;
        }
        stopReaderTransition?.();
        return;
      }
      if (!animate) return;
      return playTransition([
        hostEl.animate([{ opacity: 1 }, { opacity: 0 }],
          { id: 'nr-book-close', duration: paged(target) ? 165 : 115, easing: 'ease-out', fill: 'both' })
      ], () => { hostEl.style.visibility = 'hidden'; });
    }

    /* 阅读器里换了正文语言：关掉这一版，打开同组的那一版，停在对齐到的那一章那一段 */
    let switchTo = null;
    const switchEdition = (editionId, at = {}) => {
      switchTo = { editionId, chapterIdx: at.chapterIdx || 0, charOffset: at.charOffset || 0 };
      closeReader?.();
    };
    const done = progressSaved => {
      if (!readerOpen || readerHost !== hostEl) return;
      stopReaderTransition?.();
      readerOpen = false;
      reading = null;
      hostEl.remove();
      readerHost = null;
      closeReader = undefined;
      page.inert = false;
      revealDetail();
      if (alive && !readerSuspended) {
        if (isCurrent()) ctx.onReading?.(target.id, false);
        shelf = null;
        if (detailView?.isConnected && bookId === target.id) target.refreshDetail(progressSaved);
        else paint();
      }
      const next = switchTo;
      if (next && alive && !readerSuspended) {
        void Promise.resolve(progressSaved).then(() => api('novel_detail', { id: next.editionId })).then(detail => {
          if (!aliveNow() || reading) return;
          bookId = next.editionId;
          reading = { ...detail.book, id: next.editionId, chapterIdx: next.chapterIdx, charOffset: next.charOffset, startPage: 0, detail };
          paint();
        }).catch(error => toast(String(error?.message || error)));
      }
    };
    try {
      const pdf = paged(target);
      const reader = pdf ? openPdfReader : openReader;
      const pairedSource = pairedOpening === target.id ? 'edition' : '';
      pairedOpening = null;
      const onOpeningPage = pdf && animateOpening ? waitForPdfPreview() : undefined;
      const opening = reader(hostEl, {
        api, esc, toast, w, locale,
        windowAction: action => invoke('window_action', { action }),
        lookup: word => { try { window.__megulitOpenLookup?.(word); } catch { /* 没挂上就算了 */ } },
        id: target.id, title: target.title, cover: target.cover, format: target.format, pairedSource,
        chapterIdx: target.chapterIdx, charOffset: target.charOffset, startPage: target.startPage, detail: target.detail,
        beginExit, beforeExit, onExit: done, onOpeningPage, openSettings, switchEdition
      });
      if (!pdf) openBook();
      const handle = await opening;
      if (!alive || readerHost !== hostEl) handle?.exit?.(false);
      else if (!handle) done();
      else closeReader = () => { try { handle.exit?.(false); } catch { done(); } };
    } catch (error) {
      toast(String(error?.message || error));
      done();
    }
  }

  const stopShelfEvents = shelfEvents({ page, invoke,
    canDrop: () => aliveNow() && !reading && !bookId && (tab === 'shelf' || tab === 'local'),
    onUpdate: () => { shelf = null; if (aliveNow() && tab === 'shelf' && !bookId && !reading) void paintShelf(); },
    onDrop: async paths => {
      const startTab = tab;
      try {
        const { files } = await api('novel_scan', { paths });
        if (!aliveNow() || tab !== startTab || reading || bookId) return;
        if (tab === 'local') addCandidates(files);
        else await importSelected(files.map(f => f.path));
      } catch (e) { if (e?.message !== 'NOVEL_SCAN_EMPTY') toast(w.fileError); }
    }
  });

  const routeObserver = new MutationObserver(() => {
    if (!readerSuspended && !page.isConnected) dispose();
  });
  function observeRoute() {
    routeObserver.disconnect();
    routeObserver.observe(main, { childList: true });
    if (main.parentElement) routeObserver.observe(main.parentElement, { childList: true });
    const shell = main.closest('.app-frame')?.parentElement || document.body;
    routeObserver.observe(shell, { childList: true });
  }
  observeRoute();

  function dispose() {
    if (!alive) return;
    alive = false;
    stopNav();
    presets.close();
    stopShelfEvents();
    stopDownloads();
    unifiedSearch.stop();
    downloadManager.destroy();
    hosted.hide();
    disposeSavedPages?.();
    disposeHead?.();
    disposeBookHeadView?.();
    webView?.destroy();
    if (readerOpen) {
      stopReaderTransition?.();
      closeReader?.();
      readerHost?.remove();
    }
    routeObserver.disconnect();
    categoryResize.disconnect();
    shelfDrag.destroy();
    motionEvents.abort();
    cancelCollectionMotion();
    collectionDialog?.remove();
    clearTimeout(shelfCoverTimer);
    clearTimeout(discoverTimer);
    discoverView?.abort();
    stopDetailEntry?.();
    toolbar.remove();
    preview.close();
    releaseShelfFlow();
    reading = null;
    readerOpen = false;
    if (!readerSuspended) setReadingLayout(false);
  }

  dispose.suspendReader = () => {
    if (!alive || !readerOpen || readerSuspended || readerHost.hasAttribute('data-reader-closing')) return false;
    setReaderSuspended(true);
    page.remove();
    return true;
  };
  dispose.resumeReader = nextMain => {
    if (!alive || !readerOpen || !readerSuspended || !nextMain?.isConnected) return false;
    main = nextMain;
    main.replaceChildren(page);
    observeRoute();
    setReaderSuspended(false);
    return true;
  };

  /* 统一库「添加」菜单的导入书 / 找书直接打开这两页（app.js 的 novel/local、novel/discover） */
  /* ‹ › onto a step of this page while another page was showing: open the view that step was (web/page-nav.js) */
  const resumed = ctx.inLibrary ? null : pageNav.take()?.state;
  if (resumed?.found != null && resumed.pick) openFound(resumed.pick, resumed.found, false);
  else if (ctx.initialTab === 'discover' || ctx.initialTab === 'local') navigateShelf(ctx.initialTab);
  else { if (typeof resumed?.book === 'string') bookId = resumed.book; paint(); }
  return dispose;
}
