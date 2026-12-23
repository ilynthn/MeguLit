// SPDX-License-Identifier: GPL-3.0-or-later
const glyphs = {
  menu: '<path d="M5 7h14M5 12h14"/><circle cx="6" cy="17" r="1"/><circle cx="12" cy="17" r="1"/><circle cx="18" cy="17" r="1"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  toc: '<path d="M9 5h11M9 12h11M9 19h11M4 5h.1M4 12h.1M4 19h.1"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  type: '<path d="M3 18 7.5 6 12 18m-7.2-4h5.3m9 4v-4a2.5 2.5 0 0 0-5 0v2a2 2 0 0 0 4.5 0"/>',
  book: '<path d="M12 6a7 7 0 0 0-8-1v13a7 7 0 0 1 8 1 7 7 0 0 1 8-1V5a7 7 0 0 0-8 1Zm0 0v13"/>',
  notes: '<path d="M5 4h11l3 3v13H5zm3 6h8m-8 4h8m-8 3h4"/>',
  marks: '<path d="M6 20V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v15l-6-4z"/>',
  full: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  unfull: '<path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5"/>',
  language: '<path d="M3 5h10M8 3v2m-4 3c2 3 4 5 7 6M11 5c0 4-3 8-8 10m10 5 4-9 4 9m-7-2h6"/>',
  slide: '<rect x="4" y="4" width="12" height="16" rx="2"/><path d="M19 5v14m-6-7H7m2-2-2 2 2 2"/>',
  curl: '<path d="M6 4h12v10l-5 6H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm7 16v-5a1 1 0 0 1 1-1h4"/>',
  fade: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="m13 7-4 6h4l-2 4"/>',
  scroll: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  custom: '<path d="M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-5 1v4"/>',
  voice: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  look: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>'
};

export const readerIcon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + glyphs[name] + '</svg>';

export const readerLabels = {
  zh: { typography:'字体与排版', menu:'阅读菜单', search:'在图书中搜索', themes:'主题与设置', notes:'摘要', full:'全屏阅读', unfull:'退出全屏', singleLang:'单语', dualLang:'双语', pairs:'语言对', script:'中文字形', scriptHans:'简体字形', scriptHant:'繁体字形', counterpartAfter:'对照在后', counterpartFirst:'对照在前', style:'翻页方式', auto:'跟随软件', custom:'自定义', less:'小', more:'大', slide:'滑动', curl:'卷页', fade:'快速淡入淡出', scroll:'滚动', spread:'页数布局', writing:'文字方向', writingH:'横排', writingV:'竖排', presets:['原始','安静','纸张','粗体','平静','专注'], noMatches:'书中没有匹配的内容', results:n=>`${n} 条结果`, configure:'自定义阅读设置', translation:'双语翻译方式', trEdition:'零延迟翻译', trGoogle:'谷歌翻译', trModel:'本地模型', trApi:'API 翻译', noLocalTranslation:'库中没有匹配的中文版。', apiNotConfigured:'请先在软件的翻译设置中配置 API。', translationUnavailable:'当前翻译方式暂时不可用。', end:'退出阅读' },
  ja: { typography:'フォントと組版', menu:'読書メニュー', search:'本の中を検索', themes:'テーマと設定', notes:'抜粋', full:'全画面で読む', unfull:'全画面を終了', singleLang:'原文のみ', dualLang:'対訳', pairs:'言語の組み合わせ', script:'中国語の字体', scriptHans:'簡体字で表示', scriptHant:'繁体字で表示', counterpartAfter:'対訳を後に', counterpartFirst:'対訳を先に', style:'ページの切り替え', auto:'アプリに合わせる', custom:'カスタム', less:'小', more:'大', slide:'スライド', curl:'ページをめくる', fade:'短いフェード', scroll:'スクロール', spread:'ページ構成', writing:'文字の向き', writingH:'横書き', writingV:'縦書き', presets:['標準','静か','紙','太字','穏やか','集中'], noMatches:'一致する箇所がありません', results:n=>`${n} 件`, configure:'読書設定をカスタマイズ', translation:'対訳の方式', trEdition:'遅延なしの対訳', trGoogle:'Google 翻訳', trModel:'ローカルモデル', trApi:'API 翻訳', noLocalTranslation:'ライブラリに対応する中国語版がありません。', apiNotConfigured:'アプリの翻訳設定で API を設定してください。', translationUnavailable:'現在の翻訳方式は利用できません。', end:'読書を終了' },
  en: { typography:'Fonts and typesetting', menu:'Reading menu', search:'Search this book', themes:'Theme and settings', notes:'Excerpts', full:'Full-screen reading', unfull:'Exit full screen', singleLang:'Original only', dualLang:'Bilingual', pairs:'Language pair', script:'Chinese script', scriptHans:'Simplified script', scriptHant:'Traditional script', counterpartAfter:'Translation after', counterpartFirst:'Translation first', style:'Page transitions', auto:'Follow app', custom:'Customize', less:'A−', more:'A+', slide:'Slide', curl:'Page curl', fade:'Quick fade', scroll:'Scroll', spread:'Page layout', writing:'Text direction', writingH:'Horizontal', writingV:'Vertical', presets:['Original','Quiet','Paper','Bold','Calm','Focus'], noMatches:'No matches in this book', results:n=>`${n} results`, configure:'Custom reading settings', translation:'Bilingual translation mode', trEdition:'Zero-latency translation', trGoogle:'Google Translate', trModel:'Local model', trApi:'API translation', noLocalTranslation:'There is no matching Chinese edition in your library.', apiNotConfigured:'Set up an API in the app’s translation settings.', translationUnavailable:'This translation mode is currently unavailable.', end:'Exit reader' }
};

