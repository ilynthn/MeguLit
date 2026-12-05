// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架统一搜索：书架顶部的搜索框输入后，本地书架、联网书源、自己设置的书源 / 书库 / 网站一起搜。
   各来源分别请求 novel_search_all，先到先画；服务端给每条结果 workKey（哪部作品）和 volumeKey（哪一部 / 卷），
   这里先按作品分、再按卷分，只有同一卷的不同来源 / 版本放在一起，每个封面下写来源和版本，读者自己选。
   本地的点了直接读；联网的点了进下载队列（novel_downloads），封面变暗走进度环，做完亮起、可读。
   筛选用书架共用的筛选控件（novel-filter.js）：类型在搜索框里分段，来源 / 语言 / 状态在筛选面板里，不常驻。 */
import { plainCover } from './novel-shelf.js';
import { downloadLabels, ringHtml, updateRing, taskActive, taskErrorText, taskFraction } from './novel-downloads.js';
import { withLibraryConsent } from './novel-hosted.js';
import { createFilterBar } from './novel-filter.js';
import { waitWebsiteAuth } from './novel-discover.js';

const FILTER_KEY = 'megulit-novel-search-filters';
const labels = {
  zh: {
    local: '本地', none: '没有找到', searching: names => `还在搜：${names}`, failedNote: names => `没搜到：${names}`,
    insecure: name => `「${name}」用 HTTP，确认后才能搜`, confirm: '确认', login: name => `「${name}」登录后可搜索`, goLogin: '去登录',
    loading: '搜索中', failed: '出错', needLogin: '需登录', needConfirm: '需确认',
    sources: { local: '本地书架', syosetu: '成为小说家吧', bangumi: '图书目录 Bangumi', 'book-site': '自定义书源', hosted: '我的书库', website: '自定义网站' },
    facets: { kind: '类型', source: '来源', language: '语言', status: '状态' },
    kinds: { all: '全部', novel: '小说', comic: '漫画' }, languages: { ja: '日文', zh: '中文', en: '英文' }, statuses: { finished: '已完结', ongoing: '连载中' },
    filter: { filter: '筛选', done: '完成', clear: '清除筛选', updating: '还在搜', picked: '已选条件', remove: name => `移除「${name}」` },
    formats: { epub: 'EPUB', pdf: 'PDF', txt: 'TXT', comic: '漫画', web: 'Web 版', wish: '待读', catalog: '书目', hosted: '书库', website: '网站' },
    episodes: count => `Web 版 ${count} 话`, short: 'Web 版 短篇', chapters: count => `${count} 章`,
    finished: '已完结', ongoing: '连载中', year: year => `${year} 年`,
    whole: '整部', part: n => `第 ${n} 部`, volume: n => `第 ${n} 卷`,
    onShelf: '在书架上', tapToGet: '点一下加入书架', tapToRead: '点一下阅读', noMatchesFiltered: '没有符合筛选的结果',
    emptyHint: '换个关键词，或者在「发现」里逛逛', cancel: '取消',
  },
  en: {
    local: 'On shelf', none: 'No results', searching: names => `Still searching: ${names}`, failedNote: names => `Couldn't search: ${names}`,
    insecure: name => `${name} uses HTTP. Confirm it to search`, confirm: 'Confirm', login: name => `Sign in to ${name} to search it`, goLogin: 'Sign in',
    loading: 'searching', failed: 'error', needLogin: 'sign-in needed', needConfirm: 'needs confirmation',
    sources: { local: 'Your shelf', syosetu: 'Shōsetsuka ni Narō', bangumi: 'Bangumi catalog', 'book-site': 'Custom book site', hosted: 'My library', website: 'Custom website' },
    facets: { kind: 'Type', source: 'Source', language: 'Language', status: 'Status' },
    kinds: { all: 'All', novel: 'Novels', comic: 'Comics' }, languages: { ja: 'Japanese', zh: 'Chinese', en: 'English' }, statuses: { finished: 'Completed', ongoing: 'Ongoing' },
    filter: { filter: 'Filter', done: 'Done', clear: 'Clear filters', updating: 'Still searching', picked: 'Selected filters', remove: name => `Remove ${name}` },
    formats: { epub: 'EPUB', pdf: 'PDF', txt: 'TXT', comic: 'Comic', web: 'Web', wish: 'Want to read', catalog: 'Catalog entry', hosted: 'Library', website: 'Website' },
    episodes: count => `Web · ${count} episodes`, short: 'Web · short story', chapters: count => `${count} chapters`,
    finished: 'Completed', ongoing: 'Ongoing', year: year => String(year),
    whole: 'Whole work', part: n => `Part ${n}`, volume: n => `Vol. ${n}`,
    onShelf: 'On your shelf', tapToGet: 'Click to add to shelf', tapToRead: 'Click to read', noMatchesFiltered: 'Nothing matches these filters',
    emptyHint: 'Try other words, or browse in Discover', cancel: 'Cancel',
  },
  ja: {
    local: '本棚', none: '見つかりません', searching: names => `検索中：${names}`, failedNote: names => `検索できませんでした：${names}`,
    insecure: name => `「${name}」は HTTP です。確認すると検索できます`, confirm: '確認', login: name => `「${name}」にログインすると検索できます`, goLogin: 'ログイン',
    loading: '検索中', failed: 'エラー', needLogin: '要ログイン', needConfirm: '要確認',
    sources: { local: '本棚', syosetu: '小説家になろう', bangumi: '書誌 Bangumi', 'book-site': 'カスタムブックサイト', hosted: 'マイライブラリ', website: 'カスタムサイト' },
    facets: { kind: '種類', source: 'ソース', language: '言語', status: '状態' },
    kinds: { all: 'すべて', novel: '小説', comic: '漫画' }, languages: { ja: '日本語', zh: '中国語', en: '英語' }, statuses: { finished: '完結', ongoing: '連載中' },
    filter: { filter: '絞り込み', done: '閉じる', clear: '条件をクリア', updating: '検索中', picked: '選択中の条件', remove: name => `「${name}」を外す` },
    formats: { epub: 'EPUB', pdf: 'PDF', txt: 'TXT', comic: '漫画', web: 'Web 版', wish: '読みたい', catalog: '書誌', hosted: 'ライブラリ', website: 'サイト' },
    episodes: count => `Web 版 全${count}話`, short: 'Web 版 短編', chapters: count => `${count}章`,
    finished: '完結', ongoing: '連載中', year: year => `${year}年`,
    whole: '作品全体', part: n => `第${n}部`, volume: n => `第${n}巻`,
    onShelf: '本棚にあります', tapToGet: 'クリックで本棚に追加', tapToRead: 'クリックで読む', noMatchesFiltered: '条件に合う結果がありません',
    emptyHint: '別の言葉で探すか、「見つける」から探してみてください', cancel: 'キャンセル',
  },
};
export const unifiedSearchLabels = locale => labels[locale] || labels.zh;
const SAFE_IMAGE = /^data:image\/(?:jpeg|png|webp|gif);base64,/;
const kindOf = item => item.kind || (item.format === 'comic' ? 'comic' : 'novel');
const statusOf = item => item.finished === true ? 'finished' : item.finished === false ? 'ongoing' : '';

