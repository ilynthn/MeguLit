// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const web = require('../webnovel/index.cjs');
const books = require('./book-archives.cjs');
const comicsArchive = require('./comic-archives.cjs');
const { ncodeOf } = require('../webnovel/syosetu.cjs');
const siteCode = require('../../site-code.cjs');
const { searchKey } = require('../search-titles.cjs');
const { simplify } = require('../forms.cjs');
const PAGE = 20;

function client(site, ctx) {
  const { fetcher } = web.sources(ctx.root, ctx.web);
  return async (url, type = 'json') => {
    ctx.signal?.throwIfAborted();
    const binary = type === 'image' || type === 'gzip';
    const { body } = await fetcher.get(url, {
      site: { id: site.id, routes: ['proxy', 'direct'], gap: site.kind === 'comic' ? 300 : 1000 },
      headers: { 'User-Agent': 'MeguLit/1.0 (+https://github.com/ilynthn/MeguLit)' },
      encoding: binary ? 'base64' : 'utf8', ttl: type === 'image' ? 0 : type === 'gzip' ? 86400000 : 600000,
    });
    return binary ? Buffer.from(body, 'base64') : type === 'text' ? body : JSON.parse(body);
  };
}

// 分类只用于中文站按原作语言浏览和查找对应版本。读者自己输入书名时搜整站。
async function wiki(site, ctx, query, page, anchor) {
  const category = site.category && (!query || anchor) ? 'incategory:' + site.category : '';
  const params = new URLSearchParams({ action: 'query', format: 'json', list: 'search', srnamespace: 0,
    srsearch: [query && 'intitle:' + query, category].filter(Boolean).join(' '), srprop: '', srlimit: PAGE, sroffset: page * PAGE });
  const data = await client(site, ctx)(site.api + '?' + params);
  return { more: !!data.continue, items: data.query.search.filter(row => Number.isSafeInteger(row.pageid))
    .map(row => ({ id: String(row.pageid), title: row.title })) };
}

// 日文原文的连载：只列公开作品号能直接读的作品
async function serials(site, ctx, query, page) {
  if (!web.readSettings(ctx.root).enabled.syosetu) return { items: [] };
  const { syosetu } = web.sources(ctx.root, ctx.web);
  const works = await syosetu.search(query, { page: page + 1 });
  return { items: works.filter(row => ncodeOf(row.id) === row.id && row.id), more: works.length === PAGE };
}

async function serialText(site, item, ctx, report) {
  if (!web.readSettings(ctx.root).enabled.syosetu) throw Error('WEBNOVEL_SOURCE_DISABLED');
  const { syosetu } = web.sources(ctx.root, ctx.web);
  const book = await syosetu.toc(item.id);
  const all = book.chapters;
  const chapters = item.first ? all.slice(0, item.first) : all;
  if (!chapters.length || book.truncatedToc || all.length < item.episodes || chapters.length < item.first) throw Error('NOVEL_EMPTY');
  const parts = [];
  let bytes = 0;
  for (const chapter of chapters) {
    ctx.signal.throwIfAborted();
    const data = await syosetu.chapter(item.id, chapter.id);
    const lines = data.blocks.filter(block => block.t === 'p').map(block => block.text);
    if (!lines.join('').trim()) throw Error('NOVEL_EMPTY');
    const title = '第' + (parts.length + 1) + '章 ' + chapter.title;
    const text = lines.join('\n');
    bytes += Buffer.byteLength(title) + Buffer.byteLength(text) + 3;
    if (bytes > 24 * 1024 ** 2) throw Error('NOVEL_FILE_TOO_LARGE');
    parts.push({ title, text });
    report({ phase: 'downloading', received: bytes, step: parts.length + '/' + chapters.length });
  }
  return parts;
}