const progressText = {
  zh: { title: '阅读进度', switched: '已切换章节', chapter: n => `第 ${n} 章`, page: (n, total) => `第 ${n} / ${total} 页` },
  ja: { title: '読書の進捗', switched: '章を移動しました', chapter: n => `第${n}章`, page: (n, total) => `${n} / ${total} ページ` },
  en: { title: 'Reading progress', switched: 'Chapter changed', chapter: n => `Chapter ${n}`, page: (n, total) => `Page ${n} of ${total}` }
};

function coverAccent(cover) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(cover, 0, 0, 24, 24);
  const { data } = context.getImageData(0, 0, 24, 24);
  const groups = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = (r >> 6) * 16 + (g >> 6) * 4 + (b >> 6);
    const group = groups.get(key) || { score: 0, count: 0, r: 0, g: 0, b: 0 };
    group.score += .35 + (Math.max(r, g, b) - Math.min(r, g, b)) / 100;
    group.count++;
    group.r += r;
    group.g += g;
    group.b += b;
    groups.set(key, group);
  }
  const main = [...groups.values()].sort((a, b) => b.score - a.score)[0];
  return main ? `rgb(${['r', 'g', 'b'].map(key => Math.round(main[key] / main.count)).join(' ')})` : '';
}

export function showReadingProgress(root, locale, options) {
  const { cover, glass } = options;
  const text = Object.hasOwn(progressText, locale) ? progressText[locale] : progressText.zh;
  const format = new Intl.NumberFormat(locale || 'zh', { style: 'percent' });
  const card = document.createElement('div');
  card.className = 'nr-entry-progress';
  card.setAttribute('role', 'status');
  card.innerHTML = `<span class="nr-entry-wash" aria-hidden="true"></span><span class="nr-entry-icon" aria-hidden="true">${readerIcon('book')}</span>
    <div class="nr-entry-text"><span></span><strong></strong><small hidden></small></div>
    <span class="nr-entry-percent"></span><span class="nr-entry-track" aria-hidden="true"></span>`;
  const title = card.querySelector('.nr-entry-text > span');
  const heading = card.querySelector('strong');
  const section = card.querySelector('small');
  const percentage = card.querySelector('.nr-entry-percent');
  let chapterMotion;
  let dismiss;
  function present({ page, pages, chapter, chapterTitle, percent, switched }) {
    const value = Math.min(1, Math.max(0, percent));
    title.textContent = switched ? text.switched : text.title;
    heading.textContent = [chapter && text.chapter(chapter), text.page(page, pages)].filter(Boolean).join(' · ');
    section.hidden = !chapterTitle;
    section.textContent = chapterTitle || '';
    percentage.textContent = format.format(value);
    card.style.setProperty('--nr-entry-fill', value * 100 + '%');
  }
  present(options);
  root.append(card);
  const releaseGlass = glass?.registerSurface(card);
  let ready = setTimeout(start, 210);
  function restartDismissal() {
    clearTimeout(dismiss);
    if (card.classList.contains('is-leaving')) {
      card.dataset.entryRevived = '';
      card.classList.remove('is-leaving');
    }
    dismiss = setTimeout(() => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { remove(); return; }
      card.classList.add('is-leaving');
      dismiss = setTimeout(remove, 290);
    }, 3600);
  }
  function start() {
    if (!card.isConnected || card.hasAttribute('data-entry-ready')) return;
    clearTimeout(ready);
    card.dataset.entryReady = '';
    restartDismissal();
  }
  if (cover) {
    Promise.resolve(cover).then(async url => {
      if (!url || !card.isConnected) return;
      const image = new Image();
      image.alt = '';
      image.referrerPolicy = 'no-referrer';
      image.src = url;
      await image.decode();
      if (!card.isConnected) return;
      const icon = card.querySelector('.nr-entry-icon');
      const late = card.hasAttribute('data-entry-ready');
      icon.toggleAttribute('data-entry-cover-late', late);
      icon.replaceChildren(image);
      icon.classList.add('has-cover');
      if (!late) {
        try {
          const accent = coverAccent(image);
          if (accent) card.style.setProperty('--nr-entry-cover-color', accent);
        } catch { /* Keep the cover when its pixels are unavailable. */ }
      }
    }).catch(() => {}).finally(start);
  } else start();
  function remove() {
    clearTimeout(ready);
    clearTimeout(dismiss);
    chapterMotion?.cancel();
    releaseGlass?.();
    card.remove();
  }
  remove.update = status => {
    if (!card.isConnected) return false;
    present(status);
    if (card.hasAttribute('data-entry-ready')) {
      restartDismissal();
      if (matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)').matches) {
        chapterMotion?.cancel();
        chapterMotion = heading.animate([{ opacity: .55, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' }], { duration: 185, easing: 'ease-out' });
      }
    }
    return true;
  };
  return remove;
}

let readerWindowChange = Promise.resolve();

export function settleReaderViewport() {
  return new Promise(resolve => {
    let quiet;
    function finish() {
      clearTimeout(quiet);
      clearTimeout(deadline);
      window.removeEventListener('resize', resized);
      resolve();
    }

    function resized() {
      clearTimeout(quiet);
      quiet = setTimeout(finish, 65);
    }

    // The native command can return before WebView receives the final restored bounds.
    const deadline = setTimeout(finish, 250);
    window.addEventListener('resize', resized);
    resized();
  });
}

export function requestReaderFullscreen(windowAction, fullscreen) {
  const request = readerWindowChange.then(async () => {
    await windowAction(fullscreen ? 'fullscreen_on' : 'fullscreen_off');
    if (!fullscreen) await settleReaderViewport();
  });
  readerWindowChange = request.catch(() => {});
  return request;
}

const historyBatchSize = 12;
const historyTextLimit = 800;

// A paragraph without a terminator is one unit. Oversize units are omitted rather than counted as several sentences.
export function* historySentences(source) {
  let start = 0;
  const stops = /(?:[。！？!?]+|\.(?=\s|$)|\n+)[」』】）”’"']*/gu;
  function part(end) {
    if (end - start > historyTextLimit) return null;
    const text = source.slice(start, end);
    return /[\p{L}\p{N}]/u.test(text) ? { start, end, text } : null;
  }
  for (const match of source.matchAll(stops)) {
    const end = match.index + match[0].length;
    const value = part(end);
    if (value) yield value;
    start = end;
  }
  if (start < source.length) {
    const value = part(source.length);
    if (value) yield value;
  }
}

// Spend only time observed on this viewport. Limit DOM range work per tick even when revisiting previously read text.
export function createPassageSampler() {
  let view, last, budget = 0, pending;
  function observe(key, now = performance.now()) {
    if (key !== view || last === undefined || now - last > 2500) {
      view = key; budget = 0; pending = undefined; last = now; return false;
    }
    budget = Math.min(historyTextLimit, budget + Math.max(0, now - last) * 12 / 1000);
    last = now;
    return true;
  }
  function drain(history, iterator) {
    for (let i = 0; i < historyBatchSize && history.room(); i++) {
      const step = pending || iterator.next();
      if (step.done) return true;
      const row = step.value;
      if (!row) continue;
      const size = history.seen(row.key) ? 0 : [...row.text.replace(/\s+/gu, '')].length;
      if (size > budget) { pending = step; return false; }
      pending = undefined;
      if (history.passage(row)) budget -= size;
    }
    return false;
  }
  return { observe, drain, restartIterator() { pending = undefined; }, reset() { last = undefined; pending = undefined; } };
}

export function createNovelHistory(api, id, position, bilingual = false) {
  const sessionId = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
  const startedAt = Math.floor(Date.now() / 1000);
  const queued = new Map();
  const known = new Map();
  let enabled = false;
  let endedAt = startedAt, seconds = 0, characters = 0, sequence = 0;
  let batch, writing, finalPosition;
  void api('novel_history_status', {}).then(result => { enabled = result?.enabled === true; }).catch(() => {});
  function time(delta, chars = 0) {
    seconds += delta;
    characters += chars;
    endedAt = Math.floor(Date.now() / 1000);
  }
  function passage(row) {
    if (!enabled || queued.size >= 60 || !/[\p{L}\p{N}]/u.test(row.text)) return false;
    const previous = known.get(row.key);
    if (previous !== undefined && (previous || !row.translation)) return false;
    const translation = (row.translation || '').slice(0, historyTextLimit).replace(/[\uD800-\uDBFF]$/, '');
    queued.set(row.key, { ...row, translation, readAt: Math.floor(Date.now() / 1000) });
    known.set(row.key, translation);
    if (known.size > 2048) known.delete(known.keys().next().value);
    endedAt = Math.floor(Date.now() / 1000);
    if (queued.size >= historyBatchSize && !writing) flush();
    return previous === undefined;
  }
  function flush() {
    if (writing) return writing;
    if (!batch) {
      const passages = [...queued.values()].slice(0, historyBatchSize);
      if (!seconds && !characters && !passages.length) return;
      for (const row of passages) queued.delete(row.key);
      batch = { id, seconds, characters,
        history: { sessionId, sequence: ++sequence, startedAt, endedAt, progress: finalPosition ?? position(), passages, bilingual, measured: true } };
      seconds = characters = 0;
    }
    writing = api('novel_event', batch).then(result => {
      batch = undefined;
      if (result?.historyEnabled === false) { enabled = false; queued.clear(); }
      return true;
    }, () => false).finally(() => { writing = undefined; });
    return writing;
  }
  async function finish(snapshot) {
    finalPosition = snapshot;
    let retried = false;
    for (let pending = flush(); pending; pending = flush()) {
      if (await pending) { retried = false; continue; }
      if (retried) break;
      retried = true;
    }
  }
  return { enabled: () => enabled, seen: key => known.has(key), room: () => queued.size < 60, time, passage, flush, finish };
}

// Match the game's three-minute maximum between signs of reading. Suspended timers do not earn time.
export function createReadingClock() {
  let view, last, until;
  function sample(key, now = performance.now()) {
    const gap = now - last;
    const delta = last !== undefined && gap >= 0 && gap <= 5000
      ? Math.max(0, Math.min(now, until) - last) : 0;
    if (key == null) { last = undefined; view = undefined; return delta; }
    if (last === undefined || view !== key || gap > 5000) until = now + 180000;
    last = now;
    view = key;
    return delta;
  }
  return { sample };
}

export function trackPdfReadingTime(api, id, signal, host, historyOptions) {
  const clock = createReadingClock();
  let active;
  let elapsed = 0;
  let pending;
  const history = historyOptions && createNovelHistory(api, id, historyOptions.position);
  let saveAt = performance.now() + 30000;
  function sample() {
    const now = performance.now();
    const view = !host.inert && !document.hidden && document.hasFocus() ? (historyOptions?.view ? historyOptions.view() : true) : null;
    const delta = clock.sample(view, now);
    active = view != null && delta > 0;
    elapsed += delta;
    if (history && elapsed >= 1000) {
      const seconds = Math.floor(elapsed / 1000);
      history.time(seconds);
      elapsed -= seconds * 1000;
    }
    if (view == null) historyOptions?.reset?.();
    return now;
  }
  function flush() {
    const seconds = Math.floor(elapsed / 1000);
    if (history) {
      if (seconds > 0) { elapsed -= seconds * 1000; history.time(seconds); }
      return history.flush();
    }
    if (!pending && seconds > 0) {
      elapsed -= seconds * 1000;
      pending = api('novel_event', { id, seconds }).catch(() => {
        elapsed += seconds * 1000;
      }).finally(() => { pending = undefined; });
    }
    return pending;
  }
  sample();
  const timer = setInterval(() => {
    const now = sample();
    if (active && history?.enabled()) historyOptions.capture(history);
    else historyOptions?.reset?.();
    if (now < saveAt) return;
    saveAt = now + 30000;
    flush();
  }, 1000);
  window.addEventListener('focus', sample, { signal });
  window.addEventListener('blur', sample, { signal });
  host.addEventListener('reader-visibilitychange', () => {
    sample();
    if (host.inert) flush();
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    sample();
    if (document.hidden) flush();
  }, { signal });
  window.addEventListener('pagehide', () => {
    sample();
    flush();
  }, { signal });
  return () => {
    clearInterval(timer);
    sample();
    if (history) { flush(); return history.finish(); }
    return pending ? pending.then(flush) : flush();
  };
}

export const themes = ['white', 'quiet', 'cream', 'bold', 'green', 'night'];
export const pageTurns = ['slide', 'curl', 'fade', 'scroll'];

/* 点读设置（2026-12-06，店主：底部胶囊和右下角控件「太乱了完全不知道该干啥」）：书页上原来有两套控件，
   点读层的胶囊（翻译 / 学习 / 语音 / MeguLit / 外观 / 收起）浮在书页上，阅读菜单在右下角。现在胶囊的四个入口并进阅读菜单，
   作为「点读设置」一组，点哪个就在那一页打开点读的设置面板（和游戏里的 Alt+T 同一个面板）；阅读页上不再另外浮一个胶囊。 */
const lookupText = {
  zh: { title: '点读设置', translate: '翻译', learn: '学习', voice: '语音', misc: '外观' },
  ja: { title: '辞書カードの設定', translate: '翻訳', learn: '学習', voice: '音声', misc: '外観' },
  en: { title: 'Lookup settings', translate: 'Translate', learn: 'Study', voice: 'Voice', misc: 'Appearance' }
};
const lookupIcons = { translate: 'language', learn: 'book', voice: 'voice', misc: 'look' };

export function lookupTools(locale, esc) {
  const text = Object.hasOwn(lookupText, locale) ? lookupText[locale] : lookupText.zh;
  return `<section class="nr-lookup-tools" aria-label="${esc(text.title)}"><h3 class="nr-menu-caption">${esc(text.title)}</h3>
    <div class="nr-lookup-grid">${Object.keys(lookupIcons).map(key =>
      `<button type="button" class="nr-lookup-tab" data-lookup-tab="${key}">${readerIcon(lookupIcons[key])}<span>${esc(text[key])}</span></button>`).join('')}</div></section>`;
}

/* 阅读菜单里点了「点读设置」的某一项：先收起阅读菜单，再打开点读设置面板的那一页 */
export function bindReaderLookupSettings(root, { open, closeMenu, signal }) {
  root.addEventListener('click', event => {
    const key = event.target.closest('[data-lookup-tab]')?.dataset.lookupTab;
    if (!key) return;
    closeMenu();
    open(key);
  }, { signal });
}

export function readerMenu(labels, w, esc, content, extra = '') {
  const row = (action, name, icon = action) =>
    `<button type="button" class="nr-menu-row" data-reader-action="${action}"><span${action === 'toc' ? ' data-reader-progress' : ''}>${esc(name)}</span>${readerIcon(icon)}</button>`;
  const tool = (action, name) =>
    `<button type="button" class="nr-menu-tool" data-reader-action="${action}" title="${esc(name)}" aria-label="${esc(name)}">${readerIcon(action)}</button>`;
  return `${readerExitButton(labels.end, esc)}
  <div class="nr-menu">
    <nav class="nr-menu-list" data-reader-menu hidden inert aria-label="${esc(labels.menu)}">
      ${content ?? `${row('toc', w.toc)}${row('search', labels.search)}${row('type', labels.themes)}${row('notes', labels.notes)}
      <div class="nr-menu-trio">${tool('full', labels.full)}${tool('language', labels.dualLang)}${tool('marks', w.marks)}</div>`}${extra}
    </nav>
    <button type="button" class="nr-menu-trigger" data-reader-action="menu" aria-expanded="false" aria-label="${esc(labels.menu)}" title="${esc(labels.menu)}">${readerIcon('menu')}</button>
  </div>`;
}

export function readerExitButton(label, esc) {
  const text = esc(label);
  return `<button type="button" class="nr-exit-trigger" data-reader-action="exit" aria-label="${text}" title="${text}">${readerIcon('close')}</button>`;
}

export const translationModes = { edition: 'trEdition', google: 'trGoogle', model: 'trModel', api: 'trApi' };

export function readerCustomSettings(mode, labels, w, esc, showRuby, allowTranslation, allowRuby) {
  const buttons = Object.entries(translationModes).map(([value, label]) =>
    `<button type="button" data-setting="translationSource" data-value="${value}" aria-pressed="${value === mode}">${esc(labels[label])}</button>`);
  return `<div class="nr-panel-head"><b>${esc(labels.configure)}</b></div>
    <div class="nr-settings nr-panel-body">
      <button type="button" class="nr-ruby-switch" role="switch" aria-checked="${showRuby}" data-reader-ruby ${allowRuby ? '' : 'disabled'}>
        <span>${esc(w.ruby)}</span><span class="nr-ruby-track" aria-hidden="true"></span>
      </button>
      ${allowTranslation ? `<div class="nr-translation-settings">
        <span id="nr-translation-label">${esc(labels.translation)}</span>
        <div class="nr-translation-choice" role="group" aria-labelledby="nr-translation-label">${buttons.join('')}</div>
      </div>` : ''}
      <button class="nr-custom nr-custom-back" type="button">${esc(labels.themes)}</button>
    </div>`;
}

export function syncReaderRange(input, value) {
  input.value = String(value);
  const fraction = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min));
  const fill = fraction * 100 + '%';
  input.style.setProperty('--v', fill);
  input.style.setProperty('--range-fill', fill);
}

