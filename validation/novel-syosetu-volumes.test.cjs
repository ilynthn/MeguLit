// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 成为小说家的目录每页 100 话，章名只印在它开头的那一页。「Ｒｅ：ゼロから始める異世界生活」（n2267be）第 3 页整页没有章名，
   读第 201 话时看不出是第四章。这里按那几页的样子缩成一页两话 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../services/novel/webnovel/syosetu.cjs');

const URL = 'https://ncode.syosetu.com/n2267be/';
const heading = title => `<div class="p-eplist__chapter-title">${title}</div>`;
const episode = id => `<div class="p-eplist__sublist"><a href="/n2267be/${id}/" class="p-eplist__subtitle">第${id}話</a></div>`;
const page = list => `<h1 class="p-novel__title">題</h1><div class="p-eplist">${list}</div><a href="/n2267be/?p=4" class="c-pager__item c-pager__item--last">最後へ</a>`;
const PAGES = {
  [URL]: page(episode(1) + heading('第三章') + episode(2)),
  [URL + '?p=2']: page(episode(3) + heading('第四章') + episode(4)),
  [URL + '?p=3']: page(episode(5) + episode(6)),
  [URL + '?p=4']: page(episode(7) + heading('第五章') + episode(8)),
};
const site = create({ get: async url => ({ body: PAGES[url] }) });
const volumes = toc => toc.chapters.map(chapter => chapter.volume);
const WANT = ['', '第三章', '第三章', '第四章', '第四章', '第四章', '第四章', '第五章'];

test('成为小说家：目录翻页以后，接着的话还属于前一页的那一章', async () => {
  const toc = await site.toc('n2267be');
  assert.deepEqual(volumes(toc), WANT);
  assert.deepEqual(volumes(await site.toc('n2267be', { pages: 1 })), WANT.slice(0, 2));
  /* 以前存下来的目录里缺的章名，下次更新目录时补上 */
  const known = toc.chapters.slice(0, 6).map((chapter, index) => index === 2 || index > 3 ? { ...chapter, volume: '' } : chapter);
  assert.deepEqual(volumes(await site.toc('n2267be', { known })), WANT);
});
