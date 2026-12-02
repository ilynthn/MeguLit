// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const { lookupState, setOnlineInfo } = require('../services/novel/library.cjs');
const { chineseReviews, findWeRead } = require('../services/novel/chinese-reviews.cjs');

const isbn = '9787536692930';
const fixtureId = 'novel-0000000000000123';
const bookTitle = '潮風の便り 第1巻';
const chineseTitle = '海风来信 第1卷';
const author = '山田陽子';
const bookUrl = id => 'https://book.douban.com/subject/' + id + '/';
const mangaUrl = 'https://manga.bilibili.com/m/detail/mc31415';
const bookHtml = (id, title, writer, code) => '<script type="application/ld+json">' +
  JSON.stringify({ '@type': 'Book', url: bookUrl(id), name: title, author: [{ name: writer }], isbn: code }) +
  '</script><strong property="v:average">8.6</strong><span property="v:votes">48</span>';
const mangaHtml = data => '<script id="vike_pageContext" type="application/json">' +
  JSON.stringify({ data }) + '</script>';
const commentHtml = id => '<li class="comment-item" data-cid="' + id + '">' +
  '<span class="comment-info"><a href="/people/test">读者</a><span class="user-stars allstar40 rating"></span>' +
  '<a class="comment-time">2026-05-09 10:11:00</a></span>' +
  '<span class="vote-count">3</span><span class="short">第 ' + id + ' 条 &amp; 推荐</span></li>';

function network(fetcher) {
  const cache = new Map();
  const source = {
    fetcher,
    async request(href, options, type = 'text', transport = fetcher) {
      const result = await transport(href, options);
      if (!result.ok) throw Error('REVIEW_HTTP_' + result.status);
      return type === 'json' ? result.json() : result.text();
    },
    cached(key, _ttl, load) {
      if (!cache.has(key)) cache.set(key, load());
      return cache.get(key);
    }
  };
  return source;
}

function library(t, source) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-community-'));
  const db = openStore(root);
  db.prepare("INSERT INTO novels(id,source,title,author,status,added_at) VALUES (?,'local',?,?,'active',1)")
    .run(fixtureId, bookTitle, author);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { root, db, call: (action, args) => dispatch({ action, id: fixtureId, ...args }, { db, root, runtime: { reviews: () => source } }) };
}

test('豆瓣按 ISBN 定位版本，展示公开评分及跨三页的中文短评', async t => {
  const starts = [];
  const source = network(async (href, options) => {
    const url = new URL(href);
    assert.equal(url.hostname, 'book.douban.com');
    if (url.pathname.startsWith('/isbn/')) {
      assert.equal(options.redirect, 'manual');
      return new Response(null, { status: 302, headers: { location: bookUrl('100') } });
    }
    if (url.href === bookUrl('100')) return new Response(bookHtml('100', chineseTitle, author, isbn));
    const start = Number(url.searchParams.get('start'));
    starts.push(start);
    return new Response('<div id="paginator" data-total="58"></div>' +
      Array.from({ length: Math.min(20, 58 - start) }, (_, i) => commentHtml(start + i + 1)).join(''));
  });
  const book = { title: bookTitle, titles: [bookTitle], isbn };
  const record = await chineseReviews.get('douban').find(source, book);
  assert.deepEqual([record.title, record.score, record.votes], [chineseTitle, 8.6, 48]);
  const { db, root, call } = library(t, source);
  setOnlineInfo(db, root, fixtureId, record, null, 'douban');
  assert.equal((await call('novel_detail', { onlineOnly: true })).book.onlineSources.douban.score, 8.6);
  const page = await call('novel_online_reviews', { provider: 'douban', page: 1, size: 50 });
  assert.deepEqual(starts, [0, 20, 40]);
  assert.equal(page.pages, 2);
  assert.equal(page.items.length, 50);
  assert.deepEqual(page.items[40], {
    id: 'douban:41', author: '读者', date: '2026-05-09', text: '第 41 条 & 推荐',
    rating: { value: 4, scale: 5 }, likes: 3, url: 'https://book.douban.com/comment/41/'
  });
});

