// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../services/store.cjs');
const library = require('../services/novel/library.cjs');
const classification = require('../services/novel/classification.cjs');
const gameLabels = require('../services/game-classification.cjs').labels;
const labels = { ...gameLabels, books: classification.labels };
const NOW = 1797000000;

test('作品库筛选：只从已有 VNDB、书目和 EPUB 出版日期取年份和语言，不拿入库时间、修改日期或同名改编冒充', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-facet-data-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const metadata = require('../services/game-metadata.cjs');
  metadata.save(db, { id: 'v900001', released: '2007-05-02', languages: ['ja', 'zh-Hans', 'zh-Hant', 'ja'] });
  const work = metadata.views(db, root).get('v900001');
  assert.deepEqual([work.year, work.languages, work.chinese], [2007, ['ja', 'zh-Hans', 'zh-Hant'], true]);
  const add = (id, title, data = {}) => db.prepare('INSERT INTO novels(id,title,languages,added_at,original) VALUES(?,?,?,?,?)')
    .run(id, title, 'jpn', NOW, JSON.stringify(data));
  const first = 'novel-0000000000000001', other = 'novel-0000000000000002', wishlist = 'novel-0000000000000003';
  add(first, '冬の海'); add(other, '別の空'); add(wishlist, '山の旅', { year: '1988' });
  library.setOnlineInfo(db, root, first, { subjectId: 1, title: '冬の海', author: '山川', date: '1998-04-10', platform: '小说' });
  library.setOnlineInfo(db, root, other, { subjectId: 2, title: '別の空', date: '2005-10', platform: '漫画' });
  library.setOnlineInfo(db, root, wishlist, { subjectId: 3, title: '山の旅', date: '2020-01-01' });
  const { zip } = require('./helpers/engine-fixtures.cjs');
  const file = path.join(root, 'fixture.epub');
  fs.writeFileSync(file, zip({
    'META-INF/container.xml': '<container><rootfile full-path="book.opf"/></container>',
    'book.opf': '<package><metadata><dc:title>朝の雲</dc:title><dc:language>ja</dc:language><dc:date opf:event="modification">2024</dc:date><dc:date opf:event="publication">2011-02-14</dc:date></metadata><manifest><item id="p" href="p.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="p"/></spine></package>',
    'p.xhtml': '<html><body><p>ある朝、東の空に白い雲が浮かんだ。</p></body></html>'
  }));
  const { imported: [epub] } = await library.importFiles(root, db, [file]);
  const books = new Map(library.shelf(db, root).books.map(book => [book.id, book]));
  assert.equal(books.get(first).author, '山川');
  assert.deepEqual([first, other, wishlist, epub.id].map(id => books.get(id).publicationYear), [1998, null, 1988, 2011]);
  assert.equal(books.get(first).language, 'ja');
});

test('作者筛选排除同名改编，只补同类且已经匹配的 AniList 原作作者，不挪用系列首发年', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-filter-creators-')), db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const add = (n, format, status, author = '') => {
    const id = 'novel-' + String(n).padStart(16, '0'), title = '夕暮れ' + n;
    db.prepare('INSERT INTO novels(id,title,author,added_at) VALUES(?,?,?,?)').run(id, title, author, NOW);
    library.setOnlineInfo(db, root, id, { recordId: String(n), title, format, author: '作家' + n, date: '1984' }, null, 'anilist');
    library.lookupState(root, id, { sources: { anilist: { status } } });
    return id;
  };
  const novel = add(1, 'NOVEL', 'matched'), comic = add(2, 'MANGA', 'matched');
  classification.saveManual(db, root, comic, 'comic');
  const adaptation = add(3, 'MANGA', 'matched');
  library.setOnlineInfo(db, root, adaptation, { subjectId: 3, title: '夕暮れ3', platform: '漫画', author: '改編者', date: '2002' });
  add(4, 'NOVEL', 'pending');
  add(5, 'NOVEL', 'matched', '書中著者');
  const { bookItem } = await import('../web/library-items.js');
  const { libraryFilterOptions, passesFilters } = await import('../web/library-filters.js');
  const books = library.shelf(db, root).books, items = books.map(bookItem);
  assert.equal(books.find(book => book.id === adaptation).author, '');
  assert.equal(library.detail(db, root, adaptation).book.author, '');
  const authors = libraryFilterOptions(items).facets.find(f => f.key === 'author').options;
  assert.deepEqual(Object.fromEntries(authors.map(o => [o.key, o.count])), { 作家1: 1, 作家2: 1, 書中著者: 1 });
  assert.deepEqual(items.filter(item => passesFilters(item, { author: ['作家1'] })).map(item => item.bookId), [novel]);
  assert.ok(books.every(book => !book.publicationYear));
});

