// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const web = require('../webnovel/index.cjs');
const books = require('./book-archives.cjs');
const comicsArchive = require('./comic-archives.cjs');
const { ncodeOf } = require('../webnovel/syosetu.cjs');
const { searchKey } = require('../search-titles.cjs');
const { simplify } = require('../forms.cjs');
const PAGE = 20;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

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

// Novelia 的站内搜索要求登录。只用成为小说家吧的公开作品号查可匿名阅读的已翻译章节。
async function serials(site, ctx, query, page, exact) {
  if (!web.readSettings(ctx.root).enabled.syosetu) return { items: [] };
  const { syosetu } = web.sources(ctx.root, ctx.web);
  const works = await syosetu.search(query, { page: (site.machine ? Math.floor(page / 4) : page) + 1 });
  const items = works.filter(row => ncodeOf(row.id) === row.id && row.id);
  if (site.id === 'syosetu') return { items, more: works.length === PAGE };
  const translated = [];
  const get = client(site, ctx);
  // 每次只查 5 部，不为一页搜索结果并发请求整站
  for (const work of items.slice(exact ? 0 : page % 4 * 5, exact ? 3 : page % 4 * 5 + 5)) {
    let book;
    try { book = await get(site.api + work.id); }
    catch (e) { if (e.message === 'WEBNOVEL_NOT_FOUND') continue; throw e; }
    const episodes = book.toc?.filter(row => row.chapterId).length;
    if (!episodes || !book.titleZh || Math.max(...engines.map(key => book[key] || 0)) < episodes) continue;
    translated.push({ id: work.id, title: book.titleZh, aliases: [work.title, book.titleJp], author: work.author, episodes });
  }
  return { items: translated, more: items.length > (page % 4 + 1) * 5 || works.length === PAGE };
}

const engines = ['gpt', 'sakura', 'youdao', 'baidu'];
async function serialText(site, item, ctx, report) {
  if (!web.readSettings(ctx.root).enabled.syosetu) throw Error('WEBNOVEL_SOURCE_DISABLED');
  const { syosetu } = web.sources(ctx.root, ctx.web);
  const get = client(site, ctx);
  const ja = site.language === 'ja';
  const book = ja ? await syosetu.toc(item.id) : await get(site.api + item.id);
  const all = ja ? book.chapters : book.toc.filter(row => row.chapterId);
  const chapters = item.first ? all.slice(0, item.first) : all;
  const engine = !ja && engines.find(key => book[key] >= chapters.length);
  if (!chapters.length || book.truncatedToc || (!ja && !engine) || all.length < item.episodes || chapters.length < item.first) throw Error('NOVEL_EMPTY');
  const parts = [];
  let bytes = 0;
  for (const chapter of chapters) {
    ctx.signal.throwIfAborted();
    let lines;
    if (ja) {
      const data = await syosetu.chapter(item.id, chapter.id);
      lines = data.blocks.filter(block => block.t === 'p').map(block => block.text);
    } else {
      const short = all.length === 1 && chapter.chapterId === 'default';
      if (!short && !/^\d+$/.test(chapter.chapterId)) throw Error('NOVEL_PARSE_FAILED');
      const data = await get(site.api + item.id + '/chapter/' + chapter.chapterId);
      lines = data[engine + 'Paragraphs'];
      if (!Array.isArray(lines) || lines.length !== data.paragraphs?.length ||
          data.paragraphs.some((p, i) => p.trim() && !lines[i]?.trim())) throw Error('NOVEL_EMPTY');
    }
    if (!lines.join('').trim()) throw Error('NOVEL_EMPTY');
    const title = '第' + (parts.length + 1) + '章 ' + (ja ? chapter.title : chapter.titleZh || chapter.titleJp);
    const text = lines.join('\n');
    bytes += Buffer.byteLength(title) + Buffer.byteLength(text) + 3;
    if (bytes > 24 * 1024 ** 2) throw Error('NOVEL_FILE_TOO_LARGE');
    parts.push({ title, text });
    report({ phase: 'downloading', received: bytes, step: parts.length + '/' + chapters.length });
  }
  return parts;
}

