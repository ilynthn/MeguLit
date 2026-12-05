// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架顶部的筛选（店主：「书架上面的也是非常乱」「这些类型啥的 都应该是集成进搜索附件的筛选控件之类的 不要一直常驻」）：
   类型、题材、状态平时不出现在页面上，收在搜索框旁边的「筛选」按钮里；面板里分组多选，书架跟着筛；
   已选条件排在搜索框下面，可逐个去掉，也能一键清除；书架流里在面板上滚滚轮不会翻书。真实的书架页在无头 Edge 里跑，中英日三种语言。 */
'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');
const { labels } = require('../services/novel/classification.cjs');
const web = path.resolve(__dirname, '../web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const words = {
  zh: { filter: '筛选', genres: '类型', themes: '题材', status: '状态', drama: '剧情', philosophy: '哲学', clear: '清除筛选' },
  en: { filter: 'Filter', genres: 'Genres', themes: 'Themes', status: 'Status', drama: labels.genres.drama.en, philosophy: labels.themes.philosophy.en, clear: 'Clear filters' },
  ja: { filter: '絞り込み', genres: 'ジャンル', themes: '題材', status: '連載状況', drama: labels.genres.drama.ja, philosophy: labels.themes.philosophy.ja, clear: '条件をクリア' }
};

