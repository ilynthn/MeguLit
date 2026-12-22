// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { text } = require('../webnovel/html.cjs');
const { filter } = require('./book-archives.cjs');

async function twi4(site, get, query, page, anchor) {
  const html = await get(site.api, 'text');
  const works = new Map();
  for (const m of html.matchAll(/<a href="\/comics\/twi4\/([\w-]+)\/" title="([^"]+)"/g)) {
    works.set(m[1], { series: m[1], title: text(m[2]) });
  }
  if (!anchor) return filter([...works.values()], query, page);
  const work = works.get(anchor.series) || [...works.values()].find(row => row.title === query);
  if (!work) return { items: [] };
  const body = await get(site.api + work.series + '/', 'text');
  const rows = new Map();
  for (const m of body.matchAll(/\/comics\/twi4\/([\w-]+)\/(\d+)\.html">([^<]+)<\/a>/g)) {
    if (m[1] !== work.series) continue;
    const chapter = Number(m[2]);
    rows.set(chapter, { id: m[2], series: work.series, title: work.title + ' 第' + chapter + '話',
      detail: text(m[3]), chapter, volume: null, pages: 1 });
  }
  const items = [...rows.values()].sort((a, b) => a.chapter - b.chapter);
  return anchor.chapter != null ? { items: items.filter(r => r.chapter === anchor.chapter) } : filter(items, '', page);
}

const locale = site => site.language === 'ja' ? 'ja' : 'cn';
async function pepper(site, get, query, page, anchor) {
  const html = await get(site.api + '/' + locale(site) + '/webcomics/peppercarrot.html', 'text');
  const rows = [];
  for (const m of html.matchAll(/\/(cn|ja)\/webcomic\/(ep(\d+)_[a-zA-Z0-9_-]+)\.html">([^<]+)<\/a>/g)) {
    if (m[1] !== locale(site)) continue;
    rows.push({ id: m[2], title: 'Pepper&Carrot 第' + Number(m[3]) + '話', detail: text(m[4]),
      aliases: [text(m[4])], chapter: Number(m[3]), volume: null, author: 'David Revoy' });
  }
  return filter(rows, query, page, anchor);
}

async function images(site, item, get) {
  if (site.id === 'twi4') {
    const html = await get(site.api + item.series + '/' + item.id + '.html', 'text');
    const rows = [...html.matchAll(/<img\b[^>]*src="\/comics\/twi4\/([\w-]+)\/works\/([\w.-]+\.(?:jpg|png|webp))"/gi)];
    return rows.filter(m => m[1] === item.series && m[2].startsWith(item.id + '.'))
      .map(m => site.api + item.series + '/works/' + m[2]);
  }
  const lang = locale(site);
  const html = await get(site.api + '/' + lang + '/webcomic/' + item.id + '.html', 'text');
  const rows = [...html.matchAll(/<img\b[^>]*src="[^"]*\/0_sources\/([\w-]+)\/low-res\/((cn|ja)_[\w-]+_E\d+P\d+\.jpg)"/gi)];
  return [...new Set(rows.filter(m => m[1] === item.id && m[3] === lang).map(m =>
    site.api + '/0_sources/' + item.id + '/low-res/' + m[2]))];
}

module.exports = { twi4, pepper, images };
