// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const test = require('node:test');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { waitForReader } = require('./helpers/novel-reader-test.cjs');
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
  'async function api(action,params){const r=await fetch("/api",{method:"POST",body:JSON.stringify({action,...params})});const v=await r.json();if(v.error)throw Error(v.error);return v.data}',
  'await mountNovel(document.querySelector("#main"),{api,invoke,esc:s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll(String.fromCharCode(34),"&quot;"),locale:"en",toast:()=>{},isCurrent:()=>true});'
].join('\n');

test('shelf accepts a dropped directory, offers a private library beside local matches, and opens the common connection manager', { skip: !edge, timeout: 60000 }, async t => {
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-shelf-source-'));
  const root = path.join(dir, 'app'), folder = path.join(dir, 'books');
  fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, 'Letters.txt'), '猫がいます。');
  const db = openStore(root), runtime = {};
  let browser;
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(html);
      if (url.pathname === '/fixture.mjs') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(js);
      if (url.pathname === '/api') {
        let text = ''; for await (const c of req) text += c;
        const request = JSON.parse(text);
        // The protocol responses and credential restrictions are exercised with recorded catalogs.
        if (request.action === 'novel_hosted_library') {
          const data = request.operation === 'list' ? { libraries: [{ id: 'one', name: 'Test library', protocol: 'opds' }] } :
            { items: [{ kind: 'book', ref: 'result', title: 'Letters from the library' }] };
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
  await browser.send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port });
  await waitForReader(browser, '!!document.querySelector("[data-nv-go-local]")');
  await browser.evaluate('window.dropPaths(' + JSON.stringify([folder]) + ')');
  await waitForReader(browser, '!!document.querySelector("[data-nv-book]")');
  assert.equal(db.prepare('SELECT title FROM novels').get().title, 'Letters');
  await browser.evaluate('document.querySelector("[data-nv-search-toggle]").click();const q=document.querySelector("[data-nv-search]");q.value="Letters";q.dispatchEvent(new Event("input",{bubbles:true}));true');
  await waitForReader(browser, 'document.querySelector(".nv-hosted-item strong")?.textContent==="Letters from the library"');
  assert.ok(await browser.evaluate('!!document.querySelector("[data-nv-book]") && document.querySelector("[data-read]").getBoundingClientRect().bottom < innerHeight'));
  await browser.evaluate('document.querySelector("[data-nv-hosted]").click()');
  await waitForReader(browser, '!!document.querySelector(".nv-hosted-source")');
  await browser.evaluate('document.querySelector("[data-manage]").click()');
  await waitForReader(browser, 'document.querySelector(".remote-connections-dialog")?.open === true');
  assert.deepEqual(await browser.evaluate('Array.from(document.querySelector("dialog [name=protocol]").options,o=>o.value)'), ['opds', 'komga', 'lanraragi']);
});
