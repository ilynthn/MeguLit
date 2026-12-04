// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { sameOrigin, error } = require('../../remote-connections.cjs');

function endpoint(net, route, params) {
  const base = new URL(net.address);
  base.pathname = base.pathname.replace(/\/*$/, '/');
  const url = new URL(route, base);
  for (const [key, value] of Object.entries(params || {})) url.searchParams.set(key, value);
  return url.href;
}

function komgaBook(net, book) {
  const kind = book.media?.mediaType;
  const ext = { 'application/pdf': 'pdf', 'application/epub+zip': 'epub', 'application/zip': 'cbz',
    'application/vnd.comicbook+zip': 'cbz' }[kind];
  const prefix = 'api/v1/books/' + encodeURIComponent(book.id);
  // Reflowable EPUB belongs to the text reader, which retains ruby and selectable text.
  const count = book.media?.pagesCount;
  return { kind: 'book', key: book.id, title: book.metadata?.title || book.name,
    author: (book.metadata?.authors || []).map(a => a.name).join(', '),
    stream: count > 0 && kind !== 'application/epub+zip' ? { count,
      template: endpoint(net, prefix + '/pages/') + '{pageNumber}', first: 1 } : null,
    file: ext && { href: endpoint(net, prefix + '/file'), ext } };
}

async function komga(net, target, query) {
  const { page = 0, series, mode = query ? 'all' : 'series' } = target;
  const search = query ? { fullTextSearch: query } : {};
  const result = async (type, condition) => {
    const params = { page, size: 30 };
    if (series) params.sort = 'metadata.numberSort,asc';
    const data = await net.json(endpoint(net, 'api/v1/' + type + '/list', params), condition);
    if (!Array.isArray(data?.content)) throw error('RESPONSE');
    return data;
  };
  const [groups, books] = await Promise.all([
    mode === 'books' ? null : result('series', search),
    mode === 'series' ? null : result('books', series ? { condition: { seriesId: { operator: 'is', value: series } } } : search)
  ]);
  const items = (groups?.content || []).map(s => ({ kind: 'folder', title: s.metadata?.title || s.name,
    target: { series: s.id, mode: 'books' } }));
  items.push(...(books?.content || []).map(book => komgaBook(net, book)).filter(b => b.file || b.stream));
  const more = [groups, books].some(p => p && page + 1 < p.totalPages);
  return { items, next: more && { ...target, mode, page: page + 1 } };
}

function archive(net, book) {
  const id = book.arcid, title = book.title || book.filename;
  if (!id || !title) return null;
  if (id.startsWith('TANK_')) return { kind: 'folder', title, target: { tank: id } };
  const prefix = 'api/archives/' + encodeURIComponent(id);
  const ext = String(book.extension || '').toLowerCase();
  return { kind: 'book', title, key: id, author: String(book.tags || '').split(/,\s*/).filter(t => t.startsWith('artist:')).map(t => t.slice(7)).join(', '),
    list: endpoint(net, prefix + '/files'),
    file: ['zip', 'cbz', 'pdf', 'epub'].includes(ext) ? { href: endpoint(net, prefix + '/download'), ext } : null };
}

async function lanraragi(net, target, query) {
  if (target.tank) {
    const page = target.page || 0;
    const { result, total, filtered } = await net.json(endpoint(net, 'api/tankoubons/' + encodeURIComponent(target.tank) + '/full',
      { page }));
    if (!Array.isArray(result?.full_data)) throw error('RESPONSE');
    const seen = (target.seen || 0) + result.full_data.length;
    return { items: result.full_data.map(book => archive(net, book)).filter(Boolean),
      next: filtered > 0 && seen < total && { tank: target.tank, page: page + 1, seen } };
  }
  const start = target.start || 0;
  const result = await net.json(endpoint(net, 'api/search', { filter: query, start, groupby_tanks: 'true' }));
  if (!Array.isArray(result?.data)) throw error('RESPONSE');
  const next = start + result.data.length;
  return { items: result.data.map(book => archive(net, book)).filter(Boolean),
    next: next > start && next < result.recordsFiltered && { start: next } };
}
async function resolveArchive(net, item) {
  const result = await net.json(item.list);
  if (!Array.isArray(result?.pages) || !result.pages.length) throw error('RESPONSE');
  const base = new URL('./', endpoint(net, './'));
  const pages = result.pages.map(p => sameOrigin(net.address, p, base).href);
  return { ...item, stream: { count: pages.length, pages } };
}
module.exports = { komga, lanraragi, resolveArchive };
