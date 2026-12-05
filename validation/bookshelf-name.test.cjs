// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const web = path.resolve(__dirname, '../web');

test('顶部导航和各页文字把书籍页叫作「书架 / Bookshelf / 本棚」', async () => {
  const { messages } = await import('../web/i18n.js');
  assert.deepEqual([messages.zh.novel, messages.en.novel, messages.ja.novel], ['书架', 'Bookshelf', '本棚']);
  const { historyMessages } = await import('../web/history-i18n.js');
  assert.deepEqual(['zh', 'en', 'ja'].map(locale => historyMessages[locale]?.book), ['书架', 'Bookshelf', '本棚']);
  /* 书源「轻小说文库」和「青空文库」是站名，不在改名范围 */
  for (const file of ['i18n.js', 'history-i18n.js', 'statistics-i18n.js', 'leaderboard-view.js', 'grammar.js', 'grammar-howto.js', 'app.js', 'credits.json']) {
    const text = fs.readFileSync(path.join(web, file), 'utf8').replace(/轻小说文库|青空文库|青空文庫/g, '');
    assert(!/文库/.test(text), `${file} 里还有「文库」`);
  }
});
