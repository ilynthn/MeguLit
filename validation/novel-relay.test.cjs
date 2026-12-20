// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
const { SITE } = require('../services/novel/webnovel/syosetu.cjs');

const api = 'https://api.syosetu.com/novelapi/api/?out=json';
const toc = 'https://ncode.syosetu.com/n1234ab/';
const chapter = toc + '2/';
const route = url => 'https://api.megulit.com/novel/fetch?url=' + encodeURIComponent(url);
test('relay 只放行搜索白名单、目录和章节，规范化键和三档有效期', async () => {
  const { target } = await import('../relay/src/novel-fetch.js');
  for (const url of [toc + '../', toc + '7/extra', toc + '?p=0', toc + '#a', toc + '%2F', toc.replace('https:', 'http:'),
    'https://ncode.syosetu.com@invalid.test/n1234ab/', 'https://www.linovelib.invalid/novel/1/', api + '&out=json',
    api + '&lim=21', api + '&st=2', api + '&of=bad', api + '&order=bad', api + '&callback=a', api + '&word=%00',
    api + '&ncode=n1234ab&word=bad', api.replace('json', 'yaml')]) assert.equal(target(url), null, url);
  assert.equal(target(toc + '?p=3').ttl, 3600);
  assert.equal(target(chapter).ttl, 604800);
  const ranked = target(api + '&lim=20&order=weeklypoint&of=t-n-w-s-ga-nt-e');
  assert.equal(ranked.ttl, 600);
  assert.deepEqual(ranked, target(api + '&of=t-n-w-s-ga-nt-e&order=weeklypoint'));
});

test('全站令牌跨实例持久化，只存回源时间', async t => {
  const { NovelGate } = await import('../relay/src/novel-fetch.js');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sql = { exec: (query, ...args) => ({ rowsWritten: db.prepare(query).run(...args).changes }) };
  const gate = () => new NovelGate({ storage: { sql } }).fetch();
  let now = 1000;
  t.mock.method(Date, 'now', () => now);
  assert.equal((await gate()).status, 204);
  now += 999;
  assert.equal((await gate()).status, 503);
  now++;
  assert.equal((await gate()).status, 204);
  assert.deepEqual({ ...db.prepare('SELECT * FROM gate').get() }, { id: 1, next_ms: 3000 });
});

test('Worker 限流、缓存、固定请求头和响应限制，拒绝重定向、超长响应和错误类型', async t => {
  const { handle } = await import('../relay/src/worker.js');
  const cache = new Map();
  global.caches = { default: {
    match: async key => cache.get(key)?.clone(), put: async (key, value) => cache.set(key, value),
  } };
  t.after(() => { delete global.caches; });
  let permitted = true, ready = true, upstream;
  const keys = [], requests = [];
  const env = {
    RL_NOVEL: { limit: async ({ key }) => { keys.push(key); return { success: permitted }; } },
    NOVEL_GATE: { idFromName: name => name, get: () => ({ fetch: async () => new Response(null, { status: ready ? 204 : 503 }) }) },
  };
  t.mock.method(global, 'fetch', async (url, init) => { requests.push({ url, init }); return upstream; });
  const call = (url, method = 'GET') => handle(new Request(route(url), { method, headers: {
    Cookie: 'private', Authorization: 'private', 'CF-Connecting-IP': '192.0.2.1',
  } }), env);
  assert.equal((await call('https://example.com/')).status, 403);
  assert.equal((await call(chapter, 'POST')).status, 405);
  upstream = new Response('body', { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'private' } });
  const first = await call(chapter);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('set-cookie'), null);
  assert.match(first.headers.get('cache-control'), /604800/);
  assert.equal(await first.text(), 'body');
  assert.equal(requests[0].init.redirect, 'manual');
  assert.deepEqual(requests[0].init.headers, { 'User-Agent': 'MeguLit relay (+https://megulit.com)', Cookie: 'over18=yes' });
  assert.ok(!keys[0].includes('192.0.2.1'));
  assert.ok(![...cache.keys()][0].includes('n1234'));
  ready = false;
  assert.equal(await (await call(chapter)).text(), 'body');
  assert.equal((await call(toc)).status, 503);
  permitted = false;
  assert.equal((await call(chapter)).status, 429);
  assert.equal((await call(chapter)).headers.get('x-megulit-upstream'), null);
  assert.equal(requests.length, 1);
  permitted = ready = true;
  for (const [status, type, body, expected] of [[302, 'text/html', 'redirect', 302], [429, 'text/html', 'slow', 429],
    [200, 'image/png', 'bad', 502], [200, 'text/html', new Uint8Array(2097153), 502]]) {
    upstream = new Response(body, { status, headers: { 'Content-Type': type, Location: 'https://example.com/' } });
    const result = await call(toc);
    assert.equal(result.status, expected);
    assert.equal(result.headers.get('x-megulit-upstream'), status === 200 ? null : String(status), '原站的状态码带标记，中转自己的失败不带');
    assert.equal(result.headers.get('location'), null);
    assert.equal(await result.text(), '');
  }
  upstream = Response.json([{}]);
  assert.equal((await call(api)).status, 200);
});

test('中转在直连失败后启用，国内优先，代理优先级保持，限速和挑战页不换线路', async () => {
  const calls = [];
  const get = (china, status, proxy = '') => createFetcher({ china, proxy, transport: async (url, init) => {
    calls.push(init.proxy || url);
    if (url === route(toc)) {
      assert.equal(init.headers, undefined);
      return { status, body: status === 200 ? 'ok' : '', headers: status === 200 ? {} : { 'x-megulit-upstream': String(status) } };
    }
    throw Error('network');
  } }).get(toc, { site: SITE, headers: { Cookie: 'private' } });
  assert.equal((await get(false, 200)).route, 'relay');
  assert.deepEqual(calls.splice(0), [toc, route(toc)]);
  await get(true, 200);
  assert.deepEqual(calls.splice(0), [route(toc)]);
  await assert.rejects(get(true, 429, 'http://proxy.test'), /WEBNOVEL_RATE_LIMIT/);
  assert.deepEqual(calls, ['http://proxy.test', route(toc)]);
});

test('中转自己的 404、429、503 算这条线路不通，国内用户改走直连', async () => {
  for (const status of [404, 429, 503]) {
    const calls = [];
    const result = await createFetcher({ china: true, transport: async url => {
      calls.push(url);
      /* 中转没部署（404）、每 IP 每分钟限 30 次（429）、全站回源间隔（503）：都不带原站标记 */
      if (url === route(toc)) return { status, body: '', headers: {} };
      return { status: 200, body: 'ok', headers: {} };
    } }).get(toc, { site: SITE });
    assert.equal(result.route, 'direct', String(status));
    assert.equal(result.body, 'ok');
    assert.deepEqual(calls, [route(toc), toc]);
  }
  /* 原站原样转回来的 404 仍然是作品不存在，不再换线路 */
  await assert.rejects(createFetcher({ china: true, transport: async url => url === route(toc)
    ? { status: 404, body: '', headers: { 'x-megulit-upstream': '404' } } : { status: 200, body: 'ok', headers: {} } }).get(toc, { site: SITE }), /WEBNOVEL_NOT_FOUND/);
});
