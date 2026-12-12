// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const hosts = new Map([
  ...['syosetu.com', 'www.syosetu.com', 'ncode.syosetu.com', 'api.syosetu.com'].map(host => [host, 'syosetu']),
  ...['bgm.tv', 'bangumi.tv', 'chii.in'].map(host => [host, 'bangumi']),
  ['openlibrary.org', 'openlibrary'], ['www.openlibrary.org', 'openlibrary'],
]);

function providerFor(value) {
  if (!value) return '';
  const url = new URL(value);
  return url.protocol === 'https:' && !url.port && !url.username && !url.password ? hosts.get(url.hostname) || '' : '';
}

async function discover(provider, request, ctx) {
  if (provider !== 'syosetu') return require('./catalogs.cjs').discover(provider, request, ctx);
  const page = Math.max(1, Math.trunc(Number(request.page) || 1));
  const result = await require('../search-all.cjs').webSearch({ source: provider, keyword: request.query, page, order: request.order, ranking: request.ranking }, ctx);
  return { provider, catalog: true, page, more: Boolean(result.more), books: result.items, proxiedCovers: true,
    ...(result.reason ? { reason: result.reason } : {}), ...(result.error ? { error: result.error } : {}) };
}

module.exports = { providerFor, discover };
