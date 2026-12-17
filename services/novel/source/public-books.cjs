// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const aozora = require('./aozora.cjs');
const jump = require('./jump-plus.cjs');
const storage = require('./storage.cjs');
const { searchKey } = require('../search-titles.cjs');
const providers = new Map([aozora, jump].map(provider => [provider.config.id, provider]));
const sources = [...providers.values()].map(({ config: { id, name, kind } }) => ({ id, name, kind, group: 'online' }));
const catalogs = new WeakMap();
function reader(ctx) {
  return require('../webnovel/index.cjs').sources(ctx.root, ctx.web).fetcher;
}
function load(ctx, config, url = config.url) {
  return reader(ctx).get(url, { site: { id: config.id, routes: ['proxy', 'direct'] },
    encoding: config.encoding, ttl: config.ttl }).then(result => result.body);
}
function catalog(provider, ctx) {
  const { config } = provider;
  const key = reader(ctx);
  if (!catalogs.has(key)) catalogs.set(key, new Map());
  const cache = catalogs.get(key);
  const hit = cache.get(config.id);
  if (hit && hit.until > Date.now()) return hit.books;
  const books = load(ctx, config).then(provider.parse).then(items => items.map(item => ({
    ...item, terms: searchKey([item.title, item.author, item.detail].join(' ')),
  }))).catch(error => { cache.delete(config.id); throw error; });
  cache.set(config.id, { books, until: Date.now() + config.ttl });
  return books;
}

async function search(id, query, ctx) {
  const provider = providers.get(id);
  const { kind, name } = provider.config;
  const keys = query.split(/\s+/).map(searchKey).filter(Boolean);
  if (!keys.length) return [];
  const now = Date.now();
  return (await catalog(provider, ctx)).filter(item => keys.every(term => item.terms.includes(term)) &&
    (item.start == null || (item.start <= now && (item.end == null || now < item.end))))
    .map(({ terms, file, ...item }) => ({ ...item, source: id, kind, name, group: 'online', language: 'ja' }));
}

// 发现页入口：不带检索词时列出仍在免费期内、最近开放的条目。只有带开放时间的来源（少年ジャンプ＋）有意义。
async function latest(id, ctx, limit) {
  const provider = providers.get(id);
  const { kind, name } = provider.config;
  const now = Date.now();
  return (await catalog(provider, ctx)).filter(item => item.start != null && item.start <= now && (item.end == null || now < item.end))
    .sort((a, b) => b.start - a.start).slice(0, limit)
    .map(({ terms, file, ...item }) => ({ ...item, source: id, kind, name, group: 'online', language: 'ja' }));
}

async function download(id, ctx, report) {
  // 只信任目录重新查到的文件地址，下载队列不接受外部传入 URL。
  const book = (await catalog(aozora, ctx)).find(item => item.id === id);
  if (!book) throw Error('NOVEL_NOT_FOUND');
  ctx.signal.throwIfAborted();
  report({ phase: 'downloading' });
  const raw = await load(ctx, aozora.config, book.file);
  const text = await aozora.decode(raw).catch(() => { throw Error('NOVEL_PARSE_FAILED'); });
  ctx.signal.throwIfAborted();
  report({ phase: 'importing' });
  const base = path.join(ctx.root, 'cache', 'novel-acquisitions');
  await fs.mkdir(base, { recursive: true });
  const temp = await fs.mkdtemp(path.join(base, 'aozora-'));
  try {
    const file = path.join(temp, book.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 64) + '-' + id + '.txt');
    await fs.writeFile(file, text, { signal: ctx.signal });
    const result = await require('../library.cjs').importFiles(ctx.root, ctx.db, [file], {
      downloadDirectory: storage.directoryForDownload(ctx.root), publicText: book, runtime: ctx.runtime,
    });
    const entry = result.imported[0] || result.skipped[0];
    if (!entry) throw Error(result.failed[0]?.error || 'NOVEL_PARSE_FAILED');
    return { bookId: entry.id, fresh: Boolean(result.imported.length), duplicate: Boolean(result.skipped.length) };
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
}
module.exports = { sources, has: id => providers.has(id), search, latest, download, aozoraBooks: ctx => catalog(aozora, ctx) };
