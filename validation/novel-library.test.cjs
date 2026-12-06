// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { openStore } = require('../services/store.cjs');

test('one book word-card click is counted once across both dictionary queries', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-lookup-'));
  const previous = process.env.MEGULIT_ROOT;
  process.env.MEGULIT_ROOT = root;
  const { dispatch } = require('../services/bridge.cjs');
  const db = openStore(root);
  t.after(() => {
    db.close();
    if (previous === undefined) delete process.env.MEGULIT_ROOT;
    else process.env.MEGULIT_ROOT = previous;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const id = 'novel-1234567890abcdef', word = '図書館';
  db.prepare('INSERT INTO novels(id,title,local_path,languages,added_at) VALUES(?,?,?,?,?)').run(id, 'Fixture', 'fixture.epub', 'ja', 1);
  const cache = path.join(root, 'data', 'novel-cache', id);
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(path.join(cache, '0.json'), JSON.stringify({ paragraphs: [`${word}へ行く。`], ruby: [[]] }));
  const runtime = { learning: () => ({ installed: () => true, tokenize: async () => [],
    request: async () => ({ entries: [{ spellings: [word], readings: ['としょかん'], definitions: ['library'] }] }) }) };
  for (const operationId of ['first-click', 'second-click']) {
    const primary = await dispatch({ action: 'novel_lookup', id, index: 0, paragraph: 0, offset: 0, end: 3, operationId }, runtime);
    const fallback = await dispatch({ action: 'dictionary', source: 'local', query: word, bookId: id, operationId }, runtime);
    assert.equal(primary.entries.length, 1);
    assert.equal(fallback.length, 1);
  }
  const rows = db.prepare('SELECT surface,operation_id,original FROM lookup_events ORDER BY id').all();
  assert.deepEqual(rows.map(row => [row.surface,row.operation_id,JSON.parse(row.original).bookId]),
    [[word,'first-click',id],[word,'second-click',id]]);
});

test('EPUB 原书注音在旧缓存中仍可恢复，普通括号和进度偏移保持原样', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-ruby-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const { zip } = require('./helpers/engine-fixtures.cjs');
  const { dispatch } = require('../services/novel/index.cjs');
  const call = (action, values) => dispatch({ action, ...values }, { root, db });
  const file = path.join(root, 'fixture.epub');
  fs.writeFileSync(file, zip({
    'META-INF/container.xml': '<container><rootfile full-path="book.opf"/></container>',
    'book.opf': '<package><metadata><dc:title>注音付きの本</dc:title><dc:language>ja</dc:language></metadata><manifest><item id="p" href="p.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="p"/></spine></package>',
    'p.xhtml': '<html><body><p>　<ruby>図書館<rp>（</rp><rt>としょかん</rt><rp>）</rp></ruby>（ここ）へ行く。</p></body></html>'
  }));
  const { imported: [{ id }] } = await call('novel_import', { paths: [file] });
  const args = { id, index: 0 };
  const paragraph = '図書館（としょかん）（ここ）へ行く。';
  const cached = path.join(root, 'data', 'novel-cache', id, '0.json');
  const payload = JSON.parse(fs.readFileSync(cached, 'utf8'));
  assert.deepEqual((await call('novel_chapter', args)).paragraphs, [paragraph]);
  assert.deepEqual(payload.ruby, [[[0, 3, 'としょかん', 10]]]);
  delete payload.ruby;
  fs.writeFileSync(cached, JSON.stringify(payload));
  const recovered = await call('novel_annotate', args);
  assert.equal(recovered.available, true);
  assert.deepEqual(recovered.paragraphs, [[[0, 3, 'としょかん', 10]]]);
  const initial = await call('novel_chapter', args);
  assert.deepEqual(initial.paragraphs, [paragraph]);
  assert.deepEqual(initial.ruby, recovered.paragraphs, 'legacy source ruby is present before initial layout');

  const requested = [];
  const runtime = { learning: () => ({
    installed: () => true, tokenize: async () => [],
    request: async (action, payload) => { requested.push([action, payload]); return {}; }
  }) };
  const hit = await dispatch({ action: 'novel_lookup', ...args, paragraph: 0, offset: 0, end: 10 }, { root, db, runtime });
  assert.equal(hit.word, '図書館');
  assert.deepEqual(requested, [['lookup_exact', { text: '図書館（ここ）へ行く。', start: 0, end: 3 }]]);
  fs.writeFileSync(cached, JSON.stringify({ ...payload, paragraphs: ['逢（あい）空(そら)万（まん）太と話す。'] }));
  const inline = await call('novel_annotate', args);
  assert.deepEqual(inline.paragraphs, [[[0, 1, 'あい', 5], [5, 6, 'そら', 10], [10, 11, 'まん', 15]]]);
  assert.deepEqual((await call('novel_chapter', args)).ruby, inline.paragraphs,
    'explicit inline readings are available in the initial chapter response');
  const name = await dispatch({ action: 'novel_lookup', ...args, paragraph: 0, offset: 0, end: 16 }, { root, db, runtime });
  assert.equal(name.word, '逢空万太');

  const chapters = ['最初の段落。', '図書館へ行く。', '最後の段落。'];
  fs.writeFileSync(cached, JSON.stringify({ ...payload, paragraphs: chapters, ruby: [] }));
  const tokenized = [];
  const tokenize = async text => {
    tokenized.push(text);
    return [{ start: 0, end: 3, surface: text.slice(0, 3), reading: 'としょかん' }];
  };
  const context = { root, db, runtime: { learning: () => ({ installed: () => true, tokenize }) } };
  const request = { action: 'novel_annotate', ...args, range: { from: 1, to: 2 } };
  const visible = await dispatch(request, context);
  assert.deepEqual(tokenized, [chapters[1]], 'uncached annotation serves the visible paragraph first');
  assert.deepEqual(visible.words, [[[0, 3]]]);
  const full = await dispatch({ action: 'novel_annotate', ...args }, context);
  assert.equal(full.paragraphs.length, chapters.length, 'a partial response does not poison the full chapter cache');
  const fromCache = await dispatch(request, context);
  assert.equal(fromCache.cached, true);
  assert.deepEqual(fromCache.paragraphs, visible.paragraphs);
  assert.deepEqual(fromCache.words, visible.words);
  const warm = await call('novel_chapter', { ...args, includeRuby: true });
  assert.deepEqual(warm.annotations, { paragraphs: full.paragraphs, words: full.words },
    'cached readings travel with the chapter even when the tokenizer is idle');
  assert.equal((await call('novel_chapter', args)).annotations, undefined);
  fs.writeFileSync(cached, JSON.stringify({ ...payload, paragraphs: ['新しい段落。'], ruby: [] }));
  assert.equal((await call('novel_chapter', { ...args, includeRuby: true })).annotations, undefined,
    'stale readings are rejected when the source positions have changed');
});

