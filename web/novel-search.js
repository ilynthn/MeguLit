// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架统一搜索：书架顶部的搜索框输入后，本地书架、联网书源、自己设置的书源 / 书库 / 网站一起搜。
   各来源分别请求 novel_search_all，到一个画一个；服务端给每条结果 workKey（哪部作品）、volumeKey（哪一部 / 卷）、
   access（direct 能直接读 / external 原站阅读 / catalog 只有书目）和 relevance。这里按作品分组、组内按卷分，
   能读的作品按相关度排前面，只有书目的作品收进最后一个折叠组；能读的作品里只有书目的那些卷也折起来。
   每张封面下标「可直接读 / 需要网络环境 / 只有书目」、来源和版本。
   点联网的结果先弹确认（novel-acquire.js：哪一卷、哪个版本），确认后进下载队列（novel_downloads），封面变暗走进度环。
   来源失败按原因码写说明和下一步（novel-failure.js）。中文名搜到的日文原名写在结果上方和作品标题旁。
   类型（全部 / 小说 / 漫画）在搜索框里分段，来源 / 语言 / 状态在筛选面板里（novel-filter.js），不常驻。
   游戏获取面板的统一搜索也用这里：createUnifiedSearch 整块嵌进去，或者用 searchBooks 只拿数据（见文件末尾）。 */
import { plainCover } from './novel-shelf.js';
import { bestFeatures, compareResults } from './result-rank.js';
import { downloadLabels, ringHtml, updateRing, taskActive, taskFraction } from './novel-downloads.js';
import { withLibraryConsent } from './novel-hosted.js';
import { createFilterBar } from './novel-filter.js';
import { waitWebsiteAuth } from './novel-discover.js';
import { failureHtml, failureTitle, bindFailureActions } from './novel-failure.js';
import { confirmCatalog, confirmDirect, confirmExternal, displayOf, showFailure } from './novel-acquire.js';
import { languageDownload } from './novel-language-download.js';

