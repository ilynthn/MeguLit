// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const { label } = require('./editions.cjs');
const { isbnOf } = require('./identity.cjs');
const { simplify } = require('./forms.cjs');
const { decodeEntities } = require('./parse-epub.cjs');
const { romajiKana } = require('../../core/name-reading.cjs');

const douban = 'https://book.douban.com';
const bili = 'https://manga.bilibili.com';
const pageTtl = 10 * 60_000;
const plain = value => decodeEntities(String(value ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')).trim();
const key = value => simplify(String(value || '').normalize('NFKC')).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const names = value => (Array.isArray(value) ? value : [value]).flatMap(name =>
  String(name || '').normalize('NFKC').replace(/\s+(?=\[[^\]]+\])/g, '/').replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, '')
    .split(/\s*[/、,・]\s*/u).flatMap(value => {
      const source = value.trim().replace(/\s*(?:著|原著|原作|绘|繪)$/u, '');
      const words = /^[a-z]+(?:[ -][a-z]+)+$/i.test(source) ? source.split(/[ -]+/).map(romajiKana) : [];
      const hiragana = key(source.replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60)));
      return [key(source.replace(/維/g, '维')), hiragana,
        ...(words.length && words.every(Boolean) ? [words.join(''), [...words].reverse().join('')] : [])].filter(name => name.length >= 2);
    }));
const sameAuthor = (a, b) => { const authors = names(a); return names(b).some(name => authors.includes(name)); };
const bookLabel = title => {
  const edition = label(title);
  return { ...edition, volume: edition.part ? null : edition.volume };
};
const sameVolume = (a, b) => a.volume === b.volume && a.part === b.part && a.compound === b.compound;

function editionQueries(titles) {
  const queries = [];
  const bases = [];
  for (const title of titles) {
    const edition = bookLabel(title);
    if (!edition.name) continue;
    const base = edition.name.replace(/[、。！？!?]+$/u, '');
    const formatted = edition.volume == null ? edition.part ? base + ' ' + edition.part : edition.title : base + ' ' + edition.volume;
    queries.push(formatted, edition.title);
    if (edition.name !== edition.title) bases.push(base);
  }
  return [...new Set([...queries, ...bases].map(name => name.trim()).filter(Boolean))].slice(0, 6);
}
const bookId = /^[1-9]\d{0,11}$/;
const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const count = value => Math.max(0, Math.trunc(Number(value) || 0));

