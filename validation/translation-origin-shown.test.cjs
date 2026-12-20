// SPDX-License-Identifier: GPL-3.0-or-later
/* 点读框底下的「本句译文来源」要写出这句译文真正的来路（店主 12-19：不管什么情况都显示「未知」）。
   服务把来源（source / provider / cached）跟在译文回包的最后一个参数里；对话记录为了把译文记进记录，给 deliver 包了一层，
   只转了前四个参数，来源在那一步丢了。真实阅读层页面在无头 Edge 里运行，译文回包照服务的样子送进来。没装 Edge 时跳过。 */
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

const CASES = [
  { jp: 'ちなみに月曜なら白色なんだろ。', tr: '顺便一提，星期一的话就是白色吧。', ctx: { source: 'patch' }, want: '本句译文来源 · 补丁' },
  { jp: '火曜は赤だったかな。', tr: '星期二是红色来着吧。', ctx: { source: 'local', provider: 'Sakura' }, want: '本句译文来源 · 本地模型 · Sakura' },
  { jp: '水曜はたぶん青だ。', tr: '星期三大概是蓝色。', ctx: { source: 'mt', provider: 'Google', cached: true }, want: '本句译文来源 · 缓存 · 机器翻译 · Google' },
];

test('点读框的「本句译文来源」写出译文回包带来的来源（补丁、本地模型、缓存的机翻）', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-origin-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await openAppPage(cdp, 'reader', `http://127.0.0.1:${server.address().port}/reader/index.html`);
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');window.__reqs=[];const real=window.__megulitTranslateRequest;
   window.__megulitTranslateRequest=s=>{try{const m=JSON.parse(s);if(m.id&&m.text)window.__reqs.push(m);}catch{}return real?.(s);};
   b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});return 1;})()`);
  let seq = 3;
  for (const c of CASES) {
    const shown = await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const b=window.__megulitChinese;const jp=${JSON.stringify(c.jp)};
     b.galStatus({hookActive:true,dialogVisible:true,hookSequence:${seq++},hookSourceOrigin:'live',hookSource:jp});await w(700);
     const q=[...window.__reqs].reverse().find(m=>m.text===jp);if(!q)return 'no translation request for '+jp;
     /* the service's reply: reader.cjs reply('deliver', id, text, false, '', {target, source, provider, cached}) */
     b.deliver(q.id,${JSON.stringify(c.tr)},false,'',{target:b.translationTarget(),...${JSON.stringify(c.ctx)}});await w(200);
     b.openLocalSelection({text:jp,start:0,end:2},{left:400,top:300,bottom:330});await w(500);
     const o=document.querySelector('.megulit-selection-card .megulit-translation-origin')?.textContent||'no card';b.closeLocalSelection();await w(200);return o;})()`);
    assert.equal(shown, c.want, `${c.jp} 的译文来源`);
  }
  /* 兄弟入口：对话记录里早先那一行（当前台词已经换了）上打开的点读框，写的是那一行自己译文的来源 */
  const fromLog = await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const b=window.__megulitChinese;
   setTimeout(()=>dispatchEvent(new CustomEvent('megulit-region-applied',{detail:{surfaceWidth:innerWidth,surfaceHeight:innerHeight}})),0);
   b.openBacklog();await w(1200);const row=[...document.querySelectorAll('.megulit-log-src')].find(n=>n.__logText===${JSON.stringify(CASES[0].jp)});if(!row)return 'no log row';
   const range=document.createRange();const chars=row.querySelectorAll('.char-token');range.setStartBefore(chars[0]);range.setEndAfter(chars[1]);
   b.openLocalSelection({text:${JSON.stringify(CASES[0].jp)},start:0,end:2},range);await w(500);
   return document.querySelector('.megulit-selection-card .megulit-translation-origin')?.textContent||'no card';})()`);
  assert.equal(fromLog, CASES[0].want, '对话记录里的旧行：那一行自己的来源');
});
