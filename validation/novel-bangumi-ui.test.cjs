// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { startEdge } = require('./library-views-perf.cjs');

const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sheets = ['app.css', 'reception.css', 'grimoire.css', 'detail.css', 'grimoire-controls.css', 'novel.css'];
const assets = new Set([...sheets, 'novel-online.js', 'game-reception.js', 'synopsis-view.js', 'select-control.js']);
const html = `<!doctype html><html lang="zh-CN" data-theme="black"><meta charset="utf-8">
${sheets.map(file => `<link rel="stylesheet" href="/${file}">`).join('')}
<style>body{padding:28px}.nv-detail{max-width:700px}.detail-main{min-width:0}</style>
<main class="main novel-page"><div class="nv-detail"><aside class="nv-detail-side detail-main"></aside></div></main>
<script type="module">
  import { bindNovelOnline } from '/novel-online.js';
  const book = { id:'fixture', onlineSources:{ ndl:{ title:'海辺の図書館', summary:'海辺の小さな図書館をめぐる物語。', author:'高橋' } },
    onlineLookup:{ sources:{ bangumi:{status:'failed'}, ndl:{status:'matched'} } } };
  const matched = { ...book, online:{ subjectId:2229, title:'海辺の図書館', score:8, votes:25 },
    onlineLookup:{ sources:{ bangumi:{status:'matched'}, ndl:{status:'matched'} } } };
  window.bangumiCalls=[];
  let reviews = 0;
  const api = async (action, args) => {
    window.bangumiCalls.push([action,args]);
    if (action === 'novel_online_bangumi_retry') return { matched:true };
    if (action === 'novel_detail') return { book: matched };
    if (action === 'novel_online_reviews') {
      if (++reviews === 1) throw Error('REVIEW_HTTP_502');
      return {items:[{id:'1',text:'もう一度読みたい。'}],total:1,page:1,pages:1,available:true};
    }
    return {};
  };
  bindNovelOnline(document.querySelector('.nv-detail'), { book, api, esc:String, locale:'zh', isCurrent:()=>true });
  window.fixtureReady=true;
</script>`;

test('书架可主动重试 Bangumi，短评按需加载且失败后能重试', { skip: !edge && 'Edge not installed' }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-bangumi-ui-'));
  const server = http.createServer((request, response) => {
    if (request.url === '/') return response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    const file = request.url.slice(1);
    if (!assets.has(file)) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': file.endsWith('.css') ? 'text/css' : 'text/javascript; charset=utf-8' });
    fs.createReadStream(path.join(__dirname, '../web', file)).pipe(response);
  });
  let browser;
  t.after(async () => {
    server.close();
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await startEdge(path.join(temp, 'browser'));
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 680, deviceScaleFactor: 1, mobile: false });
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  async function visible(expression) {
    for (let i = 0; i < 70; i++) {
      if (await browser.evaluate(`Boolean(${expression})`).catch(() => false)) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.fail('Expected visible state: ' + expression);
  }
  await visible('window.fixtureReady');
  if (process.env.MEGULIT_BANGUMI_SCREENSHOT) {
    const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.MEGULIT_BANGUMI_SCREENSHOT, Buffer.from(shot.data, 'base64'));
  }
  const retry = 'document.querySelector("[data-nv-bangumi-retry]")';
  assert.equal(await browser.evaluate(`Boolean(${retry})`), true, 'failed metadata has a user-triggered retry');
  await browser.evaluate(`${retry}.click()`);
  await visible('document.querySelector("button[data-nv-source*=bgm]")');
  assert.deepEqual(await browser.evaluate('bangumiCalls.filter(([name])=>name.startsWith("novel_online"))'),
    [['novel_online_bangumi_retry', { id: 'fixture' }]], 'metadata recovery does not fetch reviews automatically');
  await browser.evaluate('document.querySelector("[data-review-platform=bangumi]").click()');
  await visible('document.querySelector("[data-review-retry]")');
  assert.equal(await browser.evaluate('document.querySelector(".synopsis-content").textContent.includes("図書館")'), true);
  await browser.evaluate('document.querySelector("[data-review-retry]").click()');
  await visible('document.querySelector(".review-list")?.textContent.includes("もう一度読みたい")');
});