test('年份筛选保留唯一匹配的下载书目和待读书挂上文件前的年份，不用未匹配书目的年份', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-filter-import-')), db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const downloadDirectory = path.join(root, 'books');
  fs.mkdirSync(downloadDirectory);
  const add = async (title, options) => {
    const file = path.join(root, title + '.txt');
    fs.writeFileSync(file, '第一章\n\n空に雲が浮かんでいた。' + title);
    const { imported, failed } = await library.importFiles(root, db, [file], options);
    assert.deepEqual(failed, []);
    return imported[0].id;
  };
  const catalogue = [{ title: '小さな舟', author: '月野', year: '2008' }];
  const downloaded = await add('小さな舟', { downloadDirectory, catalogue });
  const unrelated = await add('冬の鳥', { downloadDirectory, catalogue });
  const wish = library.addWish(db, root, { provider: 'catalog', id: '1', bookKind: 'novel', title: '光の丘', year: '2003', author: '風野' });
  assert.equal(await add('光の丘', { attach: wish }), wish);
  const books = new Map(library.shelf(db, root).books.map(book => [book.id, book]));
  assert.deepEqual([books.get(wish).author, books.get(wish).publicationYear], ['風野', 2003]);
  assert.deepEqual([books.get(downloaded).author, books.get(downloaded).publicationYear], ['月野', 2008]);
  assert.equal(books.get(unrelated).publicationYear, null);
});

test('书目补全只采用已匹配的记录，保留书中自带的年份和作者，不把入库时间当作出版年', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-filter-catalog-')), db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const cases = [
    ['ndl', 'matched', '2014年3月', 2014], ['openlibrary', 'matched', 'March 15, 2005', 2005],
    ['shlibrary', 'matched', '1991', 1991], ['ndl', 'pending', '2013', null],
    ['ndl', 'matched', '2019', 1980, '原作者']
  ];
  for (const [i, [provider, status, date, , author]] of cases.entries()) {
    const title = '書目' + i, id = 'novel-' + String(i).padStart(16, '0');
    db.prepare('INSERT INTO novels(id,title,author,added_at,original) VALUES(?,?,?,?,?)')
      .run(id, title, author || '', NOW, JSON.stringify(author ? { year: 1980 } : {}));
    library.setOnlineInfo(db, root, id, { recordId: 'r' + i, title, date, author: '書目の著者' }, null, provider);
    library.lookupState(root, id, { sources: { [provider]: { status } } });
  }
  const books = new Map(library.shelf(db, root).books.map(book => [book.title, book]));
  for (const [i, [provider, status, , year, author]] of cases.entries()) {
    const book = books.get('書目' + i);
    assert.equal(book.publicationYear, year, provider);
    assert.equal(book.author, author || (status === 'matched' ? '書目の著者' : ''), provider);
  }
});

