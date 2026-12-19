// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');

const web = path.join(__dirname, '..', 'web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sheets = [...fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(match => match[1]);
const sizes = [[1280, 720], [1600, 1000], [1920, 1080]];
// A download keeps the name its source gave it, so the file name can be one long unbroken run.
const localPath = 'D:/Books/aozora/dazai/ningen-shikkaku_aozora-bunko_000035_card301_files301_14912_ruby_edition.epub';
const cover = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="#c9793f"/><rect x="92" y="60" width="116" height="280" fill="#f3e2c2"/></svg>');
const book = {
  id: 'fixture', title: '人間失格', author: '太宰治', format: 'epub', languages: 'ja', chapterCount: 1, chars: 75000, cover, localPath,
  localInfo: { title: '人間失格', author: '太宰治' },
  online: { subjectId: 10358, title: '人间失格', author: '太宰治', publisher: '筑摩書房', date: '1948-07-25', isbn: '9787546302393', score: 7.8, votes: 1040, matchScore: 3,
    summary: '《人间失格》是日本小说家太宰治的长篇小说，是与《跑吧！梅乐斯》、《斜阳》并列的太宰治代表作之一。1948年在杂志《展望》上作为全三回的连载小说发表。同年5月12日完稿。\n\n《人间失格》一书事实上是三本笔记本，以“第一手札”、“第二手札”、“第三手札”呈现。\n\n主角大庭叶藏自幼无法理解人类的生活，只能以搞笑来讨好别人。' },
  onlineSources: {
    openlibrary: { recordId: 'OL1W', title: 'No Longer Human', url: 'https://openlibrary.org/works/OL1W', matchScore: 2 },
    ndl: { title: '人間失格', url: 'https://ndlsearch.ndl.go.jp/books/R1', matchScore: 2 },
    douban: { recordId: '1', title: '人间失格', score: 8.2, votes: 230389, url: 'https://book.douban.com/subject/1/', matchScore: 1 },
    weread: { title: '人间失格', url: 'https://weread.qq.com/web/bookDetail/1', matchScore: 1 }
  },
  onlineLookup: { sources: {} }
};
const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8">
${sheets.map(file => `<link rel="stylesheet" href="/${file}">`).join('')}
<style>body [hidden]{display:none!important}</style>
<div id="app"><div class="app-backdrop" aria-hidden="true"></div><div class="app-frame"><header class="titlebar"></header>
<div class="workspace"><main class="main" id="main" tabindex="-1"></main></div></div></div>
<script type="module" src="/test.mjs"></script>`;
const js = `import { mountNovel } from '/novel-page.js';
const book = ${JSON.stringify(book)};
window.copied = [];
navigator.clipboard.writeText = async text => { window.copied.push(text); };
const api = async action => action === 'novel_shelf' ? { books: [book] } : action === 'novel_detail' ? { book } : {};
window.mountDetail = async locale => {
  window.disposeNovel?.();
  window.disposeNovel = await mountNovel(document.querySelector('#main'),
    { api, invoke: async () => {}, esc: value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
      locale, toast: () => {}, initialBookId: book.id, isCurrent: () => true });
};`;

test('书籍详情页：主按钮、本机路径和三档窗口宽度', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-detail-layout-'));
  const novelStyle = Promise.withResolvers();
  const server = http.createServer(async (request, response) => {
    if (request.url === '/') return response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    if (request.url === '/test.mjs') return response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(js);
    const file = path.join(web, decodeURIComponent(request.url.slice(1).split('?')[0]));
    if (!file.startsWith(web) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return response.writeHead(404).end();
    if (file === path.join(web, 'novel.css')) await novelStyle.promise;
    const type = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' }[path.extname(file)];
    response.writeHead(200, type ? { 'Content-Type': type } : {});
    fs.createReadStream(file).pipe(response);
  });
  let browser;
  t.after(async () => {
    server.close();
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  await listenWeb(server);
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const resize = (width, height) => browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await resize(...sizes[0]);
  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port + '/', '/test.mjs');
  const mount = async locale => {
    await browser.evaluate(`(async () => { await mountDetail(${JSON.stringify(locale)}); /* a book that has been read opens on 动态; the layout checked here is 作品资料 */ document.querySelector('#main [data-nv-tab=info]')?.click(); return true; })()`);
    await waitForReader(browser, 'Boolean(document.querySelector("#main .nv-detail .book-reception"))');
    await browser.evaluate('document.fonts.ready.then(() => true)');
  };
  // Re-enter while the first stylesheet request is held. Book data is already available.
  const [, , heightBeforeStyle] = await Promise.all([
    browser.evaluate("mountDetail('en')"),
    mount('zh'),
    browser.evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() =>
      resolve(document.querySelector('[data-nv-read]')?.getBoundingClientRect().height ?? 0))))`)
      .finally(() => novelStyle.resolve())
  ]);
  assert.equal(heightBeforeStyle, 0, `1280x720 文库样式到达前已显示 ${heightBeforeStyle}px 的开始阅读按钮`);
  assert.equal(await browser.evaluate('document.querySelectorAll(".nv-toolbar").length'), 1, '只挂载当前文库的工具栏');

  const layouts = [];
  for (const [width, height] of sizes) {
    await resize(width, height);
    await browser.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
    if (process.env.MEGULIT_BOOK_DETAIL_SHOTS) {
      const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(process.env.MEGULIT_BOOK_DETAIL_SHOTS, `book-detail-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
    }
    layouts.push(await browser.evaluate(`(() => {
      const main = document.querySelector('#main'), detail = main.querySelector('.nv-detail');
      const frame = main.getBoundingClientRect(), content = detail.getBoundingClientRect();
      const box = selector => detail.querySelector(selector).getBoundingClientRect();
      /* 2026-12-14 the shared head (detail-head.js): 开始阅读 is the primary capsule, the other actions are same-size capsules or icons; 移出书架 is in its settings menu */
      const read = detail.querySelector('.dh-bar .dh-primary-group'), others = [...detail.querySelectorAll('.dh-bar :is(.dh-secondary, .dh-ico)')];
      const file = detail.querySelector('.nv-file-path'), author = detail.querySelector('.nv-detail-author');
      const readStyle = getComputedStyle(read), fileStyle = getComputedStyle(file);
      /* the head's banner reaches the window's edges on purpose; closed menus and the hidden compact bar are not shown */
      const outside = [...detail.querySelectorAll('*')].filter(element => {
        if (element.closest('.dh-banner, .dh-pop, .dh-sticky')) return false;
        const rect = element.getBoundingClientRect();
        return rect.width && (rect.left < frame.left - 1 || rect.right > frame.left + main.clientWidth + 1);
      }).map(element => element.className || element.tagName);
      const alpha = color => { const parts = color.match(/[\\d.]+/g); return parts.length > 3 ? Number(parts[3]) : 1; };
      return {
        outside, scrolls: main.scrollWidth > main.clientWidth + 1,
        readHeight: Math.round(read.getBoundingClientRect().height),
        others: others.map(element => ({ name: element.textContent.trim() || element.getAttribute('aria-label'), height: Math.round(element.getBoundingClientRect().height), width: Math.round(element.getBoundingClientRect().width), top: Math.round(element.getBoundingClientRect().top) })),
        readWidth: Math.round(read.getBoundingClientRect().width), readTop: Math.round(read.getBoundingClientRect().top),
        readFilled: alpha(readStyle.backgroundColor) === 1 || readStyle.backgroundImage !== 'none',
        readRadius: parseFloat(readStyle.borderTopLeftRadius),
        readSize: parseFloat(getComputedStyle(read.querySelector('.dh-primary')).fontSize),
        fileSize: parseFloat(fileStyle.fontSize), authorSize: parseFloat(getComputedStyle(author).fontSize),
        fileHeight: Math.round(file.getBoundingClientRect().height),
        sideLeft: Math.round(box('.synopsis-panel').left - content.left), sideRight: Math.round(content.right - box('.detail-aside').right),
        columns: box('.detail-aside').left >= Math.max(box('.synopsis-panel').right, box('.book-reception').right),
        stacked: box('.book-reception').top >= box('.synopsis-panel').bottom
      };
    })()`));
  }
  for (const [index, [width, height]] of sizes.entries()) {
    const layout = layouts[index], at = `${width}x${height}`;
    assert.deepEqual(layout.outside, [], at + ' 没有内容超出页面宽度');
    assert.equal(layout.scrolls, false, at + ' 页面不出现横向滚动');
    /* 2026-12-19 店主要主按钮放大：详情页主按钮 48px（12-17 曾是和库 v3「继续游玩」同高的 36px） */
    assert(Math.round(layout.readHeight) === 48, `${at} 开始阅读按钮高度 ${layout.readHeight}px，应为 48px`);
    for (const other of layout.others.filter(other => other.width > other.height)) assert.equal(other.height, 36, `${at} 「${other.name}」是 36px 的次按钮，比开始阅读低一档`);
    for (const other of layout.others) assert(layout.readWidth > other.width, `${at} 开始阅读比「${other.name}」宽`);
    assert(layout.others.every(other => Math.abs(other.top + other.height / 2 - (layout.readTop + layout.readHeight / 2)) <= 1), at + ' 按钮排在同一行');
    assert.equal(layout.readFilled, true, at + ' 开始阅读是实底主按钮');
    /* 2026-12-17 与库 v3 的「继续游玩」同为 14px（原断言不低于 15px） */
    assert(layout.readSize >= 14, at + ' 主按钮文字够大');
    assert(layout.readRadius >= layout.readHeight / 2, at + ' 开始阅读是胶囊，和游戏详情页同一个');
    assert(layout.fileSize <= 12 && layout.fileSize < layout.authorSize, `${at} 本机路径字号 ${layout.fileSize}px，应小于作者行`);
    assert(layout.fileHeight <= 28, `${at} 本机路径只占一行，实际高 ${layout.fileHeight}px`);
    assert.equal(layout.columns, true, at + ' 右侧资料栏在简介和评分的右边，和游戏详情页一样');
    assert.equal(layout.stacked, true, at + ' 评分排在简介下面');
    assert(Math.abs(layout.sideLeft - layout.sideRight) <= 2, `${at} 资料区左右留白相等（左 ${layout.sideLeft}px，右 ${layout.sideRight}px）`);
  }

  // 2026-12-08（店主：这里不该也用胶囊吗）页面上的其余控件和「开始阅读 / 移出书架」同一套胶囊，分类下拉展开的是毛玻璃菜单。
  // 2026-12-14 分类和移出书架收在头部的设置菜单（齿轮）里：先打开它
  await browser.evaluate('document.querySelector("[data-dh-menu=settings] > summary").click()');
  await browser.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
  const controls = await browser.evaluate(`[...document.querySelectorAll('.nv-detail :is(.nv-category-edit .select-trigger, [data-synopsis-toggle], [data-nv-source], [data-nv-copy-path], .nv-reception-more > summary)')]
    .map(element => { const style = getComputedStyle(element), height = element.getBoundingClientRect().height;
      return { name: element.textContent.trim() || element.className, pill: height > 0 && parseFloat(style.borderRadius) >= height / 2, glass: style.backgroundImage.includes('gradient') }; })`);
  assert(controls.length >= 6, `找到 ${controls.length} 个控件`);
  for (const control of controls) {
    assert.equal(control.pill, true, `「${control.name}」是胶囊`);
    assert.equal(control.glass, true, `「${control.name}」是毛玻璃底`);
  }
  await browser.evaluate('document.querySelector(".nv-category-edit .select-trigger").click()');
  assert.equal(await browser.evaluate('Boolean(document.querySelector(".select-popup.select-popup-glass"))'), true, '分类下拉展开的是毛玻璃菜单');
  await browser.evaluate('document.querySelector(".nv-category-edit .select-trigger").click()');

  assert.equal(await browser.evaluate('document.querySelector(".nv-file-path").title'), localPath, '完整路径可在悬停时看到');
  await browser.evaluate('document.querySelector("[data-nv-copy-path]").click()');
  await waitForReader(browser, 'copied.length === 1');
  assert.deepEqual(await browser.evaluate('[copied[0], document.querySelector("[data-nv-copy-path]").textContent]'), [localPath, '已复制']);
  for (const [locale, copy] of [['ja', 'パスをコピー'], ['en', 'Copy path']]) {
    await mount(locale);
    assert.equal(await browser.evaluate('document.querySelector("[data-nv-copy-path]").textContent'), copy);
  }
});
