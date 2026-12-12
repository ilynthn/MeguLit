// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// 官方 Atom 只覆盖近期更新。仅提供在免费期内的原站阅读链接，不解析阅读器或下载图片。
const { text, attr } = require('../webnovel/html.cjs');
const config = { id: 'jump-plus', name: '少年ジャンプ＋', kind: 'comic', ttl: 300000, url: 'https://shonenjumpplus.com/atom' };
const episode = /^https:\/\/shonenjumpplus\.com\/episode\/(\d{1,24})$/;
function parse(raw) {
  if (!/<feed\b/.test(raw)) throw Error('BOOK_SITE_RESPONSE');
  const items = [];
  for (const [, entry] of raw.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const value = tag => text(new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>').exec(entry)?.[1]);
    const url = attr(/<link\s+href=[^>]+>/.exec(entry)?.[0] || '', 'href');
    const id = episode.exec(url)?.[1];
    const start = Date.parse(value('giga:freeTermStartDate'));
    const end = value('giga:freeTermEndDate');
    const title = value('title');
    if (!id || !title || !Number.isFinite(start) || (end && !Number.isFinite(Date.parse(end)))) continue;
    items.push({ id, url, title, author: value('name'), detail: value('content'), start,
      end: end ? Date.parse(end) : null, format: 'web', access: 'external' });
  }
  return items;
}
module.exports = { config, parse, episode };