async function fixtures() {
  const { bookItem } = await import('../web/library-items.js');
  const items = [
    { id: 'g', title: 'G', available: true, source: 'steam', engine: 'Unity', lastPlayedAt: NOW - 20, readingSeconds: 1200, libraryStatus: 'playing',
      work: { year: 2010, languages: ['ja', 'zh-Hant', 'zh-Hans'], chinese: true, length: 3, genres: ['romance', 'mystery'], themes: ['school', 'crime'], developers: [{ id: 'p1', name: '朝風' }] } },
    { id: 'o', title: 'O', available: false, source: 'manual', engine: 'KiriKiri', libraryStatus: 'unplayed',
      work: { year: 1999, languages: ['ja', 'en'], chinese: false, length: 2, genres: ['otome', 'romance'], themes: ['magic'], developers: [{ id: 'p2', name: '雪月' }] } },
    bookItem({ id: 'm', title: 'M', language: 'zh', source: 'hosted', canOpenDirectory: true, format: 'comic', author: '北原', publicationYear: 2010, libraryStatus: 'finished',
      classification: { kind: 'comic', sub: 'shoujo', genres: ['romance', 'comedy'], themes: ['school'], status: 'releasing' } }),
    bookItem({ id: 'n', title: 'N', language: 'ja', source: 'syosetu', format: 'web', author: '北原', publicationYear: 2023, lastOpenedAt: NOW - 5,
      classification: { kind: 'novel', sub: 'webNovel', genres: ['fantasy'], themes: ['magic'], status: 'finished' } }),
    bookItem({ id: 'l', title: 'L', languages: 'en', source: 'local', format: 'epub', author: 'Emma', publicationYear: 2010, libraryStatus: 'playing',
      classification: { kind: 'novel', sub: 'lightNovel', genres: ['mystery', 'fantasy'], themes: ['school', 'magic'], status: 'hiatus' } })
  ];
  return { items, ...await import('../web/library-filters.js') };
}

test('作品库筛选：四种作品各维度的值和计数，类型决定可用维度，书的出版状态独立于手动进度', async () => {
  const { items, libraryFilterOptions, passesFilters } = await fixtures();
  const kinds = {
    gal: { releaseYear: '2010', genres: 'mystery', themes: 'school', libraryStatus: 'playing', installed: 'yes', source: 'steam', language: 'zh', brand: 'p1', play: 'recent', time: '1', engine: 'Unity', length: '3', chinese: 'yes', year: '2010', adapt: 'pending' },
    otome: { releaseYear: '1999', genres: 'romance', themes: 'magic', libraryStatus: 'unplayed', installed: 'no', source: 'manual', language: 'en', brand: 'p2', play: 'never', time: '0', engine: 'KiriKiri', length: '2', chinese: 'no', year: '1990', adapt: 'pending' },
    comic: { sub: 'shoujo', releaseYear: '2010', genres: 'comedy', themes: 'school', libraryStatus: 'finished', source: 'hosted', language: 'zh', author: '北原', publication: 'releasing', format: 'comic', availability: 'local', play: 'never' },
    novel: { sub: 'webNovel', releaseYear: '2023', genres: 'fantasy', themes: 'magic', libraryStatus: 'unmarked', source: 'syosetu', language: 'ja', author: '北原', publication: 'finished', format: 'web', availability: 'web', play: 'recent' }
  };
  for (const [kind, expected] of Object.entries(kinds)) {
    const state = { kind: [kind] };
    const { total, facets } = libraryFilterOptions(items, state, { labels, now: NOW });
    assert.equal(total, kind === 'novel' ? 2 : 1);
    assert.equal(facets[0].key, 'kind');
    assert.deepEqual(Object.fromEntries(facets[0].options.map(o => [o.key, o.count])), { gal: 1, otome: 1, comic: 1, novel: 2 });
    assert.deepEqual(facets.slice(1).map(f => f.key).sort(), Object.keys(expected).sort(), kind);
    assert.deepEqual(facets.find(f => f.key === 'libraryStatus').options.map(o => o.key), ['unplayed', 'playing', 'finished', 'onhold', 'dropped', 'unmarked']);
    for (const [facet, value] of Object.entries(expected)) {
      const option = facets.find(f => f.key === facet).options.find(o => o.key === value);
      assert.ok(option?.name, kind + ' ' + facet + ' ' + value);
      const matched = items.filter(item => passesFilters(item, { ...state, [facet]: [value] }, NOW));
      assert.ok(matched.length > 0, kind + ' ' + facet);
      assert.equal(option.count, matched.length, kind + ' ' + facet);
    }
  }
});

