// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { SecretStore } = require('../../../core/secrets.cjs');
const conn = require('../../remote-connections.cjs');
const opds = require('./opds.cjs');
const native = require('./native.cjs');
const library = require('../library.cjs');
const pictures = require('../picture-pages.cjs');
const storage = require('../source/storage.cjs');
const names = require('../../resources/search.cjs');
const { error } = conn;

const fileServer = require('./files.cjs');
const adapters = { files: fileServer.browse, opds: opds.browse, komga: native.komga, lanraragi: native.lanraragi };
const hash = value => createHash('sha256').update(value).digest('hex');
const stores = new WeakMap();
const transfers = new Set();
function state(ctx) {
  const owner = ctx.runtime || ctx.db;
  if (!stores.has(owner)) stores.set(owner, { links: new Map(), streams: new Map(), busy: new Map(), catalogs: new Map() });
  return stores.get(owner);
}
function requireLibrary(root, source) {
  if (!conn.list(root, conn.books).some(entry => entry.id === source)) throw error('LIBRARY');
}
function cancelTransfers(root, source, reason) {
  for (const transfer of transfers) {
    if (transfer.root === root && (source === null || transfer.source === source)) transfer.controller.abort(error(reason));
  }
}
/* 这个书库删了、停用了或者换了地址：停下正在传的，忘掉以前给出去的链接 */
function release(ctx, source) {
  cancelTransfers(ctx.root, source, 'LIBRARY');
  state(ctx).catalogs.delete(source);
  for (const [id, session] of state(ctx).streams) if (session.source === source) state(ctx).streams.delete(id);
  for (const [id, ref] of state(ctx).links) if (ref.libraryId === source) state(ctx).links.delete(id);
}
function bookClient(ctx, source) {
  const { root } = ctx, owner = ctx.runtime || ctx.db, session = state(ctx);
  function checkConnection() {
    if (stores.get(owner) !== session) throw error('EXPIRED');
    requireLibrary(root, source);
  }
  checkConnection();
  const config = conn.load(root, source, ctx.crypt);
  if (conn.files.includes(config.protocol) || config.protocol === 'video-dav') return fileServer.open(root, source, config, checkConnection);
  if (!conn.books.includes(config.protocol)) throw error('LIBRARY');
  const net = conn.client(config);
  async function transfer(options, send) {
    checkConnection();
    const controller = new AbortController(), entry = { root, source, controller };
    // The shared transport uses the supplied signal for the entire request, including redirects.
    const deadline = options.signal || AbortSignal.timeout(options.max > 4 * 1024 * 1024 ? 180000 : 20000);
    const signal = AbortSignal.any([controller.signal, deadline]);
    transfers.add(entry);
    try { return await send(signal); }
    finally {
      transfers.delete(entry);
      controller.signal.throwIfAborted();
    }
  }
  return { address: net.address, protocol: config.protocol, checkConnection,
    request: (href, options = {}) => transfer(options, signal => net.request(href, { ...options, signal })),
    json: (href, body, options = {}) => transfer(options, signal => net.json(href, body, { ...options, signal })) };
}
function storeLink(ctx, libraryId, value) {
  const links = state(ctx).links;
  const id = hash(libraryId + '\0' + JSON.stringify(value));
  links.delete(id);
  links.set(id, { libraryId, value });
  if (links.size > 10000) links.delete(links.keys().next().value);
  return id;
}
function link(ctx, libraryId, ref) {
  const entry = state(ctx).links.get(ref);
  if (entry?.libraryId !== libraryId) throw error('EXPIRED');
  return entry.value;
}