const FILTER_KEY = 'megulit-novel-search-filters';
const labels = {
  zh: {
    local: '本地', none: '没有找到', searching: names => `还在搜：${names}`,
    insecure: name => `「${name}」用 HTTP，确认后才能搜`, confirm: '确认', login: name => `「${name}」登录后可搜索`, goLogin: '去登录',
    loading: '搜索中', failed: '出错', needLogin: '需登录', needConfirm: '需确认',
    sources: { local: '本地库', syosetu: '成为小说家吧', bangumi: '图书目录 Bangumi', aozora: '青空文庫', 'jump-plus': '少年ジャンプ＋', 'book-site': '自定义来源', hosted: '我的书库', website: '自定义网站' },
    facets: { kind: '类型', source: '来源', language: '语言', status: '状态' },
    kinds: { all: '全部', novel: '小说', comic: '漫画' }, languages: { ja: '日文', zh: '中文', en: '英文' }, statuses: { finished: '已完结', ongoing: '连载中' },
    filter: { filter: '筛选', done: '完成', clear: '清除筛选', updating: '还在搜', picked: '已选条件', remove: name => `移除「${name}」` },
    formats: { epub: 'EPUB', pdf: 'PDF', txt: 'TXT', comic: '漫画', web: 'Web 版', free: '原站免费章节', wish: '待读', catalog: '书目', hosted: '书库', website: '网站' },
    access: { local: '在库里', direct: '可直接读', external: '需要网络环境', catalog: '只有书目' },
    byline: (kind, author) => (author ? author + '的' : '') + (kind === 'comic' ? '漫画' : '小说'), metaSep: '，',
    episodes: count => `Web 版 ${count} 话`, short: 'Web 版 短篇', chapters: count => `${count} 章`, volumes: count => `共 ${count} 卷`,
    finished: '已完结', ongoing: '连载中', year: year => `${year} 年`,
    whole: '整部', part: n => `第 ${n} 部`, volume: n => `第 ${n} 卷`,
    alias: (query, original) => `「${query}」的日文原名是「${original}」，已按原名搜索`, aliasChip: '原名', byLanguage: '按语言下载', aliasOf: query => `中文名「${query}」的原名`,
    catalogFold: n => `只有书目信息的作品 · ${n} 部`, catalogFoldHint: '没有正文，可以先作为待读书加进库',
    moreVolumes: n => `另外 ${n} 卷只有书目信息`,
    onShelf: '在库里', tapToGet: '点一下确认导入', tapToRead: '点一下阅读', tapToOpen: '点一下在原站打开', tapFailed: '点一下看原因', noMatchesFiltered: '没有符合筛选的结果',
    emptyHint: '换个关键词，或者在「发现」里逛逛', cancel: '取消',
  },
  en: {
    local: 'In library', none: 'No results', searching: names => `Still searching: ${names}`,
    insecure: name => `${name} uses HTTP. Confirm it to search`, confirm: 'Confirm', login: name => `Sign in to ${name} to search it`, goLogin: 'Sign in',
    loading: 'searching', failed: 'error', needLogin: 'sign-in needed', needConfirm: 'needs confirmation',
    sources: { local: 'Your library', syosetu: 'Syosetu', bangumi: 'Bangumi catalog', aozora: 'Aozora Bunko', 'jump-plus': 'Shōnen Jump+', 'book-site': 'Custom book site', hosted: 'My library', website: 'Custom website' },
    facets: { kind: 'Type', source: 'Source', language: 'Language', status: 'Status' },
    kinds: { all: 'All', novel: 'Novels', comic: 'Comics' }, languages: { ja: 'Japanese', zh: 'Chinese', en: 'English' }, statuses: { finished: 'Completed', ongoing: 'Ongoing' },
    filter: { filter: 'Filter', done: 'Done', clear: 'Clear filters', updating: 'Still searching', picked: 'Selected filters', remove: name => `Remove ${name}` },
    formats: { epub: 'EPUB', pdf: 'PDF', txt: 'TXT', comic: 'Comic', web: 'Web', free: 'Free on the site', wish: 'Want to read', catalog: 'Catalog entry', hosted: 'Library', website: 'Website' },
    access: { local: 'In your library', direct: 'Read here', external: 'Needs network access', catalog: 'Catalog only' },
    byline: (kind, author) => (kind === 'comic' ? 'Comic' : 'Novel') + (author ? ' by ' + author : ''), metaSep: ', ',
    episodes: count => `Web · ${count} episodes`, short: 'Web · short story', chapters: count => `${count} chapters`, volumes: count => `${count} volumes`,
    finished: 'Completed', ongoing: 'Ongoing', year: year => String(year),
    whole: 'Whole work', part: n => `Part ${n}`, volume: n => `Vol. ${n}`,
    alias: (query, original) => `The Japanese title of “${query}” is “${original}”. Searched with that`, aliasChip: 'Original title', byLanguage: 'Download by language', aliasOf: query => `Original title for “${query}”`,
    catalogFold: n => `Catalog entries only · ${n}`, catalogFoldHint: 'No text yet; you can add them as want-to-read books',
    moreVolumes: n => `${n} more volumes, catalog only`,
    onShelf: 'In your library', tapToGet: 'Click to confirm the import', tapToRead: 'Click to read', tapToOpen: 'Click to open on the site', tapFailed: 'Click to see why', noMatchesFiltered: 'Nothing matches these filters',
    emptyHint: 'Try other words, or browse in Discover', cancel: 'Cancel',
  },
  ja: {
    local: '小説', none: '見つかりません', searching: names => `検索中：${names}`,
    insecure: name => `「${name}」は HTTP です。確認すると検索できます`, confirm: '確認', login: name => `「${name}」にログインすると検索できます`, goLogin: 'ログイン',
    loading: '検索中', failed: 'エラー', needLogin: '要ログイン', needConfirm: '要確認',
    sources: { local: '小説', syosetu: '小説家になろう', bangumi: '書誌 Bangumi', aozora: '青空文庫', 'jump-plus': '少年ジャンプ＋', 'book-site': 'カスタムブックサイト', hosted: 'マイライブラリ', website: 'カスタムサイト' },
    facets: { kind: '種類', source: 'ソース', language: '言語', status: '状態' },
    kinds: { all: 'すべて', novel: '小説', comic: '漫画' }, languages: { ja: '日本語', zh: '中国語', en: '英語' }, statuses: { finished: '完結', ongoing: '連載中' },
    filter: { filter: '絞り込み', done: '閉じる', clear: '条件をクリア', updating: '検索中', picked: '選択中の条件', remove: name => `「${name}」を外す` },
    formats: { epub: 'EPUB', pdf: 'PDF', txt: 'TXT', comic: '漫画', web: 'Web 版', free: 'サイトで無料公開', wish: '読みたい', catalog: '書誌', hosted: 'ライブラリ', website: 'サイト' },
    access: { local: 'ライブラリにあります', direct: 'すぐ読める', external: 'ネットワーク環境が必要', catalog: '書誌のみ' },
    byline: (kind, author) => (author ? author + 'の' : '') + (kind === 'comic' ? '漫画' : '小説'), metaSep: '、',
    episodes: count => `Web 版 全${count}話`, short: 'Web 版 短編', chapters: count => `${count}章`, volumes: count => `全${count}巻`,
    finished: '完結', ongoing: '連載中', year: year => `${year}年`,
    whole: '作品全体', part: n => `第${n}部`, volume: n => `第${n}巻`,
    alias: (query, original) => `「${query}」の日本語の原題は「${original}」です。原題で検索しました`, aliasChip: '原題', byLanguage: '言語を選んでダウンロード', aliasOf: query => `「${query}」の原題`,
    catalogFold: n => `書誌情報だけの作品 · ${n} 件`, catalogFoldHint: '本文はまだありません。「読みたい」としてライブラリに入れられます',
    moreVolumes: n => `ほかの ${n} 巻は書誌情報のみ`,
    onShelf: 'ライブラリにあります', tapToGet: 'クリックで取り込みを確認', tapToRead: 'クリックで読む', tapToOpen: 'クリックでサイトを開く', tapFailed: 'クリックで理由を見る', noMatchesFiltered: '条件に合う結果がありません',
    emptyHint: '別の言葉で探すか、「見つける」から探してみてください', cancel: 'キャンセル',
  },
};
export const unifiedSearchLabels = locale => labels[locale] || labels.zh;
const SAFE_IMAGE = /^data:image\/(?:jpeg|png|webp|gif);base64,/;
const BUILTIN = new Set(['local', 'syosetu', 'bangumi', 'aozora', 'jump-plus']);
const kindOf = item => item.kind || (item.format === 'comic' ? 'comic' : 'novel');
const statusOf = item => item.finished === true ? 'finished' : item.finished === false ? 'ongoing' : '';
/* 这一条能怎么读：local 已在书架 / direct 能导入来读 / external 要在原站读 / catalog 只有书目 */
export const availabilityOf = item => item.source === 'local' || item.group === 'local' ? 'local'
  : item.access === 'external' ? 'external' : item.access === 'catalog' || item.readable === false || item.format === 'catalog' ? 'catalog' : 'direct';
