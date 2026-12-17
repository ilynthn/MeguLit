// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 (owner: 右上角下载不用了吧，下面不是有下载吗): the title bar has no download icon any more. While a game downloads, pages
   without the library's status bar show the bottom pill with the title and progress; on the library the status bar's 管理下载 carries
   the numbers instead and opens the same panel. The real service and web/ run in headless Edge (temporary data folder); the
   download-site state is answered by the test, nothing is downloaded. Skipped without Edge. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const JOBS = [{ id:'run', name:'Summer Pockets.7z', status:'downloading', step:'download', received:3, total:10, speed:1048576, eta:60 },
  { id:'next', name:'CLANNAD.zip', status:'queued', received:0, total:0 }];

test('no download icon in the title bar; the bottom pill shows a running download on other pages, the library status bar carries it there and opens the panel', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-downloads-entry-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  const service = startService(root), real = service.call;
  service.call = (request, ms) => request?.action === 'remote_game_library' && request.operation === 'state' ? Promise.resolve({ destination:'D:/Games', free:5e11, jobs:JOBS }) : real(request, ms);
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  await until('!!window.__megulitTest', '页面就绪');
  for (let i = 0; i < 4; i++) { await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());1"); await sleep(300); }
  const shown = "(el=>!!el&&!el.hidden&&getComputedStyle(el).display!=='none')(document.querySelector('[data-downloads-dock]'))";

  await until(`${shown}&&document.querySelector('[data-downloads-dock] strong').textContent==='Summer Pockets'`, '首页底部的下载胶囊');
  assert.equal(await edge.evaluate("document.querySelectorAll('.titlebar [data-top-downloads], .titlebar .dl-entry, .titlebar [aria-label=\"下载\"]').length"), 0, '顶栏没有下载图标');
  assert.equal(await edge.evaluate("document.querySelector('[data-downloads-dock] small').textContent"), '30% · 1 MB/s · 等 1 项');

  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-statusbar [data-downloads]')", '作品库底栏');
  assert.equal(await edge.evaluate(shown), false, '作品库里底栏就是入口，胶囊让开');
  /* 下载时底栏的「管理下载」换成正在下的那部和进度、速度 */
  assert.equal(await edge.evaluate("getComputedStyle(document.querySelector('.lm-statusbar [data-downloads]'),'::after').content"), '"Summer Pockets · 30% · 1 MB/s · 等 1 项"');
  assert.equal(await edge.evaluate("getComputedStyle(document.querySelector('.lm-statusbar [data-downloads] > span')).display"), 'none', '下载时不再写「管理下载」');
  await edge.evaluate("document.querySelector('.lm-statusbar [data-downloads]').click();1");
  await until("!!document.querySelector('dialog.dl-panel[open] .dl-task[data-id=\"run\"]')", '管理下载打开下载面板');
  /* 2026-12-16 (owner: 好丑呀): a page under the top bar, not a box on the page; the running game on top, the queue under it */
  assert.equal(await edge.evaluate("document.querySelector('dialog.dl-panel [data-dl-hero]:not([hidden]) .dl-task').dataset.id+'|'+[...document.querySelectorAll('dialog.dl-panel .dl-group:not([hidden]) h3')].map(h=>h.firstChild.textContent).join()"), 'run|排队中');
  /* the title bar and the page's open animation settle a frame or two after the dialog appears */
  await until("(()=>{const d=document.querySelector('dialog.dl-panel').getBoundingClientRect(),t=document.querySelector('.titlebar').getBoundingClientRect();return Math.abs(d.top-t.bottom)<=1})()", '下载页贴着顶栏下沿');
  assert.equal(await edge.evaluate("(()=>{const d=document.querySelector('dialog.dl-panel').getBoundingClientRect(),t=document.querySelector('.titlebar').getBoundingClientRect();return [Math.round(d.left),Math.round(d.width)===innerWidth,Math.abs(d.top-t.bottom)<=1,Math.round(d.bottom)===innerHeight].join()})()"), '0,true,true,true', '整页：贴着顶栏下沿铺满窗口');
  /* owner 12-16 (库「最近」全黑): no solid ground over the user's background; it shows through and darkens downwards, the page under it is hidden */
  const ground = "(()=>{const s=getComputedStyle(document.querySelector('dialog.dl-panel'));return [s.backgroundColor,/^linear-gradient\\(rgba\\(0, 0, 0, 0\\)/.test(s.backgroundImage),!/url\\(/.test(s.backgroundImage),getComputedStyle(document.querySelector('#main')).visibility,getComputedStyle(document.querySelector('.app-backdrop')).visibility].join('|')})()";
  assert.equal(await edge.evaluate(ground), 'rgba(0, 0, 0, 0)|true|true|hidden|visible', '自定义背景透出来往下压暗，下面的页面藏起来');
  await edge.evaluate("document.querySelector('dialog.dl-panel [data-dl-close]').click();1");
  await until("!document.querySelector('dialog.dl-panel')", '关闭下载页');
  assert.equal(await edge.evaluate("getComputedStyle(document.querySelector('#main')).visibility"), 'visible', '关掉后页面回来');
});
