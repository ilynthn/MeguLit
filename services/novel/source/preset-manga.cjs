// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { withPages } = require('./preset-pages.cjs');
const { searchKey } = require('../search-titles.cjs');
const { simplify } = require('../forms.cjs');

async function works() {
  for (let i = 0; i < 24; i++) {
    const rows = new Map();
    for (const a of document.links) {
      const path = /^\/(?:manga|comic)\/([\w-]+)\/?$/.exec(a.pathname);
      if (!path || a.origin !== location.origin) continue;
      // 拷贝漫画的轮播图和宣传语分别链接到同一作品，两处都没有书名。
      if (location.pathname === '/comics' && a.closest('.carousel-item')) {
        if (!rows.has(path[1])) rows.set(path[1], { series: path[1], title: '' });
        continue;
      }
      const caption = a.querySelector('p.twoLines');
      const title = (caption?.innerText?.trim() || caption?.title || a.title || a.querySelector('img')?.alt || a.innerText).trim();
      if (title && title.length < 200 && (caption || !rows.get(path[1])?.title)) rows.set(path[1], { series: path[1], title });
    }
    if (rows.size) return [...rows.values()].slice(0, 200);
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return [];
}

async function chapters() {
  const raw = location.pathname.startsWith('/manga/');
  for (let i = 0; i < 24; i++) {
    const elements = document.querySelectorAll(raw ? 'a[href*="/chapter-"]' : 'a[title][href*="/chapter/"]');
    if (elements.length && document.readyState === 'complete') {
      const book = raw ? JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent) : {};
      const title = raw ? book.name : document.querySelector('h6[title]')?.title;
      const aliases = String(book.alternateName || '').split(',').filter(Boolean);
      return { title, aliases, links: [...elements].filter(a => a.origin === location.origin)
        .map(a => [a.pathname, a.title]).slice(0, 5000) };
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return null;
}

const key = title => searchKey(simplify(title));
const slug = /^[\w-]{1,220}$/;
const rawChapter = /^chapter-(\d+(?:\.\d+)?)\.\d+$/;
const copyChapter = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function directory(data, raw, series) {
  if (typeof data.title !== 'string' || !data.title || !Array.isArray(data.links)) throw Error('NOVEL_EMPTY');
  const aliases = data.aliases.filter(n => typeof n === 'string' && n.length <= 200).slice(0, 24);
  const title = raw ? aliases.find(n => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(n)) || data.title : data.title;
  const base = (raw ? '/manga/' : '/comic/') + series + (raw ? '/' : '/chapter/');
  const result = new Map();
  for (const [path, label] of data.links) {
    if (!path.startsWith(base)) continue;
    const id = path.slice(base.length).replace(/\/$/, '');
    if (!(raw ? rawChapter : copyChapter).test(id)) continue;
    const value = raw ? rawChapter.exec(id)[1] : /^第?\s*(\d+(?:\.\d+)?)\s*[話话]$/u.exec(label)?.[1];
    if (value == null) continue;
    const chapter = Number(value);
    const suffix = ' 第' + chapter + '話';
    result.set(id, { id, title: title + suffix, series, chapter, volume: null, aliases: [data.title, ...aliases].map(n => n + suffix) });
  }
  return [...result.values()].sort((a, b) => a.chapter - b.chapter);
}

async function browse(site, ctx, query, page, anchor) {
  const raw = site.id === 'rawkuma';
  const baozi = site.id === 'baozimh';
  return withPages(site, ctx, async read => {
    let series = anchor?.series;
    if (!series) {
      const path = raw ? '/library/?the_page=' + (page + 1) + '&search_term=' + encodeURIComponent(query) :
        query ? '/search?q=' + encodeURIComponent(query) : baozi ? '/' : '/comics';
      const items = (await read(path, works)).filter(i => slug.test(i.series) && typeof i.title === 'string' &&
        !/^sitemap$/i.test(i.series) && !/^sitemap$/i.test(i.title.trim()));
      if (path === '/comics') {
        // 同页有普通书卡时沿用卡片标题。只给剩下的轮播项读详情，个别失败不影响目录。
        for (const item of items.filter(i => !i.title).slice(0, 4)) {
          try {
            item.title = await read('/comic/' + item.series, () => document.querySelector('h6[title]')?.title.trim() || '');
          } catch { ctx.signal?.throwIfAborted(); }
        }
      }
      if (!anchor) return { items: items.filter(i => i.title), more: raw && items.length >= 20 };
      series = items.find(i => key(i.title) === key(query))?.series;
    }
    if (!slug.test(series || '')) return { items: [] };
    const items = baozi ? await require('./baozimh.cjs').chapters(read, series) :
      directory(await read(raw ? '/manga/' + series + '/' : '/comic/' + series, chapters), raw, series);
    if (anchor.chapter != null) return { items: items.filter(i => i.chapter === anchor.chapter) };
    return { items: items.slice(page * 20, page * 20 + 20), more: items.length > (page + 1) * 20 };
  });
}

async function rawPages() {
  for (let i = 0; i < 32; i++) {
    const urls = [...document.images].filter(i => /^\/m\/[^/]+\/chapter-[^/]+\/\d+\.(jpe?g|png|webp)$/i.test(new URL(i.src, location.href).pathname));
    if (urls.length && document.readyState === 'complete') return urls.map(i => i.src);
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return [];
}

// 拷贝按阅读位置增删图片节点。只收集实际出现过的页面，少一页就不打包。
async function copyPages() {
  const total = Number(document.querySelector('.comicCount')?.textContent);
  if (!Number.isInteger(total) || total < 1 || total > 500) return [];
  const urls = new Set();
  for (let i = 0; i < 210; i++) {
    for (const image of document.querySelectorAll('.comicContent-list img[data-src]')) urls.add(image.dataset.src);
    if (urls.size === total) return [...urls];
    window.scrollBy(0, Math.floor(innerHeight * .8));
    await new Promise(resolve => setTimeout(resolve, 110));
  }
  return [];
}

async function images(site, item, ctx) {
  if (site.id === 'baozimh') return require('./baozimh.cjs').images(site, item, ctx);
  const raw = site.id === 'rawkuma';
  const route = raw ? '/manga/' + item.series + '/' + item.id + '/' : '/comic/' + item.series + '/chapter/' + item.id;
  const urls = await withPages(site, ctx, read => read(route, raw ? rawPages : copyPages));
  if (!Array.isArray(urls) || !urls.length || new Set(urls).size !== urls.length) throw Error('NOVEL_EMPTY');
  for (const [i, href] of urls.entries()) {
    const url = new URL(href);
    if (url.protocol !== 'https:' || (raw ? url.hostname !== site.images : !url.hostname.endsWith('.' + site.images)) || url.username || url.password || url.port ||
        url.search || url.hash || !/\.(jpe?g|png|webp)$/i.test(url.pathname) ||
        (raw && (!url.pathname.startsWith('/m/' + item.series + '/') || Number(/\/(\d+)\.\w+$/.exec(url.pathname)?.[1]) !== i + 1))) {
      throw Error('NOVEL_PARSE_FAILED');
    }
  }
  return urls;
}

module.exports = { browse, images };
