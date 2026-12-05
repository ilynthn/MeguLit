// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { createHash } = require('node:crypto');
const { isbnOf, titleParts } = require('./identity.cjs');
const { searchKey } = require('./search-titles.cjs');
const { sameAuthor } = require('./chinese-reviews.cjs');
const { text, inner } = require('./webnovel/html.cjs');

const bookmeter = 'https://bookmeter.com';
const mal = 'https://myanimelist.net';
const narou = 'https://ncode.syosetu.com';
const feedback = 'https://novelcom.syosetu.com';
const ttl = 10 * 60_000;
const providers = new Set(['syosetu', 'bookmeter', 'myanimelist', 'anilist']);
const positive = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
const short = value => String(value || '').trim().slice(0, 500);
const request = (source, url, type = 'text') => source.request(url, { redirect: 'error' }, type);

function uniqueWork(book, rows) {
  const titles = new Set(book.titles.map(name => searchKey(titleParts(name).base)).filter(Boolean));
  const matches = rows.filter(row => sameAuthor(book.author, row.author) &&
    [row.title, row.alternate, ...(row.aliases || [])].some(name => name && titles.has(searchKey(name))));
  return matches.length === 1 ? matches[0] : null;
}

async function findNarou(source, book) {
  if (book.comic || (!book.ncode && !book.author)) return null;
  const params = new URLSearchParams({ out: 'json', of: 'n-t-w-a-ah-imp-f', lim: '20',
    ...(book.ncode ? { ncode: book.ncode } : { word: book.query, title: '1' }) });
  const response = await request(source, 'https://api.syosetu.com/novelapi/api/?' + params, 'json');
  const rows = response.slice(1).filter(row => /^n\d{4}[a-z]{1,3}$/i.test(row.ncode))
    .map(row => ({ ...row, author: row.writer, recordId: row.ncode.toLowerCase() }));
  const row = book.ncode ? rows.find(row => row.recordId === book.ncode) : uniqueWork(book, rows);
  if (!row) return null;
  const votes = positive(row.all_hyoka_cnt);
  const score = votes && Number(row.all_point) / votes;
  return { recordId: row.recordId, title: row.title, url: narou + '/' + row.recordId + '/',
    score: score > 0 && score <= 10 ? +score.toFixed(2) : null, scale: 10, votes, scope: 'work',
    bookmarks: positive(row.fav_novel_cnt), reviewCount: positive(row.impression_cnt) };
}

async function narouReviews(source, record) {
  const info = await request(source, narou + '/novelview/infotop/ncode/' + record.recordId + '/');
  const number = info.match(/href="https:\/\/novelcom\.syosetu\.com\/impression\/list\/ncode\/(\d+)\/[?"]/i)?.[1];
  if (!number) return [];
  const url = feedback + '/impression/list/ncode/' + number + '/';
  const html = await request(source, url);
  return html.split('<div class="c-postedtext">').slice(1, 6).map(block => {
    const body = short(text(inner(block, 'c-postedtext__main')));
    const info = [...block.matchAll(/<li class="c-postedtext__info-list-item">([\s\S]*?)<\/li>/g)];
    const author = text(info[0]?.[1]).replace(/^投稿者[：:]\s*/, '');
    const date = text(info[1]?.[1]);
    return { id: createHash('sha256').update(JSON.stringify([body, author, date])).digest('hex').slice(0, 16),
      author, date, text: body, url };
  });
}

async function findBookmeter(source, book) {
  const isbn = isbnOf(book.isbn);
  if (!isbn.startsWith('978')) return null;
  const body = isbn.slice(3, 12);
  const digit = (11 - [...body].reduce((sum, char, i) => sum + Number(char) * (10 - i), 0) % 11) % 11;
  const asin = body + (digit === 10 ? 'X' : digit);
  // The public ISBN permalink redirects to the canonical book page.
  const html = await source.request(bookmeter + '/b/' + asin, {}, 'text', async (url, options) => {
    const direct = { ...options, redirect: 'manual' };
    const res = await source.fetcher(url, direct);
    if (![301, 302, 303, 307, 308].includes(res.status)) return res;
    const dest = new URL(res.headers.get('location'), url);
    await res.body?.cancel();
    if (dest.origin !== bookmeter || !/^\/books\/\d+$/.test(dest.pathname)) throw Error('NOVEL_REVIEW_REDIRECT');
    return source.fetcher(bookmeter + dest.pathname, direct);
  });
  const id = html.match(/<link rel="canonical" href="https:\/\/bookmeter\.com\/books\/(\d+)"/)?.[1];
  const linked = html.match(/https:\/\/www\.amazon\.co\.jp\/dp\/([\dX]{10})\b/i)?.[1];
  if (!id || isbnOf(linked) !== isbn) return null;
  const score = Number(html.match(/class="supplement__value average">(\d+)</)?.[1]);
  return { recordId: id, title: text(inner(html, 'inner__title', 'h1')), url: bookmeter + '/books/' + id,
    score: score >= 0 && score <= 100 ? score : null, scale: 100,
    registrations: positive(html.match(/>登録数<\/dt>\s*<dd[^>]*>\s*<span[^>]*>(\d+)/)?.[1]),
    reviewCount: positive(html.match(/class="supplement__value count">(\d+)</)?.[1]) };
}

