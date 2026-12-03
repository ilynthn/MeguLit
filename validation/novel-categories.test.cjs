// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { dispatch } = require('../services/novel/index.cjs');
const { GameReviews } = require('../services/game-reviews.cjs');
const { openStore } = require('../services/store.cjs');
const { lookupState } = require('../services/novel/library.cjs');
const classification = require('../services/novel/classification.cjs');
const { zip } = require('./helpers/engine-fixtures.cjs');

const epub = (title, author) => zip({
  'META-INF/container.xml': '<container><rootfile full-path="book.opf"/></container>',
  'book.opf': `<package><metadata><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator><dc:language>ja</dc:language></metadata><manifest><item id="p" href="p.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="p"/></spine></package>`,
  'p.xhtml': '<html><body><p>親譲りの無鉄砲で小供の時から損ばかりしている。</p></body></html>'
});
/* 只有扫描图、没有字体的 PDF：文件特征上是漫画。 */
const scanPdf = () => '%PDF-1.4\n' + Array.from({ length: 4 }, (_, index) =>
  `${index + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /Length 0 >>\nstream\n\nendstream\nendobj\n`).join('') + '%%EOF\n';

const media = (id, title, format, genres, tags) => ({ id, format, title: { native: title }, synonyms: [], genres,
  tags: tags.map(name => ({ name, rank: 90, isMediaSpoiler: false })), staff: { edges: [] }, siteUrl: `https://anilist.co/manga/${id}` });
const aniList = {
  '医療まんが': [media(11, '医療まんが', 'MANGA', ['Drama'], ['Medicine'])],
  '挿絵つきの物語': [media(12, '挿絵つきの物語', 'NOVEL', ['Romance', 'Fantasy'], [])]
};
const ndlItem = (id, title, ndc) => `<item><title>${title}</title><link>https://ndlsearch.ndl.go.jp/books/R100000002-I${id}</link>
  <dc:creator>夏目, 漱石</dc:creator><dc:subject xsi:type="dcndl:NDC10">${ndc}</dc:subject></item>`;

