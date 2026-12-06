// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const https = require('node:https');
const { Readable } = require('node:stream');
const { EventEmitter } = require('node:events');
const { dispatch } = require('../services/novel/index.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-catalog-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = path.join(root, 'data', 'config');
  fs.mkdirSync(directory, { recursive: true });
  const config = path.join(directory, 'novel-discover.json');
  fs.writeFileSync(config, JSON.stringify({ origin: 'https://syosetu.com', proxy: '' }));
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const id = '0'.repeat(16);
  fs.writeFileSync(path.join(directory, 'novel-websites.json'), JSON.stringify([{ id, name: 'narou', url: 'https://syosetu.com/', mode: 'system' }]));
  t.mock.method(https, 'request', (url, _, callback) => {
    const req = new EventEmitter();
    req.end = () => {
      const capable = new URL(url).hostname === 'catalog.example.org';
      const gated = new URL(url).hostname === 'verified.example.org';
      const response = Readable.from([Buffer.from(capable ? '{"success":true,"books":[]}' : '<html>Home</html>')]);
      response.headers = { 'content-type': capable ? 'application/json' : 'text/html' };
      response.statusCode = gated ? 403 : 200;
      if (gated) response.headers['cf-mitigated'] = 'challenge';
      callback(response);
    };
    return req;
  });
  const fetcher = { async get(href) {
    const url = new URL(href);
    assert.equal(url.origin + url.pathname, 'https://api.syosetu.com/novelapi/api/');
    const page = url.searchParams.get('st');
    return { body: JSON.stringify([{}, { ncode: 'N1234AB', title: page ? '次の作品 ' + page : url.searchParams.get('word') || '人気作品', writer: '作者' }]) };
  } };
  const call = (action, fields = {}) => dispatch({ action, ...fields }, { root, web: { fetcher } });
  return { call, config, id, root };
}

test('旧版小说家吧主站配置在自定义图书源中列出作品并按书名搜索', async t => {
  const { call } = fixture(t);
  for (const source of ['book-site', 'auto']) {
    const list = await call('novel_discover', { source });
    assert.equal(list.books[0]?.title, '人気作品', list.error);
    const found = await call('novel_search', { source, query: '旅の空' });
    assert.deepEqual([found.provider, found.books[0]?.id, found.books[0]?.title], ['syosetu', 'n1234ab', '旅の空']);
  }
});

test('网页登录列表里的小说家吧也使用内置目录，恢复内置书源开关、分页和作品号', async t => {
  const { call, id } = fixture(t);
  const browse = () => call('novel_website_sources', { operation: 'browse', id, page: 2 });
  const list = await browse();
  assert.deepEqual([list.provider, list.books[0]?.id, list.books[0]?.title], ['syosetu', 'n1234ab', '次の作品 21']);
  await call('novel_web_config', { operation: 'save', enabled: { syosetu: false } });
  assert.equal((await browse()).error, 'WEBNOVEL_SOURCE_DISABLED');
});

test('受保护的自定义图书源使用隔离的浏览器会话，完成验证后原查询可以列出书目', async t => {
  const { call, root } = fixture(t);
  const origin = 'https://verified.example.org';
  const saved = await call('novel_source_config', { operation: 'save', origin });
  assert.deepEqual(saved.pendingVerification, [origin]);
  const edgeDir = path.join(root, 'Microsoft/Edge/Application');
  fs.mkdirSync(edgeDir, { recursive: true });
  fs.writeFileSync(path.join(edgeDir, 'msedge.exe'), '');
  const previous = process.env.ProgramFiles;
  process.env.ProgramFiles = root;
  t.after(() => { if (previous === undefined) delete process.env.ProgramFiles; else process.env.ProgramFiles = previous; });
  let verified = false;
  t.mock.method(require('../services/novel/source/website-catalog.cjs'), 'handle', async (options, request) => {
    assert.equal(options.url, origin + '/');
    if (request.operation === 'authenticate') { verified = true; return { authStatus: 'ready' }; }
    assert.equal(request.query, '空');
    return verified ? { books: [{ title: '空の旅' }], adapter: 'opds' } : { books: [], auth: 'verify', error: 'NOVEL_WEBSITE_CATALOG_UNAVAILABLE' };
  });
  const search = () => call('novel_search', { source: 'auto', query: '空' });
  const challenge = await search();
  assert.equal(challenge.auth, 'verify');
  await call('novel_website_sources', { id: challenge.website.id, operation: 'authenticate' });
  assert.equal((await search()).books[0]?.title, '空の旅');
});

test('新增书源保存时拒绝普通网页及伪装的内置域名，保留之前的配置，接受空的兼容目录', async t => {
  const { call, config } = fixture(t);
  const before = fs.readFileSync(config, 'utf8');
  const save = fields => call('novel_source_config', { operation: 'save', ...fields });
  await assert.rejects(save({ origin: 'https://syosetu.com.example.org' }), /BOOK_SITE_UNSUPPORTED_CATALOG/);
  await assert.rejects(save({ origin: 'https://syosetu.com', alternate: 'https://plain.example.org' }), /BOOK_SITE_UNSUPPORTED_CATALOG/);
  assert.equal(fs.readFileSync(config, 'utf8'), before);
  assert.equal((await save({ origin: 'https://catalog.example.org' })).origin, 'https://catalog.example.org');
});