test('豆瓣跳过合集、其他卷册和同名不同作者，其他 ISBN 的相同卷标为其他版本', async () => {
  const rows = [
    ['201', '海风来信全集', '山田阳子'], ['202', '海风来信 第2卷', '山田阳子'],
    ['203', chineseTitle, '铃木中'], ['204', chineseTitle, '[日] 山田阳子']
  ];
  const source = network(async href => {
    const url = new URL(href);
    if (url.pathname.startsWith('/isbn/')) return new Response('', { status: 404 });
    if (url.pathname === '/j/subject_suggest') return Response.json([]);
    if (url.hostname === 'search.douban.com') return new Response('<script>window.__DATA__ = ' + JSON.stringify({
      items: rows.map(([id, title, writer]) => ({ url: bookUrl(id), title, abstract: writer + ' / 示例出版社' }))
    }) + '; window.__USER__ = {};</script>');
    assert.equal(url.href, bookUrl('204'));
    return new Response(bookHtml('204', chineseTitle, '山田阳子', '9787229166922'));
  });
  const book = { title: bookTitle, author, titles: [bookTitle, chineseTitle], isbn };
  const hit = await chineseReviews.get('douban').find(source, book);
  assert.equal(hit.recordId, '204');
  assert.equal(hit.scope, 'otherEdition');
});

test('哔哩哔哩漫画提供作品级点评，也可以直接关联官方详情页', async t => {
  const visits = [];
  const source = network(async href => {
    visits.push(href);
    const url = new URL(href);
    assert.equal(url.origin, 'https://manga.bilibili.com');
    if (url.pathname === '/m/ranking') return new Response(mangaHtml({ dataList: [
      { comic_id: 301, title: '海风来信', author: ['不同作者'] },
      { comic_id: 31415, title: '海风来信', author: ['山田阳子'] }
    ] }));
    assert.equal(url.href, mangaUrl);
    return new Response(mangaHtml({ seasonData: { id: 31415, title: '海风来信', author_name: ['山田阳子'] },
      comments: [{ id: '17', nick_name: '读者', content: '喜欢画面。', ctime: '!Date:2026-05-09T10:11:00Z', score: 10 }]
    }));
  });
  const provider = chineseReviews.get('bilibili-manga');
  const book = { title: bookTitle, titles: [bookTitle, chineseTitle], author, platform: '小说' };
  assert.equal(await provider.find(source, book), null);
  assert.deepEqual(visits, []);
  assert.equal((await provider.find(source, { ...book, platform: '漫画' })).scope, 'work');
  const { call } = library(t, source);
  await assert.rejects(call('novel_online_save', { provider: 'bilibili-manga', url: 'https://manga.bilibili.com.example/detail/mc31415' }),
    /NOVEL_REVIEW_INVALID_RECORD/);
  await call('novel_online_save', { provider: 'bilibili-manga', url: 'https://manga.bilibili.com/detail/mc31415' });
  const details = (await call('novel_detail', { onlineOnly: true })).book;
  assert.equal(details.onlineSources['bilibili-manga'].reviewCount, 1);
  const result = await call('novel_online_reviews', { provider: 'bilibili-manga' });
  assert.equal(result.url, mangaUrl);
  assert.equal(result.items[0].text, '喜欢画面。');
  assert.deepEqual(result.items[0].rating, { value: 10, scale: 10 });
  assert.equal(visits.length, 2, 'reuse the public work page for its reviews');
});

