// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const { zip } = require('../services/diagnostics.cjs');
const recorded = require('./fixtures/hosted-library/komga.json');
const a = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jO2QAAAAASUVORK5CYII=', 'base64');
const b = Buffer.from('R0lGODlhAQABAIABAAAAAP///yH5BAEAAAEALAAAAAABAAEAAAICRAEAOw==', 'base64');
const comic = zip([{ name: '10.gif', data: b }, { name: '2.png', data: a }]);

async function fixture(t, serve) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-hosted-'));
  let db = openStore(root);
  const runtime = {}, values = new Map(), requests = [];
  const crypt = (action, value) => {
    if (action === 'open') return values.get(value);
    const id = randomBytes(16).toString('hex'); values.set(id, value); return id;
  };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let body = ''; for await (const chunk of req) body += chunk;
      const input = { url, headers: req.headers, method: req.method, body: body && JSON.parse(body) };
      requests.push(input);
      const result = await serve(input, res);
      if (!res.writableEnded) {
        if (result === undefined) res.writeHead(404).end();
        else res.end(typeof result === 'string' || Buffer.isBuffer(result) ? result : JSON.stringify(result));
      }
    } catch { res.writeHead(500).end(); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db?.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const address = 'http://127.0.0.1:' + server.address().port;
  const call = (action, request = {}) => dispatch({ action, ...request }, { root, db, runtime, crypt });
  const hosted = request => call('novel_hosted_library', request);
  return { root, get db() { return db; }, runtime, crypt, address, requests, call, hosted,
    closeStore() { db.close(); db = null; }, reopenStore() { db = openStore(root); },
    reopenPage: (id, page) => dispatch({ action: 'novel_picture_page', id, page }, { root, db, runtime: {}, crypt }),
    async configure(protocol, location = '', auth = {}) {
    const entry = await hosted({ operation: 'save', protocol, address: address + location, ...auth });
    return (operation, args) => hosted({ operation, libraryId: entry.id, ...args });
  } };
}
test('recorded minimal OpenSearch returns matching titles and an empty feed for a different term', async t => {
  const responses = require('./fixtures/hosted-library/opensearch.json');
  const f = await fixture(t, ({ url }) => responses[decodeURIComponent(url.pathname + url.search)]);
  const api = await f.configure('opds', '/catalog.xml');
  assert.equal((await api('browse', { query: '手紙' })).items[0].title, '星の手紙');
  assert.deepEqual((await api('browse', { query: '該当なし' })).items, []);
});

function picture(url) {
  if (/\/pages\/[012]$/.test(url.pathname)) {
    const number = Number(url.pathname.split('/').pop());
    const zeroBased = url.pathname.startsWith('/opds/v1');
    return number === (zeroBased ? 0 : 1) ? a : number === (zeroBased ? 1 : 2) ? b : undefined;
  }
  if (url.pathname.includes('/file')) return comic;
}
for (const version of [1, 2]) test('OPDS ' + version + ' recorded catalog, search, page streaming and offline shelf', async t => {
  const auth = 'Basic ' + Buffer.from('reader:test').toString('base64');
  const f = await fixture(t, ({ url, headers }, res) => {
    if (headers.authorization !== auth) return res.writeHead(401).end();
    return recorded[decodeURIComponent(url.pathname + url.search)] || picture(url);
  });
  const feed = version === 1 ? '/opds/v1.2/catalog' : '/opds/v2/catalog';
  const api = await f.configure('opds', feed, { auth: 'basic', username: 'reader', secret: 'test' });
  assert.ok((await api('browse')).items.some(i => i.kind === 'folder'));
  let result = await api('browse', { query: version === 1 ? '星の本' : '星の旅' });
  if (version === 1) result = await api('browse', { ref: result.items.find(i => i.title === '星の本').ref });
  const item = result.items.find(i => i.title === '星の旅');
  assert.ok(item); assert.equal(JSON.stringify(item).includes('http'), false);
  const { id } = await api('read', { ref: item.ref });
  assert.equal((await f.call('novel_shelf')).books.length, 0);
  assert.equal((await f.call('novel_picture_page', { id })).count, 2);
  assert.deepEqual(f.requests.filter(r => /\/pages\/\d+$/.test(r.url.pathname)), []);
  assert.equal((await f.call('novel_picture_page', { id, page: 2 })).data, b.toString('base64'));
  assert.equal((await f.reopenPage(id, 1)).data, a.toString('base64'));
  await f.call('novel_progress_save', { id, page: 1, percent: 1 });
  const saved = await api('download', { ref: item.ref });
  assert.equal(saved.id, id);
  assert.equal((await f.call('novel_detail', { id })).progress.page, 1);
  assert.equal((await f.call('novel_shelf')).books[0].classification.kind, 'comic');
  assert.ok(fs.existsSync((await f.call('novel_detail', { id })).book.localPath));
  const count = f.requests.length;
  assert.equal((await f.call('novel_picture_page', { id, page: 1 })).data, a.toString('base64'));
  assert.equal(f.requests.length, count);
  await assert.rejects(f.call('novel_picture_page', { id, page: 3 }), /INVALID_COMIC_PAGE/);
});