export const availabilityLabel = (item, locale) => unifiedSearchLabels(locale).access[availabilityOf(item)];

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
const foldTitle = text => String(text || '').normalize('NFKC').replace(/[\s\u3000・·～〜~\-]/g, '').toLowerCase();
const ACCESS_RANK = { local: 0, direct: 1, external: 2, catalog: 3 };

/* 按作品、再按卷分组：能读的作品在前（书架上已有的最前，其余按相关度），只有书目的作品单列到最后。
   同一相关度按第一次出现的先后，结果陆续到时已画的组尽量不跳 */
export function groupWorks(list) {
  const works = new Map();
  list.forEach((item, order) => {
    const key = item.workKey || (item.sourceId || item.source) + ':' + item.id;
    if (!works.has(key)) works.set(key, { key, order, items: [], volumes: new Map(), relevance: 0 });
    const work = works.get(key);
    work.items.push(item);
    work.relevance = Math.max(work.relevance, Number(item.relevance) || 0);
    const volume = item.volumeKey || '';
    if (!work.volumes.has(volume)) work.volumes.set(volume, []);
    work.volumes.get(volume).push(item);
  });
  for (const work of works.values()) {
    for (const volume of work.volumes.values()) volume.sort((a, b) => ACCESS_RANK[availabilityOf(a)] - ACCESS_RANK[availabilityOf(b)]);
    work.local = work.items.some(item => availabilityOf(item) === 'local');
    work.readable = work.items.some(item => availabilityOf(item) !== 'catalog');
    /* 匹配度 from the service (services/novel/search-all.cjs annotate), 人气 from Bangumi ratings or なろう points, 热度 from how
       many sources carry it; how they weigh is web/result-rank.js's */
    const most = key => Math.max(0, ...work.items.map(item => Number(item[key]) || 0));
    work.rank = { pin:work.local, features:bestFeatures(work.items.map(item => item.features)), votes:most('votes'), points:most('points'),
      sources:new Set(work.items.map(item => item.sourceId || item.source)).size, order:work.order };
  }
  const ordered = [...works.values()].sort((a, b) => compareResults(a.rank, b.rank));
  return { readable: ordered.filter(work => work.readable), catalog: ordered.filter(work => !work.readable) };
}

