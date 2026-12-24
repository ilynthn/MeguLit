// SPDX-License-Identifier: GPL-3.0-or-later
/* 漫画日中对照：找到这本的另一个语言版本，逐页匹配后叠在原页上，按住或点按随时切换。
   页面只在本机解码和比对（web/comic-pair-match.js），签名和匹配结果缓存在本机 IndexedDB，不上传。 */
import { bookStorageError } from './novel-i18n.js';
import { MATCH_VERSION, grayFromRGBA, pageSignature, storableSignature } from './comic-pair-match.js';

const SIGNATURE_SIDE = 320;
const settingsKey = 'megulit-comic-pair-settings';
const defaults = Object.freeze({ mode: 'hold', key: 'KeyC', translated: false });
const modes = ['hold', 'toggle'];
/* 阅读器已经占用的键（翻页、首尾页、关闭）和会触发按钮、焦点的键，不能设成对照键 */
const reserved = new Set(['Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End',
  'Space', 'Enter', 'NumpadEnter', 'Tab', 'Backspace', 'Delete', 'ContextMenu', 'CapsLock']);
const modifier = /^(?:Control|Alt|Meta|OS|Shift)(?:Left|Right)?$/;
export const HOLD_DELAY = 260;
const ALT_PIXELS = 24_000_000;
const ALT_ITEMS = 8;

const strings = {
  zh: { section: '日中对照', ja: '日文', zh: '汉化', switch: '切换日文 / 汉化', version: '对照版本', auto: '自动匹配', none: '不对照',
    autoFound: '自动找到：{title}', autoMissing: '库里没找到这本的另一个语言版本，可以在上面手动指定', manual: '手动指定：{title}',
    mode: '切换方式', hold: '按住显示', toggle: '点按切换', key: '快捷键', press: '请按一个键…', conflict: '{key} 已用于翻页或关闭，换一个键',
    translated: '默认显示汉化', matching: '正在逐页匹配 {done}/{total}', matched: '已匹配 {count}/{total} 页', failed: '匹配失败：{reason}',
    waiting: '正在匹配…', missing: '这一页没有对应的{other}页', pages: '{count} 页', tagJa: '日文', tagZh: '中文',
    loadFailed: '对照页读取失败：{reason}', remote: '有一本在 NAS 或网盘上：匹配要把两本每页各读一遍，点「开始匹配」后才读取', start: '开始匹配',
    remoteWaiting: 'NAS 或网盘上的漫画，在菜单里点「开始匹配」后对照', reasons: { gone: '这本已不在库里', unreadable: '有页面读不出来（文件损坏或格式不支持）',
      remoteFailed: '连不上 NAS 或网盘', generic: '读取或比对页面时出错' } },
  ja: { section: '日中対照', ja: '日本語', zh: '中国語', switch: '日本語版 / 中国語版を切り替え', version: '対照する版', auto: '自動で探す', none: '対照しない',
    autoFound: '自動で見つかりました：{title}', autoMissing: 'ライブラリに別言語版が見つかりません。上で手動で指定できます', manual: '手動で指定：{title}',
    mode: '切り替え方', hold: '押している間だけ', toggle: '押すたびに切り替え', key: 'ショートカット', press: 'キーを押してください…', conflict: '{key} はページ送りや終了に使われています。別のキーを選んでください',
    translated: '最初から中国語版を表示', matching: 'ページを照合中 {done}/{total}', matched: '{total} ページ中 {count} ページを照合', failed: '照合に失敗しました：{reason}',
    waiting: '照合中…', missing: 'このページに対応する{other}のページはありません', pages: '{count} ページ', tagJa: '日本語', tagZh: '中国語',
    loadFailed: '対照ページを読み込めませんでした：{reason}', remote: 'リモートライブラリの本があります。照合には両方の全ページを読み込むため、「照合を開始」を押すまで読み込みません', start: '照合を開始',
    remoteWaiting: 'リモートライブラリの本です。メニューの「照合を開始」で対照できます', reasons: { gone: 'この本はライブラリにありません', unreadable: '読み込めないページがあります（ファイルの破損か未対応の形式）',
      remoteFailed: 'リモートライブラリに接続できません', generic: 'ページの読み込みか照合中にエラーが発生しました' } },
  en: { section: 'Japanese / Chinese', ja: 'Japanese', zh: 'Chinese', switch: 'Switch between Japanese and Chinese', version: 'Paired edition', auto: 'Find automatically', none: 'No pairing',
    autoFound: 'Found automatically: {title}', autoMissing: 'No other-language edition found in your library. Pick one above.', manual: 'Chosen by you: {title}',
    mode: 'Switch by', hold: 'Holding', toggle: 'Pressing to toggle', key: 'Shortcut', press: 'Press a key…', conflict: '{key} turns pages or closes the reader. Choose another key.',
    translated: 'Show Chinese by default', matching: 'Matching pages {done}/{total}', matched: '{count} of {total} pages matched', failed: 'Matching failed: {reason}',
    waiting: 'Matching…', missing: 'No {other} page matches this one', pages: '{count} pages', tagJa: 'Japanese', tagZh: 'Chinese',
    loadFailed: 'Could not load the paired page: {reason}', remote: 'One book is in a remote library. Matching reads every page of both books, so nothing is read until you choose Start matching.', start: 'Start matching',
    remoteWaiting: 'Remote library book: choose Start matching in the menu to pair pages', reasons: { gone: 'This book is no longer in the library', unreadable: 'Some pages cannot be read (damaged file or unsupported format)',
      remoteFailed: 'Cannot reach the remote library', generic: 'Something went wrong while reading or matching pages' } },
};
const text = (template, values) => template.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');