test('文库支持离线导入、去重、读取、记录进度和移出', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-test-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  assert(db.prepare("SELECT name FROM sqlite_master WHERE name='novels'").get(), '数据库为文库提供独立存储');
  const { dispatch } = require('../services/novel/index.cjs');
  const call = (action, values = {}) => dispatch({ action, ...values }, { root, db });
  const txt = path.join(root, '本棚.txt');
  fs.writeFileSync(txt, '第一章\n\nこれはテスト用の文章です。\n\n次の段落です。');
  const { imported } = await call('novel_import', { paths: [txt] });
  const { id } = imported[0];
  assert.equal((await call('novel_import', { paths: [txt] })).skipped[0].id, id);
  assert((await call('novel_chapter', { id, index: 0 })).paragraphs.some(line => line.includes('テスト')));
  await call('novel_progress_save', { id, page: 3, percent: 0.5 });
  assert.equal((await call('novel_progress', { id })).page, 3);
  assert.equal((await call('novel_shelf')).books[0].progress.percent, 0.5);
  await call('novel_remove', { id });
  assert.equal((await call('novel_shelf')).books.length, 0);
});

test('PDF 导入保留文件副本并支持按区间读取，拒绝错误格式', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-pdf-test-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  assert(db.prepare("SELECT name FROM sqlite_master WHERE name='novels'").get(), '数据库为文库提供独立存储');
  const { dispatch } = require('../services/novel/index.cjs');
  const call = (action, values = {}) => dispatch({ action, ...values }, { root, db });
  const pdf = path.join(root, '見本.pdf');
  const bad = path.join(root, '不正.pdf');
  const fixture = '%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n';
  fs.writeFileSync(pdf, fixture);
  fs.writeFileSync(bad, 'not a PDF');
  assert.equal((await call('novel_import', { paths: [bad] })).failed[0].error, 'NOVEL_INVALID_PDF');
  const { imported } = await call('novel_import', { paths: [pdf] });
  const { id } = imported[0];
  fs.unlinkSync(pdf);
  assert.equal((await call('novel_detail', { id })).book.format, 'pdf');
  const { data } = await call('novel_pdf', { id, begin: 0, end: 8 });
  assert.equal(Buffer.from(data, 'base64').toString(), fixture.slice(0, 8));
  await assert.rejects(call('novel_pdf', { id, begin: -1, end: 8 }), /NOVEL_INVALID_RANGE/);
});