function readFilters() {
  const empty = { kind: 'all', source: [], language: [], status: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(FILTER_KEY) || '{}');
    return { kind: ['novel', 'comic'].includes(saved.kind) ? saved.kind : 'all',
      ...Object.fromEntries(['source', 'language', 'status'].map(key => [key, Array.isArray(saved[key]) ? saved[key].map(String) : []])) };
  } catch { return empty; }
}

function passes(item, filters, skip = '') {
  if (skip !== 'kind' && filters.kind !== 'all' && kindOf(item) !== filters.kind) return false;
  if (skip !== 'source' && filters.source.length && !filters.source.includes(item.sourceId)) return false;
  if (skip !== 'language' && filters.language.length && !filters.language.includes(item.language)) return false;
  if (skip !== 'status' && filters.status.length && !filters.status.includes(statusOf(item))) return false;
  return true;
}

/* 卷的排序：整部在前，再按部号、卷号，最后是只靠副题区分的 */
const volumeOrder = key => {
  if (!key) return [0, 0, 0];
  const match = /^(?:p(\d+))?(?:v(\d+))?$/.exec(key);
  return match ? [1, Number(match[1] || 0), Number(match[2] || 0)] : [2, 0, 0];
};
const byVolume = (a, b) => {
  const left = volumeOrder(a), right = volumeOrder(b);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2] || a.localeCompare(b);
};

