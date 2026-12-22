// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 联网书库占位：只把契约钉死，test/discover/search/detail/chapters/content 六个方法，
   下一轮用 Cookie 直连或自建中继实现其中任意一个，页面与本地书库完全同构。 */
const NOT_CONFIGURED = 'SOURCE_NOT_CONFIGURED';

function pending() {
  throw Error(NOT_CONFIGURED);
}

module.exports = {
  id: 'wenku',
  label: '联网书库',
  test: pending,
  discover: pending,
  search: pending,
  detail: pending,
  chapters: pending,
  content: pending
};
