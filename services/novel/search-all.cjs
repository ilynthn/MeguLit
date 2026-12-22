// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 书架统一搜索：书架顶部的搜索框同时搜本地书架、联网来源、读者自己设置的来源和书库。
   页面按 sources() 列出的来源各发一次 search()，先到先显示；这里只负责把各来源已有的搜索结果
   整理成同一个形状，不另写搜索：
   - 本地：library.shelf()
   - 成为小说家吧：webnovel.search()；配对来源只在阅读时配对中文，不单独作为结果来源
   - 图书目录（Bangumi）：source/catalogs.cjs，只有书目，点了以后到现有来源找正文（discover-import.cjs）
   - 自定义来源：source/book-site.cjs
   - 我的书库（OPDS / Komga / LANraragi）：hosted/index.cjs
   - 自定义网站：source/websites.cjs。要浏览器会话，只在会话已建立（登录过、或这次运行里打开过）时搜，
     否则返回 NOVEL_WEBSITE_LOGIN，页面写「登录后可搜索」并给去登录的按钮
   同一部作品怎么算：workKey = 去掉卷号副题的书名（discover-import.cjs 的 searchTitle）再按网文配对的 key() 折叠；
   同一部作品的不同部 / 卷不是同一本：volumeKey 记部号、卷号（没有编号时记副题），页面先按 workKey 分作品、
   再按 volumeKey 分卷，只有同一卷的不同来源放在一起。页面不自己解析书名。 */
const library = require('./library.cjs');
const { variantOf, translatorOf } = require('./editions.cjs');
const webnovel = require('./webnovel/index.cjs');
const bookSite = require('./source/book-site.cjs');
const publicCatalog = require('./source/catalogs.cjs');
const { providerFor } = require('./source/builtin-catalog.cjs');
const websites = require('./source/websites.cjs');
const { key } = require('./webnovel/match.cjs');
const { searchTitle } = require('./discover-import.cjs');
const { reasonOf } = require('./source/failure.cjs');
const publicBooks = require('./source/public-books.cjs');
const aliases = require('./title-aliases.cjs');
const rank = require('../../web/result-rank.js');

const LIMIT = 24;
const clip = (value, size = 200) => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, size);
const workKey = title => key(searchTitle(title)) || key(title);
const KANJI = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
const NUM = '([0-9]+|[〇一二三四五六七八九十]+|[IVX]+|[上中下])';
const PART = new RegExp(String.raw`第\s*${NUM}\s*部`);
const VOLUME = [new RegExp(String.raw`第\s*${NUM}\s*[巻卷冊册集]`), new RegExp(String.raw`${NUM}\s*[巻卷]`), new RegExp(String.raw`(?:^|[\s「『(（\p{L}])${NUM}\s*[」』)）]?\s*$`, 'u')];
function numeral(text) {
  if (/^\d+$/.test(text)) return Number(text);
  const upper = text.toUpperCase();
  if (ROMAN[upper]) return ROMAN[upper];
  if ('上中下'.includes(text)) return '上中下'.indexOf(text) + 1;
  if (!text.includes('十')) return KANJI[text] ?? 0;
  const [tens, ones] = text.split('十');
  return (tens ? KANJI[tens] : 1) * 10 + (ones ? KANJI[ones] : 0);
}
/* 同一部作品里的哪一卷：「第一部「兵士の娘I」」「第一部 1」→ p1v1，「第二部「神殿の巫女見習いI」」→ p2v1，「3巻」→ v3。
   整部作品（网文、没有卷号的）→ ''；没有编号但带「」副题的用副题区分。～…～ 是作品的副标语，不算卷 */