test('Komga native API searches books and series, follows catalog pages and opens numbered images with a key', async t => {
  const key = randomBytes(16).toString('hex');
  const f = await fixture(t, ({ url, body, headers, method }, res) => {
    if (headers['x-api-key'] !== key) return res.writeHead(403).end();
    if (url.pathname.endsWith('/series/list') && method === 'POST') {
      return body.fullTextSearch ? recorded['search series'] : { ...recorded['POST series/list'], totalPages: 2 };
    }
    if (url.pathname.endsWith('/books/list') && method === 'POST') {
      if (body.condition?.seriesId?.value === 'series-one') return recorded['series books'];
      if (body.fullTextSearch === '星の旅') return { ...recorded['POST books/list'], totalPages: 2 };
    }
    return picture(url);
  });
  await assert.rejects(f.hosted({ operation: 'test', protocol: 'komga', address: f.address }), /HOSTED_AUTH/);
  const api = await f.configure('komga', '', { auth: 'key', secret: key });
  const series = await api('browse');
  assert.equal(series.items[0].title, '星の本');
  await api('browse', { ref: series.next });
  assert.ok(f.requests.some(req => req.url.searchParams.get('page') === '1'));
  const bySeries = await api('browse', { ref: series.items[0].ref });
  const byTitle = await api('browse', { query: '星の旅' });
  await api('browse', { ref: byTitle.next });
  assert.ok(f.requests.some(req => req.url.pathname.endsWith('/books/list') && req.url.searchParams.get('page') === '1' && req.body.fullTextSearch === '星の旅'));
  const book = byTitle.items.find(i => i.kind === 'book');
  assert.equal(book.title, bySeries.items[0].title);
  const { id } = await api('read', { ref: book.ref });
  assert.equal((await f.call('novel_picture_page', { id, page: 1 })).data, a.toString('base64'));
  assert.match(f.requests.at(-1).url.pathname, /\/books\/book-one\/pages\/1$/);
  const word = { id: 20, spellings: ['猫'], readings: ['ねこ'], definitions: ['cat'] };
  f.runtime.learning = () => ({ installed: () => true, tokenize: async () => [], request: async () => ({ entries: [word] }) });
  const sentence = '猫がいます。';
  const excerpt = await f.call('novel_excerpt_add', { id, text: sentence, page: 1 });
  assert.equal(excerpt.chapterTitle, 'p. 1');
  await f.call('novel_save_word', { id, sentence, word: '猫', offset: 0 });
  const words = require('../services/game-detail.cjs').studyWords(f.db, f.root).words;
  assert.equal(words.find(row => row.id === word.id).latest.bookId, id);
});

