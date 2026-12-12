// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「发现」里只有书目、没有正文的书（图书目录：Bangumi / Open Library）导入书架。
   1. 到现有能拿正文的书源找同一本书：成为小说家吧（日文网文原作）、我的书库（自建书库）；
      同一本书怎么算，用网文配对同一套打分（webnovel/match.cjs 的 workScore），不另写一套。
   2. 读者选一个来源导入正文（成为小说家吧走 novel_web_shelf，我的书库走它自己的 download）。
   3. 都找不到就作为「待读」书进书架（library.addWish），之后导入已下载的文件接上同一个书号。
   不新增书源站点。 */
const webnovel = require('./webnovel/index.cjs');
const { workScore, coreTitle } = require('./webnovel/match.cjs');
const library = require('./library.cjs');

const clean = value => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 200);
/* 搜索词：去掉副题和卷号（「…(1)」「… 2」「…上」「… 第一部「…」」），网文那边是整部作品 */
const searchTitle = value => coreTitle(clean(value))
  .replace(/[\s　]*(?:第[0-9一二三四五六七八九十百]+[部巻卷冊册]|[「『]).*$/u, '')
  .replace(/[\s　]+(?:第?[0-9]+巻?|[上中下]巻?|[IVX]+)$|[\s　]*(?:第[0-9]+巻|[0-9]+)$/u, '').trim();
const MATCH = 0.45;
const TITLE = 0.3;
const LIMIT = 6;

async function findText(request, ctx) {
  const book = { title: clean(request.title), author: clean(request.author) };
  if (!book.title) throw Error('NOVEL_NOT_FOUND');
  const aliases = [request.alternate, ...(Array.isArray(request.aliases) ? request.aliases : [])].map(clean).filter(Boolean).slice(0, 6);
  const keywords = [...new Set([book.title, ...aliases].map(searchTitle).filter(Boolean))].slice(0, 2);
  const { volumeKey } = require('./search-all.cjs');
  const wanted = volumeKey(book.title);
  const found = new Map();
  const failures = [];
  const keep = (key, item) => {
    if (item.source === 'hosted' && wanted && volumeKey(item.title) !== wanted) return;
    const match = workScore(book, item, aliases);
    /* 同作者的别的作品只靠作者分会过线：书名也要沾边 */
    if (match.score >= MATCH && match.title >= TITLE && !(found.get(key)?.score > match.score)) {
      const requiresConfirmation = item.source === 'syosetu' && Boolean(wanted);
      found.set(key, { ...item, score: match.score, sure: !requiresConfirmation && match.sure, requiresConfirmation });
    }
  };

  for (const keyword of (request.bookKind === 'comic' || request.kind === 'comic' ? [] : keywords)) {
    const result = await webnovel.search(ctx.root, { keyword, source: 'syosetu' }, ctx.web);
    if (result.error) {
      failures.push({ source: 'syosetu', error: result.error, attempts: result.attempts });
      break;
    }
    for (const item of result.items) keep('syosetu:' + item.id, {
      source: 'syosetu', id: item.id, title: item.title, author: item.author || '', episodes: item.episodes, finished: item.finished,
      short: item.short, shelfId: library.remoteBook(ctx.db, 'syosetu', item.id),
    });
  }

  const hosted = require('./hosted/index.cjs');
  let libraries = [];
  try { libraries = (await hosted.dispatch({ operation: 'list' }, ctx)).libraries || []; }
  catch (error) { failures.push({ source: 'hosted', error: error.message }); }
  for (const shelf of libraries.slice(0, 4)) {
    try {
      const { items } = await hosted.dispatch({ operation: 'browse', libraryId: shelf.id, query: keywords[0] }, ctx);
      for (const item of items) if (item.kind === 'book' && (!request.bookKind || !item.bookKind || item.bookKind === request.bookKind)) keep('hosted:' + shelf.id + ':' + item.title, {
        source: 'hosted', libraryId: shelf.id, library: shelf.name, ref: item.ref, title: item.title, author: item.author || '',
      });
    } catch (error) { failures.push({ source: 'hosted', library: shelf.name, error: error.message }); }
  }
  const items = [...found.values()].sort((a, b) => b.score - a.score).slice(0, LIMIT);
  const { reasonOf } = require('./source/failure.cjs');
  for (const entry of failures) entry.reason = reasonOf(entry, ctx.runtime);
  return { items, failures, ...(!items.length ? { reason: failures[0]?.reason || 'no_content' } : {}) };
}

/* 封面：图书目录的封面经 source/catalogs.cjs 的代理取（和发现页同一条），取不到就只用书名封面 */
async function wishCover(request, ctx) {
  if (!/^https:\/\//i.test(String(request.cover || '')) || !['bangumi', 'openlibrary'].includes(request.provider)) return null;
  try {
    const { data } = await require('./source/catalogs.cjs').cover({ source: request.provider, url: request.cover }, ctx);
    return Buffer.from(String(data).replace(/^data:image\/[a-z]+;base64,/, ''), 'base64');
  } catch { return null; }
}

async function addWish(request, ctx) {
  const title = clean(request.title);
  const id = clean(request.id);
  const provider = clean(request.provider);
  if (!title || !id || !provider) throw Error('NOVEL_NOT_FOUND');
  const bookId = library.addWish(ctx.db, ctx.root, {
    provider, id, title, bookKind: (request.bookKind || request.kind) === 'comic' ? 'comic' : 'novel', author: clean(request.author), intro: String(request.intro || '').trim().slice(0, 4000),
    isbn: clean(request.isbn), year: clean(request.year), publisher: clean(request.publisher),
    url: /^https:\/\//i.test(String(request.url || '')) ? String(request.url).slice(0, 500) : '',
    cover: await wishCover(request, ctx),
  });
  return { bookId };
}

module.exports = { findText, addWish, searchTitle };