function volumeKey(title) {
  const text = String(title || '').normalize('NFKC');
  const rest = text.slice(searchTitle(text).length).replace(/^[\s~～〜―-].*?[~～〜―-]\s*/u, ' ');
  const part = PART.exec(rest);
  const tail = part ? rest.slice(part.index + part[0].length) : rest;
  const volume = VOLUME.map(pattern => pattern.exec(tail)).find(Boolean);
  const parts = [part && 'p' + numeral(part[1]), volume && 'v' + numeral(volume[1])].filter(Boolean);
  if (parts.length) return parts.join('');
  const subtitle = /[「『]\s*(.+?)\s*[」』]/u.exec(rest);
  return subtitle ? 's' + key(subtitle[1]) : '';
}
const shape = (title, display = title) => ({ workKey: workKey(title), volumeKey: volumeKey(display), workTitle: searchTitle(title) || title });
const language = value => {
  const text = String(value || '').toLowerCase();
  if (/^(?:ja|jpn|japanese|日本語|日语|日文)/.test(text)) return 'ja';
  if (/^(?:zh|chi|zho|chinese|中文|汉语|漢語)/.test(text)) return 'zh';
  if (/^(?:en|eng|english|英语|英文|英語)/.test(text)) return 'en';
  return '';
};
const finished = status => status === 'finished' ? true : ['releasing', 'hiatus'].includes(status) ? false : null;

async function hostedLibraries(ctx) {
  try { return (await require('./hosted/index.cjs').dispatch({ operation: 'list' }, ctx)).libraries || []; }
  catch { return []; }
}

/* 页面要搜的来源：没开、没配置的不列，免得每次都显示「失败」 */
async function sources(ctx) {
  const list = [{ id: 'local', group: 'local' }];
  if (webnovel.readSettings(ctx.root).enabled.syosetu) list.push({ id: 'syosetu', group: 'online' });
  list.push({ id: 'bangumi', group: 'online' });
  list.push(...publicBooks.sources);
  const site = bookSite.readConfig(ctx.root);
  const origin = site.origin || site.alternate;
  const builtinSources = new Set(['syosetu', 'bangumi']);
  if (origin && !builtinSources.has(providerFor(origin))) {
    list.push({ id: 'book-site', group: 'custom', name: new URL(origin).hostname });
    if (providerFor(origin)) builtinSources.add(providerFor(origin));
  }
  for (const shelf of await hostedLibraries(ctx)) {
    list.push({ id: 'hosted:' + shelf.id, group: 'custom', name: shelf.name, protocol: shelf.protocol });
  }
  for (const entry of websites.resume(ctx.root, ctx.runtime)) {
    const provider = providerFor(entry.url);
    if (!builtinSources.has(provider)) {
      list.push({ id: 'website:' + entry.id, group: 'custom', name: entry.name });
      if (provider) builtinSources.add(provider);
    }
  }
  return { sources: list };
}

/* 书名、作者、别名、各版本书名里有一个对得上搜索词或它的别名（title-aliases.cjs：简繁、假名罗马字、容错）就算 */
function local(query, ctx, names = []) {
  const { books } = library.shelf(ctx.db, ctx.root);
  return books.filter(book => {
    const own = [book.title, book.author, ...(book.aliases || []), ...(book.editions || []).map(edition => edition.title)].filter(Boolean);
    return [query, ...names].some(term => own.some(name => aliases.matches(name, term)));
  }).map(book => ({
    source: 'local', group: 'local', id: book.id, title: book.title, author: book.author || '', cover: book.cover || '',
    format: book.format, kind: book.classification?.kind || '', language: language(String(book.languages || '').split(/[,\s]/)[0]), variant: book.variant,
    finished: finished(book.classification?.status), chapters: book.chapterCount || 0, ...shape(book.title),
  }));
}

async function syosetu(query, ctx, ranking) {
  const result = await webnovel.search(ctx.root, { keyword: query, source: 'syosetu', ranking }, ctx.web);
  if (result.error) return result;
  return syosetuItems(result.items, ctx);
}

function syosetuItems(books, ctx) {
  return { items: books.slice(0, LIMIT).map(item => ({
    source: 'syosetu', group: 'online', id: item.id, title: item.title, author: item.author || '', format: 'web', kind: 'novel',
    language: 'ja', finished: typeof item.finished === 'boolean' ? item.finished : null, episodes: item.episodes || 0, short: Boolean(item.short), points: item.points || 0,
    detail: item.intro || '', url: item.url, coverFrom: { source: 'syosetu', title: item.title, author: item.author },
    shelfId: library.remoteBook(ctx.db, 'syosetu', item.id), ...shape(item.title),
    task: { kind: 'syosetu', id: item.id },
  })) };
}

// 书目和原名解析共用在途请求，完成后不保留搜索词。
const pending = new Map();
function lookup(query, ctx) {
  const key = JSON.stringify([ctx.root, query]);
  if (!pending.has(key)) {
    const result = publicCatalog.discover('bangumi', { query, page: 1, order: 'match' }, ctx);
    pending.set(key, result.finally(() => pending.delete(key)));
  }
  return pending.get(key);
}

