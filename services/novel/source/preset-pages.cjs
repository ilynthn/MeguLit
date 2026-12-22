// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { SiteBrowser } = require('../../browser/site-browser.cjs');

// 游戏库的后台浏览器在需要验证时会请求打开窗口。书架不允许进入窗口、登录或接管下载。
class BookBrowser extends SiteBrowser {
  async session(kind) {
    if (kind !== 'hidden') throw Error('BOOK_SITE_WEB_REQUIRED');
    return super.session(kind);
  }

  /* 首屏加载完毕后还会整份替换文档的页面：先开 start，再在宿主进程里等 url 稳定下来（页面跳转时不用保留脚本上下文）。
     settle 是一段页面表达式，和导航时刻、链接数一起连续两次相同才算稳定 */
  async readSettled(start, url, command, signal, settle) {
    await this.read(start, 'true', signal);
    const session = await this.session('hidden');
    let previous;
    for (let i = 0; i < 24; i++) {
      await pause(350, undefined, { signal });
      const stamp = await session.evaluate('location.href === ' + JSON.stringify(url) +
        ' && document.readyState !== "loading" && performance.getEntriesByType("navigation")[0]?.responseStatus === 200 && ' +
        '[performance.timeOrigin, document.links.length, (' + settle + ')].join("/")')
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

/* options.settle：见 readSettled，读取器给了它就每一页都等稳定 */
async function withPages(site, ctx, action, { settle } = {}) {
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
    const result = settle ? await browser.readSettled(start.href, url.href, command, ctx.signal, settle) :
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