async function comics(site, ctx, query, page, anchor) {
  const get = client(site, ctx);
  const language = site.language;
  const params = new URLSearchParams({ 'translatedLanguage[]': language, 'originalLanguage[]': 'ja',
    'includes[]': 'manga', includeExternalUrl: '0', limit: PAGE, offset: page * PAGE,
    ['order[' + (query ? 'chapter' : 'publishAt') + ']']: query ? 'asc' : 'desc' });
  if (language === 'zh') params.append('translatedLanguage[]', 'zh-hk');
  if (anchor?.chapter != null) params.set('chapter', anchor.chapter);
  if (anchor?.series && uuid.test(anchor.series)) params.set('manga', anchor.series);
  else if (query) {
    const search = new URLSearchParams({ title: query, 'originalLanguage[]': 'ja', 'availableTranslatedLanguage[]': language,
      limit: PAGE, offset: page * PAGE });
    if (language === 'zh') search.append('availableTranslatedLanguage[]', 'zh-hk');
    const titles = await get(site.api + '/manga?' + search);
    const works = titles.data.filter(row => uuid.test(row.id)).map(row => {
      const names = [row.attributes.title, ...row.attributes.altTitles];
      return { series: row.id, title: names.find(n => n[language])?.[language] || names.find(n => n.ja)?.ja ||
        Object.values(row.attributes.title)[0], aliases: names.flatMap(n => Object.values(n)) };
    });
    if (!anchor) return { items: works, more: (page + 1) * PAGE < Math.min(10000, titles.total) };
    const exact = works.find(work => work.aliases.some(n => searchKey(simplify(n)) === searchKey(simplify(query))));
    if (!exact) return { items: [] };
    params.set('manga', exact.series);
  }
  const data = await get(site.api + '/chapter?' + params);
  const items = [];
  for (const row of data.data) {
    const a = row.attributes;
    const manga = row.relationships.find(r => r.type === 'manga');
    const m = manga?.attributes;
    if (!m || m.originalLanguage !== 'ja' || !uuid.test(row.id) || !uuid.test(manga.id) ||
        a.externalUrl || a.isUnavailable || !a.pages || a.translatedLanguage.split('-')[0] !== language) continue;
    const names = [m.title, ...m.altTitles];
    const title = names.find(n => n[language])?.[language] || names.find(n => n.ja)?.ja || Object.values(m.title)[0];
    const chapter = a.chapter == null ? null : Number(a.chapter);
    const volume = a.volume == null ? null : Number(a.volume);
    if (![chapter, volume].every(n => n == null || Number.isFinite(n))) continue;
    const suffix = (volume == null ? '' : ' 第' + volume + '巻') + (chapter == null ? '' : ' 第' + chapter + '話');
    items.push({ id: row.id, title: title + suffix, work: title, series: manga.id, volume, chapter,
      aliases: names.flatMap(n => Object.values(n)).map(name => name + suffix), pages: a.pages });
  }
  return { items, more: (page + 1) * PAGE < Math.min(10000, data.total) };
}

async function mangaImages(site, item, get) {
  const { baseUrl, chapter } = await get(site.api + '/at-home/server/' + item.id + '?forcePort443=true');
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.endsWith('.' + site.images) ||
      !/^[a-f0-9]{32,64}$/i.test(chapter.hash) || !chapter.data?.length || chapter.data.length !== item.pages ||
      chapter.data.length > 500) throw Error('NOVEL_PARSE_FAILED');
  return chapter.data.map(name => {
    if (!/^[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(name)) throw Error('NOVEL_PARSE_FAILED');
    return url.origin + '/data/' + chapter.hash + '/' + name;
  });
}