/* 一话漫画打成 CBZ。图片地址由本机组件的读取器给（reader.images），内置的公开漫画由 comic-archives.cjs 给 */
async function comicBytes(site, item, ctx, report) {
  const get = client(site, ctx);
  const reader = siteCode.reader('books', site.id);
  const urls = reader?.images ? await reader.images(site, item, ctx) : await comicsArchive.images(site, item, get);
  if (!urls.length || urls.length > 500 || (item.pages && urls.length !== item.pages)) throw Error('NOVEL_EMPTY');
  const files = [];
  let received = 0;
  for (const image of urls) {
    const data = await get(image, 'image');
    if (!(data[0] === 255 && data[1] === 216 && data[2] === 255) &&
        !data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
        !(data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP')) throw Error('NOVEL_PARSE_FAILED');
    received += data.length;
    if (received > 96 * 1024 ** 2) throw Error('NOVEL_FILE_TOO_LARGE');
    // 地址后缀和实际格式不一致的来源（读取器声明 sniffImages）按内容定扩展名；其他保留原文件名，避免旧 CBZ 的去重哈希改变。
    const ext = reader?.sniffImages ? require('../library.cjs').imageExt(data).slice(1) : image.split('.').pop();
    files.push({ name: String(files.length + 1).padStart(4, '0') + '.' + ext, data });
    report({ phase: 'downloading', received, step: files.length + '/' + urls.length });
  }
  // 固定时间戳，同一组图片再次导入时复用原来的书籍和进度
  return require('../../diagnostics.cjs').zip(files, new Date(2000, 0, 1));
}

/* the reader of each source id: the one place that says whether the app can read a source (presets.cjs lists only those).
   The local signed component (site-code.cjs) is asked first; the public sources built in here follow. */
const archive = (shelf, id) => (site, ctx, query, page, anchor) => shelf[id](site, client(site, ctx), query, page, anchor);
const READERS = {
  gutenberg: (site, ctx, query, page, anchor) => books.gutenberg(site, client(site, ctx), ctx, query, page, anchor),
  ...Object.fromEntries(['kakuyomu', 'archive', 'standardebooks'].map(id => [id, archive(books, id)])),
  ...Object.fromEntries(['twi4', 'pepper'].map(id => [id, archive(comicsArchive, id)])),
  wikisource: wiki,
  async aozora(site, ctx, query, page) {
    const books = await require('./public-books.cjs').aozoraBooks(ctx);
    const key = searchKey(simplify(query));
    const matches = key ? books.filter(b => searchKey(simplify(b.title + b.author)).includes(key)) : books;
    return { more: matches.length > (page + 1) * PAGE, items: matches.slice(page * PAGE, (page + 1) * PAGE) };
  },
  syosetu: (site, ctx, query, page) => serials(site, ctx, query, page),
};
function readerOf(site) {
  const reader = siteCode.reader('books', site.id);
  if (reader?.browse) return reader.browse;
  return Object.hasOwn(READERS, site.id) ? READERS[site.id] : null;
}
const readable = site => !!readerOf(site);

async function browse(site, ctx, query, page, anchor) {
  const reader = readerOf(site);
  if (!reader) throw Error('NOVEL_SOURCE_FAILED');
  return reader(site, ctx, query, page, anchor);
}

async function bytes(site, item, ctx, report) {
  const reader = siteCode.reader('books', site.id);
  if (reader?.bytes) return reader.bytes(site, item, ctx, report);
  if (site.format === 'epub') return books.epub(site, item, client(site, ctx), ctx, report);
  if (site.id === 'kakuyomu') return books.kakuyomuText(site, item, client(site, ctx), report);
  if (site.kind === 'comic') return comicBytes(site, item, ctx, report);
  if (site.id === 'wikisource') {
    const result = await client(site, ctx)(site.api + '?action=query&format=json&prop=extracts&explaintext=1&pageids=' + item.id);
    const page = result.query.pages[item.id];
    if (page?.title !== item.title || !page.extract?.trim()) throw Error('NOVEL_EMPTY');
    return page.extract;
  }
  if (site.id === 'syosetu') return serialText(site, item, ctx, report);
  throw Error('NOVEL_SOURCE_FAILED');
}

// 只读已匹配书目的公开元数据。读者确认前不下载正文。
async function quality(site, item, ctx) {
  if (site.id === 'archive') await books.archiveFile(site, item, client(site, ctx));
  return site.format === 'epub' && (item.file || site.id === 'archive') ? 1 : 0;
}

module.exports = { browse, bytes, quality, readable, client };
