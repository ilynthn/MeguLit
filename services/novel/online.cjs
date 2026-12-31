// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { readOnlineInfo, setOnlineInfo, lookupState, cacheOnlineCover, canFetchCover, imageExt, editionLookupTitles, editionRecords } = require('./library.cjs');
const { catalogs, searchMoegirl } = require('./catalogs.cjs');
const { chineseReviews, findWeRead } = require('./chinese-reviews.cjs');
const worldReviews = require('./world-reviews.cjs');
const { isbnOf, titleParts, bestMatch } = require('./identity.cjs');
const { label, titleFromChapters } = require('./editions.cjs');
const { searchKey } = require('./search-titles.cjs');
const { openStore } = require('../store.cjs');
const { api: endpoint, routedFetch, searchOptions } = require('./bangumi-network.cjs');
const classification = require('./classification.cjs');
const aozoraEditions = require('./aozora-editions.cjs');
const { simplify } = require('./forms.cjs');
const { hans } = require('../chinese-script.cjs');

const coverLimit = 600 * 1024;
const text = (value, max = 250) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const asId = value => {
  const raw = String(value ?? '').trim();
  const match = /^(?:https:\/\/(?:bgm\.tv|bangumi\.tv|chii\.in)\/subject\/)?([1-9]\d{0,9})\/?$/i.exec(raw);
  return match ? Number(match[1]) : 0;
};

function coverUrl(raw) {
  try {
    const url = new URL(raw);
    return url.origin === 'https://lain.bgm.tv' && !url.username && !url.password && url.pathname.startsWith('/pic/cover/')
      ? url.href : '';
  } catch { return ''; }
}

/* Bangumi 简介末尾常挂一段编者注（十二国記：「文庫未収録：漂舶」），不是故事简介：空行之后、以短标签加冒号开头的短段落去掉 */
const NOTE = /^[^\n：:。！？]{1,12}[：:][\s\S]{0,60}$/;
function summaryOf(value) {
  const parts = text(value, 6500).split(/(\n\s*\n)/);
  while (parts.length > 1 && NOTE.test(parts.at(-1).trim())) parts.splice(-2);
  return parts.join('').trim();
}

function normalizeSubject(raw) {
  if (!raw || raw.type !== 1 || raw.nsfw || !asId(raw.id)) return null;
  const rating = Number(raw.rating?.score);
  const votes = Math.max(0, Math.trunc(Number(raw.rating?.total) || 0));
  const info = Array.isArray(raw.infobox) ? raw.infobox : [];
  const fact = keys => {
    const value = info.find(item => keys.includes(item?.key))?.value;
    return text(Array.isArray(value) ? value.map(item => text(item?.v)).filter(Boolean).join('、') : value);
  };
  const aliases = info.find(item => ['别名', '別名'].includes(item?.key))?.value;
  return {
    subjectId: asId(raw.id), title: text(raw.name), alternate: text(raw.name_cn), date: text(raw.date || raw.air_date, 25),
    aliases: (Array.isArray(aliases) ? aliases.map(item => text(item?.v)) : [text(aliases)]).filter(Boolean).slice(0, 12),
    author: fact(['作者', '原作', '著者']), illustrator: fact(['插图', '插画', 'イラスト', '挿絵']),
    publisher: fact(['出版社', '出版', '発行所', 'レーベル']), isbn: isbnOf(fact(['ISBN', 'ISBN-13', 'ISBN13'])),
    summary: summaryOf(raw.summary), platform: text(raw.platform, 45),
    artist: fact(['作画', '漫画', '作画・漫画']), label: fact(['レーベル', '文库', '文庫', '书系']), serial: fact(['连载杂志', '連載誌', '掲載誌']),
    volumes: fact(['册数', '卷数', '巻数']), ended: text(fact(['结束', '完结']), 25),
    tags: (Array.isArray(raw.tags) ? raw.tags : []).filter(tag => tag?.count >= 3).map(tag => text(tag.name, 30)).filter(Boolean).slice(0, 16),
    coverUrl: coverUrl(raw.images?.common) || coverUrl(raw.images?.medium) || coverUrl(raw.images?.large),
    score: votes && rating > 0 && rating <= 10 ? rating : null, votes
  };
}

/* 服务里拿 Bangumi 条目都走这里：中文简介和中文名转成简体（services/chinese-script.cjs） */
async function subjectFrom(raw) {
  const subject = normalizeSubject(raw);
  if (subject) [subject.summary, subject.alternate] = await Promise.all([hans(subject.summary), hans(subject.alternate)]);
  return subject;
}

function network(runtime) {
  if (!runtime?.reviews) throw Error('PERSISTENT_RUNTIME_REQUIRED');
  return runtime.reviews();
}

function bangumiSource(root, source, relaySearch = false) {
  const fetcher = (url, init) => routedFetch(root, source.fetcher || fetch, url, init, { relaySearch });
  return {
    fetcher,
    request: (url, init, type) => source.request(url, init, type, fetcher),
    cached: (key, ttl, load) => source.cached(`bangumi:${relaySearch}:${key}`, ttl, load)
  };
}

function requireBook(db, id) {
  if (!/^novel-[a-f\d]{16}$/.test(id) ||
      !db.prepare("SELECT id FROM novels WHERE id=? AND status='active'").get(id)) throw Error('NOVEL_NOT_FOUND');
}

function providerOf(request) {
  const provider = request.provider || 'bangumi';
  if (provider !== 'bangumi' && !catalogs.has(provider)) throw Error('NOVEL_ONLINE_PROVIDER');
  return provider;
}