/* 目录没有搜索接口：把它一页一页翻一遍，书名留在内存里搜。翻到时限就先用已经翻到的，下次搜接着翻 */
const SWEEP = { feeds: 400, books: 20000, time: 15000, fresh: 3600000 };
async function sweep(ctx, libraryId, net, query) {
  const { catalogs } = state(ctx), until = Date.now() + SWEEP.time, words = names.wordsOf(query);
  let book = catalogs.get(libraryId);
  if (!book || Date.now() - book.at > SWEEP.fresh) catalogs.set(libraryId, book = { at: Date.now(), pending: [{}], seen: new Set(), items: new Map(), busy: Promise.resolve() });
  const walk = async () => {
    while (book.pending.length && book.seen.size < SWEEP.feeds && book.items.size < SWEEP.books && Date.now() < until) {
      const target = book.pending[0], page = await adapters[net.protocol](net, target, '');
      net.checkConnection();
      book.pending.shift();
      for (const item of page.items) if (item.kind === 'book') book.items.set(item.key, item);
      for (const next of [page.next, ...page.items.filter(item => item.kind === 'folder').map(item => item.target)]) if (next?.url && !book.seen.has(next.url)) { book.seen.add(next.url); book.pending.push(next); }
    }
  };
  book.busy = book.busy.catch(() => {}).then(walk);
  await book.busy;
  return { items: [...book.items.values()].filter(item => words.every(word => names.fold(item.title + item.author).includes(word))).slice(0, 60) };
}
async function browse(ctx, libraryId, net, query, ref) {
  const cursor = ref ? link(ctx, libraryId, ref) : { target: {} };
  const target = cursor.target;
  if (!target) throw error('EXPIRED');
  query = cursor.query ?? query;
  const result = await adapters[net.protocol](net, target, query).catch(reason => {
    if (reason.message !== 'HOSTED_SEARCH' || cursor.query !== undefined) throw reason;
    return sweep(ctx, libraryId, net, query);
  });
  net.checkConnection();
  const items = result.items.filter(item => item.title).map(item => ({
    kind: item.kind, ...(item.stream || item.file?.ext === 'cbz' ? { bookKind: 'comic' } : {}),
    title: item.title, author: item.author || '', ref: storeLink(ctx, libraryId, item)
  }));
  return { items, next: result.next ? storeLink(ctx, libraryId, { target: result.next, query }) : null };
}
function pageUrl(stream, number) {
  return stream.pages ? stream.pages[number - 1] : stream.template.replace('{pageNumber}', String(number - 1 + (stream.first || 0))).replace('{maxWidth}', '2400');
}
async function fetchPage(net, stream, number) {
  const { bytes } = await net.request(pageUrl(stream, number), { max: pictures.MAX_PAGE, accept: 'image/jpeg,image/png,image/webp,image/gif' });
  if (!library.imageExt(bytes)) throw error('FORMAT');
  return bytes;
}
async function readPage(ctx, id, number) {
  let active = state(ctx).streams.get(id);
  if (!active) {
    if (!/^novel-[0-9a-f]{16}$/.test(id)) throw error('EXPIRED');
    const dir = descriptorDirectory(ctx.root, id);
    let entry;
    try { entry = JSON.parse(Object.fromEntries(descriptorVault(ctx, dir).entries()).entry); }
    catch { throw error('EXPIRED'); }
    const net = bookClient(ctx, entry.source);
    const item = await resolveItem(net.protocol, net, entry.original);
    net.checkConnection();
    if (!item.stream || number > item.stream.count) throw error('EXPIRED');
    active = { net, stream: item.stream, source: entry.source };
    rememberStream(ctx, id, active);
  }
  return fetchPage(active.net, active.stream, number);
}
const descriptorDirectory = (root, id) => path.join(root, 'data', 'novel-cache', id, 'hosted');
const descriptorVault = (ctx, dir) => new SecretStore(dir, ctx.crypt, path.join(ctx.root, 'native', 'KeyVault.exe'));
function rememberStream(ctx, id, active) {
  const streams = state(ctx).streams;
  streams.delete(id);
  streams.set(id, active);
  if (streams.size > 8) streams.delete(streams.keys().next().value);
}
function resolveItem(protocol, net, item, save = false) {
  if (protocol === 'opds') return opds.resolve(net, item);
  if (protocol === 'lanraragi' && (!save || !item.file)) return native.resolveArchive(net, item);
  return item;
}

async function offlineFile(net, item, onProgress) {
  if (item.file?.path) return { ext: item.file.ext, bytes: await fileServer.download(net, item, library.limitOf('.' + item.file.ext), onProgress) };
  if (item.file) {
    const { bytes } = await net.request(item.file.href, { max: library.limitOf('.' + item.file.ext), onProgress });
    return { ext: item.file.ext, bytes };
  }
  const files = [];
  let size = 0;
  for (let number = 1; number <= item.stream.count; number++) {
    const data = await fetchPage(net, item.stream, number);
    size += data.length;
    onProgress?.(size, 0);
    if (size > library.limitOf('.cbz')) throw error('SIZE');
    files.push({ name: String(number).padStart(5, '0') + library.imageExt(data), data });
  }
  return { ext: 'cbz', bytes: require('../../diagnostics.cjs').zip(files) };
}