function pageJson(html, assignment) {
  const script = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim()).find(body => body.startsWith(assignment));
  if (!script) throw Error('NOVEL_REVIEW_PAGE_FORMAT');
  const json = script.slice(assignment.length).split(/;\s*(?=window\.__\w+__\s*=)/, 1)[0];
  return JSON.parse(json.replace(/;\s*\(function\(\)\{var s;[\s\S]*$/, '').trim().replace(/;\s*$/, ''));
}

function sameBook(book, candidate) {
  if (book.isbn && book.isbn === candidate.isbn) return true;
  const original = bookLabel(book.title);
  const found = bookLabel(candidate.title);
  const origName = key(original.name);
  const explicitOriginal = origName.length >= 6 && key(bookLabel(candidate.alternate).name) === origName;
  if (!sameAuthor(book.author, candidate.author) && !explicitOriginal) return false;
  return sameVolume(original, found) && [...book.titles, book.title].some(title => {
    const alias = bookLabel(title);
    // A verified, unnumbered alias supplies a name. The candidate still has to match the original volume.
    if (!sameVolume(alias, found) && (alias.part || alias.volume != null || alias.compound !== found.compound)) return false;
    return [candidate.title, candidate.alternate].filter(Boolean).some(name => key(alias.name) === key(bookLabel(name).name));
  });
}

function doubanId(raw) {
  try {
    const url = new URL(raw);
    return url.origin === douban && !url.username && !url.password &&
      /^\/subject\/([1-9]\d{0,11})\/?$/.exec(url.pathname)?.[1] || '';
  } catch { return ''; }
}

function doubanRecord(html, recordId) {
  const metadata = [...html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => { try { return JSON.parse(match[1]); } catch { return null; } }).find(data => data?.['@type'] === 'Book');
  const id = doubanId(metadata?.url) || recordId;
  const title = plain(metadata?.name);
  if (!bookId.test(id || '') || !title) throw Error('NOVEL_REVIEW_PAGE_FORMAT');
  const property = name => plain(new RegExp('<(?:strong|span)\\b[^>]*\\bproperty=["\']v:' + name + '["\'][^>]*>([^<]*)', 'i').exec(html)?.[1]);
  const bibliographic = html.match(/<div\b[^>]*\bid=["']info["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
  const field = label => plain(new RegExp('<span\\b[^>]*class=["\\\']pl["\\\'][^>]*>\\s*(?:' + label +
    ')\\s*[:：]?\\s*</span>\\s*[:：]?\\s*([\\s\\S]*?)(?=<br\\b|$)', 'i').exec(bibliographic)?.[1]);
  const summary = plain(html.match(/<div\b[^>]*\bclass=["']intro["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]).slice(0, 900);
  const score = Number(property('average'));
  return { recordId: id, title, author: (metadata.author?.map?.(person => person.name) || []).filter(Boolean).join('、'),
    alternate: field('原作名|原書名'), publisher: field('出版社'), date: field('出版年|出版时间|出版日期'), summary, isbn: isbnOf(metadata.isbn),
    score: score > 0 && score <= 10 ? score : null, votes: count(property('votes')), scale: 10,
    url: douban + '/subject/' + id + '/' };
}

async function doubanIsbn(source, isbn) {
  try {
    const html = await source.request(douban + '/isbn/' + isbn + '/', {}, 'text', async (url, options) => {
      const fetcher = source.fetcher || fetch;
      const direct = { ...options, redirect: 'manual' };
      const response = await fetcher(url, direct);
      if (![301, 302, 303, 307, 308].includes(response.status)) return response;
      const location = new URL(response.headers.get('location') || '', url);
      const id = doubanId(location);
      await response.body?.cancel();
      if (!id) throw Error('NOVEL_REVIEW_REDIRECT');
      return fetcher(douban + '/subject/' + id + '/', direct);
    });
    const record = doubanRecord(html);
    if (record.isbn === isbn) return record;
  } catch (error) {
    if (!/^REVIEW_HTTP_(404|410)$/.test(error.message)) throw error;
  }
  return null;
}

async function doubanSearch(source, title, suggest) {
  const prefix = suggest ? douban + '/j/subject_suggest?q=' : 'https://search.douban.com/book/subject_search?search_text=';
  const route = suggest ? 'suggest' : 'search';
  return source.cached('novel:douban:' + route + ':' + title, pageTtl, async () => {
    const result = await source.request(prefix + encodeURIComponent(title), { redirect: 'error' }, suggest ? 'json' : 'text');
    const items = suggest ? result : pageJson(result, 'window.__DATA__ =').items;
    if (!Array.isArray(items)) throw Error('NOVEL_REVIEW_PAGE_FORMAT');
    return items.map(hit => ({
      recordId: doubanId(hit.url), title: plain(hit.title),
      author: hit.author_name || String(hit.abstract || '').split(' / ')[0]
    }));
  });
}

async function doubanBook(source, id) {
  if (!bookId.test(id)) throw Error('NOVEL_REVIEW_INVALID_RECORD');
  return source.cached('novel:douban:book:' + id, pageTtl, async () =>
    doubanRecord(await source.request(douban + '/subject/' + id + '/', { redirect: 'error' }), id));
}

async function findDouban(source, book, { translated = false } = {}) {
  let failure;
  if (book.isbn && !translated) {
    try {
      const exact = await source.cached('novel:douban:isbn:' + book.isbn, pageTtl, () => doubanIsbn(source, book.isbn));
      if (exact) return exact;
    } catch (error) { failure = error; }
  }
  if (!names(book.author).length) {
    if (failure) throw failure;
    return null;
  }
  const tried = new Set();
  let edition;
  const queries = editionQueries(translated ? book.titles : [...book.titles, book.title]);
  for (const title of (translated ? queries.slice(0, 2) : queries)) {
    for (const suggest of [true, false]) {
      try {
        const hits = await doubanSearch(source, title, suggest);
        const plausible = hits.filter(hit => hit.recordId && !tried.has(hit.recordId) &&
          (!translated || !kana.test(hit.title)) && sameVolume(bookLabel(book.title), bookLabel(hit.title)));
        const candidates = [...plausible.filter(hit => sameBook(book, hit)),
          ...plausible.filter(hit => sameAuthor(book.author, hit.author)), ...plausible.slice(0, 2)];
        const unique = [...new Map(candidates.map(hit => [hit.recordId, hit])).values()].slice(0, 3);
        for (const hit of unique) {
          try {
            const record = await doubanBook(source, hit.recordId);
            tried.add(hit.recordId);
            if (!sameBook(book, record)) continue;
            if (!book.isbn || book.isbn === record.isbn) return record;
            edition ||= { ...record, scope: 'otherEdition' };
          } catch (error) { failure = error; }
        }
      } catch (error) { failure = error; }
    }
    if (edition) return edition;
  }
  if (failure) throw failure;
  return null;
}

async function doubanReviews(source, recordId, page) {
  if (!bookId.test(recordId)) throw Error('NOVEL_REVIEW_INVALID_RECORD');
  const url = douban + '/subject/' + recordId + '/comments/';
  const query = new URLSearchParams({ start: (page - 1) * 20, limit: 20, status: 'P', sort: 'new_score' });
  return source.cached('novel:douban:comments:' + recordId + ':' + page, pageTtl, async () => {
    const html = await source.request(url + '?' + query, { redirect: 'error' });
    const totalMatch = /<div\b[^>]*\bid="paginator"[^>]*\bdata-total="(\d+)"/i.exec(html);
    const items = [];
    for (const row of html.matchAll(/<li\b[^>]*\bclass="comment-item"[^>]*\bdata-cid="(\d+)"[^>]*>([\s\S]*?)<\/li>/gi)) {
      const [, id, body] = row;
      const review = plain(/<span\b[^>]*\bclass="short"[^>]*>([\s\S]*?)<\/span>/i.exec(body)?.[1]);
      if (!review) continue;
      const rating = /<span\b[^>]*\bclass="user-stars allstar([1-5])0\b/i.exec(body);
      items.push({
        id: 'douban:' + id,
        text: review,
        author: plain(/<span\b[^>]*\bclass="comment-info"[^>]*>\s*<a\b[^>]*>([\s\S]*?)<\/a>/i.exec(body)?.[1]),
        date: plain(/<a\b[^>]*\bclass="comment-time"[^>]*>([\s\S]*?)<\/a>/i.exec(body)?.[1]).slice(0, 10),
        likes: count(plain(/<span\b[^>]*\bclass="vote-count"[^>]*>([\s\S]*?)<\/span>/i.exec(body)?.[1])),
        rating: rating ? { value: Number(rating[1]), scale: 5 } : null,
        url: douban + '/comment/' + id + '/'
      });
    }
    if (!totalMatch && !items.length && !/\bcomments-list\b|\bcomment-list\b/.test(html)) throw Error('NOVEL_REVIEW_PAGE_FORMAT');
    return { total: totalMatch ? count(totalMatch[1]) : items.length, items, url };
  });
}


function mangaId(raw) {
  try {
    const url = new URL(raw);
    return url.origin === bili && !url.username && !url.password &&
      /^\/(?:m\/){0,2}detail\/mc([1-9]\d{0,11})\/?$/.exec(url.pathname)?.[1] || '';
  } catch { return ''; }
}

function mangaState(html) {
  const payload = /<script\b[^>]*\bid="vike_pageContext"[^>]*>([\s\S]*?)<\/script>/i.exec(html)?.[1];
  if (!payload) throw Error('NOVEL_REVIEW_PAGE_FORMAT');
  return JSON.parse(payload).data;
}

async function mangaPage(source, id) {
  if (!bookId.test(id)) throw Error('NOVEL_REVIEW_INVALID_RECORD');
  const url = bili + '/m/detail/mc' + id;
  return source.cached('novel:bilibili-manga:book:' + id, pageTtl, async () => {
    const data = mangaState(await source.request(url, { redirect: 'error' }));
    const book = data?.seasonData;
    if (String(book?.id) !== id || !book.title) throw Error('NOVEL_REVIEW_PAGE_FORMAT');
    const comments = Array.isArray(data.comments) ? data.comments : [];
    const items = comments.filter(item => /^\d+$/.test(item?.id) && plain(item.content)).map(item => ({
      id: 'bilibili-manga:' + item.id, text: plain(item.content), author: plain(item.nick_name),
      date: /(?:!Date:)?(\d{4}-\d{2}-\d{2})/.exec(item.ctime)?.[1] || '',
      rating: item.score > 0 && item.score <= 10 ? { value: Number(item.score), scale: 10 } : null
    }));
    return {
      record: { recordId: id, title: plain(book.title), author: (book.author_name || []).join('、'),
        summary: plain(book.evaluate).slice(0, 900), url, scope: 'work', reviewCount: items.length },
      items
    };
  });
}

async function findManga(source, book) {
  if (!/^(?:漫画|漫畫|マンガ|manga)$/i.test(book.platform || '') || !names(book.author).length) return null;
  const titles = [...new Set(book.titles.map(title => key(label(title).name)).filter(Boolean))];
  const match = hit => sameAuthor(book.author, hit.author ?? hit.author_name) &&
    [hit.title, ...(Array.isArray(hit.comic_alias) ? hit.comic_alias : [])].some(title => titles.includes(key(title)));
  let hit;
  const rankings = ['/m/ranking?areas=1&orders=0&prices=1&status=1&styles=997', '/m/ranking'];
  for (const route of rankings) {
    const ranked = await source.cached('novel:bilibili-manga:ranking:' + route, 24 * 60 * 60_000, async () => {
      const list = mangaState(await source.request(bili + route, { redirect: 'error' }))?.dataList;
      if (!Array.isArray(list)) throw Error('NOVEL_REVIEW_PAGE_FORMAT');
      return list;
    }).catch(() => []);
    hit = ranked.find(match);
    if (hit) break;
  }
  if (!hit) {
    const queries = [...new Set(book.titles.map(title => label(title).name).filter(Boolean))];
    let searched = false;
    let failure;
    for (const title of queries.slice(0, 2)) {
      try {
        const hits = await source.cached('novel:bilibili-manga:search:' + title, pageTtl, async () => {
          const result = await source.request(bili + '/twirp/comic.v1.Comic/Search?nov=27&a=810', {
            method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key_word: title, page_num: 1, page_size: 10 })
          }, 'json');
          if (result.code !== 0 || !Array.isArray(result.data?.list)) throw Error('NOVEL_REVIEW_SEARCH_UNAVAILABLE');
          return result.data.list;
        });
        searched = true;
        hit = hits.find(match);
        if (hit) break;
      } catch (error) { failure = error; }
    }
    if (!hit && !searched && failure) throw failure;
  }
  if (!hit || !bookId.test(String(hit.comic_id ?? hit.id))) return null;
  const { record } = await mangaPage(source, String(hit.comic_id ?? hit.id));
  return record;
}

async function mangaByUrl(source, raw) {
  const id = mangaId(raw);
  if (!id) throw Error('NOVEL_REVIEW_INVALID_RECORD');
  return (await mangaPage(source, id)).record;
}

async function mangaReviews(source, id) {
  const { record, items } = await mangaPage(source, id);
  return { total: items.length, items, url: record.url };
}

const chineseReviews = new Map([
  ['douban', { find: findDouban, details: doubanBook, reviews: doubanReviews, pageSize: 20 }],
  ['bilibili-manga', { find: findManga, byUrl: mangaByUrl, details: async (source, id) => (await mangaPage(source, id)).record,
    reviews: mangaReviews, pageSize: 10 }]
]);

async function findWeRead(source, book) {
  const origin = 'https://weread.qq.com';
  const titles = editionQueries(book.titles.filter(title => !kana.test(title))).slice(0, 2);
  if (!names(book.author).length) return null;
  for (const title of titles) {
    const details = await source.cached('novel:weread:' + title, pageTtl, async () => {
      const query = new URLSearchParams({ keyword: title, maxIdx: 0, fragmentSize: 20 });
      const search = pageJson(await source.request(origin + '/web/search/books?' + query, { redirect: 'error' }), 'window.__INITIAL_STATE__=');
      const rows = search.searchBooksStoreModule?.bookInfos;
      if (!Array.isArray(rows)) throw Error('NOVEL_REVIEW_PAGE_FORMAT');
      return rows.map(row => row.bookInfo).filter(Boolean);
    });
    for (const hit of details.filter(candidate => sameBook(book, candidate)).slice(0, 2)) {
      const token = /^https:\/\/weread\.qq\.com\/web\/reader\/([a-z\d]+)$/i.exec(hit.readerLink)?.[1];
      if (!token) continue;
      const url = origin + '/web/bookDetail/' + token;
      const detail = await source.cached('novel:weread:book:' + token, pageTtl, async () =>
        pageJson(await source.request(url, { redirect: 'error' }), 'window.__INITIAL_STATE__=').bookReview?.bookInfo).catch(() => null);
      if (!detail) {
        if (hit.intro) return { recordId: token, title: plain(hit.title), summary: plain(hit.intro).slice(0, 900), url, scope: 'work' };
        continue;
      }
      if (String(detail.bookId) !== String(hit.bookId) || !sameBook(book, detail)) continue;
      const isbn = isbnOf(detail.isbn);
      return { recordId: token, title: plain(detail.title), author: plain(detail.author), isbn, url,
        publisher: plain(detail.publisher), summary: plain(detail.intro).slice(0, 900),
        ...(book.isbn && isbn !== book.isbn ? { scope: 'otherEdition' } : {}) };
    }
  }
  return null;
}

module.exports = { chineseReviews, findWeRead, sameAuthor };