function catalogItems(result) {
  if (result.error) return { items: [], error: result.error, reason: result.reason };
  return { items: result.books.map(book => ({
    source: result.provider, group: 'online', id: book.id, title: book.title, author: book.author || '', cover: book.cover || '',
    coverFrom: { source: result.provider }, votes: book.votes || 0, format: 'catalog', kind: book.kind || 'novel', language: book.japanese ? 'ja' : '', finished: null, year: book.year || '',
    ...shape(book.title),
    detail: book.description || '', volumes: book.volumes || '', url: book.url,
    task: { kind: 'catalog', bookKind: book.kind || 'novel', provider: result.provider, id: book.id, title: book.title, author: book.author || '', alternate: book.alternate || '',
      aliases: book.aliases || [], cover: book.cover || '', url: book.url || '', isbn: book.isbn || '', year: book.year || '',
      publisher: book.publisher || '', intro: book.description || '' },
  })) };
}

async function site(query, ctx) {
  const result = await bookSite.discover({ query, page: 1, order: 'match' }, ctx, false);
  if (result.error) return { items: [], error: result.error };
  if (result.provider === 'syosetu') return syosetuItems(result.books, ctx);
  if (result.catalog) return catalogItems(result);
  const origin = result.host;
  return { items: result.books.filter(book => book.downloadable && ['pdf', 'epub'].includes(book.extension)).slice(0, LIMIT).map(book => ({
    source: 'book-site', group: 'custom', name: new URL(origin).hostname, id: book.id, title: book.title, author: book.author || '',
    cover: book.cover || '', coverFrom: { source: 'book-site', origin }, format: book.extension, kind: '', language: language(book.language),
    variant: variantOf({ language: book.language, title: book.title, author: book.author }), finished: null, year: book.year || '', size: book.size || '',
    ...(book.publisher ? { publisher: book.publisher } : {}), ...shape(book.originalTitle || book.title, book.title),
    task: { kind: 'book-site', origin, id: book.id, hash: book.hash, extension: book.extension, title: book.title },
  })) };
}

async function hosted(libraryId, query, ctx) {
  const shelf = (await hostedLibraries(ctx)).find(entry => entry.id === libraryId);
  if (!shelf) return { items: [], error: 'HOSTED_LIBRARY' };
  try {
    const { items } = await require('./hosted/index.cjs').dispatch({ operation: 'browse', libraryId, query }, ctx);
    return { items: items.filter(item => item.kind === 'book').slice(0, LIMIT).map(item => ({
      source: 'hosted', group: 'custom', name: shelf.name, libraryId, id: item.ref, title: item.title, author: item.author || '',
      format: 'hosted', protocol: shelf.protocol, kind: item.bookKind || (shelf.protocol === 'lanraragi' ? 'comic' : 'novel'), language: '', finished: null,
      ...shape(item.title), task: { kind: 'hosted', libraryId, ref: item.ref, title: item.title },
    })) };
  } catch (error) { return { items: [], error: error.message }; }
}

async function website(siteId, query, ctx) {
  const entry = websites.resume(ctx.root, ctx.runtime).find(site => site.id === siteId);
  const provider = providerFor(entry?.url);
  if (provider === 'syosetu') return syosetu(query, ctx);
  if (provider) return catalogItems(await publicCatalog.discover(provider, { query, page: 1, order: 'match' }, ctx));
  const call = (operation, extra = {}) => websites.dispatch({ operation, id: siteId, ...extra }, ctx);
  if (!(await call('session')).ready) return { items: [], error: 'NOVEL_WEBSITE_LOGIN' };
  const result = await call('browse', { query, page: 1, order: 'match' });
  if (result.error) return { items: [], error: result.error };
  const name = entry?.name || '';
  return { items: result.books.filter(book => book.downloadable).slice(0, LIMIT).map(book => ({
    source: 'website', group: 'custom', name, siteId, id: book.id, title: book.title, author: book.author || '',
    cover: book.cover ? 'website:' + book.id : '', coverFrom: book.cover ? { website: siteId, bookId: book.id } : null,
    format: book.extension || 'website', kind: '', language: language(book.language),
    variant: variantOf({ language: book.language, title: book.title, author: book.author }), finished: null, year: book.year || '', size: book.size || '',
    ...shape(book.originalTitle || book.title, book.title),
    task: { kind: 'website', siteId, bookId: book.id, title: book.title },
  })) };
}