export function comicPairLabels(locale) { return strings[locale] || strings.zh; }

/* 错误码翻成人话（三语），不把 INVALID_COMIC_PAGE 之类直接给用户看 */
export function pairErrorText(locale, error) {
  const code = String(error?.message || error || '');
  const reasons = comicPairLabels(locale).reasons;
  const storage = bookStorageError(locale, code.match(/[A-Z][A-Z_]+/)?.[0]);
  if (storage) return storage;
  if (/NOVEL_NOT_FOUND/.test(code)) return reasons.gone;
  if (/HOSTED|NETWORK|FETCH|ECONN|TIMEOUT/i.test(code)) return reasons.remoteFailed;
  if (/INVALID_COMIC_PAGE|NOVEL_FILE_TOO_LARGE|NOVEL_EPUB_DAMAGED|NOVEL_EMPTY|InvalidPDF|EncodingError|decode/i.test(code)) return reasons.unreadable;
  return reasons.generic;
}

export function keyName(code) {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return 'Num ' + code.slice(6);
  return { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';',
    Quote: "'", Comma: ',', Period: '.', Slash: '/' }[code] || code;
}

/* 对照键能不能用：返回 true，或者冲突的原因 */
export function keyAllowed(code) {
  if (!code || reserved.has(code) || modifier.test(code)) return false;
  return true;
}

export function readPairSettings() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(settingsKey)); } catch {}
  return {
    mode: modes.includes(saved?.mode) ? saved.mode : defaults.mode,
    key: typeof saved?.key === 'string' && keyAllowed(saved.key) ? saved.key : defaults.key,
    translated: typeof saved?.translated === 'boolean' ? saved.translated : defaults.translated,
  };
}

function writePairSettings(values) {
  try { localStorage.setItem(settingsKey, JSON.stringify(values)); } catch {}
}

export function comicPairMenu(locale, esc) {
  const w = comicPairLabels(locale);
  return `<section class="nv-pair-menu" data-pair-menu hidden>
    <p class="nr-menu-caption">${esc(w.section)}</p>
    <label class="nv-pdf-setting"><span>${esc(w.version)}</span><select data-pair-choice></select></label>
    <p class="nv-pair-status" data-pair-status role="status"></p>
    <button type="button" class="nv-pair-start" data-pair-start hidden>${esc(w.start)}</button>
    <label class="nv-pdf-setting"><span>${esc(w.mode)}</span><select data-pair-setting="mode">
      ${modes.map(mode => `<option value="${mode}">${esc(w[mode])}</option>`).join('')}</select></label>
    <div class="nv-pdf-setting"><span>${esc(w.key)}</span><button type="button" class="nv-pair-key" data-pair-key></button></div>
    <label class="nv-pdf-setting"><span>${esc(w.translated)}</span><input type="checkbox" data-pair-setting="translated"></label>
  </section>`;
}

/* 本机缓存：页签名（每本书一份）和两本之间的匹配结果 */
let database;
function openCache() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('megulit-comic-pair', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('cache');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(() => null);
  return database;
}
async function cacheGet(key) {
  try {
    const db = await openCache();
    if (!db) return undefined;
    return await new Promise(resolve => {
      const request = db.transaction('cache').objectStore('cache').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
    });
  } catch { return undefined; }
}
async function cachePut(key, value) {
  try {
    const db = await openCache();
    db?.transaction('cache', 'readwrite').objectStore('cache').put(value, key);
  } catch {}
}

