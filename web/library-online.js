// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-14 (owner: 主要搜索框就可以直接集成聚合搜索或者我们的在线搜索 搜索可以同时调用这些 本地有的话也会在下面被同步搜):
   the library's main search box searches online too. Typing filters the library at once, as before (app.js); after a short pause
   the same words go to every online provider at the same time, and each one's results show as soon as it answers, under the
   search capsule, in the site cards the 外部网站 window uses (remote-aggregate.js siteResults). With games in the library the
   online part starts folded to one line; with none it opens by itself. A provider that fails says so in one line and the others
   carry on. Clicking a result runs the window's own flow (notice, download queue or web window).
   The official stores (official-stores.js) come first, in a section of their own.
   Providers: the combined search service and the connected list entries (site file index) are built in; another module adds its own with
   registerLibraryProvider({ id, name, search(query, { api, signal, emit }) }), emit(groups) taking the same site groups
   ({ name, tags, items:[{ name, url, direct } | { name, libraryId, path }], error }). */
import { aggregateWords, aggregateProblem, siteResults, openResult, aggregateIcon } from './remote-aggregate.js';
import { observeCover } from './cover-smooth.js';
import { libraryArt } from './library-art.js';
import { createUnifiedSearch, searchBookSource } from './novel-search.js';
import { createDownloadStore } from './novel-downloads.js';
import { ensureNovelStyle } from './novel-page.js';
import { registerSearchProvider, createSearchAll } from './search-all.js';
import { STORE_PROVIDER, storeWords, openStorePage } from './official-stores.js';

const WORDS = {
  zh:{ online:'在线', searching:'正在在线搜…', none:'在线也没有找到', found:n => `${n} 个站有结果`, seeAll:'在聚合搜索里看全部', show:'展开在线结果', hide:'收起在线结果',
    addResource:'添加资源', media:'影视和有声书', failed:name => `${name} 这次没搜成，其他来源照常显示`, sites:'已接入的清单入口', credit:'在线结果来自聚合搜索服务和本机清单里的入口，与 MeguLit 无关；只发送搜索词' },
  en:{ online:'Online', searching:'Searching online…', none:'Nothing online either', found:n => `${n} ${n === 1 ? 'site has' : 'sites have'} results`, seeAll:'See all in Search all sites', show:'Show online results', hide:'Hide online results',
    addResource:'Add a resource', media:'Video and audiobooks', failed:name => `${name} could not be searched; other sources still show`, sites:'Connected list entries', credit:'Online results come from the search service and the entries of your local lists, not MeguLit; only your search words are sent' },
  ja:{ online:'オンライン', searching:'オンラインで検索中…', none:'オンラインでも見つかりません', found:n => `${n} サイトで見つかりました`, seeAll:'まとめて検索ですべて見る', show:'オンラインの結果を表示', hide:'オンラインの結果を閉じる',
    addResource:'リソースを追加', media:'映像とオーディオブック', failed:name => `${name} は検索できませんでした。ほかの結果はそのまま表示します`, sites:'接続済みのリストの入口', credit:'オンラインの結果は横断検索サービスとローカルリストの入口のもので、MeguLit とは無関係です。送るのは検索語だけです' }
};
export const libraryOnlineWords = locale => WORDS[locale] || WORDS.zh;
/* the providers and the concurrent runner live in search-all.js, which has no page of its own; registerLibraryProvider stays as the
   games-kind name for it */
export const registerLibraryProvider = provider => registerSearchProvider({ kind:'games', ...provider });

// Local books already appear above the online section. Keep individual sources independent.
registerSearchProvider({ id:'novel-sources', kind:'books', search:async (query, { api, signal, emit }) => {
  const { sources } = await api('novel_search_sources');
  if (signal.aborted) return;
  const online = sources.filter(s => s.id !== 'local' && s.group !== 'local');
  await Promise.all(online.map(async source => {
    const result = await searchBookSource(api, source.id, query);
    if (result.items?.length || result.error) emit([{ source, result }]);
  }));
} });