// 搜索词说的是哪部作品、日文原名是什么，只问 title-aliases.cjs。私有书库、自定义来源和网站的搜索词不发出去查原名。
const originalOf = async (query, ctx) => (await aliases.resolve(query, ctx)).original;

/* 未查到原名时只向同一公开来源补查日文写法，合并原查询，避免丢掉字面命中 */
async function searchSpelling(search, word, spelling) {
  if (!spelling) return search(word);
  const [literal, extra] = await Promise.allSettled([search(word), search(spelling)]);
  const other = extra.value;
  if (!other?.items?.length) {
    if (literal.status === 'rejected') throw literal.reason;
    return literal.value;
  }
  if (!literal.value?.items?.length) return other;
  const items = new Map();
  for (const item of [...literal.value.items, ...other.items]) {
    const id = item.id || item.title;
    if (!items.has(id)) items.set(id, item);
  }
  return { ...literal.value, items: [...items.values()] };
}

async function webSearch(request, ctx) {
  const keyword = clip(request.keyword, 160);
  // the paired-translation source (a local signed pack) is searched by its own Chinese titles, not by the Japanese original
  const paired = Boolean(request.source) && request.source === require('../site-code.cjs').partner()?.id;
  const alias = paired || request.ranking ? '' : await originalOf(keyword, ctx);
  const search = word => webnovel.search(ctx.root, { ...request, keyword: word }, ctx.web);
  const spelling = !alias && !request.ranking && request.source === 'syosetu' && aliases.zeroTitleForms(keyword)[0];
  let result = await searchSpelling(search, alias || keyword, spelling);
  if (alias && !result.error && !result.items.length) result = await search(keyword);
  if (alias) result.alias = alias;
  if (keyword && !request.ranking && !request.order && !paired) {
    result.items = result.items.map(item => annotate({ ...item, detail: item.intro }, [keyword, alias, spelling].filter(Boolean))).sort(compare);
  }
  if (result.error) result.reason = reasonOf(result, ctx.runtime);
  else if (!result.items.length && !result.searchUrl) Object.assign(result, { empty: true, reason: 'no_content' });
  return result;
}

function annotate(item, terms) {
  const readable = !['wish', 'catalog'].includes(item.format);
  const titles = [item.title, item.task?.alternate, ...(item.task?.aliases || [])].filter(Boolean);
  const best = Math.max(0, ...terms.flatMap(term => titles.map(name => aliases.relevance(name, term))));
  const relevance = Math.max(100, best) + (readable ? 20 : 0) + (item.source === 'local' ? 5 : 0) - (item.short ? 10 : 0);
  /* the rule inputs of web/result-rank.js, folded by title-aliases.cjs key; its relevance also knows readings and romaji
     (400 the same name, 300 starts with it, 200 holds it, 120 only a fuzzy spelling), so a match it saw counts */
  const fuzzy = best > 0 && best < 200;
  const features = rank.bestFeatures(terms.map(term => rank.features(titles, term, aliases.key, { fuzzy })));
  if (features) {
    const count = String(terms[0] || '').trim().split(/\s+/).length;
    if (best >= 400) features.exact = true;
    if (best >= 200 && !features.words) Object.assign(features, { words: count, proximity: true });
    if (best >= 300) features.position = 0;
  }
  const volume = Number(/v(\d+)$/.exec(item.volumeKey)?.[1]) || null;
  /* variant：配双语用的语言（中文分简体、繁体，editions.variantOf）；来源只写了中文的按书名、作者、简介的字形判断 */
  const variant = item.variant || (item.language ? variantOf({ language: item.language, title: item.title, author: item.author, intro: item.detail || item.task?.intro }) : '');
  const translator = item.translator || translatorOf(item.author);
  return { ...item, variant, ...(translator ? { translator } : {}), author: /^none$/i.test(item.author) ? '' : item.author || '', cover: item.cover || '',
    kind: item.kind || 'novel', volume, volumes: item.volumes || '', detail: item.detail || item.task?.intro || '',
    readable, relevance, features, votes: Number(item.votes) || 0, points: Number(item.points) || 0, access: !readable ? 'catalog' : item.access || 'direct',
    ...(!readable ? { reason: 'no_content' } : {}) };
}
/* the order is web/result-rank.js's, the same the pages use; a book that can be read first when that does not decide */
const compare = (a, b) => rank.compareResults({ ...a, sources: 1 }, { ...b, sources: 1 })
  || Number(b.readable) - Number(a.readable) || Number(b.source === 'local') - Number(a.source === 'local') || Number(a.short) - Number(b.short)
  || a.title.localeCompare(b.title, 'ja', { numeric: true });