const idle = signal => new Promise(resolve => {
  const handle = requestIdleCallback(resolve, { timeout: 120 });
  signal.addEventListener('abort', () => { cancelIdleCallback(handle); resolve(); }, { once: true });
});

async function renderPage(doc, number, height) {
  const page = await doc.getPage(number);
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: height / size.height });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvas, canvasContext: canvas.getContext('2d', { alpha: false, willReadFrequently: true }), viewport, background: '#fff' }).promise;
  return canvas;
}

async function signatures(doc, key, signal, progress) {
  const cached = await cacheGet(key);
  if (Array.isArray(cached) && cached.length === doc.numPages) { progress(doc.numPages); return cached; }
  const list = [];
  for (let number = 1; number <= doc.numPages; number++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const page = await doc.getPage(number);
    const size = page.getViewport({ scale: 1 });
    const scale = SIGNATURE_SIDE / Math.max(size.width, size.height);
    const canvas = await renderPage(doc, number, size.height * scale);
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    list.push(storableSignature(pageSignature(grayFromRGBA(data, canvas.width, canvas.height))));
    canvas.width = canvas.height = 0;
    progress(number);
    await idle(signal);
  }
  void cachePut(key, list);
  return list;
}

function align(primary, other, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./comic-pair-worker.js', import.meta.url), { type: 'module' });
    const stop = () => { worker.terminate(); reject(new DOMException('Aborted', 'AbortError')); };
    signal.addEventListener('abort', stop, { once: true });
    worker.onmessage = ({ data }) => {
      signal.removeEventListener('abort', stop);
      worker.terminate();
      if (data.error) reject(Error(data.error)); else resolve(data.map);
    };
    worker.onerror = event => { signal.removeEventListener('abort', stop); worker.terminate(); reject(Error(event.message || 'worker')); };
    worker.postMessage({ primary, other });
  });
}

