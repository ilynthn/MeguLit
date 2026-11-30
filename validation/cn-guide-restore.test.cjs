// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const childProcess = require('node:child_process');
const { openStore } = require('../services/store.cjs');
const { startEdge } = require('./library-views-perf.cjs');

test('the game detail guide clears after Japanese restoration and stays clear when reopened', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-cn-guide-restore-'));
  let server, browser;
  t.after(async () => {
    server?.close();
    try {
      await browser?.stop();
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
    }
  });
  process.env.MEGULIT_ROOT = process.env.MEGULIT_WORK = root;
  process.env.MEGULIT_OFFLINE = '1';
  const { dispatch } = require('../services/bridge.cjs');
  // Simulate only the native process query. File exchange, library writes and guide reads run normally.
  t.mock.method(childProcess, 'execFileSync', (file, args, options) => {
    if (path.basename(file) === 'GameProcess.exe' && args[0] === '--patch-check') return 'absent';
    return execFileSync(file, args, { ...options, windowsHide: true });
  });
  const swap = require('../services/patch-swap.cjs');
  t.mock.method(require('../services/text-source-worker.cjs'), 'run', async () => ({ hasPairs: false }));
  t.mock.method(require('../services/torch-receive.cjs'), 'enqueue', () => {});

  function write(relative, value) {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, value);
    return file;
  }
  const db = openStore(root);
  for (const id of ['swap', 'standalone', 'translated']) {
    const dir = path.join('games', id, 'WHITE ALBUM2');
    const backup = path.join(dir, '汉化补丁备份', 'wa2_chspatch_v2.00');
    const japanese = write(path.join(dir, 'WA2.exe'), id === 'swap' ? 'patched exe' : 'Japanese exe');
    write(path.join(dir, 'script.pak'), id === 'swap' ? 'Chinese script' : 'Japanese script');
    write(path.join(backup, 'WA2.exe'), 'Japanese exe');
    write(path.join(backup, 'script.pak'), 'Japanese script');
    const chinese = id === 'swap' ? japanese : write(path.join(dir, 'WA2_chs.exe'), 'Chinese exe');
    db.prepare('INSERT INTO games(id,title,executable,original) VALUES(?,?,?,?)').run(
      id, 'WHITE ALBUM2', id === 'standalone' ? japanese : chinese,
      JSON.stringify({ library: { dir: path.dirname(japanese), engine: 'Leaf', contentLanguage: 'zh' } }),
    );
  }
  db.close();
  write('data/config/original-text.json', JSON.stringify({ swap: { status: 'chinese-only' } }));

  const web = path.resolve(__dirname, '../web');
  server = http.createServer(async (req, res) => {
    if (req.method === 'POST' && req.url === '/api') {
      try {
        const request = JSON.parse(await Array.fromAsync(req).then(chunks => Buffer.concat(chunks).toString()));
        res.end(JSON.stringify(await dispatch(request)));
      } catch (error) {
        res.writeHead(500).end(error.message);
      }
      return;
    }
    if (req.url === '/') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      return res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/detail.css"><main></main><p role="status" id="toast"></p>');
    }
    if (!['/cn-version-guide.js', '/launch-feedback.js', '/detail.css'].includes(req.url)) return res.writeHead(404).end();
    res.setHeader('content-type', req.url.endsWith('.css') ? 'text/css' : 'text/javascript');
    res.end(fs.readFileSync(path.join(web, req.url)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  const result = await browser.evaluate(`(async () => {
    const { mountCnGuide } = await import('/cn-version-guide.js');
    const main = document.querySelector('main'), toast = document.querySelector('#toast');
    let read;
    function api(action, args) {
      const response = fetch('/api', { method: 'POST', body: JSON.stringify({ action, ...args }) }).then(async r => {
        if (!r.ok) throw Error(await r.text());
        return r.json();
      });
      if (action === 'cn_version_guide') read = response;
      return response;
    }
    function currentView() {
      const card = main.querySelector('.cn-guide');
      return getComputedStyle(card).display === 'none' ? null : {
        title: card.querySelector('h2').textContent,
        actions: [...card.querySelectorAll('[data-cn-fix]')].map(button => button.dataset.cnFix),
      };
    }
    async function open(id) {
      main.innerHTML = '<h1>WHITE ALBUM2</h1>';
      mountCnGuide({ host: main.firstElementChild, id, api, locale: 'zh', esc: String, toast: text => { toast.textContent = text; } });
      await read;
      return currentView();
    }
    async function click(action) {
      const button = main.querySelector('[data-cn-fix="' + action + '"]');
      if (!button) return null;
      await button.onclick();
      await read;
      return { toast: toast.textContent, view: currentView() };
    }
    const standalone = await open('standalone'), noOp = await click('swap');
    const translated = await open('translated'), chosen = await click('exe');
    const before = await open('swap'), after = await click('swap');
    window.reopen = async () => ({ swap: await open('swap'), translated: await open('translated') });
    return { standalone, noOp, translated, chosen, before, after };
  })()`);

  const reopen = await browser.evaluate('window.reopen()');
  const swapped = path.join(root, 'games', 'swap', 'WHITE ALBUM2');
  assert.equal(fs.readFileSync(path.join(swapped, 'script.pak'), 'utf8'), 'Japanese script');
  assert.equal(fs.readFileSync(path.join(swapped, 'script.pak' + swap.SUFFIX), 'utf8'), 'Chinese script');
  assert.ok(fs.existsSync(path.join(swapped, '汉化补丁备份', 'wa2_chspatch_v2.00', 'WA2.exe')));

  await t.test('Japanese standalone launcher does not get a swap button from its backup folder', () => {
    assert.deepEqual({ initial: result.standalone, afterClick: result.noOp }, { initial: null, afterClick: null });
  });
  await t.test('Chinese standalone launcher offers the Japanese program and clears the guide after selection', () => {
    assert.match(result.translated.title, /这是汉化版/);
    assert.ok(result.translated.actions.includes('exe'));
    assert.ok(!result.translated.actions.includes('swap'));
    assert.deepEqual(result.chosen, { toast: '已换成日文原版', view: null });
  });
  await t.test('a same-path swap hides the warning even with the old Chinese script verdict on disk', () => {
    assert.match(result.before.title, /这是汉化版/);
    assert.ok(result.before.actions.includes('swap'));
    assert.deepEqual(result.after, { toast: '已换成日文原版', view: null });
    assert.equal(reopen.swap, null);
  });
  assert.equal(reopen.translated, null);
});
