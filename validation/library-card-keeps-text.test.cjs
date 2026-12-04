// SPDX-License-Identifier: GPL-3.0-or-later
/* 漫画点读：点读框不盖在正在查的那一格对白上，并且完整留在窗口里（v1.4.29 实测：词条卡和选区翻译卡正好盖在对白框上，
   卡片底部的「正在播放」被截掉）。阅读页把整格对白的位置作为 keep 交给点读框（web/novel-comic.js → web/lookup-host.js），
   点读框放在它的上、下，竖排对白上下都放不下时放到左右（web/reader/modules/selection.js）。
   真实的 reader/library.html 和阅读层模块在无头 Edge 里运行，后端是替身。没装 Edge 时跳过。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const STUB = `<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(WEB, rel);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file);
    if (rel === '/reader/library.html') data = Buffer.from(String(data).replace('<head>', '<head>' + STUB));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
/* 拖选了对白里的一段（rects），整格对白是 keep：卡片落在哪、盖住了对白多少、是否整张在窗口里 */
const open = (cdp, picked, bubble) => cdp.evaluate(`(async()=>{const host=window.__megulitLibraryHost;host.close();await new Promise(r=>setTimeout(r,200));
  host.setArea({top:64});
  host.range({text:'そういう病院の目標はできるだけ多くの患者をさばく事です',start:7,end:9,rects:${JSON.stringify(picked)},keep:${JSON.stringify(bubble)}});
  await new Promise(r=>setTimeout(r,900));
  const card=document.querySelector('.megulit-selection-card');if(!card)return null;
  /* 卡片内容比半个窗口高（一句长对白的逐词分段就是这样）：垫一块 600px 的内容，再按原路重新摆放 */
  const filler=document.createElement('div');filler.style.cssText='height:600px;flex:none';card.append(filler);dispatchEvent(new Event('resize'));
  await new Promise(r=>setTimeout(r,700));
  const c=card.getBoundingClientRect(),k=${JSON.stringify(bubble)}[0];
  const cover=Math.max(0,Math.min(c.right,k.right)-Math.max(c.left,k.left))*Math.max(0,Math.min(c.bottom,k.bottom)-Math.max(c.top,k.top));
  return {card:[c.left,c.top,c.width,c.height].map(Math.round),cover:Math.round(cover),inside:c.left>=0&&c.top>=64&&c.right<=innerWidth&&c.bottom<=innerHeight,
   hidden:Math.round(card.scrollHeight-card.clientHeight)};})()`);

test('漫画点读框不盖住整格对白：放在上下，竖排对白上下放不下时放到旁边；内容高的卡片完整显示，不截在半个窗口', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-card-keep-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/reader/library.html` });
  for (let i = 0; i < 300 && !await cdp.evaluate('window.__MEGULIT_READER_READY__===true'); i++) await sleep(100);
  assert.equal(await cdp.evaluate('window.__MEGULIT_READER_READY__===true'), true, 'library.html 启动');

  /* 实测那一页右上角的对白框（四列竖排，145 px 高），查的是第二列顶上的「目標」 */
  const top = await open(cdp, [rect(1005, 146, 10, 30)], [rect(964, 145, 71, 145)]);
  assert.ok(top, '卡片打开了');
  assert.equal(top.cover, 0, '卡片不盖在这一格对白上（之前紧贴「目標」下面，盖住对白的其余部分）：' + JSON.stringify(top));
  assert.equal(top.inside, true, '整张卡片在窗口的页面区域里：' + JSON.stringify(top));
  assert.ok(top.card[3] > 500, '比半个窗口高的内容完整显示，不截在 500 px（之前底部的「正在播放」被截掉）：' + JSON.stringify(top));
  assert.equal(top.hidden, 0, '没有被截掉的内容');

  /* 页面中间一格很高的竖排对白：上面、下面都放不下一张卡片，放到旁边 */
  const middle = await open(cdp, [rect(770, 400, 14, 30)], [rect(740, 330, 90, 420)]);
  assert.equal(middle.cover, 0, '上下放不下时放到对白旁边，不盖对白：' + JSON.stringify(middle));
  assert.equal(middle.inside, true, JSON.stringify(middle));
  assert.ok(middle.card[0] >= 830 || middle.card[0] + middle.card[2] <= 740, '在对白的左边或右边：' + JSON.stringify(middle));
});
