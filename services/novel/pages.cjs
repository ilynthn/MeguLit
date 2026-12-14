// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 书架打开网页的唯一出口：书源书页、站外搜索、「在原站打开」都在同一个 MeguLit 窗口里（services/browser/page-window.cjs），
   配置目录在 cache/novel-pages，和各网页书源自己的会话分开。 */
const path = require('node:path');
const { openPage } = require('../browser/page-window.cjs');
const { interfaceLocale } = require('../browser/titles.cjs');

function open(root, url, locale) {
  return openPage({ profile: path.join(root, 'cache', 'novel-pages'), url, locale: interfaceLocale(root, locale) });
}

module.exports = { open };
