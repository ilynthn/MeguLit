// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { Readable } = require('node:stream');
const { endpoints } = require('../relay-config.cjs');

const api = 'https://api.bgm.tv/v0';
const relay = '/api/novel/bangumi';
const userAgent = 'ilynthn/MeguLit (https://github.com/ilynthn/MeguLit)';

function backupPath(url, init, relaySearch) {
  if (url.origin === 'https://api.bgm.tv') {
    const subject = /^\/v0\/subjects\/([1-9]\d{0,9})(\/subjects)?$/.exec(url.pathname);
    if (subject) return `${relay}/subjects/${subject[1]}${subject[2] || ''}`;
    if (relaySearch && url.pathname === '/v0/search/subjects') {
      const { keyword, sort } = JSON.parse(init.body);
      const params = new URLSearchParams({ q: keyword, sort, limit: url.searchParams.get('limit') || '12',
        offset: url.searchParams.get('offset') || '0' });
      return `${relay}/search?${params}`;
    }
  }
  if (url.origin === 'https://lain.bgm.tv' && /^\/pic\/cover\/[a-z0-9/_-]+\.(?:jpe?g|png|webp|gif)$/i.test(url.pathname)) {
    return `${relay}/cover?${new URLSearchParams({ path: url.pathname })}`;
  }
  return '';
}

/* patience：后台取的大列表慢一点也没关系，把每次等的时间放长几倍；timeout：每次等多久写死 */
async function routedFetch(root, fetcher, input, init = {}, { relaySearch = false, direct = false, timeout = 0, patience = 1 } = {}) {
  const url = new URL(input);
  // Resolve lazily because the source imports the novel metadata service.
  const bookSite = require('./source/book-site.cjs');
  const proxies = bookSite.connectionRoutes(bookSite.readConfig(root), url.origin);
  const headers = { ...init.headers, 'User-Agent': userAgent };
  const signal = ms => AbortSignal.any([AbortSignal.timeout(ms), ...(init.signal ? [init.signal] : [])]);
  let failure;
  async function attempt(load, terminal = false) {
    if (init.signal?.aborted) throw init.signal.reason;
    try {
      const result = await load();
      if (result.ok || terminal && [301, 302, 303, 307, 308, 404].includes(result.status)) return result;
      await result.body?.cancel().catch(() => {});
      failure = Error('NOVEL_BANGUMI_HTTP_' + result.status);
    } catch (error) { failure = error; }
  }
  for (const proxy of proxies) {
    const result = await attempt(async () => {
      if (!proxy) return fetcher(url.href, { ...init, headers, signal: signal(timeout || 3500 * patience) });
      const response = await bookSite.requestStream(url.href, proxy, { body: init.body, headers, timeout: timeout || 4500 * patience, signal: init.signal });
      const noBody = [204, 205, 304].includes(response.statusCode);
      if (noBody) response.resume();
      return new Response(noBody ? null : Readable.toWeb(response), { status: response.statusCode, headers: response.headers });
    }, true);
    if (result) return result;
  }
  const route = direct ? '' : backupPath(url, init, relaySearch);
  for (const address of route ? endpoints(root, route) : []) {
    const result = await attempt(() => fetcher(address, { headers: { 'User-Agent': userAgent }, signal: signal(4500), redirect: 'error' }));
    if (result) return result;
  }
  throw failure || Error('NOVEL_BANGUMI_OFFLINE');
}

/* type：1 书籍，2 动画（services/video/anime.cjs） */
function searchOptions(keyword, sort = 'match', limit = 12, offset = 0, type = 1) {
  return [api + '/search/subjects?' + new URLSearchParams({ limit, offset }), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ keyword, sort, filter: { type: [type].flat(), nsfw: false } })
  }];
}

module.exports = { api, routedFetch, searchOptions };
