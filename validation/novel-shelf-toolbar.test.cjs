// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架首页的控件（店主：「这他妈要不是我知道右下角有个发现 谁能知道能搜索小说或者漫画导入啊」）：
   加书和发现是页顶带字的按钮，搜书架的框一直在，工具栏排在分类条上面而不是悬在右下角；
   空书架中间给出「搜索小说漫画」和「导入本地文件」两条路。真实的书架页和 novel.css 在无头 Edge 里量。 */
'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');
const web = path.resolve(__dirname, '../web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const words = {
  zh: { find: '搜索小说漫画', files: '导入本地文件', back: '返回书架', search: '在书架里搜书名、作者' },
  ja: { find: '小説・漫画を探す', files: 'ファイルを読み込む', back: '本棚へ戻る', search: '本棚の書名・著者で検索' },
  en: { find: 'Find novels & manga', files: 'Import files', back: 'Back to shelf', search: 'Search your shelf' }
};

test('书架首页：加书、发现是页顶带字的入口，搜索框常驻，空书架有引导', { skip: !edge && 'Edge not installed', timeout: 90000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-shelf-toolbar-'));
  const books = ['猫の話', '雪の朝', '星の夜'].map((title, index) => ({ id: 'book-' + index, title, author: '作家', format: 'epub',
    classification: { kind: 'novel', sub: 'literature', genres: ['drama'], themes: [] } }));
  const fixture = `import {mountNovel} from '/novel-page.js';
    const books=${JSON.stringify(books)};
    const api=async action=>action==='novel_shelf'?{books:window.empty?[]:books,categoryLabels:{}}:action==='novel_website_sources'?{sites:[]}:
      action==='novel_discover'||action==='novel_search'?{provider:'bangumi',catalog:true,books:[]}:{};
    /* 按钮读出来的字：图标、✦ 这些 aria-hidden 的不算 */
    window.label=node=>{const copy=node.cloneNode(true);copy.querySelectorAll('[aria-hidden]').forEach(n=>n.remove());return copy.textContent.trim();};
    /* Tauri 事件的替身：记下书架订阅的事件，测试里手动发「书架更新了」（监视文件夹加进新书时就是这条） */
    const callbacks=[];window.events={};
    window.__TAURI_INTERNALS__={transformCallback:fn=>callbacks.push(fn)-1};
    const invoke=async(cmd,args)=>{if(cmd==='plugin:event|listen'){window.events[args.event]=callbacks[args.handler];return 1;}};
    window.openShelf=async (locale,empty)=>{window.dispose?.();window.empty=empty;
      window.dispose=await mountNovel(document.querySelector('main'),{api,invoke,esc:String,toast:()=>{},locale,isCurrent:()=>true});};`;
  const server = http.createServer((req, res) => {
    if (req.url === '/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end('<body style="margin:0"><main id="main" style="height:100vh;overflow:auto"></main><script type="module" src="/test.mjs"></script>'); }
    if (req.url === '/test.mjs') { res.setHeader('Content-Type', 'text/javascript'); return res.end(fixture); }
    const file = path.join(web, req.url.split('?')[0]);
    if (!file.startsWith(web + path.sep) || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  let browser;
  t.after(async () => { await browser?.stop(); server.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  await listenWeb(server);
  browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 860, deviceScaleFactor: 1, mobile: false });
  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port, '/test.mjs');
  const run = code => browser.evaluate(`(async () => { ${code} })()`);
  const styled = 'getComputedStyle(document.querySelector(".novel-page")).display === "flex"';

  for (const [locale, text] of Object.entries(words)) {
    await run(`await openShelf(${JSON.stringify(locale)}, false); return true;`);
    await waitForReader(browser, `document.querySelectorAll('[data-nv-book]').length === 3 && ${styled}`);
    const bar = await run(`const box = node => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width }; };
      const toolbar = document.querySelector('[data-nv-toolbar]'), search = document.querySelector('[data-nv-search]');
      return { toolbar: box(toolbar), position: getComputedStyle(toolbar).position, categories: box(document.querySelector('.nv-categories')),
        first: box(document.querySelector('[data-nv-book]')), search: box(search), placeholder: search.placeholder,
        find: label(document.querySelector('[data-nv-discover]')), files: label(document.querySelector('[data-nv-add]')) };`);
    assert.equal(bar.find, text.find, locale + '：发现入口写明能搜小说漫画');
    assert.equal(bar.files, text.files, locale + '：加书入口写明导入本地文件');
    assert.ok(bar.search.width > 150, locale + '：不用先点放大镜，搜书架的框就在：' + JSON.stringify(bar.search));
    assert.equal(bar.placeholder, text.search);
    assert.notEqual(bar.position, 'fixed', locale + '：工具栏不再悬在右下角');
    assert.ok(bar.toolbar.bottom <= bar.categories.top && bar.categories.bottom <= bar.first.top,
      locale + '：工具栏在页顶，分类条和书都在它下面：' + JSON.stringify(bar));

    /* 发现页上同一个按钮就是「返回书架」 */
    await run(`document.querySelector('[data-nv-discover]').click(); return true;`);
    await waitForReader(browser, `Boolean(document.querySelector('.nv-hub-sources'))`);
    assert.equal(await run(`return label(document.querySelector('[data-nv-discover]'));`), text.back);
    await run(`document.querySelector('[data-nv-discover]').click(); return true;`);
    await waitForReader(browser, `document.querySelectorAll('[data-nv-book]').length === 3`);
  }

  /* 空书架：中间两条路，搜书那条直接进发现页 */
  await run(`await openShelf('zh', true); return true;`);
  await waitForReader(browser, `Boolean(document.querySelector('.nv-empty [data-nv-go-discover]')) && ${styled}`);
  assert.deepEqual(await run(`return [...document.querySelectorAll('.nv-empty-actions button')].map(label);`),
    [words.zh.find, words.zh.files]);
  await run(`document.querySelector('[data-nv-go-discover]').click(); return true;`);
  await waitForReader(browser, `Boolean(document.querySelector('.nv-hub-sources'))`);

  /* 空书架时监视文件夹加进了书（novel-shelf-updated）：书出来，收起的工具栏也回来 */
  await run(`await openShelf('zh', true); return true;`);
  await waitForReader(browser, `Boolean(document.querySelector('.nv-empty [data-nv-go-discover]')) && Boolean(window.events['novel-shelf-updated'])`);
  assert.equal(await run(`return document.querySelector('[data-nv-toolbar]').hidden;`), true, '空书架时工具栏收起');
  await run(`window.empty = false; window.events['novel-shelf-updated']({ payload: {} }); return true;`);
  await waitForReader(browser, `document.querySelectorAll('[data-nv-book]').length === 3`);
  assert.deepEqual(await run(`const toolbar = document.querySelector('[data-nv-toolbar]'), r = toolbar.getBoundingClientRect();
    return { hidden: toolbar.hidden, shown: r.width > 0 && r.height > 0 };`), { hidden: false, shown: true }, '书架有书后工具栏（导入、发现、搜索、排序、视图）回来');
});
