// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 两处边上的情况（2026-12-31 复审）：
   1. 一个外网名字顺带登记了一个内网地址：粘贴的链接不能因此被当成局域网链接，跳转照样不许进内网（services/video/link.cjs）。
   2. 直播清单每次刷新都换一批很长的新地址：一张票登记的地址总字数有上限，不攒几百 MB（services/video/gateway.cjs）。 */
const test = require('node:test'), assert = require('node:assert/strict');
const http = require('node:http'), dns = require('node:dns/promises');
const { Readable } = require('node:stream');
const { start } = require('./helpers/bad-http-server.cjs');

test('一个外网名字带着一个内网地址：跳转进内网照样不跟，只连外网那个地址', async t => {
  const bad = await start(), { port } = new URL(bad.url), asked = [], request = http.request;
  t.after(() => bad.close());
  /* 名字都解析成下面这几条；真正的连接一律送到本机的坏服务器上，记下要连的是谁 */
  const records = { 'pub.test': [{ address: '203.0.113.9', family: 4 }], 'mix.test': [{ address: '203.0.113.9', family: 4 }, { address: '10.0.0.5', family: 4 }] };
  t.mock.method(dns, 'lookup', async host => records[host] || Promise.reject(Object.assign(Error('not found'), { code: 'ENOTFOUND' })));
  t.mock.method(http, 'request', (url, options, done) => { asked.push({ host: url.hostname, address: null, options }); const one = asked.at(-1);
    return request(url, { ...options, lookup: (name, o, back) => options.lookup(name, o, (error, address, family) => { one.address = Array.isArray(address) ? address.map(a => a.address) : address; o.all ? back(null, [{ address: '127.0.0.1', family: 4 }]) : back(null, '127.0.0.1', 4); }) }, done); });
  const link = require('../services/video/link.cjs');
  for (const host of ['pub.test', 'mix.test']) {
    asked.length = 0;
    const href = `http://${host}:${port}/redirect/private?to=metadata`;
    await assert.rejects(link.client(href).stream(href, { signal: AbortSignal.timeout(5000) }), /VIDEO_LINK_REFUSED/, host);
    assert.deepEqual(asked.map(one => one.host), [host], host + '：内网那一头一次都没连');
    assert.ok([].concat(asked[0].address).every(address => address === '203.0.113.9'), host + '：只交给连接外网那个地址，' + asked[0].address);
  }
});

test('直播清单每次换一批很长的新地址：一张票的地址总字数到上限就停，内存不跟着涨', async t => {
  const { Gateway } = require('../services/video/gateway.cjs'), gateway = await new Gateway().start();
  t.after(() => gateway.stop());
  let n = 0;
  const client = { address: 'http://far.test/', resolve: (href, base) => new URL(href, base).href, refused: () => 'VIDEO_LINK_REFUSED', stream: async href => {
    const lines = ['#EXTM3U', '#EXT-X-TARGETDURATION:2'];
    for (let k = 0; k < 500; k++) lines.push('#EXTINF:2,', 'seg-' + n++ + '-' + 'x'.repeat(7900) + '.ts');
    return { status: 200, headers: new Headers({ 'content-type': 'application/vnd.apple.mpegurl' }), url: href, body: Readable.from([Buffer.from(lines.join('\n'))]) };
  } };
  const { url, ticket } = gateway.open({ kind: 'hls', type: 'application/vnd.apple.mpegurl', client, href: 'http://far.test/live.m3u8' });
  let refreshes = 0;
  for (; refreshes < 100; refreshes++) {
    const status = await new Promise((resolve, reject) => http.get(url, { headers: { host: gateway.host } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); }).on('error', reject));
    if (status !== 200) break;
  }
  assert.equal(gateway.problem(ticket), 'VIDEO_STREAM_SIZE');
  assert.ok(refreshes <= 10, '刷新了 ' + refreshes + ' 次才停');
  const kept = gateway.tickets.get(ticket).parts.reduce((sum, part) => sum + part.href.length, 0);
  assert.ok(kept <= 20 * 1024 * 1024, '一张票留着 ' + Math.round(kept / 1048576) + ' MB 的地址');
});