test('作品库类型多选仍能取得四类选中状态和计数，旧收藏夹里的乙女标签仍可匹配', async () => {
  const { items, libraryFilterOptions, passesFilters } = await fixtures();
  const kinds = state => libraryFilterOptions(items, state, { labels, now: NOW }).facets.find(f => f.key === 'kind')
    .options.map(o => [o.key, o.count, o.selected]);
  assert.deepEqual(kinds({ kind: ['comic'], sub: ['shoujo'] }),
    [['gal', 0, false], ['otome', 0, false], ['novel', 0, false], ['comic', 1, true]]);
  assert.deepEqual(kinds({ kind: ['gal', 'otome'] }),
    [['gal', 1, true], ['otome', 1, true], ['novel', 2, false], ['comic', 1, false]]);
  const saved = { genres: ['otome'] };
  assert.deepEqual(items.filter(item => passesFilters(item, saved, NOW)).map(item => item.id), ['o']);
  const genres = libraryFilterOptions(items, saved, { labels, now: NOW }).facets.find(f => f.key === 'genres');
  assert.ok(genres.options.some(o => o.key === 'otome' && o.selected && o.count === 1));
});

test('作品库筛选：同维度多选、跨维度交集、清空，旧年代和空结果中已选的值仍能用', async t => {
  const { items, libraryFilterOptions, passesFilters, applyFilters, toggleFilter, removeFilter, filterSnapshot, clearFilters } = await fixtures();
  t.after(clearFilters);
  const ids = state => items.filter(item => passesFilters(item, state || filterSnapshot(), NOW)).map(item => item.id);
  applyFilters({ kind: ['gal', 'comic', 'novel'], releaseYear: ['2010', '2023'], genres: ['romance'], themes: ['school'] });
  assert.deepEqual(ids(), ['g', 'book:m']);
  const saved = filterSnapshot();
  toggleFilter('genres', 'comedy');
  assert.deepEqual(ids(), ['book:m']);
  toggleFilter('genres', 'comedy');
  toggleFilter('language', 'en');
  assert.deepEqual(ids(), []);
  const empty = libraryFilterOptions(items, filterSnapshot(), { labels, now: NOW });
  assert.equal(empty.total, 0);
  assert.equal(empty.facets.find(f => f.key === 'language').options.find(o => o.key === 'en').selected, true);
  removeFilter('language', 'en');
  toggleFilter('themes', 'crime');
  assert.deepEqual(ids(), ['g']);
  assert.deepEqual(ids(saved), ['g', 'book:m'], '动态收藏夹的快照不随全局筛选修改');
  applyFilters({ year: ['1990'] });
  assert.deepEqual(ids(), ['o']);
  clearFilters();
  assert.equal(ids().length, 5);
  assert.equal(libraryFilterOptions(items, {}, { labels, now: NOW }).facets.find(f => f.key === 'language').options.find(o => o.key === 'zh').count, 2, '同一游戏的简体繁体只计一部');
});

test('合并书卡的首版缺失时，仍能按本地版本筛选和打开该版目录，所有文件失效才隐藏入口', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-filter-local-')), db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const file = path.join(root, 'translation.epub');
  fs.writeFileSync(file, '');
  const insert = db.prepare("INSERT INTO novels(id,title,author,languages,added_at,local_path) VALUES(?,'雨の中','石川',?,1,?)");
  insert.run('original', 'ja', path.join(root, 'original.epub'));
  insert.run('translation', 'zh', file);
  const { bookItem } = await import('../web/library-items.js');
  const { passesFilters } = await import('../web/library-filters.js');
  const read = () => library.shelf(db, root).books.map(bookItem);
  const [item, extra] = read();
  assert.equal(extra, undefined);
  assert.equal(item.id, 'book:original');
  assert.equal(item.canOpenDirectory, true);
  assert.equal(item.directoryKey, 'book:translation');
  assert.equal(passesFilters(item, { language: ['zh'], availability: ['local'] }), true);
  assert.equal(passesFilters(item, { language: ['ja'], availability: ['local'] }), false);
  const opened = [];
  t.mock.method(require('../core/explorer.cjs'), 'open', folder => {
    opened.push(folder);
    const child = new (require('node:events').EventEmitter)();
    process.nextTick(() => child.emit('spawn'));
    return child;
  });
  const open = () => require('../services/library-item-actions.cjs').openDirectory(db, root, { item: item.directoryKey });
  await open();
  fs.unlinkSync(file);
  await assert.rejects(open(), /LIBRARY_DIRECTORY_MISSING/);
  assert.equal(read()[0].canOpenDirectory, false);
  assert.deepEqual(opened, [fs.realpathSync(root)]);
});

