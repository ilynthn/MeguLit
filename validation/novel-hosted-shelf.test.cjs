// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const test = require('node:test');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');

const web = path.resolve(__dirname, '../web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p => p && fs.existsSync(p));
const css = Array.from(fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+href="[^"]+\.css"[^>]*>/g), m => m[0]).join('');
const html = '<!doctype html><html lang="en"><meta charset="utf-8">' + css + '<div class="workspace"><main class="main" id="main"></main></div><script type="module" src="/fixture.mjs"></script>';
const js = [
  "import { mountNovel } from '/novel-page.js';",
  'const callbacks = new Map(), listeners = new Map();',
  'window.dropPaths = paths => callbacks.get(listeners.get("tauri://drag-drop"))({payload:{paths}});',
  'window.__TAURI_INTERNALS__ = {transformCallback(fn){const id=callbacks.size+1;callbacks.set(id,fn);return id}};',
  'async function invoke(cmd,args){if(cmd.endsWith("|listen")){listeners.set(args.event,args.handler);return args.handler}return []}',
  /* the page's requests that have been answered, for the test to wait on (window.answered("novel_shelf")) */
  'const done=new Set();window.answered=action=>done.has(action)||new Promise(resolve=>addEventListener("fixture-answered",function on(e){if(e.detail===action){removeEventListener("fixture-answered",on);resolve(true)}}));',
  'async function api(action,params){const r=await fetch("/api",{method:"POST",body:JSON.stringify({action,...params})});const v=await r.json();done.add(action);dispatchEvent(new CustomEvent("fixture-answered",{detail:action}));if(v.error)throw Error(v.error);return v.data}',
  'await mountNovel(document.querySelector("#main"),{api,invoke,esc:s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll(String.fromCharCode(34),"&quot;"),locale:"en",toast:()=>{},isCurrent:()=>true});'
].join('\n');

test('shelf accepts a dropped directory, offers a private library beside local matches, and opens the common connection manager', { skip: !edge, timeout: 60000 }, async t => {
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-shelf-source-'));
  const root = path.join(dir, 'app'), folder = path.join(dir, 'books');
  fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, 'Letters.txt'), '猫がいます。');
  const db = openStore(root), runtime = {};
  let browser, allowed = false, downloads = 0, finishDownload;
  const downloaded = new Promise(resolve => { finishDownload = resolve; });
  const publicCatalog = [];
  const queue = [];
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(html);
      if (url.pathname === '/fixture.mjs') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(js);
      if (url.pathname === '/api') {
        let text = ''; for await (const c of req) text += c;
        const request = JSON.parse(text);
        if (['novel_discover', 'novel_search'].includes(request.action)) {
          publicCatalog.push(request.query || '');
          return res.end(JSON.stringify({ data: { provider: 'bangumi', catalog: true, books: [] } }));
        }
        /* 书架统一搜索：本地走真实服务，书库这一项用下面的假书库；下载队列只模拟书库的 HTTP 确认 */
        if (request.action === 'novel_search_sources') {
          return res.end(JSON.stringify({ data: { sources: [{ id: 'local', group: 'local' }, { id: 'hosted:one', group: 'custom', name: 'Test library', protocol: 'opds' }] } }));
        }
        if (request.action === 'novel_search_all' && request.source === 'hosted:one') {
          const task = { kind: 'hosted', libraryId: 'one', ref: 'result', title: 'Letters from the library' };
          return res.end(JSON.stringify({ data: { source: 'hosted:one', items: [{ source: 'hosted', group: 'custom', name: 'Test library', libraryId: 'one', id: 'result',
            title: task.title, author: '', format: 'hosted', kind: '', language: '', finished: null, workKey: 'letters', task }] } }));
        }
        if (request.action === 'novel_downloads') {
          if (request.operation === 'start') queue.push({ id: 'hosted-task', request: request.task, title: request.task.display.title, createdAt: 1 });
          if (request.operation === 'start' || request.operation === 'retry') {
            if (allowed) downloads++;
            Object.assign(queue[0], allowed ? { phase: 'done', bookId: 'result', error: '' } : { phase: 'failed', error: 'HOSTED_INSECURE' });
            if (allowed) finishDownload();
          }
          const data = { tasks: queue.map(task => ({ ...task })), concurrency: 3, active: 0 };
          return res.end(JSON.stringify({ data: request.operation === 'start' ? { task: data.tasks[0], ...data } : data }));
        }
        // The protocol responses and credential restrictions are exercised with recorded catalogs.
        if (request.action === 'novel_hosted_library') {
          let data;
          if (request.operation === 'list') data = { libraries: [{ id: 'one', name: 'Test library', protocol: 'opds' }] };
          else if (request.operation === 'httpOrigin') data = { origin: 'http://library.example' };
          else if (request.operation === 'allowHttp') { allowed = request.origin === 'http://library.example'; data = { allowed }; }
          else if (request.operation === 'download') {
            if (!allowed) throw Error('HOSTED_INSECURE');
            downloads++; finishDownload(); data = { saved: true, id: 'result' };
          } else data = { items: [{ kind: 'book', ref: 'result', title: 'Letters from the library' }] };
          return res.end(JSON.stringify({ data }));
        }
        const data = await dispatch(request, { root, db, runtime });
        return res.end(JSON.stringify({ data }));
      }
      const file = path.resolve(web, '.' + url.pathname);
      if (!file.startsWith(web + path.sep) || !fs.existsSync(file)) return res.writeHead(404).end();
      const type = { '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2' }[path.extname(file)];
      if (type) res.setHeader('Content-Type', type);
      fs.createReadStream(file).pipe(res);
    } catch (e) { res.end(JSON.stringify({ error: e.message })); }
  });
  t.after(async () => {
    try { await browser?.stop(); } finally {
      server.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 120 });
    }
  });
  await listenWeb(server); browser = await startEdge(path.join(dir, 'edge'));
  /* CI 2026-12-13 (#2237): the shelf has to be drawn within waitForReader's 5 s of the navigation, which also held loading
     novel-page.js and its imports and the shelf's first read; on a busy runner it was not, "Reader did not reach
     [data-nv-go-local]". The test now waits for the page itself: the fixture module, which awaits mountNovel, and the answer to
     the shelf's read; the empty shelf is drawn when that answer comes. */
  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port, '/fixture.mjs');
  await browser.evaluate('window.answered("novel_shelf")');
  await waitForReader(browser, '!!document.querySelector("[data-nv-go-local]")');
  await browser.evaluate('window.dropPaths(' + JSON.stringify([folder]) + ')');
  await waitForReader(browser, '!!document.querySelector("[data-nv-book]")');
  assert.equal(db.prepare('SELECT title FROM novels').get().title, 'Letters');
  await browser.evaluate('const q=document.querySelector("[data-nv-search]");q.value="Letters";q.dispatchEvent(new Event("input",{bubbles:true}));true');
  /* 书架搜索同时列出本地的书和书库里的同名书；书库用 HTTP，点了先弹确认，不同意就不下载 */
  const hostedCard = '[...document.querySelectorAll(".nv-us-version")].find(card => card.dataset.group === "custom")';
  await waitForReader(browser, '[...document.querySelectorAll(".nv-us-version")].map(card => card.dataset.group).join() === "local,custom"');
  assert.equal(await browser.evaluate(hostedCard + '.querySelector(".nv-us-edition").textContent'), 'Letters from the library');
  await browser.evaluate(hostedCard + '.querySelector(".nv-us-pick").click()');
  /* 先确认是哪一卷、哪个版本 */
  await waitForReader(browser, 'document.querySelector(\'dialog[data-nv-acquire="direct"]\')?.textContent.includes("Letters from the library")');
  await browser.evaluate('document.querySelector(\'dialog[data-nv-acquire="direct"] [data-import-action="confirm"]\').click()');
  await waitForReader(browser, hostedCard + '.dataset.phase === "failed"');
  await browser.evaluate(hostedCard + '.querySelector(".nv-us-pick").click()');
  await waitForReader(browser, 'document.querySelector("dialog[open]")?.textContent.includes("http://library.example")');
  await browser.evaluate('document.querySelector("dialog button").click()');
  await waitForReader(browser, '!document.querySelector(".remote-connections-dialog")');
  assert.equal(downloads, 0);
  await browser.evaluate(hostedCard + '.querySelector(".nv-us-pick").click()');
  await waitForReader(browser, '!!document.querySelector("dialog[open]")');
  await browser.evaluate('document.querySelector("dialog button:last-child").click()');
  await waitForReader(browser, hostedCard + '.dataset.phase === "ready"');
  await downloaded;
  assert.equal(downloads, 1);
  assert.equal(await browser.evaluate('!!document.querySelector("[data-nv-hosted]")'), false);
  await browser.evaluate('document.querySelector("[data-nv-browse-source=hosted]").click()');
  await waitForReader(browser, '!!document.querySelector(".nv-hub-sources input[value=hosted]")');
  await browser.evaluate('document.querySelector(".nv-hub-sources input[value=hosted]").click()');
  await waitForReader(browser, '!!document.querySelector("[data-hub-body] .nv-hosted-source")');
  await browser.evaluate('const f=document.querySelector("[data-hub-search]");f.elements.q.value="private letters";f.requestSubmit()');
  await waitForReader(browser, '!!document.querySelector("[data-hub-body] [data-read]")');
  for (const count of [2, 3]) {
    await browser.evaluate('document.querySelector("[data-hub-body] [data-download]").click()');
    await waitForReader(browser, '!!document.querySelector("[data-hub-body] [data-download]:enabled")');
    assert.equal(downloads, count, 'the same result can check its offline copy again');
  }
  await browser.evaluate('document.querySelector(".nv-hub-sources input[value=catalog]").click()');
  assert.equal(await browser.evaluate('document.querySelector("[data-hub-search] input").value'), '');
  assert.ok(!publicCatalog.includes('private letters'));
  await browser.evaluate('document.querySelector(".nv-hub-sources input[value=hosted]").click()');
  await waitForReader(browser, '!!document.querySelector("[data-hub-body] [data-manage]")');
  await browser.evaluate('document.querySelector("[data-manage]").click()');
  await waitForReader(browser, 'document.querySelector(".remote-connections-dialog")?.open === true');
  assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll("dialog .rc-types [data-protocol]"),b=>b.dataset.protocol)'), ['opds', 'komga', 'lanraragi']);
});