test('LANraragi bearer auth, grouped tankoubon results, server-sized pages and page-only archives', async t => {
  const key = randomBytes(12).toString('hex'), expected = 'Bearer ' + Buffer.from(key).toString('base64');
  const book = { arcid: 'a'.repeat(40), title: '文集', tags: 'artist:作者', extension: 'rar', pagecount: 2 };
  const tank = { arcid: 'TANK_1000000001', title: 'シリーズ' };
  const f = await fixture(t, ({ url, headers }, res) => {
    if (headers.authorization !== expected) return res.writeHead(401).end();
    if (url.pathname === '/library/api/search') {
      if (url.searchParams.get('filter') === '文集') return { data: [book], recordsFiltered: 1 };
      return { data: url.searchParams.get('start') === '0' ? [tank] : [book], recordsFiltered: 2 };
    }
    if (url.pathname === '/library/api/tankoubons/' + tank.arcid + '/full') {
      const page = url.searchParams.get('page');
      return { result: { full_data: page === '0' ? [book] : page === '1' ? [{ ...book, arcid: 'b'.repeat(40), title: '文集 2' }] : [] }, total: 2, filtered: 1 };
    }
    if (url.pathname.endsWith('/files')) return { job: 7, pages: ['./api/pages/cover', './api/pages/last'] };
    if (url.pathname.endsWith('/pages/cover')) return a;
    if (url.pathname.endsWith('/pages/last')) return b;
  });
  const api = await f.configure('lanraragi', '/library', { auth: 'key', secret: key });
  const root = await api('browse'), group = await api('browse', { ref: root.items[0].ref });
  assert.equal(group.items[0].title, '文集');
  assert.equal((await api('browse', { ref: group.next })).items[0].title, '文集 2');
  assert.equal((await api('browse', { ref: root.next })).items[0].title, '文集');
  const item = (await api('browse', { query: '文集' })).items[0];
  const { id } = await api('read', { ref: item.ref });
  assert.equal((await f.call('novel_picture_page', { id, page: 2 })).data, b.toString('base64'));
  await api('download', { ref: item.ref });
  assert.equal((await f.call('novel_shelf')).books[0].title, '文集');
  assert.equal((await f.call('novel_picture_page', { id, page: 1 })).data, a.toString('base64'));
});

test('signed page links discovered later require consent for their saved origin and reuse it after reopening', async t => {
  const f = await fixture(t, ({ url }) => {
    if (url.pathname === '/page/0') return a;
    return { metadata: { title: 'Catalog' }, publications: [{ metadata: { title: '絵本', identifier: 'picture' },
      links: [{ rel: 'http://vaemendis.net/opds-pse/stream', href: '/page/{pageNumber}?token=sample', count: 1 }] }] };
  });
  const connections = require('../services/remote-connections.cjs'), client = connections.client;
  t.mock.method(connections, 'client', config => {
    const net = client(config);
    return { ...net, request(href, options) {
      if (href.includes('token=') && !config.allowHttp) throw connections.error('INSECURE');
      return net.request(href, options);
    } };
  });
  const api = await f.configure('opds');
  const ref = (await api('browse')).items[0].ref, { id } = await api('read', { ref });
  const { libraryId } = await f.call('novel_picture_page', { id });
  assert.equal(libraryId, (await f.hosted({ operation: 'list' })).libraries[0].id);
  await assert.rejects(f.call('novel_picture_page', { id, page: 1 }), /HOSTED_INSECURE/);
  const { origin } = await api('httpOrigin');
  assert.equal(origin, f.address);
  await assert.rejects(api('allowHttp', { origin: 'http://other.invalid' }), /HOSTED_ADDRESS/);
  await api('allowHttp', { origin });
  assert.equal((await f.call('novel_picture_page', { id, page: 1 })).data, a.toString('base64'));
  assert.equal((await f.reopenPage(id, 1)).data, a.toString('base64'));
});