function catalogResults(source, provider, query, refresh = false, options) {
  const lookup = () => catalogs.get(provider).search(source, query, options);
  return refresh ? lookup() : source.cached(`novel:${provider}:search:${options ? JSON.stringify(options) : ''}${query}`, 5 * 60_000, lookup);
}

/* 分类只读已经配好的书目，结果写进 megulit.sqlite，书架离线也能筛。 */
function reclassify(db, root, id) {
  const row = db.prepare("SELECT id,local_path,original,word_count FROM novels WHERE id=? AND status='active'").get(id);
  if (row) classification.saveAuthority(db, root, row, { anilist: readOnlineInfo(root, id, 'anilist'),
    bangumi: readOnlineInfo(root, id), ndc: readOnlineInfo(root, id, 'ndc') });
}

/* 作品的 NDC：国会图书馆按书名（有作者时加作者）检索到的各版本里占多数的分类。
   有正文的书不采信漫画改编的分类；没有作者可限定时只算书名对得上的条目。 */
async function workNdc(source, book, textual) {
  const title = titleParts(book.title).base;
  const candidates = await catalogResults(source, 'ndl', title, false, book.author ? { creator: book.author } : undefined);
  const votes = new Map();
  for (const item of candidates) {
    const kind = classification.ndcClass(item.ndc).kind;
    if (!kind || (textual && kind === 'comic') || (!book.author && !bestMatch({ title }, [item]))) continue;
    const code = kind === 'comic' ? '726.1' : item.ndc.slice(0, 3);
    votes.set(code, (votes.get(code) || 0) + 1);
  }
  const code = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
  return code ? { recordId: code, ndc: code, title, url: 'https://ndlsearch.ndl.go.jp/' } : null;
}

function getSubject(source, id, refresh = false) {
  const fetchSubject = async () => {
    const result = await subjectFrom(await source.request(endpoint + '/subjects/' + id, {}, 'json'));
    if (!result || result.subjectId !== id) throw Error('NOVEL_ONLINE_NOT_BOOK');
    return result;
  };
  return refresh ? fetchSubject() : source.cached('novel:subject:' + id, 15 * 60_000, fetchSubject);
}

async function search(db, runtime, id, request, root = runtime?.root) {
  requireBook(db, id);
  const query = text(request.query, 180);
  if (!query) return { items: [] };
  const source = network(runtime);
  const provider = providerOf(request);
  if (provider !== 'bangumi') return { items: await catalogResults(source, provider, query) };
  return { items: await searchBangumi(bangumiSource(root, source, true), query) };
}

async function searchBangumi(source, query, byTitle = false) {
  const exact = byTitle ? 0 : asId(query);
  if (exact) return [await getSubject(source, exact)];
  return source.cached('novel:search:' + query, 5 * 60_000, async () => {
    const response = await source.request(...searchOptions(query), 'json');
    return (await Promise.all((Array.isArray(response.data) ? response.data : []).map(subjectFrom))).filter(Boolean);
  });
}

function libraryImageUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return '';
    if (url.hostname === 'covers.openlibrary.org' && /^\/b\/(?:id|isbn|olid)\/[\dOLMX-]+-[SML]\.jpg$/.test(url.pathname)) {
      url.search = '?default=false';
      return url.href;
    }
    if (url.hostname === 'archive.org' && /^\/download\/[sml]_covers_\d+\/[\w.-]+\.zip\/\d+-[SML]\.jpg$/.test(url.pathname)) return url.href;
    if (/^ia\d+\.us\.archive\.org$/.test(url.hostname) && url.pathname === '/view_archive.php' &&
        /^\d+-[SML]\.jpg$/.test(url.searchParams.get('file') || '') &&
        /^\/\d+\/items\/[sml]_covers_\d+\/[\w.-]+\.zip$/.test(url.searchParams.get('archive') || '')) return url.href;
  } catch { /* Invalid URL. */ }
  return '';
}

/* 近乎空白的封面（Open Library 上只有一页白纸的扫描件）：JPEG 压得极小，每个像素不到 0.05 字节而且整张不到 4 KB。
   正常封面哪怕只有 144×204 也有近 10 KB。只认 JPEG：其他格式的空白图没见过。 */