test('作品库筛选：合并版本按书计数，组合条件不能跨语言版本拼接，分类名和选项随语言切换', async () => {
  const { bookItem } = await import('../web/library-items.js');
  const { libraryFilterOptions, passesFilters } = await fixtures();
  const classification = { kind: 'comic', sub: 'shounen', status: 'releasing', genres: ['sports'], themes: ['school'] };
  const item = bookItem({ id: 'm', title: 'M', author: '北原', classification, classifications: [classification, classification], editions: [
    { language: 'ja', publicationYear: 2002, source: 'local', format: 'epub', canOpenDirectory: true },
    { language: 'zh', publicationYear: 2006, source: 'hosted', format: 'pdf', canOpenDirectory: true }
  ] });
  assert.equal(passesFilters(item, { language: ['zh'], releaseYear: ['2002'] }), false);
  assert.equal(passesFilters(item, { language: ['zh'], releaseYear: ['2006'] }), true);
  for (const locale of ['zh', 'en', 'ja']) {
    const { total, facets } = libraryFilterOptions([item], { kind: ['comic'], language: ['zh', 'ja'] }, { labels, locale });
    const choices = key => facets.find(f => f.key === key).options;
    assert.equal(total, 1);
    assert.equal(choices('author')[0].count, 1);
    assert.equal(choices('sub')[0].name, labels.books.sub.comic.shounen[locale]);
    assert.equal(choices('genres')[0].name, labels.books.genres.sports[locale]);
    assert.equal(choices('publication')[0].name, labels.books.status.releasing[locale]);
    assert.deepEqual(choices('releaseYear').map(o => [o.key, o.count]), [['2006', 1], ['2002', 1]]);
    assert.ok(facets.every(f => f.name && f.options.every(option => option.name)));
  }
});

test('作品库筛选：发行年月范围可只填一端，只知道年份的按整年算，没有日期的不列，几种年月写法都认', async t => {
  const { items, libraryFilterOptions, passesFilters, parseMonth, applyFilters, filterSnapshot, clearFilters, setReleaseRange } = await fixtures();
  t.after(clearFilters);
  assert.deepEqual(['2015', '2015-4', '2015/04', '2015.4', '2015年4月', '2015年', ' 2015-04 ', '15-04', '2015-13', 'abc', ''].map(text => parseMonth(text)),
    ['2015-01', '2015-04', '2015-04', '2015-04', '2015-04', '2015-01', '2015-04', '', '', '', '']);
  assert.equal(parseMonth('2015', true), '2015-12', '终点只写年份时取到 12 月');
  const game = released => ({ id: released || 'none', title: 'X', source: 'steam', work: { year: Number(String(released).slice(0, 4)) || 0, released, languages: ['ja'], developers: [] } });
  const range = (from, to) => ({ releasedFrom: from ? [from] : [], releasedTo: to ? [to] : [] });
  assert.equal(passesFilters(game('2016-07-29'), range('2016-07', '2016-07')), true, '按月比较');
  assert.equal(passesFilters(game('2016-07-29'), range('2016-08', '')), false);
  assert.equal(passesFilters(game('2016-07-29'), range('', '2016-06')), false);
  assert.equal(passesFilters(game('2016'), range('2016-06', '2016-06')), true, '只知道年份时整年都算');
  assert.equal(passesFilters(game('2016'), range('2017-01', '')), false);
  assert.equal(passesFilters(game(''), range('2000-01', '')), false, '设了范围时没有日期的不列');
  assert.equal(passesFilters(game(''), {}), true);
  const [gal, otome, comic, novel] = items;
  assert.deepEqual([gal, otome, comic, novel].map(item => passesFilters(item, range('2005-01', '2015-12'))), [true, false, true, false], '游戏和书都按发行或出版年份');
  setReleaseRange('2015-12', '2005-01');
  assert.deepEqual([filterSnapshot().releasedFrom, filterSnapshot().releasedTo], [['2005-01'], ['2015-12']], '起点晚于终点时两端对调');
  const { total } = libraryFilterOptions(items, filterSnapshot(), { labels });
  assert.equal(total, items.filter(item => passesFilters(item, range('2005-01', '2015-12'))).length, '面板计数和逐部匹配一致');
  applyFilters({ releasedFrom: ['2005-1'], releasedTo: ['x'] });
  assert.deepEqual([filterSnapshot().releasedFrom, filterSnapshot().releasedTo], [[], []], '存储里不合格的年月不读');
});