test('OPDS PDF uses the range reader and retains progress after a failed download and retry', async t => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj <</Type/Catalog>> endobj\n%%EOF');
  let unavailable = false;
  const f = await fixture(t, ({ url }, res) => {
    if (url.pathname === '/volume.pdf') return unavailable ? res.writeHead(503).end() : pdf;
    return { metadata: { title: 'Catalog' }, publications: [{ metadata: { title: '文集', author: { name: '作者' }, identifier: 'volume' },
      links: [{ rel: 'http://opds-spec.org/acquisition', type: 'application/pdf', href: '/volume.pdf' }] }] };
  });
  const online = require('../services/novel/online.cjs');
  const enrich = t.mock.method(online, 'schedule', () => {});
  const classify = t.mock.method(online, 'classify', () => {});
  const api = await f.configure('opds');
  const ref = (await api('browse')).items[0].ref, { id } = await api('read', { ref });
  assert.equal((await f.call('novel_detail', { id })).book.author, '作者');
  assert.equal((await f.call('novel_pdf', { id })).size, pdf.length);
  assert.equal((await f.call('novel_pdf', { id, begin: 0, end: 4 })).data, pdf.subarray(0, 4).toString('base64'));
  await f.call('novel_progress_save', { id, page: 1, percent: 1 });
  unavailable = true;
  await assert.rejects(api('download', { ref }), /HOSTED_RESPONSE/);
  assert.deepEqual((await f.call('novel_shelf')).books, []);
  unavailable = false;
  assert.equal((await api('download', { ref })).id, id);
  const book = (await f.call('novel_shelf')).books[0];
  assert.equal(book.title, '文集');
  assert.ok(enrich.mock.calls.every(c => !c.arguments[2].includes(id)));
  assert.ok(classify.mock.calls.every(c => !c.arguments[2].includes(id)));
  assert.equal((await f.call('novel_detail', { id })).progress.page, 1);
});

test('missing downloaded PDF can be acquired and read again under the same shelf and learning records', async t => {
  let bytes = Buffer.from('%PDF-1.4\n1 0 obj <</Type/Catalog>> endobj\n%%EOF');
  const f = await fixture(t, ({ url }) => url.pathname === '/volume.pdf' ? bytes : {
    metadata: { title: 'Library' }, publications: [{ metadata: { title: '文集', identifier: 'volume' },
      links: [{ rel: 'http://opds-spec.org/acquisition', type: 'application/pdf', href: '/volume.pdf' }] }]
  });
  const api = await f.configure('opds');
  const { ref } = (await api('browse')).items[0];
  const { id } = await api('download', { ref });
  const detail = () => f.call('novel_detail', { id });
  const fileRequests = () => f.requests.filter(r => r.url.pathname === '/volume.pdf').length;
  const first = (await detail()).book.localPath;
  await f.call('novel_progress_save', { id, page: 1, percent: 1 });
  const excerpt = await f.call('novel_excerpt_add', { id, page: 1, text: '猫がいます。' });
  assert.deepEqual(await api('download', { ref }), { id, saved: true });
  assert.equal(fileRequests(), 1, 'an available offline copy is reused');
  fs.renameSync(first, path.join(f.root, 'moved.pdf'));
  assert.deepEqual(await api('download', { ref }), { id, saved: true });
  assert.equal(fileRequests(), 2, 'adding the moved book again must fetch its file');
  const recovered = (await detail()).book.localPath;
  assert.deepEqual(fs.readFileSync(recovered), bytes);
  fs.unlinkSync(recovered);
  bytes = Buffer.from('%PDF-1.7\n1 0 obj <</Type/Catalog/Version/1.7>> endobj\n%%EOF');
  assert.equal((await api('read', { ref })).id, id);
  assert.equal(fileRequests(), 3, 'opening the missing PDF must recover the current file');
  const read = await f.call('novel_pdf', { id, begin: 0, end: bytes.length });
  assert.equal(read.data, bytes.toString('base64'));
  assert.equal((await detail()).progress.page, 1);
  assert.equal((await f.call('novel_excerpts', { id }))[0].id, excerpt.id);
  assert.deepEqual((await f.call('novel_shelf')).books.map(book => book.id), [id]);
});