async function fetchSource(id, query, ctx, ranking, names = []) {
  if (id === 'local') return { items: local(query, ctx, names) };
  if (id === 'syosetu') return syosetu(query, ctx, ranking);
  if (id === 'bangumi') return catalogItems(await lookup(query, ctx));
  if (id === 'book-site') return site(query, ctx);
  if (id.startsWith('hosted:')) return hosted(id.slice(7), query, ctx);
  if (id.startsWith('website:')) return website(id.slice(8), query, ctx);
  if (publicBooks.has(id)) {
    const books = ranking === 'latest' ? await publicBooks.latest(id, ctx, LIMIT) : await publicBooks.search(id, query, ctx);
    return { items: books.map(book => ({ ...book, ...shape(book.title) })) };
  }
  return { items: [], error: 'NOVEL_SEARCH_SOURCE' };
}

async function search(request, ctx) {
  const query = clip(request.query, 160);
  const source = String(request.source || '');
  // 小说家吧按日、周、月积分排序；公开来源只有 latest（少年ジャンプ＋ 近期开放的免费章节），给发现页的入口用。
  const ranking = query ? '' : source === 'syosetu' && ['day', 'week', 'month'].includes(request.ranking) ? request.ranking
    : publicBooks.has(source) && request.ranking === 'latest' ? 'latest' : '';
  if (!query && !ranking) return { source, items: [], empty: true, reason: 'no_content' };
  if (source === 'all') {
    const list = (await sources(ctx)).sources;
    const results = await Promise.all(list.map(entry => search({ query, source: entry.id }, ctx)));
    const localIndex = results.findIndex(result => result.source === 'local');
    if (localIndex >= 0 && aliases.cached(query, ctx).names.length) results[localIndex] = await search({ query, source: 'local' }, ctx);
    const items = results.flatMap(result => result.items).sort(compare);
    const failures = results.filter(r => r.error).map(({ source, error, reason }) => ({ source, error, reason }));
    const alias = results.find(result => result.alias)?.alias;
    return { source, items, failures, ...(alias ? { alias } : {}), ...(!items.length ? { empty: true, reason: failures[0]?.reason || 'no_content' } : {}) };
  }

  try {
    /* 私有书库只在本机和用户自己的服务器之间搜，搜索词不发给 Bangumi 查原名 */
    const translate = source === 'syosetu' || source === 'bangumi' || publicBooks.has(source);
    const { original, names } = source === 'local' ? aliases.cached(query, ctx)
      : translate && !ranking ? await aliases.resolve(query, ctx) : { original: '', names: [] };
    const alias = source === 'local' ? '' : original;
    const spelling = !alias && !ranking && ['syosetu', 'bangumi'].includes(source) && aliases.zeroTitleForms(query)[0];
    let result = await searchSpelling(word => fetchSource(source, word, ctx, ranking, names), alias || query, spelling);
    if (alias && !result.items.length && !result.error) result = await fetchSource(source, query, ctx);
    const terms = [query, ...names, ...(spelling ? [spelling] : [])];
    let items = result.items.map(item => annotate(item, terms));
    if (!ranking) items.sort(compare);
    items = items.slice(0, source === 'local' ? 60 : LIMIT);
    return { source, items, ...(alias ? { alias } : {}), ...(ranking ? { ranking } : {}),
      ...(result.error ? { error: result.error, reason: result.reason || reasonOf(result, ctx.runtime), attempts: result.attempts || [] }
        : !items.length ? { empty: true, reason: 'no_content' } : {}) };
  } catch (error) {
    return { source, items: [], error: 'NOVEL_SEARCH_FAILED', reason: reasonOf(error, ctx.runtime) };
  }
}

module.exports = { sources, search, webSearch, workKey, volumeKey };