async function acquire(ctx, net, source, original, id, save) {
  const { root, db } = ctx;
  const existing = db.prepare("SELECT source,local_path FROM novels WHERE id=? AND status='active'").get(id);
  const shelved = ['hosted', 'local'].includes(existing?.source);
  if (shelved && library.existingFile(existing.local_path)) {
    net.checkConnection();
    return { id, saved: true };
  }
  const item = await resolveItem(net.protocol, net, original, save);
  const stream = item.stream;
  if (stream && (!Number.isSafeInteger(stream.count) || stream.count < 1 || stream.count > pictures.maxPages)) throw error('FORMAT');
  if (!stream && !item.file) throw error('FORMAT');
  if (stream && !save) {
    const revision = hash(JSON.stringify([item.key, stream, item.modified || ''])).slice(0, 20);
    const meta = JSON.stringify({ format: 'comic', stream: true, libraryId: source, pageCount: stream.count, revision });
    // Catalog links may be signed. Seal the entry needed to reopen from history after restart.
    const dir = descriptorDirectory(root, id);
    await fs.mkdir(dir, { recursive: true });
    net.checkConnection();
    try { descriptorVault(ctx, dir).set('entry', JSON.stringify({ source, original })); }
    catch { throw error('VAULT'); }
    db.prepare("INSERT INTO novels(id,source,title,author,added_at,original) VALUES (?,?,?,?,?,?) " +
      "ON CONFLICT(id) DO UPDATE SET source=excluded.source,original=excluded.original,title=excluded.title,author=excluded.author,local_path='',content_hash='' " +
      "WHERE novels.source='hosted-preview' OR ?")
      .run(id, shelved ? 'hosted' : 'hosted-preview', item.title, item.author || '', Math.floor(Date.now() / 1000), meta, Number(shelved));
    rememberStream(ctx, id, { source, net, stream });
    return { id, saved: false };
  }
  const keepFile = save || shelved;
  const data = await offlineFile(net, item, ctx.onDownloadProgress);
  ctx.onDownloadImport?.();
  const parent = path.join(root, 'cache', 'novel-acquisitions');
  await fs.mkdir(parent, { recursive: true });
  const temp = await fs.mkdtemp(path.join(parent, 'book-'));
  try {
    const file = storage.saveBook(temp, item.title + '.' + data.ext, data.bytes);
    const result = await library.importFiles(root, db, [file], { hosted: { id, preview: !keepFile, restore: shelved },
      downloadDirectory: keepFile ? storage.directoryForDownload(root) : undefined,
      catalogue: [item], boundCatalogue: true, runtime: ctx.runtime });
    const book = result.imported[0] || result.skipped[0];
    if (!book) throw Error(result.failed[0]?.error || 'HOSTED_FORMAT');
    if (keepFile && book.id === id) {
      state(ctx).streams.delete(id);
      await fs.rm(descriptorDirectory(root, id), { recursive: true, force: true });
    }
    return { id: book.id, saved: keepFile || ['hosted', 'local'].includes(book.source) };
  } finally { await fs.rm(temp, { force: true, recursive: true }); }
}

async function dispatch(request, ctx) {
  const { root, crypt } = ctx;
  const op = request.operation || 'list';
  if (op === 'list') return { libraries: conn.list(root, conn.books) };
  if (op === 'test' || op === 'save') {
    if (!conn.books.includes(request.protocol)) throw error('LIBRARY');
    const config = conn.settings(request);
    await adapters[config.protocol](conn.client(config), {}, '');
    return op === 'test' ? { connected: true } : conn.save(root, config, crypt);
  }
  const source = request.libraryId;
  if (op === 'remove' || op === 'allowHttp') {
    requireLibrary(root, source);
    if (op === 'remove') {
      conn.remove(root, source);
      release(ctx, source);
      return { removed: true };
    }
    conn.allowHttp(root, source, request.origin, crypt);
    for (const [id, session] of state(ctx).streams) if (session.source === source) state(ctx).streams.delete(id);
    return { allowed: true };
  }
  const net = bookClient(ctx, source);
  if (op === 'httpOrigin') return { origin: new URL(net.address).origin };
  if (op === 'browse') return browse(ctx, source, net, String(request.query || '').slice(0, 500), request.ref);
  if (!['read', 'download'].includes(op)) throw error('RESPONSE');
  const item = link(ctx, source, request.ref);
  if (item.kind !== 'book') throw error('FORMAT');
  const id = 'novel-' + hash(source + '\0' + item.key).slice(0, 16);
  const busy = state(ctx).busy;
  const job = (busy.get(id) || Promise.resolve()).catch(() => {}).then(() => acquire(ctx, net, source, item, id, op === 'download'));
  busy.set(id, job);
  try { return await job; }
  finally { if (busy.get(id) === job) busy.delete(id); }
}
// The service records stacks for unexpected errors. Never include an upstream URL, header or response there.
const controlled = fn => async (...args) => {
  try { return await fn(...args); }
  catch (e) {
    if (e.code === 'ENOSPC') throw Error('NOVEL_DISK_FULL');
    throw /^(?:HOSTED|NOVEL)_[A-Z_]+$/.test(e?.message) ? e : error('RESPONSE');
  }
};
function invalidate(runtime, root) {
  stores.delete(runtime);
  cancelTransfers(root, null, 'EXPIRED');
}
module.exports = { dispatch: controlled(dispatch), readPage: controlled(readPage), invalidate, release };
