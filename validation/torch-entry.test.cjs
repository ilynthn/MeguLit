// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 (user): 传火碑 left the top bar for an icon button in the library toolbar, beside 统计. The route is the same, so the hall
   still opens; the top bar keeps its other tabs. Real page and service in headless Edge, three languages for the tooltip. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startService,startWeb,startEdge } = require('./library-views-perf.cjs');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const edge = [process.env.MEGULIT_EDGE,...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '','Microsoft/Edge/Application/msedge.exe'))].some(p=>p && fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('传火碑: not in the top bar, an icon button in the library toolbar opens the hall', { skip:!edge, timeout:240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'torch-entry-')), root = path.join(temp,'root');
  fs.mkdirSync(root);
  const service = startService(root);
  let web, browser;
  t.after(async () => { await browser?.stop(); web?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp,{ recursive:true,force:true,maxRetries:10,retryDelay:300 }); } catch {} });
  web = await startWeb(service); browser = await startEdge(path.join(temp,'edge'));
  await openAppPage(browser,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
  const until = async (js, what) => { for (let i = 0; i < 160; i++) { if (await browser.evaluate(js).catch(() => false)) return; await sleep(250); } assert.fail('没有等到：' + what); };
  /* 顶栏 v6 把「历史」挪到第一行的文字入口（titlebar-menu.js 异步挪），这里只看主导航里其余的标签，历史在顶栏里就行 */
  const top = JSON.parse(await browser.evaluate(`JSON.stringify([...document.querySelectorAll('.top-tabs-main [data-route]')].map(b => b.dataset.route).filter(r => r !== 'history'))`));
  assert.deepEqual(top,['home','library','novel','learning','leaderboard','daily'],'传火碑 is gone from the top bar');
  assert.equal(await browser.evaluate(`!!document.querySelector('.titlebar [data-route=history]')`),true);
  assert.equal(await browser.evaluate(`[...document.querySelectorAll('.titlebar [data-route], header [data-route]')].some(b => b.dataset.route === 'torch')`),false);
  await browser.evaluate("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()});window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#torch-entry')",'library toolbar');
  const button = JSON.parse(await browser.evaluate(`JSON.stringify((() => { const b = document.querySelector('#torch-entry'), toolbar = b.parentElement;
    return { title:b.title, label:b.getAttribute('aria-label'), svg:!!b.querySelector('svg'), after:b.previousElementSibling?.id, group:[...toolbar.children].map(c => c.id).filter(Boolean) }; })())`));
  assert.deepEqual([button.title,button.label,button.svg,button.after],['传火碑','传火碑',true,'adaptation-overview'],'an icon beside 统计 with 传火碑 as its tooltip');
  await browser.evaluate("document.querySelector('#torch-entry').click();1");
  await until("document.querySelector('main.torch-page') || document.querySelector('.torch-monument')",'the hall opens');
  assert.equal(await browser.evaluate(`document.querySelector('[data-route=library]').getAttribute('aria-current')`),'page','the library tab stays lit inside the hall');
  const source = fs.readFileSync(path.join(__dirname,'..','web','app.js'),'utf8');
  assert.match(source,/torchLabel=\(\)=>\(\{zh:'传火碑',ja:'継火の碑',en:'Monument'\}\)/,'the tooltip has three languages');
});