function gamePreviews(api, games) {
  const art = libraryArt(api);
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      if (!target.isConnected) continue;
      const title = target.dataset.title;
      const game = games().find(g => !g.hidden && !g.removed && g.title === title);
      let loadedArt = false;
      const show = (src, wide = false) => {
        if (!src || !target.isConnected) return;
        const image = new Image();
        image.alt = '';
        image.onload = () => {
          if (!target.isConnected || loadedArt) return;
          loadedArt = wide;
          image.onload = null;
          target.replaceChildren(image);
          observeCover(image);
        };
        image.src = src;
      };
      /* a store's own picture of its own row, never one looked up by name */
      if ('storeCover' in target.dataset) {
        const none = () => { if (target.isConnected) target.dataset.none = ''; };
        if (target.dataset.storeCover) api('store_cover', { url:target.dataset.storeCover }).then(answer => answer?.src ? show(answer.src) : none(), none); else none();
        continue;
      }
      const cached = game?.cover || target.dataset.cover;
      if (cached) show(cached);
      /* 找不到图就不占图位，也不拿首字顶替 */
      if (!cached || target.closest('.ag-work-head')) art(game?.id, 'download', title).then(asset => asset?.src ? show(asset.src, true) : cached || (target.dataset.none = ''));
    }
  });
  return {
    reset: () => observer.disconnect(),
    thumb(item) {
      const box = document.createElement('span');
      box.className = 'lo-thumb';
      box.setAttribute('aria-hidden', 'true');
      box.dataset.title = item.title || item.name;
      if (item.store) box.dataset.storeCover = item.cover || '';
      if (/^data:image\/(?:jpeg|png|webp|gif);base64,/.test(item.cover)) box.dataset.cover = item.cover;
      observer.observe(box);
      return box;
    }
  };
}