async function library(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-categories-'));
  const db = openStore(root);
  const previous = process.env.MEGULIT_RELAY_BASE;
  process.env.MEGULIT_RELAY_BASE = 'off';
  const sent = [];
  let online = true;
  const fetcher = async (href, options = {}) => {
    const url = new URL(href);
    sent.push(url.href + ' ' + (options.body || ''));
    if (!online) throw Error('fetch failed');
    if (url.hostname === 'graphql.anilist.co') {
      const { search, formats } = JSON.parse(options.body).variables;
      return Response.json({ data: { Page: { media: (aniList[search] || []).filter(item => formats.includes(item.format)) } } });
    }
    if (url.hostname === 'ndlsearch.ndl.go.jp' && url.searchParams.get('title') === '坊っちゃん') {
      assert.equal(url.searchParams.get('creator'), '夏目漱石');
      return new Response(`<rss version="2.0">${ndlItem('000000000001', '坊っちゃん', '913.6')}${ndlItem('000000000002', '漱石全集', '918.68')}
        ${ndlItem('000000000003', 'こころ・坊っちゃん', '913.6')}${ndlItem('000000000004', 'まんがで読破 坊っちゃん', '726.1')}</rss>`);
    }
    if (url.hostname === 'ndlsearch.ndl.go.jp') return new Response('<rss version="2.0"></rss>');
    throw Error('fetch failed');
  };
  const reviews = new GameReviews(root, fetcher);
  const runtime = { root, reviews: () => reviews };
  t.after(() => {
    reviews.stop();
    runtime.stopped = true;
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.MEGULIT_RELAY_BASE;
    else process.env.MEGULIT_RELAY_BASE = previous;
  });
  const call = (action, values = {}) => dispatch({ action, ...values }, { root, db, runtime });
  const files = {
    '坊っちゃん.epub': epub('坊っちゃん', '夏目漱石'),
    '医療まんが 第1巻.pdf': scanPdf(),
    '挿絵つきの物語.pdf': scanPdf() + '\n',
    'だれも知らない画集.pdf': scanPdf() + '\n\n'
  };
  for (const [name, bytes] of Object.entries(files)) fs.writeFileSync(path.join(root, name), bytes);
  const { imported, failed } = await call('novel_import', { paths: Object.keys(files).map(name => path.join(root, name)) });
  assert.deepEqual(failed, []);
  const ids = imported.map(book => book.id);
  for (let waited = 0; ids.some(id => lookupState(root, id)?.pending !== false); waited += 100) {
    assert(waited < 60000, 'the catalogue lookups finish');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const shelf = async () => {
    const data = await call('novel_shelf');
    return { ...data, byTitle: Object.fromEntries(data.books.map(book => [book.title.replace(/\s.*$/, ''), book])) };
  };
  return { root, call, shelf, sent, offline: () => { online = false; } };
}

test('文库分类：手动 > 权威资料 > 文件特征，离线仍按本地库筛选，只发书名和作者', { timeout: 120000 }, async t => {
  const { root, call, shelf, sent, offline } = await library(t);
  let { byTitle, books, genreLabels } = await shelf();
  const view = title => { const { kind, source, genres } = byTitle[title].classification; return { kind, source, genres }; };

  assert.deepEqual(view('医療まんが'), { kind: 'comic', source: 'anilist', genres: ['drama', 'medical'] }, 'AniList 的 MANGA 归漫画，类型取 genres 和高票 tags');
  assert.deepEqual(view('坊っちゃん'), { kind: 'novel', source: 'ndc', genres: ['literature'] }, 'AniList 没有的经典文学用 NDC 913 归小说 / 文学，有正文的书不采信漫画改编的 726.1');
  assert.deepEqual(view('挿絵つきの物語'), { kind: 'novel', source: 'anilist', genres: ['romance', 'fantasy'] }, '扫描图 PDF 的文件特征是漫画，AniList 写明 NOVEL 时以 AniList 为准');
  assert.deepEqual(view('だれも知らない画集'), { kind: 'comic', source: 'file', genres: [] }, '查不到资料时按文件特征：图片为主的 PDF 归漫画');

  const id = byTitle['挿絵つきの物語'].id;
  assert.deepEqual((await call('novel_category_save', { id, kind: 'comic' })).classification,
    { kind: 'comic', source: 'manual', manual: 'comic', genres: ['romance', 'fantasy'] }, '手动改的优先于 AniList');
  assert.equal((await call('novel_detail', { id })).book.classification.source, 'manual', '详情页读到手动分类');
  await assert.rejects(call('novel_category_save', { id, kind: 'magazine' }), /NOVEL_CATEGORY_INVALID/);

  const requests = sent.filter(line => /anilist|ndlsearch/.test(line)).join('\n');
  assert.match(requests, /"search":"医療まんが"/, 'AniList 按不带卷号的书名查');
  assert(!requests.includes(root) && !requests.includes(encodeURIComponent(root)) && !/\.(?:pdf|epub)/i.test(requests), '请求里没有本机路径和文件名');

  offline();
  const before = sent.length;
  ({ byTitle, books } = await shelf());
  assert.equal(sent.length, before, '离线打开书架不再联网');
  assert.deepEqual(view('医療まんが'), { kind: 'comic', source: 'anilist', genres: ['drama', 'medical'] }, '离线时读 megulit.sqlite 里存下的分类');
  assert.equal(view('挿絵つきの物語').source, 'manual', '手动分类离线也在');

  const { matchesCategory, categoryOptions } = await import('../web/novel-categories.js');
  const shown = state => books.filter(book => matchesCategory([book.classification], state)).map(book => book.title.replace(/\s.*$/, '')).sort();
  assert.deepEqual(shown({ kind: 'novel', genres: [] }), ['坊っちゃん'], '选「小说」书架只剩小说');
  assert.deepEqual(shown({ kind: 'comic', genres: [] }), ['だれも知らない画集', '医療まんが', '挿絵つきの物語'], '选「漫画」书架只剩漫画');
  assert.deepEqual(shown({ kind: 'comic', genres: ['medical'] }), ['医療まんが'], '漫画下再选「医疗」只剩这一本');
  assert.deepEqual(shown({ kind: '', genres: ['romance', 'fantasy'] }), ['挿絵つきの物語'], '多选类型时要同时具备');
  const options = categoryOptions(books.map(book => [book.classification]), { kind: 'comic', genres: [] });
  assert.deepEqual(options.kinds, { '': 4, novel: 1, comic: 3 });
  assert.deepEqual(options.genres.map(genre => genre.key).sort(), ['drama', 'fantasy', 'medical', 'romance'], '漫画下只列漫画有的类型');
  assert.equal(genreLabels.medical.zh, '医疗');

  await call('novel_category_save', { id, kind: '' });
  assert.equal((await shelf()).byTitle['挿絵つきの物語'].classification.source, 'anilist', '改回自动后回到权威资料');
});

test('类型名和分类条文字中、英、日三语齐全', async () => {
  for (const [key, genre] of Object.entries(classification.GENRES)) {
    for (const locale of ['zh', 'en', 'ja']) assert(genre[locale]?.trim(), `${key} 缺 ${locale} 名`);
  }
  for (const key of ['literature', 'essay', 'romance', 'fantasy', 'mystery', 'scifi', 'sliceOfLife', 'medical']) assert(classification.GENRES[key], key);
  const { categoryMessages } = await import('../web/novel-categories.js');
  const shape = value => Object.entries(value).map(([key, item]) => key + (item && typeof item === 'object' ? ':' + Object.keys(item).join(',') : '')).join('|');
  assert.equal(shape(categoryMessages('en')), shape(categoryMessages('zh')));
  assert.equal(shape(categoryMessages('ja')), shape(categoryMessages('zh')));
  assert.equal(categoryMessages('zh').all, '全部');
  assert.equal(categoryMessages('en').comic, 'Manga');
  assert.equal(categoryMessages('ja').novel, '小説');
});

test('NDC 兜底：913 是小说 / 文学，914 是随笔，726.1 是漫画', () => {
  assert.deepEqual(classification.ndcClass('913.6'), { kind: 'novel', genres: ['literature'] });
  assert.deepEqual(classification.ndcClass('914.6'), { kind: 'novel', genres: ['essay'] });
  assert.deepEqual(classification.ndcClass('911.56'), { kind: 'novel', genres: ['poetry'] });
  assert.deepEqual(classification.ndcClass('726.1'), { kind: 'comic', genres: [] });
  assert.deepEqual(classification.ndcClass('491.8'), { kind: '', genres: [] });
});
