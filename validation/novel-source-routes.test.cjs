// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const test = require('node:test');
const { dispatch } = require('../services/novel/index.cjs');

test('自定义书源的直连、代理及备用地址与目录回退', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-source-routes-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const requests = [];
  const call = (action, fields) => dispatch({action,...fields},{root});
  let primaryWorksWithProxy = false;
  let backupWorks = true;
  let relayWorks = false;
  let validating = false;
  const relayHost = 'relay.example';
  const previousRelay = process.env.MEGULIT_RELAY_BASE;
  process.env.MEGULIT_RELAY_BASE = 'https://' + relayHost;
  t.after(() => {
    if (previousRelay === undefined) delete process.env.MEGULIT_RELAY_BASE;
    else process.env.MEGULIT_RELAY_BASE = previousRelay;
  });
  t.mock.method(globalThis, 'fetch', async href => {
    const url = new URL(href);
    requests.push({hostname: url.hostname, proxy: ''});
    if (url.hostname === relayHost && url.pathname === '/api/novel/bangumi/search' && relayWorks) {
      return Response.json({total: 1, data: [{id: 123, name: 'ライトノベル', type: 1}]});
    }
    return new Response(null, {status: 503});
  });
  t.mock.method(https,'request',(href,options,callback) => {
    const request = new EventEmitter();
    request.end = () => {
      const { hostname } = new URL(href);
      const proxy = options.agent.options.proxyEnv?.HTTPS_PROXY || '';
      requests.push({hostname,proxy});
      const mirrorWorks = hostname === 'mirror.example.org' && backupWorks;
      const primaryWorks = hostname === 'books.example.org' && proxy && primaryWorksWithProxy;
      let data = validating || mirrorWorks || primaryWorks ? {success:true,books:[{id:1,href:'/book/1',title:'日本語',language:'japanese'}]} : null;
      if (hostname === 'openlibrary.org') data = {numFound:1,docs:[{key:'/works/OL123W',title:'日本語',language:['jpn']}]};
      const response = Readable.from([Buffer.from(data ? JSON.stringify(data) : '<html>Browser validation</html>')]);
      response.statusCode = hostname === 'api.bgm.tv' ? 503 : 200;
      response.headers = {'content-type': data ? 'application/json' : 'text/html'};
      callback(response);
    };
    return request;
  });
  const proxy = 'http://127.0.0.1:8080';
  const save = async connection => {
    validating = true;
    try {
      return await call('novel_source_config',{operation:'save',origin:'https://books.example.org',
        alternate:'https://mirror.example.org',proxy,connection});
    } finally { validating = false; }
  };
  const browse = source => call('novel_discover',{source});
  await save('direct');
  const direct = await browse('book-site');
  assert.equal(direct.host,'https://mirror.example.org');
  assert.equal(direct.connection,'direct');
  assert(requests.every(request => !request.proxy));
  await save('proxy');
  requests.length = 0;
  primaryWorksWithProxy = true;
  assert.equal((await browse('book-site')).host,'https://books.example.org');
  assert(requests.every(request => request.proxy === proxy));
  await save('auto');
  primaryWorksWithProxy = false;
  backupWorks = false;
  const catalogRequests = () => requests.filter(({hostname}) => ['api.bgm.tv', relayHost, 'openlibrary.org'].includes(hostname));
  const bangumiRoutes = [
    {hostname: 'api.bgm.tv', proxy: ''},
    {hostname: 'api.bgm.tv', proxy},
    {hostname: relayHost, proxy: ''},
  ];
  requests.length = 0;
  relayWorks = true;
  const bangumi = await browse('auto');
  assert.equal(bangumi.provider, 'bangumi');
  assert.equal(bangumi.catalog, true);
  assert.equal(bangumi.books[0].title, 'ライトノベル');
  assert.deepEqual(catalogRequests(), bangumiRoutes);

  requests.length = 0;
  relayWorks = false;
  const fallback = await browse('auto');
  assert.equal(fallback.provider,'openlibrary');
  assert.equal(fallback.catalog,true);
  assert.equal(fallback.books[0].title,'日本語');
  assert.deepEqual(catalogRequests(), [...bangumiRoutes, {hostname: 'openlibrary.org', proxy: ''}]);
  assert.equal((await browse('openlibrary')).books[0].title, '日本語');
  assert.equal((await browse('book-site')).error,'BOOK_SITE_UNSUPPORTED_CATALOG');
});
