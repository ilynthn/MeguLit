// SPDX-License-Identifier: GPL-3.0-or-later
import { applyType, bindType, cleanType, typePanel, typeStyle, typeDefaults } from './novel-reader-type.js';
import { pageTurns, readerIcon, readerLabels, readerMenu, readerSettings, readerCustomSettings, translationModes, showReadingProgress, syncReaderRange, requestReaderFullscreen, settleReaderViewport, createNovelHistory, historySentences, createPassageSampler, createReadingClock } from './novel-reader-controls.js';
import { stopReaderTurn, turnReaderPage } from './novel-reader-turn.js';
import { bindReaderGlass } from './novel-reader-glass.js';
import { baseNodes, baseRanges, baseTextHit, passageBetween, selectionBoxes } from './novel-reader-selection.js';

/* 文库阅读器：CSS 多栏分页（横排 / 竖排）+ 滚动模式，排版面板、目录、书签、进度与阅读事件。
   分页的核心是「一个字符偏移 = 一个稳定的阅读位置」：段落带 data-off，排版后一次性测出每段所在栏，
   翻页只改 transform，恢复位置用栏号反查 offset，所以换字号、换窗口、换设备都能落回同一段。 */
function rubyLines(rects, vertical) {
  const lines = [];
  for (const rect of rects) {
    const line = lines.at(-1);
    if (line && Math.abs(vertical ? line.right - rect.right : line.top - rect.top) < 2) {
      line.left = Math.min(line.left, rect.left);
      line.right = Math.max(line.right, rect.right);
      line.top = Math.min(line.top, rect.top);
      line.bottom = Math.max(line.bottom, rect.bottom);
    } else lines.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
  }
  return lines;
}

const PREFS_KEY = 'megulit-novel-reader';
const GAP = 48;
const DRAWER_KEYS = { t: 'toc', b: 'marks', n: 'notes', a: 'type' };
const DEFAULTS = { size: 19, lineHeight: 1.95, pad: 6, font: 'serif', paper: 'cream', dir: 'h', spread: 'auto', ruby: 'auto',
  turn: 'slide', fullscreen: false, bilingual: false, translationSource: 'auto', type: typeDefaults() };
const PAPERS = {
  cream: { paper: '#f6efdf', ink: '#2e2823', rule: 'rgba(80,60,40,.16)' },
  white: { paper: '#fbfaf7', ink: '#26231f', rule: 'rgba(60,50,40,.14)' },
  green: { paper: '#e6ece2', ink: '#26302a', rule: 'rgba(50,70,55,.18)' },
  night: { paper: '#141216', ink: '#d7d2cc', rule: 'rgba(255,255,255,.12)' },
  quiet: { paper: '#e9e7e5', ink: '#514b53', rule: 'rgba(80,64,86,.15)' },
  bold: { paper: '#faf3e7', ink: '#241a18', rule: 'rgba(80,54,40,.20)' }
};

function fontSize(value) {
  return Math.max(15, Math.min(30, Math.round(Number(value) || DEFAULTS.size)));
}

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    const prefs = { ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
    delete prefs.chrome;
    prefs.size = fontSize(prefs.size);
    prefs.type = cleanType(prefs.type);
    if (prefs.translationSource === 'local') prefs.translationSource = 'edition';
    if (prefs.translationSource === 'software') prefs.translationSource = 'api';
    if (prefs.dir === 's' || prefs.turn === 'scroll') { prefs.dir = 's'; prefs.turn = 'scroll'; }
    else if (!pageTurns.includes(prefs.turn)) prefs.turn = DEFAULTS.turn;
    return prefs;
  } catch {
    return { ...DEFAULTS };
  }
}
function savePrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* 隐私模式 */ }
}