test('missing downloaded comic still opens by page and can be saved offline again', async t => {
  const f = await fixture(t, ({ url }) => recorded[decodeURIComponent(url.pathname + url.search)] || picture(url));
  const api = await f.configure('opds', '/opds/v2/catalog');
  const ref = (await api('browse', { query: '星の旅' })).items.find(item => item.kind === 'book').ref;
  const { id } = await api('download', { ref });
  fs.unlinkSync((await f.call('novel_detail', { id })).book.localPath);
  const requests = f.requests.length;
  assert.deepEqual(await api('read', { ref }), { id, saved: false });
  assert.deepEqual((await f.call('novel_shelf')).books.map(book => book.id), [id]);
  assert.equal((await f.call('novel_picture_page', { id, page: 2 })).data, b.toString('base64'));
  assert.ok(f.requests.slice(requests).every(r => !r.url.pathname.endsWith('/file')), 'online reading only fetches pages');
  assert.deepEqual(await api('download', { ref }), { id, saved: true });
  const offline = f.requests.length;
  assert.equal((await f.call('novel_picture_page', { id, page: 1 })).data, a.toString('base64'));
  assert.equal(f.requests.length, offline);
});

for (const redirect of [false, true]) test('removing a connection during preview resolution rejects ' +
    (redirect ? 'a manifest redirect' : 'the resolved page stream'), async t => {
  let removeDuringManifest;
  const f = await fixture(t, async ({ url }, res) => {
    if (url.pathname.endsWith('/manifest') && removeDuringManifest) {
      await removeDuringManifest();
      if (redirect) return res.writeHead(302, { Location: '/revoked-manifest' }).end();
    }
    return recorded[decodeURIComponent(url.pathname + url.search)] || picture(url);
  });
  const api = await f.configure('opds', '/opds/v2/catalog', { auth: 'key', secret: randomBytes(16).toString('hex') });
  const ref = (await api('browse', { query: '星の旅' })).items.find(item => item.kind === 'book').ref;
  const { id } = await api('read', { ref });
  const { libraryId } = await f.call('novel_picture_page', { id });
  const reopened = { root: f.root, db: f.db, crypt: f.crypt, runtime: {} };
  const page = number => dispatch({ action: 'novel_picture_page', id, page: number }, reopened);
  removeDuringManifest = redirect ? () => api('remove') :
    () => dispatch({ action: 'novel_hosted_library', operation: 'remove', libraryId }, reopened);
  await assert.rejects(page(1), /HOSTED_LIBRARY/);
  await assert.rejects(page(2), /HOSTED_LIBRARY/);
  await assert.rejects(f.call('novel_picture_page', { id, page: 1 }), /HOSTED_LIBRARY/);
  const paths = f.requests.map(r => r.url.pathname);
  assert.ok(!paths.some(p => /\/pages\/\d+$/.test(p) || p === '/revoked-manifest'));
});