test('书架筛选：标签不常驻，筛选面板里多选，已选条件可逐个去掉和一键清除', { skip: !edge && 'Edge not installed', timeout: 120000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-shelf-filter-'));
  const book = (id, kind, genres, themes, status) => ({ id, title: id, author: '作家', format: 'epub',
    classification: { kind, sub: kind === 'novel' ? 'literature' : 'seinen', genres, themes, status } });
  const books = [book('drama-philosophy', 'novel', ['drama'], ['philosophy'], 'finished'), book('drama-only', 'novel', ['drama'], ['family'], 'finished'),
    book('philosophy-only', 'novel', ['fantasy'], ['philosophy'], 'finished'), book('comic-drama', 'comic', ['drama'], ['work'], 'releasing'),
    book('comic-fantasy', 'comic', ['fantasy'], ['magic'], 'releasing')];
  const fixture = `import {mountNovel} from '/novel-page.js';
    const books=${JSON.stringify(books)};
    localStorage.setItem('megulit-novel-view','cover');
    window.openShelf=async locale=>{window.dispose?.();
      window.dispose=await mountNovel(document.querySelector('main'),{api:async action=>action==='novel_shelf'?{books,categoryLabels:${JSON.stringify(labels)}}:{},
        invoke:async()=>{},esc:String,toast:()=>{},locale,isCurrent:()=>true});};
    window.shown=()=>[...document.querySelectorAll('.nv-body [data-nv-book]')].map(card=>card.dataset.nvBook).sort();
    window.visible=node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0;};`;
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
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port, '/test.mjs');
  const run = code => browser.evaluate(`(async () => { ${code} })()`);
  const all = books.map(item => item.id).sort();
  const facetChips = `[...document.querySelectorAll('[data-nv-facet="genres"], [data-nv-facet="themes"], [data-nv-facet="status"], [data-nv-facet="sub"]')]`;

  for (const [locale, text] of Object.entries(words)) {
    await run(`await openShelf(${JSON.stringify(locale)}); return true;`);
    await waitForReader(browser, `shown().length === 5 && getComputedStyle(document.querySelector('.novel-page')).display === 'flex'`);

    /* 平时：页面上看不到任何类型 / 题材 / 状态标签，只有搜索框旁边的「筛选」按钮 */
    assert.equal(await run(`return ${facetChips}.filter(visible).length;`), 0, locale + '：类型、题材、状态标签不常驻在页面上');
    const toggle = await run(`const toggle = document.querySelector('[data-nv-filter-toggle]'), search = document.querySelector('.nv-search');
      const a = toggle.getBoundingClientRect(), b = search.getBoundingClientRect();
      return { text: toggle.querySelector('span').textContent, sameRow: Math.abs(a.top - b.top) < 2 && a.left - b.right >= 0 && a.left - b.right < 24 };`);
    assert.deepEqual(toggle, { text: text.filter, sameRow: true }, locale + '：筛选按钮紧跟在搜索框右边');

    /* 打开面板：分组写明类型 / 题材 / 状态 */
    await run(`document.querySelector('[data-nv-filter-toggle]').click(); return true;`);
    await waitForReader(browser, `document.querySelector('.nv-filter-panel').matches(':popover-open')`);
    const headings = await run(`return [...document.querySelectorAll('.nv-filter-panel h3')].map(node => node.textContent);`);
    for (const name of [text.genres, text.themes, text.status]) assert.ok(headings.includes(name), locale + '：面板里有「' + name + '」一组：' + headings);

    /* 连着选两项：面板不关，书架取交集，按钮上的角标是 2，已选条件排在搜索框下面 */
    await run(`document.querySelector('.nv-filter-panel [data-nv-facet="genres"][data-nv-key="drama"]').click(); return true;`);
    await waitForReader(browser, `shown().length === 3`);
    assert.deepEqual(await run('return shown();'), ['comic-drama', 'drama-only', 'drama-philosophy']);
    assert.equal(await run(`return document.querySelector('.nv-filter-panel').matches(':popover-open');`), true, locale + '：选了一项面板还开着');
    await run(`document.querySelector('.nv-filter-panel [data-nv-facet="themes"][data-nv-key="philosophy"]').click(); return true;`);
    await waitForReader(browser, `shown().length === 1`);
    assert.deepEqual(await run('return shown();'), ['drama-philosophy']);
    assert.equal(await run(`return document.querySelector('.nv-filter-badge').textContent;`), '2');
    const picked = await run(`const row = document.querySelector('.nv-filter-picked'), search = document.querySelector('.nv-search');
      return { below: row.getBoundingClientRect().top >= search.getBoundingClientRect().bottom,
        chips: [...row.querySelectorAll('.nv-chip-picked')].map(chip => chip.firstChild.textContent) };`);
    assert.deepEqual(picked, { below: true, chips: [text.drama, text.philosophy] }, locale + '：已选条件排在搜索框下面');

    /* 关掉面板，去掉「剧情」：只剩「哲学」 */
    await run(`document.querySelector('[data-nv-filter-done]').click(); return true;`);
    await waitForReader(browser, `!document.querySelector('.nv-filter-panel').matches(':popover-open')`);
    await run(`document.querySelector('.nv-filter-picked [data-nv-facet="genres"][data-nv-key="drama"]').click(); return true;`);
    await waitForReader(browser, `shown().length === 2`);
    assert.deepEqual(await run('return shown();'), ['drama-philosophy', 'philosophy-only']);

    /* 一键清除：书全回来，已选条件那一行和角标都不见 */
    await run(`[...document.querySelectorAll('.nv-filter-picked .nv-cat-clear')].find(visible).click(); return true;`);
    await waitForReader(browser, `shown().length === 5`);
    assert.deepEqual(await run('return shown();'), all);
    assert.deepEqual(await run(`return [visible(document.querySelector('.nv-filter-picked')), Boolean(document.querySelector('.nv-filter-badge'))];`), [false, false]);

    /* 搜索框里的 全部 / 小说 / 漫画 */
    await run(`document.querySelector('.nv-search [data-nv-facet="kind"][data-nv-key="comic"]').click(); return true;`);
    await waitForReader(browser, `shown().length === 2`);
    assert.deepEqual(await run('return shown();'), ['comic-drama', 'comic-fantasy']);
  }

  /* 书架流里在筛选面板上滚滚轮：只滚面板，书不跟着翻 */
  await run(`localStorage.setItem('megulit-novel-view', 'flow'); await openShelf('zh'); return true;`);
  await waitForReader(browser, `Boolean(document.querySelector('.nv-flow-book[data-active]'))`);
  const before = await run(`return document.querySelector('.nv-flow-book[data-active]').dataset.nvBook;`);
  await run(`document.querySelector('[data-nv-filter-toggle]').click(); return true;`);
  await waitForReader(browser, `document.querySelector('.nv-filter-panel').matches(':popover-open')`);
  await run(`const chip = document.querySelector('.nv-filter-panel .nv-chip');
    for (let i = 0; i < 3; i++) chip.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
    return true;`);
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.equal(await run(`return document.querySelector('.nv-flow-book[data-active]').dataset.nvBook;`), before, '面板里的滚轮没有翻动书架流');
  /* 面板外的滚轮照常翻书 */
  await run(`document.querySelector('.nv-filter-panel').hidePopover();
    document.querySelector('main').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })); return true;`);
  await waitForReader(browser, `document.querySelector('.nv-flow-book[data-active]').dataset.nvBook !== ${JSON.stringify(before)}`);
});
