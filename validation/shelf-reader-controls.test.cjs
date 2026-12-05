// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架阅读页的控件（店主 2026-12-06：「右下角两个控件也是太乱了完全不知道该干啥 书架这边的胶囊控件 可以参考现在右下角控件设计
   把我们两个设计和可以调整的功能结合一下」）：书页上原来有两套控件，点读层的胶囊（翻译 / 学习 / 语音 / MeguLit / 外观 / 收起）
   浮在书页上，阅读菜单在右下角，各管各的。现在合成一套：胶囊的入口并进阅读菜单的「点读设置」，书页上不再另外浮胶囊。
   真实的 PDF 阅读页（novel-pdf-reader.js）、点读层（lookup-host.js + reader/library.html）在无头 Edge 里运行，书库是临时目录。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const stream = (content, properties = '') => '<< ' + properties + ' /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream';
function samplePdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Count 2 /Kids [3 0 R 5 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 280] /Contents 4 0 R >>', stream('0.92 0.9 0.86 rg 0 0 200 280 re f'),
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 280] /Contents 6 0 R >>', stream('0.3 0.3 0.4 rg 0 0 200 280 re f')];
  let pdf = '%PDF-1.4\n'; const offsets = [];
  objects.forEach((object, i) => { offsets.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + object + '\nendobj\n'; });
  const xref = pdf.length, size = objects.length + 1;
  return pdf + 'xref\n0 ' + size + '\n0000000000 65535 f \n' + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Root 1 0 R /Size ' + size + ' >>\nstartxref\n' + xref + '\n%%EOF\n';
}
const STUB = `<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message'){const m=r.message||{};if(m.type==='v4')return {replies:[{method:'v4Deliver',args:[m.id,m.action==='aivisSpeakers'?[]:{}]}]};return {replies:[]};}
  return {};}return null;}};</script>`;
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };

/* 主窗口的点读层里：浮在书页上的胶囊看不看得见；设置面板开在哪一页 */
const LAYER = `(()=>{const d=document.querySelector('iframe.mg-lookup-host')?.contentDocument;if(!d)return null;const cap=d.querySelector('#mg-cap');
 const seen=n=>!!n&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden'&&Number(getComputedStyle(n).opacity)>0.05;
 const dialog=d.querySelector('.megulit-cn-dialog[open]');return {capsule:seen(cap),menu:dialog?dialog.dataset.menuTab:null};})()`;
const MENU = `(()=>{const list=document.querySelector('[data-reader-menu]');const tools=[...document.querySelectorAll('[data-reader-menu] [data-lookup-tab]')];
 return {open:!!list&&!list.hidden,tools:tools.map(b=>b.dataset.lookupTab+':'+b.textContent.trim())};})()`;

test('书架阅读页只有一套控件：点读设置并进阅读菜单，书页上不再另浮胶囊', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-shelf-controls-')), db = openStore(root);
  const call = (action, params) => dispatch({ action, ...params }, { root, db });
  const file = path.join(root, 'sample.pdf'); fs.writeFileSync(file, samplePdf(), 'latin1');
  const { imported: [{ id }] } = await call('novel_import', { paths: [file] });
  const server = http.createServer(async (req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel === '/') { res.setHeader('content-type', TYPES['.html']); return res.end('<!doctype html><meta charset=utf-8><link rel="stylesheet" href="/daily.css"><link rel="stylesheet" href="/novel.css"><style>:root{color-scheme:dark}html,body{margin:0;height:100%}#host{position:fixed;inset:0}#host>.nv-pdf{height:100%;width:100%}body [hidden]{display:none!important}</style><div id="host"></div><script type="module" src="/fixture.mjs"></script>'); }
    if (rel === '/fixture.mjs') {
      res.setHeader('content-type', TYPES['.js']);
      return res.end(`import {openPdfReader} from '/novel-pdf-reader.js';const api=async(action,args)=>{const r=await fetch('/api',{method:'POST',body:JSON.stringify({action,...args})});if(!r.ok)throw Error(await r.text());return r.json()};
openPdfReader(document.querySelector('#host'),{api,id:${JSON.stringify(id)},esc:String,locale:'zh',title:'sample',format:'pdf',toast:()=>{},windowAction:async()=>{},beforeExit:()=>{},onExit:()=>{}});`);
    }
    if (rel === '/api') {
      const chunks = []; for await (const data of req) chunks.push(data);
      const { action, ...args } = JSON.parse(Buffer.concat(chunks)); res.setHeader('content-type', 'application/json');
      if (action === 'novel_comic_ocr') return res.end(JSON.stringify({ available: true, regions: [] }));
      try { return res.end(JSON.stringify(await call(action, args))); } catch (error) { res.statusCode = 500; return res.end(String(error.message)); }
    }
    const target = path.join(WEB, rel);
    if (!target.startsWith(WEB) || !fs.existsSync(target) || !fs.statSync(target).isFile()) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(target);
    if (rel === '/reader/library.html') data = Buffer.from(String(data).replace('<head>', '<head>' + STUB));
    res.writeHead(200, { 'content-type': TYPES[path.extname(target)] || 'application/octet-stream' }); res.end(data);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const cdp = await startEdge(path.join(root, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); db.close?.(); await sleep(300); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  let layer = null;
  for (let i = 0; i < 150 && !(layer = await cdp.evaluate(LAYER).catch(() => null))?.capsule && !await cdp.evaluate(`!!document.querySelector('iframe.mg-lookup-host')?.contentWindow?.__MEGULIT_READER_READY__`).catch(() => false); i++) await sleep(100);
  await sleep(2500);
  layer = await cdp.evaluate(LAYER);
  assert.ok(layer, '点读层挂上了');
  assert.equal(layer.capsule, false, '书页上不再另外浮一个点读胶囊');

  const click = async selector => {
    const at = await cdp.evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n)return null;const b=n.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`);
    assert.ok(at, '找到 ' + selector);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
  };
  await click('.nr-menu-trigger'); await sleep(800);
  const menu = await cdp.evaluate(MENU);
  assert.equal(menu.open, true, '阅读菜单打开了');
  assert.deepEqual(menu.tools, ['translate:翻译', 'learn:学习', 'voice:语音', 'misc:外观'], '阅读菜单里有点读设置的四个入口');

  await click('[data-reader-menu] [data-lookup-tab=voice]'); await sleep(1500);
  assert.equal((await cdp.evaluate(MENU)).open, false, '点了以后阅读菜单收起');
  assert.equal((await cdp.evaluate(LAYER)).menu, 'voice', '点读设置面板开在「语音」页');
});
