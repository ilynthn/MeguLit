// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 店主反馈：「发现」里点进图书目录（Bangumi）的一本书，按钮只有「打开书页」「导入已下载文件」，
   点了跳到浏览器的 bgm.tv，书进不了书架。
   这里走文库服务的真实动作：只有书目的书先到现有书源（成为小说家吧）找正文，找到的能加入书架；
   找不到就作为待读书进书架（书名、作者、简介），之后导入已下载的文件接在同一个书号上。书源页面用 fixtures/novel-web/ 录下来的，不连网。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../services/store.cjs');
const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
const { dispatch } = require('../services/novel/index.cjs');

const FIX = path.join(__dirname, 'fixtures', 'novel-web');
const read = name => fs.readFileSync(path.join(FIX, name), 'utf8');
const listed = JSON.parse(read('syosetu-api-search.json'));
listed.splice(1, 0, { ncode: 'N4830BU', title: '本好きの下剋上　～司書になるためには手段を選んでいられません～', writer: '香月　美夜',
  story: '本がなければ作ればいい。', general_all_no: 677, end: 0, noveltype: 1 });
const toc = read('syosetu-toc.html').replace(/<a [^>]*c-pager__item--last[^>]*>[^<]*<\/a>/, '');

function fixture(t, { searchable = true } = {}) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-discover-import-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const searches = [];
  const transport = async url => {
    if (url.startsWith('https://api.syosetu.com/')) {
      searches.push(new URL(url).searchParams.get('word'));
      return { status: 200, body: JSON.stringify(searchable ? listed : [{ allcount: 0 }]) };
    }
    return url === 'https://ncode.syosetu.com/n4830bu/' ? { status: 200, body: toc } : { status: 404, body: 'not found' };
  };
  const fetcher = createFetcher({ transport, sleep: async () => {} });
  const ctx = { db, root, runtime: null, web: { fetcher, proxy: '' } };
  return { root, db, searches, call: (action, request = {}) => dispatch({ action, ...request }, ctx) };
}

const catalogBook = { title: '本好きの下剋上 第一部「兵士の娘I」', author: '香月美夜', alternate: '小书痴的下克上' };

test('只有书目的书：到成为小说家吧找同一部作品，不相关的不列出来；找到的能加入书架', async t => {
  const { call, searches } = fixture(t);
  const found = await call('novel_text_find', catalogBook);
  assert.deepEqual(found.failures, []);
  assert.equal(searches[0], '本好きの下剋上', '按去掉卷号和副题的书名搜');
  assert.deepEqual(found.items.map(item => [item.source, item.id]), [['syosetu', 'n4830bu']], '只列书名和作者对得上的那一部');
  assert.equal(found.items[0].shelfId, '');

  const { bookId } = await call('novel_web_shelf', { id: found.items[0].id });
  const again = await call('novel_text_find', catalogBook);
  assert.equal(again.items[0].shelfId, bookId, '已在书架的标出来，直接去读');
});

test('现有书源找不到正文：作为待读书进书架，导入已下载的文件后接在同一本书上', async t => {
  const { call, root } = fixture(t, { searchable: false });
  assert.deepEqual((await call('novel_text_find', catalogBook)).items, []);

  const request = { provider: 'bangumi', id: '12345', title: '本好きの下剋上 第一部「兵士の娘I」', author: '香月美夜', intro: '本がなければ作ればいい。', year: '2015' };
  const { bookId } = await call('novel_wish_add', request);
  assert.match(bookId, /^novel-[a-f\d]{16}$/);
  assert.equal((await call('novel_wish_add', request)).bookId, bookId, '重复导入还是同一本');
  const [wish] = (await call('novel_shelf')).books;
  assert.deepEqual([wish.id, wish.format, wish.chapterCount, wish.author], [bookId, 'wish', 0, '香月美夜']);
  const detail = await call('novel_detail', { id: bookId });
  assert.deepEqual([detail.book.format, detail.book.intro, detail.chapters.length], ['wish', '本がなければ作ればいい。', 0]);

  const file = path.join(root, 'honzuki.txt');
  fs.writeFileSync(file, 'プロローグ\n\n本が読みたい。\n\n第一章\n\n兵士の娘。\n');
  const attached = await call('novel_import', { paths: [file], attach: bookId });
  assert.deepEqual(attached.imported.map(book => book.id), [bookId], '文件接在待读书的书号上');
  const books = (await call('novel_shelf')).books;
  assert.equal(books.length, 1, '书架上还是一本');
  assert.equal(books[0].format, 'txt');
  assert.ok(books[0].chapterCount > 0);
  assert.equal((await call('novel_detail', { id: bookId })).book.intro, '本がなければ作ればいい。', '文件里没有的简介沿用待读书的');
  assert.ok((await call('novel_chapter', { id: bookId, index: 0 })).paragraphs.length > 0, '能读');
  await assert.rejects(call('novel_import', { paths: [file], attach: bookId }), /NOVEL_NOT_FOUND/, '已接上文件的不再当待读书');
});

