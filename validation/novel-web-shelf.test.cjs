// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 2026-12-04 实测：网文读过以后只进「最近读过」，加不进书架，书架仍是 0 本。
   这里走文库服务的真实动作：加入书架 → 书架列出这本书（来源、话数、分类）→ 存进度 → 连载更新后话数跟上 → 移出书架。
   书源页面用 fixtures/novel-web/ 里录下来的（本好きの下剋上，n4830bu），不连网。 */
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
const toc = read('syosetu-toc.html').replace(/<a [^>]*c-pager__item--last[^>]*>[^<]*<\/a>/, '');
/* 录下来的搜索结果里是同系列的别的作品，这里补上本篇那一行（字段同官方接口） */
const listed = JSON.parse(read('syosetu-api-search.json'));
listed.splice(1, 0, { ncode: 'N4830BU', title: '本好きの下剋上　～司書になるためには手段を選んでいられません～', writer: '香月　美夜',
  story: '本がなければ作ればいい。', general_all_no: 677, end: 0, noveltype: 1 });
const PAGES = {
  [`https://www.linovelib.invalid/authorarticle/${encodeURIComponent('香月美夜')}.html`]: 'linovelib-author.html',
  'https://www.linovelib.invalid/novel/73.html': 'linovelib-book-73.html',
  'https://www.linovelib.invalid/novel/73/catalog': 'linovelib-catalog-73.html',
};

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-web-shelf-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const site = { toc };
  const transport = async url => url.startsWith('https://api.syosetu.com/') ? { status: 200, body: JSON.stringify(listed) }
    : url === 'https://ncode.syosetu.com/n4830bu/' ? { status: 200, body: site.toc }
    : PAGES[url] ? { status: 200, body: read(PAGES[url]) } : { status: 404, body: 'not found' };
  /* ttl 0：每次都读「书源」，连载更新后的目录才看得到 */
  const fetcher = createFetcher({ transport, sleep: async () => {} });
  const get = fetcher.get;
  fetcher.get = (url, options) => get(url, { ...options, ttl: 0 });
  const ctx = { db, root, runtime: null, web: { fetcher, proxy: '' } };
  return { site, db, call: (action, request = {}) => dispatch({ action, ...request }, ctx) };
}

test('网文加入书架后出现在书架里，带来源、话数和小说分类', async t => {
  const { call } = fixture(t);
  assert.equal((await call('novel_shelf')).books.length, 0);
  const found = (await call('novel_web_search', { keyword: '本好き' })).items.find(item => item.id === 'n4830bu');
  assert.equal(found.shelfId, '', '搜索结果里还没加入书架的作品不带书架书号');

  const { bookId } = await call('novel_web_shelf', { id: 'n4830bu' });
  assert.match(bookId, /^novel-[a-f\d]{16}$/, '书号和本地书同一格式，封面、书目资料、分类才走同一套');
  const { books } = await call('novel_shelf');
  assert.equal(books.length, 1);
  const book = books[0];
  assert.equal(book.id, bookId);
  assert.match(book.title, /^本好きの下剋上/);
  assert.equal(book.author, '香月　美夜');
  assert.deepEqual([book.format, book.source, book.remoteId, book.languages], ['web', 'syosetu', 'n4830bu', 'ja']);
  assert.ok(book.chapterCount > 0);
  assert.equal(book.classification.kind, 'novel', '按小说归类，书架的分类筛选能筛到');
  assert.equal(book.progress, null);

  assert.equal((await call('novel_web_shelf', { id: 'n4830bu' })).bookId, bookId, '重复加入还是同一本');
  assert.equal((await call('novel_shelf')).books.length, 1);
  const again = (await call('novel_web_search', { keyword: '本好き' })).items.find(item => item.id === 'n4830bu');
  assert.equal(again.shelfId, bookId, '搜索结果认得已在书架的作品');
  assert.equal((await call('novel_web_work', { id: 'n4830bu' })).shelfId, bookId, '作品页也认得');

  const detail = await call('novel_detail', { id: bookId });
  assert.deepEqual([detail.book.format, detail.book.remoteId, detail.chapters.length], ['web', 'n4830bu', book.chapterCount]);
  assert.equal(detail.chapters[0].title, 'プロローグ');
  assert.equal(detail.book.intro, '本がなければ作ればいい。', '简介一起存下');
});