function blankCover(bytes) {
  if (bytes.length >= 4096 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  for (let i = 2; i + 9 < bytes.length;) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const marker = bytes[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const pixels = bytes.readUInt16BE(i + 5) * bytes.readUInt16BE(i + 7);
      return pixels >= 120 * 120 && bytes.length / pixels < .05;
    }
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  return false;
}

async function fetchCover(source, image, provider = 'bangumi') {
  const small = provider === 'bangumi' && coverUrl(image)?.replace('/pic/cover/l/', '/pic/cover/c/');
  if (small && small !== image && String(image).includes('/pic/cover/l/')) {
    const large = await readCover(source, image, provider).catch(error => {
      if (error.message !== 'NOVEL_ONLINE_COVER') throw error;
      return null;
    });
    return large || readCover(source, small, provider);
  }
  return readCover(source, image, provider);
}

async function readCover(source, image, provider) {
  const allowed = provider === 'chikuma' ? aozoraEditions.imageUrl : provider === 'openlibrary' ? libraryImageUrl : coverUrl;
  let url = allowed(image);
  let res;
  const signal = AbortSignal.timeout(provider === 'bangumi' ? 15000 : 7000);
  for (let hop = 0; url && hop < 4; hop++) {
    res = await source.fetcher(url, {
      redirect: 'manual', headers: { 'User-Agent': 'MeguLit (desktop novel library)' }, signal
    });
    if (res.status < 300 || res.status >= 400) break;
    await res.body?.cancel().catch(() => {});
    const location = res.headers.get('location');
    url = location && allowed(new URL(location, url));
  }
  if (!res) throw Error('NOVEL_ONLINE_COVER');
  if (res.status === 404) return null;
  const size = Number(res.headers.get('content-length'));
  if (!res.ok || size > coverLimit || !res.body || !/^image\/(?:jpe?g|png|gif|webp)(?:;|$)/i.test(res.headers.get('content-type') || '')) {
    await res.body?.cancel().catch(() => {});
    throw Error('NOVEL_ONLINE_COVER');
  }
  const chunks = [];
  let count = 0;
  for await (const part of res.body) {
    count += part.length;
    if (count > coverLimit) throw Error('NOVEL_ONLINE_COVER');
    chunks.push(part);
  }
  const bytes = Buffer.concat(chunks, count);
  if (!imageExt(bytes) || count < 512) throw Error('NOVEL_ONLINE_COVER');
  /* 一张近乎空白的图不是封面：当作这个来源没有封面 */
  if (blankCover(bytes)) return null;
  return bytes;
}

async function save(db, root, runtime, id, request) {
  requireBook(db, id);
  const community = chineseReviews.get(request.provider);
  if (community?.byUrl) {
    const record = await community.byUrl(network(runtime), text(request.url, 300));
    return setOnlineInfo(db, root, id, { ...record, fetchedAt: Date.now() }, null, request.provider);
  }
  const provider = providerOf(request);
  const current = readOnlineInfo(root, id, provider);
  const refresh = request.refresh === true;
  if (provider !== 'bangumi') {
    const source = network(runtime);
    const recordId = refresh ? current?.recordId : text(request.recordId, 60);
    const query = refresh ? current?.matchQuery : text(request.query, 180);
    if (!recordId || !query) throw Error('NOVEL_ONLINE_SELECT_BOOK');
    const records = await catalogResults(source, provider, query, refresh);
    const match = records.find(record => record.recordId === recordId);
    if (!match) throw Error('NOVEL_ONLINE_NOT_BOOK');
    const record = await (catalogs.get(provider).expand?.(source, match) || match);
    if (refresh && readOnlineInfo(root, id, provider)?.recordId !== recordId) throw Error('NOVEL_ONLINE_SELECT_BOOK');
    const saved = setOnlineInfo(db, root, id, { ...record, matchQuery: query, fetchedAt: Date.now() }, null, provider);
    reclassify(db, root, id);
    return saved;
  }
  const subjectId = refresh ? current?.subjectId : asId(request.subjectId);
  if (!subjectId) throw Error('NOVEL_ONLINE_SELECT_BOOK');
  const source = bangumiSource(root, network(runtime));
  const record = await getSubject(source, subjectId, refresh);
  const bytes = !refresh && request.useCover === true
    ? await fetchCover(source, record.coverUrl).then(bytes => {
      if (!bytes) throw Error('NOVEL_ONLINE_COVER');
      return bytes;
    })
    : null;
  if (refresh && readOnlineInfo(root, id)?.subjectId !== subjectId) throw Error('NOVEL_ONLINE_SELECT_BOOK');
  const saved = setOnlineInfo(db, root, id, {
    ...record,
    /* 用户自己选的条目：Bangumi 同步不再问（services/bangumi-sync/types.cjs） */
    ...((refresh ? current?.manual : true) ? { manual: true } : {}),
    coverFile: refresh ? current?.coverFile || '' : '',
    fetchedAt: Date.now()
  }, bytes);
  reclassify(db, root, id);
  return saved;
}

function clear(db, root, id, request) {
  const cleared = setOnlineInfo(db, root, id, null, null, providerOf(request));
  reclassify(db, root, id);
  return cleared;
}

async function worldScore(db, root, runtime, id, provider) {
  requireBook(db, id);
  const row = db.prepare('SELECT id,source,remote_id,title,author,languages,original,local_path,word_count FROM novels WHERE id=?').get(id);
  if (['hosted', 'hosted-preview'].includes(row.source)) return null;
  const [edition] = editionRecords(db, root, [row]);
  const titles = [...new Set([edition.originalTitle, edition.title, ...edition.aliases]
    .filter(value => typeof value === 'string' && value.length <= 180 && !/[\\/\r\n]/.test(value)))];
  const source = network(runtime);
  return worldReviews.lookup(source, provider, { titles, query: titleParts(titles[0]).base, author: edition.author,
    isbn: isbnOf(edition.isbn), comic: classification.fileKind(root, row) === 'comic',
    ncode: row.source === 'syosetu' && /^n\d{4}[a-z]{1,3}$/i.test(row.remote_id) ? row.remote_id.toLowerCase() : '' },
  (query, options) => catalogResults(source, 'anilist', query, false, options));
}

async function reviews(db, root, runtime, id, request) {
  requireBook(db, id);
  const provider = request.provider || 'bangumi';
  if (worldReviews.providers.has(provider)) {
    const record = await worldScore(db, root, runtime, id, provider);
    if (!record) throw Error('NOVEL_ONLINE_SELECT_BOOK');
    return worldReviews.reviews(network(runtime), provider, record);
  }
  const community = chineseReviews.get(provider);
  if (provider !== 'bangumi' && !community) throw Error('NOVEL_ONLINE_PROVIDER');
  const online = readOnlineInfo(root, id, provider);
  if (!online) throw Error('NOVEL_ONLINE_SELECT_BOOK');
  const source = network(runtime);
  const size = [10, 20, 50].includes(Number(request.size)) ? Number(request.size) : 10;
  const wanted = Math.max(1, Math.min(1000, Math.trunc(Number(request.page) || 1)));
  const pageSize = community?.pageSize || 50;
  const ident = { id: online.subjectId };
  const fetcher = community ? null : bangumiSource(root, source).fetcher;
  const load = community
    ? page => community.reviews(source, online.recordId, page)
    : page => source.source('bangumi', ident, page, 'all', fetcher);
  let first = Math.floor((wanted - 1) * size / pageSize);
  let data = await load(first + 1);
  const total = Math.max(Number(data.total) || 0, data.items.length);
  const pages = Math.max(1, Math.min(1000, Math.ceil(total / size)));
  const page = Math.min(wanted, pages);
  const correct = Math.floor((page - 1) * size / pageSize);
  if (correct !== first) {
    first = correct;
    data = await load(first + 1);
  }
  const start = (page - 1) * size - first * pageSize;
  const last = Math.floor((Math.min(total, page * size) - 1) / pageSize);
  let rows = data.items;
  for (let index = first + 1; index <= last; index++) rows = rows.concat((await load(index + 1)).items);
  const items = rows.slice(start, start + size).filter(item => text(item.text))
    .map(item => ({ id: item.id, author: text(item.author, 90), date: text(item.date, 20), text: text(item.text, 5000), rating: item.rating,
      ...(community ? { likes: item.likes, url: item.url } : {}) }));
  return { ...(community ? { recordId: online.recordId } : { subjectId: ident.id }), total, items, page, pages, available: true,
    matched: online.title, url: community ? data.url : `https://bgm.tv/subject/${ident.id}/comments` };
}

const queues = new WeakMap();
const errorRetry = 20 * 60_000;
const emptyRetry = 7 * 24 * 60 * 60_000;
/* 配错版本、空白封面的校正版本号：记在每本书的补全状态里。状态里没有这个号（或号旧）的书——包括早就补全完、
   各来源都不再重查的旧书——要再排一次队，让 enrich 把以前存下的错条目和空白封面作废。 */
const editionCheck = 2;
const uncorrected = state => Boolean(state) && state.editionCheck !== editionCheck;
/* 这本书要不要排进补全队列里重新校正（schedule、classify 共用）：有补全状态，但还没按当前版本校正过 */
const lookupDue = state => uncorrected(state);
const eligible = status => !status || status.status === 'pending' ||
  (status.status === 'failed' && Date.now() - status.at >= errorRetry) ||
  (status.status === 'missing' && Date.now() - status.at >= emptyRetry) ||
  (status.status === 'disabled' && Boolean(process.env.MEGULIT_SHLIBRARY_API_KEY?.trim()));

function needsGenreTags(record, status) {
  return Boolean(asId(record?.subjectId)) && !Array.isArray(record.tags) && !(status?.tagsRetryAt > Date.now());
}
function oldGenresDue(root, id, state) {
  const status = state?.sources?.bangumi;
  return status?.status === 'matched' && needsGenreTags(readOnlineInfo(root, id), status);
}

const communityMatchVersion = 3;
const sourceEligible = (provider, status) => eligible(status) ||
  (chineseReviews.has(provider) && (status.matchVersion !== communityMatchVersion ||
    status.refreshFailed && Date.now() - status.at >= errorRetry));

function queueFor(runtime) {
  if (!queues.has(runtime)) queues.set(runtime, { pending: new Set(), running: '', resumed: false, draining: false, backoff: new Map() });
  return queues.get(runtime);
}

function activeBook(root, id, run) {
  const db = openStore(root);
  try {
    const book = db.prepare("SELECT id,title,author,original,source,cover,local_path,word_count FROM novels WHERE id=? AND status='active'").get(id);
    return book ? run(db, book) : null;
  } finally { db.close(); }
}

const providerKeys = ['bangumi', ...catalogs.keys(), 'ndc', 'moegirl', 'weread', ...chineseReviews.keys()];

async function communitySeries(source, title) {
  const local = label(title);
  const term = searchKey(local.name);
  if (term.length < 4 || local.compound || !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(local.name)) return null;
  const query = local.name.replace(/[、。！？!?]/gu, '').trim();
  return source.cached('novel:review-series:' + query, emptyRetry, async () => {
    // This public GET search can return the series when the edition only lists its Japanese title.
    const url = 'https://api.bgm.tv/search/subject/' + encodeURIComponent(query) + '?type=1&max_results=10';
    const result = await source.request(url, { redirect: 'error' }, 'json');
    const hits = Array.isArray(result.list) ? result.list : [];
    for (const hit of hits) {
      if (hit?.type !== 1 || !asId(hit.id) || !hit.name_cn) continue;
      const name = label(hit.name);
      if (name.compound || name.volume != null || name.part || searchKey(name.name) !== term) continue;
      try {
        const detail = await getSubject(source, Number(hit.id));
        if (searchKey(label(detail.title).name) === term) return detail;
      } catch (error) {
        if (error?.message !== 'NOVEL_ONLINE_NOT_BOOK') return { title: text(hit.name), alternate: text(hit.name_cn) };
      }
    }
    return null;
  });
}

async function matchCatalog(source, provider, book, aliases = [], options) {
  const local = titleParts(book.title);
  /* options.accept（只有 Bangumi 用）：这本书不该配的条目，例如有正文的文件配到漫画改编版 */
  const accept = provider === 'bangumi' && typeof options?.accept === 'function' ? options.accept : () => true;
  const get = async query => provider === 'bangumi' ? (await searchBangumi(source, query, true)).filter(accept)
    : catalogResults(source, provider, query, false, options);
  const titles = [local.title, ...aliases, ...(provider === 'bangumi' ? [] : [local.base])];
  const queries = [...new Set([book.isbn, ...titles].map(query => text(query, 180)).filter(Boolean))];
  /* 搜索结果的摘要常常不带平台和作者，要看完整条目才知道是改编版或别人的同名书。被拒的那一条记下来，
     在剩下的候选里接着找（搜索结果有缓存，不会重复请求），不因为排第一的不对就整本放弃。 */
  const refused = new Set();
  for (let attempt = 0; attempt < 5; attempt++) {
    let best;
    for (const query of queries.slice(0, 4)) {
      let candidates;
      try { candidates = await get(query); }
      catch (error) {
        if (!best) throw error;
        break;
      }
      const match = bestMatch(book, candidates.filter(candidate => !refused.has(candidate.subjectId)), aliases);
      if (!match) continue;
      if (!best || match.matchScore > best.matchScore) best = { ...match, matchQuery: query };
      if (best.matchScore >= 2 || (!book.isbn && best.matchScore >= 1.199)) break;
    }
    if (!best) return null;
    if (provider !== 'bangumi') return catalogs.get(provider).expand?.(source, best) || best;
    const complete = await getSubject(source, best.subjectId).catch(() => null);
    if (!complete) return best;
    const verified = accept(complete) && bestMatch(book, [complete], aliases);
    if (verified) return { ...verified, matchQuery: best.matchQuery };
    refused.add(best.subjectId);
  }
  return null;
}

async function retryBangumi(db, root, runtime, id) {
  requireBook(db, id);
  /* word_count：以图为主的 EPUB / 压缩包漫画靠「字数 ÷ 图片数」认出来（classification.fileKind），和后台补全用同一行数据 */
  const book = db.prepare('SELECT id,title,author,source,cover,local_path,original,word_count FROM novels WHERE id=?').get(id);
  try { book.isbn = isbnOf(JSON.parse(book.original || '{}').isbn); } catch { book.isbn = ''; }
  const source = bangumiSource(root, network(runtime), true);
  const textual = classification.textual(root, book);
  const record = await matchCatalog(source, 'bangumi', book, [], { accept: candidate => !wrongEdition(book, textual, candidate) });
  if (!record) return { matched: false };
  const cover = canFetchCover(book) && record.coverUrl ? await fetchCover(source, record.coverUrl).catch(() => null) : null;
  requireBook(db, id);
  const at = Date.now();
  const saved = readOnlineInfo(root, id) || setOnlineInfo(db, root, id, { ...record, fetchedAt: at }, cover).online;
  const state = lookupState(root, id) || {};
  const sources = { ...state.sources, bangumi: { status: 'matched', at } };
  const coverState = saved.coverFile ? { file: saved.coverFile, provider: 'bangumi', status: 'matched', at } : state.cover;
  lookupState(root, id, { sources, cover: coverState,
    pending: coverState?.status === 'pending' || Object.values(sources).some(value => value.status === 'pending') });
  return { matched: true };
}

const titleKey = value => titleParts(value).title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/* 同名不同书：文件和条目都写了作者，而且都是日文 / 中文写法，却互不包含（《吾輩は猫である》配到别人写的同名小说）。
   一边是罗马字时不比：译名对不上不等于不是同一个人。 */
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
function otherAuthor(book, record) {
  /* 同一个人的名字，中文版写简体、书目写日文新字体或繁体（东野圭吾 / 東野圭吾）：先按 forms.cjs 的对照表统一字形。
     表里没收的字仍可能不同，所以只有两个名字大半不重合才算另一个人。 */
  const mine = simplify(titleKey(book?.author)), theirs = simplify(titleKey(record?.author));
  if (!mine || !theirs || !cjk.test(mine) || !cjk.test(theirs) || mine.includes(theirs) || theirs.includes(mine)) return false;
  const [short, long] = [...mine].length <= [...theirs].length ? [mine, theirs] : [theirs, mine];
  const shared = [...short].filter(char => long.includes(char)).length;
  return shared * 2 < [...short].length;
}
/* 自动配 Bangumi 时不采信的条目：有正文的文件配到漫画改编版，或者同名不同作者 */
const wrongEdition = (book, textual, record) => classification.adaptation(textual, record) || otherAuthor(book, record);

function coverMatches(book, record) {
  if (!record) return false;
  if (book.isbn) return book.isbn === isbnOf(record.isbn);
  const title = titleKey(book.title);
  const author = titleKey(book.author);
  const other = titleKey(record.author);
  return Boolean(title && (title === titleKey(record.title) || title === titleKey(record.alternate)) &&
    (!author || !other || author.includes(other) || other.includes(author)));
}

const isbnCover = isbn => 'https://covers.openlibrary.org/b/isbn/' + isbn + '-M.jpg?default=false';

async function enrich(root, runtime, id) {
  const book = activeBook(root, id, (db, row) => {
    const inferred = titleFromChapters(row.title, () => db.prepare('SELECT title,chars FROM novel_chapters WHERE novel_id=?').all(id));
    return { ...row, reviewTitle: label(inferred?.title || row.title).title };
  });
  if (!book || runtime.stopped) return;
  let original;
  try { original = JSON.parse(book.original || '{}'); } catch {}
  book.isbn = isbnOf(original?.isbn);
  const source = network(runtime);
  // Background matching searches the selected direct/proxy route. Only explicit searches use the relay for titles.
  const bangumiSourceForBook = bangumiSource(root, source);
  const { backoff } = queueFor(runtime);
  const states = {};
  const pending = [];
  const records = {};
  const textual = classification.textual(root, book);
  const adaptation = record => wrongEdition(book, textual, record);
  let last = lookupState(root, id);
  /* 以前配上的漫画改编版 / 同名不同作者的条目、存下的空白封面作废，这一轮重新找（文件留着：别的记录可能还指着它） */
  const stale = adaptation(readOnlineInfo(root, id));
  const savedCover = last?.cover?.file && require('node:path').join(root, 'data', 'novel-assets', id, last.cover.file);
  let blank = false;
  try { blank = Boolean(savedCover) && blankCover(require('node:fs').readFileSync(savedCover)); } catch {}
  if (stale || blank) {
    activeBook(root, id, db => {
      if (stale) setOnlineInfo(db, root, id, null, null, 'bangumi');
      const sources = { ...last?.sources };
      if (stale) delete sources.bangumi;
      const dropCover = blank || (stale && last?.cover?.provider === 'bangumi');
      last = lookupState(root, id, { ...last, sources, cover: dropCover ? undefined : last?.cover });
    });
  }
  const prior = last?.sources || {};
  let cover = last?.cover;
  const checkSource = uncorrected(last) && !cover?.file && aozoraEditions.candidate(book);
  const fetchMissingCover = canFetchCover(book) && (eligible(cover) || checkSource) && !readOnlineInfo(root, id)?.coverFile;
  if (fetchMissingCover) cover = { status: 'pending', at: Date.now() };
  for (const provider of providerKeys) {
    const record = readOnlineInfo(root, id, provider);
    if (record) {
      records[provider] = record;
      states[provider] = { ...prior[provider], status: 'matched', at: prior[provider]?.at || record.fetchedAt || Date.now() };
      if (provider === 'bangumi' && needsGenreTags(record, prior[provider])) {
        pending.push(provider);
        states[provider].status = 'pending';
      } else if (chineseReviews.has(provider) && sourceEligible(provider, prior[provider])) pending.push(provider);
    } else if (provider === 'shlibrary' && !process.env.MEGULIT_SHLIBRARY_API_KEY?.trim()) {
      states[provider] = { status: 'disabled', at: Date.now() };
    } else if (sourceEligible(provider, prior[provider])) {
      pending.push(provider);
      states[provider] = { status: 'pending', at: Date.now() };
    } else {
      states[provider] = prior[provider];
    }
  }
  const snapshot = () => ({ sources: states, cover, editionCheck,
    pending: cover?.status === 'pending' || pending.length > 0 });
  lookupState(root, id, snapshot());

  async function fill(provider, find) {
    if (!pending.includes(provider) || runtime.stopped) return;
    let record;
    let status = 'missing';
    try {
      if ((backoff.get(provider) || 0) > Date.now()) status = 'failed';
      else record = await find();
    } catch (error) {
      status = 'failed';
      if (/timeout|fetch failed|HTTP_(?:429|5\d\d)/i.test(String(error?.message || error))) backoff.set(provider, Date.now() + 2 * 60_000);
    }
    if (runtime.stopped) return;
    activeBook(root, id, db => {
      const current = readOnlineInfo(root, id, provider);
      const refreshFailed = Boolean(current && status === 'failed');
      const bound = records[provider];
      const sameRecord = current && bound && current.fetchedAt === bound.fetchedAt &&
        (provider === 'bangumi' ? current.subjectId === bound.subjectId : current.recordId === bound.recordId);
      const update = record && (!current ? !bound : sameRecord && (provider === 'bangumi' || chineseReviews.has(provider)));
      if (update) setOnlineInfo(db, root, id, records[provider] = { ...current, ...record, fetchedAt: Date.now() }, null, provider);
      else if (current) records[provider] = current;
      if (records[provider]) status = 'matched';
      states[provider] = { status, at: Date.now(), ...(provider === 'bangumi' && refreshFailed ? { tagsRetryAt: Date.now() + errorRetry } : {}),
        ...(chineseReviews.has(provider) ? { matchVersion: communityMatchVersion, refreshFailed } : {}) };
      pending.splice(pending.indexOf(provider), 1);
      lookupState(root, id, snapshot());
    });
  }
  const bangumi = fill('bangumi', async () => {
    if (!records.bangumi) return matchCatalog(bangumiSourceForBook, 'bangumi', book, [], { accept: record => !adaptation(record) });
    const detail = await getSubject(bangumiSourceForBook, records.bangumi.subjectId, true);
    if (detail.subjectId !== records.bangumi.subjectId || adaptation(detail)) throw Error('NOVEL_ONLINE_NOT_BOOK');
    return { tags: detail.tags };
  });
  const ndl = fill('ndl', () => matchCatalog(source, 'ndl', book));
  const openLibrary = fill('openlibrary', () => matchCatalog(source, 'openlibrary', book));
  // AniList lists whole series, so it is asked for the title without the volume. A file with body text can only be the novel.
  const anilist = fill('anilist', () => matchCatalog(source, 'anilist', { ...book, title: titleParts(book.title).base, isbn: '' }, [],
    textual ? { formats: ['NOVEL'] } : undefined));
  const ndc = fill('ndc', () => workNdc(source, book, textual));
  const coverJob = fetchMissingCover && (async () => {
    const edition = await aozoraEditions.sourceEdition(book);
    // Only an identified print source takes precedence over the ordinary catalogue matches.
    const options = edition ? [{ provider: 'chikuma', url: edition.image }] : [
      bangumi.then(() => {
        const record = records.bangumi;
        return !adaptation(record) && coverMatches(book, record) ? { provider: 'bangumi', url: record.coverUrl } : null;
      }),
      book.isbn ? Promise.resolve({ provider: 'openlibrary', url: isbnCover(book.isbn) }) : openLibrary.then(() => {
        const record = records.openlibrary;
        if (!coverMatches(book, record)) return null;
        const isbn = isbnOf(record.isbn);
        const url = isbn ? isbnCover(isbn) : record.edition && /^OL\d+M$/.test(record.recordId)
          ? 'https://covers.openlibrary.org/b/olid/' + record.recordId + '-M.jpg?default=false'
          : titleParts(book.title).volume == null ? record.coverUrl?.replace(/-S\.jpg$/, '-M.jpg') : '';
        return url ? { provider: 'openlibrary', url } : null;
      })
    ];
    let failed = false;
    try {
      const { bytes, provider } = await Promise.any(options.map(async option => {
        const candidate = await option;
        if (!candidate?.url || runtime.stopped) throw Error('NOVEL_COVER_MISSING');
        let bytes;
        try { bytes = await fetchCover(candidate.provider === 'bangumi' ? bangumiSourceForBook : source, candidate.url, candidate.provider); }
        catch (error) { failed = true; throw error; }
        if (!bytes || runtime.stopped) throw Error('NOVEL_COVER_MISSING');
        return { bytes, provider: candidate.provider };
      }));
      const file = !runtime.stopped && activeBook(root, id, (_db, current) => {
        if (!canFetchCover(current) || readOnlineInfo(root, id)?.coverFile) return '';
        return cacheOnlineCover(root, id, bytes);
      });
      cover = file ? { file, provider, status: 'matched', at: Date.now(),
        ...(edition ? { edition: { isbn: edition.isbn, credit: edition.credit } } : {}) } : { status: 'missing', at: Date.now() };
    } catch {
      cover = { status: failed || states.bangumi?.status === 'failed' || states.openlibrary?.status === 'failed' ? 'failed' : 'missing', at: Date.now() };
    }
    if (!runtime.stopped) activeBook(root, id, () => lookupState(root, id, snapshot()));
  })();
  const reviewBook = { ...book, title: book.reviewTitle };
  const editionTitles = pending.some(key => key === 'weread' || chineseReviews.has(key))
    ? activeBook(root, id, db => editionLookupTitles(db, root, id)) || []
    : [];
  const titles = [...new Set([reviewBook.title, original?.originalTitle,
    ...(Array.isArray(original?.aliases) ? original.aliases : []), ...editionTitles].filter(Boolean))].slice(0, 8);
  const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
  let seriesLookup;
  const resolveSeries = () => seriesLookup ||= communitySeries(bangumiSourceForBook, reviewBook.title).catch(() => null);
  const getAliasBook = async () => {
    await bangumi;
    const trusted = records.bangumi;
    const names = [trusted?.alternate, ...(trusted?.aliases || [])].filter(Boolean);
    const series = names.some(name => !kana.test(name)) ? null : await resolveSeries();
    const aliases = [...new Set([...names, series?.alternate, ...(series?.aliases || [])].filter(Boolean))].slice(0, 4);
    return { ...reviewBook, author: book.author || trusted?.author || series?.author,
      platform: trusted?.platform || series?.platform, titles: [...new Set([...aliases, ...titles])] };
  };
  const communityReviews = [...chineseReviews].map(([key, provider]) => fill(key, async () => {
    const previous = records[key];
    let initialError;
    let local;
    if (previous) local = { ...previous, ...await provider.details(source, previous.recordId) };
    if (key === 'bilibili-manga') {
      if (local) return local;
      await bangumi;
      if (records.bangumi?.platform && !/^(?:漫画|漫畫|マンガ|manga)$/i.test(records.bangumi.platform)) return null;
      const hints = await getAliasBook();
      if (!hints.platform && /\([^()]*コミックス?[^()]*\)\s*$/u.test(book.title.normalize('NFKC'))) hints.platform = '漫画';
      return provider.find(source, hints);
    }

    if (!local) {
      try { local = await provider.find(source, { ...reviewBook, titles }); }
      catch (error) { initialError = error; }
    }
    if (local && !kana.test(local.title) && local.summary) return local;
    const hints = await getAliasBook();
    if (!local) {
      await ndl;
      const trusted = records.bangumi;
      const inferredIsbn = !book.isbn && (coverMatches(reviewBook, records.ndl) ? isbnOf(records.ndl?.isbn) : isbnOf(trusted?.isbn));
      if (inferredIsbn || hints.titles.some(title => !titles.includes(title)) || hints.author !== book.author) {
        local = await provider.find(source, { ...hints, isbn: book.isbn || inferredIsbn });
      }
    }
    if (!local) {
      if (initialError) throw initialError;
      return null;
    }
    if (kana.test(local.title) && !local.localized) {
      const chineseTitles = hints.titles.filter(title => !kana.test(title));
      if (chineseTitles.length) {
        const translated = await provider.find(source, { ...hints, titles: chineseTitles }, { translated: true }).catch(() => null);
        if (translated && translated.recordId !== local.recordId) return { ...local, localized: translated };
      }
    }
    return local;
  }));
  await Promise.all([bangumi, ndc, anilist]);
  if (!runtime.stopped) activeBook(root, id, db => reclassify(db, root, id));
  await Promise.all([ndl, openLibrary, coverJob, ...communityReviews,
    fill('weread', async () => {
      const hints = await getAliasBook();
      return findWeRead(source, hints);
    }),
    fill('shlibrary', async () => {
      if (!book.isbn) await Promise.all([bangumi, ndl]);
      const inferredIsbn = book.isbn || isbnOf(records.ndl?.isbn) || isbnOf(records.bangumi?.isbn);
      return matchCatalog(source, 'shlibrary', { ...book, isbn: inferredIsbn }, [records.bangumi?.alternate].filter(Boolean));
    }),
    fill('moegirl', async () => {
      await bangumi;
      const aliases = [records.bangumi?.alternate].filter(Boolean);
      const titles = [...aliases, book.title].map(name => titleParts(name).base).filter(Boolean);
      return source.cached('novel:moegirl:' + titles.join('|'), emptyRetry, () => searchMoegirl(source, titles));
    })
  ]);
}

function schedule(root, runtime, ids, prioritize = false) {
  if (!runtime?.reviews || runtime.stopped) return;
  const queue = queueFor(runtime);
  for (const id of ids) {
    if (!/^novel-[a-f\d]{16}$/.test(id) || queue.running === id) continue;
    if (queue.pending.has(id)) {
      if (prioritize) { queue.pending.delete(id); queue.pending = new Set([id, ...queue.pending]); }
      continue;
    }
    const last = lookupState(root, id);
    const fetchMissingCover = eligible(last?.cover) && activeBook(root, id, (_db, book) =>
      canFetchCover(book) && !readOnlineInfo(root, id)?.coverFile);
    if (last && !uncorrected(last) && !fetchMissingCover && !oldGenresDue(root, id, last) && !providerKeys.some(key => sourceEligible(key, last.sources?.[key]))) continue;
    const cover = fetchMissingCover ? { status: 'pending', at: Date.now() } : last?.cover;
    lookupState(root, id, { ...last, cover, pending: true });
    if (prioritize) queue.pending = new Set([id, ...queue.pending]);
    else queue.pending.add(id);
  }
  if (queue.draining || !queue.pending.size) return;
  queue.draining = true;
  void (async () => {
    try {
      while (!runtime.stopped && queue.pending.size) {
        const id = queue.pending.values().next().value;
        queue.pending.delete(id);
        queue.running = id;
        try { await enrich(root, runtime, id); }
        catch {
          activeBook(root, id, () => {
            const last = lookupState(root, id);
            const sources = Object.fromEntries(providerKeys.map(key => [key,
              last?.sources?.[key]?.status === 'matched' ? last.sources[key] : { status: 'failed', at: Date.now(),
                ...(chineseReviews.has(key) ? { matchVersion: communityMatchVersion } : {}) }]));
            const cover = last?.cover?.status === 'pending' ? { status: 'failed', at: Date.now() } : last?.cover;
            lookupState(root, id, { sources, cover, pending: false });
          });
        } finally { queue.running = ''; }
      }
    } finally { queue.draining = false; }
  })().catch(() => {});
}

/* 网络小说的作品条目不带封面（小説家になろう的 API 没有封面）：按书名和作者配 Bangumi 上的同一部作品，借它的封面地址。
   配法和书架配 Bangumi 同一套（matchCatalog），有正文的书不配漫画改编版。发现页一屏书同时要封面，同时最多查 3 部；
   结果（包括没配上）按作品缓存，翻回来不再查。 */
const workCoverSlots = { free: 3, waiting: [] };
async function workCoverUrl(root, runtime, request) {
  const book = { title: text(request.title, 180), author: text(request.author, 120) };
  if (!book.title) return '';
  const source = network(runtime);
  return source.cached('novel:work-cover:' + JSON.stringify([book.author, book.title]), 6 * 60 * 60_000, async () => {
    if (workCoverSlots.free > 0) workCoverSlots.free--;
    else await new Promise(resolve => workCoverSlots.waiting.push(resolve));
    try {
      const record = await matchCatalog(bangumiSource(root, source, true), 'bangumi', book, [],
        { accept: record => !classification.adaptation(true, record) });
      return record?.coverUrl || '';
    } finally {
      const next = workCoverSlots.waiting.shift();
      if (next) next(); else workCoverSlots.free++;
    }
  });
}

const classificationSources = ['anilist', 'ndc'];

/* 书架打开时，给还没查过分类的旧书补一次；上次失败或没查到的，过了重试期限也在这里重新排队。 */
function classify(root, runtime, ids) {
  schedule(root, runtime, ids.filter(id => {
    const state = lookupState(root, id);
    return uncorrected(state) || classificationSources.some(key => eligible(state?.sources?.[key])) || oldGenresDue(root, id, state);
  }));
}

/* 这本书的分类还在排队或正在查：书架据此轮询，查到后不用重新进页面。 */
function classifying(root, runtime, id) {
  const queue = queues.get(runtime);
  if (!queue) return false;
  if (queue.pending.has(id)) return true;
  const sources = lookupState(root, id)?.sources;
  return queue.running === id && (sources?.bangumi?.status === 'pending' || classificationSources.some(key => (sources?.[key]?.status || 'pending') === 'pending'));
}

function resume(root, runtime, ids) {
  if (!runtime?.reviews || runtime.stopped) return;
  const queue = queueFor(runtime);
  if (queue.resumed) return;
  queue.resumed = true;
  schedule(root, runtime, ids.filter(id => lookupState(root, id)?.pending));
}

module.exports = { normalizeSubject, subjectFrom, workCoverUrl, fetchCover, blankCover, matchCatalog, enrich, wrongEdition, editionCheck, lookupDue, search, searchBangumi, save, clear, reviews, worldScore, retryBangumi, schedule, resume, classify, classifying };