export function bindComicPair({ api, shell, readerUI, glass, locale, esc, id, openDocument, active, signal }) {
  const w = comicPairLabels(locale);
  const menu = readerUI.querySelector('[data-pair-menu]');
  const choice = menu?.querySelector('[data-pair-choice]');
  const status = menu?.querySelector('[data-pair-status]');
  const keyButton = menu?.querySelector('[data-pair-key]');
  const startButton = menu?.querySelector('[data-pair-start]');
  const reasonOf = error => pairErrorText(locale, error);
  const switcher = document.createElement('div');
  switcher.className = 'nv-pair-switch';
  switcher.hidden = true;
  switcher.setAttribute('role', 'group');
  switcher.setAttribute('aria-label', w.switch);
  switcher.innerHTML = `<button type="button" data-pair-show="ja" aria-pressed="true">${esc(w.ja)}</button><button type="button" data-pair-show="zh" aria-pressed="false">${esc(w.zh)}</button>`;
  readerUI.append(switcher);
  glass?.registerSurface?.(switcher);

  let settings = readPairSettings();
  let info = null;            // novel_comic_pair 的结果
  let primaryLanguage = 'ja';
  let map = null, failure = '';
  let progress = null;
  let restingAlt = false, held = false, capturing = false, waitingConsent = false, wasShowing = false;
  const consented = new Set();  // 用户点过「开始匹配」的远程书库配对
  let session;                // 当前这一对的加载和匹配
  const decorated = new Map();
  const altPages = new Map();
  let altDoc;

  const otherLanguage = () => primaryLanguage === 'zh' ? 'ja' : 'zh';
  const showing = () => !!info?.pair && restingAlt !== held;
  const visibleLanguage = () => showing() ? otherLanguage() : primaryLanguage;

  function restingFromSettings() {
    restingAlt = primaryLanguage === 'zh' ? !settings.translated : settings.translated;
  }

  function apply() {
    const view = showing() ? 'alt' : 'base';
    shell.dataset.pairView = view;
    if (showing() && !wasShowing) upgrade();
    wasShowing = showing();
    for (const button of switcher.querySelectorAll('[data-pair-show]')) {
      button.setAttribute('aria-pressed', String(button.dataset.pairShow === visibleLanguage()));
    }
    const zhButton = switcher.querySelector('[data-pair-show="zh"]');
    const pending = info?.pair && !map && !failure && progress;
    zhButton.textContent = pending ? `${w.zh} ${Math.floor(progress.done / Math.max(1, progress.total) * 100)}%` : w.zh;
  }

  function describe() {
    if (!menu) return;
    menu.hidden = !info;
    if (!info) return;
    const tag = language => language === 'zh' ? ` · ${w.tagZh}` : language === 'ja' ? ` · ${w.tagJa}` : '';
    const option = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`;
    choice.innerHTML = option('@auto', w.auto) + option('', w.none) + info.candidates.map(book =>
      option(book.id, book.title + tag(book.language) + (book.pages ? ' · ' + text(w.pages, { count: book.pages }) : ''))).join('');
    choice.value = info.pair?.manual ? info.pair.id : info.disabled ? '' : '@auto';
    let line;
    if (failure) line = text(w.failed, { reason: failure });
    else if (waitingConsent) line = w.remote;
    else if (info.pair && progress && !map) line = text(w.matching, progress);
    else if (info.pair && map) line = text(w.matched, { count: map.filter(Boolean).length, total: map.length });
    else if (info.pair) line = text(info.pair.manual ? w.manual : w.autoFound, { title: info.pair.title });
    else line = info.disabled ? '' : w.autoMissing;
    if (info.pair && (map || progress)) line = text(info.pair.manual ? w.manual : w.autoFound, { title: info.pair.title }) + '\n' + line;
    status.textContent = line;
    startButton.hidden = !waitingConsent;
    menu.querySelector('[data-pair-setting="mode"]').value = settings.mode;
    menu.querySelector('[data-pair-setting="translated"]').checked = settings.translated;
    if (!capturing) keyButton.textContent = keyName(settings.key);
  }

  function badge(slot, message) {
    const note = document.createElement('p');
    note.className = 'nv-pair-missing';
    note.textContent = message;
    slot.append(note);
  }

  /* 对照页的源图缓存：按像素预算淘汰，正在画的项（users > 0）不淘汰、不清空；
     被更高分辨率替换下来的旧项等用完再释放 */
  const free = item => item.promise.then(canvas => { canvas.width = canvas.height = 0; }, () => {});
  function trimAltPages() {
    let pixels = 0;
    const items = [...altPages.entries()].reverse();
    for (const [number, item] of items) {
      const size = item.canvas ? item.canvas.width * item.canvas.height : 0;
      pixels += size;
      if (item.users || (pixels <= ALT_PIXELS && altPages.size <= ALT_ITEMS)) continue;
      altPages.delete(number);
      pixels -= size;
      free(item);
    }
  }
  function acquire(number, height) {
    let item = altPages.get(number);
    if (!item || item.failed || item.height < height * .85) {
      if (item) { item.retired = true; if (!item.users) free(item); }
      const fresh = { height, users: 0, canvas: null, failed: false };
      fresh.promise = renderPage(altDoc, number, Math.min(3200, Math.ceil(height)))
        .then(canvas => { fresh.canvas = canvas; trimAltPages(); return canvas; }, error => { fresh.failed = true; throw error; });
      item = fresh;
    }
    altPages.delete(number);
    altPages.set(number, item);
    item.users++;
    return item;
  }
  function release(item) {
    item.users--;
    if (!item.users && item.retired) free(item);
    trimAltPages();
  }

  // 静止显示原版时，对照页先按一半分辨率画（只画屏幕上的页）；切到另一版时再补成全分辨率
  async function paintAlt(canvas, entry, current, quality) {
    const items = entry.parts.map(part => acquire(part.page, canvas.height * part.dst[3] / part.src[3] * (quality === 'full' ? 1 : .5)));
    try {
      const sources = await Promise.all(items.map(item => item.promise));
      if (current !== session || !canvas.isConnected) return;
      const context = canvas.getContext('2d', { alpha: false });
      const W = canvas.width, H = canvas.height;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, W, H);
      entry.parts.forEach((part, index) => {
        const image = sources[index];
        const sx = part.dst[2] * W / (part.src[2] * image.width), sy = part.dst[3] * H / (part.src[3] * image.height);
        context.save();
        context.beginPath();
        context.rect(part.clip[0] * W, part.clip[1] * H, part.clip[2] * W, part.clip[3] * H);
        context.clip();
        context.drawImage(image, part.dst[0] * W - part.src[0] * image.width * sx, part.dst[1] * H - part.src[1] * image.height * sy,
          image.width * sx, image.height * sy);
        context.restore();
      });
      canvas.dataset.pairQuality = quality;
      canvas.classList.add('is-ready');
    } finally {
      items.forEach(release);
    }
  }

  function paint(canvas, entry, quality) {
    const current = session;
    paintAlt(canvas, entry, current, quality).catch(error => {
      if (current !== session || !canvas.isConnected) return;
      // 读不出对照页是读取错误，不是「没有对应页」
      const slot = canvas.parentElement;
      clear(canvas);
      canvas.remove();
      badge(slot, text(w.loadFailed, { reason: reasonOf(error) }));
    });
  }

  function clear(element) {
    if (element.localName === 'canvas') element.width = element.height = 0;
  }

  function decorate(page, slot) {
    decorated.set(page, slot);
    for (const old of slot.querySelectorAll(':scope > .nv-pair-page, :scope > .nv-pair-missing')) {
      clear(old);
      old.remove();
    }
    if (!info?.pair) return;
    const buffer = slot.querySelector(':scope > canvas');
    if (!buffer) return;
    if (failure) return badge(slot, text(w.failed, { reason: failure }));
    if (waitingConsent) return badge(slot, w.remoteWaiting);
    if (!map) return badge(slot, w.waiting);
    const entry = map[page - 1];
    if (!entry) return badge(slot, text(w.missing, { other: w[otherLanguage()] }));
    const canvas = document.createElement('canvas');
    canvas.className = 'nv-pair-page';
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.dataset.pairPages = entry.parts.map(part => part.page).join(',');
    buffer.after(canvas);
    paint(canvas, entry, showing() ? 'full' : 'preview');
  }

  /* 阅读器移走离屏页时调用：放掉这一页的对照 canvas，不再持有这个格子 */
  function forget(page) {
    const slot = decorated.get(page);
    decorated.delete(page);
    for (const old of slot?.querySelectorAll(':scope > .nv-pair-page') || []) clear(old);
  }

  function upgrade() {
    for (const [page, slot] of decorated) {
      const canvas = slot.querySelector(':scope > .nv-pair-page[data-pair-quality="preview"]');
      if (canvas && map?.[page - 1]) paint(canvas, map[page - 1], 'full');
    }
  }

  function redecorate() {
    for (const [page, slot] of decorated) {
      if (!slot.isConnected) { forget(page); continue; }
      decorate(page, slot);
    }
  }

  function pixels() {
    let total = 0;
    for (const item of altPages.values()) if (item.canvas) total += item.canvas.width * item.canvas.height;
    for (const slot of decorated.values()) for (const canvas of slot.querySelectorAll(':scope > .nv-pair-page')) total += canvas.width * canvas.height;
    return total;
  }

  function stopSession() {
    session?.abort();
    session = null;
    for (const item of altPages.values()) { item.retired = true; if (!item.users) free(item); }
    altPages.clear();
    altDoc = null;
    map = null; failure = ''; progress = null; waitingConsent = false;
  }

  async function startSession() {
    stopSession();
    const pair = info?.pair;
    if (!pair) { apply(); describe(); redecorate(); return; }
    // 远程书库的书：自动配上的不先整本读取（也不弹 HTTP 同意框），等用户点「开始匹配」；手动指定的视为已同意
    const pairKey = info.self.id + '|' + pair.id;
    if ((pair.remote || info.self.remote) && !pair.manual && !consented.has(pairKey)) {
      waitingConsent = true;
      apply(); describe(); redecorate();
      return;
    }
    const controller = new AbortController();
    session = controller;
    const current = controller;
    const abort = AbortSignal.any([controller.signal, signal]);
    const loadings = [];
    abort.addEventListener('abort', () => { for (const loading of loadings) void Promise.resolve(loading.destroy?.()).catch(() => {}); }, { once: true });
    const open = async book => {
      const loading = await openDocument(book.id, book.format);
      if (!loading) throw new DOMException('Aborted', 'AbortError');
      loadings.push(loading);
      if (abort.aborted) void Promise.resolve(loading.destroy?.()).catch(() => {});
      loading.onPassword = () => loading.destroy?.();
      return { loading, doc: await loading.promise };
    };
    apply(); describe(); redecorate();
    try {
      const [primaryBook, otherBook] = await Promise.all([open(info.self), open(pair)]);
      if (session !== current) return;
      const primaryDoc = primaryBook.doc, otherDoc = otherBook.doc;
      altDoc = otherDoc;
      const total = primaryDoc.numPages + otherDoc.numPages;
      let base = 0;
      const report = done => {
        progress = { done: base + done, total };
        apply(); describe();
      };
      const keyOf = (book, doc) => `sig|${book.id}|${book.hash || ''}|${doc.numPages}|v${MATCH_VERSION}`;
      const primary = await signatures(primaryDoc, keyOf(info.self, primaryDoc), abort, report);
      base = primaryDoc.numPages;
      const other = await signatures(otherDoc, keyOf(pair, otherDoc), abort, report);
      // 签名用的那份原版文档用完就关；对照版本留着画对照页
      loadings.splice(loadings.indexOf(primaryBook.loading), 1);
      void Promise.resolve(primaryBook.loading.destroy?.()).catch(() => {});
      const mapKey = `map|${keyOf(info.self, primaryDoc)}|${keyOf(pair, otherDoc)}`;
      let result = await cacheGet(mapKey);
      if (!Array.isArray(result) || result.length !== primary.length) {
        result = await align(primary, other, abort);
        void cachePut(mapKey, result);
      }
      if (session !== current) return;
      map = result;
    } catch (error) {
      if (session !== current || error?.name === 'AbortError') return;
      failure = reasonOf(error);
    }
    apply(); describe(); redecorate();
  }

  async function refresh(request) {
    try {
      info = await api('novel_comic_pair', { id, ...request });
    } catch { info = null; }
    if (signal.aborted) return;
    primaryLanguage = info?.self?.language === 'zh' ? 'zh' : 'ja';
    switcher.hidden = !info?.pair;
    restingFromSettings();
    await startSession();
  }

  function save(changes) {
    settings = { ...settings, ...changes };
    writePairSettings(settings);
    describe();
  }

  function flip() {
    restingAlt = !restingAlt;
    apply();
  }

  /* 按住（鼠标长按、快捷键按住）：按住模式下显示另一版，松开回来；点按模式下每按一次切换 */
  function press(down) {
    if (!info?.pair) return;
    if (settings.mode === 'toggle') { if (down) flip(); return; }
    if (held === down) return;
    held = down;
    apply();
  }

  switcher.addEventListener('click', event => {
    const button = event.target.closest('[data-pair-show]');
    if (!button) return;
    held = false;
    restingAlt = button.dataset.pairShow !== primaryLanguage;
    apply();
  }, { signal });
  startButton?.addEventListener('click', () => {
    if (!info?.pair) return;
    consented.add(info.self.id + '|' + info.pair.id);
    void startSession();
  }, { signal });
  choice?.addEventListener('change', () => {
    const value = choice.value;
    void refresh(value === '@auto' ? { operation: 'auto' } : { operation: 'set', other: value });
  }, { signal });
  menu?.querySelector('[data-pair-setting="mode"]').addEventListener('change', event => {
    held = false;
    save({ mode: event.target.value });
    apply();
  }, { signal });
  menu?.querySelector('[data-pair-setting="translated"]').addEventListener('change', event => {
    save({ translated: event.target.checked });
    held = false;
    restingFromSettings();
    apply();
  }, { signal });
  keyButton?.addEventListener('click', () => {
    capturing = true;
    keyButton.textContent = w.press;
    keyButton.setAttribute('aria-pressed', 'true');
  }, { signal });

  addEventListener('keydown', event => {
    if (capturing) {
      event.preventDefault();
      event.stopImmediatePropagation();
      capturing = false;
      keyButton.removeAttribute('aria-pressed');
      if (event.code === 'Escape') { describe(); return; }
      if (!keyAllowed(event.code)) {
        describe();
        status.textContent = text(w.conflict, { key: keyName(event.code) });
        return;
      }
      save({ key: event.code });
      return;
    }
    if (!active() || !info?.pair || event.defaultPrevented || event.code !== settings.key) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input,select,textarea,[contenteditable=true]')) return;
    event.preventDefault();
    if (!event.repeat) press(true);
  }, { signal });
  addEventListener('keyup', event => {
    if (event.code !== settings.key || settings.mode !== 'hold') return;
    press(false);
  }, { signal });
  addEventListener('blur', () => { if (held) { held = false; apply(); } }, { signal });
  signal.addEventListener('abort', () => { stopSession(); switcher.remove(); }, { once: true });

  void refresh();

  return {
    decorate,
    forget,
    /* 对照占用的像素（源图缓存 + 屏幕上的对照 canvas），计入阅读器的像素预算 */
    pixels,
    stats: () => ({ slots: decorated.size, sources: altPages.size, pixels: pixels() }),
    /* 有对照版本时，画面上的长按归对照（不再长按放大） */
    holds: () => !!info?.pair,
    press,
    get showing() { return showing(); },
  };
}