function ensureStyle() {
  if (document.querySelector('link[data-nv-search-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./novel-search.css', import.meta.url).href;
  link.dataset.nvSearchStyle = '';
  document.head.append(link);
}

export function createUnifiedSearch(host, { api, esc, locale, downloads, onOpenBook }) {
  ensureStyle();
  const w = unifiedSearchLabels(locale);
  const d = downloadLabels(locale);
  const filters = readFilters();
  const covers = new Map();
  let query = '';
  let generation = 0;
  let timer = 0;
  let sources = [];
  let results = new Map();
  let items = [];
  let unsubscribe = null;
  let observer = null;

  host.className = 'nv-usearch';
  host.hidden = true;
  host.innerHTML = `<p class="nv-us-notes" data-nv-us-notes aria-live="polite" hidden></p><div class="nv-us-groups" data-nv-us-groups></div>`;
  const notes = host.querySelector('[data-nv-us-notes]');
  const groupsEl = host.querySelector('[data-nv-us-groups]');

  const filterBar = createFilterBar({ esc, text: w.filter, onSelect(facet, key) {
    if (facet === 'clear') Object.assign(filters, { kind: 'all', source: [], language: [], status: [] });
    else if (facet === 'kind') filters.kind = key;
    else filters[facet] = filters[facet].includes(key) ? filters[facet].filter(value => value !== key) : [...filters[facet], key];
    try { localStorage.setItem(FILTER_KEY, JSON.stringify(filters)); } catch { /* 下次打开回到不筛 */ }
    paintFilters();
    paintGroups();
  } });
  filterBar.hidden = true;

  const sourceKind = id => id.split(':')[0];
  const sourceTitle = source => source.name || w.sources[sourceKind(source.id)] || source.id;
  const sourceName = item => item.name || w.sources[item.source] || item.source;
  function sourceLine(item) {
    if (item.source === 'local') return `${w.local} · ${w.formats[item.format] || String(item.format || '').toUpperCase()}`;
    if (item.source === 'syosetu') return `${sourceName(item)} · ${item.short ? w.short : w.episodes(item.episodes)}`;
    if (['book-site', 'website'].includes(item.source) && w.formats[item.format] !== w.formats.website) return `${sourceName(item)} · ${String(item.format).toUpperCase()}`;
    return `${sourceName(item)} · ${w.formats[item.format] || ''}`;
  }
  function editionLine(item) {
    return [item.title, item.finished === true ? w.finished : item.finished === false ? w.ongoing : '',
      item.year ? w.year(item.year) : '', item.size || '', item.source === 'local' && item.chapters ? w.chapters(item.chapters) : '']
      .filter(Boolean).join(' · ');
  }
  function volumeLabel(key, lead) {
    if (!key) return w.whole;
    const match = /^(?:p(\d+))?(?:v(\d+))?$/.exec(key);
    if (match) return [match[1] && w.part(match[1]), match[2] && w.volume(match[2])].filter(Boolean).join(' ');
    return lead.title.slice(lead.workTitle.length).replace(/^[\s　]+/, '') || lead.title;
  }

  /* 面板里的计数：别的维度已选的条件照算，这一维自己不算，点了能知道剩几条 */
  function paintFilters() {
    const count = (facet, test) => items.filter(item => passes(item, filters, facet) && test(item)).length;
    const option = (facet, key, label, test) => ({ key, label, count: count(facet, test), selected: filters[facet].includes(key) });
    filterBar.update({
      segment: { facet: 'kind', label: w.facets.kind, options: ['all', 'novel', 'comic'].map(key => ({ key, label: w.kinds[key],
        count: count('kind', item => key === 'all' || kindOf(item) === key), selected: filters.kind === key })) },
      facets: [
        { facet: 'source', label: w.facets.source, options: sources.map(source => {
          const result = results.get(source.id);
          const state = !result ? ` · ${w.loading}` : !result.error ? ''
            : ` · ${{ NOVEL_WEBSITE_LOGIN: w.needLogin, HOSTED_INSECURE: w.needConfirm }[result.error] || w.failed}`;
          return option('source', source.id, sourceTitle(source) + state, item => item.sourceId === source.id);
        }) },
        { facet: 'language', label: w.facets.language, options: Object.entries(w.languages).map(([key, label]) => option('language', key, label, item => item.language === key)) },
        { facet: 'status', label: w.facets.status, options: Object.entries(w.statuses).map(([key, label]) => option('status', key, label, item => statusOf(item) === key)) },
      ],
      pending: false,
      active: filters.kind !== 'all' || ['source', 'language', 'status'].some(key => filters[key].length),
    });
  }

  /* 慢的来源、要确认 HTTP 的书库、要登录的网站：在结果上方写一行，不常驻 */
  function paintNotes() {
    const loading = sources.filter(source => !results.has(source.id)).map(sourceTitle);
    const failed = sources.filter(source => results.get(source.id)?.error && !['HOSTED_INSECURE', 'NOVEL_WEBSITE_LOGIN'].includes(results.get(source.id).error)).map(sourceTitle);
    const lines = [
      loading.length ? `<span class="nv-us-note"><i class="nv-us-spin" aria-hidden="true"></i>${esc(w.searching(loading.join('、')))}</span>` : '',
      ...sources.filter(source => results.get(source.id)?.error === 'HOSTED_INSECURE').map(source =>
        `<span class="nv-us-note">${esc(w.insecure(sourceTitle(source)))}<button type="button" class="nv-us-note-action" data-nv-us-consent="${esc(source.id.slice(7))}">${esc(w.confirm)}</button></span>`),
      ...sources.filter(source => results.get(source.id)?.error === 'NOVEL_WEBSITE_LOGIN').map(source =>
        `<span class="nv-us-note">${esc(w.login(sourceTitle(source)))}<button type="button" class="nv-us-note-action" data-nv-us-login="${esc(source.id.slice(8))}">${esc(w.goLogin)}</button></span>`),
      failed.length ? `<span class="nv-us-note" data-state="failed">${esc(w.failedNote(failed.join('、')))}</span>` : '',
    ].filter(Boolean);
    notes.innerHTML = lines.join('');
    notes.hidden = !lines.length;
  }

  function groupsOf(list) {
    const works = new Map();
    for (const item of list) {
      const key = item.workKey || item.sourceId + ':' + item.id;
      if (!works.has(key)) works.set(key, { key, items: [], volumes: new Map() });
      const work = works.get(key);
      work.items.push(item);
      if (!work.volumes.has(item.volumeKey || '')) work.volumes.set(item.volumeKey || '', []);
      work.volumes.get(item.volumeKey || '').push(item);
    }
    const rank = { local: 0, online: 1, custom: 2 };
    for (const work of works.values()) for (const volume of work.volumes.values()) volume.sort((a, b) => rank[a.group] - rank[b.group]);
    /* 书架上已有的作品排前面；其余按来源列表的顺序，结果陆续到时已画的组不跳 */
    return [...works.values()].sort((a, b) => Number(b.items.some(item => item.group === 'local')) - Number(a.items.some(item => item.group === 'local')));
  }

  function coverHtml(item, index) {
    const cached = covers.get(item.cover);
    if (item.source === 'local' && item.cover) return `<img src="${esc(item.cover)}" alt="" loading="lazy" draggable="false">`;
    if (cached) return `<img src="${esc(cached)}" alt="" draggable="false">`;
    return plainCover({ title: item.title, author: item.author }, esc) + (item.cover && item.coverFrom ? `<i data-nv-us-lazy="${index}" hidden></i>` : '');
  }

  function versionHtml(item, index) {
    return `<div class="nv-us-version" data-nv-us-version="${index}" data-group="${item.group}">
      <button type="button" class="nv-us-pick" aria-label="${esc([item.title, sourceLine(item)].join(' · '))}">
        <span class="nv-us-cover nv-cover">${coverHtml(item, index)}<span class="nv-us-state" data-nv-us-state></span></span>
        <span class="nv-us-source">${esc(sourceLine(item))}</span>
        <span class="nv-us-edition">${esc(editionLine(item))}</span>
        <span class="nv-us-status" data-nv-us-status></span>
      </button>
      <button type="button" class="nv-us-cancel" data-nv-us-cancel hidden aria-label="${esc(d.cancel)}" title="${esc(d.cancel)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>
    </div>`;
  }

  function paintGroups() {
    observer?.disconnect();
    const visible = items.filter(item => passes(item, filters));
    const pending = sources.some(source => !results.has(source.id));
    if (!visible.length) {
      groupsEl.innerHTML = pending ? '' : `<div class="nv-empty"><span class="nv-empty-mark" aria-hidden="true"></span>
        <h2>${esc(items.length ? w.noMatchesFiltered : w.none)}</h2><p>${esc(w.emptyHint)}</p></div>`;
      return;
    }
    groupsEl.innerHTML = groupsOf(visible).map(work => {
      const lead = work.items[0];
      const keys = [...work.volumes.keys()].sort(byVolume);
      const volume = key => {
        const list = work.volumes.get(key);
        const cards = list.map(item => versionHtml(item, items.indexOf(item))).join('');
        return keys.length > 1 ? `<section class="nv-us-volume" data-nv-us-volume="${esc(key)}"><h4>${esc(volumeLabel(key, list[0]))}</h4><div class="nv-us-versions">${cards}</div></section>`
          : `<div class="nv-us-versions" data-nv-us-volume="${esc(key)}">${cards}</div>`;
      };
      return `<article class="nv-us-work"><header><h3>${esc(lead.workTitle || lead.title)}</h3>${lead.author ? `<span>${esc(lead.author)}</span>` : ''}</header>
        <div class="nv-us-work-volumes">${keys.map(volume).join('')}</div></article>`;
    }).join('');
    for (const card of groupsEl.querySelectorAll('[data-nv-us-version]')) paintState(card);
    loadCovers();
  }

  function coverRequest(item) {
    if (item.coverFrom.website) return api('novel_website_sources', { operation: 'cover', id: item.coverFrom.website, bookId: item.coverFrom.bookId });
    return api('novel_source_cover', { url: item.cover, ...item.coverFrom });
  }
  function loadCovers() {
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const item = items[Number(entry.target.dataset.nvUsLazy)];
        const run = generation;
        coverRequest(item).then(({ data }) => {
          if (run !== generation || !SAFE_IMAGE.test(data)) return;
          covers.set(item.cover, data);
          const image = new Image();
          image.alt = '';
          image.src = data;
          return image.decode().then(() => {
            const slot = entry.target.isConnected ? entry.target.parentElement : null;
            if (!slot || run !== generation) return;
            slot.querySelector('.nv-spine')?.remove();
            entry.target.replaceWith(image);
          });
        }).catch(() => {});
      }
    }, { rootMargin: '200px' });
    for (const marker of groupsEl.querySelectorAll('[data-nv-us-lazy]')) {
      marker.hidden = false;
      observer.observe(marker);
    }
  }

  /* 封面上的状态：没开始 / 在书架 / 进度环 / 失败 */
  function paintState(card) {
    const item = items[Number(card.dataset.nvUsVersion)];
    const task = item.task ? downloads.task(item.task) : null;
    const owned = item.source === 'local' ? item.id : item.shelfId || (task?.phase === 'done' ? task.bookId : '');
    const phase = owned && (!task || task.phase === 'done') ? 'ready' : task ? task.phase : 'idle';
    card.dataset.phase = phase;
    const state = card.querySelector('[data-nv-us-state]');
    const status = card.querySelector('[data-nv-us-status]');
    const ring = state.querySelector('.nv-dl-ring');
    if (task && phase !== 'ready') {
      if (ring) updateRing(ring, task, d);
      else state.innerHTML = ringHtml(task, d);
    } else state.replaceChildren();
    const percent = task ? taskFraction(task) : null;
    status.textContent = phase === 'ready' ? (task?.wish ? d.wish : item.source === 'local' ? '' : w.onShelf)
      : phase === 'idle' ? ''
        : phase === 'failed' ? taskErrorText(task, locale)
          : d[phase] + (percent ? ` ${Math.round(percent * 100)}%` : '');
    card.querySelector('[data-nv-us-cancel]').hidden = !task || !(taskActive(task) || phase === 'paused');
    card.querySelector('.nv-us-pick').title = phase === 'ready' ? w.tapToRead : phase === 'idle' ? w.tapToGet
      : task?.pausable && taskActive(task) ? d.pause : phase === 'paused' ? d.resume : ['failed', 'canceled'].includes(phase) ? d.retry : '';
  }

  /* 书库用 HTTP：弹和书库页同一个确认（novel-hosted.js），读者同意了才继续 */
  function allowHttp(libraryId) {
    let asked = false;
    return withLibraryConsent(api, locale, libraryId, async () => {
      if (asked) return true;
      asked = true;
      throw Error('HOSTED_INSECURE');
    }, () => !host.hidden).catch(() => false);
  }
  /* 自定义网站登录：和发现页同一套（novel-discover.js 的 waitWebsiteAuth） */
  function signIn(siteId, reason, state) {
    const controller = new AbortController();
    const stopWhenHidden = setInterval(() => { if (host.hidden) controller.abort(); }, 1000);
    return waitWebsiteAuth(api, { id: siteId }, reason, state, controller.signal).catch(() => false).finally(() => clearInterval(stopWhenHidden));
  }

  async function pick(card) {
    const item = items[Number(card.dataset.nvUsVersion)];
    const task = item.task ? downloads.task(item.task) : null;
    const phase = card.dataset.phase;
    if (phase === 'ready') { onOpenBook(item.source === 'local' ? item.id : item.shelfId || task.bookId, task?.wish); return; }
    if (task && taskActive(task)) { if (task.pausable) await downloads.control('pause', task.id); return; }
    if (phase === 'paused') { await downloads.control('resume', task.id); return; }
    const begin = () => task ? downloads.control('retry', task.id) : downloads.start(item.task, {
      title: item.title, author: item.author, cover: covers.get(item.cover) || '',
      coverFrom: item.coverFrom ? { url: item.cover, ...item.coverFrom } : null,
      source: item.source, sourceName: sourceName(item), edition: sourceLine(item),
      episodes: item.episodes || 0,
    });
    if (item.task.kind === 'hosted' && task?.error === 'HOSTED_INSECURE' && !await allowHttp(item.libraryId)) return;
    if (item.task.kind === 'website' && task?.error === 'BOOK_SITE_AUTH' && !await signIn(item.siteId, 'login', { bookId: item.id })) return;
    await begin();
  }

  groupsEl.addEventListener('click', event => {
    const card = event.target.closest('[data-nv-us-version]');
    if (!card) return;
    const item = items[Number(card.dataset.nvUsVersion)];
    if (event.target.closest('[data-nv-us-cancel]')) {
      const task = downloads.task(item.task);
      if (task) void downloads.control('cancel', task.id).catch(() => {});
      return;
    }
    if (event.target.closest('.nv-us-pick')) void pick(card).catch(() => {});
  });
  notes.addEventListener('click', event => {
    const consent = event.target.closest('[data-nv-us-consent]');
    const login = event.target.closest('[data-nv-us-login]');
    if (consent) {
      const libraryId = consent.dataset.nvUsConsent;
      void allowHttp(libraryId).then(allowed => { if (allowed) void searchSource({ id: 'hosted:' + libraryId }, generation); });
    }
    if (login) {
      const siteId = login.dataset.nvUsLogin;
      void signIn(siteId, 'manual', { query }).then(ready => { if (ready) void searchSource({ id: 'website:' + siteId }, generation); });
    }
  });

  function repaint() {
    /* 按来源列表的顺序排，不按到达先后：同一组里的版本位置不随网速变 */
    items = sources.flatMap(source => (results.get(source.id)?.items || []).map(item => ({ ...item, sourceId: source.id })));
    paintNotes();
    paintFilters();
    paintGroups();
  }
  function accept(id, result, run) {
    if (run !== generation) return;
    results.set(id, result);
    repaint();
  }
  function searchSource(source, run) {
    results.delete(source.id);
    paintNotes();
    paintFilters();
    return api('novel_search_all', { source: source.id, query })
      .then(result => accept(source.id, result, run), error => accept(source.id, { items: [], error: error?.message || 'NOVEL_SEARCH_FAILED' }, run));
  }

  async function search(run) {
    if (!sources.length) {
      try { sources = (await api('novel_search_sources')).sources; }
      catch { sources = [{ id: 'local', group: 'local' }]; }
    }
    if (run !== generation) return;
    results = new Map();
    repaint();
    for (const source of sources) void searchSource(source, run);
  }

  return {
    filterBar,
    active: () => !host.hidden,
    run(next) {
      const value = String(next || '').trim();
      if (!value) { this.stop(); return; }
      if (value === query && !host.hidden) return;
      query = value;
      const run = ++generation;
      host.hidden = false;
      filterBar.hidden = false;
      unsubscribe ||= downloads.subscribe(() => { for (const card of groupsEl.querySelectorAll('[data-nv-us-version]')) paintState(card); });
      clearTimeout(timer);
      /* 本地书架马上出；联网的等输入停一下再搜，免得每个字都打一遍书源 */
      if (sources.length) {
        void searchSource(sources[0], run);
        timer = setTimeout(() => { if (run === generation) for (const source of sources.slice(1)) void searchSource(source, run); }, 350);
      } else timer = setTimeout(() => void search(run), 0);
    },
    /* 书架变了（导入完成）：重新查本地这一项，让新书出现在对应的组里 */
    refreshLocal() {
      if (!host.hidden && sources.length) void searchSource(sources[0], generation);
    },
    stop() {
      generation++;
      clearTimeout(timer);
      observer?.disconnect();
      unsubscribe?.();
      unsubscribe = null;
      query = '';
      host.hidden = true;
      filterBar.close();
      filterBar.hidden = true;
      groupsEl.replaceChildren();
      notes.hidden = true;
      sources = [];
      results = new Map();
      items = [];
    },
  };
}
