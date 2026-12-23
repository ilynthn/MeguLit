// SPDX-License-Identifier: GPL-3.0-or-later
import { readerLabels, readerMenu, lookupTools, bindReaderLookupSettings, showReadingProgress, trackPdfReadingTime, requestReaderFullscreen, settleReaderViewport, historySentences, createPassageSampler } from './novel-reader-controls.js';
import { bindComic, comicLabels, comicModeControls } from './novel-comic.js';
import { lookupHost } from './lookup-host.js';
import { comicPassages, repairNativeColumns } from './novel-comic-layout.js';
import { bindReaderGlass } from './novel-reader-glass.js';
import { bindPdfFilmstrip } from './novel-pdf-filmstrip.js';
import { bookStorageError } from './novel-i18n.js';
import { defaults as pdfDefaults, pdfSettingsLabels, pdfSettingsState, pdfSettingsMenu, bindPdfSettings,
  pdfMode, pdfSpread, pdfStrip, pdfStripPage, pdfImageFilter, pdfFavorites } from './novel-pdf-settings.js';

import { openPictureDocument } from './novel-picture-document.js';
import { bindComicPair, comicPairMenu, HOLD_DELAY } from './comic-pair.js';

const asset = name => new URL('./vendor/pdfjs/' + name, import.meta.url).href;
const chunkSize = 512 * 1024;
const decode = data => typeof Uint8Array.fromBase64 === 'function'
  ? Uint8Array.fromBase64(data) : Uint8Array.from(atob(data), char => char.charCodeAt(0));

async function loadPdf(api, id, active, fail = () => {}) {
  const [pdf, info] = await Promise.all([import(asset('pdf.min.mjs')), api('novel_pdf', { id })]);
  if (!active()) return null;
  pdf.GlobalWorkerOptions.workerSrc = asset('pdf.worker.min.mjs');
  const transport = new pdf.PDFDataRangeTransport(info.size, null);
  transport.requestDataRange = async (begin, end) => {
    try {
      const range = new Uint8Array(end - begin);
      for (let offset = begin; active() && offset < end; offset += chunkSize) {
        const { data } = await api('novel_pdf', { id, begin: offset, end: Math.min(end, offset + chunkSize) });
        range.set(decode(data), offset - begin);
      }
      if (active()) transport.onDataRange(begin, range);
    } catch {
      if (active()) { fail(); task.destroy().catch(() => {}); }
    }
  };
  const task = pdf.getDocument({
    range: transport, rangeChunkSize: chunkSize, disableAutoFetch: true, disableStream: true,
    cMapUrl: asset('cmaps/'), cMapPacked: true, standardFontDataUrl: asset('standard_fonts/'),
    wasmUrl: asset('wasm/'), iccUrl: asset('iccs/'), useWasm: false, isEvalSupported: false, enableXfa: false,
  });
  return task;
}