test('书源首次配置留空，保存后默认发现日文轻小说', async t => {
  const https = require('node:https');
  const { EventEmitter } = require('node:events');
  const { Readable } = require('node:stream');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-book-site-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const { dispatch } = require('../services/novel/index.cjs');
  const call = (action, fields = {}) => dispatch({ action, source: 'book-site', ...fields }, { root });
  const requests = [];
  t.mock.method(https, 'request', (url, _options, callback) => {
    const request = new EventEmitter();
    request.end = body => {
      assert.equal(new URL(url).pathname, '/eapi/book/search');
      const form = new URLSearchParams(body);
      requests.push(form);
      const focused = form.get('message') === 'ライトノベル';
      const books = focused
        ? [{ id: '2', href: '/book/2', title: '魔法の旅', language: 'Japanese' }]
        : [{ id: '1', href: '/book/1', title: 'Other book', language: 'English' }];
      const response = Readable.from([Buffer.from(JSON.stringify({
        success: true, books, pagination: { hasNext: focused }
      }))]);
      response.statusCode = 200;
      response.headers = {};
      callback(response);
    };
    return request;
  });

  const origin = 'https://books.example.org';
  const proxy = 'http://127.0.0.1:8080';
  assert.equal((await call('novel_source_config', { operation: 'get' })).origin, '');
  assert.deepEqual(await call('novel_discover'), {
    books: [], page: 1, more: false, error: 'BOOK_SITE_UNCONFIGURED', provider: 'book-site'
  });
  assert.equal(requests.length, 0);
  await call('novel_source_config', { operation: 'save', origin, proxy });
  requests.length = 0; // The save probes the catalog before persisting it.
  const found = await call('novel_discover', { page: 2, order: 'date' });
  assert.deepEqual(found.books.map(book => book.title), ['魔法の旅']);
  assert.equal(found.books[0].japanese, true);
  assert.equal(found.more, true);
  assert.equal(new URL(found.url).pathname, '/s/' + encodeURIComponent('ライトノベル'));
  assert.equal(requests[0].get('languages[0]'), 'japanese');
  assert.equal(requests[0].get('page'), '2');
  assert.equal(requests[0].get('order'), 'date');

  const searched = await call('novel_search', { query: 'Other book' });
  assert.deepEqual(searched.books.map(book => book.title), ['Other book']);
  assert.equal(requests[1].get('message'), 'Other book');
  assert.equal(requests[2].has('languages[0]'), false);
  await call('novel_source_config', { operation: 'save', origin: '', proxy });
  const cleared = await call('novel_source_config', { operation: 'get' });
  assert.equal(cleared.origin, '');
  assert.equal(cleared.proxy, proxy);
});
