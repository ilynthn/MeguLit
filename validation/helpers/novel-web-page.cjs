// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const { openReaderFixture } = require('./novel-reader-test.cjs');

async function openNovelWebPage(browser, url, entry = '/test.mjs') {
  await openReaderFixture(browser, url, entry);
  assert.equal(await browser.evaluate('window.done === true'), true, '网文测试页没有启动');
}

module.exports = { openNovelWebPage };