async function bookmeterReviews(source, record) {
  const data = await request(source, record.url + '/reviews.json', 'json');
  return data.resources.filter(row => row.id && !row.netabare?.netabare && row.content).slice(0, 5).map(row => ({
    id: String(row.id), text: short(row.content), author: row.user?.name, date: row.created_at,
    url: bookmeter + '/reviews/' + positive(row.id) }));
}

function malPage(source, id) {
  const url = mal + '/manga/' + id + '/_/reviews';
  return source.cached('novel:mal-page:' + id, ttl, async () => {
    const html = await request(source, url);
    const score = Number(html.match(/itemprop="ratingValue"[^>]*>([\d.]+)</)?.[1]);
    const votes = positive(html.match(/itemprop="ratingCount"[^>]*>(\d+)</)?.[1]);
    const items = html.split(/<div class="review-element js-review-element"/).slice(1).flatMap(block => {
      const id = block.match(/href="https:\/\/myanimelist\.net\/reviews\.php\?id=(\d+)"/)?.[1];
      if (!id || /class="tag spoiler"/i.test(block)) return [];
      const body = inner(block, 'text').split(/<span class="js-visible"/)[0];
      return [{ id, author: text(inner(block, 'username')), date: text(inner(block, 'update_at')),
        text: short(text(body)), url: mal + '/reviews.php?id=' + id }];
    }).filter(item => item.text).slice(0, 5);
    return { score: score > 0 && score <= 10 ? score : null, votes, items, url };
  });
}

async function aniReviews(source, record) {
  const query = 'query($id:Int!){Media(id:$id,type:MANGA){reviews(page:1,perPage:5,sort:RATING_DESC){nodes{id summary user{name}}}}}';
  const data = await source.request('https://graphql.anilist.co', { method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables: { id: Number(record.recordId) } }) }, 'json');
  return data.data.Media.reviews.nodes.filter(row => positive(row.id)).map(row => ({
    id: String(row.id), text: short(row.summary), author: row.user?.name, url: 'https://anilist.co/review/' + row.id }));
}

async function lookup(source, provider, book, searchAniList) {
  if (!providers.has(provider)) throw Error('NOVEL_ONLINE_PROVIDER');
  return source.cached('novel:world:' + provider + ':' + JSON.stringify(book), ttl, async () => {
    if (provider === 'bookmeter') return findBookmeter(source, book);
    if (!book.query && !book.ncode) return null;
    if (provider === 'syosetu') return findNarou(source, book);
    if (!book.author || !book.query) return null;
    const formats = book.comic ? ['MANGA', 'ONE_SHOT'] : ['NOVEL'];
    const rows = await searchAniList(book.query, { formats });
    const ani = uniqueWork(book, rows.filter(row => formats.includes(row.format)));
    if (!ani) return null;
    if (provider === 'anilist') return { recordId: ani.recordId, title: ani.title, url: ani.url, scope: 'work',
      score: ani.score, scale: 100, votes: ani.votes };
    if (!positive(ani.malId)) return null;
    const data = await malPage(source, ani.malId);
    if (!data.score && !data.items.length) return null;
    return { recordId: String(ani.malId), title: ani.title, url: data.url, score: data.score, votes: data.votes, scale: 10, scope: 'work' };
  });
}

async function reviews(source, provider, record) {
  const load = { syosetu: narouReviews, bookmeter: bookmeterReviews, anilist: aniReviews,
    myanimelist: async (source, record) => (await malPage(source, record.recordId)).items };
  const items = await source.cached('novel:world-reviews:' + provider + ':' + record.recordId, ttl, async () =>
    (await load[provider](source, record)).filter(item => item.text).map(item => ({ ...item, id: provider + '-' + item.id })));
  return { items, total: items.length, page: 1, pages: 1, available: true, matched: record.title, url: record.url, sample: true };
}

module.exports = { providers, lookup, reviews };
