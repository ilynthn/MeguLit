// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const test = require('node:test');
const { dispatch } = require('../services/novel/index.cjs');
const { GameReviews } = require('../services/game-reviews.cjs');
const { openStore } = require('../services/store.cjs');
const { importFiles, setOnlineInfo } = require('../services/novel/library.cjs');
const { zip } = require('./helpers/engine-fixtures.cjs');

const relay = 'https://relay.example';
const image = 'https://lain.bgm.tv/pic/cover/l/7a/4e/2229.jpg';
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(512)]);
const title = '海辺の図書館';
const subject = { id: 2229, name: title, name_cn: '海边的图书馆', summary: '書籍の紹介', nsfw: false, type: 1,
  images: { common: image }, infobox: [{ key: '作者', value: '高橋' }] };

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-bangumi-network-'));
  const db = openStore(root);
  const previous = process.env.MEGULIT_RELAY_BASE;
  process.env.MEGULIT_RELAY_BASE = relay;
  t.after(() => {
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.MEGULIT_RELAY_BASE;
    else process.env.MEGULIT_RELAY_BASE = previous;
  });
  return { root, db };
}

test('发现页直连失败后中转搜索和取封面，详情重试后继续使用本地书目和封面', async t => {
  const { root, db } = fixture(t);
  const visits = [];
  let online = true;
  t.mock.method(https, 'request', () => { throw Error('direct route unavailable'); });
  const fetcher = t.mock.method(globalThis, 'fetch', async (href, options) => {
    const url = new URL(href);
    visits.push(url.href);
    assert.match(options.headers['User-Agent'], /MeguLit/);
    if (!online || url.origin !== relay) throw Error('fetch failed');
    if (url.pathname.endsWith('/search')) {
      assert.equal(url.searchParams.get('q'), title);
      return Response.json({ total: 1, data: [subject] });
    }
    if (url.pathname.endsWith('/subjects/2229')) return Response.json(subject);
    assert.equal(url.searchParams.get('path'), new URL(image).pathname);
    return new Response(png, { headers: { 'Content-Type': 'image/png' } });
  });
  const reviews = new GameReviews(root, fetcher);
  t.after(() => reviews.stop());
  const runtime = { reviews: () => reviews };
  const call = (action, values = {}) => dispatch({ action, ...values }, { root, db, runtime });
  const list = await call('novel_search', { source: 'bangumi', query: title, order: 'match' });
  assert.equal(list.books[0]?.title, title, 'the discovery page shows the relay result after direct access fails');
  assert.match((await call('novel_source_cover', { source: 'bangumi', url: image })).data, /^data:image\/png;base64,/);

  const epub = path.join(root, 'book.epub');
  fs.writeFileSync(epub, zip({
    'META-INF/container.xml': '<container><rootfile full-path="book.opf"/></container>',
    'book.opf': `<package><metadata><dc:title>${title}</dc:title><dc:creator>高橋</dc:creator></metadata><manifest><item id="p" href="p.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="p"/></spine></package>`,
    'p.xhtml': '<html><body><p>静かな海を眺めた。</p></body></html>'
  }));
  const { imported: [{ id }] } = await importFiles(root, db, [epub]);
  assert.deepEqual(await call('novel_online_bangumi_retry', { id }), { matched: true });
  assert(visits.some(href => href.startsWith(relay + '/api/novel/bangumi/subjects/2229')));
  online = false;
  const count = visits.length;
  const cached = (await call('novel_detail', { id, onlineOnly: true })).book;
  assert.equal(cached.online.summary, subject.summary);
  assert.match(cached.cover, /^data:image\/png;base64,/);
  assert.equal(visits.length, count, 'cached details stay available offline');
});

test('详情短评使用已配置代理，连接失败时只报短评错误并可重试', async t => {
  const { root, db } = fixture(t);
  const id = 'novel-0000000000002229';
  db.prepare("INSERT INTO novels(id,source,title,status,added_at) VALUES (?,'local',?,'active',1)").run(id, title);
  setOnlineInfo(db, root, id, { subjectId: 2229, title, summary: subject.summary });
  const requests = [];
  let healthy = false;
  t.mock.method(https, 'request', (href, options, respond) => {
    requests.push([new URL(href).hostname, options.agent.options.proxyEnv?.HTTPS_PROXY]);
    const request = new EventEmitter();
    request.end = () => {
      const response = Readable.from([Buffer.from(JSON.stringify({ total: 1, data: [{ id: 3, comment: '面白かった' }] }))]);
      response.statusCode = healthy ? 200 : 502;
      response.headers = { 'content-type': 'application/json' };
      respond(response);
    };
    return request;
  });
  const runtime = { reviews: () => reviews };
  const reviews = new GameReviews(root, () => { throw Error('unexpected unproxied request'); });
  t.after(() => reviews.stop());
  const call = (action, options = {}) => dispatch({ action, ...options }, { root, db, runtime });
  const proxy = 'http://127.0.0.1:8888';
  await call('novel_source_config', { operation: 'save', origin: '', proxy, connection: 'proxy' });
  await assert.rejects(call('novel_online_reviews', { id }), /NOVEL_BANGUMI_HTTP_502/);
  assert.equal((await call('novel_detail', { id, onlineOnly: true })).book.online.summary, subject.summary);
  healthy = true;
  assert.equal((await call('novel_online_reviews', { id })).items[0].text, '面白かった');
  assert.deepEqual(requests, [['next.bgm.tv', proxy], ['next.bgm.tv', proxy]]);
});

test('中转固定上游、过滤非图书条目，并复用成功响应的缓存', async () => {
  const { novelBangumiGet } = await import('../relay/src/novel-bangumi.js');
  const cache = new Map();
  const storage = { match: async key => cache.get(key.url)?.clone(), put: async (key, value) => cache.set(key.url, value) };
  const fail = (error, status) => Response.json({ error }, { status });
  let visits = 0;
  const fetcher = async (url, init) => {
    visits++;
    assert.equal(url, 'https://api.bgm.tv/v0/search/subjects?limit=12&offset=0');
    assert.equal(init.redirect, 'manual', 'Workers 不认 error，跳转也不跟');
    assert.deepEqual(JSON.parse(init.body).filter, { type: [1], nsfw: false });
    return Response.json({ total: 3, data: [subject, { ...subject, id: 2, type: 2 }, { ...subject, id: 3, nsfw: true }] });
  };
  const get = route => novelBangumiGet(new URL(relay + '/api/novel/bangumi/' + route), { fail }, fetcher, storage);
  assert.equal((await get('cover?path=' + encodeURIComponent('https://example.org/cover.png'))).status, 400);
  assert.equal((await get('search?q=book&limit=999')).status, 400);
  assert.deepEqual((await (await get('search?q=book')).json()).data.map(book => book.id), [2229]);
  assert.deepEqual((await (await get('search?q=book&offset=0')).json()).data.map(book => book.id), [2229]);
  assert.equal(visits, 1);
});
