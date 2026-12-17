// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 (UI tour)：同一个站在中文界面里一会儿叫「成为小说家吧」，到了书籍详情的评分区又写「小説家になろう」；英文界面也有 Syosetu 和
   Shōsetsuka ni Narō 两种写法。评分区、搜索、发现页和加入书架的站名在每种语言里必须是同一个。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);

test('小说家吧的站名：评分区、搜索、发现页、加入书架在每种语言里写法一样', async () => {
  const { novelOnlineLabels } = await web('novel-online.js');
  const { unifiedSearchLabels } = await web('novel-search.js');
  const { acquireLabels } = await web('novel-acquire.js');
  const { discoverMessages } = await web('novel-discover.js');
  for (const [locale, name] of [['zh', '成为小说家吧'], ['en', 'Syosetu'], ['ja', '小説家になろう']]) {
    assert.deepEqual({
      reviews: novelOnlineLabels(locale).syosetu, search: unifiedSearchLabels(locale).sources.syosetu,
      acquire: acquireLabels(locale).syosetuName, discover: discoverMessages(locale).flow.syosetu
    }, { reviews: name, search: name, acquire: name, discover: name }, locale);
  }
});