function ensureStyle() {
  if (document.querySelector('link[data-nv-search-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./novel-search.css', import.meta.url).href;
  link.dataset.nvSearchStyle = '';
  document.head.append(link);
}

export async function searchBookSource(api, source, query) {
  try { return await api('novel_search_all', { source, query }); }
  catch (error) { return { items: [], error: error?.message || 'NOVEL_SEARCH_FAILED', reason: 'unknown' }; }
}

export function createUnifiedSearch(host, { api, esc, locale, downloads, onOpenBook, onShelfChange, openSettings, toast, preview = false, onPreviewCount }) {
  ensureStyle();
  const w = unifiedSearchLabels(locale);
  const d = downloadLabels(locale);
  const filters = readFilters();
  const covers = new Map(), loadingCovers = new Map();
  /* 只有书目的那一卷读者选了「待读书」或「整部网文」：记在这里，封面按那本书 / 那个任务画 */
  const linked = new Map();
  const opened = new Set();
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
  host.innerHTML = `<div class="nv-us-notes" data-nv-us-notes aria-live="polite" hidden></div><div class="nv-us-fails" data-nv-us-fails hidden></div><div class="nv-us-groups" data-nv-us-groups></div>`;
  const notes = host.querySelector('[data-nv-us-notes]');
  const fails = host.querySelector('[data-nv-us-fails]');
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
  const sourceTitle = source => (BUILTIN.has(source.id) && w.sources[source.id]) || source.name || w.sources[sourceKind(source.id)] || source.id;
  const sourceName = item => (BUILTIN.has(item.source) && w.sources[item.source]) || item.name || w.sources[item.source] || item.source;
  const itemKey = item => (item.sourceId || item.source) + '\0' + item.id;
  function sourceLine(item) {
    if (item.source === 'local') return `${w.local} · ${w.formats[item.format] || String(item.format || '').toUpperCase()}`;
    if (item.source === 'syosetu') return `${sourceName(item)} · ${item.short ? w.short : w.episodes(item.episodes)}`;
    if (availabilityOf(item) === 'external') return `${sourceName(item)} · ${w.formats.free}`;
    if (['book-site', 'website'].includes(item.source) && w.formats[item.format] !== w.formats.website) return `${sourceName(item)} · ${String(item.format).toUpperCase()}`;
    return `${sourceName(item)} · ${w.formats[item.format] || String(item.format || '').toUpperCase()}`;
  }
  function editionLine(item) {
    return [item.title, item.finished === true ? w.finished : item.finished === false ? w.ongoing : '',
      item.year ? w.year(item.year) : '', /^\d+$/.test(String(item.volumes || '')) && Number(item.volumes) > 1 ? w.volumes(item.volumes) : '',
      item.size || '', item.source === 'local' && item.chapters ? w.chapters(item.chapters) : '']
      .filter(Boolean).join(' · ');
  }
  function volumeLabel(key, lead) {
    if (!key) return w.whole;
    const match = /^(?:p(\d+))?(?:v(\d+))?$/.exec(key);
    if (match) return [match[1] && w.part(match[1]), match[2] && w.volume(match[2])].filter(Boolean).join(' ');
    return lead.title.slice((lead.workTitle || '').length).replace(/^[\s　]+/, '') || lead.title;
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
            : ` · ${{ NOVEL_WEBSITE_LOGIN: w.needLogin, HOSTED_INSECURE: w.needConfirm }[result.error] || failureTitle(result.reason, locale)}`;
          return option('source', source.id, sourceTitle(source) + state, item => item.sourceId === source.id);
        }) },
        { facet: 'language', label: w.facets.language, options: Object.entries(w.languages).map(([key, label]) => option('language', key, label, item => item.language === key)) },
        { facet: 'status', label: w.facets.status, options: Object.entries(w.statuses).map(([key, label]) => option('status', key, label, item => statusOf(item) === key)) },
      ],
      pending: false,
      active: filters.kind !== 'all' || ['source', 'language', 'status'].some(key => filters[key].length),
    });
  }

  /* 结果上方：还在搜的来源、中文名对应的原名、要确认 HTTP 的书库、要登录的网站。失败的来源按原因各一块，带下一步按钮 */
  const failedSources = reason => sources.filter(source => {
    const result = results.get(source.id);
    return result?.error && !['HOSTED_INSECURE', 'NOVEL_WEBSITE_LOGIN'].includes(result.error) && (!reason || (result.reason || 'unknown') === reason);
  });
  function paintNotes() {
    const loading = sources.filter(source => !results.has(source.id)).map(sourceTitle);
    const alias = [...results.values()].find(result => result.alias)?.alias;
    const lines = [
      alias ? `<span class="nv-us-note" data-kind="alias"><b>${esc(w.aliasChip)}</b>${esc(w.alias(query, alias))}</span>` : '',
      loading.length ? `<span class="nv-us-note"><i class="nv-us-spin" aria-hidden="true"></i>${esc(w.searching(loading.join('、')))}</span>` : '',
      ...sources.filter(source => results.get(source.id)?.error === 'HOSTED_INSECURE').map(source =>
        `<span class="nv-us-note">${esc(w.insecure(sourceTitle(source)))}<button type="button" class="nv-us-note-action" data-nv-us-consent="${esc(source.id.slice(7))}">${esc(w.confirm)}</button></span>`),
      ...sources.filter(source => results.get(source.id)?.error === 'NOVEL_WEBSITE_LOGIN').map(source =>
        `<span class="nv-us-note">${esc(w.login(sourceTitle(source)))}<button type="button" class="nv-us-note-action" data-nv-us-login="${esc(source.id.slice(8))}">${esc(w.goLogin)}</button></span>`),
    ].filter(Boolean);
    notes.innerHTML = lines.join('');
    notes.hidden = !lines.length;
    const reasons = [...new Set(failedSources().map(source => results.get(source.id).reason || 'unknown'))];
    fails.innerHTML = reasons.map(reason => failureHtml({ reason, locale, esc, sources: failedSources(reason).map(sourceTitle), skip: ['switch'] })).join('');
    fails.hidden = !reasons.length;
  }

  /* 2026-12-18 店主：小说和漫画结果要用真封面。小説家になろう的作品自己没有封面图（cover 是空的），服务按书名去 Bangumi 找同一部作品的
     封面（catalogs.cjs cover），所以只要有 coverFrom 就去问，缓存也不能按空地址共用一格；真的问不到才是书名卡 */
  const coverKey = item => item.cover || (item.coverFrom ? 'from:' + JSON.stringify(item.coverFrom) : '');
  function coverHtml(item, index) {
    const cached = covers.get(coverKey(item));
    if (item.source === 'local' && item.cover) return `<img src="${esc(item.cover)}" alt="" loading="lazy" draggable="false">`;
    if (cached) return `<img src="${esc(cached)}" alt="" draggable="false">`;
    return plainCover({ title: item.title, author: item.author }, esc) + (item.coverFrom ? `<i data-nv-us-lazy="${index}" hidden></i>` : '');
  }

  function versionHtml(item, index) {
    const access = availabilityOf(item);
    return `<div class="nv-us-version" data-nv-us-version="${index}" data-group="${item.group}" data-access="${access}">
      <button type="button" class="nv-us-pick" aria-label="${esc([item.title, w.access[access], sourceLine(item)].join(' · '))}">
        <span class="nv-us-cover nv-cover">${coverHtml(item, index)}<span class="nv-us-state" data-nv-us-state></span></span>
        <span class="nv-us-access" data-nv-us-access>${esc(w.access[access])}</span>
        <span class="nv-us-source">${esc(sourceLine(item))}</span>
        <span class="nv-us-edition">${esc(editionLine(item))}</span>
        <span class="nv-us-status" data-nv-us-status></span>
      </button>
      <button type="button" class="nv-us-cancel" data-nv-us-cancel hidden aria-label="${esc(d.cancel)}" title="${esc(d.cancel)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>
    </div>`;
  }

  function workHtml(work, fold) {
    const lead = work.items[0];
    const keys = [...work.volumes.keys()].sort(byVolume);
    const volume = key => {
      const list = work.volumes.get(key);
      const cards = list.map(item => versionHtml(item, items.indexOf(item))).join('');
      return keys.length > 1 ? `<section class="nv-us-volume" data-nv-us-volume="${esc(key)}"><h4>${esc(volumeLabel(key, list[0]))}</h4><div class="nv-us-versions">${cards}</div></section>`
        : `<div class="nv-us-versions" data-nv-us-volume="${esc(key)}">${cards}</div>`;
    };
    /* 能读的作品里，只有书目的卷收起来：「本好きの下剋上」能读的是整部网文，三十几卷文库书目放在折叠里 */
    const catalogOnly = key => work.volumes.get(key).every(item => availabilityOf(item) === 'catalog');
    const shown = fold ? keys : keys.filter(key => !catalogOnly(key));
    const folded = fold ? [] : keys.filter(catalogOnly);
    const title = lead.workTitle || lead.title;
    const alias = work.items.map(item => item.aliasHit).find(hit => hit && (foldTitle(title).includes(foldTitle(hit)) || foldTitle(hit).includes(foldTitle(title))));
    const moreKey = 'more:' + work.key;
    /* 能下载的作品：先选语言再列各语言的下载源（novel-language-download.js） */
    const byLanguage = work.items.some(item => availabilityOf(item) === 'direct' && item.source !== 'local');
    return `<article class="nv-us-work" data-nv-us-work="${esc(work.key)}"><header><h3>${esc(title)}</h3>${lead.author ? `<span>${esc(lead.author)}</span>` : ''}
        ${alias ? `<span class="nv-us-alias-chip" data-nv-us-alias>${esc(w.aliasOf(query))}</span>` : ''}${byLanguage ? `<button type="button" class="nv-us-lang" data-nv-us-lang>${esc(w.byLanguage)}</button>` : ''}</header>
      <div class="nv-us-work-volumes">${shown.map(volume).join('')}</div>
      ${folded.length ? `<details class="nv-us-more" data-nv-us-fold="${esc(moreKey)}"${opened.has(moreKey) ? ' open' : ''}><summary>${esc(w.moreVolumes(folded.length))}</summary>
        <div class="nv-us-work-volumes">${folded.map(volume).join('')}</div></details>` : ''}</article>`;
  }

  // The library lists each work once, with the same acquisition controls inside the disclosure.
  function previewHtml(work) {
    const lead = work.items.find(i => i.cover && i.coverFrom) || work.items.find(i => i.coverFrom) || work.items[0];
    const key = 'preview:' + work.key, kind = kindOf(lead);
    /* 「谁的小说」读成一句；只有书目时不写：在库里搜到的书大多如此，每行都写等于没写 */
    const best = work.items.find(i => availabilityOf(i) === 'direct') || lead;
    const meta = [w.byline(kind, lead.author), availabilityOf(best) === 'catalog' ? '' : availabilityLabel(best, locale)].filter(Boolean);
    return `<details class="lo-work" data-kind="${esc(kind)}" data-nv-us-fold="${esc(key)}"${opened.has(key) ? ' open' : ''}>
      <summary><span class="nv-cover">${coverHtml(lead, items.indexOf(lead))}</span>
        <span><strong>${esc(lead.workTitle || lead.title)}</strong><small>${esc(meta.join(w.metaSep))}</small></span></summary>
      ${workHtml(work, true)}</details>`;
  }

  function paintGroups() {
    observer?.disconnect();
    const visible = preview ? items : items.filter(item => passes(item, filters));
    const pending = sources.some(source => !results.has(source.id));
    if (!visible.length) {
      groupsEl.innerHTML = pending || preview ? '' : `<div class="nv-empty"><span class="nv-empty-mark" aria-hidden="true"></span>
        <h2>${esc(items.length ? w.noMatchesFiltered : w.none)}</h2><p>${esc(w.emptyHint)}</p></div>`;
      return;
    }
    const { readable, catalog } = groupWorks(visible);
    /* 没有能读的作品时（比如只搜到漫画书目），折叠组直接展开，不让页面只剩一行标题 */
    const foldOpen = opened.has('catalog') || !readable.length;
    groupsEl.innerHTML = preview ? [...readable, ...catalog].map(previewHtml).join('') : readable.map(work => workHtml(work, false)).join('') + (catalog.length
      ? `<details class="nv-us-fold" data-nv-us-fold="catalog"${foldOpen ? ' open' : ''}><summary><span>${esc(w.catalogFold(catalog.length))}</span><small>${esc(w.catalogFoldHint)}</small></summary>
          <div class="nv-us-fold-body">${catalog.map(work => workHtml(work, true)).join('')}</div></details>` : '');
    for (const card of groupsEl.querySelectorAll('[data-nv-us-version]')) paintState(card);
    loadCovers();
  }
  groupsEl.addEventListener('toggle', event => {
    const key = event.target.dataset?.nvUsFold;
    if (!key) return;
    if (event.target.open) opened.add(key); else opened.delete(key);
    if (event.target.open) loadCovers();
  }, true);

  function coverRequest(item) {
    if (item.coverFrom.website) return api('novel_website_sources', { operation: 'cover', id: item.coverFrom.website, bookId: item.coverFrom.bookId });
    return api('novel_source_cover', { url: item.cover, ...item.coverFrom });
  }
  function loadCovers() {
    observer?.disconnect();
    /* watch the cover box itself: the marker sits under the book-title card, at the box's clipped bottom edge, so a cover half in
       view (the last row above the library's bottom bar) never counted as seen */
    const markers = new Map();
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const marker = markers.get(entry.target);
        const item = items[Number(marker?.dataset.nvUsLazy)];
        const run = generation, key = item && coverKey(item);
        if (!item?.coverFrom || !marker.isConnected) continue;
        if (!loadingCovers.has(key)) loadingCovers.set(key, coverRequest(item).finally(() => loadingCovers.delete(key)));
        loadingCovers.get(key).then(({ data }) => {
          if (run !== generation || !SAFE_IMAGE.test(data)) return;
          covers.set(key, data);
          const image = new Image();
          image.alt = '';
          image.src = data;
          return image.decode().then(() => {
            const slot = marker.isConnected ? marker.parentElement : null;
            if (!slot || run !== generation) return;
            slot.querySelector('.nv-spine')?.remove();
            marker.replaceWith(image);
          });
        }).catch(() => {});
      }
    }, { rootMargin: '200px' });
    for (const marker of groupsEl.querySelectorAll('[data-nv-us-lazy]')) {
      const box = marker.parentElement;
      if (!box || markers.has(box)) continue;
      markers.set(box, marker);
      observer.observe(box);
    }
  }

  /* 这一条对应的下载任务：书目那一卷读者改选了整部网文时，跟那个网文任务 */
  const taskOf = item => {
    const link = linked.get(itemKey(item));
    if (link?.task) return downloads.task(link.task) || null;
    return item.task ? downloads.task(item.task) || null : null;
  };
  /* 封面上的状态：没开始 / 在书架 / 进度环 / 失败 */
  function paintState(card) {
    const item = items[Number(card.dataset.nvUsVersion)];
    const task = taskOf(item);
    const link = linked.get(itemKey(item));
    const owned = item.source === 'local' ? item.id : item.shelfId || link?.bookId || (task?.phase === 'done' ? task.bookId : '');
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
    const wish = task?.wish || link?.wish;
    status.textContent = phase === 'ready' ? (wish ? d.wish : item.source === 'local' ? '' : w.onShelf)
      : phase === 'idle' ? ''
        : phase === 'failed' ? failureTitle(task.reason, locale)
          : d[phase] + (percent ? ` ${Math.round(percent * 100)}%` : '');
    card.querySelector('[data-nv-us-cancel]').hidden = !task || !(taskActive(task) || phase === 'paused');
    card.querySelector('.nv-us-pick').title = phase === 'ready' ? w.tapToRead
      : phase === 'idle' ? (availabilityOf(item) === 'external' ? w.tapToOpen : w.tapToGet)
        : task?.pausable && taskActive(task) ? d.pause : phase === 'paused' ? d.resume : phase === 'failed' ? w.tapFailed : phase === 'canceled' ? d.retry : '';
  }
  const repaintStates = () => { for (const card of groupsEl.querySelectorAll('[data-nv-us-version]')) paintState(card); };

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

  /* 「换来源」：滚到这部作品，让同一部作品的其他版本亮一下 */
  function showOtherSources(item) {
    if (filters.source.length) { filters.source = []; paintFilters(); paintGroups(); }
    const work = [...groupsEl.querySelectorAll('[data-nv-us-work]')].find(node => node.dataset.nvUsWork === item.workKey);
    if (!work) return;
    work.querySelectorAll('details').forEach(node => { node.open = true; });
    work.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    work.dataset.flash = '';
    setTimeout(() => delete work.dataset.flash, 1600);
  }
  const failureContext = handlers => ({ api, locale, esc, toast, openSettings, handlers });

  async function acquire(item) {
    const access = availabilityOf(item);
    const display = { sourceName: sourceName(item), edition: sourceLine(item), cover: covers.get(coverKey(item)) };
    const volume = volumeLabel(item.volumeKey || '', item);
    const start = (task, extra) => downloads.start(task, extra ? { ...displayOf(item, display), ...extra, sourceName: w.sources[extra.source] || display.sourceName,
      edition: extra.source === 'syosetu' ? `${w.sources.syosetu} · ${w.episodes(extra.episodes || 0)}` : display.edition } : displayOf(item, display));
    if (access === 'external') { await confirmExternal({ api, esc, locale, item, siteName: sourceName(item) }); return; }
    if (access === 'catalog') {
      const outcome = await confirmCatalog({ api, esc, locale, item, volume, sourceName: sourceName(item), start, failureContext: failureContext({}) });
      if (outcome?.wish) {
        linked.set(itemKey(item), { bookId: outcome.wish, wish: true });
        onShelfChange?.();
      }
      if (outcome?.started === 'syosetu') linked.set(itemKey(item), { task: { kind: 'syosetu', id: outcome.id } });
      repaintStates();
      return;
    }
    await confirmDirect({ esc, locale, item, volume, sourceLine: sourceLine(item), start });
  }

  async function pick(card) {
    const item = items[Number(card.dataset.nvUsVersion)];
    const task = taskOf(item);
    const phase = card.dataset.phase;
    const link = linked.get(itemKey(item));
    if (phase === 'ready') { onOpenBook(item.source === 'local' ? item.id : item.shelfId || link?.bookId || task.bookId, task?.wish || link?.wish); return; }
    if (task && taskActive(task)) { if (task.pausable) await downloads.control('pause', task.id); return; }
    if (phase === 'paused') { await downloads.control('resume', task.id); return; }
    if (phase === 'failed') {
      if (item.task?.kind === 'hosted' && task.error === 'HOSTED_INSECURE') { if (await allowHttp(item.libraryId)) await downloads.control('retry', task.id); return; }
      if (item.task?.kind === 'website' && task.error === 'BOOK_SITE_AUTH') { if (await signIn(item.siteId, 'login', { bookId: item.id })) await downloads.control('retry', task.id); return; }
      await showFailure({ esc, locale, item, reason: task.reason, failureContext: failureContext({
        retry: () => downloads.control('retry', task.id), switch: () => showOtherSources(item) }) });
      return;
    }
    if (phase === 'canceled') { await downloads.control('retry', task.id); return; }
    await acquire(item);
  }

  groupsEl.addEventListener('click', event => {
    const byLanguage = event.target.closest('[data-nv-us-lang]');
    if (byLanguage) {
      const key = byLanguage.closest('[data-nv-us-work]')?.dataset.nvUsWork;
      const work = items.filter(item => (item.workKey || (item.sourceId || item.source) + ':' + item.id) === key);
      const lead = work[0];
      if (lead) void languageDownload({ api, esc, locale, downloads, kind: kindOf(lead), title: lead.workTitle || lead.title, author: lead.author,
        aliases: [...new Set(work.map(item => item.title))], items: work, onOpenBook: (id, wish, paired) => onOpenBook(id, wish, paired) });
      return;
    }
    const card = event.target.closest('[data-nv-us-version]');
    if (!card) return;
    const item = items[Number(card.dataset.nvUsVersion)];
    if (event.target.closest('[data-nv-us-cancel]')) {
      const task = taskOf(item);
      if (task) void downloads.control('cancel', task.id).catch(() => {});
      return;
    }
    if (event.target.closest('.nv-us-pick')) void pick(card).catch(() => {});
  });
  notes.addEventListener('click', event => {
    const run = generation;
    const consent = event.target.closest('[data-nv-us-consent]');
    const login = event.target.closest('[data-nv-us-login]');
    if (consent) {
      const libraryId = consent.dataset.nvUsConsent;
      void allowHttp(libraryId).then(allowed => { if (allowed && run === generation) void searchSource({ id: 'hosted:' + libraryId }, run); });
    }
    if (login) {
      const siteId = login.dataset.nvUsLogin;
      void signIn(siteId, 'manual', { query }).then(ready => { if (ready && run === generation) void searchSource({ id: 'website:' + siteId }, run); });
    }
  });
  /* 搜索失败块的「重试」：这个原因下失败的来源重搜一遍 */
  bindFailureActions(fails, failureContext({
    retry: ({ reason }) => { for (const source of failedSources(reason)) void searchSource(source, generation); },
  }));

  function repaint() {
    /* 按来源列表的顺序排，不按到达先后：同一组里的版本位置不随网速变 */
    items = sources.flatMap(source => {
      const result = results.get(source.id);
      return (result?.items || []).map(item => ({ ...item, sourceId: source.id, aliasHit: result.alias || '' }));
    });
    paintNotes();
    if (!preview) paintFilters();
    paintGroups();
    if (preview) {
      host.hidden = !items.length && notes.hidden && fails.hidden;
      onPreviewCount?.([...results.values()].filter(result => result.items?.length).length);
    }
  }
  let localAliasRun = -1;
  function accept(id, result, run) {
    if (run !== generation) return;
    // Initial batches and per-source retries must group same-named adaptations identically.
    if (preview && result.items?.length) result = { ...result, items:result.items.map(item =>
      item.workKey ? { ...item, workKey:kindOf(item) + ':' + item.workKey } : item) };
    results.set(id, result);
    repaint();
    if (!preview && localAliasRun !== run && results.has('local') && [...results.values()].some(value => value.alias)) {
      localAliasRun = run;
      void searchBookSource(api, 'local', query).then(local => accept('local', local, run));
    }
  }
  function searchSource(source, run) {
    results.delete(source.id);
    paintNotes();
    if (!preview) paintFilters();
    return searchBookSource(api, source.id, query).then(result => accept(source.id, result, run));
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
    previewBatch(words, source, result) {
      if (!preview) return;
      query = words;
      if (!results.has(source.id)) sources.push(source);
      host.hidden = false;
      unsubscribe ||= downloads.subscribe(repaintStates);
      accept(source.id, result, generation);
    },
    run(next) {
      const value = String(next || '').trim();
      if (!value) { this.stop(); return; }
      if (value === query && !host.hidden) return;
      query = value;
      const run = ++generation;
      host.hidden = false;
      filterBar.hidden = false;
      unsubscribe ||= downloads.subscribe(repaintStates);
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
      fails.hidden = true;
      sources = [];
      results = new Map();
      items = [];
      linked.clear();
      if (preview) opened.clear();
    },
  };
}

/* 只要数据、不要这块界面时（游戏获取面板的统一搜索）：一次取所有来源合并排好序的结果，
   按 kind 过滤，再按作品分好组；failures 的每条带 reason，用 failureCopy / failureHtml（novel-failure.js）写说明。
   alias 是中文名对应上的日文原名（没有时为空串）。 */
export async function searchBooks(api, query, { kind = 'all' } = {}) {
  const result = await api('novel_search_all', { source: 'all', query });
  const items = (result.items || []).filter(item => kind === 'all' || kindOf(item) === kind)
    .map(item => ({ ...item, availability: availabilityOf(item) }));
  return { items, works: groupWorks(items), failures: result.failures || [], alias: result.alias || '', reason: result.reason || '' };
}