test('书架上的网文记阅读进度；连载更新后话数跟上；可以移出书架', async t => {
  const { call, site } = fixture(t);
  const { bookId } = await call('novel_web_shelf', { id: 'n4830bu' });
  const before = (await call('novel_shelf')).books[0].chapterCount;

  await call('novel_progress_save', { id: bookId, chapterIdx: 2, percent: 3 / before });
  const read = (await call('novel_shelf')).books[0];
  assert.equal(read.progress.chapterIdx, 2);
  assert.ok(Math.abs(read.progress.percent - 3 / before) < 1e-9);

  /* 书源多了一话：下次读到目录时书架跟上，进度不丢 */
  site.toc = toc.replace(/(<div class="p-eplist__sublist">)/, `<div class="p-eplist__sublist">
<a href="/n4830bu/9999/" class="p-eplist__subtitle">新しく公開された話</a></div>$1`);
  const work = await call('novel_web_work', { id: 'n4830bu' });
  assert.equal(work.ja.chapters.length, before + 1, '夹具里的目录确实多了一话');
  const updated = (await call('novel_shelf')).books[0];
  assert.equal(updated.chapterCount, before + 1);
  assert.equal(updated.progress.chapterIdx, 2);

  await call('novel_remove', { id: bookId });
  assert.equal((await call('novel_shelf')).books.length, 0);
  assert.equal((await call('novel_web_work', { id: 'n4830bu' })).shelfId, '', '移出后作品页不再当它在书架');
});

test('网文连载不并进同名书籍版的版本里', () => {
  const { groups } = require('../services/novel/editions.cjs');
  const title = '本好きの下剋上　～司書になるためには手段を選んでいられません～';
  const epub = { id: 'a', title, author: '香月美夜', languages: 'ja', format: 'epub', aliases: [] };
  const web = { id: 'b', title, author: '香月美夜', languages: 'ja', format: 'web', aliases: [] };
  assert.equal(groups([epub, web]).length, 2);
});

/* 审查 #1813：按版本分组的查询没选 source，网文被当成本地书的格式，并进了同名书的版本里 */
test('书架上有同名同作者的本地书时，网文的详情页不把它列成自己的版本', async t => {
  const { call, db } = fixture(t);
  const { bookId } = await call('novel_web_shelf', { id: 'n4830bu' });
  const row = db.prepare('SELECT title,author FROM novels WHERE id=?').get(bookId);
  db.prepare('INSERT INTO novels(id,title,author,local_path,languages,added_at) VALUES(?,?,?,?,?,?)')
    .run('novel-00000000000000aa', row.title, row.author, 'honzuki.epub', 'ja', 1);
  assert.deepEqual((await call('novel_detail', { id: bookId })).editions.map(edition => edition.id), [bookId]);
  assert.deepEqual((await call('novel_detail', { id: 'novel-00000000000000aa' })).editions.map(edition => edition.id), ['novel-00000000000000aa']);
  assert.equal((await call('novel_shelf')).books.length, 2, '书架上是两本书');
});

test('桌面端的动作白名单放行加入书架', () => {
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'services', 'bridge.cjs'), 'utf8');
  assert.ok(bridge.includes("case 'novel_web_shelf':"));
});

/* 2026-12-06 作品页先画目录再找中文版：pair:false 只读成为小说家吧的目录，不去哔哩轻小说 */
test('novel_web_work with pair:false returns the contents first and leaves the Chinese edition for the second call', async t => {
  const { call } = fixture(t);
  const first = await call('novel_web_work', { id: 'n4830bu', pair: false });
  assert.equal(first.pairing, true);
  assert.equal(first.zh, null);
  assert.ok(first.ja.chapters.length > 0);
  const full = await call('novel_web_work', { id: 'n4830bu' });
  assert.equal(full.pairing, undefined);
  assert.equal(full.zh?.id, '73', '第二次照常配上中文版');
});