export async function openReader(host, ctx) {
  const { api, esc, toast, w, id, locale = 'zh', lookup, windowAction, chapterIdx = 0, charOffset = 0, startPage, beginExit, beforeExit, onExit } = ctx;
  const prefs = loadPrefs();
  typeStyle();
  const labels = readerLabels[locale] || readerLabels.zh;

  let alive = true, exiting = false;
  let booted = false;
  let detail = null;
  let chapter = null;
  let page = 0;
  let pages = 1;
  let stride = 0;
  let columns = [];
  let paras = [];
  let panel = '';
  let bookmarks = [];
  let bookLang = '';
  let segmenter;
  let lookupCard = null;
  let sentencePanelPosition = null;
  let lookupRequest = 0;
  let selection = null;
  let drag = null;
  let hoveredWord = null;
  let readingHistory;
  let historyPage;
  const sampler = createPassageSampler();
  const readingClock = createReadingClock();
  let saveTimer = null;
  let flushTimer = null;
  let tickTimer = null;
  let elapsedReading = 0;
  let fullscreen = false;
  let nativeFullscreen = false;
  let chapterRequest = 0;
  let turningChapter = false;
  let prefetchTask;
  let turnSequence = 0;
  const pendingTurns = [];
  let lastTurnAt = -Infinity;
  let rubyFrame;
  let rubyMotion;
  let revealTurn;
  let sizeTimer;
  let removeEntryProgress;
  let figureFrame;
  let figureObserver;
  let pictureWorker;
  let pictureWorkerFailed = false;
  let pictureSerial = 0;
  let activePictures = 0;
  let pictureWidth = 0;
  const pictures = new Map();
  const pictureQueue = [];
  const workerRequests = new Map();
  const attachedPictures = new Set();
  let currentChapter;
  let figuresByPage = new Map();
  const chapterCache = new Map();
  let translateTimer;
  let localPaintTask;
  let translationNodes = new Map();
  const paragraphPages = new Map();
  let queryTimer;
  let panelVersion = 0;
  const translations = new Map();
  const machinePending = new Set();
  let reportedTranslationError;
  let appliedLocal;

  host.innerHTML = `
    <div class="novel-reader" data-dir="${esc(prefs.dir)}" data-paper="${esc(prefs.paper)}">
      <div class="nr-reading-spread">
        <div class="nr-stage" data-nr-stage>
          <div class="nr-viewport" data-nr-viewport><div class="nr-body" data-nr-body></div></div>
        </div>
      </div>
      <div class="nr-auto-ruby" aria-hidden="true"></div>
      <div class="nr-selection-layer" aria-hidden="true"></div>
      <div class="nr-reader-ui">
        <aside class="nr-panel" data-nr-panel hidden></aside>
        ${readerMenu(labels, w, esc)}
      </div>
    </div>`;

  const root = host.querySelector('.novel-reader');
  const stage = host.querySelector('[data-nr-stage]');
  const body = host.querySelector('[data-nr-body]');
  const viewport = host.querySelector('[data-nr-viewport]');
  const panelEl = host.querySelector('[data-nr-panel]');
  const menu = host.querySelector('[data-reader-menu]');
  const readerUI = host.querySelector('.nr-reader-ui');
  const glass = bindReaderGlass(readerUI, locale);
  const selectionLayer = host.querySelector('.nr-selection-layer');
  const rubyLayer = host.querySelector('.nr-auto-ruby');

  applyPrefs();
  const themeObserver = new MutationObserver(syncChrome);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  function applyPrefs() {
    const paper = PAPERS[prefs.paper] || PAPERS.cream;
    root.dataset.dir = prefs.dir;
    root.dataset.paper = prefs.paper;
    root.dataset.turn = prefs.turn;
    root.dataset.ruby = showRuby() ? 'on' : 'off';
    root.style.setProperty('--nr-size', prefs.size + 'px');
    root.style.setProperty('--nr-pad', prefs.pad + '%');
    root.style.setProperty('--nr-paper', paper.paper);
    root.style.setProperty('--nr-ink', paper.ink);
    root.style.setProperty('--nr-rule', paper.rule);
    applyType(root, prefs, bookLang);
    root.dataset.bilingual = String(bilingualEnabled());
    syncChrome();
    /* 供 CSS 给承载层上色，接缝处不会透出背景图 */
    document.documentElement.style.setProperty('--nv-paper', paper.paper);
    savePrefs(prefs);
  }

  function syncChrome() {
    root.dataset.uiTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    const language = menu.querySelector('[data-reader-action="language"]');
    language.disabled = !allowsBilingual();
    language.setAttribute('aria-pressed', String(bilingualEnabled()));
    language.title = bilingualEnabled() ? labels.singleLang : labels.dualLang;
    language.setAttribute('aria-label', language.title);
  }

  /* ---------------- 排版 ---------------- */

  function layout(fragment) {
    scheduleRuby();
    const vertical = prefs.dir === 'v';
    const mode = prefs.dir === 's' ? 'scroll' : prefs.dir === 'v' ? 'vscroll' : 'paged';
    root.dataset.mode = mode;
    stopReaderTurn(root);
    const rubyParent = mode === 'scroll' ? root : stage;
    if (rubyLayer.parentElement !== rubyParent) rubyParent.append(rubyLayer);
    paragraphPages.clear();
    figureObserver?.disconnect();
    figuresByPage = new Map();
    pictureWidth = 0;
    body.style.transform = 'none';
    body.style.height = '';
    body.style.columnWidth = '';
    body.style.writingMode = '';
    if (fragment) {
      // Measure the paged viewport before inserting the chapter, so the text
      // only lays out once at its final column dimensions.
      if (mode === 'paged') body.replaceChildren();
      else body.replaceChildren(fragment);
      body.scrollTop = 0;
    }
    if (mode === 'scroll') {
      stage.style.padding = '';
      setTranslationCapacity(viewport.clientWidth);
      root.dataset.spread = 'single';
      paras = [...body.querySelectorAll('[data-off]')];
      columns = [];
      const distance = Math.max(0, stage.scrollHeight - stage.clientHeight);
      pages = Math.max(1, Math.ceil(distance / Math.max(1, stage.clientHeight)) + 1);
      observeFigures(stage);
      return;
    }
    stage.scrollTop = 0;
    viewport.style.overflow = '';
    viewport.scrollLeft = 0;
    /* 页边距在 JS 里算：既跟随用户的"边距"设置，又在宽屏上把正文限制在 ~940px，
       避免一行 60 个汉字。padding 用 stage 的 padding-box 宽度算（它不随 padding 变化），
       算完再读 viewport 的内容盒宽高，保证栏宽正好等于可见宽度。 */
    const stageW = stage.clientWidth;
    if (vertical) {
      /* 竖排首版走横向滚动：vertical-rl 的多栏在"页↔栏"映射上不稳，
         滚动容器天然保持右→左的阅读顺序，翻页键滚一屏就是下一页 */
      stage.style.padding = '26px 30px';
      const W = viewport.clientWidth;
      const H = viewport.clientHeight;
      setTranslationCapacity(H);
      viewport.style.overflowX = 'auto';
      viewport.style.overflowY = 'hidden';
      body.style.height = H + 'px';
      body.style.writingMode = 'vertical-rl';
      body.style.columnWidth = 'auto';
      body.style.columnGap = '0';
      paras = [...body.querySelectorAll('[data-off]')];
      columns = [];
      stride = W;
      pages = Math.max(1, Math.round(body.scrollWidth / Math.max(1, W)));
      delete root.dataset.spread;
      observeFigures(viewport);
      return;
    }
    /* 铺满：左右只留用户设的页边距，不再把正文压到 940px */
    const padX = Math.max(18, (stageW * prefs.pad) / 100);
    const padY = 26;
    stage.style.padding = `${Math.round(padY)}px ${Math.round(padX)}px`;
    const W = viewport.clientWidth;
    const H = viewport.clientHeight;
    /* 单页：一栏占满；双页：两栏并排，中间留装订线 */
    /* auto：窗口够宽就双页（每栏约 40 字），窄窗自动回到单页 */
    const perPage = prefs.spread === 'auto' ? (W >= 1000 ? 2 : 1) : prefs.spread === 'double' ? 2 : 1;
    const columnW = (W - GAP * (perPage - 1)) / perPage;
    setTranslationCapacity(columnW);
    pictureWidth = columnW;
    root.dataset.spread = perPage === 2 ? 'double' : 'single';
    body.style.height = H + 'px';
    body.style.writingMode = 'horizontal-tb';
    body.style.columnWidth = columnW + 'px';
    body.style.columnGap = GAP + 'px';
    if (fragment) body.append(fragment);
    const content = body.scrollWidth;
    stride = W + GAP;
    const columnCount = Math.round((content + GAP) / (columnW + GAP));
    pages = Math.max(1, Math.ceil(columnCount / perPage));
    measureParagraphs();
    const origin = body.getBoundingClientRect().left;
    for (const figure of body.querySelectorAll('[data-nr-img]')) {
      const number = Math.max(0, Math.floor((figure.getBoundingClientRect().left - origin) / stride + .001));
      if (!figuresByPage.has(number)) figuresByPage.set(number, []);
      figuresByPage.get(number).push(figure);
    }
  }

  function setTranslationCapacity(inlineSize) {
    if (!root.hasAttribute('data-fixed-translations')) return;
    const em = Math.max(13, prefs.size * .86);
    root.style.setProperty('--nr-translation-capacity', Math.max(8, Math.floor(inlineSize / em) - 3));
  }

  /* 一次性把每段落在第几栏量出来，翻页时只读缓存，不再触发排版 */
  function measureParagraphs() {
    paras = [...body.querySelectorAll('[data-off]')];
    const origin = body.getBoundingClientRect().left;
    columns = paras.map(el => {
      const rect = el.getBoundingClientRect();
      const pos = rect.left - origin;
      return Math.max(0, Math.floor(pos / stride + 1e-3));
    });
  }

  function goTo(next, { silent = false } = {}) {
    if (!pages) return;
    const previousPage = page;
    page = Math.max(0, Math.min(pages - 1, next | 0));
    if (previousPage === page && !silent) return;
    if (previousPage !== page) { historyPage = undefined; sampler.reset(); }
    if (!silent) {
      lastTurnAt = performance.now();
      drag = null;
      cancelAnimationFrame(hoverRaf);
      closeLookup();
      setHoveredWord(null);
    }
    if (prefs.dir === 's') {
      // 滚动模式：页码按滚动比例折算
      const max = Math.max(1, stage.scrollHeight - stage.clientHeight);
      stage.scrollTop = (page / Math.max(1, pages - 1)) * max;
    } else if (prefs.dir === 'v') {
      /* 竖排：横向滚动容器，RTL 下 scrollLeft 为负值往左走 */
      viewport.scrollLeft = -page * stride;
    } else {
      const animate = !silent && previousPage !== page && !reducedMotion();
      stopReaderTurn(root);
      body.style.transform = `translateX(${-page * stride}px)`;
      for (const figure of figuresByPage.get(page) || []) {
        const ready = pictures.get(figure.dataset.nrImg);
        if (ready?.done && !figure.firstChild) attachPicture(figure, ready.result);
      }
      if (!silent) {
        const forward = page > previousPage;
        const shift = (page - previousPage) * stride;
        const outgoing = animate && prefs.turn === 'fade' && Math.abs(page - previousPage) === 1
          ? (figuresByPage.get(previousPage) || []).map(figure => figure.firstElementChild).filter(Boolean) : [];
        revealReadingPage(animate ? () => turnReaderPage(root, stage, prefs.turn, forward, outgoing, shift) : undefined);
      }
      scheduleFigures(page >= previousPage ? 1 : -1);
    }
    if (!silent) queueProgress();
    if (silent || prefs.dir !== 'h') scheduleRuby();
    scheduleTranslation();
  }

  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const reducedMotion = () => motionPreference.matches;

  function stepPage(forward) {
    if (!chapter) return;
    if (turningChapter) {
      pendingTurns.push(forward);
      return;
    }
    const boundary = forward ? page >= pages - 1 : page <= 0;
    if (!boundary) { goTo(page + (forward ? 1 : -1)); return; }
    const index = chapter.idx + (forward ? 1 : -1);
    if (index < 0 || index >= detail.book.chapterCount) return;
    turningChapter = true;
    lastTurnAt = performance.now();
    drag = null;
    const sequence = ++turnSequence;
    closeLookup();
    setHoveredWord(null);
    void loadChapter(index, 0, undefined, { turn: true, forward }).then(advanced => {
      if (!alive || turnSequence !== sequence) return;
      turningChapter = false;
      if (!advanced) pendingTurns.length = 0;
      while (!turningChapter && pendingTurns.length) stepPage(pendingTurns.shift());
    });
  }


  /* 竖排是横向滚动：页码和字符位置按滚动比例折算；横排按栏号精确映射 */
  function paragraphBoundary(matches) {
    let first = 0, end = paras.length;
    while (first < end) {
      const middle = (first + end) >>> 1;
      if (matches(paras[middle])) end = middle;
      else first = middle + 1;
    }
    return first;
  }

  function offsetOfPage() {
    if (!paras.length) return 0;
    let index;
    if (root.dataset.mode === 'scroll') {
      const top = stage.getBoundingClientRect().top;
      index = paragraphBoundary(el => el.getBoundingClientRect().bottom > top);
    } else if (prefs.dir === 'v') {
      // Paragraphs progress from right to left. Find the nearest, taking the first
      // paragraph when several begin in the same column.
      const right = viewport.getBoundingClientRect().right;
      const edge = el => el.getBoundingClientRect().right;
      const next = paragraphBoundary(el => edge(el) <= right);
      const before = paras[next - 1], after = paras[next];
      if (before && (!after || edge(before) - right <= right - edge(after))) {
        const column = edge(before);
        index = paragraphBoundary(el => edge(el) <= column);
      } else index = next;
    } else index = pageBoundary(page);
    return Number((paras[index] || paras.at(-1)).dataset.off) || 0;
  }

  /* 竖排按"把这一段对齐到右缘"来恢复，不依赖页码换算 */
  function scrollToOffset(offset) {
    let index = 0;
    for (let i = 0; i < paras.length; i++) {
      if ((Number(paras[i].dataset.off) || 0) <= offset) index = i;
      else break;
    }
    const el = paras[index];
    if (!el) return;
    if (prefs.dir === 's') {
      stage.scrollTop += el.getBoundingClientRect().top - stage.getBoundingClientRect().top - 24;
      page = Math.round((stage.scrollTop / Math.max(1, stage.scrollHeight - stage.clientHeight)) * (pages - 1));
      scheduleTranslation();
      return;
    }
    const right = viewport.getBoundingClientRect().right;
    viewport.scrollLeft += right - el.getBoundingClientRect().right;
    page = Math.max(0, Math.min(pages - 1, Math.round(Math.abs(viewport.scrollLeft) / Math.max(1, stride))));
    scheduleTranslation();
  }

  function pageOfOffset(offset) {
    if (prefs.dir === 'v') {
      const last = Number(paras.at(-1)?.dataset.off) || 0;
      return last > 0 ? Math.round((offset / last) * (pages - 1)) : 0;
    }
    let index = 0;
    for (let i = 0; i < paras.length; i++) {
      if ((Number(paras[i].dataset.off) || 0) <= offset) index = i;
      else break;
    }
    return columns[index] || 0;
  }

  /* ---------------- 章节 ---------------- */

  /* 段落文字 + 注音 span → HTML；span 是码点下标，用 [...text] 切 */
  function paragraphHtml(text, spans, allowRuby) {
    const annotations = Array.isArray(spans) ? spans : [];
    if (!allowRuby && !annotations.length) return esc(text);
    const characters = [...text];
    let annotation = 0;
    function textHtml(start, end) {
      const parts = [];
      let point = start;
      while (annotation < annotations.length && annotations[annotation][0] < end) {
        const [a, b, reading, through = b] = annotations[annotation++];
        if (a < point || through > end || a >= b || !reading) continue;
        const base = esc(characters.slice(a, b).join(''));
        parts.push(esc(characters.slice(point, a).join('')),
          allowRuby ? `<ruby>${base}<rt>${esc(reading)}</rt></ruby>` : base);
        // Hidden inline readings keep legacy offsets for the text hit and selection code.
        if (through > b) parts.push(`<span hidden>${esc(characters.slice(b, through).join(''))}</span>`);
        point = through;
      }
      parts.push(esc(characters.slice(point, end).join('')));
      return parts.join('');
    }

    if (!allowRuby) return textHtml(0, characters.length);

    segmenter ??= new Intl.Segmenter(/^(ja|zh|en)/i.exec(bookLang)?.[0] || locale, { granularity: 'word' });
    let point = 0;
    let words = [];
    for (const { segment, isWordLike } of segmenter.segment(text)) {
      const end = point + [...segment].length;
      if (isWordLike) words.push([point, end]);
      point = end;
    }
    const hiddenEnds = new Map();
    if (annotations.length) {
      const ranges = words.concat(annotations.map(([start, end, , through]) => {
        if (through > end) hiddenEnds.set(through, end);
        return [start, through || end];
      })).sort((a, b) => a[0] - b[0]);
      words = [];
      // A source ruby can span more than one dictionary or Intl.Segmenter word.
      for (const [start, end] of ranges) {
        const previous = words.at(-1);
        if (previous && start < previous[1]) previous[1] = Math.max(previous[1], end);
        else words.push([start, end]);
      }
    }

    let html = '', cursor = 0, units = 0;
    for (const [start, end] of words) {
      if (start < cursor || end <= start || end > characters.length) continue;
      const before = characters.slice(cursor, start).join('');
      const word = characters.slice(start, end).join('');
      const baseStart = units + before.length;
      const hitEnd = hiddenEnds.get(end) ?? end;
      const baseEnd = baseStart + (hitEnd === end ? word.length : characters.slice(start, hitEnd).join('').length);
      html += textHtml(cursor, start);
      html += `<span class="nr-word" data-word-from="${start}" data-word-to="${hitEnd}" data-base-start="${baseStart}" data-base-end="${baseEnd}">${textHtml(start, end)}</span>`;
      units = baseStart + word.length;
      cursor = end;
    }
    return html + textHtml(cursor, characters.length);
  }

  function stopPictureWorker() {
    pictureWorker?.terminate();
    pictureWorker = null;
    for (const done of workerRequests.values()) done(null);
    workerRequests.clear();
  }

  function decodeBitmap(data, mime, box) {
    if (pictureWorkerFailed) return Promise.resolve(null);
    if (!pictureWorker) {
      try {
        pictureWorker = new Worker(new URL('./novel-reader-image-worker.js', import.meta.url));
      } catch {
        pictureWorkerFailed = true;
        return Promise.resolve(null);
      }
      pictureWorker.onmessage = ({ data: reply }) => {
        const done = workerRequests.get(reply.id);
        workerRequests.delete(reply.id);
        if (done) done(reply.bitmap ? reply : null);
        else reply.bitmap?.close();
      };
      pictureWorker.onerror = () => {
        pictureWorkerFailed = true;
        stopPictureWorker();
      };
    }
    return new Promise(resolve => {
      const request = ++pictureSerial;
      workerRequests.set(request, resolve);
      pictureWorker.postMessage({ id: request, data, mime, ...box });
    });
  }

  async function decodePicture(file, box) {
    try {
      const result = await api('novel_image', { id, name: file });
      if (!alive || !result?.data) return null;
      const mime = result.mime || 'image/jpeg';
      const decoded = await decodeBitmap(result.data, mime, box);
      if (decoded || !alive) return decoded;
      // Keep animated formats animated and fall back when a platform codec cannot make a bitmap.
      const image = new Image();
      image.alt = '';
      image.draggable = false;
      image.decoding = 'async';
      image.src = `data:${mime};base64,${result.data}`;
      await image.decode();
      return { image };
    } catch { return null; }
  }

  function preparePictureSurface(result) {
    if (!result?.bitmap?.width) return result;
    const { bitmap, width, height } = result;
    const surface = document.createElement('canvas');
    surface.width = bitmap.width;
    surface.height = bitmap.height;
    surface.style.width = `min(100%, ${width}px, ${62 * width / height}vh)`;
    try {
      const renderer = surface.getContext('bitmaprenderer');
      if (renderer) renderer.transferFromImageBitmap(bitmap);
      else {
        surface.getContext('2d').drawImage(bitmap, 0, 0);
        bitmap.close();
      }
      return { surface };
    } catch {
      bitmap.close();
      return null;
    }
  }

  function trimPictures() {
    let pixels = 0;
    let entries = 0;
    for (const [file, record] of [...pictures].reverse()) {
      if (!record.done) continue;
      const result = record.result;
      const width = result?.surface?.width || result?.image?.naturalWidth || 0;
      const height = result?.surface?.height || result?.image?.naturalHeight || 0;
      pixels += width * height;
      if (++entries <= 16 && pixels <= 18_000_000) continue;
      pictures.delete(file);
    }
  }

  function runPictureQueue() {
    while (alive && activePictures < 2 && pictureQueue.length) {
      const index = pictureQueue.findIndex(record => record.priority);
      if (index < 0 && activePictures) return;
      const [record] = pictureQueue.splice(Math.max(0, index), 1);
      record.started = true;
      activePictures++;
      void decodePicture(record.file, record.box).then(result => {
        record.done = true;
        record.result = alive ? preparePictureSurface(result) : null;
        if (!alive) result?.bitmap?.close();
        record.resolve(record.result);
        queueMicrotask(trimPictures);
      }).finally(() => {
        activePictures--;
        runPictureQueue();
      });
    }
  }

  function readFigure(file, priority = false) {
    let record = pictures.get(file);
    if (record) {
      pictures.delete(file);
      pictures.set(file, record);
      record.priority ||= priority;
      if (!record.started) runPictureQueue();
      return record.promise;
    }
    const box = {
      width: Math.max(1, pictureWidth || viewport.clientWidth),
      height: Math.max(1, innerHeight * .62),
      density: Math.min(devicePixelRatio || 1, 2)
    };
    record = { file, box, priority };
    record.promise = new Promise(resolve => { record.resolve = resolve; });
    pictures.set(file, record);
    pictureQueue.push(record);
    runPictureQueue();
    return record.promise;
  }

  async function fillFigure(figure, prepared, priority) {
    if (figure.firstChild || figure.dataset.loading) return;
    figure.dataset.loading = 'true';
    const result = await readFigure(figure.dataset.nrImg, priority);
    delete figure.dataset.loading;
    if (!alive || currentChapter !== prepared || !body.contains(figure) || figure.firstChild) return;
    attachPicture(figure, result);
  }

  function attachPicture(figure, result) {
    if (!result || exiting) return;
    const { surface, image } = result;
    if (surface?.isConnected) {
      const copy = surface.cloneNode();
      copy.getContext('2d').drawImage(surface, 0, 0);
      figure.append(copy);
    } else {
      const content = surface || image;
      if (content) figure.append(content.isConnected ? content.cloneNode() : content);
    }
    if (figure.firstChild) attachedPictures.add(figure);
  }

  function observeFigures(container) {
    figureObserver = new IntersectionObserver(entries => {
      if (exiting) return;
      for (const entry of entries) {
        if (entry.isIntersecting) void fillFigure(entry.target, currentChapter, true);
        else if (!entry.target.dataset.loading) {
          entry.target.replaceChildren();
          attachedPictures.delete(entry.target);
        }
      }
    }, { root: container, rootMargin: '80% 80%' });
    for (const figure of body.querySelectorAll('[data-nr-img]')) figureObserver.observe(figure);
  }

  function scheduleFigures(direction) {
    cancelAnimationFrame(figureFrame);
    if (exiting || !figuresByPage.size) return;
    figureFrame = requestAnimationFrame(() => {
      if (exiting) return;
      const position = page;
      const near = [position, position + direction, position - direction, position + 2 * direction, position - 2 * direction, position + 3 * direction];
      const wanted = new Set(near.flatMap(index => figuresByPage.get(index) || []));
      const files = new Set([...wanted].map(figure => figure.dataset.nrImg));
      for (let i = pictureQueue.length - 1; i >= 0; i--) {
        const record = pictureQueue[i];
        if (!record.priority || files.has(record.file)) continue;
        pictureQueue.splice(i, 1);
        pictures.delete(record.file);
        record.resolve(null);
      }
      for (const figure of attachedPictures) {
        if (wanted.has(figure)) continue;
        figure.replaceChildren();
        attachedPictures.delete(figure);
      }
      for (const figure of wanted) void fillFigure(figure, currentChapter, true);
    });
  }

  async function chapterMarkup(data, plainText) {
    const spans = data.ruby;
    const figures = new Map();
    for (const img of data.images || []) {
      const key = Number(img.after) || 0;
      if (!figures.has(key)) figures.set(key, []);
      figures.get(key).push(`<figure class="nr-fig" data-nr-img="${esc(img.file)}"></figure>`);
    }

    const pieces = [...(figures.get(0) || [])];
    const chunks = [];
    const fragment = document.createDocumentFragment();
    const template = document.createElement('template');
    const flush = () => {
      if (!pieces.length) return;
      const html = pieces.join('');
      chunks.push(html);
      template.innerHTML = html;
      fragment.append(template.content);
      pieces.length = 0;
    };
    const translationCharWidth = isJapaneseBook() ? 1 : .62;
    let offset = 0;
    let start = performance.now();
    for (const [index, text] of data.paragraphs.entries()) {
      if (!alive || exiting) return null;
      if (text.trim()) {
        const original = paragraphHtml(text, spans?.[index], !plainText);
        const translationLength = Math.ceil(text.length * translationCharWidth);
        pieces.push(`<p data-off="${offset}" data-i="${index}">${original}</p>`,
          `<div class="nr-paragraph-translation" data-nr-translation="${index}" style="--nr-translation-length:${translationLength}" hidden></div>`);
        offset += text.length;
      }
      const after = figures.get(index + 1);
      if (after) pieces.push(...after);
      if (pieces.length >= 48 || performance.now() - start > 6) flush();
      if (performance.now() - start > 6) {
        await yieldReaderWork();
        start = performance.now();
      }
    }
    flush();
    return { chunks, fragment };
  }

  function yieldReaderWork() {
    return globalThis.scheduler?.yield ? scheduler.yield() : new Promise(resolve => setTimeout(resolve, 0));
  }

  function prepareFragment(markup) {
    if (markup.fragment) return;
    markup.parsing ??= (async () => {
      const fragment = document.createDocumentFragment();
      const template = document.createElement('template');
      let start = performance.now();
      for (const html of markup.chunks) {
        if (!alive || exiting) return;
        template.innerHTML = html;
        fragment.append(template.content);
        if (performance.now() - start > 6) {
          await yieldReaderWork();
          start = performance.now();
        }
      }
      markup.fragment = fragment;
    })().finally(() => { markup.parsing = null; });
    return markup.parsing;
  }

  function renderChapter(markup, toEnd) {
    attachedPictures.clear();
    cancelIdleCallback(localPaintTask);
    const fragment = markup.fragment;
    markup.fragment = null;
    translationNodes = new Map(Array.from(fragment.querySelectorAll('[data-nr-translation]'),
      node => [Number(node.dataset.nrTranslation), node]));
    putTranslations();
    historyPage = undefined;
    layout(fragment);
    const anchor = chapter.restoreOffset || 0;
    if (toEnd) {
      goTo(pages - 1, { silent: true });
    } else if (prefs.dir !== 'h') {
      if (anchor) scrollToOffset(anchor);
      else goTo(0, { silent: true });
    } else {
      /* 双语的分页随译文来源而异，优先用原文位置恢复。 */
      const saved = Number.isInteger(chapter.restorePage) ? chapter.restorePage : -1;
      const start = bilingualEnabled() && anchor ? pageOfOffset(anchor)
        : saved >= 0 && saved < pages ? saved : anchor ? pageOfOffset(anchor) : 0;
      goTo(start, { silent: true });
    }
    chapter.restorePage = undefined;
    requestLocalPaint();
    queueProgress();
  }

  function isJapaneseBook() {
    return /^(?:ja|jpn|japanese|日本語|日文)(?:[-_\s,;]|$)/i.test(bookLang.trim());
  }

  function isChineseBook() {
    return /^(?:zh|chi|zho|cmn|chinese|中文|汉语|漢語|简体中文|繁体中文|簡體中文|繁體中文)(?:[-_\s,;]|$)/i.test(bookLang.trim());
  }

  function isUnlabelledChineseChapter(data) {
    const language = bookLang.trim();
    if (language && !/^und(?:[-_]|$)/i.test(language)) return false;
    let sample = '';
    for (const paragraph of data.paragraphs) {
      sample += paragraph.slice(0, 1600 - sample.length);
      if (sample.length >= 1600) break;
    }
    return !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(sample)
      && (sample.match(/\p{Script=Han}/gu)?.length || 0) >= 12;
  }

  function showRuby() {
    return !isChineseBook() && (prefs.ruby === 'on' || (prefs.ruby !== 'off' && isJapaneseBook()));
  }

  async function loadRuby(index, range) {
    try {
      const data = await api('novel_annotate', { id, index, range });
      return data?.available ? data : null;
    } catch {
      return null;
    }
  }

  function fetchChapter(index) {
    let entry = chapterCache.get(index);
    if (entry) return entry;
    entry = { ready: null };
    entry.source = api('novel_chapter', { id, index, includeRuby: showRuby() }).catch(error => {
      if (chapterCache.get(index) === entry) chapterCache.delete(index);
      throw error;
    });
    chapterCache.set(index, entry);
    return entry;
  }

  function prepareChapter(index) {
    const entry = fetchChapter(index);
    entry.promise ??= entry.source.then(async data => {
      if (!alive || exiting) return null;
      const plainText = isChineseBook() || isUnlabelledChineseChapter(data);
      const { annotations } = data;
      const prepared = { data, plainText, markup: null, rich: null, aligned: null, local: null,
        ruby: annotations?.paragraphs, words: annotations?.words, allRuby: Boolean(annotations) };
      if (!plainText && bilingualEnabled() && hasLocalEdition() && localMode()) void loadLocal(prepared);
      prepared.markup = await chapterMarkup(data, plainText);
      if (!prepared.markup) return null;
      entry.ready = prepared;
      return prepared;
    }).catch(error => {
      if (chapterCache.get(index) === entry) chapterCache.delete(index);
      throw error;
    });
    return entry.promise;
  }

  function requestRuby(prepared) {
    if (prepared.openingRuby || prepared.plainText || prepared.allRuby || prepared.rubyUnavailable ||
        (!showRuby() && !isJapaneseBook()) || !prepared.data.paragraphs.some(Boolean)) return;
    prepared.rich ??= loadRuby(prepared.data.idx).then(annotations => {
      if (!annotations) {
        prepared.rich = null;
        return;
      }
      prepared.ruby = annotations.paragraphs;
      prepared.words = annotations.words;
      prepared.allRuby = true;
      if (!alive || exiting || currentChapter !== prepared) return;
      if (root.hasAttribute('data-ruby-pending')) finishReadingPage();
      else scheduleRuby();
    });
  }

  function finishReadingPage() {
    if (!alive || exiting) return;
    const animate = revealTurn;
    revealTurn = undefined;
    paintRuby();
    delete root.dataset.rubyPending;
    animate?.();
  }

  function revealReadingPage(animate) {
    revealTurn = animate;
    const prepared = currentChapter;
    if (!showRuby() || prepared.plainText || prepared.allRuby || prepared.rubyUnavailable) {
      finishReadingPage();
      return;
    }
    if (visibleRubyParagraphs().every(para => prepared.ruby?.[Number(para.dataset.i)])) {
      finishReadingPage();
      return;
    }
    root.dataset.rubyPending = '';
    if (!prepared.openingRuby) void paintOpeningRuby(prepared);
  }

  async function paintOpeningRuby(prepared) {
    const visible = visibleRubyParagraphs().filter(para => !prepared.ruby?.[Number(para.dataset.i)]);
    if (!visible.length) {
      finishReadingPage();
      requestRuby(prepared);
      return;
    }
    // Prioritize the restored spread so an uncached chapter can reveal without
    // waiting for the tokenizer to work through the rest of the chapter.
    const from = Number(visible[0].dataset.i);
    const to = Number(visible.at(-1).dataset.i) + 1;
    const pending = prepared.openingRuby = loadRuby(prepared.data.idx, { from, to });
    const annotations = await pending;
    prepared.openingRuby = null;
    if (!alive || exiting || currentChapter !== prepared) return;
    if (prepared.allRuby) return;
    if (annotations) {
      prepared.ruby ??= [];
      prepared.words ??= [];
      for (let index = from; index < to; index++) {
        prepared.ruby[index] = annotations.paragraphs[index - from] || [];
        prepared.words[index] = annotations.words?.[index - from] || [];
      }
      prepared.allRuby = from === 0 && to === prepared.data.paragraphs.length;
    } else prepared.rubyUnavailable = true;
    if (root.hasAttribute('data-ruby-pending')) revealReadingPage(revealTurn);
    if (annotations) requestRuby(prepared);
  }

  function scheduleRuby() {
    if (!alive || exiting || rubyFrame) return;
    rubyFrame = requestAnimationFrame(() => {
      rubyFrame = 0;
      paintRuby();
    });
  }

  function visibleRubyParagraphs() {
    let first, last;
    if (prefs.dir === 'v') {
      const windowBox = viewport.getBoundingClientRect();
      first = paragraphBoundary(el => el.getBoundingClientRect().left < windowBox.right);
      last = paragraphBoundary(el => el.getBoundingClientRect().right <= windowBox.left);
    } else if (prefs.dir === 's') {
      const frame = stage.getBoundingClientRect();
      first = paragraphBoundary(el => el.getBoundingClientRect().bottom > frame.top);
      last = paragraphBoundary(el => el.getBoundingClientRect().top >= frame.bottom);
    } else {
      first = Math.max(0, pageBoundary(page) - 1);
      last = pageBoundary(page + 1);
    }
    return paras.slice(first, last);
  }

  function paintRuby() {
    if (!alive || exiting) return;
    const prepared = currentChapter;
    if (!prepared?.ruby || !showRuby()) {
      rubyLayer.replaceChildren();
      return;
    }
    // The stage moves the painted text and ruby together during a slide.
    // An update arriving mid-slide can refresh the labels once the coordinates settle.
    const motion = stage.getAnimations().find(animation => ['running', 'paused'].includes(animation.playState));
    if (motion) {
      if (rubyMotion !== motion) {
        rubyMotion = motion;
        void motion.finished.then(scheduleRuby, scheduleRuby);
      }
      return;
    }

    const view = visibleInReader();
    const origin = rubyLayer.parentElement.getBoundingClientRect();
    const vertical = prefs.dir === 'v';
    const labels = document.createDocumentFragment();
    for (const para of visibleRubyParagraphs()) {
      const index = Number(para.dataset.i);
      const readings = prepared.ruby[index];
      if (!readings?.length) continue;
      const embedded = prepared.data.ruby?.[index] || [];
      const offsets = [0];
      for (const character of prepared.data.paragraphs[index]) offsets.push(offsets.at(-1) + character.length);
      const nodes = baseNodes(para);

      for (const [start, end, reading, through = end] of readings) {
        if (!reading || through > end || embedded.some(([from, to]) => from < end && to > start)) continue;
        const rects = baseRanges(para, offsets[start], offsets[end], nodes)
          .flatMap(range => Array.from(range.getClientRects()));
        const lines = rubyLines(rects, vertical);
        const characters = [...reading];
        for (const [i, line] of lines.entries()) {
          if (!view(line)) continue;
          const span = document.createElement('span');
          span.textContent = characters.slice(Math.round(i * characters.length / lines.length),
            Math.round((i + 1) * characters.length / lines.length)).join('');
          if (!span.textContent) continue;
          span.style.left = (vertical ? line.right : (line.left + line.right) / 2) - origin.left + 'px';
          span.style.top = (vertical ? (line.top + line.bottom) / 2 : line.top) - origin.top + 'px';
          labels.append(span);
        }
      }
    }
    rubyLayer.replaceChildren(labels);
  }

  function prefetchAdjacent(index, forward) {
    cancelIdleCallback(prefetchTask);
    for (const cached of chapterCache.keys()) {
      if (Math.abs(cached - index) > 1) chapterCache.delete(cached);
    }
    const count = detail.book.chapterCount;
    const direction = forward ? 1 : -1;
    const first = index + direction;
    // Start fetching the likely next chapter now. Keep image decoding and the other
    // direction off the first paint.
    if (first >= 0 && first < count) void fetchChapter(first).source.catch(() => {});
    prefetchTask = requestIdleCallback(async () => {
      const directions = [direction, -direction];
      for (const direction of directions) {
        if (!alive || exiting || chapter?.idx !== index) break;
        const next = index + direction;
        if (next < 0 || next >= count) continue;
        const prepared = await prepareChapter(next).catch(() => null);
        if (prepared && alive && !exiting && chapter?.idx === index) await prepareFragment(prepared.markup);
        const images = prepared?.data.images || [];
        const edge = direction > 0 ? images.slice(0, 2) : images.slice(-2).reverse();
        if (alive && !exiting && chapter?.idx === index) {
          for (const figure of edge) void readFigure(figure.file);
        }
      }
    }, { timeout: 300 });
  }

  async function loadChapter(index, offset = 0, savedPage, { turn = false, forward = true, windowReady } = {}) {
    if (exiting) return false;
    const request = ++chapterRequest;
    if (!turn) {
      ++turnSequence;
      turningChapter = false;
      pendingTurns.length = 0;
    }
    try {
      const prepared = chapterCache.get(index)?.ready || await prepareChapter(index);
      if (!prepared || !alive || exiting || request !== chapterRequest) return false;
      if (isChineseBook() && !prepared.plainText) {
        prepared.markup = await chapterMarkup(prepared.data, true);
        if (!prepared.markup) return false;
        prepared.plainText = true;
      }
      const markup = prepared.markup;
      if (!markup.fragment) await prepareFragment(markup);
      if (windowReady) await windowReady;
      if (!alive || exiting || request !== chapterRequest) return false;
      if (prepared.plainText && !isChineseBook()) {
        bookLang = 'zh';
        syncBookLanguage();
      }
      clearTimeout(resizeTimer);
      rubyLayer.replaceChildren();
      const previousChapter = chapter?.idx;
      delete root.dataset.rubyPending;
      closeLookup();
      currentChapter = prepared;
      chapter = { ...prepared.data, restoreOffset: offset || null, restorePage: Number.isInteger(savedPage) ? savedPage : undefined };
      configureTranslationLayout();
      renderChapter(markup, turn && !forward);
      const animate = turn && prefs.dir !== 's' && !reducedMotion();
      revealReadingPage(animate ? () => turnReaderPage(root, stage, prefs.turn, forward) : undefined);
      if (previousChapter !== chapter.idx) showChapterProgress(previousChapter != null);
      requestRuby(prepared);
      prefetchAdjacent(index, forward);
      return true;
    } catch (error) {
      if (alive && !exiting && request === chapterRequest) toast(String(error?.message || error));
      return false;
    }
  }

  function showChapterProgress(switched) {
    const number = chapter.idx + 1;
    const status = {
      chapter: detail.book.chapterCount > 1 ? number : undefined,
      chapterTitle: switched ? chapter.title || detail.chapters?.find(row => row.idx === chapter.idx)?.title : undefined,
      page: page + 1,
      pages,
      percent: readingProgress(),
      switched
    };
    if (!removeEntryProgress?.update(status)) {
      removeEntryProgress = showReadingProgress(readerUI, locale, { ...status, cover: detail.book.cover || ctx.cover, glass });
    }
  }

  function syncBookLanguage() {
    if (panel === 'custom') bindRubySwitch();
    root.dataset.ruby = showRuby() ? 'on' : 'off';
    root.dataset.bilingual = String(bilingualEnabled());
    syncChrome();
    applyType(root, prefs, bookLang);
  }

  async function boot(windowReady) {
    try {
      detail = ctx.detail || await api('novel_detail', { id });
    } catch (error) {
      if (alive && !exiting) toast(String(error?.message || error));
      return;
    }
    if (!alive || exiting) return;
    bookLang = detail.book.languages || '';
    syncBookLanguage();
    booted = true;
    await loadChapter(chapterIdx, charOffset, startPage, { windowReady });
    if (!alive || exiting) return;
    startClock();
    const initialBookmarks = bookmarks;
    void api('novel_bookmarks', { id }).then(rows => {
      if (!alive || exiting || bookmarks !== initialBookmarks) return;
      bookmarks = rows;
      if (panel === 'marks') drawer('marks', true);
    }).catch(() => {});
  }

  /* ---------------- 进度 / 阅读事件 ---------------- */

  function readingProgress() {
    const total = Math.max(1, detail?.book.chapterCount || 1);
    return chapter ? Math.min(1, (chapter.idx + page / Math.max(1, pages)) / total) : 0;
  }

  function captureProgress() {
    if (!chapter || !detail) return;
    return { id, chapterIdx: chapter.idx, charOffset: offsetOfPage(), page, percent: readingProgress() };
  }

  function queueProgress() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!alive || exiting || !booted) return;
      const progress = captureProgress();
      if (!progress) return;
      api('novel_progress_save', progress).catch(() => {});
      flushEvent();
    }, 900);
  }

  function flushEvent() {
    return readingHistory?.flush();
  }

  function captureHistory() {
    if (!readingHistory.enabled() || !chapter || root.hasAttribute('data-ruby-pending') ||
        host.hasAttribute('data-reader-opening')) return;
    const candidates = visibleRubyParagraphs();
    const first = candidates[0];
    const last = candidates.at(-1);
    const key = [chapter.idx, page, Math.round(stage.scrollTop), Math.round(viewport.scrollLeft), first?.dataset.i, last?.dataset.i].join(':');
    if (historyPage?.key !== key) {
      historyPage = { key, iterator: historyPassages(candidates) };
      sampler.reset();
    }
    if (!sampler.observe(key)) return;
    if (historyPage.dirty) {
      historyPage.dirty = false;
      sampler.restartIterator();
      historyPage.iterator = historyPassages(candidates);
    }
    sampler.drain(readingHistory, historyPage.iterator);
  }

  function* historyPassages(candidates) {
    const inView = visibleInReader();
    const prepared = currentChapter;
    const index = chapter.idx;
    for (const para of candidates) {
      if (![...para.getClientRects()].some(inView)) continue;
      const paragraph = Number(para.dataset.i);
      const source = prepared.data.paragraphs[paragraph];
      const nodes = baseNodes(para);
      for (const { start, end } of historySentences(source)) {
        const rects = baseRanges(para, start, end, nodes).flatMap(range => [...range.getClientRects()]);
        if (!rects.length || !rects.every(inView)) {
          yield null;
          continue;
        }
        const text = selectedTextWithoutRuby([{ para, start, end }], prepared);
        const translationNode = translationNodes.get(paragraph);
        const aligned = localMode() && prepared.alignedParts?.get(paragraph)?.get(start);
        let translation = '';
        if (translationNode && !translationNode.hidden) {
          if (start === 0 && end === source.length) translation = translationNode.textContent.trim();
          else if (aligned?.end === end) translation = aligned.text;
        }
        yield { key: `${index}:${paragraph}:${start}`, text, translation, chapterIdx: index,
          charOffset: Number(para.dataset.off) + start, page };
      }
    }
  }

  function beginReadingHistory() {
    readingHistory = createNovelHistory(api, id, captureProgress, isJapaneseBook() && bilingualEnabled());
    historyPage = undefined;
    sampler.reset();
    elapsedReading = 0;
    readingClock.sample(null);
  }

  function resetReadingView() {
    readingClock.sample(null);
    historyPage = undefined;
    sampler.reset();
  }

  function startClock() {
    beginReadingHistory();
    flushTimer = setInterval(flushEvent, 30000);
    window.addEventListener('blur', resetReadingView, { signal: textEvents.signal });
    document.addEventListener('visibilitychange', resetReadingView, { signal: textEvents.signal });
    tickTimer = setInterval(() => {
      if (!alive || exiting || !chapter || host.inert || !document.hasFocus() || document.hidden ||
          root.hasAttribute('data-ruby-pending') || host.hasAttribute('data-reader-opening')) {
        resetReadingView();
        return;
      }
      const view = [chapter.idx, page, Math.round(stage.scrollTop), Math.round(viewport.scrollLeft)].join(':');
      const delta = readingClock.sample(view);
      elapsedReading += delta;
      const seconds = Math.floor(elapsedReading / 1000);
      elapsedReading -= seconds * 1000;
      if (seconds) readingHistory.time(seconds);
      if (delta) captureHistory();
    }, 1000);
  }

  function allowsBilingual() {
    return !isChineseBook();
  }

  function bilingualEnabled() {
    return allowsBilingual() && prefs.bilingual;
  }

  function hasLocalEdition() {
    return /^(?:ja|jpn)/i.test(bookLang) && detail?.editions?.some(edition =>
      /^(?:zh|chi|zho|cmn)/i.test(edition.languages) && ['epub', 'txt'].includes(edition.format));
  }

  const translationMode = () => Object.hasOwn(translationModes, prefs.translationSource) ? prefs.translationSource
    : hasLocalEdition() ? 'edition' : 'google';
  const localMode = () => translationMode() === 'edition';
  const machineTarget = () => /^(?:zh|chi|zho|cmn)/i.test(bookLang) || (locale === 'en' && !/^(?:en|eng)/i.test(bookLang)) ? 'en' : 'zh';
  const machineKey = (mode, source, key) => [mode, source.idx, key, machineTarget()].join(':');

  function loadLocal(prepared) {
    prepared.local ??= api('novel_bilingual', { id, index: prepared.data.idx }).then(async result => {
      const groups = new Map();
      let started = performance.now();
      for (const [key, text] of Object.entries(result?.sentences || {})) {
        if (!alive || exiting) return;
        const [index, start] = key.split(':').map(Number);
        if (!groups.has(index)) groups.set(index, []);
        groups.get(index).push([start, text]);
        if (performance.now() - started > 6) {
          await yieldReaderWork();
          started = performance.now();
        }
      }
      prepared.aligned = new Map();
      prepared.alignedParts = new Map();
      for (const [index, parts] of groups) {
        parts.sort((a, b) => a[0] - b[0]);
        prepared.aligned.set(index, parts.map(([, text]) => text).join(''));
        prepared.alignedParts.set(index, new Map(parts.map(([start, text], i) =>
          [start, { end: parts[i + 1]?.[0] ?? prepared.data.paragraphs[index]?.length, text }])));
      }
    }).catch(() => { prepared.aligned = new Map(); });
    return prepared.local;
  }

  function configureTranslationLayout() {
    const reserve = bilingualEnabled() && (!localMode() || (hasLocalEdition() && !currentChapter?.aligned));
    root.toggleAttribute('data-fixed-translations', reserve);
  }

  function paintTranslation(index, text, lang, hidden) {
    const node = translationNodes.get(index);
    if (!node) return false;
    const changed = node.textContent !== text || node.hidden !== hidden || node.lang !== lang;
    if (node.textContent !== text) node.textContent = text;
    if (node.hidden !== hidden) node.hidden = hidden;
    if (node.lang !== lang) node.lang = lang;
    if (changed && text && historyPage) historyPage.dirty = true;
    return changed;
  }

  function putTranslations() {
    if (!bilingualEnabled() || !chapter) return false;
    const mode = translationMode();
    const edition = mode === 'edition';
    const aligned = currentChapter?.aligned;
    const reserve = root.hasAttribute('data-fixed-translations');
    const lang = edition ? 'zh' : machineTarget();
    let dirty = false;
    for (const index of translationNodes.keys()) {
      const text = (edition ? aligned?.get(index) : translations.get(machineKey(mode, chapter, index))) || '';
      if (paintTranslation(index, text, lang, !reserve && !text)) dirty = true;
    }
    appliedLocal = edition ? aligned : null;
    return dirty;
  }

  function pageBoundary(value) {
    let first = 0, end = columns.length;
    while (first < end) {
      const middle = (first + end) >>> 1;
      if (columns[middle] < value) first = middle + 1;
      else end = middle;
    }
    return first;
  }

  function visibleInReader() {
    const view = viewport.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    return rect => rect.right > view.left + 2 && rect.left < view.right - 2 &&
      rect.bottom > frame.top + 2 && rect.top < frame.bottom - 2;
  }

  function visibleParagraphs() {
    if (prefs.dir === 'h' && paragraphPages.has(page)) return paragraphPages.get(page);
    const inView = visibleInReader();
    const candidates = prefs.dir === 'h' ? paras.slice(Math.max(0, pageBoundary(page) - 1), pageBoundary(page + 1)) : paras;
    const visible = candidates.flatMap(paragraph => {
      const translation = paragraph.nextElementSibling;
      const target = [...paragraph.getClientRects()].some(inView) ? paragraph :
        !translation.hidden && [...translation.getClientRects()].some(inView) ? translation : null;
      return target ? [{ paragraph, target }] : [];
    });
    if (prefs.dir === 'h') paragraphPages.set(page, visible);
    return visible;
  }

  function withParagraphAnchor(update, force = false) {
    if (!chapter || exiting) return;
    const previousPage = page;
    const visible = visibleParagraphs()[0];
    const target = visible?.target || figuresByPage.get(page)?.[0];
    const before = target && [...target.getClientRects()];
    const fragment = Math.max(0, before?.findIndex(visibleInReader()) ?? 0);
    const screenTop = before?.[fragment]?.top;
    const offset = offsetOfPage();
    if (!update() && !force) return;
    layout();
    const rectangles = target?.getClientRects();
    const frame = rectangles?.length ? rectangles[Math.min(rectangles.length - 1, fragment)]
      : Array.from(visible?.paragraph.getClientRects() || []).at(-1);
    if (prefs.dir === 'h') {
      const index = frame ? Math.floor((frame.left - body.getBoundingClientRect().left) / stride + .001)
        : paras.length ? pageOfOffset(offset) : previousPage;
      goTo(index, { silent: true });
    } else if (prefs.dir === 's' && frame && screenTop != null) {
      stage.scrollTop += frame.top - screenTop;
    } else {
      scrollToOffset(offset);
    }
    refreshSelection();
    queueProgress();
  }

  function requestLocalPaint() {
    if (!bilingualEnabled() || !localMode() || !hasLocalEdition() || !currentChapter) return;
    const prepared = currentChapter;
    const isCurrent = () => alive && !exiting && bilingualEnabled() && localMode() && currentChapter === prepared;
    void loadLocal(prepared).then(() => {
      if (!isCurrent() || appliedLocal === prepared.aligned) return;
      appliedLocal = prepared.aligned;
      for (const { paragraph } of visibleParagraphs()) {
        const index = Number(paragraph.dataset.i);
        const text = prepared.aligned.get(index);
        if (text) paintTranslation(index, text, 'zh', false);
      }
      const remaining = prepared.aligned.entries();
      cancelIdleCallback(localPaintTask);
      function paintBatch(deadline) {
        if (!isCurrent()) return;
        for (let count = 0; count < 48 && (count === 0 || deadline.timeRemaining() > 2); count++) {
          const item = remaining.next();
          if (item.done) return;
          if (item.value[1]) paintTranslation(item.value[0], item.value[1], 'zh', false);
        }
        localPaintTask = requestIdleCallback(paintBatch, { timeout: 120 });
      }
      localPaintTask = requestIdleCallback(paintBatch, { timeout: 120 });
    });
  }

  function scheduleTranslation() {
    clearTimeout(translateTimer);
    if (!bilingualEnabled() || !chapter || !alive || exiting || localMode()) return;
    translateTimer = setTimeout(translateVisible, 335);
  }

  async function translateVisible() {
    const mode = translationMode();
    if (!bilingualEnabled() || !chapter || !alive || exiting || mode === 'edition' || machinePending.has(mode)) return;
    const source = chapter;
    const requestedPage = page;
    const missing = visibleParagraphs().map(({ paragraph }) => {
      const index = Number(paragraph.dataset.i);
      return { index, key: machineKey(mode, source, index), text: source.paragraphs[index].trim() };
    }).filter(item => item.text && !translations.has(item.key)).slice(0, 6);
    if (!missing.length) return;
    machinePending.add(mode);
    const stillSelected = () => alive && !exiting && bilingualEnabled() && translationMode() === mode;
    let received = false;
    try {
      const result = await api('daily_translate', { texts: missing.map(entry => entry.text), target: machineTarget(), reader: 'novel', mode,
        source: /^(?:zh|chi|zho|cmn)/i.test(bookLang) ? 'zh-CN' : /^(?:en|eng)/i.test(bookLang) ? 'en' : /^(?:ja|jpn)/i.test(bookLang) ? 'ja' : 'auto' });
      const texts = Array.isArray(result) ? result : result?.texts;
      const canPaint = stillSelected() && chapter === source;
      const lang = machineTarget();
      missing.forEach((entry, i) => {
        const text = String(texts?.[i] || '');
        translations.set(entry.key, text);
        if (canPaint) paintTranslation(entry.index, text, lang, false);
      });
      received = true;
    } catch (error) {
      if (stillSelected() && chapter === source && reportedTranslationError !== mode) {
        reportedTranslationError = mode;
        toast(String(error?.message || error).includes('NOVEL_TRANSLATION_API_NOT_CONFIGURED')
          ? labels.apiNotConfigured : labels.translationUnavailable);
      }
    } finally {
      machinePending.delete(mode);
      if (stillSelected() && (received || chapter !== source || page !== requestedPage)) scheduleTranslation();
    }
  }

  async function jumpToPassage(row, study = false) {
    closePanel();
    if ((!chapter || chapter.idx !== row.chapterIdx) && !await loadChapter(row.chapterIdx, 0)) return;
    if (!alive) return;
    let paragraph = Number(row.paragraph) || 0;
    let text = chapter.paragraphs[paragraph] || '';
    let start = row.start || 0;
    let savedEnd;
    if (study) {
      let match = text.indexOf(row.text || '');
      if (match < 0 && row.text) {
        const index = chapter.paragraphs.findIndex(part => part.includes(row.text));
        if (index >= 0) { paragraph = index; text = chapter.paragraphs[index]; match = text.indexOf(row.text); }
      }
      if (match < 0 && row.end > start) savedEnd = [...text].slice(0, row.end).join('').length;
      start = match >= 0 ? match : [...text].slice(0, start).join('').length;
    }
    const el = body.querySelector(`p[data-i="${paragraph}"]`);
    if (!el) return;
    const offset = Number(el.dataset.off) || 0;
    const end = study ? savedEnd ?? Math.min(text.length, start + String(row.text || '').length) : row.end;
    const pieces = [{ para: el, start, end: end || start + 1 }];
    const range = baseRanges(el, start, end || start + 1)[0];
    const box = range?.getClientRects()[0];
    if (prefs.dir === 's' && box) {
      stage.scrollTop += box.top - stage.getBoundingClientRect().top - 38;
    } else if (prefs.dir !== 'h') {
      scrollToOffset(offset);
    } else {
      const target = box && stride > 0 ? Math.floor((box.left - viewport.getBoundingClientRect().left) / stride + page + .001) : pageOfOffset(offset);
      goTo(target, { silent: true });
    }
    queueProgress();
    if (study && row.text) {
      const rect = range?.getClientRects()[0] || el.getBoundingClientRect();
      openSentencePanel(row.text, pieces, rect.left + rect.width / 2, rect.bottom, row.translation);
    } else highlight(el, start, end || start + 1);
  }

  function bindBookSearch() {
    const form = panelEl.querySelector('.nr-book-search');
    const input = form.elements.query;
    const feedback = panelEl.querySelector('[data-book-feedback]');
    const results = panelEl.querySelector('[data-book-results]');
    let request = 0;
    async function search() {
      clearTimeout(queryTimer);
      const query = input.value.trim();
      const version = ++request;
      results.replaceChildren();
      feedback.textContent = query ? w.loading : '';
      if (!query) return;
      const active = () => alive && form.isConnected && version === request && query === input.value.trim();
      try {
        const { rows, more } = await api('novel_find', { id, query });
        if (!active()) return;
        feedback.textContent = rows.length ? labels.results(rows.length) + (more ? '+' : '') : labels.noMatches;
        results.innerHTML = rows.map((row, index) =>
          `<button type="button" class="nr-search-hit" data-search-hit="${index}"><small>${esc(row.chapterTitle)}</small><span>${esc(row.before)}<mark>${esc(row.match)}</mark>${esc(row.after)}</span></button>`).join('');
        results.onclick = event => {
          const button = event.target.closest('[data-search-hit]');
          if (button) jumpToPassage(rows[Number(button.dataset.searchHit)]);
        };
      } catch (error) {
        if (active()) feedback.textContent = String(error?.message || error);
      }
    }
    form.onsubmit = event => { event.preventDefault(); search(); };
    input.oninput = () => {
      ++request;
      clearTimeout(queryTimer);
      queryTimer = setTimeout(search, 260);
    };
    input.focus();
  }

  /* ---------------- 目录 / 书签 / 排版面板 ---------------- */

  function drawer(kind, refresh = false) {
    if (!refresh && panel === kind) { closePanel(); return; }
    applySize();
    closeMenu();
    closeLookup();
    clearTimeout(queryTimer);
    const version = ++panelVersion;
    panel = kind;
    panelEl.hidden = panelEl.inert = false;
    root.dataset.panel = kind;
    if (kind === 'search') {
      panelEl.innerHTML = `<div class="nr-panel-head"><b>${esc(labels.search)}</b></div>
        <form class="nr-book-search"><input name="query" type="search" maxlength="160" placeholder="${esc(labels.search)}" aria-label="${esc(labels.search)}"><button type="submit" aria-label="${esc(labels.search)}">${readerIcon('search')}</button></form>
        <p class="nr-search-status" data-book-feedback role="status"></p><div class="nr-panel-list" data-book-results></div>`;
      bindBookSearch();
    } else if (kind === 'toc') {
      const chapters = detail?.chapters || [];
      panelEl.innerHTML = `<div class="nr-panel-head"><b>${esc(w.toc)}</b><span>${esc(w.chapters(chapters.length))}</span></div>
        <div class="nr-panel-list">${chapters.map(row => `<button type="button" class="nr-row ${row.idx === chapter?.idx ? 'on' : ''}" data-nr-go="${row.idx}">
          <span class="nr-row-idx">${row.idx + 1}</span><span class="nr-row-title">${esc(row.title)}</span></button>`).join('')}</div>`;
      panelEl.querySelectorAll('[data-nr-go]').forEach(row => row.addEventListener('click', () => {
        closePanel();
        loadChapter(Number(row.dataset.nrGo), 0);
      }));
    } else if (kind === 'marks') {
      panelEl.innerHTML = `<div class="nr-panel-head"><b>${esc(w.marks)}</b><button type="button" class="nr-ghost" data-nr-addmark>${esc(w.addMark)}</button></div>
        <div class="nr-panel-list">${bookmarks.length ? bookmarks.map(mark => `<div class="nr-row nr-mark">
          <button type="button" class="nr-mark-jump" data-nr-jump="${mark.id}">
            <span class="nr-row-title">${esc(mark.chapterTitle || '—')}</span>
            <span class="nr-row-meta">${esc(w.chapters(mark.chapterIdx + 1))}</span>
          </button>
          <button type="button" class="nr-mark-del" data-nr-del="${mark.id}" aria-label="${esc(w.removeMark)}">×</button>
        </div>`).join('') : `<p class="nr-panel-empty">${esc(w.noMarks)}</p>`}</div>`;
      panelEl.querySelector('[data-nr-addmark]').onclick = addMark;
      panelEl.querySelectorAll('[data-nr-jump]').forEach(row => row.addEventListener('click', () => {
        const mark = bookmarks.find(item => String(item.id) === row.dataset.nrJump);
        if (!mark) return;
        closePanel();
        loadChapter(mark.chapterIdx, mark.charOffset);
      }));
      panelEl.querySelectorAll('[data-nr-del]').forEach(row => row.addEventListener('click', async event => {
        event.stopPropagation();
        try {
          await api('novel_bookmark_remove', { id, bookmarkId: Number(row.dataset.nrDel) });
          bookmarks = await api('novel_bookmarks', { id });
          if (alive && panel === 'marks' && version === panelVersion) { closePanel(); drawer('marks'); }
        } catch (error) {
          toast(String(error?.message || error));
        }
      }));
    } else if (kind === 'notes') {
      panelEl.innerHTML = `<div class="nr-panel-head"><b>${esc(labels.notes)}</b><span>…</span></div><div class="nr-panel-list" data-nr-notelist></div>`;
      api('novel_excerpts', { id }).then(rows => {
        if (!alive || panel !== 'notes' || version !== panelVersion) return;
        const list = panelEl.querySelector('[data-nr-notelist]');
        const when = seconds => {
          const date = new Date((seconds || 0) * 1000);
          const pad = n => String(n).padStart(2, '0');
          return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
        };
        if (list) {
          list.innerHTML = rows.length
            ? rows.map(row => `<div class="nr-row nr-note" data-nr-goto="${row.id}">
                <div class="nr-note-body">
                  <button type="button" class="nr-note-text" data-nr-excerpt>${esc(String(row.text || '').slice(0, 240))}</button>
                  ${row.translation ? `<p class="nr-note-tr">${esc(String(row.translation).slice(0, 200))}</p>` : `<p class="nr-note-tr muted" data-nr-trrow>${esc(w.translationEmpty)} <button type="button" class="nr-note-tr-btn" data-nr-fill="${row.id}">${esc(w.fillTranslation)}</button></p>`}
                  <span class="nr-row-meta">${esc(row.chapterTitle || '')} · ${esc(when(row.createdAt))}</span>
                </div>
                <button type="button" class="nr-note-card" data-nr-card="${row.id}">${esc(w.makeCard)}</button>
                <button type="button" class="nr-mark-del" data-nr-delnote="${row.id}" aria-label="${esc(w.close)}">×</button>
              </div>`).join('')
            : `<p class="nr-panel-empty">${esc(w.noNotes)}</p>`;
        }
        panelEl.querySelector('.nr-panel-head span').textContent = String(rows.length);
        list?.querySelectorAll('[data-nr-goto]').forEach(node => node.addEventListener('click', event => {
          if (event.target.closest('button:not([data-nr-excerpt])')) return;
          const row = rows.find(item => String(item.id) === node.dataset.nrGoto);
          if (row) jumpToPassage(row, true);
        }));
        list?.querySelectorAll('[data-nr-fill]').forEach(button => button.addEventListener('click', async event => {
          event.stopPropagation();
          const row = rows.find(item => String(item.id) === event.currentTarget.dataset.nrFill);
          if (!row) return;
          const target = event.currentTarget;
          target.disabled = true;
          target.textContent = w.translating;
          try {
            const result = await api('daily_translate', { texts: [row.text], target: locale === 'en' ? 'en' : 'zh' });
            const list2 = Array.isArray(result) ? result : result?.texts;
            const translation = String(list2?.[0] || '').trim();
            if (!translation) throw Error('TRANSLATION_EMPTY');
            await api('novel_excerpt_translate', { id, excerptId: row.id, translation });
            row.translation = translation;
            const holder = target.closest('[data-nr-trrow]');
            if (holder) holder.className = 'nr-note-tr', holder.textContent = translation.slice(0, 200);
          } catch (error) {
            target.disabled = false;
            target.textContent = w.fillTranslation;
            toast(String(error?.message || error));
          }
        }));
        list?.querySelectorAll('[data-nr-card]').forEach(button => button.addEventListener('click', async event => {
          event.stopPropagation();
          const row = rows.find(item => String(item.id) === event.currentTarget.dataset.nrCard);
          if (!row) return;
          event.currentTarget.disabled = true;
          try {
            await api('dictionary_anki', { bookId: id, word: row.word || String(row.text || '').slice(0, 20), sentence: row.text, translation: row.translation || '' });
            toast(w.cardDone);
            event.currentTarget.textContent = w.cardDone;
          } catch (error) {
            event.currentTarget.disabled = false;
            toast(`${w.cardFailed} · ${String(error?.message || error)}`);
          }
        }));
        list?.querySelectorAll('[data-nr-delnote]').forEach(button => button.addEventListener('click', async event => {
          event.stopPropagation();
          try {
            await api('novel_excerpt_remove', { id, excerptId: Number(event.currentTarget.dataset.nrDelnote) });
            closePanel(); drawer('notes');
          } catch (error) {
            toast(String(error?.message || error));
          }
        }));
      }).catch(error => toast(String(error?.message || error)));
    } else if (kind === 'typography') {
      panelEl.innerHTML = typePanel(prefs, bookLang, locale, esc);
      bindType({ prefs, bookLang, locale, esc, panelEl, save: () => savePrefs(prefs), setSize: scheduleSize, apply: system => applyType(root, prefs, bookLang, system), relayout: () => relayout(), back: backToSettings });
    } else if (kind === 'custom') {
      panelEl.innerHTML = readerCustomSettings(translationMode(), labels, w, esc, showRuby(), allowsBilingual(), !isChineseBook());
      bindRubySwitch();
      const back = panelEl.querySelector('.nr-custom-back');
      glass.mountSettings(back.parentElement, back);
      back.onclick = backToSettings;
      const options = panelEl.querySelectorAll('[data-setting="translationSource"]');
      for (const option of options) {
        option.onclick = () => {
          const mode = option.dataset.value;
          const changed = translationMode() !== mode;
          prefs.translationSource = mode;
          savePrefs(prefs);
          reportedTranslationError = undefined;
          for (const choice of options) choice.setAttribute('aria-pressed', String(choice === option));
          if (!bilingualEnabled()) return;
          if (changed) {
            cancelIdleCallback(localPaintTask);
            withParagraphAnchor(() => { configureTranslationLayout(); return putTranslations(); }, true);
          }
          if (mode === 'edition' && !hasLocalEdition()) toast(labels.noLocalTranslation);
          requestLocalPaint();
          scheduleTranslation();
        };
      }
    } else {
      panelEl.innerHTML = readerSettings(prefs, PAPERS, labels, w, esc);
      bindTypeset();
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'nr-panel-close';
    close.setAttribute('aria-label', w.close);
    close.innerHTML = readerIcon('close');
    close.onclick = () => closePanel();
    panelEl.querySelector('.nr-panel-head').append(close);
    if (!refresh) glass.openPanel(panelEl);
  }

  /* ---------------- 点读 ---------------- */

  function closeLookup() {
    ++lookupRequest;
    stopAudio();
    lookupCard?.remove();
    lookupCard = null;
    sentencePanelPosition = null;
    clearHit();
  }

  function setHoveredWord(word) {
    if (word === hoveredWord) return;
    hoveredWord?.classList.remove('nr-word-hover');
    hoveredWord = word;
    hoveredWord?.classList.add('nr-word-hover');
  }

  const rawParagraph = para => chapter?.paragraphs[Number(para.dataset.i)] || '';

  function clearHit() {
    selection = null;
    selectionLayer.replaceChildren();
    CSS.highlights?.delete('nr-hit');
  }

  function refreshSelection() {
    if (!selection) return;
    const paper = root.getBoundingClientRect();
    const visible = viewport.getBoundingClientRect();
    const panel = stage.getBoundingClientRect();
    const bounds = { left: Math.max(visible.left, panel.left), right: Math.min(visible.right, panel.right),
      top: Math.max(visible.top, panel.top), bottom: Math.min(visible.bottom, panel.bottom) };
    const boxes = selectionBoxes(selection.pieces, bounds, prefs.dir === 'v', prefs.size);
    selectionLayer.replaceChildren(...boxes.map(rect => {
      const box = document.createElement('span');
      box.style.cssText = `left:${rect.left - paper.left}px;top:${rect.top - paper.top}px;width:${rect.right - rect.left}px;height:${rect.bottom - rect.top}px`;
      return box;
    }));
    if (sentencePanelPosition) placePanel(lookupCard, sentencePanelPosition.x, sentencePanelPosition.y, boxes);
  }

  function drawSelection(pieces, text) {
    selection = { pieces, text };
    refreshSelection();
  }

  function highlight(para, start, end) {
    clearHit();
    const ranges = baseRanges(para, start, end);
    if (ranges.length && window.Highlight && CSS.highlights) CSS.highlights.set('nr-hit', new Highlight(...ranges));
  }

  /* 点词时取所在的句子（按 。！？ 切），摘录进句子面板才有意义 */
  function sentenceAround(text, offset) {
    const chars = [...text];
    const at = Math.max(0, Math.min(chars.length - 1, offset));
    let start = at;
    let end = at;
    while (start > 0 && !/[。！？!?]/.test(chars[start - 1])) start--;
    while (end < chars.length && !/[。！？!?]/.test(chars[end])) end++;
    if (end < chars.length) end++;
    while (start < end && /[\s\u3000「」『』（）()]/.test(chars[start])) start++;
    const body = chars.slice(start, end).join('').trim();
    return { text: body, start, end };
  }

  const speechPreviewLimit = 200; // speech_preview 校验 UTF-16 长度
  let speechPlayback = null;
  /* 合成结果按文本缓存：同一个词第二次点立刻出声，不用再等引擎 */
  const clipCache = new Map();

  function stopAudio() {
    speechPlayback?.abort();
    speechPlayback = null;
  }

  async function clipFor(phrase) {
    const hit = clipCache.get(phrase);
    if (hit) return hit;
    const clip = await api('speech_preview', { text: phrase });
    const data = clip?.data || '';
    if (!data) throw Error('NO_AUDIO');
    const url = 'data:audio/wav;base64,' + data;
    if (clipCache.size >= 60) clipCache.clear();
    clipCache.set(phrase, url);
    return url;
  }

  function speechParts(text) {
    let rest = String(text || '').trim();
    if (rest.length <= speechPreviewLimit) return rest ? [rest] : [];
    const parts = [];
    const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const words = new Intl.Segmenter(undefined, { granularity: 'word' });
    while (rest.length > speechPreviewLimit) {
      const limit = graphemes.segment(rest).containing(speechPreviewLimit).index ||
        (/[\uD800-\uDBFF]/.test(rest[speechPreviewLimit - 1]) ? speechPreviewLimit - 1 : speechPreviewLimit);
      const sample = rest.slice(0, limit);
      const sentence = Array.from(sample.matchAll(/(?:[。！？!?…]+|\.(?=\s|$))[」』”’）】）》]*|\n+/g)).at(-1);
      const sentenceEnd = sentence ? sentence.index + sentence[0].length : 0;
      const pause = Array.from(sample.matchAll(/[、，,；;：:\s]+/g)).at(-1);
      const pauseEnd = pause ? pause.index + pause[0].length : 0;
      const wordEnd = words.segment(rest).containing(limit).index;
      const cut = [sentenceEnd, pauseEnd, wordEnd, limit].find(end => end >= limit / 2);
      parts.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trimStart();
    }
    if (rest) parts.push(rest);
    return parts;
  }

  function playSpeechClip(source, signal) {
    const audio = new Audio(source);
    return new Promise((resolve, reject) => {
      const finish = error => {
        audio.removeEventListener('ended', ended);
        audio.removeEventListener('error', failed);
        signal.removeEventListener('abort', cancelled);
        if (error) reject(error);
        else resolve();
      };
      const ended = () => finish();
      const failed = () => finish(Error('AUDIO_PLAYBACK_FAILED'));
      const cancelled = () => { audio.pause(); finish(); };
      audio.addEventListener('ended', ended, { once: true });
      audio.addEventListener('error', failed, { once: true });
      signal.addEventListener('abort', cancelled, { once: true });
      audio.play().catch(finish);
    });
  }

  async function speak(text, button) {
    if (!alive || button?.disabled) return;
    const parts = speechParts(text);
    if (!parts.length) return;
    stopAudio();
    const playback = new AbortController();
    speechPlayback = playback;
    const { signal } = playback;
    const label = button?.textContent;
    if (button) { button.disabled = true; button.textContent = w.generating; }
    try {
      let next = clipFor(parts[0]);
      for (let index = 0; index < parts.length && !signal.aborted; index++) {
        const source = await next;
        if (signal.aborted) break;
        if (button) button.textContent = label;
        const playing = playSpeechClip(source, signal);
        if (index + 1 < parts.length) {
          next = clipFor(parts[index + 1]);
          next.catch(() => {}); // 下一段提前合成，等当前音频结束后播放
        }
        await playing;
      }
    } catch (error) {
      if (!signal.aborted) toast(`${w.speakFailed} · ${String(error?.message || error)}`);
    } finally {
      if (speechPlayback === playback) speechPlayback = null;
      if (button) { button.disabled = false; if (label) button.textContent = label; }
    }
  }

  /* 统一的面板骨架：结构与日报的 .rd-pop 一致，样式直接吃 daily.css */
  /* 面板定位：贴边时自动收回窗口内；内容异步变高后要再调一次 */
  function placePanel(card, x, y, boxes = []) {
    if (!card?.isConnected) return;
    const rr = root.getBoundingClientRect();
    const margin = 12;
    card.style.maxHeight = Math.max(0, rr.height - margin * 2) + 'px';
    const w = card.offsetWidth || 332;
    const h = card.offsetHeight || 200;
    const gap = 14;
    const candidates = [];
    if (boxes.length) {
      const l = Math.min(...boxes.map(box => box.left));
      const r = Math.max(...boxes.map(box => box.right));
      const t = Math.min(...boxes.map(box => box.top));
      const b = Math.max(...boxes.map(box => box.bottom));
      candidates.push([x - w / 2, b + gap], [x - w / 2, t - h - gap],
        [r + gap, y - h / 2], [l - w - gap, y - h / 2]);
    }
    candidates.push([x - w / 2, y + gap]);
    let best;
    for (const [cx, cy] of candidates) {
      const left = Math.min(Math.max(margin, cx - rr.left), Math.max(margin, rr.width - w - margin));
      const top = Math.min(Math.max(margin, cy - rr.top), Math.max(margin, rr.height - h - margin));
      const x0 = rr.left + left, y0 = rr.top + top;
      const overlap = boxes.reduce((area, box) => area +
        Math.max(0, Math.min(x0 + w, box.right) - Math.max(x0, box.left)) *
        Math.max(0, Math.min(y0 + h, box.bottom) - Math.max(y0, box.top)), 0);
      if (!best || overlap < best.overlap) best = { left, top, overlap };
      if (!overlap) break;
    }
    const { left, top } = best;
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';
  }

  function buildPanel({ title, sub, body, actions, x, y }) {
    closeLookup();
    const card = document.createElement('div');
    card.className = 'rd-pop nr-pop rd-pop-in';
    card.innerHTML = `<div class="rd-pop-head"><strong>${esc(title)}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}<button type="button" class="nr-pop-x" data-nr-close aria-label="${esc(w.close)}">×</button></div>
      <div class="nr-pop-body" data-nr-body>${body}</div>
      <div class="rd-pop-actions">${actions.join('')}</div>`;
    root.append(card);
    placePanel(card, x, y);
    card.querySelector('[data-nr-close]').onclick = closeLookup;
    lookupCard = card;
    return card;
  }

  async function saveExcerpt({ offset, sourceEnd, word, text, translation, paraIndex }) {
    const sentence = text ? { text, start: offset, end: sourceEnd } : sentenceAround(chapter.paragraphs[paraIndex] || '', offset);
    if (!sentence.text) throw Error('NOVEL_EXCERPT_EMPTY');
    return api('novel_excerpt_add', {
      id, chapterIdx: chapter.idx,
      paragraph: paraIndex, start: sentence.start, end: sentence.end,
      text: sentence.text, translation: translation || '', word: word || ''
    });
  }

  /* 与「日报」同一套接口：dictionary(moji → local) 取词条，查不到再用 daily_translate 给一句释义 */
  const flatKey = value => String(value || '').replace(/[\s・ー\-]/g, '');
  const defsText = definition => (Array.isArray(definition) ? definition : String(definition || '').split(/\n/))
    .filter(Boolean).join('<br>');

  async function lookupEntries(query, operationId) {
    const q = flatKey(query);
    const fits = entry => {
      const spelling = flatKey(entry?.spelling);
      const reading = flatKey(String(entry?.pron || entry?.reading || '').split(/\s/)[0]);
      return !!spelling && (spelling === q || reading === q
        || ([...spelling].length >= 2 && (q.includes(spelling) || spelling.includes(q)))
        || ([...reading].length >= 2 && (q.includes(reading) || reading.includes(q))));
    };
    const ask = async source => {
      try {
        const list = await api('dictionary', { query, source, operationId, bookId: id });
        return (Array.isArray(list) ? list : []).filter(fits);
      } catch { return []; }
    };
    let items = await ask('moji');
    if (!items.length) items = await ask('local');
    return items;
  }

  async function openWordPanel(hit, x, y) {
    if (!chapter) return;
    const { para, word: token } = hit;
    const index = chapter.idx;
    const paragraph = Number(para.dataset.i);
    const { wordFrom, wordTo, baseStart, baseEnd } = token.dataset;
    let offset = Number(wordFrom), end = Number(wordTo);
    let startUnit = Number(baseStart), endUnit = Number(baseEnd);
    const ranges = currentChapter.words?.[paragraph];
    if (ranges?.length && !token.querySelector('ruby')) {
      const source = rawParagraph(para);
      const click = [...source.slice(0, hit.start)].length;
      const range = ranges.find(([from, to]) => from <= click && click < to);
      if (range) {
        [offset, end] = range;
        const chars = [...source];
        startUnit = chars.slice(0, offset).join('').length;
        endUnit = startUnit + chars.slice(offset, end).join('').length;
      }
    }
    const word = selectedTextWithoutRuby([{ para, start: startUnit, end: endUnit }], currentChapter);
    if (!word) return;
    const actions = [
      `<button type="button" class="dl-btn" data-nr-speak>${esc(w.speak)}</button>`,
      `<button type="button" class="dl-btn" data-nr-dict>${esc(w.openDictionary)}</button>`
    ];
    const card = buildPanel({ title: word, body: `<ul><li class="nr-card-wait">${esc(w.loading)}</li></ul>`,
      actions, x, y });
    highlight(para, startUnit, endUnit);
    const request = lookupRequest;
    const operationId = crypto.randomUUID();
    card.querySelector('[data-nr-speak]').onclick = event => speak(word, event.currentTarget);
    card.querySelector('[data-nr-dict]').onclick = () => lookup?.(word);
    try {
      const data = await api('novel_lookup', { id, index, paragraph, offset, end, operationId }).catch(() => ({}));
      if (!alive || request !== lookupRequest || !card.isConnected) return;
      if (data.reading) {
        const reading = document.createElement('span');
        reading.textContent = data.reading;
        card.querySelector('.rd-pop-head strong').after(reading);
      }
      const remote = await lookupEntries(word, operationId);
      const items = remote.length ? remote : data.entries || [];
      if (!alive || !card.isConnected) return;
      let bodyHtml = '';
      if (items.length) {
        bodyHtml = `<ol class="nr-defs">${items.slice(0, 3).map(entry => `<li><b>${esc(entry.spelling || '')}</b>${entry.pron || entry.reading ? ` <small>${esc(String(entry.pron || entry.reading))}</small>` : ''}<p>${defsText(entry.definition)}</p></li>`).join('')}</ol>`;
      } else {
        let gloss = '';
        try {
          const result = await api('daily_translate', { texts: [word], target: locale === 'en' ? 'en' : 'zh' });
          const list = Array.isArray(result) ? result : result?.texts;
          gloss = String(list?.[0] || '').trim();
        } catch { /* 没译文就只显示词 */ }
        bodyHtml = gloss ? `<p class="nr-card-text">${esc(gloss)}</p>` : `<p class="nr-card-empty">${esc(w.lookupEmpty)}</p>`;
      }
      if (!alive || !card.isConnected) return;
      card.querySelector('[data-nr-body]').innerHTML = bodyHtml;
      placePanel(card, x, y); /* 词条变高后重新贴边 */
      if (items.length && data.saved === null) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'dl-btn';
        more.textContent = w.addWord;
        more.onclick = async () => {
          more.disabled = true;
          try {
            await api('novel_save_word', { id, index, paragraph, offset, end });
            const label = document.createElement('span');
            label.className = 'nr-card-saved';
            label.textContent = w.inWordBook;
            more.replaceWith(label);
            toast(w.wordSaved);
          } catch (error) {
            more.disabled = false;
            toast(String(error?.message || error));
          }
        };
        card.querySelector('.rd-pop-actions').append(more);
      }
    } catch (error) {
      toast(String(error?.message || error));
    }
  }

  function selectedTextWithoutRuby(pieces, prepared) {
    const readings = prepared.data.ruby || prepared.ruby;
    return pieces.map(({ para, start, end }) => {
      const index = Number(para.dataset.i);
      const text = prepared.data.paragraphs[index] || '';
      const spans = readings?.[index]?.filter(([, to, , through]) => through > to);
      if (!spans?.length) return text.slice(start, end);
      const chars = [...text];
      let from = [...text.slice(0, start)].length;
      const to = from + [...text.slice(start, end)].length;
      const parts = [];
      for (const [, baseEnd, , through] of spans) {
        if (through <= from) continue;
        if (baseEnd >= to) break;
        if (baseEnd > from) parts.push(chars.slice(from, baseEnd).join(''));
        from = Math.min(to, through);
      }
      parts.push(chars.slice(from, to).join(''));
      return parts.join('');
    }).join('\n').trim();
  }

  async function openSentencePanel(text, pieces, x, y, savedTranslation = '') {
    if (!text || !chapter) return;
    const prepared = currentChapter;
    const { para, start, end } = pieces[0];
    const paraIndex = Number(para.dataset.i);
    const source = rawParagraph(para);
    const offsetOfRange = [...source.slice(0, start)].length;
    const sourceEnd = [...source.slice(0, end)].length;
    let plainText = selectedTextWithoutRuby(pieces, prepared) || text;
    let translation = savedTranslation;
    const card = buildPanel({
      title: w.sentence,
      sub: '',
      body: `<p class="nr-card-text">${esc(plainText)}</p><p class="nr-card-trans" data-nr-tr>${esc(translation || w.translating)}</p>`,
      actions: [`<button type="button" class="dl-btn" data-nr-speak>${esc(w.speak)}</button>`,
                `<button type="button" class="dl-btn" data-nr-note>${esc(w.addNote)}</button>`],
      x, y
    });
    sentencePanelPosition = { x, y };
    drawSelection(pieces, plainText);
    /* 先绑定：发音/摘录不用等翻译 */
    const cleaned = !prepared.ruby && !prepared.data.ruby && text.includes('（') && prepared.rich
      ? prepared.rich.then(() => {
        plainText = selectedTextWithoutRuby(pieces, prepared) || text;
        if (card.isConnected) {
          card.querySelector('.nr-card-text').textContent = plainText;
          drawSelection(pieces, plainText);
        }
      }).catch(() => {}) : null;
    const tr = card.querySelector('[data-nr-tr]');
    card.querySelector('[data-nr-speak]').onclick = async event => {
      const button = event.currentTarget;
      if (cleaned) await cleaned;
      if (card.isConnected) speak(plainText, button);
    };
    card.querySelector('[data-nr-note]').onclick = async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        if (cleaned) await cleaned;
        await saveExcerpt({ offset: offsetOfRange, sourceEnd, text: plainText, translation, paraIndex });
        button.textContent = w.noteSaved;
        toast(w.noteSaved);
      } catch (error) {
        button.disabled = false;
        toast(String(error?.message || error));
      }
    };
    if (translation) return;
    try {
      if (cleaned) await cleaned;
      if (!card.isConnected) return;
      const result = await api('daily_translate', { texts: [plainText], target: locale === 'en' ? 'en' : 'zh' });
      const list = Array.isArray(result) ? result : result?.texts;
      translation = String(list?.[0] || '').trim();
      if (tr.isConnected) {
        tr.textContent = translation || w.translationEmpty;
        refreshSelection();
      }
    } catch {
      if (tr.isConnected) {
        tr.textContent = w.translationFailed;
        refreshSelection();
      }
    }
  }

  function backToSettings() {
    closePanel(() => { if (!glass.menuOpen) drawer('type'); });
  }

  function closePanel(after) {
    if (!panel) return;
    applySize();
    clearTimeout(queryTimer);
    const version = ++panelVersion;
    panel = '';
    glass.closePanel(panelEl, () => {
      if (version !== panelVersion) return;
      panelEl.replaceChildren();
      delete root.dataset.panel;
      if (alive) after?.();
    });
  }

  function closeMenu() {
    glass.setMenu(false);
  }

  function openMenu() {
    closePanel();
    closeLookup();
    const progress = readingProgress();
    menu.querySelector('[data-reader-progress]').textContent = w.toc + ' · ' + Math.round(progress * 100) + '%';
    glass.setMenu(true);
  }

  let windowRestore;
  function setFullscreen(next, { remember = true, closingReader = false } = {}) {
    if (fullscreen === next) return windowRestore;
    fullscreen = next;
    if (remember) {
      prefs.fullscreen = next;
      savePrefs(prefs);
    }
    if (next) host.classList.add('nr-fullscreen');
    const button = menu.querySelector('[data-reader-action="full"]');
    button.setAttribute('aria-pressed', String(next));
    button.title = next ? labels.unfull : labels.full;
    button.setAttribute('aria-label', button.title);
    button.innerHTML = readerIcon(next ? 'unfull' : 'full');
    async function changeWindow() {
      if (windowAction) {
        try {
          await requestReaderFullscreen(windowAction, next);
          if (fullscreen === next) nativeFullscreen = next;
          if (next || document.fullscreenElement !== host) return;
        } catch { /* Use browser fullscreen when the native action is unavailable. */ }
      }
      if (fullscreen !== next) return;
      if (!next && document.fullscreenElement === host) {
        await document.exitFullscreen().catch(() => {});
        await settleReaderViewport();
      }
      if (next && !host.inert && host.requestFullscreen) await host.requestFullscreen().catch(() => {});
    }

    const change = changeWindow();
    if (next) return change;
    const restore = change.finally(() => {
      if (windowRestore !== restore) return;
      windowRestore = undefined;
      if (fullscreen || closingReader || closing || !alive) return;
      host.classList.remove('nr-fullscreen');
      if (chapter) relayout();
    });
    windowRestore = restore;
    return restore;
  }

  const onFullscreenChange = () => {
    if (fullscreen && !host.inert && !nativeFullscreen && !document.fullscreenElement) setFullscreen(false);
  };
  document.addEventListener('fullscreenchange', onFullscreenChange);

  function bindRubySwitch() {
    const ruby = panelEl.querySelector('[data-reader-ruby]');
    ruby.disabled = isChineseBook();
    ruby.setAttribute('aria-checked', String(showRuby()));
    ruby.onclick = () => {
      if (isChineseBook()) return;
      const enabled = !showRuby();
      prefs.ruby = enabled ? 'on' : 'off';
      ruby.setAttribute('aria-checked', String(enabled));
      const apply = () => {
        root.dataset.ruby = prefs.ruby;
        if (!enabled && root.hasAttribute('data-ruby-pending')) finishReadingPage();
        return true;
      };
      if (chapter && currentChapter.data.ruby?.some(spans => spans.length)) withParagraphAnchor(apply);
      else apply();
      scheduleRuby();
      savePrefs(prefs);
      if (enabled && currentChapter) {
        currentChapter.rubyUnavailable = false;
        requestRuby(currentChapter);
      }
    };
  }

  function applySize() {
    if (!sizeTimer) return;
    clearTimeout(sizeTimer);
    sizeTimer = undefined;
    const size = prefs.size + 'px';
    if (!exiting && root.style.getPropertyValue('--nr-size') !== size) {
      const anchor = offsetOfPage();
      root.style.setProperty('--nr-size', size);
      relayout(anchor);
    }
    savePrefs(prefs);
  }

  function scheduleSize(value) {
    const size = fontSize(value);
    if (size === prefs.size) return;
    prefs.size = size;
    clearTimeout(sizeTimer);
    sizeTimer = setTimeout(applySize, 120);
  }

  function bindTypeset() {
    const slider = panelEl.querySelector('[data-reader-size]');
    const output = panelEl.querySelector('output');
    const steps = [...panelEl.querySelectorAll('[data-font-step]')];
    function syncSizeControls() {
      syncReaderRange(slider, prefs.size);
      output.value = prefs.size + 'px';
      for (const button of steps) {
        const next = prefs.size + Number(button.dataset.fontStep);
        button.disabled = next < Number(slider.min) || next > Number(slider.max);
      }
    }
    slider.oninput = () => {
      scheduleSize(slider.valueAsNumber);
      syncSizeControls();
    };
    for (const button of steps) button.onclick = () => {
      scheduleSize(prefs.size + Number(button.dataset.fontStep));
      syncSizeControls();
    };
    syncSizeControls();
    const pops = [...panelEl.querySelectorAll('.nr-setting-pop')];
    for (const pop of pops) {
      pop.addEventListener('toggle', () => {
        if (pop.open) for (const other of pops) if (other !== pop) other.open = false;
      });
    }
    for (const button of panelEl.querySelectorAll('[data-setting]')) {
      button.onclick = () => {
        const { setting, value } = button.dataset;
        if (setting === 'custom') { drawer('custom'); return; }
        if (setting === 'typography') { drawer('typography'); return; }
        applySize();
        const changesMetrics = (setting === 'turn' && prefs.dir !== (value === 'scroll' ? 's' : 'h')) ||
          setting === 'spread' || (setting === 'paper' && (prefs.paper === 'bold') !== (value === 'bold'));
        const anchor = changesMetrics ? offsetOfPage() : 0;
        if (setting === 'paper' || setting === 'turn') stopReaderTurn(root);
        prefs[setting] = value;
        if (setting === 'turn') prefs.dir = value === 'scroll' ? 's' : 'h';
        for (const option of panelEl.querySelectorAll(`[data-setting="${setting}"]`)) {
          option.setAttribute('aria-pressed', String(option === button));
        }
        button.closest('details')?.removeAttribute('open');
        panelEl.querySelector('.nr-layout-choice').hidden = prefs.dir !== 'h';
        applyPrefs();
        if (changesMetrics) relayout(anchor);
      };
    }
  }

  /* 改字号 / 换方向后保持当前段落不丢 */
  function relayout(anchor = offsetOfPage()) {
    if (!chapter || exiting) return;
    layout();
    if (prefs.dir !== 'h') scrollToOffset(anchor);
    else goTo(pageOfOffset(anchor), { silent: true });
    refreshSelection();
    queueProgress();
  }

  async function addMark() {
    if (!chapter) return;
    try {
      await api('novel_bookmark_add', { id, chapterIdx: chapter.idx, charOffset: offsetOfPage() });
      bookmarks = await api('novel_bookmarks', { id });
      closePanel(); panel = ''; drawer('marks');
      toast(w.markAdded);
    } catch (error) {
      toast(String(error?.message || error));
    }
  }

  /* ---------------- 事件 ---------------- */

  readerUI.addEventListener('click', event => {
    const action = event.target.closest('[data-reader-action]')?.dataset.readerAction;
    if (!action) return;
    if (action === 'exit') {
      exit();
    } else if (action === 'menu') {
      if (!glass.menuOpen) openMenu();
      else closeMenu();
    } else if (action === 'full') {
      closeMenu();
      setFullscreen(!fullscreen);
    } else if (action === 'language') {
      if (!allowsBilingual()) return;
      const splitHistory = readingHistory && isJapaneseBook();
      if (splitHistory) void readingHistory.finish(captureProgress());
      withParagraphAnchor(() => {
        prefs.bilingual = !prefs.bilingual;
        applyPrefs();
        configureTranslationLayout();
        putTranslations();
      }, true);
      if (splitHistory) beginReadingHistory();
      cancelIdleCallback(localPaintTask);
      requestLocalPaint();
      scheduleTranslation();
      if (bilingualEnabled() && localMode() && !hasLocalEdition()) toast(labels.noLocalTranslation);
      closeMenu();
    } else drawer(action);
  });

  /* 滚轮翻页：只在这里翻页，左右两侧不再有热区，边缘文字也能正常点 */
  let wheelGestureAt = -Infinity;
  let wheelGestureDelta = 0;
  let wheelGestureTurned = false;
  stage.addEventListener('wheel', event => {
    if (panel || !chapter || event.ctrlKey || event.defaultPrevented) return;
    const translation = event.target.closest?.('.nr-paragraph-translation');
    if (translation && root.hasAttribute('data-fixed-translations')) {
      const delta = event.deltaY;
      if (prefs.dir === 'v' && translation.scrollWidth > translation.clientWidth) {
        const position = -translation.scrollLeft;
        if ((delta > 0 && position < translation.scrollWidth - translation.clientWidth - 1) || (delta < 0 && position > 0)) {
          event.preventDefault();
          translation.scrollLeft -= delta;
          return;
        }
      } else if ((delta > 0 && translation.scrollTop + translation.clientHeight < translation.scrollHeight - 1) ||
        (delta < 0 && translation.scrollTop > 0)) return;
    }
    if (prefs.dir === 's') {
      const atBottom = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2;
      if ((event.deltaY > 0 && atBottom) || (event.deltaY < 0 && stage.scrollTop <= 1)) {
        stepPage(event.deltaY > 0);
      }
      return;
    }
    event.preventDefault();
    if (prefs.dir === 'v' && ((event.deltaY > 0 && page < pages - 1) || (event.deltaY < 0 && page > 0))) {
      viewport.scrollLeft -= event.deltaY;
      return;
    }
    const delta = event.deltaY || event.deltaX;
    if (!delta) return;
    // Discrete notches are independent, even in a burst. Smooth input includes inertial events.
    const now = performance.now();
    if (now - wheelGestureAt > 90 || Math.sign(wheelGestureDelta) !== Math.sign(delta)) {
      wheelGestureDelta = 0;
      wheelGestureTurned = false;
    }
    if (event.deltaMode !== 0 || (!wheelGestureDelta && Math.abs(delta) >= 38)) {
      stepPage(delta > 0);
      return;
    }
    wheelGestureAt = now;
    wheelGestureDelta += delta;
    if (!wheelGestureTurned && Math.abs(wheelGestureDelta) >= 36) {
      wheelGestureTurned = true;
      stepPage(wheelGestureDelta > 0);
    }
  }, { passive: false });

  let hoverRaf = 0;
  const textEvents = new AbortController();
  motionPreference.addEventListener('change', () => {
    if (reducedMotion()) stopReaderTurn(root);
  }, { signal: textEvents.signal });
  const selectionHit = (x, y) => baseTextHit(body, x, y);
  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    if (glass.menuOpen) { closeMenu(); return; }
    if (panel) { closePanel(); return; }
    if (isChineseBook() || event.target.closest?.('.nr-paragraph-translation')) return;
    event.preventDefault();
    const hit = selectionHit(event.clientX, event.clientY);
    closeLookup();
    if (hit) drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, first: hit, last: hit, moved: false };
  });
  stage.addEventListener('click', event => {
    if (event.pointerType !== 'touch' || !getSelection()?.isCollapsed) return;
    if (glass.menuOpen) { closeMenu(); return; }
    if (panel) { closePanel(); return; }
    if (isChineseBook()) return;
    const hit = selectionHit(event.clientX, event.clientY);
    if (hit?.word) openWordPanel(hit, event.clientX, event.clientY);
    else closeLookup();
  });

  function moveSelection(event) {
    if (!drag || event.pointerId !== drag.pointer) return;
    drag.moved ||= Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 4;
    if (!drag.moved) return;
    const hit = selectionHit(event.clientX, event.clientY);
    if (hit) drag.last = hit;
    const pieces = passageBetween(paras, drag.first, drag.last, rawParagraph);
    drawSelection(pieces, selectedTextWithoutRuby(pieces, currentChapter));
    setHoveredWord(null);
  }

  document.addEventListener('pointermove', moveSelection, { signal: textEvents.signal });
  document.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    moveSelection(event);
    const { first, moved } = drag;
    drag = null;
    if (moved) {
      if (!selection?.text.trim() || selection.text.length > 1000) { clearHit(); return; }
      const { pieces, text } = selection;
      openSentencePanel(text, pieces, event.clientX, event.clientY);
      return;
    }
    const end = selectionHit(event.clientX, event.clientY);
    if (end?.word && end.word === first.word) openWordPanel(end, event.clientX, event.clientY);
  }, { signal: textEvents.signal });
  document.addEventListener('pointercancel', event => {
    if (drag?.pointer !== event.pointerId) return;
    drag = null;
    clearHit();
  }, { signal: textEvents.signal });
  document.addEventListener('copy', event => {
    if (host.inert || !selection?.text || !getSelection()?.isCollapsed || !event.clipboardData) return;
    event.clipboardData.setData('text/plain', selection.text);
    event.preventDefault();
  }, { signal: textEvents.signal });

  stage.addEventListener('pointermove', event => {
    if (isChineseBook() || drag || panel || glass.menuOpen || event.pointerType === 'touch') return;
    cancelAnimationFrame(hoverRaf);
    hoverRaf = requestAnimationFrame(() => {
      if (alive) setHoveredWord(selectionHit(event.clientX, event.clientY)?.word || null);
    });
  });
  stage.addEventListener('pointerleave', () => { cancelAnimationFrame(hoverRaf); setHoveredWord(null); });
  stage.addEventListener('scroll', () => {
    setHoveredWord(null);
    scheduleRuby();
    refreshSelection();
  }, { passive: true });
  stage.addEventListener('scroll', () => {
    if (exiting || prefs.dir !== 's') return;
    lastTurnAt = performance.now();
    const max = Math.max(1, stage.scrollHeight - stage.clientHeight);
    const next = Math.round((stage.scrollTop / max) * (pages - 1));
    if (next !== page) { page = next; queueProgress(); }
    scheduleTranslation();
  }, { passive: true });
  viewport.addEventListener('scroll', () => {
    if (exiting || prefs.dir !== 'v') return;
    lastTurnAt = performance.now();
    page = Math.max(0, Math.min(pages - 1, Math.round(Math.abs(viewport.scrollLeft) / Math.max(1, stride))));
    queueProgress();
    scheduleRuby();
    scheduleTranslation();
    refreshSelection();
  }, { passive: true });

  function onKey(event) {
    if (!alive || exiting || host.inert || event.defaultPrevented || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (event.repeat) return;
      if (lookupCard) { closeLookup(); return; }
      if (panel) closePanel();
      else if (glass.menuOpen) closeMenu();
      else if (fullscreen) setFullscreen(false);
      else exit();
      return;
    }
    if (event.target.closest?.('input,textarea,select,[contenteditable],.nr-paragraph-translation')) return;
    if (!event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && Object.hasOwn(DRAWER_KEYS, event.key)) {
      event.preventDefault();
      if (!event.repeat && booted) drawer(DRAWER_KEYS[event.key]);
      return;
    }
    if (panel || glass.menuOpen || event.ctrlKey || event.altKey || event.metaKey) return;
    const nextKeys = ['ArrowRight', 'ArrowDown', 'PageDown', ' '];
    const prevKeys = ['ArrowLeft', 'ArrowUp', 'PageUp'];
    if (nextKeys.includes(event.key) || prevKeys.includes(event.key)) {
      event.preventDefault();
      if (!event.repeat) stepPage(nextKeys.includes(event.key));
    }
    else if (event.key === 'Home') { event.preventDefault(); goTo(0); }
    else if (event.key === 'End') { event.preventDefault(); goTo(pages - 1); }
  }
  addEventListener('keydown', onKey);
  host.addEventListener('reader-visibilitychange', () => {
    resetReadingView();
    if (!host.inert) { scheduleRuby(); return; }
    drag = null;
    stopAudio();
    flushEvent();
  }, { signal: textEvents.signal });

  let resizeTimer = null;
  const onResize = () => {
    clearTimeout(resizeTimer);
    if (windowRestore || closing) return;
    resizeTimer = setTimeout(() => { if (alive && chapter && !windowRestore && !closing) relayout(); }, 220);
  };
  addEventListener('resize', onResize);

  let closing;
  let exitProgress;
  function exit(animate = true) {
    if (animate === false) return finishExit();
    if (exiting || !alive) return closing;
    exiting = true;
    exitProgress = captureProgress();
    beginExit?.();
    const restore = setFullscreen(false, { remember: false, closingReader: true });
    const fade = () => {
      if (!alive) return;
      const transition = beforeExit?.();
      return transition ? transition.then(finishExit, finishExit) : finishExit();
    };
    if (!restore) {
      closing = fade();
      return closing;
    }
    closing = restore.then(fade, fade);
    return closing;
  }

  function finishExit() {
    if (!alive) return;
    exiting = true;
    exitProgress ??= captureProgress();
    ++panelVersion;
    glass.destroy();
    applySize();
    alive = false;
    removeEntryProgress?.();
    stopAudio();
    clearTimeout(saveTimer);
    clearTimeout(queryTimer);
    clearTimeout(translateTimer);
    cancelIdleCallback(localPaintTask);
    clearTimeout(resizeTimer);
    cancelIdleCallback(prefetchTask);
    cancelAnimationFrame(rubyFrame);
    cancelAnimationFrame(figureFrame);
    figureObserver?.disconnect();
    stopPictureWorker();
    for (const record of pictureQueue) record.resolve(null);
    pictureQueue.length = 0;
    for (const record of pictures.values()) record.result?.bitmap?.close();
    pictures.clear();
    attachedPictures.clear();
    chapterCache.clear();
    clearInterval(flushTimer);
    clearInterval(tickTimer);
    removeEventListener('keydown', onKey);
    removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    themeObserver.disconnect();
    textEvents.abort();
    cancelAnimationFrame(hoverRaf);
    stopReaderTurn(root);
    clearHit();
    if (fullscreen) void setFullscreen(false, { remember: false, closingReader: true });
    host.classList.remove('nr-fullscreen');
    void readingHistory?.finish(exitProgress);
    const progressSaved = exitProgress && api('novel_progress_save', exitProgress).catch(() => {});
    onExit?.(progressSaved);
  }

  const windowReady = prefs.fullscreen === true
    ? setFullscreen(true, { remember: false }).then(settleReaderViewport)
    : undefined;
  await boot(windowReady);
  if (!alive) return;
  if (!booted && !exiting) { finishExit(); return; }
  return { exit, reload: () => {
    chapterCache.clear();
    return loadChapter(chapter?.idx || 0, 0);
  } };
}