test('桌面端的动作白名单放行找正文和待读书', () => {
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'services', 'bridge.cjs'), 'utf8');
  for (const action of ['novel_text_find', 'novel_wish_add']) assert.ok(bridge.includes(`case '${action}':`), action);
});

/* 审查 #1889：待读书挂上文件后再加同一条书目，算出的还是这个书号；以前先把目录封面写进资源目录再被 SQL 拦下，
   同扩展名时静默盖掉已导入书的封面 */
test('adding the same catalog entry again after a file was attached keeps that book and its cover', async t => {
  const { call, root, db } = fixture(t, { searchable: false });
  const png = colour => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(colour)]);
  const library = require('../services/novel/library.cjs');
  const entry = { provider: 'bangumi', id: '777', title: '本好きの下剋上', author: '香月美夜' };
  const bookId = library.addWish(db, root, { ...entry, cover: png('first') });
  const file = path.join(root, 'honzuki.txt');
  fs.writeFileSync(file, '第一章\n\n本が読みたい。\n');
  assert.deepEqual((await call('novel_import', { paths: [file], attach: bookId })).imported.map(book => book.id), [bookId]);
  const cover = path.join(root, 'data', 'novel-assets', bookId, 'cover.png');
  assert.equal(fs.readFileSync(cover).subarray(8).toString(), 'first');

  assert.equal(library.addWish(db, root, { ...entry, cover: png('second') }), bookId, '还是书架上那本书');
  assert.equal(fs.readFileSync(cover).subarray(8).toString(), 'first', '已导入书的封面没被目录封面盖掉');
  assert.equal((await call('novel_shelf')).books.length, 1);
});

/* 审查 #1889：显式选「自定义书源」时结果不带 provider，书页加待读书时 provider 是 undefined，被 addWish 拒绝 */
test('an explicitly chosen custom book source reports its provider, like the automatic choice does', async t => {
  const { call } = fixture(t);
  for (const action of ['novel_discover', 'novel_search']) {
    assert.equal((await call(action, { source: 'book-site', query: 'x', page: 1 })).provider, 'book-site', action);
  }
  assert.match((await call('novel_wish_add', { provider: 'book-site', id: 'abc', title: '本' })).bookId, /^novel-[a-f\d]{16}$/);
});

/* 首页小说、漫画分区的「加入库」按钮：哪些书目已经作为待读书在书架上（挂上文件后也认得出） */
test('novel_wish_find tells which catalog entries are already on the shelf, also after a file was attached', async t => {
  const { call, root, db } = fixture(t, { searchable: false });
  const library = require('../services/novel/library.cjs');
  const bookId = library.addWish(db, root, { provider: 'bangumi', id: '777', title: '本好きの下剋上' });
  assert.deepEqual(await call('novel_wish_find', { provider: 'bangumi', ids: ['777', '778'] }), { 777: bookId });
  const file = path.join(root, 'honzuki.txt');
  fs.writeFileSync(file, '第一章\n\n本が読みたい。\n');
  await call('novel_import', { paths: [file], attach: bookId });
  assert.deepEqual(await call('novel_wish_find', { provider: 'bangumi', ids: ['777'] }), { 777: bookId }, '挂上文件后还认得');
  assert.deepEqual(await call('novel_wish_find', { provider: 'openlibrary', ids: ['777'] }), {}, '别的书目来源不算');
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'services', 'bridge.cjs'), 'utf8');
  assert.ok(bridge.includes("case 'novel_wish_find'"));
});