export function mountLibraryOnline({ main, pod, api, invoke, locale, esc, toast, onOpenBook, onShelfChange, openSettings, games = () => [], kinds = 'games', localCount, onSeeAll, onOpenGame, onOpenVideo, onAddResource }) {
  const w = libraryOnlineWords(locale), aw = aggregateWords(locale);
  const panel = document.createElement('section');
  panel.className = 'lo-panel'; panel.hidden = true; panel.dataset.libraryOnline = '';
  panel.innerHTML = `<header class="lo-head"><button type="button" class="lo-toggle" data-lo-toggle aria-expanded="false">${aggregateIcon('globe')}<strong>${w.online}</strong>
      <span class="lo-status" data-lo-status role="status" aria-live="polite"></span>${aggregateIcon('chevron')}</button>
      <button type="button" class="lo-all" data-lo-all>${w.seeAll}</button>${onAddResource ? `<button type="button" class="lo-all" data-lo-resource>${w.addResource}</button>` : ''}</header>
    <div class="lo-body" data-lo-body><div class="lo-media" data-lo-media hidden></div><p class="lo-fails" data-lo-fails hidden></p><section class="lo-stores" data-lo-stores hidden><h3></h3><div data-lo-store-results></div><p class="lo-credit"></p></section><div data-lo-results></div><p class="lo-credit">${w.credit}</p></div>`;
  main.append(panel);
  const $ = selector => panel.querySelector(selector), status = $('[data-lo-status]'), fails = $('[data-lo-fails]'), toggle = $('[data-lo-toggle]');
  let words = '', chosen = null, pending = 0, progress = null, docked = null;
  const unified = [].concat(kinds).includes('books');
  const previews = gamePreviews(api, games);
  const resultBody = $('[data-lo-body]'), bookHost = document.createElement('div');
  let books = null, bookSites = 0, stopDownloads;
  if (unified) {
    const labels = { zh:['游戏', '小说与漫画'], en:['Games', 'Novels and manga'], ja:['ゲーム', '小説・漫画'] }[locale] || ['Games', 'Books'];
    const gameHost = $('[data-lo-results]');
    gameHost.dataset.label = labels[0];
    bookHost.dataset.label = labels[1];
    gameHost.after(bookHost);
    bookHost.hidden = true;
  }
  /* 2026-12-25 正版商店：自己一段，在下面那些结果的前面；一家商店一张卡 (official-stores.js) */
  const storeHost = $('[data-lo-stores]'), storePreviews = gamePreviews(api, games);
  storeHost.querySelector('h3').textContent = storeWords(locale).title; storeHost.querySelector('.lo-credit').textContent = storeWords(locale).credit;
  const stores = siteResults($('[data-lo-store-results]'), { locale, preview:storePreviews.thumb, query:() => words, onChoose:(item, line) => openStorePage(item, { api, locale, line }) });
  let storeSites = 0;
  function reset() { previews.reset(); storePreviews.reset(); books?.stop(); bookSites = storeSites = 0; results.reset(); stores.reset(); media.reset(); mediaHost.hidden = true; storeHost.hidden = true; }
  /* 2026-12-18: one block per work, its download sources under it (remote-aggregate.js) */
  const results = siteResults($('[data-lo-results]'), { locale, preview:previews.thumb, byWork:true, query:() => words, popularity:titles => api('work_popularity', { titles }), onChoose:(item, line) => item.resource ? openFound(item, line) : openResult(item, { api, invoke, locale, line,
    askConsent:async () => (await import('./downloads-panel.js')).ensureConsent({ api, locale }),
    /* the app's own 下载 page (it can start a finished game); a bare one only where the app has not mounted it */
    onDownload:async () => { const m = await import('./downloads-panel.js'); await (m.showDownloads() || m.openDownloads({ api, locale, invoke, onOpenGame })); },
    onBrowse:async route => { const { openRemoteGames } = await import('./remote-games.js'); await openRemoteGames({ api, invoke, locale, onOpenGame, route }); } }) });
  /* 自己加的资源里搜到的：游戏进下载，影视在这里放，有声书交给系统里的播放器或浏览器 */
  const mediaHost = $('[data-lo-media]');
  mediaHost.dataset.label = w.media;
  const media = siteResults(mediaHost, { locale, query:() => words, onChoose:openFound });
  async function openFound({ name, resource }, line) {
    try {
      if (resource.kind === 'game') {
        await api('remote_game_library', { operation:'download', libraryId:resource.id, path:resource.path, work:name });
        line.textContent = aw.started(name);
        const m = await import('./downloads-panel.js'); await (m.showDownloads() || m.openDownloads({ api, locale, invoke, onOpenGame })); return;
      }
      const video = resource.video ? (await api('video_add', { connection:resource.id, id:resource.video })).id : (await api('resource_library', { operation:'open', id:resource.id, path:resource.path })).video;
      if (video) onOpenVideo?.(video);
    } catch (error) { line.textContent = (await import('./resources.js')).resourceError(error, locale); }
  }
  /* 2026-12-15 (owner: 搜索框也是要记住本地和在线下载资源可以同时一起用一起搜): docked in the unified library's main area the online
     part opens with the local matches instead of folding to one line; the two sit one after the other, each under its own heading */
  const open = () => chosen ?? (!!docked || localCount() === 0);
  function paintState() {
    const expanded = open();
    panel.toggleAttribute('data-open', expanded); toggle.setAttribute('aria-expanded', String(expanded)); toggle.title = expanded ? w.hide : w.show;
    const gameSites = results.found(), found = gameSites + bookSites + storeSites + media.found();
    resultBody.toggleAttribute('data-games', gameSites > 0);
    // Login and retry actions also need a column when no source returned items.
    resultBody.toggleAttribute('data-books', unified && !bookHost.hidden);
    status.textContent = pending ? (progress && progress[1] ? aw.searching(progress[0], progress[1]) : w.searching) : found ? w.found(found) : w.none;
    panel.dataset.state = pending ? 'searching' : found ? 'found' : 'none';
    place();
  }
  /* under the capsule wherever the library put it (centre, beside a single game, the list's top row) */
  function place() {
    if (panel.hidden || docked) return;
    const m = main.getBoundingClientRect(), p = pod.getBoundingClientRect();
    if (!p.width) return;
    const width = Math.min(Math.max(p.width, 640), m.width - 48), top = p.bottom - m.top + main.scrollTop + 12;
    const left = Math.max(24, Math.min(p.left + p.width / 2 - m.left - width / 2, m.width - width - 24));
    panel.style.left = left + 'px'; panel.style.top = top + 'px'; panel.style.width = width + 'px';
    panel.style.setProperty('--lo-room', Math.max(180, m.height - (p.bottom - m.top) - 32) + 'px');
  }
  let settling = 0;
  const settle = () => { const until = performance.now() + 450; cancelAnimationFrame(settling); const step = () => { place(); if (performance.now() < until) settling = requestAnimationFrame(step); }; settling = requestAnimationFrame(step); };
  pod.addEventListener('transitionend', place);
  addEventListener('resize', place);
  toggle.onclick = () => { chosen = !open(); paintState(); };
  $('[data-lo-all]').onclick = () => onSeeAll?.(words);
  if (onAddResource) $('[data-lo-resource]').onclick = () => onAddResource();
  function failLine(text) { fails.hidden = false; fails.textContent = fails.textContent ? fails.textContent + '；' + text : text; }
  const runner = createSearchAll({ api, invoke, locale, kinds,
    onStart:(next, count) => { words = next; chosen = null; panel.hidden = false; main.classList.add('lo-on');
      reset(); pending = count; progress = null; fails.hidden = true; fails.textContent = ''; paintState(); settle(); },
    onGroups:(groups, provider) => {
      if (provider.id === STORE_PROVIDER) {
        storePreviews.reset();
        stores.add(groups);
        storeHost.hidden = false;
        storeSites += groups.filter(group => group.items.length && !group.link).length;
      } else if (provider.id === 'novel-sources') {
        void ensureNovelStyle();
        if (!books) {
          const downloads = createDownloadStore(api);
          // Keep tracking imports when the query is cleared or replaced, until the library closes.
          stopDownloads = downloads.subscribe((state, finished) => { if (finished.length) onShelfChange?.(); });
          books = createUnifiedSearch(bookHost, { api, esc, locale, downloads, onOpenBook, onShelfChange, openSettings, toast, preview:true,
            onPreviewCount:count => { bookSites = count; paintState(); } });
        }
        for (const { source, result } of groups) books.previewBatch(words, source, result);
        return;
      } else {
        const watch = groups.filter(group => group.media), play = groups.filter(group => !group.media);
        if (watch.length) { mediaHost.hidden = false; media.add(watch); }
        if (play.length) { previews.reset(); results.add(play); }
      }
      paintState();
    },
    onProgress:(done, total) => { progress = [done, total]; paintState(); },
    onFail:(e, provider) => failLine(e?.problem ? aggregateProblem(e.problem, locale).title : w.failed(provider.id === 'novel-sources' ? bookHost.dataset.label : (provider.name?.[locale] || provider.name?.en || (typeof provider.name === 'string' ? provider.name : '')) || w.sites)),
    onSettled:(provider, left) => { pending = left; paintState(); },
    onClear:() => { words = ''; pending = 0; panel.hidden = true; main.classList.remove('lo-on'); reset(); } });
  return {
    /* every change of the search box; the library itself filters at once, online waits for a pause */
    query(text) { if (!runner.query(text) && !panel.hidden) paintState(); },
    /* the library redrew (local matches changed): fold or open, and follow the capsule */
    sync() { if (!panel.hidden) { paintState(); settle(); } },
    /* 统一库（管理视图）把在线结果放进自己主区的一格里，跟着内容走，不再浮在胶囊下面盖住工具条；null 放回原处 */
    dock(slot) {
      docked = slot || null;
      if (docked) { docked.append(panel); panel.dataset.docked = ''; panel.style.left = panel.style.top = panel.style.width = ''; }
      else if (panel.hasAttribute('data-docked')) { panel.removeAttribute('data-docked'); main.append(panel); place(); }
    },
    close() { runner.cancel(); stopDownloads?.(); reset(); cancelAnimationFrame(settling); removeEventListener('resize', place); panel.remove(); main.classList.remove('lo-on'); }
  };
}
