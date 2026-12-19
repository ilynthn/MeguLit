// SPDX-License-Identifier: GPL-3.0-or-later
/* Alt+M 的提示（「已绑定：…」或为什么没绑上）要整块画出来（店主 12-19 截图：只剩右边一小截深色圆角）。
   阅读层窗口只画上报过的区域（galHitRegions），这个提示是 gal.js 临时挂到 body 上的，没在区域名单里，于是只露出碰巧和别的区域重叠的那一截。
   真实阅读层页面在无头 Edge 里运行，在发往原生的出口截下区域。没装 Edge 时跳过。 */
'use strict';
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const entries = [];
const STUB = `<script>window.__seedState=${JSON.stringify({ 'megulit-backlog-session': JSON.stringify(entries) })};window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return window.__seedState;
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(WEB, rel);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file);
    if (rel === '/reader/index.html') data = Buffer.from(String(data).replace('<head>', '<head>' + STUB));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

test('Alt+M 的提示整块落在阅读层窗口上报的区域里', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-bind-hint-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1.25, mobile: false });
  await openAppPage(cdp, 'reader', `http://127.0.0.1:${server.address().port}/reader/index.html`);
  const r = await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');
   const b=window.__megulitChinese;const sent=[];const real=window.__megulitTranslateRequest;window.__megulitTranslateRequest=s=>{try{const m=JSON.parse(s);if(m.type==='galHitRegions')sent.push(m);}catch{}return real?.(s);};
   await w(600);b.bindHotkeyResult({type:'bindHotkeyResult',ok:true,kind:'bound',message:'已绑定：素晴らしき日々～不連続存在～'});await w(500);
   const tip=document.querySelector('.megulit-bind-hint');if(!tip)return null;const box=tip.getBoundingClientRect(),dpr=devicePixelRatio;
   const regions=sent.at(-1)?.regions||[];
   return {box:[box.left,box.top,box.right,box.bottom].map(v=>Math.round(v*dpr)),regions:regions.map(q=>[q.x,q.y,q.x+q.width,q.y+q.height])};})()`);
  assert.ok(r, '提示出现了');
  const [l, tp, rt, bt] = r.box;
  assert.ok(r.regions.some(([x, y, x2, y2]) => x <= l + 1 && y <= tp + 1 && x2 >= rt - 1 && y2 >= bt - 1),
    `提示 ${JSON.stringify(r.box)}（物理像素）整块在某个上报区域里：${JSON.stringify(r.regions)}`);
});
