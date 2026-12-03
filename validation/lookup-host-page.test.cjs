// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架 / 漫画 / 日报的点读层（web/lookup-host.js）在阅读页里的表现（#1766 审查）：
   全屏阅读时点读层要跟着全屏元素、压在阅读器上面；卡片和设置面板收起后键盘焦点还给阅读页。
   无头 Edge 里跑真实的 lookup-host.js，点读层的内容换成一页最小的替身。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const web = path.join(__dirname, '..', 'web');
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
/* 点读层的替身：一个能拿到焦点的按钮，接口同 library-bootstrap.js 的 __megulitLibraryHost */
const layer = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:transparent"><button id="inside">x</button><script>
  const closed = new Set(), menu = new Set(); let open = false;
  window.loadedAt = performance.now() + Math.random();
  window.__megulitLibraryHost = { solid: () => false, setContext() {}, setArea() {}, capsule() {}, menuOpen: () => false, closeMenu() {},
    word: async request => { open = true; return { start: request.position, end: request.position + 1 }; }, range() { open = true; },
    isOpen: () => open, close() { if (!open) return; open = false; for (const fn of closed) fn(); },
    onClosed: fn => { closed.add(fn); }, onMenuClosed: fn => { menu.add(fn); }, menuClosed() { for (const fn of menu) fn(); } };
  parent.dispatchEvent(new parent.CustomEvent('megulit-lookup-host', { detail: { ready: true } }));
</script>`;
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><meta charset="utf-8"><body><div id="reader" tabindex="0" style="height:300px">本文</div>');
  if (url === '/reader/library.html') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(layer);
  if (url === '/lookup-host.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(fs.readFileSync(path.join(web, 'lookup-host.js')));
  res.writeHead(404).end();
});

test('点读层：压在全屏阅读器上面、跟进原生全屏元素；收起后焦点回到阅读页', { skip: !hasEdge && 'Edge not installed', timeout: 60000 }, async t => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-lookup-layer-'));
  let browser;
  t.after(async () => { server.close(); try { await browser?.stop(); } finally { await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await startEdge(profile);
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await new Promise(resolve => setTimeout(resolve, 300));
  const result = await browser.evaluate(`(async () => {
    const { lookupHost } = await import('/lookup-host.js');
    const rects = [{ left: 10, top: 10, right: 30, bottom: 30, width: 20, height: 20 }];
    await lookupHost.word({ text: '本文', position: 0, rects });
    const frame = document.querySelector('iframe.mg-lookup-host'), layer = () => frame.contentWindow;
    const out = { zIndex: Number(getComputedStyle(frame).zIndex), parent: frame.parentNode === document.body };

    /* 点了卡片里的按钮：焦点进了点读层；卡片收起后要回到阅读页 */
    let keys = 0;
    addEventListener('keydown', () => { keys++; });
    layer().document.querySelector('#inside').focus();
    out.focusInside = document.activeElement === frame;
    layer().__megulitLibraryHost.close();
    out.focusAfterCard = document.activeElement !== frame;
    /* 设置面板收起也一样 */
    layer().document.querySelector('#inside').focus();
    layer().__megulitLibraryHost.menuClosed();
    out.focusAfterMenu = document.activeElement !== frame;

    /* 浏览器原生全屏只画全屏元素：点读层跟进去，退出全屏再回到 body */
    const reader = document.querySelector('#reader'), mark = layer().loadedAt;
    let full = reader;
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => full });
    document.dispatchEvent(new Event('fullscreenchange'));
    const moved = document.querySelector('iframe.mg-lookup-host');
    out.insideFullscreen = moved?.parentNode === reader;
    out.keptWithoutReload = typeof reader.moveBefore !== 'function' || moved.contentWindow.loadedAt === mark;
    full = null;
    document.dispatchEvent(new Event('fullscreenchange'));
    out.backOnBody = document.querySelector('iframe.mg-lookup-host')?.parentNode === document.body;
    return out;
  })()`);
  assert.ok(result.zIndex > 2147483000, '层级高过 body > .nr-host.nr-fullscreen 的 2147483000：' + result.zIndex);
  assert.equal(result.parent, true);
  assert.equal(result.focusInside, true, '测试前提：焦点确实进了点读层');
  assert.equal(result.focusAfterCard, true, '卡片收起后焦点不留在点读层里');
  assert.equal(result.focusAfterMenu, true, '设置面板收起后焦点不留在点读层里');
  assert.equal(result.insideFullscreen, true, '原生全屏时点读层在全屏元素里面');
  assert.equal(result.keptWithoutReload, true, '搬进全屏元素不重载点读层');
  assert.equal(result.backOnBody, true);
  /* 全屏阅读器的层级确实是那个数：改了要一起改 */
  assert.match(fs.readFileSync(path.join(web, 'novel.css'), 'utf8'), /body > \.nr-host\.nr-fullscreen \{[^}]*z-index: 2147483000/);
});
