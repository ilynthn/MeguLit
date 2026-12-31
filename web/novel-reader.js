// SPDX-License-Identifier: GPL-3.0-or-later
import {keptText} from './anki-queue.js';
import { applyType, bindType, cleanType, typePanel, typeStyle, typeDefaults } from './novel-reader-type.js';
import { pageTurns, readerIcon, readerLabels, readerMenu, lookupTools, bindReaderLookupSettings, readerSettings, readerCustomSettings, translationModes, showReadingProgress, syncReaderRange, requestReaderFullscreen, settleReaderViewport, createNovelHistory, historySentences, createPassageSampler, createReadingClock } from './novel-reader-controls.js';
import { createReaderCurl, stopReaderTurn, turnReaderPage } from './novel-reader-turn.js';
import { bindReaderGlass } from './novel-reader-glass.js';
import { baseNodes, baseRanges, baseTextHit, passageBetween, selectionBoxes } from './novel-reader-selection.js';
import { lookupHost, sentenceAt } from './lookup-host.js';
import { TRANSLATION_SETTINGS_SAVED, apiRefusal, chooseSource, humanAligned, sourceText } from './novel-translation-source.js';
import { bookRef, openBookArchive } from './book-archive.js';
import { readerPairPrefs, counterpartFor, pairOptions, pairName, choosePair, editionLanguage, languageFamily, chineseScript, scriptConverter } from './novel-language-pair.js';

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
/* 版心（Van de Graaf 的屏幕版，单位 16）：上 48、下 96、外 64；双页时两页各留内边 32，中缝 64。
   每栏最多约 36 个字，窗口再宽，多出来的宽度加到外边，不拉长一行。窗口矮时上下按比例收，下边始终是上边的两倍 */
const GAP = 64;
const MARGIN = { top: 48, bottom: 96, outer: 64 };
const MAX_LINE_EM = 36;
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
    const prefs = readerPairPrefs({ ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) });
    delete prefs.chrome;
    prefs.size = fontSize(prefs.size);
    prefs.type = cleanType(prefs.type);
    if (prefs.translationSource === 'local') prefs.translationSource = 'edition';
    if (prefs.translationSource === 'software') prefs.translationSource = 'api';
    if (prefs.dir === 's' || (prefs.dir !== 'v' && prefs.turn === 'scroll')) { prefs.dir = 's'; prefs.turn = 'scroll'; }
    else if (!pageTurns.includes(prefs.turn)) prefs.turn = DEFAULTS.turn;
    return prefs;
  } catch {
    return readerPairPrefs({ ...DEFAULTS });
  }
}
function savePrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* 隐私模式 */ }
}

/* 按语言下载配成双语后直接开读：记下这次选的语言对并打开对照，和在阅读菜单里选的一样 */
export function rememberPair(main, counterpart) {
  savePrefs(choosePair(loadPrefs(), main, counterpart));
}

/* 「没有汉化也没配翻译 API」的提示：阅读页底部居中一条毛玻璃胶囊，不挡正文（选来源见 web/novel-translation-source.js） */
function sourceNoticeStyle() {
  if (document.querySelector('style[data-nr-source-notice-style]')) return;
  const style = document.createElement('style');
  style.dataset.nrSourceNoticeStyle = '';
  style.textContent = `.nr-source-notice{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);z-index:6;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 14px;
  width:max-content;max-width:min(640px,calc(100% - 32px));padding:10px 12px 10px 18px;border-radius:22px;border:1px solid color-mix(in srgb,var(--nr-ink,#2e2823) 16%,transparent);
  background:color-mix(in srgb,var(--nr-paper,#f6efdf) 78%,transparent);-webkit-backdrop-filter:blur(18px) saturate(1.4);backdrop-filter:blur(18px) saturate(1.4);
  color:var(--nr-ink,#2e2823);box-shadow:0 10px 30px rgb(0 0 0 / .16);font-size:13px;line-height:1.6;pointer-events:auto}
.nr-source-notice[hidden]{display:none}.nr-source-notice p{margin:0;flex:1 1 260px}.nr-source-notice div{display:flex;gap:6px}
.nr-source-notice button{padding:5px 14px;border-radius:999px;border:1px solid color-mix(in srgb,var(--nr-ink,#2e2823) 22%,transparent);background:color-mix(in srgb,var(--nr-ink,#2e2823) 6%,transparent);color:inherit;font:inherit;font-size:12.5px;cursor:pointer}
.nr-source-notice button:hover{background:color-mix(in srgb,var(--nr-ink,#2e2823) 12%,transparent)}
.nr-retry{display:inline-flex;align-items:center;gap:.45em;padding:.1em .7em;border:0;border-radius:99px;background:color-mix(in srgb,var(--nr-ink,#2e2823) 6%,transparent);color:inherit;opacity:.62;font:inherit;font-size:.72em;cursor:pointer}
.nr-retry::before{content:'';inline-size:.5em;block-size:.5em;border-radius:50%;background:#d08a3a}.nr-retry:hover{opacity:.9}
.nr-gap{display:inline-flex;align-items:center;gap:.4em;min-block-size:1.2em;padding:0 .3em;border:0;background:none;color:inherit;font:inherit;font-size:.72em;opacity:.38;cursor:pointer;vertical-align:middle}
.nr-gap::before{content:'';inline-size:.42em;block-size:.42em;border-radius:50%;background:currentColor}
.nr-gap span{display:none}.nr-gap:hover,.nr-gap:focus-visible{opacity:.8}.nr-gap:hover span,.nr-gap:focus-visible span{display:inline}
.nr-gap-note{display:block;margin-block-end:.4em;font-size:.72em;opacity:.55}`;
  document.head.append(style);
}

