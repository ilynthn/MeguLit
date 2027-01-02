// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-14 (owner: 搜索可以同时调用这些才对 而且本地有的话也会在下面被同步搜) One search box, every online source at once.
   This module has no page and no DOM: it keeps the list of online providers and runs them together for one search box, after a
   pause in typing, cancelling the run a newer word replaces. Each provider's results are handed on as soon as it answers; one that
   fails is reported on its own and the others carry on. The game library (library-online.js) draws it under its capsule; the
   coming unified library (games and books in one) mounts the same runner with both kinds.

   A provider: { id, kind:'games' | 'books', name, search(query, { api, invoke, locale, signal, emit, progress }) }
     emit(groups)            site groups as they arrive: [{ name, tags, items:[{ name, url, direct } | { name, libraryId, path }], error }]
     progress(done, total)   optional, for a source that knows how far it is
     throw                   the source failed; an Error with .problem carries a combined-search problem code
   registerSearchProvider adds one (a module that offers a new source, e.g. sites driven in a background browser, calls it once
   when it loads); a runner made afterwards includes it. */
import { aggregateSearch } from './remote-aggregate.js';

const providers = [];
export function registerSearchProvider(provider) {
  if (!provider?.id || typeof provider.search !== 'function' || providers.some(p => p.id === provider.id)) return false;
  providers.push({ kind:'games', ...provider });
  return true;
}
export const searchProviders = kinds => providers.filter(p => !kinds || [].concat(kinds).includes(p.kind));

/* the combined search service the user configured: every site it indexes, batch by batch */
registerSearchProvider({ id:'aggregate', kind:'games', name:{ zh:'聚合搜索', en:'Combined search', ja:'横断検索' }, search:async (query, { api, signal, emit, progress }) => {
  const runner = aggregateSearch(api);
  signal.addEventListener('abort', () => runner.cancel(), { once:true });
  let error = null;
  await runner.start(query, page => { progress?.(page.completed || 0, page.total || 0); emit(page.groups || []); if (page.done && page.error) error = page.error; });
  if (error) throw Object.assign(Error('AGGREGATE'), { problem:error });
} });
/* the list entries connected in the 外部网站 window (site file index); nothing to do before the local list notice was accepted */
registerSearchProvider({ id:'site-index', kind:'games', name:null, search:async (query, { api, signal, emit }) => {
  const call = params => api('remote_game_library', { operation:'search', ...params });
  let page;
  try { page = await call({ query }); } catch (e) { if (/HOSTED_CONSENT/.test(String(e?.message || e))) return; throw e; }
  for (let n = 0; page && !signal.aborted && n < 6; n++) {
    const bySite = new Map();
    for (const item of page.items || []) {
      if (!bySite.has(item.site)) bySite.set(item.site, { name:item.site, tags:[], items:[] });
      bySite.get(item.site).items.push({ name:[item.title, item.version && item.version !== item.title ? item.version : ''].filter(Boolean).join(' · '), title:item.title, cover:item.cover, libraryId:item.libraryId, path:item.path, release:item.release });
    }
    if (bySite.size) emit([...bySite.values()]);
    if (page.done || !page.cursor) break;
    page = await call({ cursor:page.cursor });
  }
} });

/* 「添加资源」里能直接搜、或者有文件名单的（services/resources/）：每条各搜各的，先到先给，慢的不拖快的。
   小说漫画由小说那边的搜索管，这里给游戏和 media（影视、有声书）；没有名单的第一次边列边给。 */
registerSearchProvider({ id:'resources', kind:'games', name:{ zh:'我的资源', en:'My resources', ja:'自分のリソース' }, search:async (query, { api, signal, emit }) => {
  const call = (operation, values) => api('resource_library', { operation, ...values });
  const { sources } = await call('sources');
  await Promise.all(sources.map(async source => {
    const seen = new Set();
    try {
      for (let cursor = 0; cursor !== null && !signal.aborted && seen.size < 60;) {
        const page = await call('search', { id:source.id, query, cursor });
        const items = page.items.filter(item => { const key = item.video || item.path; return !seen.has(key) && seen.add(key); })
          .map(item => ({ name:item.name, title:item.name, resource:{ id:source.id, kind:item.kind, path:item.path, video:item.video } }));
        for (const media of [false, true]) { const own = items.filter(item => (item.resource.kind !== 'game') === media); if (own.length) emit([{ name:source.name, tags:[], items:own, media }]); }
        cursor = page.next;
      }
    } catch (error) { emit([{ name:source.name, tags:[], items:[], error:String(error?.message || error) }]); }
  }));
} });

/* A runner for one search box. query(text) on every change: too short clears; otherwise onStart at once (the caller shows
   "searching" under its local results), then after `delay` ms every provider of `kinds` starts at the same time.
   Callbacks: onStart(words, count), onGroups(groups, provider), onProgress(done, total, provider), onFail(error, provider),
   onSettled(provider, pendingLeft), onClear(). Callbacks of a replaced or cancelled run never fire. */
export function createSearchAll({ api, invoke, locale, kinds, delay = 650, minLength = 2, onStart, onGroups, onProgress, onFail, onSettled, onClear } = {}) {
  let words = '', timer = 0, controller = null, pending = 0;
  function stop() { clearTimeout(timer); controller?.abort(); controller = null; pending = 0; }
  function run(query) {
    stop();
    const list = searchProviders(kinds), ctl = new AbortController(), { signal } = ctl;
    controller = ctl; pending = list.length;
    for (const provider of list) {
      const emit = groups => { if (!signal.aborted && groups?.length) onGroups?.(groups, provider); };
      const progress = (done, total) => { if (!signal.aborted) onProgress?.(done, total, provider); };
      Promise.resolve().then(() => provider.search(query, { api, invoke, locale, signal, emit, progress }))
        .catch(error => { if (!signal.aborted) onFail?.(error, provider); })
        .finally(() => { if (signal.aborted) return; pending--; onSettled?.(provider, pending); });
    }
  }
  return {
    query(text) {
      const next = String(text || '').trim();
      if (next === words && (controller || timer)) return false;
      words = next; stop();
      if (next.length < minLength) { onClear?.(); return false; }
      pending = searchProviders(kinds).length;
      onStart?.(next, pending);
      timer = setTimeout(() => { timer = 0; if (words === next) run(next); }, delay);
      return true;
    },
    /* search now, without the pause (Enter, or a caller that already waited) */
    now(text) { words = String(text || '').trim(); if (words.length < minLength) { stop(); onClear?.(); return; } onStart?.(words, searchProviders(kinds).length); run(words); },
    cancel() { stop(); words = ''; },
    get words() { return words; },
    get pending() { return pending; }
  };
}
