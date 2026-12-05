// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架流（店主：「也不知道为啥就选中一本书了 然后选中的书还放不回去 非要点后面别的书」）：
   书只在点它时才抽出来。打开书架、滚轮、方向键都只换中间那本，不会自己抽书（原来停 0.72 秒就自动抽出）。
   抽出的书能放回：点它的封面、点空白处、按 Esc。真实的书架页在无头 Edge 里跑。 */
'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');
const web = path.resolve(__dirname, '../web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('书架流：书不会自己抽出来，抽出的书能放回', { skip: !edge && 'Edge not installed', timeout: 90000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-flow-select-'));
  const books = ['猫の話', '雪の朝', '星の夜', '月の舟', '風の歌'].map((title, index) => ({ id: 'book-' + index, title, author: '作家', format: 'epub',
    chapterCount: 3, chars: 9000, classification: { kind: 'novel', sub: 'literature', genres: [], themes: [] } }));
  const fixture = `import {mountNovel} from '/novel-page.js';
    const books=${JSON.stringify(books)};window.opened=[];
    const api=async (action,args)=>{if(action==='novel_shelf')return {books,categoryLabels:{}};
      if(action==='novel_detail'){if(!args.preview)window.opened.push(args.id);return {book:books[0],editions:[],progress:null,seconds:0};}return {};};
    localStorage.setItem('megulit-novel-view','flow');
    window.openShelf=()=>mountNovel(document.querySelector('main'),{api,invoke:async()=>{},esc:String,toast:()=>{},locale:'zh',isCurrent:()=>true});`;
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
  const pulled = () => run(`const node = document.querySelector('.nv-flow-feature[data-open]:not([data-returning])');
    return node ? document.querySelector('.nv-flow-book[data-featured]')?.dataset.nvBook ?? '?' : null;`);
  const idAt = index => run(`return document.querySelectorAll('.nv-flow-book')[${index}].dataset.nvBook;`);
  const clickCover = index => run(`document.querySelectorAll('.nv-flow-book')[${index}].querySelector('.nv-flow-cover').click(); return true;`);

  await run('await openShelf(); return true;');
  await waitForReader(browser, `document.querySelectorAll('.nv-flow-book').length === 5 && Boolean(document.querySelector('.nv-flow-book[data-active]'))`);
  await sleep(1500);
  assert.equal(await pulled(), null, '打开书架流后没有点任何书，不该有书被抽出来');

  /* 滚轮换到下一本：只换中间那本，不抽书 */
  await run(`document.querySelector('main').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })); return true;`);
  await waitForReader(browser, `document.querySelector('.nv-flow-book[data-active]') === document.querySelectorAll('.nv-flow-book')[1]`);
  await sleep(1500);
  assert.equal(await pulled(), null, '滚轮换书后也不该自己抽出来');

  /* 点一本旁边的书：转到中间并抽出来 */
  const third = await idAt(3);
  await clickCover(3);
  await waitForReader(browser, `document.querySelector('.nv-flow-book[data-featured]')?.dataset.nvBook === '${third}'`);
  assert.equal(await pulled(), third);

  /* 放回：点它的封面 */
  await run(`document.querySelector('.nv-flow-feature .nv-flow-art').click(); return true;`);
  await waitForReader(browser, `!document.querySelector('.nv-flow-feature')`);
  assert.equal(await run(`return document.querySelector('.nv-flow-book[data-active]').dataset.nvBook;`), third, '放回后还停在这本');

  /* 放回：按 Esc */
  await clickCover(3);
  await waitForReader(browser, `Boolean(document.querySelector('.nv-flow-feature[data-open]'))`);
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true;`);
  await waitForReader(browser, `!document.querySelector('.nv-flow-feature')`);

  /* 放回：点空白处 */
  await clickCover(3);
  await waitForReader(browser, `Boolean(document.querySelector('.nv-flow-feature[data-open]'))`);
  await run(`document.querySelector('.nv-body').click(); return true;`);
  await waitForReader(browser, `!document.querySelector('.nv-flow-feature')`);

  /* 抽出来后点信息卡：打开这本书 */
  await clickCover(3);
  await waitForReader(browser, `Boolean(document.querySelector('.nv-flow-feature[data-open]'))`);
  await run(`document.querySelector('.nv-flow-feature .nv-flow-face-info').click(); return true;`);
  await waitForReader(browser, `window.opened.includes('${third}')`);
});
