// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { SiteBrowser } = require('../../remote-games/site-browser.cjs');

// 下载站的 read 会在需要验证时请求打开窗口。书架不允许进入窗口、登录或接管下载。
class BookBrowser extends SiteBrowser {
  async session(kind) {
    if (kind !== 'hidden') throw Error('BOOK_SITE_WEB_REQUIRED');
    return super.session(kind);
  }

  // 包子漫画会在首屏加载完毕后替换整份文档。等待放在宿主进程，页面跳转时不用保留脚本上下文。
  async readSettled(start, url, command, signal) {
    await this.read(start, 'true', signal);
    const session = await this.session('hidden');
    let previous;
    for (let i = 0; i < 24; i++) {
      await pause(350, undefined, { signal });
      const stamp = await session.evaluate('location.href === ' + JSON.stringify(url) +
        ' && document.readyState !== "loading" && performance.getEntriesByType("navigation")[0]?.responseStatus === 200 && ' +
        '[performance.timeOrigin, document.links.length, document.querySelectorAll(\'amp-img[id^="chapter-img-"]\').length].join("/")')
        .catch(error => {
          if (!/context was destroyed/i.test(error.message)) throw error;
          return null;
        });
      if (stamp && stamp === previous) return session.evaluate(command, 30000);
      previous = stamp;
    }
    return null;
  }
}

async function withPages(site, ctx, action) {
  const base = path.join(ctx.root, 'cache', 'novel-acquisitions');
  await fs.mkdir(base, { recursive: true });
  const dir = await fs.mkdtemp(path.join(base, 'pages-'));
  const browser = new BookBrowser(dir, { onCapture: capture => capture.cancel(),
    start: ctx.web?.startBrowser, binary: ctx.web?.browserBinary });
  const read = async (route, fn, { reader = false, entry } = {}) => {
    const origin = new URL(reader ? site.reader : site.api).origin;
    const url = new URL(route, origin);
    if (url.origin !== origin || url.protocol !== 'https:' || url.username || url.password) throw Error('NOVEL_SOURCE_FAILED');
    const start = entry ? new URL(entry, site.api) : url;
    if (entry && (start.origin !== new URL(site.api).origin || start.protocol !== 'https:' || start.username || start.password)) {
      throw Error('NOVEL_SOURCE_FAILED');
    }
    ctx.signal?.throwIfAborted();
    const command = 'location.href === ' + JSON.stringify(url.href) +
      ' && performance.getEntriesByType("navigation")[0]?.responseStatus < 400 ? (' + fn + ')() : null';
    const result = site.id === 'baozimh' ? await browser.readSettled(start.href, url.href, command, ctx.signal) :
      await browser.read(url.href, command, ctx.signal);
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