test('作品库筛选：每个选项的实时计数与同一组条件下逐部匹配的结果一致，显式快照不借用页面状态', async t => {
  const { items, libraryFilterOptions, passesFilters, applyFilters, clearFilters } = await fixtures();
  const { bookItem } = await import('../web/library-items.js');
  t.after(clearFilters);
  applyFilters({ kind: ['gal'] });
  items.push(bookItem({ id: 'twice', author: '北原', classification: { kind: 'novel', sub: 'lightNovel', genres: ['fantasy'] },
    editions: [{ language: 'en', publicationYear: 2010, source: 'local', format: 'pdf' },
      { language: 'ja', publicationYear: 2023, source: 'hosted', format: 'epub' }] }));
  const count = rules => items.filter(item => passesFilters(item, rules, NOW)).length;
  for (const state of [{}, { language: ['en', 'ja'], releaseYear: ['2010'] },
    { kind: ['comic', 'novel'], author: ['北原'], language: ['zh', 'ja'] },
    { kind: ['gal', 'otome'], themes: ['school'], genres: ['mystery', 'romance'] },
    { kind: ['comic'], installed: ['yes'] }, { kind: ['novel'], format: ['pdf'], language: ['ja'] }]) {
    const { total, facets } = libraryFilterOptions(items, state, { labels, now: NOW });
    assert.equal(total, count(state));
    if (!state.kind) assert.equal(facets.find(f => f.key === 'libraryStatus').options[0].name, '想看');
    for (const facet of facets) for (const option of facet.options) {
      const keys = facet.mode === 'all' ? [...(state[facet.key] || []), option.key] : [option.key];
      assert.equal(option.count, count({ ...state, [facet.key]: keys }), facet.key + ' ' + option.key);
    }
  }
});

const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

