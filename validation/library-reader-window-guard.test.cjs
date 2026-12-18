// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 书架阅读页里嵌的点读层（reader/library.html）是主窗口里的一层 iframe：阅读层模块发的窗口命令（最小化、隐藏、移出任务栏、
   window_action 进覆盖层）在这里会落到 MeguLit 主窗口身上。library-bootstrap.js 原来只在自己的 invoke 上把它们换成空操作，
   后加载的 native-transport.js 把 __megulitNativeInvoke 换回原始 invoke，interface-mode-host.js 拿它重建 __megulitInvoke，
   任务栏同步又直接调 __TAURI_INTERNALS__.invoke，三条路都绕过了过滤。
   这里在无头 Edge 里加载真实的 library.html 和全部阅读层模块。替身的 __TAURI_INTERNALS__.invoke 和真的 Tauri 2 一样走
   fetch('http://ipc.localhost/<命令>')，最底下的 fetch 记下真正发出页面的命令；模块全部加载后从各条路发窗口命令，
   断言一条都没有发出去。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderHost } = require('./helpers/novel-reader-test.cjs');

const web = path.join(__dirname, '..', 'web');
const edgeInstalled = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe']
  .some(file => file && fs.existsSync(file));

/* 原生一侧的替身：window.sent 记下所有到达 IPC 的命令；service 按点读层启动要的几个动作回话 */
const NATIVE_STUB = `<script>(() => {
 window.sent = [];
 const answer = (cmd, args) => { if (cmd !== 'service') return null; const r = args && args.request || {};
  if (r.action === 'home') { window.preferencesOnly = r.preferencesOnly === true; return { preferences: { language: 'zh', themeMode: 'dark' } }; }
  if (r.action === 'ui_state') return {}; if (r.action === 'reader_bootstrap') return { engines: {}, native: {} };
  if (r.action === 'reader_message') return { replies: [] }; return {}; };
 window.fetch = async (input, init = {}) => { const url = new URL(typeof input === 'string' ? input : input.url);
  if (url.hostname !== 'ipc.localhost') throw Error('unexpected fetch ' + url);
  const cmd = decodeURIComponent(url.pathname.slice(1)), args = JSON.parse(init.body || '{}'); window.sent.push(cmd);
  return new Response(JSON.stringify(answer(cmd, args)), { headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' } }); };
 window.__TAURI_INTERNALS__ = { transformCallback: () => 1, unregisterCallback() {}, runCallback() {},
  invoke: async (cmd, args = {}) => { const r = await fetch('http://ipc.localhost/' + encodeURIComponent(cmd), { method: 'POST', body: JSON.stringify(args), headers: { 'Content-Type': 'application/json' } });
   const value = await r.json(); if (r.headers.get('Tauri-Response') !== 'ok') throw value; return value; } };
})();</script>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/reader/library.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(fs.readFileSync(path.join(web, 'reader', 'library.html'), 'utf8').replace('<head>', '<head>' + NATIVE_STUB));
    return;
  }
  const file = path.join(web, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

test('书架点读层：阅读层模块全部加载后，任何一条路发的窗口命令都到不了主窗口', { skip: !edgeInstalled && 'Edge not installed', timeout: 120000 }, async () => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'library-window-guard-'));
  let browser;
  const ev = expression => browser.evaluate(expression);
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await openReaderHost(browser, `http://127.0.0.1:${server.address().port}/reader/library.html`);
    assert.ok(await ev(`window.sent.includes('service')`), '替身记录到了正常的服务调用');
    assert.deepEqual(await ev(`[window.preferencesOnly, localStorage.getItem('megulit-ui-language')]`), [true, 'zh'], '文库只取外观设置，保留语言');

    await ev(`(async () => {
      await window.__megulitNativeInvoke('plugin:window|minimize', { label: 'main' });
      await window.__megulitNativeInvoke('window_action', { action: 'minimize' });
      await window.__megulitInvoke('plugin:window|hide', { label: 'main' });
      await window.__megulitInvoke('window_action', { action: 'enter_overlay' });
      await window.__megulitInvoke('reader_connect', {});
      await window.__TAURI_INTERNALS__.invoke('plugin:window|set_skip_taskbar', { label: 'main', value: true });
      return 1; })()`);
    // The host can acknowledge a switch without painting another frame. Wait for a fresh
    // notification in each direction, so a stale state or a command that never ran cannot pass.
    async function switchMode(mode, hidden, limit) {
      const result = await ev(`new Promise((resolve, reject) => {
        const previous = window.__megulitTaskbarState;
        const timer = setTimeout(() => reject(Error('Missing taskbar acknowledgement: ${mode}')), ${limit});
        Object.defineProperty(window, '__megulitTaskbarState', {
          configurable: true,
          get: () => previous,
          set(state) {
            const elapsed = performance.now() - start;
            clearTimeout(timer);
            delete window.__megulitTaskbarState;
            window.__megulitTaskbarState = state;
            resolve({ state, elapsed });
          }
        });
        const start = performance.now();
        window.__megulitMode.set('${mode}');
      })`);
      assert.deepEqual(result.state, { hidden, applied: true });
      assert.ok(result.elapsed <= limit, `${mode} 确认耗时 ${result.elapsed} ms，超过 ${limit} ms`);
    }
    await switchMode('translation', true, 1000);
    await switchMode('normal', false, 300);
    assert.deepEqual(await ev(`window.sent.filter(cmd => cmd.startsWith('plugin:window|') || ['window_action', 'reader_connect'].includes(cmd))`), [],
      '窗口命令不能离开书架点读层');
  } finally {
    await browser?.stop().catch(() => {});
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
