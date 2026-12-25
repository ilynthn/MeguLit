// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 (a visual novel with full-screen pages on an engine of its own, restarted after it had been learned): the graphics layer left the
   first sentence out of the game's picture and named its places, and MeguLit's stood at the bottom of the window until a second sentence came:
   the game is one that writes whole pages, so its lines go to the reader as engine 'nvl' and were stacked in the text box, places or not.
   The real reader page in headless Edge, with the messages of that start. */
process.env.MEGULIT_RELAY_BASE ??= 'off';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { openAppPage } = require('./helpers/edge-page-ready.cjs'), { startEdge } = require('./library-views-perf.cjs');
const hasEdge = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p => p && fs.existsSync(p));
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(r => setTimeout(r, ms));
const STUB = `<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(WEB, rel);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { if (/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(''); } res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file); if (rel === '/reader/index.html') data = Buffer.from(String(data).replace('<head>', '<head>' + STUB));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}
const FIRST = '　雨はまだ降り続いていた。', NEXT = '　傘はもう要らないらしい。';
const row = (text, y) => [...text.trim()].map((_, i) => [364 + i * 42, y, 42, 42]);

test('a game of full-screen pages: once its lines come with their places they stand there, the first one too', { skip: !hasEdge && 'Edge not installed', timeout: 60000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-flow-places-')), server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { await cdp?.stop(); server?.close(); await sleep(400); try { fs.rmSync(temp, { recursive: true, force: true }); } catch {} });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  const start = async on => {
    await openAppPage(cdp, 'reader', `http://127.0.0.1:${server.address().port}/reader/index.html?${on}`);
    await cdp.evaluate(`(()=>{const b=__megulitChinese,P=window.MeguLitProfile,get=P?.get?.bind(P);window.MeguLitProfile={...P,get:(k,d)=>k==='page.placesOverFlow'?${on}:get?get(k,d):d};
      __megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation',coverEnabled:true});
      b.galLayout({clientX:0,clientY:0,clientWidth:1920,clientHeight:1080,readerX:392,readerY:837,readerWidth:1152,readerHeight:200,surfaceWidth:1920,surfaceHeight:1080});
      b.restoreGalSettings({display:'bilingual',translationBlur:false,furigana:false});b.textPlaceMode({on:true,game:'1'});})()`);
  };
  const source = (text, n) => cdp.evaluate(`__megulitChinese.galStatus(${JSON.stringify({ hookActive: true, hookSource: text, hookSequence: n, hookSourceEngine: 'nvl' })})`);
  const place = (text, y, id) => cdp.evaluate(`__megulitChinese.textPlace(${JSON.stringify({ type: 'textPlace', id, engine: 'gpu', text: text.trim(), rects: row(text, y), client: [1920, 1080] })})`);
  const stands = async () => { await sleep(700); return cdp.evaluate(`(()=>{const c=[...document.querySelectorAll('.sentence-window .char-token')].filter(e=>e.textContent.trim()&&e.getBoundingClientRect().width>0),r=c[0]?.getBoundingClientRect();
    return {text:c.map(e=>e.textContent).join(''),x:Math.round(r?.left??-1),y:Math.round(r?.top??-1)};})()`); };
  const at = (s, text, y) => { assert.equal(s.text, text.trim()); assert.ok(Math.abs(s.x - 364) < 30 && Math.abs(s.y - y) < 40, 'on its place 364,' + y + ': ' + JSON.stringify(s)); };

  await start(true);
  await source(FIRST, 1); await place(FIRST, 422, 'gpu:1'); at(await stands(), FIRST, 422);
  await source(NEXT, 2); await place(NEXT, 170, 'gpu:2'); at(await stands(), NEXT, 170);

  await start(false);
  await source(FIRST, 1); await place(FIRST, 422, 'gpu:1');
  const kernel = await stands(); assert.ok(kernel.y > 600, 'without page.placesOverFlow the page is stacked in the text box, as before: ' + JSON.stringify(kernel));
});