test('作品库浮层：恢复四类筛选，组合条件能重载、清空、保存动态收藏夹，标记后成员和计数随之变化', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
  const { openAppPage } = require('./helpers/edge-page-ready.cjs');
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-facets-ui-')), root = path.join(temp, 'root');
  const db = openStore(root);
  let edge, server, service;
  t.after(async () => {
    await edge?.stop(); server?.close(); await service?.stop().catch(() => {}); db.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });
  for (const [i, year] of [2010, 2003, 2015, 2020, 2025, 2019, 1999].entries()) {
    const vndbId = 'v90000' + i;
    db.prepare('INSERT INTO games(id,title,original,source) VALUES(?,?,?,?)').run('sample-' + i, 'G' + i, JSON.stringify({ library: { vndbId, engine: 'Unity' } }), 'steam');
    require('../services/game-metadata.cjs').save(db, { id: vndbId, released: String(year), languages: ['ja'], developers: [{ id: 'p1', name: '朝風' }],
      tags: [96, i === 6 ? 542 : 48].map(tag => ({ id: 'g' + tag, rating: 2.8, spoiler: 0, lie: false, category: 'cont' })) });
  }
  for (const [id, kind, sub, language] of [['novel-a', 'novel', 'webNovel', 'ja'], ['novel-b', 'comic', 'shoujo', 'zh']]) {
    db.prepare('INSERT INTO novels(id,title,author,languages,added_at,original,source) VALUES(?,?,?,?,?,?,?)')
      .run(id, id, '北原', language, NOW, JSON.stringify({ year: '2010' }), kind === 'novel' ? 'syosetu' : 'local');
    db.prepare('INSERT INTO novel_classification(novel_id,file_kind,facets,updated_at) VALUES(?,?,?,?)')
      .run(id, kind, JSON.stringify({ sub: { [kind]: sub }, genres: ['romance'], themes: ['school'], status: 'releasing' }), NOW);
  }
  const otherFile = path.join(temp, 'local.txt'), directories = [];
  fs.writeFileSync(otherFile, '');
  db.prepare(`INSERT INTO novels(id,title,author,languages,added_at,original,source,local_path)
    SELECT 'novel-local',title,author,languages,added_at-1,original,source,? FROM novels WHERE id='novel-b'`).run(otherFile);
  db.exec(`INSERT INTO novel_classification(novel_id,file_kind,facets,updated_at)
    SELECT 'novel-local',file_kind,facets,updated_at FROM novel_classification WHERE novel_id='novel-b'`);
  fs.writeFileSync(path.join(root, 'data', 'ui-state.json'), JSON.stringify({ 'megulit-library-filters': JSON.stringify({ kind: ['comic'], sub: ['shoujo'] }) }));
  service = startService(root);
  const real = service.call;
  service.call = (r, ms) => r.action === 'novel_shelf' ? Promise.resolve(library.shelf(db, root))
    : r.action === 'library_open_directory' ? (directories.push(r.item), Promise.resolve({ opened: true }))
    : r.action === 'library_scan' ? Promise.resolve({ added: 0 })
    : r.action === 'remote_game_library' ? Promise.resolve(r.operation === 'search' ? { items: [], done: true, errors: [] } : { groups: [], done: true, total: 0, completed: 0 })
    : real(r, ms);
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: "sessionStorage.setItem('megulit.startupNoticeShown','1');localStorage.setItem('megulit-onboarding',JSON.stringify({seen:true}))" });
  const { evaluate } = edge;
  const until = async (condition, what) => {
    for (let i = 0; i < 100; i++) { if (await evaluate(condition).catch(() => false)) return; await sleep(200); }
    assert.fail('没有等到' + what + '，当前结果 ' + await evaluate(cards));
  };
  /* 只筛出漫画（或小说）时主区换成这一类的视图（library-book-view.js），书卡不在 .lm-grid 里；两处都算，书架叠里同一本只算一次 */
  const cards = "[...new Set([...document.querySelectorAll('.lm-grid .lm-card')].map(c=>c.dataset.bookId||c.dataset.memberId).concat([...document.querySelectorAll('.lm-main .lbv-host [data-open-book]')].filter(n=>!n.closest('[inert]')).map(n=>n.dataset.openBook)))].sort().join()";
  const option = (facet, key) => `document.querySelector('.lm-filters [data-filter-facet="${facet}"][data-filter-key="${key}"]')`;
  const click = selector => evaluate(`document.querySelector('${selector}').click();1`);
  /* 值多的分面在下拉框里：先点开含这个分面的下拉框再勾 */
  const select = async (facet, key) => {
    if (!await evaluate(`!!${option(facet, key)}`)) await click(`.lm-filters [data-pick-facets~="${facet}"]`);
    return evaluate(`${option(facet, key)}.click();1`);
  };
  /* 搜索框上方多选类型，再打开浮层组合细分条件。 */
  const selectKinds = async (...kind) => {
    await click('[data-filters-close]');
    await click('.lm-scope');
    for (const key of kind) await click(`.lm-menu [data-menu="${key}"]`);
    await click('.lm-scope');
    await click('.field-search .lf-toggle');
  };
  const enter = () => evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library').then(()=>1)");
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  await enter();
  await until(`${cards}==='novel-b'`, '从临时数据恢复少女漫画筛选');
  assert.equal(await evaluate("!!document.querySelector('.lm-main .lbv-host .lbv-comics') && !document.querySelector('.lm-main .lm-grid')"), true, '只筛漫画时主区是漫画视图');
  await evaluate(`document.querySelector('.lm-main [data-drag="book:novel-b"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
    document.querySelector('.lm-menu [data-menu="directory"]').click();1`);
  await until("!!document.querySelector('.lm-main [data-drag=\"book:novel-b\"]')", '打开目录后书卡身份不变');
  await click('.field-search .lf-toggle');
  assert.equal(await evaluate("!!document.querySelector('.lm-filters [data-filter-facet=kind]')"), false);
  assert.equal(await evaluate(`${option('sub', 'shoujo')}.querySelector('span').textContent`), '少女');
  assert.equal(await evaluate("!!document.querySelector('.lm-filters [data-fgroup=engine]')"), false);
  await click('.lm-ffoot [data-chips-clear]');
  await until(`${cards}.split(',').length===9`, '清空后全部作品可见');
  /* #2405 评审：书只有语言、没有「有中文版」。库里有中文书时，语言下拉里照样有「中文」，选它能筛出中文书 */
  await click('.lm-filters [data-pick-open="chinese"]');
  assert.equal(await evaluate(`!!${option('language', 'zh')}`), true, '有中文书时语言下拉里有「中文」');
  await evaluate(`${option('language', 'zh')}.click();1`);
  await until(`${cards}==='novel-b'`, '选「中文」筛出中文书');
  await click('.lm-ffoot [data-chips-clear]');
  await until(`${cards}.split(',').length===9`, '清空后全部作品可见');
  await selectKinds('gal');
  assert.equal(await evaluate(`${cards}.split(',').length`), 6);
  assert.equal(await evaluate("!!document.querySelector('.lm-filters [data-fgroup=author]')"), false);
  /* 2026-12-15 起年份组是起止两个年月框：写年份、回车或离开输入框就生效 */
  const range = (from, to) => evaluate(`(()=>{for(const [k,v] of [['releasedFrom',${JSON.stringify(from)}],['releasedTo',${JSON.stringify(to)}]]){const i=document.querySelector('.lm-filters [data-range='+k+']');i.value=v;i.dispatchEvent(new Event('change',{bubbles:true}));}return 1})()`);
  await range('2003', '2003');
  assert.equal(await evaluate(cards), 'sample-1', '年份框里写 2003 到 2003 只剩那一年');
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.lm-filters [data-range]')].map(i=>i.value)"), ['2003-01', '2003-12'], '输入的年份写成完整年月');
  await select('brand', 'p1');
  await select('language', 'ja');
  await select('installed', 'no');
  assert.equal(await evaluate("document.querySelector('.lm-total').textContent"), '1 部符合');
  await click('.lm-ffoot [data-chips-clear]');
  await selectKinds('comic', 'novel');
  await range('2010', '2010');
  for (const [key, value] of [['author', '北原'], ['publication', 'releasing'], ['libraryStatus', 'unmarked']]) await select(key, value);
  assert.equal(await evaluate(cards), 'novel-a,novel-b');
  const saved = JSON.parse(await evaluate("localStorage.getItem('megulit-library-filters')"));
  assert.deepEqual(saved.kind, ['novel', 'comic']);
  assert.deepEqual([saved.releasedFrom, saved.releasedTo], [['2010-01'], ['2010-12']]);
  // 只认新文档启动完成的通知。旧页也有 __megulitTest，其他组件也用 .lm-main。
  const previousDocument = await evaluate('performance.timeOrigin');
  await openAppPage(edge, 'home', undefined, 20000);
  assert.notEqual(await evaluate('performance.timeOrigin'), previousDocument, '组合筛选从新文档恢复');
  await enter();
  await until(`${cards}==='novel-a,novel-b'`, '重载仍按组合筛选');
  await click('.field-search .lf-toggle');
  await click('[data-save-dynamic]');
  await evaluate("(()=>{const input=document.querySelector('.lm-ffoot input');input.value='待标记的书';input.form.requestSubmit();return 1;})()");
  await until("!!document.querySelector('.lm-group [data-open-folder]')", '保存动态收藏夹');
  const state = await real({ action: 'library_collections' });
  assert.deepEqual(state.collections[0].rules.filters, saved);
  await click('.lm-chips [data-chips-clear]');
  await click('.lm-group [data-open-folder]');
  await until(`${cards}==='novel-a,novel-b'`, '打开动态收藏夹');
  await click('.field-search .lf-toggle');
  assert.equal(await evaluate("document.querySelector('.lm-total').textContent"), '2 部符合', '范围内计数不包含文件夹外的作品');
  await click('.field-search .lf-toggle');
  await evaluate(`document.querySelector('.lm-grid [data-drag="book:novel-a"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
    document.querySelector('.lm-menu [data-menu=status]').click();document.querySelector('.lm-menu [data-menu=playing]').click();1`);
  await until(`${cards}==='novel-b'`, '改为在读后从待标记的动态收藏夹移出');
  await click('.field-search .lf-toggle');
  assert.equal(await evaluate("document.querySelector('.lm-total').textContent"), '1 部符合');
  assert.deepEqual(directories, ['book:novel-local']);
});