async function comicBytes(site, item, ctx, report) {
  const get = client(site, ctx);
  const urls = site.rendered ? await require('./preset-manga.cjs').images(site, item, ctx) :
    await (site.id === 'mangadex' ? mangaImages : comicsArchive.images)(site, item, get);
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
    // 包子漫画的 jpg 地址也会提供 WebP。其它书源保留原文件名，避免旧 CBZ 的去重哈希改变。
    const ext = site.id === 'baozimh' ? require('../library.cjs').imageExt(data).slice(1) : image.split('.').pop();
    files.push({ name: String(files.length + 1).padStart(4, '0') + '.' + ext, data });
    report({ phase: 'downloading', received, step: files.length + '/' + urls.length });
  }
  // 固定时间戳，同一组图片再次导入时复用原来的书籍和进度
  return require('../../diagnostics.cjs').zip(files, new Date(2000, 0, 1));
}

/* the reader of each source id: the one place that says whether the app can read a source (presets.cjs lists only those) */
const archive = (shelf, id) => (site, ctx, query, page, anchor) => shelf[id](site, client(site, ctx), query, page, anchor);
const READERS = {
  linovelib: (...args) => require('./linovelib-volumes.cjs').browse(...args),
  gutenberg: (site, ctx, query, page, anchor) => books.gutenberg(site, client(site, ctx), ctx, query, page, anchor),
  ...Object.fromEntries(['kakuyomu', 'mojimoon', 'haodoo', 'archive', 'standardebooks'].map(id => [id, archive(books, id)])),
  ...Object.fromEntries(['bestdori', 'twi4', 'pepper'].map(id => [id, archive(comicsArchive, id)])),
  wikisource: wiki,
  async aozora(site, ctx, query, page) {
    const books = await require('./public-books.cjs').aozoraBooks(ctx);
    const key = searchKey(simplify(query));
    const matches = key ? books.filter(b => searchKey(simplify(b.title + b.author)).includes(key)) : books;
    return { more: matches.length > (page + 1) * PAGE, items: matches.slice(page * PAGE, (page + 1) * PAGE) };
  },
  ...Object.fromEntries(['syosetu', 'novelia'].map(id => [id, (site, ctx, query, page, anchor) => serials(site, ctx, query, page, !!anchor)])),
};
function readerOf(site) {
  if (site.rendered) return (...args) => require('./preset-manga.cjs').browse(...args);
  if (Object.hasOwn(READERS, site.id)) return READERS[site.id];
  return site.kind === 'comic' ? comics : null;
}
const readable = site => !!readerOf(site);

async function browse(site, ctx, query, page, anchor) {
  const reader = readerOf(site);
  if (!reader) throw Error('NOVEL_SOURCE_FAILED');
  return reader(site, ctx, query, page, anchor);
}

async function bytes(site, item, ctx, report) {
  if (site.id === 'linovelib') return require('./linovelib-volumes.cjs').download(site, item, ctx, report);
  if (site.format === 'epub') return books.epub(site, item, client(site, ctx), ctx, report);
  if (site.id === 'kakuyomu') return books.kakuyomuText(site, item, client(site, ctx), report);
  if (site.kind === 'comic') return comicBytes(site, item, ctx, report);
  if (site.id === 'wikisource') {
    const result = await client(site, ctx)(site.api + '?action=query&format=json&prop=extracts&explaintext=1&pageids=' + item.id);
    const page = result.query.pages[item.id];
    if (page?.title !== item.title || !page.extract?.trim()) throw Error('NOVEL_EMPTY');
    return page.extract;
  }
  return serialText(site, item, ctx, report);
}

// 只读已匹配书目的公开元数据。读者确认前不下载正文。
async function quality(site, item, ctx) {
  if (site.id === 'archive') await books.archiveFile(site, item, client(site, ctx));
  return site.format === 'epub' && (item.file || site.id === 'archive') ? 1 : 0;
}

module.exports = { browse, bytes, quality, readable };
