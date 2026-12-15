// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { SiteBrowser } = require('../../remote-games/site-browser.cjs');

// 下载站的 read 会在需要验证时请求打开窗口。书架不允许进入窗口、登录或接管下载。
class BookBrowser extends SiteBrowser {
  async session(kind) {
    if (kind !== 'hidden') throw Error('BOOK_SITE_WEB_REQUIRED');
    return super.session(kind);
  }
}

async function withPages(site, ctx, action) {
  const base = path.join(ctx.root, 'cache', 'novel-acquisitions');
  await fs.mkdir(base, { recursive: true });
  const dir = await fs.mkdtemp(path.join(base, 'pages-'));
  const browser = new BookBrowser(dir, { onCapture: capture => capture.cancel(),
    start: ctx.web?.startBrowser, binary: ctx.web?.browserBinary });
  const origin = new URL(site.api).origin;
  const read = async (route, fn) => {
    const url = new URL(route, origin);
    if (url.origin !== origin || url.protocol !== 'https:' || url.username || url.password) throw Error('NOVEL_SOURCE_FAILED');
    ctx.signal?.throwIfAborted();
    const command = 'location.href === ' + JSON.stringify(url.href) +
      ' && performance.getEntriesByType("navigation")[0]?.responseStatus < 400 ? (' + fn + ')() : null';
    const result = await browser.read(url.href, command, ctx.signal);
    ctx.signal?.throwIfAborted();
    if (result == null) throw Error('BOOK_SITE_WEB_REQUIRED');
    return result;
  };
  try { return await action(read); }
  finally {
    await browser.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

module.exports = { withPages };