export function readerSettings(prefs, papers, labels, w, esc) {
  const option = (key, value, title, current, icon = '') =>
    `<button type="button" data-setting="${key}" data-value="${value}" aria-pressed="${current === value}">${icon ? readerIcon(icon) : ''}<span>${esc(title)}</span></button>`;
  const pop = (name, icon, content) => `<details class="nr-setting-pop"><summary aria-label="${esc(name)}" title="${esc(name)}">${readerIcon(icon)}</summary><div class="nr-setting-options">${content}</div></details>`;
  return `<div class="nr-panel-head"><b>${esc(labels.themes)}</b></div>
    <div class="nr-settings nr-panel-body">
      <div class="nr-setting-top">
        <div class="nr-font-step"><button data-font-step="-1" type="button" aria-label="${esc(w.fontSize + ' −')}">${esc(labels.less)}</button><button data-font-step="1" type="button" aria-label="${esc(w.fontSize + ' +')}">${esc(labels.more)}</button></div>
        <div class="nr-setting-pop-group" ${prefs.dir === 'v' ? 'hidden' : ''}>
          ${pop(labels.style, 'scroll', pageTurns.map(turn => option('turn', turn, labels[turn], prefs.turn, turn)).join(''))}
        </div>
      </div>
      <label class="nr-font-slider">${readerIcon('type')}<input type="range" min="15" max="30" step="1" value="${prefs.size}" aria-label="${esc(w.fontSize)}" data-reader-size><output>${prefs.size}px</output></label>
      <div class="nr-layout-choice nr-writing-choice" role="group" aria-label="${esc(labels.writing)}">
        ${option('writing','h',labels.writingH,prefs.dir === 'v' ? 'v' : 'h')}${option('writing','v',labels.writingV,prefs.dir === 'v' ? 'v' : 'h')}
      </div>
      <div class="nr-layout-choice nr-spread-choice" role="group" aria-label="${esc(labels.spread)}" ${prefs.dir === 'h' ? '' : 'hidden'}>
        ${option('spread','auto',w.auto,prefs.spread)}${option('spread','single',w.singlePage,prefs.spread)}${option('spread','double',w.doublePage,prefs.spread)}
      </div>
      <div class="nr-presets">${themes.map((theme, i) => `<button type="button" data-setting="paper" data-value="${theme}" aria-pressed="${prefs.paper === theme}" style="--sample-paper:${papers[theme].paper};--sample-ink:${papers[theme].ink};--sample-weight:${theme === 'bold' ? 700 : 400}"><span lang="ja" aria-hidden="true">あ<small>ア</small></span><span>${esc(labels.presets[i])}</span></button>`).join('')}</div>
      <button type="button" class="nr-custom" data-setting="typography">${readerIcon('type')}${esc(labels.typography)}</button>
      <button type="button" class="nr-custom" data-setting="custom">${readerIcon('custom')}${esc(labels.custom)}</button>
    </div>`;
}