async function storeFirstPage(api, id, pdf, active, onRendered) {
  const page = await pdf.getPage(1);
  if (!active()) return '';
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 540 / Math.max(size.width, size.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  try {
    await page.render({ canvas, canvasContext: canvas.getContext('2d', { alpha: false }), viewport, background: '#fff' }).promise;
    if (!active()) return '';
    const data = canvas.toDataURL('image/jpeg', .84);
    onRendered?.(data);
    const saved = await api('novel_pdf_cover_save', { id, data: data.slice(data.indexOf(',') + 1) });
    return saved.cover;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

const thumbnails = new Map();

export function createPdfCover(api, id) {
  if (thumbnails.has(id)) return thumbnails.get(id);
  const pending = (async () => {
    let active = true;
    let loading;
    const timer = setTimeout(() => { active = false; loading?.destroy().catch(() => {}); }, 12000);
    try {
      loading = await loadPdf(api, id, () => active);
      if (!loading) return '';
      loading.onPassword = () => loading.destroy().catch(() => {});
      return await storeFirstPage(api, id, await loading.promise, () => active);
    } catch { return ''; }
    finally {
      active = false;
      clearTimeout(timer);
      await loading?.destroy().catch(() => {});
      thumbnails.delete(id);
    }
  })();
  thumbnails.set(id, pending);
  return pending;
}

/* 库里漫画的「读到的那一页」和详情页的页带：按页号渲染几页，交回 JPEG 地址和总页数。
   结果按（书、页、高度）记住，库重画时不再渲染；失败交回 null，页面就不画这一块。 */
const pageRenders = new Map();
export function renderPdfPages(api, id, indices, height) {
  const key = `${id}:${height}:${indices.join(',')}`;
  if (pageRenders.has(key)) return pageRenders.get(key);
  const pending = (async () => {
    let active = true;
    let loading;
    const timer = setTimeout(() => { active = false; loading?.destroy().catch(() => {}); }, 20000);
    try {
      loading = await loadPdf(api, id, () => active);
      if (!loading) return null;
      loading.onPassword = () => loading.destroy().catch(() => {});
      const doc = await loading.promise;
      const pages = [];
      for (const index of indices) {
        if (!Number.isInteger(index) || index < 0 || index >= doc.numPages) { pages.push(''); continue; }
        const page = await doc.getPage(index + 1);
        if (!active) return null;
        const size = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: height / size.height });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        try {
          await page.render({ canvas, canvasContext: canvas.getContext('2d', { alpha: false }), viewport, background: '#fff' }).promise;
          pages.push(canvas.toDataURL('image/jpeg', .84));
        } finally {
          canvas.width = canvas.height = 0;
        }
      }
      return active ? { pages, count: doc.numPages } : null;
    } catch { return null; }
    finally {
      active = false;
      clearTimeout(timer);
      await loading?.destroy().catch(() => {});
    }
  })();
  pageRenders.set(key, pending);
  pending.then(result => { if (!result) pageRenders.delete(key); });
  /* 只留最近的二十来组，翻过很多本也不一直占内存 */
  while (pageRenders.size > 24) pageRenders.delete(pageRenders.keys().next().value);
  return pending;
}

const labels = {
  zh: { back: '返回详情', previous: '上一页', next: '下一页', page: '页码', smaller: '缩小', larger: '放大',
    fit: '适合页面', loading: '正在打开 PDF…', error: '无法打开 PDF', password: '输入 PDF 密码', unlock: '打开' },
  ja: { back: '詳細に戻る', previous: '前のページ', next: '次のページ', page: 'ページ番号', smaller: '縮小', larger: '拡大',
    fit: '全体を表示', loading: 'PDF を開いています…', error: 'PDF を開けません', password: 'PDF のパスワード', unlock: '開く' },
  en: { back: 'Back to details', previous: 'Previous page', next: 'Next page', page: 'Page number', smaller: 'Zoom out', larger: 'Zoom in',
    fit: 'Fit page', loading: 'Opening PDF…', error: 'Could not open PDF', password: 'PDF password', unlock: 'Open' },
};

export function openPdfReader(host, { api, esc, locale, id, title, format, toast, lookup, windowAction, startPage = 0, cover, hasCover, detail, beginExit, beforeExit, onExit, onOpeningPage }) {
  const base = labels[locale] || labels.zh;
  const comicText = { zh: ['正在打开漫画…', '无法打开漫画'], ja: ['漫画を開いています…', '漫画を開けません'], en: ['Opening comic…', 'Could not open comic'] }[locale] || [];
  const w = format === 'comic' ? { ...base, loading: comicText[0], error: comicText[1] } : base;
  const settingsLabels=pdfSettingsLabels(locale);
  const reader=readerLabels[locale]||readerLabels.zh;
  /* 阅读菜单（2026-12-06 重排）：页码和缩放一行；漫画文字；点读设置（原来浮在书页上的胶囊）；阅读设置、图片收藏；
     最后全屏和返回并排 */
  const menuContent = `<div class="nv-pdf-tools">
      <div class="nv-pdf-navs">
      <div class="nv-pdf-nav">
        <button type="button" data-action="previous" title="${esc(w.previous)}" aria-label="${esc(w.previous)}">‹</button>
        <input data-pdf-page type="number" min="1" value="1" aria-label="${esc(w.page)}">
        <span data-pdf-count> / —</span>
        <button type="button" data-action="next" title="${esc(w.next)}" aria-label="${esc(w.next)}">›</button>
      </div>
      <div class="nv-pdf-nav">
        <button type="button" data-action="smaller" title="${esc(w.smaller)}" aria-label="${esc(w.smaller)}">−</button>
        <button type="button" data-action="fit" title="${esc(w.fit)}" aria-label="${esc(w.fit)}">100%</button>
        <button type="button" data-action="larger" title="${esc(w.larger)}" aria-label="${esc(w.larger)}">+</button>
      </div>
      </div>
      ${comicModeControls(comicLabels[locale] || comicLabels.zh, esc)}
      ${comicPairMenu(locale, esc)}
      ${lookupTools(locale, esc)}
      ${pdfSettingsMenu(settingsLabels,esc,reader)}
      <div class="nv-pdf-end">
        <button type="button" class="nv-ghost" data-action="fullscreen">${esc(reader.full)}</button>
        <button type="button" class="nv-ghost" data-action="exit">${esc(w.back)}</button>
      </div>
    </div>`;
  host.innerHTML = `<section class="nv-pdf" aria-label="${format === 'comic' ? esc(title) : 'PDF'}">
    <div class="nv-pdf-stage">
      <p role="status" data-pdf-status>${esc(w.loading)}</p>
      <form data-pdf-unlock hidden>
        <input type="password" autocomplete="off" aria-label="${esc(w.password)}" placeholder="${esc(w.password)}">
        <button type="submit" class="nv-primary">${esc(w.unlock)}</button>
      </form>
      <div class="nv-pdf-rail"><div class="nv-pdf-sheet nv-pdf-scrub-preview" aria-hidden="true" hidden></div></div>
    </div>
    <div class="nv-pdf-indicators"><span data-pdf-indicator hidden></span><time data-pdf-clock hidden></time></div>
    <div class="rd-pop nv-comic-study" hidden></div>
    <div class="nr-reader-ui">${readerMenu(reader, w, esc, menuContent)}</div>
  </section>`;
  const stage = host.querySelector('.nv-pdf-stage');
  const rail=stage.querySelector('.nv-pdf-rail');
  const scrubSlot = rail.firstElementChild;
  const shell=stage.parentElement;
  const indicator=host.querySelector('[data-pdf-indicator]');
  const clock=host.querySelector('[data-pdf-clock]');
  const pageField = host.querySelector('[data-pdf-page]');
  const status = stage.querySelector('[data-pdf-status]');
  const unlock = stage.querySelector('[data-pdf-unlock]');
  const button = action => host.querySelector(`[data-action="${action}"]`);
  const cancellation = new AbortController();
  const trigger = host.querySelector('.nr-menu-trigger');
  const readerUI = host.querySelector('.nr-reader-ui');
  const glass = bindReaderGlass(readerUI, locale, stage);
  glass.mountSettings(readerUI.querySelector('.nv-pdf-settings'));
  const comic = bindComic({ api, host, layer: stage, sheet: shell,
    pop: host.querySelector('.nv-comic-study'), esc, locale, id, title, toast, lookup, signal: cancellation.signal, loadPage: studyPage,
    /* 连续滚动或放大以后，在页面上拖动是移动页面；这时从对白外面起拖不算选字 */
    dragPans: () => !!strip || zoom > 1,
    /* 漫画层认定这次拖动是选字（按在字旁边起拖）：放弃已经开始的拖动页面 / 按住放大，松手时那一下点击也不翻页 */
    claimDrag: () => {
      const state = gesture;
      gesture = null;
      if (state) { clearTimeout(state.timer); if (state.pair) pair.press(false); else if (state.held) resize(state.zoom, state.anchor); }
      suppressClick = true;
    } });
  /* 日中对照：另一个语言版本逐页叠在这一页上（web/comic-pair.js） */
  const pair = bindComicPair({ api, shell, readerUI, glass, locale, esc, id, signal: cancellation.signal,
    active: () => alive && !closing && !host.inert,
    openDocument: (book, bookFormat) => bookFormat === 'comic' ? openPictureDocument(api, book, locale) : loadPdf(api, book, () => alive) });
  const book=detail?.book, japaneseComic=(book?.classification?.kind||format)==='comic'&&/^(?:ja|jpn)/i.test(book?.languages||'');
  const settings=pdfSettingsState(id,japaneseComic?'page-rtl':undefined), prefs=()=>settings.values;
  const mode=()=>pdfMode(prefs().mode);
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const motion = () => prefs().animation && !motionPreference.matches;
  motionPreference.addEventListener('change', () => {
    if (motionPreference.matches) {
      for (const animation of rail.getAnimations({ subtree: true })) {
        if (animation.id === 'nr-pdf-turn') animation.cancel();
      }
    }
  }, { signal: cancellation.signal });
  let alive = true;
  let doc;
  let loading;
  const rendered = new Map();
  const slots=new Map(), sizes=new Map();
  const failed = new Set();
  let job;
  let idle;
  let generation = 0;
  let timer;
  const studyRenders=new Set();
  let activePage = 1;
  let entryCover = cover;
  let removeEntryProgress;
  let stopReadingTime;
  const sampler = createPassageSampler();
  let historyReads;
  let historyBuffer;
  const nativeHistory = new Map();
  let direction = 1;
  let zoom = 1;
  let strip, typical=.70, shown=0, wanted=[], positionFrame=0, resizeFrame=0, wheelTarget, wheelFrame=0;
  let gesture, suppressClick=false, clickTimer, autoTimer, clockTimer, batteryTimer, battery, nativePercent, fullscreen=false;
  let wheelSum=0, wheelTurn=0;
  let scrubRender, scrubTimer, scrubStarted = -Infinity;
  const filmstrip = bindPdfFilmstrip(readerUI, { locale, signal: cancellation.signal, pickPage: go,
    previewPage: previewScrub, canRender: () => alive && !host.inert && doc && !job, readThumb: readThumbnail });
  glass.registerSurface(filmstrip.strip);

  async function renderSample(number, signal, limit, background) {
    const cached = rendered.get(number);
    const canvas = document.createElement('canvas');
    let task, idleFrame, keep = false;
    const cancel = () => { cancelIdleCallback(idleFrame); task?.cancel(); };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      if (cached) {
        const scale = Math.min(1, limit / Math.max(cached.width, cached.height));
        canvas.width = Math.max(1, Math.round(cached.width * scale));
        canvas.height = Math.max(1, Math.round(cached.height * scale));
        canvas.getContext('2d', { alpha: false }).drawImage(cached, 0, 0, canvas.width, canvas.height);
      } else {
        const page = await doc.getPage(number);
        if (signal.aborted || !alive || (background && job)) return null;
        const size = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: limit / Math.max(size.width, size.height) });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        task = page.render({ canvas, viewport, background: '#fff',
          canvasContext: canvas.getContext('2d', { alpha: false }) });
        if (background) task.onContinue = resume => {
          idleFrame = requestIdleCallback(() => { if (!signal.aborted) resume(); }, { timeout: 180 });
        };
        await task.promise;
      }
      keep = !signal.aborted;
      return keep ? canvas : null;
    } finally {
      signal.removeEventListener('abort', cancel);
      cancelIdleCallback(idleFrame);
      if (!keep) discard(canvas);
    }
  }

  async function readThumbnail(number, signal) {
    let sample;
    try {
      sample = await renderSample(number, signal, 192, true);
      return sample?.toDataURL('image/jpeg', .76) ?? null;
    } catch {
      return signal.aborted ? null : '';
    } finally {
      if (sample) discard(sample);
    }
  }

  function clearScrubImage() {
    if (scrubSlot.hidden) return;
    discard(scrubSlot.firstElementChild);
    scrubSlot.replaceChildren();
    scrubSlot.hidden = true;
    delete scrubSlot.dataset.previewPage;
    glass.refreshBackdrop();
  }

  function previewScrub(number) {
    clearTimeout(scrubTimer);
    scrubRender?.abort();
    scrubRender = null;
    indicator.textContent = number && doc ? `${number} / ${doc.numPages}` : pageLabel();
    if (!number) {
      scrubStarted = -Infinity;
      // Keep the final preview visible until the full page replaces it.
      if (Number(scrubSlot.dataset.previewPage) !== activePage || rendered.has(activePage)) clearScrubImage();
      return;
    }
    if (!alive || host.inert) return;
    const controller = new AbortController();
    scrubRender = controller;
    const load = async () => {
      scrubStarted = performance.now();
      let sample;
      try {
        sample = await renderSample(number, controller.signal, 640, false);
        if (!sample || controller.signal.aborted || !alive) return;
        const aspect = sample.width / sample.height;
        const padding = pageInset() * 2;
        const height = Math.max(1, Math.min(stage.clientHeight - padding, (stage.clientWidth - padding) / aspect)) * zoom;
        const width = height * aspect;
        scrubSlot.style.width = `${width}px`;
        scrubSlot.style.height = `${height}px`;
        scrubSlot.style.left = `${(rail.clientWidth - width) / 2}px`;
        scrubSlot.style.top = `${(rail.clientHeight - height) / 2}px`;
        if (scrubSlot.firstElementChild) discard(scrubSlot.firstElementChild);
        scrubSlot.replaceChildren(sample);
        sample = null;
        scrubSlot.dataset.previewPage = number;
        scrubSlot.hidden = false;
        glass.refreshBackdrop();
      } catch {
        // A failed preview must not interrupt the gesture or normal page rendering.
      } finally {
        if (sample) discard(sample);
        if (scrubRender === controller) scrubRender = null;
      }
    };
    if (rendered.has(number)) void load();
    else scrubTimer = setTimeout(load, Math.max(0, 42 - (performance.now() - scrubStarted)));
  }

  function save() {
    if (!doc) return;
    return api('novel_progress_save', { id, chapterIdx: 0, page: activePage - 1, percent: lastShown() / doc.numPages }).catch(() => {});
  }

  function fail(error) {
    if (!alive) return;
    status.textContent = bookStorageError(locale, error?.message) || w.error;
    status.hidden = false;
  }

  function discard(buffer) { buffer.width = buffer.height = 0; }

  function clearCache() {
    ++generation;
    for (const buffer of rendered.values()) discard(buffer);
    rendered.clear();
    failed.clear();
    for (const page of slots.keys()) removeSlot(page);
    shown=0;
  }

  function removeSlot(page) {
    const slot=slots.get(page);
    if (!slot) return;
    comic.forget(page);
    pair.forget(page);
    slots.delete(page);
    slot.remove();
  }

  function pdfHistoryPosition() {
    return doc && { chapterIdx: 0, charOffset: 0, page: activePage - 1, percent: lastShown() / doc.numPages };
  }

  function pdfHistoryView() {
    return alive && !closing && rendered.has(activePage) && !filmstrip.scrubbing && !host.hasAttribute('data-reader-opening')
      ? [activePage, zoom, Math.round(stage.scrollTop), Math.round(stage.scrollLeft)].join(':') : null;
  }

  function* visiblePdfSentences(number, passages) {
    const sheet = slots.get(number)?.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    if (!sheet?.height || !sheet.width) return;
    let index = 0;
    for (const passage of passages) {
      const locator = index++;
      const visible = passage.fragments.length && passage.fragments.every(({line}) => {
        const left = sheet.left + (line.x - line.w / 2) * sheet.width;
        const top = sheet.top + (line.y - line.h / 2) * sheet.height;
        return left >= frame.left - 1 && left + line.w * sheet.width <= frame.right + 1 &&
          top >= frame.top - 1 && top + line.h * sheet.height <= frame.bottom + 1;
      });
      if (!visible) { yield null; continue; }
      for (const {start,text} of historySentences(passage.text)) {
        yield {key: `0:${number}:${locator}:${start}`, text, chapterIdx: 0, charOffset: 0, page: number - 1};
      }
    }
  }

  function recordPdfHistory(history) {
    const view = pdfHistoryView(), number = activePage;
    if (view == null || !sampler.observe(view)) return;
    const pages = strip ? [number] : pagesAt(number);
    for (const page of nativeHistory.keys()) if (!pages.includes(page)) nativeHistory.delete(page);
    const sources = pages.map(page => {
      const recognized = comic.historyPassages(page);
      return recognized?.length ? recognized : nativeHistory.get(page);
    });
    const unread = pages[sources.findIndex(source => !source)];
    if (!unread) {
      if (historyBuffer?.view !== view || sources.some((source, i) => source !== historyBuffer.sources[i])) {
        sampler.restartIterator();
        historyBuffer = {view, sources, parts: (function* () {
          for (const [i, source] of sources.entries()) yield* visiblePdfSentences(pages[i], source);
        })()};
      }
      sampler.drain(history, historyBuffer.parts);
    } else if (!historyReads) {
      historyReads = studyPage(unread, true).then(result => {
        if (!result || activePage !== number || !alive || closing) return;
        const lines = repairNativeColumns(result.native, [], result.aspect);
        nativeHistory.set(unread, comicPassages(lines, result.aspect, {withWords:false}));
      }).catch(() => {}).finally(() => { historyReads = undefined; });
    }
  }

  async function studyPage(number, textOnly = false) {
    const page = await doc.getPage(number);
    if (!alive) return null;
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1600 / Math.max(size.width, size.height) });
    if (textOnly) {
      const { items, styles } = await page.getTextContent().catch(() => ({ items: [], styles: {} }));
      const native = items.filter(item => item.transform && /[\p{L}\p{N}\p{P}\p{S}\p{Co}\0]/u.test(item.str || '')).map(item => {
        const [a, b, c, d] = viewport.transform;
        const [ea, eb, ec, ed, px, py] = item.transform;
        const vertical = item.dir === 'ttb' || !!styles[item.fontName]?.vertical;
        const angle = Math.atan2(b * ea + d * eb, a * ea + c * eb);
        const cross = Math.hypot(ec, ed) * viewport.scale;
        const length = Math.abs(vertical ? item.height : item.width) * viewport.scale;
        const w = vertical ? cross : length, h = vertical ? length : cross;
        const [cx, cy] = viewport.convertToViewportPoint(px, py);
        const ascent = styles[item.fontName]?.ascent;
        const along = vertical ? cross*.12 : w/2;
        const across = vertical ? h/2 : h*(.5-(Number.isFinite(ascent)?ascent:.82));
        return { text:item.str, x:(cx+Math.cos(angle)*along-Math.sin(angle)*across)/viewport.width,
          y:(cy+Math.sin(angle)*along+Math.cos(angle)*across)/viewport.height,
          w:w/viewport.width, h:h/viewport.height, font:cross/viewport.height,
          native:true, eol:!!item.hasEOL, vertical, angle:angle*180/Math.PI };
      }).filter(item => item.w>0 && item.h>0);
      return { native, aspect:viewport.width/viewport.height };
    }
    const buffer = document.createElement('canvas');
    buffer.width = Math.ceil(viewport.width);
    buffer.height = Math.ceil(viewport.height);
    const task = page.render({ canvas: buffer, canvasContext: buffer.getContext('2d', { alpha: false }), viewport, background: '#fff' });
    studyRenders.add(task);
    task.onContinue = resume => {
      const whenVisible = () => {
        if (!alive || !studyRenders.has(task)) return;
        if (job?.number === activePage && !rendered.has(activePage)) requestIdleCallback(whenVisible, { timeout: 70 });
        else resume();
      };
      requestIdleCallback(whenVisible, { timeout: 70 });
    };
    try {
      await task.promise;
      if (!alive) { discard(buffer); return null; }
      return { canvas: buffer };
    } catch (error) {
      discard(buffer);
      if (alive) throw error;
      return null;
    } finally {
      studyRenders.delete(task);
    }
  }

  function releaseJob() {
    if (!job) return;
    const previous = job;
    job = null;
    previous.task?.cancel();
  }

  const isWide = page => (sizes.get(page)?.aspect||typical)>1.15;
  /* the pages on screen in a paged mode: one, or two side by side */
  const pageLabel = () => doc ? `${activePage}${lastShown()>activePage?'–'+lastShown():''} / ${doc.numPages}` : '';
  function pagesAt(page) {
    return mode().double&&doc?pdfSpread(page,doc.numPages,{cover:prefs().cover,wide:isWide}):[page];
  }

  const pageInset = () => host.classList.contains('nr-fullscreen') ? 0 : 16;

  function pageSize(number) {
    const aspectOf=page=>sizes.get(page)?.aspect||typical, aspect=aspectOf(number);
    if (strip) return strip.sizes[number];
    const padding=2*pageInset(), across=pagesAt(number).reduce((sum,page)=>sum+aspectOf(page),0);
    const height=Math.max(1,Math.min(stage.clientHeight-padding,(stage.clientWidth-padding)/across))*zoom;
    return {width:height*aspect,height};
  }

  function scrollAxis() {
    const key=mode().vertical?'scrollTop':'scrollLeft';
    const viewport=mode().vertical?stage.clientHeight:stage.clientWidth;
    const max=Math.max(0,(strip?.extent||0)-viewport);
    return {key,viewport,max};
  }

  function position() {
    const {key,max}=scrollAxis();
    return mode().reverse?max-stage[key]:stage[key];
  }

  function stripEdge() {
    if (!strip) return;
    const point=position();
    if (point<2) return 'start';
    if (scrollAxis().max-point<2) return 'end';
  }

  function setPosition(value) {
    const {key,max}=scrollAxis();
    const point=Math.min(Math.max(0,value),max);
    stage[key]=mode().reverse?max-point:point;
  }

  function centerPage(number,fraction=.5) {
    const {viewport}=scrollAxis();
    setPosition(strip.offsets[number]+(strip.offsets[number+1]-strip.offsets[number])*fraction-viewport/2);
  }

  function jumpToPage(number) {
    const {viewport}=scrollAxis();
    const length=strip.offsets[number+1]-strip.offsets[number];
    const inset=pageInset();
    if (length>=viewport-2*inset) setPosition(strip.offsets[number]-inset);
    else centerPage(number);
  }

  function placeSlot(page) {
    const slot=slots.get(page);
    const {width,height}=pageSize(page);
    slot.style.width=`${width}px`;
    slot.style.height=`${height}px`;
    const railWidth=rail.clientWidth, railHeight=rail.clientHeight;
    let left=(railWidth-width)/2, top=(railHeight-height)/2;
    if (strip) {
      if (mode().vertical) top=strip.offsets[page];
      else left=mode().reverse?strip.extent-strip.offsets[page]-width:strip.offsets[page];
    } else {
      const spread=pagesAt(page);
      if (spread.length>1) {
        /* the two pages meet in the middle of the pair, whichever is wider */
        const other=pageSize(spread.find(n=>n!==page)).width;
        const isLeft=(page===spread[0])!==mode().reverse;
        left=(railWidth-width-other)/2+(isLeft?0:other);
      }
    }
    slot.style.left=`${left}px`;
    slot.style.top=`${top}px`;
  }

  function makeSlot(page) {
    const slot=document.createElement('div');
    slot.className='nv-pdf-sheet';
    slot.dataset.pdfSheet=page;
    slots.set(page,slot);
    rail.append(slot);
    placeSlot(page);
    return slot;
  }

  function updateRail(keepPosition=true) {
    if (!doc) return;
    const axis=mode();
    const previous=strip, old=previous&&keepPosition?position():0;
    const start=previous?.offsets[activePage]||0;
    const length=previous?(previous.offsets[activePage+1]-start):0;
    const anchor=length?Math.max(0,Math.min(1,(old+scrollAxis().viewport/2-start)/length)):.5;
    const inset=pageInset();
    strip=axis.continuous?pdfStrip(sizes,stage.clientWidth,stage.clientHeight,zoom,prefs().widthLimit,axis.vertical,doc.numPages,typical,inset):null;
    const size=pageSize(activePage), across=strip?0:pagesAt(activePage).reduce((sum,page)=>sum+pageSize(page).width,0);
    const totalWidth=strip?(axis.vertical?strip.cross:strip.extent):across+2*inset;
    const totalHeight=strip?(axis.vertical?strip.extent:strip.cross):size.height+2*inset;
    rail.style.width=`${Math.ceil(Math.max(stage.clientWidth,totalWidth))}px`;
    rail.style.height=`${Math.ceil(Math.max(stage.clientHeight,totalHeight))}px`;
    for (const page of slots.keys()) placeSlot(page);
    if (strip&&keepPosition) centerPage(activePage,anchor);
  }

  function display(page,buffer) {
    const slot=slots.get(page)||makeSlot(page);
    if (slot.firstElementChild===buffer) return;
    if (slot.firstElementChild) comic.forget(page);
    const overlay=document.createElement('div');
    overlay.className='nv-comic-layer';
    slot.replaceChildren(buffer,overlay);
    comic.present(page,overlay);
    pair.decorate(page,slot);
    if (page===activePage) {
      if (Number(scrubSlot.dataset.previewPage) === page) clearScrubImage();
      status.hidden=true;
      button('favorite').disabled=false;
      if (!removeEntryProgress) {
        removeEntryProgress = showReadingProgress(readerUI, locale, {
          page, pages: doc.numPages, percent: page / doc.numPages, cover: entryCover, glass
        });
        stopReadingTime = trackPdfReadingTime(api, id, cancellation.signal, host,
          { position: pdfHistoryPosition, capture: recordPdfHistory,
            view: pdfHistoryView,
            reset: () => { sampler.reset(); historyBuffer = undefined; } });
      }
    }
    if (!strip&&shown&&!pagesAt(page).includes(shown)&&motion()) {
      const offset=(mode().reverse?-1:1)*direction*12;
      const translate=mode().vertical?`0 ${offset}px`:`${offset}px 0`;
      slot.animate([{opacity:.55,translate},{opacity:1,translate:'0 0'}],{id:'nr-pdf-turn',duration:160,easing:'ease-out'});
    }
    if (!strip&&page===pagesAt(page).at(-1)) shown=page;
  }

  function visiblePages() {
    if (!strip) return pagesAt(activePage);
    const start=position(), first=pdfStripPage(strip,start), last=pdfStripPage(strip,start+scrollAxis().viewport);
    return Array.from({length:last-first+1},(_,i)=>first+i);
  }

  function paint() {
    const visible=visiblePages();
    for (const page of slots.keys()) if (!visible.includes(page)) removeSlot(page);
    for (const page of visible) {
      if (rendered.has(page)) display(page,rendered.get(page));
      else if (strip&&!slots.has(page)) makeSlot(page);
    }
    if (!strip) for (const page of visible) if (slots.has(page)) placeSlot(page);
    glass.refreshBackdrop();
    return visible;
  }

  function evict() {
    let pixels=pair.pixels();
    const keys=[...rendered.keys()].sort((a,b)=>Number(slots.has(b))-Number(slots.has(a))||
      Number(wanted.includes(b))-Number(wanted.includes(a))||Math.abs(a-activePage)-Math.abs(b-activePage));
    for (const page of keys) {
      const canvas=rendered.get(page);
      pixels+=canvas.width*canvas.height;
      if (!slots.has(page)&&(!wanted.includes(page)||pixels>54_000_000)) {
        rendered.delete(page);
        discard(canvas);
      }
    }
  }

  async function render(number) {
    const request = { number, generation, task: null };
    job = request;
    let buffer;
    try {
      const page = await doc.getPage(number);
      if (!alive || request !== job || request.generation !== generation) return;
      const original=page.getViewport({scale:1});
      if (!sizes.has(number)) {
        const aspect=original.width/original.height;
        sizes.set(number,{aspect});
        if (strip?Math.abs(aspect-typical)>.0001:visiblePages().includes(number)) updateRail();
      }
      const size=pageSize(number);
      const viewport=page.getViewport({scale:size.width/original.width});
      const density=Math.min(devicePixelRatio||1,2,Math.sqrt(8_000_000/(viewport.width*viewport.height)));
      buffer=document.createElement('canvas');
      buffer.width=Math.max(1,Math.floor(viewport.width*density));
      buffer.height=Math.max(1,Math.floor(viewport.height*density));
      request.task=page.render({canvas:buffer,canvasContext:buffer.getContext('2d',{alpha:false}),viewport,
        transform:[density,0,0,density,0,0],background:'#fff'});
      await request.task.promise;
      if (!alive || request!==job || request.generation!==generation) return;
      rendered.set(number,buffer);
    } catch {
      if (!alive || request!==job || request.generation!==generation) return;
      failed.add(number);
      if (number===activePage) fail();
    } finally {
      if (buffer&&rendered.get(number)!==buffer) discard(buffer);
      if (job===request) {
        job=null;
        draw();
      }
    }
  }

  function draw() {
    if (!doc||!alive||closing) return;
    cancelIdleCallback(idle);
    const visible=paint();
    filmstrip.sync(activePage, doc.numPages, mode());
    wanted=[activePage,...visible.filter(page=>page!==activePage)];
    /* two pages are turned at a time: keep the next pair ready even with a small preload */
    for (let offset=1;offset<=prefs().preload+(mode().double&&prefs().preload?2:0);offset++) {
      for (const page of [activePage+offset*direction,activePage-offset*direction]) {
        if (page>=1&&page<=doc.numPages&&!wanted.includes(page)) wanted.push(page);
      }
    }
    evict();
    if (job&&(job.generation!==generation||!wanted.includes(job.number)||
        (!rendered.has(activePage)&&!visible.includes(job.number)))) releaseJob();
    if (job) return;
    const next=wanted.find(page=>!rendered.has(page)&&!failed.has(page));
    if (next===undefined) return;
    if (visible.includes(next)) void render(next);
    else if ([...rendered.values()].reduce((n,c)=>n+c.width*c.height,0)<46_000_000) {
      idle=requestIdleCallback(()=>{ if (alive&&!job&&wanted.includes(next)) void render(next); },{timeout:240});
    }
  }

  function updateControls() {
    pageField.value=activePage;
    pageField.disabled=!doc;
    button('previous').disabled=!doc||activePage<=1;
    button('next').disabled=!doc||lastShown()>=doc.numPages;
    button('fit').textContent=Math.round(zoom*100)+'%';
    button('smaller').disabled=!doc||zoom<=.5;
    button('larger').disabled=!doc||zoom>=3;
    button('fit').disabled=!doc;
    button('favorite').disabled=!rendered.has(activePage);
    indicator.hidden=!doc||!prefs().pageNumber;
    indicator.textContent=pageLabel();
    const horizontalReverse=mode().reverse;
    button('previous').textContent=mode().vertical?'⌃':horizontalReverse?'›':'‹';
    button('next').textContent=mode().vertical?'⌄':horizontalReverse?'‹':'›';
  }

  function queueSave() {
    clearTimeout(timer);
    timer=setTimeout(save,320);
  }

  function autoAdvance() {
    clearTimeout(autoTimer);
    if (!alive||host.inert||!doc||!prefs().auto||lastShown()>=doc.numPages||glass.menuOpen||document.hidden) return;
    autoTimer=setTimeout(()=>{
      if (!gesture&&!filmstrip.scrubbing&&!host.querySelector('.nv-comic-study:not([hidden])')) turn(1);
      else autoAdvance();
    },prefs().interval*1000);
  }

  function selectPage(target) {
    if (target===activePage) return;
    direction=Math.sign(target-activePage);
    sampler.reset();
    historyBuffer = undefined;
    activePage=target;
    comic.page(target);
    updateControls();
    queueSave();
    autoAdvance();
  }

  const lastShown=()=>strip||!doc?activePage:pagesAt(activePage).at(-1);
  /* one page forward or back; a pair turns as one */
  function turn(step) { if (doc) go(step>0?lastShown()+1:activePage-1); }

  function go(next) {
    if (!doc) return;
    stopWheel();
    const target=pagesAt(Math.max(1,Math.min(doc.numPages,Math.trunc(Number(next)||activePage))))[0];
    if (target!==activePage) filmstrip.cancelPending();
    selectPage(target);
    failed.delete(activePage);
    if (!strip) updateRail(false);
    if (strip) jumpToPage(activePage);
    else stage.scrollTo(0,0);
    draw();
    queueSave();
    autoAdvance();
  }

  function viewportAnchor(x,y) {
    const stageRect=stage.getBoundingClientRect();
    const page=typeof x==='number'&&typeof y==='number'
      ? Number(document.elementFromPoint(x,y)?.closest('[data-pdf-sheet]')?.dataset.pdfSheet)||activePage : activePage;
    const slot=slots.get(page);
    const rect=slot?.getBoundingClientRect();
    if (!rect) return null;
    const px=x??stageRect.left+stageRect.width/2, py=y??stageRect.top+stageRect.height/2;
    return {page,u:(px-rect.left)/rect.width,v:(py-rect.top)/rect.height,
      x:px-stageRect.left,y:py-stageRect.top};
  }

  function resize(nextZoom,anchor=viewportAnchor(),edge) {
    if (!doc) return;
    zoom=Math.max(.5,Math.min(3,nextZoom));
    filmstrip.cancelInteraction();
    clearScrubImage();
    stopWheel();
    updateControls();
    clearCache();
    releaseJob();
    updateRail(true);
    if (edge&&strip) setPosition(edge==='start'?0:scrollAxis().max);
    else if (anchor&&(strip||pagesAt(activePage).includes(anchor.page))) {
      const size=pageSize(anchor.page);
      const anchorSlot=makeSlot(anchor.page);
      const left=parseFloat(anchorSlot.style.left), top=parseFloat(anchorSlot.style.top);
      stage.scrollTo(Math.max(0,left+anchor.u*size.width-anchor.x),Math.max(0,top+anchor.v*size.height-anchor.y));
    }
    comic.dismiss();
    draw();
  }

  function stopWheel() {
    cancelAnimationFrame(wheelFrame);
    wheelFrame=0;
    wheelTarget=undefined;
  }

  function followScroll() {
    if (!strip) return;
    cancelAnimationFrame(positionFrame);
    positionFrame=requestAnimationFrame(()=>{
      if (!alive||!strip) return;
      const {max,viewport}=scrollAxis(), point=position();
      const page=point<2?1:max-point<2?doc.numPages:pdfStripPage(strip,point+viewport/2);
      selectPage(page);
      draw();
    });
  }

  function scrollByWheel(delta) {
    const {max}=scrollAxis();
    wheelTarget=Math.min(max,Math.max(0,(wheelTarget??position())+delta));
    if (!motion()) {setPosition(wheelTarget);wheelTarget=undefined;return;}
    if (wheelFrame) return;
    const step=()=>{
      wheelFrame=0;
      if (wheelTarget===undefined) return;
      const point=position(), distance=wheelTarget-point;
      if (Math.abs(distance)<2) {setPosition(wheelTarget);wheelTarget=undefined;return;}
      setPosition(point+distance*.34);
      wheelFrame=requestAnimationFrame(step);
    };
    wheelFrame=requestAnimationFrame(step);
  }

  function onWheel(event) {
    if (!doc||event.ctrlKey||event.metaKey) return;
    const vertical=mode().vertical;
    const scale=event.deltaMode===1?16:event.deltaMode===2?(vertical?stage.clientHeight:stage.clientWidth):1;
    const delta=(vertical?event.deltaY:(Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY))*scale;
    if (!delta) return;
    if (strip) {
      event.preventDefault();
      const horizontalGesture=!vertical&&Math.abs(event.deltaX)>Math.abs(event.deltaY);
      scrollByWheel(delta*prefs().speed*(horizontalGesture&&mode().reverse?-1:1));
      return;
    }
    const overflow=event.deltaX?stage.scrollWidth-stage.clientWidth:stage.scrollHeight-stage.clientHeight;
    if (zoom>1&&overflow>2) return;
    event.preventDefault();
    const now=performance.now();
    if (now-wheelTurn>250||Math.sign(wheelSum)!==Math.sign(delta)) wheelSum=0;
    wheelSum+=delta*prefs().speed;
    if (Math.abs(wheelSum)<50||now-wheelTurn<72) return;
    const step=Math.sign(wheelSum);
    wheelSum=0;
    wheelTurn=now;
    turn(step);
  }

  function clockText() {
    if (!prefs().info) return;
    const time=new Intl.DateTimeFormat(locale||'zh',{hour:'2-digit',minute:'2-digit'}).format(new Date());
    const percent=windowAction?nativePercent:Number.isFinite(battery?.level)?Math.round(battery.level*100):null;
    clock.textContent=Number.isFinite(percent)?`${time} · ${percent}%`:time;
  }

  function updateClock() {
    clock.hidden=!prefs().info;
    clearInterval(clockTimer);
    clearInterval(batteryTimer);
    if (!prefs().info) return;
    clockText();
    clockTimer=setInterval(clockText,15000);
    if (windowAction) {
      const read=()=>api('novel_pdf_battery',{}).then(result=>{
        if (!alive||!prefs().info) return;
        nativePercent=result.percent;
        clockText();
      }).catch(()=>{});
      void read();
      batteryTimer=setInterval(read,60000);
    } else if (!battery) navigator.getBattery?.().then(value=>{
      if (!alive||!value||battery) return;
      battery=value;
      value.addEventListener('levelchange',clockText,{signal:cancellation.signal});
      clockText();
    }).catch(()=>{});
  }

  let windowRestore;
  function setFullscreen(next, { closingReader = false } = {}) {
    if (fullscreen === next) return windowRestore;
    const anchor = alive && doc ? viewportAnchor() : null;
    const edge = stripEdge();
    const pageAtStart = activePage, modeAtStart = prefs().mode, zoomAtStart = zoom;
    fullscreen = next;
    button('fullscreen').textContent = next ? reader.unfull : reader.full;

    function applyLayout() {
      // A page turn or layout change during native restoration supersedes the old anchor.
      const sameView = activePage === pageAtStart && prefs().mode === modeAtStart && zoom === zoomAtStart;
      const point = sameView ? anchor : alive && doc ? viewportAnchor() : null;
      const boundary = sameView ? edge : stripEdge();
      host.classList.toggle('nr-fullscreen', next);
      if (alive && doc) resize(zoom, point && { ...point, x: stage.clientWidth / 2, y: stage.clientHeight / 2 }, boundary);
    }

    async function changeWindow() {
      try {
        if (windowAction) await requestReaderFullscreen(windowAction, next);
        else if (next && !host.inert) {
          await shell.requestFullscreen?.();
          if ((!fullscreen || host.inert) && document.fullscreenElement === shell) await document.exitFullscreen();
        } else if (!next && document.fullscreenElement === shell) {
          await document.exitFullscreen();
          await settleReaderViewport();
        }
      } catch { /* The reader can still fill the application window. */ }
    }

    if (next) {
      applyLayout();
      return changeWindow();
    }

    const restore = changeWindow().finally(() => {
      if (windowRestore !== restore) return;
      windowRestore = undefined;
      if (!fullscreen && !closingReader && !closing && alive) applyLayout();
    });
    windowRestore = restore;
    return restore;
  }

  const savedPanel=host.querySelector('[data-pdf-favorites]');
  const savedRows=host.querySelector('[data-pdf-saved]');
  let savedUrls=[], imagesRequest=0;
  function releaseSavedUrls() {
    for (const url of savedUrls) URL.revokeObjectURL(url);
    savedUrls=[];
  }
  async function refreshFavorites() {
    const request=++imagesRequest;
    try {
      const images=await pdfFavorites.list(id);
      if (!alive||request!==imagesRequest) return;
      releaseSavedUrls();
      savedRows.replaceChildren();
      if (!images.length) {savedRows.textContent=settingsLabels.empty;return;}
      for (const {page,blob} of images) {
        const row=document.createElement('div');
        const url=URL.createObjectURL(blob);
        savedUrls.push(url);
        row.className='nv-pdf-saved-row';
        const jump=document.createElement('button');
        jump.type='button';
        const image=document.createElement('img');
        image.src=url;
        image.alt='';
        image.loading='lazy';
        jump.append(image,document.createTextNode(` ${w.page} ${page}`));
        jump.onclick=()=>{go(page);setMenu(false);};
        const download=document.createElement('a');
        download.href=url;
        download.download=`${String(title||'PDF').replace(/[\\/:*?"<>|]/g,'_').slice(0,80)}-${page}.jpg`;
        download.textContent=settingsLabels.download;
        const remove=document.createElement('button');
        remove.type='button';
        remove.textContent=settingsLabels.remove;
        remove.onclick=()=>pdfFavorites.remove(id,page).then(refreshFavorites).catch(()=>toast?.(settingsLabels.failed));
        row.append(jump,download,remove);
        savedRows.append(row);
      }
    } catch { if (alive) savedRows.textContent=settingsLabels.failed; }
  }

  function favorite(page=activePage) {
    const canvas=rendered.get(page);
    if (!canvas) return;
    canvas.toBlob(async blob=>{
      if (!blob||!alive) return;
      try {
        await pdfFavorites.put(id,page,blob);
        if (alive) {toast?.(settingsLabels.saved);if (savedPanel.open) void refreshFavorites();}
      } catch { if (alive) toast?.(settingsLabels.failed); }
    },'image/jpeg',.92);
  }

  function endGesture(event) {
    if (gesture?.id!==event.pointerId) return;
    const state=gesture;
    gesture=null;
    clearTimeout(state.timer);
    if (state.pair) pair.press(false);
    else if (state.held) resize(state.zoom,state.anchor);
    autoAdvance();
  }

  function onSettings(before) {
    const next=prefs();
    shell.dataset.pdfMode=next.mode;
    shell.style.setProperty('--nv-pdf-filter',pdfImageFilter(next));
    glass.refreshBackdrop();
    comic.setPreload(next.preload);
    if (before.mode!==next.mode||(mode().double&&before.cover!==next.cover)||(strip&&before.widthLimit!==next.widthLimit)) {
      stopWheel();
      clearCache();
      releaseJob();
      strip=null;
      if (doc) go(activePage);
    } else draw();
    if (before.info!==next.info) updateClock();
    if (before.systemBars!==next.systemBars) setFullscreen(!next.systemBars);
    updateControls();
    autoAdvance();
  }

  let closing;
  function exit(animate = true) {
    if (animate === false) return finishExit();
    if (closing || !alive) return closing;
    beginExit?.();
    const restore = setFullscreen(false, { closingReader: true });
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
    alive=false;
    glass.destroy();
    removeEntryProgress?.();
    const timeSaved = stopReadingTime?.();
    clearTimeout(timer);
    clearTimeout(autoTimer);
    clearTimeout(gesture?.timer);
    clearTimeout(clickTimer);
    clearInterval(clockTimer);
    clearInterval(batteryTimer);
    stopWheel();
    cancelAnimationFrame(positionFrame);
    cancelAnimationFrame(resizeFrame);
    releaseSavedUrls();
    const progressSaved = save();
    if (fullscreen) void setFullscreen(false, { closingReader: true });
    host.classList.remove('nr-fullscreen');
    cancellation.abort();
    previewScrub(null);
    clearScrubImage();
    for (const task of studyRenders) task.cancel();
    cancelIdleCallback(idle);
    releaseJob();
    clearCache();
    loading?.destroy().catch(()=>{});
    if (timeSaved) return timeSaved.then(() => onExit(progressSaved));
    onExit(progressSaved);
  }

  const signal=cancellation.signal;
  const refreshSettings=bindPdfSettings(host,settings,settingsLabels,onSettings,signal);
  button('exit').onclick=exit;
  host.querySelector('[data-reader-action="exit"]').onclick=exit;
  button('previous').onclick=()=>turn(-1);
  button('next').onclick=()=>turn(1);
  button('smaller').onclick=()=>resize(zoom/1.25);
  button('larger').onclick=()=>resize(zoom*1.25);
  button('fit').onclick=()=>resize(1);
  button('favorite').onclick=()=>favorite();
  button('fullscreen').onclick=()=>{
    const before=prefs();
    settings.assign({systemBars:fullscreen});
    refreshSettings();
    onSettings(before);
  };
  button('image-reset').onclick=()=>{
    const before=prefs();
    settings.assign({brightness:pdfDefaults.brightness,contrast:pdfDefaults.contrast,saturation:pdfDefaults.saturation,invert:false});
    refreshSettings();
    onSettings(before);
  };
  pageField.onchange=()=>go(pageField.value);
  savedPanel.addEventListener('toggle',()=>{if (savedPanel.open) void refreshFavorites();},{signal});
  function setMenu(open) {
    glass.setMenu(open);
    if (open) {
      clearTimeout(clickTimer);
      comic.dismiss();
    }
    autoAdvance();
  }
  trigger.onclick=()=>setMenu(!glass.menuOpen);
  bindReaderLookupSettings(readerUI,{open:key=>lookupHost.settings(key).catch(error=>toast?.(String(error?.message||error))),closeMenu:()=>setMenu(false),signal});

  stage.addEventListener('wheel',onWheel,{passive:false,signal});
  stage.addEventListener('scroll',()=>{
    comic.scrolled();
    followScroll();
  },{passive:true,signal});
  stage.addEventListener('pointerdown',event=>{
    if (!doc||event.button!==0||event.target.closest('.nv-comic-line-hit,.nv-comic-adjust,input,button,form')) return;
    stopWheel();
    suppressClick=false;
    const state=gesture={id:event.pointerId,x:event.clientX,y:event.clientY,position:strip?position():0,
      left:stage.scrollLeft,top:stage.scrollTop,zoom};
    // 有对照版本时长按显示另一版（按住模式）或切换（点按模式），不再长按放大
    if (pair.holds()) state.timer=setTimeout(()=>{
      if (gesture!==state) return;
      state.held=state.pair=true;
      suppressClick=true;
      pair.press(true);
    },HOLD_DELAY);
    else if (prefs().holdZoom) state.timer=setTimeout(()=>{
      if (gesture!==state) return;
      state.held=true;
      suppressClick=true;
      state.anchor=viewportAnchor(prefs().zoomAt==='pointer'?state.x:undefined,prefs().zoomAt==='pointer'?state.y:undefined);
      resize(Math.max(zoom,Math.min(3,zoom*1.8)),state.anchor);
    },460);
  },{signal});
  window.addEventListener('pointermove',event=>{
    if (gesture?.id!==event.pointerId||gesture.held) return;
    const dx=event.clientX-gesture.x, dy=event.clientY-gesture.y;
    if (Math.hypot(dx,dy)<6&&!suppressClick) return;
    clearTimeout(gesture.timer);
    suppressClick=true;
    if (event.pointerType==='touch') return;
    if (strip) setPosition(gesture.position-(mode().vertical?dy:dx)*(mode().reverse?-1:1));
    else if (zoom>1) stage.scrollTo(gesture.left-dx,gesture.top-dy);
  },{signal});
  window.addEventListener('pointerup',endGesture,{signal});
  window.addEventListener('pointercancel',endGesture,{signal});
  stage.addEventListener('click',event=>{
    if (!doc||suppressClick||glass.menuOpen||event.target.closest('.nv-comic-line-hit,.nv-comic-adjust,input,button,form')) return;
    const rect=stage.getBoundingClientRect();
    const point=mode().vertical?(event.clientY-rect.top)/rect.height:(event.clientX-rect.left)/rect.width;
    const side=point<.27?-1:point>.73?1:0;
    clearTimeout(clickTimer);
    if (!side || !prefs().click) {
      if (!mode().continuous && event.detail < 2) {
        if (prefs().doubleZoom && event.target.closest('.nv-pdf-sheet')) clickTimer=setTimeout(filmstrip.toggle,320);
        else filmstrip.toggle();
      }
      return;
    }
    const step=side*(mode().reverse?-1:1)*(prefs().reverse?-1:1);
    if (prefs().doubleZoom) clickTimer=setTimeout(()=>turn(step),320);
    else turn(step);
  },{signal});
  stage.addEventListener('dblclick',event=>{
    if (!doc||!prefs().doubleZoom||event.target.closest('.nv-comic-line-hit,input,button,form')) return;
    event.preventDefault();
    clearTimeout(clickTimer);
    resize(zoom===1?1.8:1,viewportAnchor(event.clientX,event.clientY));
  },{signal});
  stage.addEventListener('contextmenu',event=>{
    if (prefs().favoriteGesture!=='right') return;
    event.preventDefault();
    favorite(Number(event.target.closest('[data-pdf-sheet]')?.dataset.pdfSheet)||activePage);
  },{signal});
  stage.addEventListener('auxclick',event=>{
    if (event.button!==1||prefs().favoriteGesture!=='middle') return;
    event.preventDefault();
    favorite(Number(event.target.closest('[data-pdf-sheet]')?.dataset.pdfSheet)||activePage);
  },{signal});
  document.addEventListener('visibilitychange',autoAdvance,{signal});
  host.addEventListener('reader-visibilitychange',()=>{
    if (host.inert) {
      stopWheel();
      clearTimeout(clickTimer);
      filmstrip.cancelInteraction();
      clearScrubImage();
    } else if (doc) filmstrip.sync(activePage, doc.numPages, mode());
    autoAdvance();
  },{signal});
  window.addEventListener('resize',()=>{
    cancelAnimationFrame(resizeFrame);
    if (windowRestore || closing) return;
    resizeFrame=requestAnimationFrame(()=>{if (doc && !windowRestore && !closing) resize(zoom,undefined,stripEdge());});
  },{signal});
  window.addEventListener('keydown',event=>{
    if (closing||host.inert||event.defaultPrevented) return;
    if (event.key==='Escape') {
      event.preventDefault();
      if (glass.menuOpen) setMenu(false);
      else if (comic.close()) return;
      else if (fullscreen) {
        const before=prefs();
        settings.assign({systemBars:true});
        refreshSettings();
        onSettings(before);
      } else exit();
      return;
    }
    if (event.target.closest?.('input,select,textarea,[contenteditable=true]')||event.ctrlKey||event.metaKey||event.altKey) return;
    const step={PageDown:1,PageUp:-1,ArrowRight:mode().reverse?-1:1,ArrowLeft:mode().reverse?1:-1,ArrowDown:1,ArrowUp:-1}[event.key];
    if (step) {event.preventDefault();turn(step);}
    else if (event.key==='Home'||event.key==='End') {event.preventDefault();go(event.key==='Home'?1:doc?.numPages);}
  },{signal});
  onSettings(pdfDefaults);
  (async () => {
    loading = format === 'comic' ? await openPictureDocument(api, id, locale) : await loadPdf(api, id, () => alive, fail);
    if (!loading) return;
    loading.onPassword = updatePassword => {
      onOpeningPage?.show(null);
      status.hidden = true;
      unlock.hidden = false;
      const field = unlock.querySelector('input');
      field.focus();
      unlock.onsubmit = event => {
        event.preventDefault();
        const password = field.value;
        field.value = '';
        unlock.hidden = true;
        updatePassword(password);
      };
    };
    doc = await loading.promise;
    if (!alive) return;
    host.querySelector('[data-pdf-count]').textContent = ' / ' + doc.numPages;
    pageField.max = doc.numPages;
    updateControls();
    comic.count(doc.numPages);
    const initial=Math.max(1,Math.min(doc.numPages,startPage+1));
    const first=await doc.getPage(initial);
    if (!alive) return;
    const viewport=first.getViewport({scale:1});
    typical=viewport.width/viewport.height;
    sizes.set(initial,{aspect:typical});
    if (!cover && !hasCover) entryCover = new Promise(resolve => {
      requestIdleCallback(() => {
        if (!alive) { resolve(''); return; }
        storeFirstPage(api, id, doc, () => alive, resolve).then(resolve, () => resolve(''));
      }, { timeout: 160 });
    });
    go(initial);
    if (onOpeningPage && !onOpeningPage.signal.aborted) {
      const sheet = slots.get(initial) || makeSlot(initial);
      const signal = AbortSignal.any([cancellation.signal, onOpeningPage.signal]);
      let sample;
      try {
        sample = await renderSample(initial, signal, 440, false);
        if (sample && !signal.aborted && !closing && activePage === initial) {
          sample.style.filter = pdfImageFilter(prefs());
          if (onOpeningPage.show({ canvas: sample, sheet })) sample = null;
        }
      } catch { /* The actual page can continue loading if the opening preview fails. */ }
      finally {
        if (sample) discard(sample);
        onOpeningPage.show(null);
      }
    }
  })().catch(error => {
    onOpeningPage?.show(null);
    fail(error);
  });

  return { exit, pairStats: () => pair.stats() };
}