test('OPDS full entry, relative links, repeated downloads, foreign origins and invalid feeds', async t => {
  const epub = zip([{ name: 'book.opf', data: '<package><metadata><dc:title>星の手紙</dc:title></metadata><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>' },
    { name: 'a.xhtml', data: '<html><p>猫が空を見ます。</p></html>' }]);
  const doc = { metadata: { title: 'Library' }, links: [{ rel: 'next', href: '?page=2' }],
    publications: [{ metadata: { title: 'Entry', identifier: 'a' }, links: [{ rel: 'alternate', type: 'application/opds-publication+json', href: 'entry' }] }] };
  const f = await fixture(t, ({ url }, res) => {
    if (url.pathname === '/opds/root') return doc;
    if (url.pathname === '/opds/entry') return { metadata: { title: 'Entry', identifier: 'a' }, links: [
      { rel: 'http://opds-spec.org/acquisition', type: 'application/epub+zip', href: 'http://other.invalid/offsite' },
      { rel: 'http://opds-spec.org/acquisition', type: 'application/epub+zip', href: 'text' }] };
    if (url.pathname === '/opds/text') return epub;
    if (url.pathname === '/redirect') return res.writeHead(302, { Location: 'http://other.invalid:99/elsewhere' }).end();
    if (url.pathname === '/xml') return '<!DOCTYPE feed><feed/>';
    return '<html>not a catalog</html>';
  });
  const api = await f.configure('opds', '/opds/root'), root = await api('browse');
  await api('browse', { ref: root.next }); assert.ok(f.requests.at(-1).url.searchParams.has('page'));
  /* 书库自己没有搜索：把目录翻一遍，在本机按名字找 */
  assert.deepEqual((await api('browse', { query: 'not supported' })).items, []);
  assert.deepEqual((await api('browse', { query: 'entry' })).items.map(item => item.title), ['Entry']);
  const { id } = await api('read', { ref: root.items[0].ref });
  assert.deepEqual((await f.call('novel_chapter', { id, index: 0 })).paragraphs, ['猫が空を見ます。']);
  const added = await Promise.all([api('download', { ref: root.items[0].ref }), api('download', { ref: root.items[0].ref })]);
  assert.deepEqual(added.map(b => b.id), [id, id]);
  assert.equal(fs.readdirSync(path.join(f.root, 'data', 'novel-downloads')).length, 1);
  await assert.rejects(api('read', { ref: 'http://other.invalid' }), /HOSTED_EXPIRED/);
  for (const [route, reason] of [['/redirect', /HOSTED_ORIGIN/], ['/xml', /HOSTED_RESPONSE/], ['/html', /HOSTED_RESPONSE/]]) {
    await assert.rejects(f.hosted({ operation: 'test', protocol: 'opds', address: f.address + route }), reason);
  }
  const shared = require('../services/remote-connections.cjs');
  const game = shared.save(f.root, { protocol: 'http-index', address: f.address }, f.crypt);
  assert.equal((await f.hosted({ operation: 'list' })).libraries.length, 1);
  await assert.rejects(f.hosted({ operation: 'remove', libraryId: game.id }), /HOSTED_LIBRARY/);
  assert.equal(shared.list(f.root, shared.games)[0].id, game.id);
  await assert.rejects(f.hosted({ operation: 'save', protocol: 'webdav', address: f.address }), /HOSTED_LIBRARY/);
});

test('applying a backup drops live page credentials and catalog links while a failed restore preserves the session', async t => {
  const f = await fixture(t, ({ url }) => recorded[decodeURIComponent(url.pathname + url.search)] || picture(url));
  const previous = process.env.MEGULIT_ROOT;
  process.env.MEGULIT_ROOT = f.root;
  let bridge;
  try { bridge = require('../services/bridge.cjs').dispatch; }
  finally {
    if (previous === undefined) delete process.env.MEGULIT_ROOT;
    else process.env.MEGULIT_ROOT = previous;
  }
  const api = await f.configure('opds', '/opds/v2/catalog');
  const ref = (await api('browse', { query: '星の旅' })).items.find(i => i.kind === 'book').ref;
  const { id } = await api('read', { ref });
  const firstPage = () => f.call('novel_picture_page', { id, page: 1 });
  assert.equal((await firstPage()).data, a.toString('base64'));
  const archive = path.join(f.root, 'shelf.megulitbak');
  await bridge({ action: 'backup_export', path: archive }, f.runtime);
  const preview = await bridge({ action: 'backup_preview', path: archive }, f.runtime);
  await assert.rejects(bridge({ action: 'backup_apply', id: 'missing' }, f.runtime), /INVALID_BACKUP/);
  assert.equal((await firstPage()).data, a.toString('base64'));
  f.closeStore();
  const restored = await bridge({ action: 'backup_apply', id: preview.id }, f.runtime);
  f.reopenStore();
  assert.equal((await f.call('novel_picture_page', { id })).count, 2);
  const requests = f.requests.length;
  await assert.rejects(firstPage(), /HOSTED_EXPIRED/);
  assert.equal(f.requests.length, requests, 'a stale stream never contacts the previous server');
  // Reinstall the same test profile to distinguish an expired catalog ref from a missing connection.
  fs.cpSync(path.join(restored.rollback, 'remote-connections'), path.join(f.root, 'data', 'remote-connections'), { recursive: true });
  await assert.rejects(api('read', { ref }), /HOSTED_EXPIRED/);
  assert.ok((await api('browse')).items.length);
});