test('日文文件名和旧的未收录缓存会重新匹配豆瓣及 B 漫', async t => {
  const japanese = '海辺のこもれび';
  const chinese = '海边的树影';
  const writer = 'ヤマダヨウコ';
  const requests = [];
  const source = network(async (href, options) => {
    const url = new URL(href);
    requests.push(url);
    if (url.origin === 'https://api.bgm.tv' && url.pathname === '/v0/search/subjects') return Response.json({ data: [] });
    if (url.origin === 'https://api.bgm.tv' && url.pathname.startsWith('/search/subject/')) {
      return Response.json({ list: [{ id: 75, type: 1, name: japanese, name_cn: chinese }] });
    }
    if (url.href === 'https://api.bgm.tv/v0/subjects/75') {
      return Response.json({ id: 75, type: 1, name: japanese, name_cn: chinese, platform: '漫画',
        infobox: [{ key: '作者', value: writer }] });
    }
    if (url.origin === 'https://ndlsearch.ndl.go.jp') return new Response('<rss version="2.0"></rss>');
    if (url.origin === 'https://openlibrary.org') return Response.json({ docs: [] });
    if (url.origin === 'https://search.douban.com') return new Response('', { status: 503 });
    if (url.pathname === '/j/subject_suggest') {
      const query = url.searchParams.get('q');
      if (!query.startsWith(chinese)) return new Response('', { status: 503 });
      return Response.json([
        { title: chinese + ' 2', author_name: writer, url: bookUrl('714') },
        { title: chinese + ' (1)', author_name: writer, url: bookUrl('715') }
      ]);
    }
    if (url.href === bookUrl('715')) return new Response(bookHtml('715', chinese + ' (1)', writer, isbn));
    if (url.pathname === '/m/ranking') return new Response(mangaHtml({ dataList: [
      { comic_id: 31415, title: chinese, author: ['YAMADA YOUKO'] }
    ] }));
    if (url.href === mangaUrl) return new Response(mangaHtml({ seasonData: { id: 31415, title: chinese, author_name: ['YAMADA YOUKO'] },
      comments: [{ id: '17', nick_name: '读者', content: '画面很好看。', score: 10 }]
    }));
    throw Error('Unexpected fixture request: ' + href);
  });
  const {db, root, call} = library(t, source);
  db.prepare('UPDATE novels SET title=?, author=?, languages=? WHERE id=?')
    .run(japanese + '01 (少年サンデーコミックス)', writer, 'ja', fixtureId);
  const old = { status: 'missing', at: Date.now() };
  lookupState(root, fixtureId, { sources: {
    bangumi: old, ndl: old, openlibrary: old, moegirl: old, douban: old, 'bilibili-manga': old
  }, pending: false });
  await call('novel_detail');
  const deadline = Date.now() + 2500;
  while (lookupState(root, fixtureId).pending && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 15));
  }
  const { book } = await call('novel_detail', { onlineOnly: true });
  assert.equal(book.onlineSources.douban?.title, chinese + ' (1)');
  assert.equal(book.onlineSources['bilibili-manga']?.recordId, '31415');
  assert.equal(book.onlineLookup.pending, false);
  assert(requests.some(url => url.searchParams.get('q') === japanese + ' 1'), 'search the Japanese title without the imprint');
  assert(requests.some(url => url.searchParams.get('q')?.startsWith(chinese)), 'retry with the verified Chinese alias');
  assert(!requests.some(url => url.href === bookUrl('714')), 'reject a different volume before fetching its review page');
});

test('中文译本能用原作名验证，作者译名不同时仍读取中文简介', async () => {
  const japanese = '少女たちの長い旅';
  const chinese = '一起去看远方';
  const source = network(async href => {
    const url = new URL(href);
    if (url.pathname === '/j/subject_suggest') return Response.json([
      { title: chinese, author_name: '译名不同', url: bookUrl('818') }
    ]);
    return new Response(bookHtml('818', chinese, '译名不同', '9787229166922') +
      '<div id="info"><span class="pl">原作名:</span> ' + japanese + '<br>' +
      '<span class="pl">出版社:</span>示例出版社<br><span class="pl">出版时间:</span>2025-05<br></div>' +
      '<div class="intro"><p>两个朋友踏上一段旅程。</p></div>');
  });
  const record = await chineseReviews.get('douban').find(source, {
    title: japanese, titles: [chinese], author: '作家名', isbn
  }, { translated: true });
  assert.deepEqual([record.alternate, record.publisher, record.date, record.summary, record.scope],
    [japanese, '示例出版社', '2025-05', '两个朋友踏上一段旅程。', 'otherEdition']);
});

test('微信读书使用核对过的中文别名，并保留译本的版本范围', async () => {
  const readerLink = 'https://weread.qq.com/web/reader/example123';
  const hit = { bookId: '27', title: chineseTitle, author: '[日]山田阳子 [日]绘者', readerLink };
  const page = data => new Response('<script>window.__INITIAL_STATE__=' + JSON.stringify(data) +
    ';(function(){var s;s=document.currentScript;s.remove()}());</script>');
  const source = network(async href => {
    const url = new URL(href);
    assert.equal(url.origin, 'https://weread.qq.com');
    if (url.pathname === '/web/search/books') return page({ searchBooksStoreModule: { bookInfos: [
      { bookInfo: { ...hit, title: '海风来信 第2卷' } }, { bookInfo: hit }
    ] } });
    assert.equal(url.pathname, '/web/bookDetail/example123');
    return page({ bookReview: { bookInfo: { ...hit, isbn: '9787229166922', publisher: '示例出版社', intro: '海边的故事。' } } });
  });
  const record = await findWeRead(source, { title: bookTitle, titles: [chineseTitle], author, isbn });
  assert.deepEqual([record.title, record.summary, record.isbn, record.scope], [chineseTitle, '海边的故事。', '9787229166922', 'otherEdition']);
});
