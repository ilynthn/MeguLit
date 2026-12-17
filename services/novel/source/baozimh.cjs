// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const { withPages } = require('./preset-pages.cjs');

async function chapters(read, series) {
  const data = await read('/comic/' + series, () => ({
    title: document.querySelector('h1')?.innerText.trim(),
    links: [...document.links].filter(a => a.origin === location.origin && a.pathname === '/user/page_direct')
      .slice(0, 5000).map(a => [a.search, a.textContent.trim()]),
  }));
  if (!data.title) throw Error('NOVEL_EMPTY');
  const items = new Map();
  for (const [search, label] of data.links) {
    const params = new URLSearchParams(search);
    const id = params.get('chapter_slot');
    const value = /^第?\s*(\d+(?:\.\d+)?)(?:\s*[話话]|\s+|$)/u.exec(label)?.[1];
    if (params.get('comic_id') !== series || params.get('section_slot') !== '0' || !/^\d{1,6}$/.test(id) || !value) continue;
    const chapter = Number(value);
    items.set(id, { id, title: data.title + ' 第' + chapter + '話', chapter, series, volume: null });
  }
  return [...items.values()].sort((a, b) => a.chapter - b.chapter);
}

function pageImages() {
  const counter = /\((\d+)\/(\d+)\)/.exec(document.title);
  return { page: Number(counter?.[1] || 1), total: Number(counter?.[2] || 1),
    urls: [...document.querySelectorAll('amp-img[id^="chapter-img-"]')].map(i => i.getAttribute('src')) };
}

// 阅读站分页会重叠几张。只合并同话、同路径的连续页，不能按 HTML 页数直接拼接。
async function images(site, item, ctx) {
  return withPages(site, ctx, async read => {
    const prefix = '/comic/chapter/' + item.series + '/0_' + item.id;
    const entry = '/user/page_direct?' + new URLSearchParams({ comic_id: item.series, section_slot: '0', chapter_slot: item.id });
    const urls = [];
    let total = 0, directory = '';
    for (let page = 1; page <= (total || 1); page++) {
      const data = await read(prefix + (page > 1 ? '_' + page : '') + '.html', pageImages, { reader: true, entry: page === 1 ? entry : null });
      if (data.page !== page || !(data.total >= page && data.total <= 12) ||
          (total && total !== data.total) || !data.urls.length) throw Error('NOVEL_VOLUME_INCOMPLETE');
      total = data.total;
      const before = urls.length;
      for (const href of data.urls) {
        const url = new URL(href);
        const m = /^\/scomic\/([\w-]+)\/0\/[\w-]+\/([1-9]\d{0,2})\.(?:jpe?g|png|webp)$/i.exec(url.pathname);
        const dir = url.pathname.slice(0, url.pathname.lastIndexOf('/'));
        if (!m || !(m[1] === item.series || item.series.startsWith(m[1] + '_')) ||
            url.protocol !== 'https:' || !url.hostname.endsWith('.' + site.images) || url.username || url.password ||
            url.port || url.search || url.hash || (directory && directory !== dir)) throw Error('NOVEL_PARSE_FAILED');
        directory = dir;
        const n = Number(m[2]);
        if (n > urls.length + 1 || n > 500 || (urls[n - 1] && new URL(urls[n - 1]).pathname !== url.pathname)) {
          throw Error('NOVEL_VOLUME_INCOMPLETE');
        }
        urls[n - 1] = href;
      }
      if (urls.length === before) throw Error('NOVEL_VOLUME_INCOMPLETE');
    }
    return urls;
  });
}

module.exports = { chapters, images };