export async function openReader(host, ctx) {
  const { api, esc, toast, w, id, locale = 'zh', lookup, windowAction, chapterIdx = 0, charOffset = 0, startPage, beginExit, beforeExit, onExit, openSettings, switchEdition } = ctx;
  const prefs = loadPrefs();
  // 仅本次从配对结果打开时启用对照，保留其他书的阅读偏好
  let pairedSource = ctx.pairedSource;
  let pairedView = !!pairedSource;
  const preferredSource = () => pairedSource || (Object.hasOwn(translationModes, prefs.translationSource) ? prefs.translationSource : 'auto');
  typeStyle();
  const sourceWords = sourceText[locale] || sourceText.zh;
  const labels = { ...(readerLabels[locale] || readerLabels.zh), trGoogle: sourceWords.trGoogle, trApi: sourceWords.trApi };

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
  let readerCurl;
  let bookmarks = [];
  let bookLang = '';
  let segmenter;
  let lookupOpen = false;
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
  /* 自动选来源时：服务端说没配翻译 API 之前先按配了算（novel_translate 回 NOVEL_TRANSLATION_API_NOT_CONFIGURED 再改） */
  let apiConfigured = true;
  /* 翻译 API 拒绝了请求（密钥无效 / 余额不足，apiRefusal）：'key' | 'balance'。和没配一样不再自动送 API，提示写清原因 */
  let apiRefused = '';
  let noticeDismissed = '';
  let screenState, screenPoll, screenOffer, checking, screenJob = {}, screenVersion = 0;
  const screenPromptKey = 'megulit-novel-minilm-offered-v1';

  host.innerHTML = `
    <div class="novel-reader" data-dir="${esc(prefs.dir)}" data-paper="${esc(prefs.paper)}">
      <div class="nr-reading-spread">
        <div class="nr-stage" data-nr-stage>
          <div class="nr-viewport" data-nr-viewport><div class="nr-body" data-nr-body></div></div>
        </div>
      </div>
      <div class="nr-auto-ruby" aria-hidden="true"></div>
      <div class="nr-hover-layer" aria-hidden="true"></div>
      <div class="nr-selection-layer" aria-hidden="true"></div>
      <div class="nr-reader-ui">
        <aside class="nr-panel" data-nr-panel hidden></aside>
        ${readerMenu(labels, w, esc, undefined, lookupTools(locale, esc) + '<div class="nr-menu-pairs" data-nr-pairs hidden></div><div class="nr-menu-script" data-nr-script-box hidden></div>')}
        <div class="nr-source-notice" data-nr-source-notice role="status" hidden></div>
      </div>
    </div>`;
  sourceNoticeStyle();

  const root = host.querySelector('.novel-reader');
  const stage = host.querySelector('[data-nr-stage]');
  const body = host.querySelector('[data-nr-body]');
  const viewport = host.querySelector('[data-nr-viewport]');
  const panelEl = host.querySelector('[data-nr-panel]');
  const menu = host.querySelector('[data-reader-menu]');
  const readerUI = host.querySelector('.nr-reader-ui');
  const glass = bindReaderGlass(readerUI, locale);
  bindReaderLookupSettings(readerUI, { open: key => lookupHost.settings(key).catch(error => toast(String(error?.message || error))), closeMenu: () => closeMenu() });
  const hoverLayer = root.querySelector('.nr-hover-layer');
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
    readerCurl?.place();
  }

  function syncChrome() {
    root.dataset.uiTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    const language = menu.querySelector('[data-reader-action="language"]');
    language.disabled = !allowsBilingual();
    language.setAttribute('aria-pressed', String(bilingualEnabled()));
    language.title = bilingualEnabled() ? labels.singleLang : labels.dualLang;
    language.setAttribute('aria-label', language.title);
    paintPairs();
  }

  /* ---------------- 排版 ---------------- */

  function layout(fragment) {
    resetHover();
    scheduleRuby();
    const vertical = prefs.dir === 'v';
    const mode = prefs.dir === 's' ? 'scroll' : prefs.dir === 'v' ? 'vscroll' : 'paged';
    root.dataset.mode = mode;
    readerCurl?.finish();
    stopReaderTurn(root);
    readerCurl?.place();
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
      /* 右边让出退出和菜单两个按钮的位置 */
      stage.style.padding = '28px 88px 28px 48px';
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
      /* 一屏翻过去留一列重叠：压在边上只露半个字的那一列，下一屏是完整的 */
      stride = Math.max(1, W - Math.ceil((parseFloat(getComputedStyle(body).lineHeight) || 0) * 1.5));
      pages = 1 + Math.ceil(Math.max(0, body.scrollWidth - W - 1) / stride);
      delete root.dataset.spread;
      observeFigures(viewport);
      return;
    }
    /* 单页：一栏；双页：两栏并排，中缝 GAP。auto：去掉外边后够宽就双页，窄窗自动回到单页 */
    const outer = Math.min(MARGIN.outer, Math.max(16, Math.round(stageW * .05)));
    const room = stageW - 2 * outer;
    const perPage = prefs.spread === 'auto' ? (room >= 1000 ? 2 : 1) : prefs.spread === 'double' ? 2 : 1;
    const column = Math.floor(Math.min(MAX_LINE_EM * prefs.size, (room - GAP * (perPage - 1)) / perPage));
    const padX = Math.max(outer, Math.floor((stageW - column * perPage - GAP * (perPage - 1)) / 2));
    const top = Math.min(MARGIN.top, Math.round(stage.clientHeight * .06 / 4) * 4);
    stage.style.padding = `${top}px ${padX}px ${Math.min(MARGIN.bottom, top * 2)}px`;
    const W = viewport.clientWidth;
    const H = viewport.clientHeight;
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
    readerCurl?.place();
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

  function goTo(next, { silent = false, keepCurl = false } = {}) {
    if (!pages) return;
    /* 卷着的纸先落定（拖了没翻过去的会先换回原来那一页），再从现在这一页算；卷页自己换页时不打断它 */
    if (!keepCurl) readerCurl?.finish();
    const previousPage = page;
    page = Math.max(0, Math.min(pages - 1, next | 0));
    if (previousPage === page && !silent) return;
    if (previousPage !== page) { historyPage = undefined; sampler.reset(); }
    if (!silent) {
      lastTurnAt = performance.now();
      drag = null;
      closeLookup();
      resetHover();
    }
    if (prefs.dir === 's') {
      // 滚动模式：页码按滚动比例折算
      const max = Math.max(1, stage.scrollHeight - stage.clientHeight);
      stage.scrollTop = (page / Math.max(1, pages - 1)) * max;
    } else if (prefs.dir === 'v') {
      /* 竖排：横向滚动容器，RTL 下 scrollLeft 为负值往左走 */
      viewport.scrollLeft = -page * stride;
    } else {
      const animate = !silent && !keepCurl && previousPage !== page && !reducedMotion();
      /* 卷页：书页换成新页之前拍下旧页 */
      const curlStart = animate && prefs.turn === 'curl' ? readerCurl.prepare(page > previousPage ? 1 : -1, previousPage) : null;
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
        revealReadingPage(animate ? curlStart || (() => turnReaderPage(root, stage, prefs.turn, forward, outgoing, shift)) : undefined);
      }
      scheduleFigures(page >= previousPage ? 1 : -1);
    }
    if (!silent) queueProgress();
    if (silent || prefs.dir !== 'h') scheduleRuby();
    scheduleTranslation();
  }

  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const reducedMotion = () => motionPreference.matches;

  /* 卷页（翻页方式选「卷页」、横排分页时）：novel-reader-turn.js 的 createReaderCurl，几何和画法和网文书本视图共用 novel-page-curl.js */
  const curlEvents = new AbortController();
  readerCurl = createReaderCurl({
    root, stage, signal: curlEvents.signal,
    view() {
      const on = prefs.turn === 'curl' && prefs.dir === 'h' && root.dataset.mode === 'paged' && Boolean(chapter);
      const motion = on && !reducedMotion();
      return { on, motion, enabled: motion && !panel && !glass.menuOpen && !turningChapter, page, pages, spread: root.dataset.spread === 'double' };
    },
    snapshot: pageSnapshot,
    move: target => goTo(target, { keepCurl: true }),
    step: forward => stepPage(forward),
  });

  /* 一页的快照（卷页用）：照着书页上现在的排版，把第 index 页里 region（相对整个书页）那一块另外画一份。
     只复制这一页上的段落：从跨进这一页的那一段开始，它前面空出来的高度用一块空白顶住，分栏和断行就和书页上一样，
     不用把整章再排一遍。withRuby：书页上现在画着的注音就是这一页的，一起复制。图是 canvas 的照着画一遍。 */
  function pageSnapshot(index, region, withRuby) {
    const frame = document.createElement('div');
    frame.className = 'nr-curl-page';
    frame.style.width = region.width + 'px';
    frame.style.height = region.height + 'px';
    const sheet = document.createElement('div');
    sheet.className = 'nr-curl-sheet';
    sheet.style.cssText = `left:${-region.left}px;top:${-region.top}px;width:${stage.offsetWidth}px;height:${stage.offsetHeight}px`;
    const port = document.createElement('div');
    port.className = 'nr-viewport';
    port.style.cssText = `position:absolute;left:${viewport.offsetLeft}px;top:${viewport.offsetTop}px;width:${viewport.clientWidth}px;height:${viewport.clientHeight}px`;
    const copy = document.createElement('div');
    copy.className = 'nr-body';
    copy.style.cssText = body.style.cssText;
    const perPage = root.dataset.spread === 'double' ? 2 : 1;
    const pitch = (viewport.clientWidth - GAP * (perPage - 1)) / perPage + GAP;
    const boundary = pageBoundary(index);
    const start = boundary === 0 ? body.firstElementChild : paras[boundary - 1];
    const end = paras[pageBoundary(index + 1)] || null;
    /* 只有插图没有段落的一话：这一页上就是它那几张图 */
    const originals = paras.length ? [] : [...(figuresByPage.get(index) || [])];
    if (paras.length) for (let node = start; node && node !== end; node = node.nextElementSibling) originals.push(node);
    const lead = originals.find(node => node.getClientRects().length);
    let column = index * perPage;
    if (lead) {
      const origin = body.getBoundingClientRect(), rect = lead.getClientRects()[0];
      column = Math.round((rect.left - origin.left) / pitch);
      const offset = rect.top - origin.top;
      if (offset > .5) {
        const spacer = document.createElement('div');
        spacer.style.height = offset + 'px';
        copy.append(spacer);
      }
    }
    for (const node of originals) {
      const clone = node.cloneNode(true);
      if (node === lead) clone.style.marginTop = '0px';
      copy.append(clone);
      const canvases = node.querySelectorAll('canvas');
      if (canvases.length) clone.querySelectorAll('canvas').forEach((canvas, i) => canvas.getContext('2d')?.drawImage(canvases[i], 0, 0));
    }
    copy.style.transform = `translateX(${-(index * perPage - column) * pitch}px)`;
    port.append(copy);
    sheet.append(port);
    if (withRuby && rubyLayer.firstChild) {
      const readings = rubyLayer.cloneNode(true);
      readings.className = 'nr-curl-ruby';
      sheet.append(readings);
    }
    frame.append(sheet);
    return frame;
  }

  function stepPage(forward) {
    if (!chapter) return;
    readerCurl.finish();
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
    resetHover();
    /* 换话也卷页：新一话排进来会把书页整个换掉，先拍下旧页 */
    const curlStart = prefs.turn === 'curl' && prefs.dir === 'h' && root.dataset.mode === 'paged' && !reducedMotion()
      ? readerCurl.prepare(forward ? 1 : -1, page) : null;
    void loadChapter(index, 0, undefined, { turn: true, forward, curlStart }).then(advanced => {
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
    viewport.scrollLeft -= right - el.getBoundingClientRect().right;
    page = verticalPage();
    scheduleTranslation();
  }

  const verticalEnd = () => Math.abs(viewport.scrollLeft) >= viewport.scrollWidth - viewport.clientWidth - 2;
  const verticalPage = () => verticalEnd() ? pages - 1 : Math.max(0, Math.min(pages - 1, Math.round(Math.abs(viewport.scrollLeft) / Math.max(1, stride))));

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

  /* 只排正文和书中自带的注音。整章逐词包 span 会让开书、切换注音可见性时的样式计算随词数增长。 */
  function paragraphHtml(text, spans, allowRuby) {
    if (!Array.isArray(spans) || !spans.length) return esc(text);
    const characters = [...text];
    const parts = [];
    let point = 0;
    for (const [a, b, reading, through = b] of spans) {
      if (a < point || through > characters.length || a >= b || !reading) continue;
      const base = esc(characters.slice(a, b).join(''));
      parts.push(esc(characters.slice(point, a).join('')),
        allowRuby ? `<ruby>${base}<rt>${esc(reading)}</rt></ruby>` : base);
      // Hidden inline readings keep legacy offsets for the text hit and selection code.
      if (through > b) parts.push(`<span hidden>${esc(characters.slice(b, through).join(''))}</span>`);
      point = through;
    }
    parts.push(esc(characters.slice(point).join('')));
    return parts.join('');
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
    if (figure.firstChild) {
      attachedPictures.add(figure);
      resetHover();
    }
  }

  function observeFigures(container) {
    figureObserver = new IntersectionObserver(entries => {
      if (exiting) return;
      for (const entry of entries) {
        if (entry.isIntersecting) void fillFigure(entry.target, currentChapter, true);
        else if (!entry.target.dataset.loading && entry.target.firstChild) {
          entry.target.replaceChildren();
          attachedPictures.delete(entry.target);
          resetHover();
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
        resetHover();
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
        const paragraph = `<p data-off="${offset}" data-i="${index}">${original}</p>`;
        const translation = `<div class="nr-paragraph-translation" data-nr-translation="${index}" style="--nr-translation-length:${translationLength}" hidden></div>`;
        /* 对照放前面：横排在原文上方，竖排在原文右边 */
        pieces.push(...(prefs.counterpartFirst ? [translation, paragraph] : [paragraph, translation]));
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
      await loadScript();
      if (converts(mainLanguage())) data = { ...data, title: shown(data.title || '', mainLanguage()), paragraphs: data.paragraphs.map(text => shown(text, mainLanguage())) };
      const plainText = isChineseBook() || isUnlabelledChineseChapter(data);
      const { annotations } = data;
      const prepared = { data, plainText, script: scriptConvert ? prefs.script : '', markup: null, rich: null, aligned: null, local: null,
        ruby: annotations?.paragraphs, words: annotations?.words, allRuby: Boolean(annotations) };
      if (bilingualEnabled() && hasLocalEdition() && sourceChoice(prepared).source === 'edition') void loadLocal(prepared);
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
        if (prepared && alive && !exiting && chapter?.idx === index && direction > 0) prefetchTranslation(prepared);
        const images = prepared?.data.images || [];
        const edge = direction > 0 ? images.slice(0, 2) : images.slice(-2).reverse();
        if (alive && !exiting && chapter?.idx === index) {
          for (const figure of edge) void readFigure(figure.file);
        }
      }
    }, { timeout: 300 });
  }

  async function loadChapter(index, offset = 0, savedPage, { turn = false, forward = true, windowReady, curlStart } = {}) {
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
      if (currentChapter !== prepared) stopScreen();
      currentChapter = prepared;
      chapter = { ...prepared.data, restoreOffset: offset || null, restorePage: Number.isInteger(savedPage) ? savedPage : undefined };
      configureTranslationLayout();
      renderChapter(markup, turn && !forward);
      const animate = turn && prefs.dir !== 's' && !reducedMotion();
      revealReadingPage(animate ? curlStart || (() => turnReaderPage(root, stage, prefs.turn, forward)) : undefined);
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
    /* 点读层挂上；点读设置的入口在阅读菜单里，书页上不另浮胶囊。中文书没有点读，菜单里也不放这一组 */
    lookupHost.capsule(!isChineseBook(), { right: 72, bottom: 12, dock: true });
    for (const tools of root.querySelectorAll('.nr-lookup-tools')) tools.hidden = isChineseBook();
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
          if (start === 0 && end === source.length) translation = localMode()
            ? prepared.aligned?.get(paragraph) || '' : translationNode.textContent.trim();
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

  /* 正文和对照的语言：正文是打开的这一版，对照从同组能逐句对照的其他语言里取（novel-language-pair.js） */
  function mainLanguage() {
    return editionLanguage(detail?.editions?.find(edition => edition.id === id)) || editionLanguage(detail?.book) || editionLanguage({ languages: bookLang });
  }
  function localLanguages() {
    return [...new Set((detail?.editions || []).filter(edition => edition.id !== id && ['epub', 'txt'].includes(edition.format))
      .map(editionLanguage).filter(Boolean))];
  }
  const counterpartLanguage = () => counterpartFor(prefs, mainLanguage(), localLanguages());

  function allowsBilingual() {
    return !isChineseBook() || hasLocalEdition();
  }

  function bilingualEnabled() {
    return allowsBilingual() && (pairedView || prefs.bilingual);
  }

  function hasLocalEdition() {
    return Boolean(counterpartLanguage());
  }

  /* 阅读菜单里的语言对：组里有两种以上语言才出现。换正文语言就换成那一版重新打开，只换对照或前后就地重排 */
  function paintPairs() {
    paintScript();
    const box = menu.querySelector('[data-nr-pairs]');
    const main = mainLanguage();
    const languages = [main, ...localLanguages()].filter(Boolean);
    box.hidden = languages.length < 2 || !main;
    if (box.hidden) return;
    const current = bilingualEnabled() ? counterpartLanguage() : '';
    box.innerHTML = `<div class="nr-menu-pair-list" role="group" aria-label="${esc(labels.pairs)}">${pairOptions(main, languages).map(option =>
      `<button type="button" class="nr-menu-tool" data-nr-pair="${option.main}:${option.counterpart}" aria-pressed="${option.main === main && option.counterpart === current}">${esc(pairName(option.main, option.counterpart, locale))}</button>`).join('')}</div>
      <button type="button" class="nr-menu-row" data-nr-pair-order aria-pressed="${prefs.counterpartFirst}"><span>${esc(prefs.counterpartFirst ? labels.counterpartFirst : labels.counterpartAfter)}</span></button>`;
  }

  /* 换字形的两个按钮：当前显示的字形按下；没换过时按原书的字形 */
  function paintScript() {
    const box = menu.querySelector('[data-nr-script-box]');
    /* 打开阅读器时菜单先画一次，那时书的信息还没到 */
    box.hidden = !detail || !scriptSwitchable();
    if (box.hidden) return;
    const chinese = [mainLanguage(), bilingualEnabled() ? counterpartLanguage() : ''].find(lang => languageFamily(lang) === 'zh');
    const current = scriptConvert ? prefs.script : chineseScript(chinese) || 'Hans';
    box.innerHTML = `<div class="nr-menu-script-list" role="group" aria-label="${esc(labels.script)}">${['Hans', 'Hant'].map(value =>
      `<button type="button" class="nr-menu-tool" data-nr-script="${value}" aria-pressed="${value === current}">${esc(labels[value === 'Hans' ? 'scriptHans' : 'scriptHant'])}</button>`).join('')}</div>`;
  }

  async function choosePairOption(main, counterpart) {
    const edition = detail?.editions?.find(entry => editionLanguage(entry) === main && ['epub', 'txt'].includes(entry.format));
    if (!edition) return;
    Object.assign(prefs, choosePair(prefs, main, counterpart));
    savePrefs(prefs);
    closeMenu();
    if (edition.id !== id) {
      const progress = captureProgress();
      switchEdition?.(edition.id, await counterpartPlace(main) || { chapterIdx: progress?.chapterIdx ?? 0 });
      return;
    }
    await relayoutPair();
  }

  /* 换正文语言时按对齐结果找到另一版里对应的章和段：从当前看到的这一段往后找第一段有对应的 */
  async function counterpartPlace(language) {
    const current = Number(visibleParagraphs()[0]?.paragraph.dataset.i ?? 0);
    const result = chapter && await api('novel_bilingual', { id, index: chapter.idx, to: language }).catch(() => null);
    const place = result?.place;
    if (!place) return null;
    const known = Object.keys(place.offsets || {}).map(Number).sort((a, b) => a - b);
    const paragraph = known.find(index => index >= current) ?? known.at(-1);
    return { chapterIdx: place.chapter, charOffset: place.offsets[paragraph] ?? 0 };
  }

  async function relayoutPair() {
    const progress = captureProgress();
    applyPrefs();
    chapterCache.clear();
    await loadChapter(progress?.chapterIdx ?? chapter?.idx ?? 0, progress?.charOffset ?? 0);
    configureTranslationLayout();
    cancelIdleCallback(localPaintTask);
    requestLocalPaint();
    scheduleTranslation();
    paintPairs();
  }

  /* 有本地译本时，只有读者开启按章切换并且对齐已返回缺译，自动模式才改用 API。 */
  const sourceChoice = (prepared = currentChapter) => chooseSource({
    choice: preferredSource(),
    human: hasLocalEdition() && (prefs.autoChapterApi !== true || prepared?.perfect !== false),
    humanAvailable: hasLocalEdition(), api: apiConfigured && !apiRefused,
    /* 付费 API 只自动用在日文书上；英文书等照旧用免费机翻 */
    japanese: isJapaneseBook() || !bookLang.trim() });
  const translationMode = () => sourceChoice().source;
  const localMode = () => translationMode() === 'edition';
  const machineTarget = () => /^(?:zh|chi|zho|cmn)/i.test(bookLang) || (locale === 'en' && !/^(?:en|eng)/i.test(bookLang)) ? 'en' : 'zh';
  const machineKey = (mode, source, key) => [mode, source.idx, key, machineTarget()].join(':');

  /* 中文字形：只换字形、不换译本（「换版本」是上面的语言对，会换成另一版打开）。
     prefs.script 为 Hans / Hant 时，正文或对照里的中文按它显示，包括机翻的中文；简繁对照两边各是各的，不给换 */
  let scriptConvert = null;
  function scriptSwitchable() {
    const main = languageFamily(mainLanguage()) === 'zh';
    const counterpart = bilingualEnabled() && (localMode() ? languageFamily(counterpartLanguage()) === 'zh' : machineTarget() === 'zh');
    return main !== counterpart;
  }
  async function loadScript() {
    scriptConvert = scriptSwitchable() ? await scriptConverter(prefs.script) : null;
  }
  const converts = lang => Boolean(scriptConvert) && languageFamily(lang) === 'zh' && chineseScript(lang) !== prefs.script;
  const shown = (text, lang) => converts(lang) ? scriptConvert(text) : text;
  const shownLang = lang => scriptConvert && languageFamily(lang) === 'zh' ? 'zh-' + prefs.script : lang;
  /* 现在该按哪种字形显示；章节准备时记在 prepared.script 上，开关双语后不一样就重排 */
  const displayedScript = () => scriptSwitchable() && ['Hans', 'Hant'].includes(prefs.script) ? prefs.script : '';
  /* 读者按显示的字形输入（搜索词、校订的译文），存和查都换回这一版本来的字形 */
  async function toEditionScript(text, lang) {
    return converts(lang) ? (await scriptConverter(chineseScript(lang)))(text) : text;
  }

  function loadLocal(prepared) {
    prepared.local ??= api('novel_bilingual', { id, index: prepared.data.idx, to: counterpartLanguage() })
      .then(result => applyLocal(prepared, result))
      .catch(() => { prepared.aligned = new Map(); prepared.perfect = false; });
    return prepared.local;
  }

  async function applyLocal(prepared, result) {
    const groups = new Map();
    const corrected = new Set(result.corrected);
    const gaps = new Set(result.missing);
    let started = performance.now();
    for (const key of [...Object.keys(result.sentences || {}), ...Object.keys(result.joined || {}), ...gaps]) {
      if (!alive || exiting) return;
      const [index, start] = key.split(':').map(Number);
      if (!groups.has(index)) groups.set(index, []);
      groups.get(index).push({ start, key, text: shown(result.sentences[key] || '', counterpartLanguage()), original: result.sentences[key] || '',
        joined: result.joined?.[key], corrected: corrected.has(key) });
      if (performance.now() - started > 6) {
        await yieldReaderWork();
        started = performance.now();
      }
    }
    /* 整章大段缺译时不逐句标，只在章首给一行 */
    const matched = Object.keys(result.sentences || {}).length + Object.keys(result.joined || {}).length;
    const sparse = gaps.size >= 6 && gaps.size > matched;
    if (sparse) {
      for (const [index, parts] of groups) {
        const kept = parts.filter(part => !gaps.has(part.key));
        if (kept.length) groups.set(index, kept); else groups.delete(index);
      }
      const head = prepared.data.paragraphs.findIndex(text => String(text || '').trim());
      if (head >= 0) {
        if (!groups.has(head)) groups.set(head, []);
        groups.get(head).push({ start: -1, key: '', text: '', note: true });
      }
    }
    prepared.target = result.target;
    prepared.screened = null;
    prepared.hints = new Map();
    prepared.joined = result.joined || {};
    prepared.perfect = humanAligned(result);
    prepared.aligned = new Map();
    prepared.alignedParts = new Map();
    for (const [index, parts] of groups) {
      parts.sort((a, b) => a.start - b.start);
      prepared.aligned.set(index, parts.map(part => part.text).join(''));
      prepared.alignedParts.set(index, new Map(parts.map((part, i) =>
        [part.start, { ...part, end: parts[i + 1]?.start ?? prepared.data.paragraphs[index]?.length }])));
    }
  }

  function editTranslation(index, part) {
    const prepared = currentChapter;
    const dialog = document.createElement('dialog');
    dialog.className = 'nr-edit-translation';
    dialog.innerHTML = `<form><label><span lang="ja"></span><textarea maxlength="4000" autofocus></textarea></label>
      <div class="dialog-actions rc-actions"><button type="button" class="mg-btn">${esc(sourceWords.cancelFix)}</button><button type="submit" class="mg-btn-primary">${esc(sourceWords.saveFix)}</button></div></form>`;
    const related = [...prepared.alignedParts.get(index).values()].filter(entry => entry.joined === part.key);
    dialog.querySelector('span').textContent = prepared.data.paragraphs[index].slice(related[0]?.start ?? part.start, part.end);
    const input = dialog.querySelector('textarea');
    input.value = part.text;
    input.placeholder = part.text ? sourceWords.clearFix : sourceWords.fix;
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    dialog.onkeydown = event => event.stopPropagation();
    dialog.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      const save = dialog.querySelector('[type=submit]');
      save.disabled = true;
      try {
        /* 显示换了字形时，没改的句子原样存，改过的换回这一版的字形再存 */
        const text = input.value === part.text ? part.original : await toEditionScript(input.value, counterpartLanguage());
        const correction = { target: prepared.target, key: part.key, text };
        const result = await api('novel_bilingual', { id, index: prepared.data.idx, correction, to: counterpartLanguage() });
        if (result.target !== prepared.target) throw Error();
        await applyLocal(prepared, result);
        dialog.close();
        if (alive && !exiting && prepared === currentChapter) {
          withParagraphAnchor(() => { configureTranslationLayout(); return putTranslations(); }, true);
          requestLocalPaint();
        }
      } catch { save.disabled = false; toast(sourceWords.fixFailed); }
    };
    root.append(dialog);
    dialog.showModal();
  }

  // The optional check is kept out of sourceChoice, perfect and the alignment
  // cache. In particular, a warning must never trigger a paid API translation.
  /* 漏译检查只在日文原书配中文译本时做：模型阈值是按日中对照校准的 */
  function screening() {
    return showingEdition() && languageFamily(mainLanguage()) === 'ja' && languageFamily(counterpartLanguage()) === 'zh';
  }

  function showingEdition() {
    return alive && !exiting && bilingualEnabled() && localMode() && hasLocalEdition();
  }

  function stopScreen() {
    if (!checking) return;
    const { prepared } = checking;
    checking = null;
    prepared.screened = null;
    void api('novel_bilingual', { screen: 'stop', id, index: prepared.data.idx }).catch(() => {});
  }

  function showScreenProgress(box) {
    if (!box) return;
    const { stage, received, total } = screenJob;
    const transfer = (stage === 'download' || stage === 'dependency') && total > 0;
    const label = stage === 'dependency' ? sourceWords.screenDependency : sourceWords.screenBusy;
    box.hidden = screenState !== 'installing';
    box.querySelector('span').textContent = transfer ? label + ' ' + Math.floor(100 * received / total) + '%' : label;
    const bar = box.querySelector('progress');
    bar.setAttribute('aria-label', label);
    if (transfer) { bar.max = total; bar.value = received; }
    else bar.removeAttribute('value');
  }

  function updateScreenSetting() {
    const box = panelEl.querySelector('[data-nr-screen-settings]');
    if (!box) return;
    const ready = screenState === 'ready', installing = screenState === 'installing';
    const action = box.querySelector('[data-nr-screen-install]');
    action.disabled = screenState === 'loading' || screenState === 'removing';
    action.textContent = installing ? sourceWords.screenCancel : ready ? sourceWords.screenRemove : sourceWords.screenInstall;
    const toggle = box.querySelector('[data-nr-screen-toggle]');
    toggle.parentElement.hidden = !ready;
    toggle.setAttribute('aria-checked', String(prefs.checkOmissions !== false));
    showScreenProgress(box.querySelector('.nv-source-progress-row'));
  }

  function confirmScreenRemoval() {
    const dialog = document.createElement('dialog');
    dialog.className = 'nr-edit-translation';
    dialog.innerHTML = '<p></p><div class="dialog-actions rc-actions"><button type="button" class="mg-btn" autofocus></button>' +
      '<button type="button" class="mg-btn-primary" data-nr-screen-remove></button></div>';
    dialog.querySelector('p').textContent = sourceWords.screenConfirm;
    const [cancel, remove] = dialog.querySelectorAll('button');
    cancel.textContent = sourceWords.cancelFix;
    cancel.onclick = () => dialog.close();
    remove.textContent = sourceWords.screenRemove;
    remove.onclick = () => { dialog.close(); void updateScreen('remove'); };
    dialog.onkeydown = event => event.stopPropagation();
    dialog.onclose = () => dialog.remove();
    root.append(dialog);
    dialog.showModal();
  }

  function showScreenOffer() {
    if (!screenOffer) {
      try { if (localStorage.getItem(screenPromptKey)) return; } catch {}
      screenOffer = document.createElement('div');
      screenOffer.className = 'nr-source-notice';
      screenOffer.dataset.nrScreenOffer = '';
      screenOffer.setAttribute('role', 'status');
      screenOffer.innerHTML = '<span></span><span class="nv-source-progress-row"><span></span><progress></progress></span>' +
        '<button type="button"></button><button type="button">×</button>';
      screenOffer.firstElementChild.textContent = sourceWords.screenOffer;
      const [download, close] = screenOffer.querySelectorAll('button');
      download.onclick = () => { download.disabled = true; void updateScreen(screenState === 'installing' ? 'cancel' : 'install'); };
      close.setAttribute('aria-label', sourceWords.screenClose);
      close.onclick = () => screenOffer.remove();
      readerUI.append(screenOffer);
      try { localStorage.setItem(screenPromptKey, '1'); } catch {}
    }
    const installing = screenState === 'installing';
    screenOffer.firstElementChild.hidden = installing;
    showScreenProgress(screenOffer.querySelector('.nv-source-progress-row'));
    const download = screenOffer.querySelector('button');
    download.textContent = installing ? sourceWords.screenCancel : sourceWords.screenInstall;
    download.disabled = false;
  }

  async function updateScreen(action = 'status') {
    const version = ++screenVersion;
    clearTimeout(screenPoll);
    try {
      const job = await api('novel_bilingual', { screen: action });
      if (!alive || exiting || version !== screenVersion || !job?.state) return;
      const previous = screenState;
      screenJob = job;
      screenState = job.state;
      if (action === 'install') { prefs.checkOmissions = true; savePrefs(prefs); }
      if (action === 'remove' && screenState === 'absent') {
        stopScreen();
        for (const { ready } of chapterCache.values()) {
          if (ready) { ready.hints?.clear(); ready.screened = null; }
        }
        if (showingEdition()) withParagraphAnchor(putTranslations);
      }
      updateScreenSetting();
      if (screenState === 'installing' || screenState === 'removing') screenPoll = setTimeout(() => updateScreen(), 850);
      if (screenState === 'failed' && (action === 'install' || previous === 'installing')) toast(sourceWords.screenFailed);
      if (['absent', 'installing'].includes(screenState) && action !== 'cancel' && action !== 'remove' &&
          screening() && currentChapter?.target) showScreenOffer();
      else screenOffer?.remove();
      if (screenState === 'ready' && screening()) void screenChapter(currentChapter);
    } catch {
      if (!alive || exiting || version !== screenVersion) return;
      if (action !== 'status' || screenState === 'installing') toast(sourceWords.screenFailed);
      screenState = 'failed';
      screenOffer?.remove();
      updateScreenSetting();
    }
  }

  async function screenChapter(prepared) {
    if (!prepared?.target || !screening()) return;
    if (!screenState) {
      screenState = 'loading';
      return updateScreen();
    }
    if (screenState !== 'ready' || prefs.checkOmissions === false || prepared.screened === prepared.aligned) return;
    const request = checking = { prepared };
    const aligned = prepared.screened = prepared.aligned;
    try {
      const result = await api('novel_bilingual', { id, index: prepared.data.idx, screen: 'check', to: counterpartLanguage() });
      if (checking !== request || !alive || exiting || aligned !== prepared.aligned) return;
      if (result.target !== prepared.target) { prepared.screened = null; return; }
      const affected = new Set();
      for (const { key, text } of result.hints) {
        const storage = ['megulit-novel-ignore', id, prepared.target, prepared.data.idx, key].join(':');
        try { if (localStorage.getItem(storage)) continue; } catch {}
        const target = prepared.joined[key] || key;
        if (!prepared.hints.has(target)) prepared.hints.set(target, []);
        prepared.hints.get(target).push({ key, text, storage });
        affected.add(Number(target.split(':')[0]));
      }
      if (affected.size && prepared === currentChapter && showingEdition()) {
        withParagraphAnchor(() => {
          for (const index of affected) paintLocal(index, aligned.get(index), root.hasAttribute('data-fixed-translations'));
          return true;
        });
      }
    } catch {
      if (checking !== request) return;
      if (prepared.aligned === aligned) prepared.screened = null;
      if (prepared === currentChapter && showingEdition()) {
        toast(sourceWords.screenFailed);
      }
    } finally { if (checking === request) checking = null; }
  }

  function openHint(prepared, part, hint) {
    const dialog = document.createElement('dialog');
    dialog.className = 'nr-edit-translation';
    dialog.innerHTML = `<b>${esc(sourceWords.suspect)}</b><p lang="ja"></p><p lang="zh"></p>
      <div class="dialog-actions rc-actions"><button type="button" class="mg-btn" data-nr-ignore>${esc(sourceWords.ignore)}</button>
      <button type="button" class="mg-btn-primary" autofocus>${esc(sourceWords.screenClose)}</button></div>`;
    dialog.querySelector('[lang=ja]').textContent = hint.text;
    dialog.querySelector('[lang=zh]').textContent = part.text;
    dialog.onkeydown = event => event.stopPropagation();
    dialog.onclose = () => dialog.remove();
    dialog.querySelector('[autofocus]').onclick = () => dialog.close();
    dialog.querySelector('[data-nr-ignore]').onclick = () => {
      try { localStorage.setItem(hint.storage, '1'); } catch {}
      dialog.close();
      const list = prepared.hints.get(part.key) || [];
      prepared.hints.set(part.key, list.filter(item => item !== hint));
      if (prepared === currentChapter && showingEdition()) {
        const index = Number(part.key.split(':')[0]);
        withParagraphAnchor(() => paintLocal(index, prepared.aligned.get(index), root.hasAttribute('data-fixed-translations')));
      }
    };
    root.append(dialog);
    dialog.showModal();
  }

  function paintLocal(index, text, reserve) {
    const parts = currentChapter.alignedParts?.get(index);
    if (!parts || !currentChapter.target || !text && [...parts.values()].every(part => part.joined))
      return paintTranslation(index, text, counterpartLanguage() || 'zh', !reserve && !text);
    const node = translationNodes.get(index);
    if (!node) return false;
    resetHover();
    node.lang = shownLang(counterpartLanguage() || 'zh');
    node.hidden = false;
    node.replaceChildren();
    for (const part of parts.values()) {
      if (part.joined) continue;
      if (part.note) {
        const note = document.createElement('span');
        note.className = 'nr-gap-note';
        note.textContent = sourceWords.gapChapter;
        node.append(note);
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = !part.text ? 'nr-gap' : part.corrected ? 'nr-corrected' : 'nr-translation-text';
      button.title = sourceWords.fix;
      if (part.text) button.textContent = part.text;
      else {
        /* 缺译只留一个淡色记号，指上去才出「补译」 */
        button.setAttribute('aria-label', sourceWords.gap);
        button.innerHTML = `<span>${esc(sourceWords.gap)}</span>`;
      }
      button.onclick = () => editTranslation(index, part);
      node.append(button);
      const prepared = currentChapter;
      for (const hint of (prefs.checkOmissions !== false && screenState === 'ready' && prepared.hints.get(part.key)) || []) {
        const label = document.createElement('button');
        label.type = 'button';
        label.className = 'nr-suspect';
        label.textContent = sourceWords.suspect;
        label.title = hint.text;
        label.onclick = () => openHint(prepared, part, hint);
        node.append(label);
      }
    }
    if (historyPage) historyPage.dirty = true;
    return true;
  }

  function configureTranslationLayout() {
    const mode = translationMode();
    const reserve = bilingualEnabled() && mode !== 'none' && (mode !== 'edition' || (hasLocalEdition() && !currentChapter?.aligned));
    root.toggleAttribute('data-fixed-translations', reserve);
    showSourceNotice();
  }

  /* 没有能用的译文来源时说清楚、给「去配置」，不偷偷换成机翻；关掉后这本书这次不再提示 */
  function showSourceNotice() {
    const box = root.querySelector('[data-nr-source-notice]');
    const { source, notice } = sourceChoice();
    const kind = bilingualEnabled() && notice === 'configure' ? (source === 'none' || source === 'api' ? 'noTranslation' : 'localPartial') : '';
    box.hidden = !kind || noticeDismissed === kind;
    if (box.hidden) return;
    const text = apiRefused && kind !== 'localPartial' ? sourceWords[apiRefused === 'balance' ? 'refusedBalance' : 'refusedKey'] : sourceWords[kind];
    box.innerHTML = `<p>${esc(text)}</p><div>${openSettings ? `<button type="button" data-nr-configure>${esc(sourceWords.configure)}</button>` : ''}<button type="button" data-nr-dismiss>${esc(sourceWords.dismiss)}</button></div>`;
    box.querySelector('[data-nr-configure]')?.addEventListener('click', () => { void exit(); openSettings('translation'); });
    box.querySelector('[data-nr-dismiss]').addEventListener('click', () => { noticeDismissed = kind; box.hidden = true; });
  }

  /* API 翻译：带书的信息、本章前文和样本给 novel_translate（services/novel/book-translate.cjs），结果按书按章存在服务端 */
  function bookTranslationRequest(source, items) {
    const first = Math.min(...items.map(item => item.index));
    const before = [];
    for (let i = first - 1; i >= 0 && before.length < 12; i--) {
      const text = String(source.paragraphs[i] || '').trim();
      if (text) before.unshift({ i, text });
    }
    return { book: bookRef({ id, ...detail?.book }), title: detail?.book?.title || '', author: detail?.book?.author || '', intro: detail?.book?.intro || '', source: sourceLanguage(),
      chapter: String(source.idx), order: source.idx, lang: machineTarget(), items: items.map(item => ({ i: item.index, text: item.text })), before,
      samples: source.paragraphs.slice(0, 80).map(text => String(text || '')) };
  }
  /* 书的语言，告诉服务端这是哪种语言的小说（提示词里写「这是一部…小说」） */
  function sourceLanguage() {
    const value = bookLang.trim().toLowerCase();
    if (isJapaneseBook() || !value) return 'ja';
    if (isChineseBook()) return 'zh';
    const code = /^(en|ko|fr|de|es|ru)/.exec(value)?.[1] || { eng: 'en', kor: 'ko', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', spa: 'es', rus: 'ru' }[value.slice(0, 3)];
    return code || 'ja';
  }
  /* API 这次没给译文的段：不存空串，记下失败时的页；这一段的位置给一个「点一下重试」的小提示，翻页后再看到它时自动重试 */
  const failedKeys = new Map();
  function paintRetry(index) {
    const node = translationNodes.get(index);
    if (!node) return;
    resetHover();
    node.hidden = false;
    node.replaceChildren();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nr-retry';
    button.dataset.nrRetry = String(index);
    button.textContent = sourceWords.retry;
    node.append(button);
  }
  root.addEventListener('click', event => {
    const button = event.target.closest?.('[data-nr-retry]');
    if (!button || !chapter) return;
    event.stopPropagation();
    /* 这一页没取到的段一起重试 */
    for (const [key, at] of failedKeys) if (at === page) failedKeys.delete(key);
    failedKeys.delete(machineKey('api', chapter, Number(button.dataset.nrRetry)));
    void translateVisible();
  }, true);
  /* 没配 API，或 API 拒绝了请求（每一段都会一样失败）：不在每段下挂「重试」，改成整章的提示 */
  function apiUnavailable(error) {
    const refused = apiRefusal(error);
    if (!refused && !String(error?.message || error).includes('NOVEL_TRANSLATION_API_NOT_CONFIGURED')) return false;
    if (refused) apiRefused = refused;
    else apiConfigured = false;
    withParagraphAnchor(() => { configureTranslationLayout(); return putTranslations(); }, true);
    requestLocalPaint();
    return true;
  }
  /* 预读下一章时顺带翻译它的开头（阅读设置里可以关，默认开，和游戏侧的剧本预翻译一样） */
  async function prefetchTranslation(prepared) {
    if (prefs.prefetchTranslate === false || !bilingualEnabled()) return;
    const current = currentChapter;
    if (hasLocalEdition() && sourceChoice(prepared).source === 'edition') await loadLocal(prepared);
    if (!alive || exiting || current !== currentChapter || !bilingualEnabled() ||
        prefs.prefetchTranslate === false || sourceChoice(prepared).source !== 'api') return;
    const items = (prepared?.data.paragraphs || []).map((text, index) => ({ index, text: String(text || '').trim() }))
      .filter(item => item.text && !translations.has(machineKey('api', prepared.data, item.index))).slice(0, 12);
    if (!items.length) return;
    void api('novel_translate', bookTranslationRequest(prepared.data, items)).then(result => {
      items.forEach((item, i) => { const text = String(result?.texts?.[i] || ''); if (text) translations.set(machineKey('api', prepared.data, item.index), text); });
    }, error => { apiUnavailable(error); });
  }

  function paintTranslation(index, text, lang, hidden) {
    const node = translationNodes.get(index);
    if (!node) return false;
    text = shown(text, lang);
    lang = shownLang(lang);
    const replace = node.childElementCount > 0 || node.textContent !== text;
    const changed = replace || node.hidden !== hidden || node.lang !== lang;
    if (changed) resetHover();
    if (replace) node.textContent = text;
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
      if (!text && mode === 'api' && failedKeys.has(machineKey(mode, chapter, index))) { paintRetry(index); continue; }
      if (edition ? paintLocal(index, text, reserve) : paintTranslation(index, text, lang, !reserve && !text)) dirty = true;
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
      /* 「对照在前」时译文在原文前面，按段号取，不看前后相邻 */
      const translation = translationNodes.get(Number(paragraph.dataset.i));
      const target = [...paragraph.getClientRects()].some(inView) ? paragraph :
        translation && !translation.hidden && [...translation.getClientRects()].some(inView) ? translation : null;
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
    if (!screening()) stopScreen();
    if (screenOffer) screenOffer.hidden = !screening();
    if (!bilingualEnabled() || !localMode() || !hasLocalEdition() || !currentChapter) return;
    const prepared = currentChapter;
    void loadLocal(prepared).then(() => {
      if (!alive || exiting || currentChapter !== prepared || !bilingualEnabled()) return;
      if (!localMode()) {
        // Prefetched translations may already be cached when alignment finishes.
        if (translationMode() === 'api') putTranslations();
        scheduleTranslation();
        return;
      }
      showSourceNotice();
      void screenChapter(prepared);
      if (appliedLocal === prepared.aligned) return;
      appliedLocal = prepared.aligned;
      for (const { paragraph } of visibleParagraphs()) {
        const index = Number(paragraph.dataset.i);
        const text = prepared.aligned.get(index);
        if (text != null) paintLocal(index, text, true);
      }
      const aligned = prepared.aligned;
      const remaining = aligned.entries();
      cancelIdleCallback(localPaintTask);
      function paintBatch(deadline) {
        if (!alive || exiting || currentChapter !== prepared || !bilingualEnabled() || !localMode() ||
            prepared.aligned !== aligned) return;
        for (let count = 0; count < 48 && (count === 0 || deadline.timeRemaining() > 2); count++) {
          const item = remaining.next();
          if (item.done) return;
          paintLocal(item.value[0], item.value[1], true);
        }
        localPaintTask = requestIdleCallback(paintBatch, { timeout: 120 });
      }
      localPaintTask = requestIdleCallback(paintBatch, { timeout: 120 });
    });
  }

  function scheduleTranslation() {
    clearTimeout(translateTimer);
    if (!bilingualEnabled() || !chapter || !alive || exiting || localMode() || translationMode() === 'none') return;
    translateTimer = setTimeout(translateVisible, 335);
  }

  async function translateVisible() {
    const mode = translationMode();
    if (!bilingualEnabled() || !chapter || !alive || exiting || mode === 'edition' || mode === 'none' || machinePending.has(mode)) return;
    const source = chapter;
    const requestedPage = page;
    const missing = visibleParagraphs().map(({ paragraph }) => {
      const index = Number(paragraph.dataset.i);
      return { index, key: machineKey(mode, source, index), text: source.paragraphs[index].trim() };
    }).filter(item => item.text && !translations.has(item.key) && failedKeys.get(item.key) !== requestedPage).slice(0, 6);
    if (!missing.length) return;
    machinePending.add(mode);
    const stillSelected = () => alive && !exiting && bilingualEnabled() && translationMode() === mode;
    let received = false;
    try {
      const result = mode === 'api' ? await api('novel_translate', bookTranslationRequest(source, missing))
        : await api('daily_translate', { texts: missing.map(entry => entry.text), target: machineTarget(), reader: 'novel', mode,
          source: /^(?:zh|chi|zho|cmn)/i.test(bookLang) ? 'zh-CN' : /^(?:en|eng)/i.test(bookLang) ? 'en' : /^(?:ja|jpn)/i.test(bookLang) ? 'ja' : 'auto' });
      const texts = Array.isArray(result) ? result : result?.texts;
      const canPaint = stillSelected() && chapter === source;
      const lang = machineTarget();
      missing.forEach((entry, i) => {
        const text = String(texts?.[i] || '');
        if (mode === 'api' && !text) { failedKeys.set(entry.key, requestedPage); if (canPaint) paintRetry(entry.index); return; }
        failedKeys.delete(entry.key);
        translations.set(entry.key, text);
        if (canPaint) paintTranslation(entry.index, text, lang, false);
      });
      received = true;
    } catch (error) {
      /* 自动选来源时没配 API：改成不显示译文并提示去配置（showSourceNotice），不弹机翻 */
      if (mode === 'api' && apiUnavailable(error)) return;
      /* API 中途失败：这几段不存空串，给「点一下重试」，不弹提示打断阅读 */
      if (mode === 'api') {
        for (const entry of missing) { failedKeys.set(entry.key, requestedPage); if (stillSelected() && chapter === source) paintRetry(entry.index); }
        return;
      }
      if (stillSelected() && chapter === source && reportedTranslationError !== mode) {
        reportedTranslationError = mode;
        const message = String(error?.message || error);
        toast(message.includes('NOVEL_TRANSLATION_API_NOT_CONFIGURED') ? labels.apiNotConfigured
          : message.includes('NOVEL_TRANSLATION_FAILED') ? sourceWords.translationFailed + String(error?.detail || '') : labels.translationUnavailable);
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
      openSentencePanel(row.text, pieces, rect.left + rect.width / 2, rect.bottom);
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
        const { rows: found, more } = await api('novel_find', { id, query: await toEditionScript(query, mainLanguage()) });
        if (!active()) return;
        /* 书里存的是这一版本来的字形，结果按现在显示的字形给；字数不变，跳转位置照旧 */
        const rows = found.map(row => ({ ...row, chapterTitle: shown(row.chapterTitle || '', mainLanguage()),
          before: shown(row.before || '', mainLanguage()), match: shown(row.match || '', mainLanguage()), after: shown(row.after || '', mainLanguage()) }));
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
            const made = await api('dictionary_anki', { bookId: id, word: row.word || String(row.text || '').slice(0, 20), sentence: row.text, translation: row.translation || '' });
            toast(made?.queued ? keptText(locale) : w.cardDone);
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
      /* 「自动」（按 web/novel-translation-source.js 选，本地书每章一种来源）、预读时顺带翻译、书本档案 */
      const choiceGroup = panelEl.querySelector('.nr-translation-choice');
      if (choiceGroup) {
        choiceGroup.insertAdjacentHTML('afterbegin', `<button type="button" data-setting="translationSource" data-value="auto">${esc(sourceWords.trAuto)}</button>`);
        const chosen = preferredSource();
        for (const choice of choiceGroup.querySelectorAll('[data-setting="translationSource"]')) choice.setAttribute('aria-pressed', String(choice.dataset.value === chosen));
        choiceGroup.closest('.nr-translation-settings').insertAdjacentHTML('afterend', `
          ${hasLocalEdition() ? `<button type="button" class="nr-ruby-switch" role="switch" aria-checked="${prefs.autoChapterApi === true}" data-nr-chapter-api><span>${esc(sourceWords.autoChapterApi)}</span><span class="nr-ruby-track" aria-hidden="true"></span></button>` : ''}
          <button type="button" class="nr-ruby-switch" role="switch" aria-checked="${prefs.prefetchTranslate !== false}" data-nr-prefetch><span>${esc(sourceWords.prefetch)}</span><span class="nr-ruby-track" aria-hidden="true"></span></button>
          <button type="button" class="nr-custom" data-nr-book-memory>${esc(sourceWords.bookMemory)}</button>`);
        const chapterSwitch = panelEl.querySelector('[data-nr-chapter-api]');
        if (chapterSwitch) {
          const controls = document.createElement('div');
          controls.className = 'nr-translation-settings';
          controls.dataset.nrScreenSettings = '';
          controls.innerHTML = `<div><button type="button" class="nr-ruby-switch" role="switch" data-nr-screen-toggle>
            <span>${esc(sourceWords.screenCheck)}</span><span class="nr-ruby-track" aria-hidden="true"></span></button></div>
            <div class="nv-source-progress-row"><span></span><progress></progress></div>
            <button type="button" class="nr-custom" data-nr-screen-install></button>`;
          controls.querySelector('[data-nr-screen-toggle]').onclick = () => {
            prefs.checkOmissions = prefs.checkOmissions === false;
            savePrefs(prefs);
            if (!prefs.checkOmissions) stopScreen();
            updateScreenSetting();
            if (showingEdition()) { withParagraphAnchor(putTranslations); void screenChapter(currentChapter); }
          };
          controls.querySelector('[data-nr-screen-install]').onclick = () => {
            if (screenState === 'ready') confirmScreenRemoval();
            else void updateScreen(screenState === 'installing' ? 'cancel' : 'install');
          };
          chapterSwitch.after(controls);
          if (!screenState) { screenState = 'loading'; void updateScreen(); }
          updateScreenSetting();
        }
        if (chapterSwitch) chapterSwitch.onclick = () => {
          prefs.autoChapterApi = prefs.autoChapterApi !== true;
          chapterSwitch.setAttribute('aria-checked', String(prefs.autoChapterApi));
          savePrefs(prefs);
          if (preferredSource() !== 'auto' || !bilingualEnabled()) return;
          cancelIdleCallback(localPaintTask);
          withParagraphAnchor(() => { configureTranslationLayout(); return putTranslations(); }, true);
          requestLocalPaint();
          scheduleTranslation();
        };
        const prefetchSwitch = panelEl.querySelector('[data-nr-prefetch]');
        prefetchSwitch.onclick = () => {
          prefs.prefetchTranslate = prefs.prefetchTranslate === false;
          savePrefs(prefs);
          prefetchSwitch.setAttribute('aria-checked', String(prefs.prefetchTranslate));
        };
        panelEl.querySelector('[data-nr-book-memory]').onclick = () => openBookArchive({ api, book: bookRef({ id, ...detail?.book }), locale, esc, toast,
          info: { title: detail?.book?.title || '', author: detail?.book?.author || '', intro: detail?.book?.intro || '' },
          samples: () => (chapter?.paragraphs || []).slice(0, 200).map(text => String(text || '')),
          openSettings: openSettings && (() => { void exit(); openSettings('translation'); }) });
      }
      const options = panelEl.querySelectorAll('[data-setting="translationSource"]');
      for (const option of options) {
        option.onclick = () => {
          const mode = option.dataset.value;
          const before = translationMode();
          pairedSource = '';
          prefs.translationSource = mode;
          const changed = translationMode() !== before;
          savePrefs(prefs);
          reportedTranslationError = undefined;
          noticeDismissed = '';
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
    makeRoom();
  }

  /* 面板开着时把版心往左让，最多让到左边只剩一条窄边；关了就移回来。只平移，不重排，页码和进度都不动 */
  function makeRoom() {
    let shift = 0;
    if (panel && chapter && prefs.dir === 'h') {
      const pad = getComputedStyle(stage);
      const left = parseFloat(pad.paddingLeft) || 0, right = stage.clientWidth - (parseFloat(pad.paddingRight) || 0);
      shift = Math.round(Math.max(0, Math.min(right + 24 - panelEl.offsetLeft, left - 24)));
    }
    stage.style.translate = shift ? `${-shift}px 0` : '';
  }

  /* ---------------- 点读 ---------------- */

  /* 点读框是游戏阅读层那一张（web/lookup-host.js），这里只管页上的选中标记 */
  function closeLookup() {
    lookupOpen = false;
    lookupHost.close();
    clearHit();
  }
  const offLookupClosed = lookupHost.onClosed(() => { lookupOpen = false; clearHit(); });

  // 换页、滚动或重排后旧坐标已失效，不能让悬停线留在下一页。
  function resetHover() {
    if (!hoverRaf && !hoveredWord && !hoverLayer.firstChild) return;
    cancelAnimationFrame(hoverRaf);
    hoverRaf = 0;
    hoveredWord?.para.classList.remove('nr-word-target');
    hoveredWord = null;
    hoverLayer.replaceChildren();
  }

  function setHoveredWord(word) {
    if (word === hoveredWord) return;
    hoveredWord?.para.classList.remove('nr-word-target');
    hoveredWord = word;
    for (const line of hoverLayer.querySelectorAll('.nr-word-hover')) {
      line.classList.remove('nr-word-hover');
      const transition = line.getAnimations()[0];
      if (transition) transition.finished.then(() => line.remove(), () => line.remove());
      else line.remove();
    }
    if (!word) return;
    word.para.classList.add('nr-word-target');
    for (const line of markBoxes([word])) {
      line.className = 'nr-word nr-word-hover';
      hoverLayer.append(line);
    }
  }

  const rawParagraph = para => chapter?.paragraphs[Number(para.dataset.i)] || '';

  function clearHit() {
    selection = null;
    selectionLayer.replaceChildren();
    CSS.highlights?.delete('nr-hit');
  }

  function refreshSelection() {
    if (!selection) return;
    selectionLayer.replaceChildren(...markBoxes(selection.pieces));
  }

  function markBoxes(pieces) {
    const paper = root.getBoundingClientRect();
    const visible = viewport.getBoundingClientRect();
    const panel = stage.getBoundingClientRect();
    const bounds = { left: Math.max(visible.left, panel.left), right: Math.min(visible.right, panel.right),
      top: Math.max(visible.top, panel.top), bottom: Math.min(visible.bottom, panel.bottom) };
    const boxes = selectionBoxes(pieces, bounds, prefs.dir === 'v', prefs.size);
    return boxes.map(rect => {
      const box = document.createElement('span');
      box.style.cssText = `left:${rect.left - paper.left}px;top:${rect.top - paper.top}px;width:${rect.right - rect.left}px;height:${rect.bottom - rect.top}px`;
      return box;
    });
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

  /* 一段原文去掉行内注音后的纯文本；keep[i] 是纯文本第 i 个字符在原文里的位置（按字符数） */
  function plainParagraph(index) {
    const chars = [...(currentChapter.data.paragraphs[index] || '')];
    const spans = (currentChapter.data.ruby || currentChapter.ruby)?.[index]?.filter(([, to, , through]) => through > to) || [];
    const keep = [];
    let at = 0;
    for (const [, baseEnd, , through] of spans) {
      for (; at < Math.min(baseEnd, chars.length); at++) keep.push(at);
      at = Math.max(at, Math.min(through, chars.length));
    }
    for (; at < chars.length; at++) keep.push(at);
    const units = position => chars.slice(0, position).join('').length;
    return { text: keep.map(i => chars[i]).join(''), keep, units,
      /* 原文位置（字符数）在纯文本里的位置；落在注音里就取它后面的第一个字 */
      plain: position => { const found = keep.findIndex(i => i >= position); return found < 0 ? keep.length : found; },
      /* 纯文本的一段在原文里的范围（字符数） */
      source: (start, end) => [keep[start] ?? chars.length, end > start ? keep[end - 1] + 1 : keep[start] ?? chars.length] };
  }

  const bookContext = (sentence, paragraph, start, end) => ({ bookId: id, title: detail?.book.title || '', sentence,
    excerpt: { chapterIdx: chapter.idx, paragraph, start, end } });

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

  /* 点一个字：把它所在的那句话交给点读框，查到的词在页上标出来 */
  function openWordPanel(hit, x, y) {
    if (!chapter) return;
    const { para } = hit;
    const paragraph = Number(para.dataset.i);
    const plain = plainParagraph(paragraph);
    const position = plain.plain([...rawParagraph(para).slice(0, hit.start)].length);
    if (position >= plain.keep.length) return;
    const sentence = sentenceAt(plain.text, position);
    lookupOpen = true;
    lookupHost.word({
      text: sentence.text, position: position - sentence.start, point: { x, y },
      context: bookContext(sentence.text, paragraph, ...plain.source(sentence.start, sentence.end)),
      rects: (start, end) => {
        const [from, to] = plain.source(sentence.start + start, sentence.start + end);
        const startUnit = plain.units(from), endUnit = plain.units(to);
        highlight(para, startUnit, endUnit);
        return baseRanges(para, startUnit, endUnit).flatMap(range => [...range.getClientRects()]);
      }
    }).catch(error => toast(String(error?.message || error)));
  }

  /* 拖选一段：整句给点读框作上下文，选中的部分出翻译和逐词分段 */
  function openSentencePanel(text, pieces, x, y) {
    if (!text || !chapter) return;
    const { para, start, end } = pieces[0];
    const paragraph = Number(para.dataset.i);
    const plainText = selectedTextWithoutRuby(pieces, currentChapter) || text;
    drawSelection(pieces, plainText);
    const source = rawParagraph(para), plain = plainParagraph(paragraph);
    const from = [...source.slice(0, start)].length, to = [...source.slice(0, end)].length;
    let request = { text: plainText, start: 0, end: [...plainText].length };
    let excerpt = [from, to];
    if (pieces.length === 1) {
      const first = plain.plain(from), last = plain.plain(to);
      if (last > first) {
        const head = sentenceAt(plain.text, first), tail = sentenceAt(plain.text, last - 1);
        request = { text: [...plain.text].slice(head.start, tail.end).join(''), start: first - head.start, end: last - head.start };
        excerpt = plain.source(head.start, tail.end);
      }
    }
    lookupOpen = true;
    lookupHost.range({ ...request, point: { x, y },
      rects: [...selectionLayer.children].map(box => box.getBoundingClientRect()),
      context: bookContext(request.text, paragraph, ...excerpt) }).catch(error => toast(String(error?.message || error)));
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
    makeRoom();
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
      applyType(root, prefs, bookLang);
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
          setting === 'spread' || setting === 'writing' || (setting === 'paper' && (prefs.paper === 'bold') !== (value === 'bold'));
        const anchor = changesMetrics ? offsetOfPage() : 0;
        if (setting === 'paper' || setting === 'turn' || setting === 'writing') { readerCurl.finish(); stopReaderTurn(root); }
        /* 竖排永远是从右往左滚着看，翻页方式留着不动，换回横排时还是原来那种 */
        if (setting === 'writing') prefs.dir = value === 'v' ? 'v' : prefs.turn === 'scroll' ? 's' : 'h';
        else prefs[setting] = value;
        if (setting === 'turn') prefs.dir = value === 'scroll' ? 's' : 'h';
        for (const option of panelEl.querySelectorAll(`[data-setting="${setting}"]`)) {
          option.setAttribute('aria-pressed', String(option === button));
        }
        button.closest('details')?.removeAttribute('open');
        panelEl.querySelector('.nr-spread-choice').hidden = prefs.dir !== 'h';
        panelEl.querySelector('.nr-setting-pop-group').hidden = prefs.dir === 'v';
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
    makeRoom();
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

  menu.addEventListener('click', event => {
    const pair = event.target.closest('[data-nr-pair]')?.dataset.nrPair;
    if (pair) {
      event.stopPropagation();
      const [main, counterpart] = pair.split(':');
      void choosePairOption(main, counterpart);
      return;
    }
    const script = event.target.closest('[data-nr-script]')?.dataset.nrScript;
    if (script) {
      event.stopPropagation();
      prefs.script = script;
      savePrefs(prefs);
      closeMenu();
      void relayoutPair();
      return;
    }
    if (!event.target.closest('[data-nr-pair-order]')) return;
    event.stopPropagation();
    prefs.counterpartFirst = !prefs.counterpartFirst;
    savePrefs(prefs);
    void relayoutPair();
  });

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
        prefs.bilingual = !bilingualEnabled();
        pairedView = false;
        applyPrefs();
        configureTranslationLayout();
        putTranslations();
      }, true);
      if (splitHistory) beginReadingHistory();
      /* 简繁对照时两边各是各的字形，开关双语会改变要不要换字形：不一样就按新的字形重排这一章 */
      if (currentChapter && currentChapter.script !== displayedScript()) {
        closeMenu();
        void relayoutPair();
        return;
      }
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
    if (prefs.dir === 'v' && ((event.deltaY > 0 && !verticalEnd()) || (event.deltaY < 0 && viewport.scrollLeft < -2))) {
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
    if (reducedMotion()) { readerCurl.finish(); stopReaderTurn(root); }
    readerCurl.place();
  }, { signal: textEvents.signal });
  // 用原文的 UTF-16 偏移对齐 DOM Range。只对指针落到的段落分词，按下和松开复用同一个词。
  const paragraphWords = new WeakMap();
  function selectionHit(x, y) {
    const hit = baseTextHit(body, x, y);
    if (!hit || currentChapter?.plainText) return hit;
    const { para, start } = hit;
    let words = paragraphWords.get(para);
    if (!words) {
      segmenter ??= new Intl.Segmenter(/^(ja|zh|en)/i.exec(bookLang)?.[0] || locale, { granularity: 'word' });
      const text = rawParagraph(para);
      words = [];
      for (const { segment, index, isWordLike } of segmenter.segment(text)) {
        if (isWordLike) words.push({ para, start: index, end: index + segment.length });
      }
      const spans = chapter.ruby?.[Number(para.dataset.i)];
      if (spans?.length) {
        // 原书注音可能跨几个词，括号内隐藏的读音也占原文位置。
        const units = [0];
        for (const ch of text) units.push(units.at(-1) + ch.length);
        for (const [from, to, , through = to] of spans) {
          words.push({ para, start: units[from], end: units[through] });
        }
        const ranges = words.sort((a, b) => a.start - b.start);
        words = [];
        for (const range of ranges) {
          const previous = words.at(-1);
          if (previous && range.start < previous.end) previous.end = Math.max(previous.end, range.end);
          else words.push(range);
        }
      }
      paragraphWords.set(para, words);
    }
    hit.word = words.find(word => word.start <= start && start < word.end);
    return hit;
  }
  stage.addEventListener('pointerdown', event => {
    /* 页边热区和正在落下的卷页：不选字、不点读 */
    if (event.button !== 0 || event.pointerType === 'touch' || event.target.closest?.('.nr-curl-deck')) return;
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
    const hit = baseTextHit(body, event.clientX, event.clientY);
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
    // 拖着卷页经过正文时不在下面的书页上画悬停线。
    if (isChineseBook() || event.buttons || drag || panel || glass.menuOpen || event.pointerType === 'touch') return;
    cancelAnimationFrame(hoverRaf);
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      if (alive) setHoveredWord(selectionHit(event.clientX, event.clientY)?.word || null);
    });
  });
  stage.addEventListener('pointerleave', () => { cancelAnimationFrame(hoverRaf); setHoveredWord(null); });
  stage.addEventListener('scroll', () => {
    resetHover();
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
    resetHover();
    lastTurnAt = performance.now();
    page = verticalPage();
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
      if (lookupOpen) { closeLookup(); return; }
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
    /* 竖排往左读：左箭头是下一屏 */
    const vertical = prefs.dir === 'v';
    const nextKeys = [vertical ? 'ArrowLeft' : 'ArrowRight', 'ArrowDown', 'PageDown', ' '];
    const prevKeys = [vertical ? 'ArrowRight' : 'ArrowLeft', 'ArrowUp', 'PageUp'];
    if (nextKeys.includes(event.key) || prevKeys.includes(event.key)) {
      event.preventDefault();
      if (!event.repeat) stepPage(nextKeys.includes(event.key));
    }
    else if (event.key === 'Home') { event.preventDefault(); goTo(0); }
    else if (event.key === 'End') { event.preventDefault(); goTo(pages - 1); }
  }
  addEventListener('keydown', onKey);
  /* 翻译设置改过（比如被拒后换了密钥）：重新按配了算，清掉失败记号和关掉的提示，这一页重新请求 */
  const onTranslationSettings = () => {
    apiConfigured = true; apiRefused = ''; noticeDismissed = ''; reportedTranslationError = undefined; failedKeys.clear();
    if (!chapter || !alive) return;
    withParagraphAnchor(() => { configureTranslationLayout(); return putTranslations(); }, true);
    scheduleTranslation();
  };
  addEventListener(TRANSLATION_SETTINGS_SAVED, onTranslationSettings);
  host.addEventListener('reader-visibilitychange', () => {
    resetReadingView();
    if (!host.inert) { scheduleRuby(); return; }
    drag = null;
    closeLookup();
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
    clearTimeout(screenPoll);
    stopScreen();
    removeEntryProgress?.();
    offLookupClosed();
    lookupHost.capsule(false);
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
    removeEventListener(TRANSLATION_SETTINGS_SAVED, onTranslationSettings);
    removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    themeObserver.disconnect();
    textEvents.abort();
    cancelAnimationFrame(hoverRaf);
    readerCurl.finish();
    curlEvents.abort();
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
  },
  /* 测试、诊断用：卷着的那张纸（折线、抓住的点、翻没翻过去） */
  _curl: () => readerCurl.state() };
}
