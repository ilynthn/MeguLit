// SPDX-License-Identifier: GPL-3.0-or-later
/* 点读卡的排版（店主 2026-12-06：「这个点读框上面的功能太丑了 要做排版优化」「选中一句话的时候也是 太长了 而且排版问题非常大」）：
   1. 卡片顶上的工具（上下文解释、归纳义项、Weblio、收藏句子、+ Anki、×）挤成两行，漫画的「校订原文」又单独占一行；
   2. 拖选整句时，每个词组一张带边框的大卡片，六个词组就有六百来像素高。
   游戏阅读层（index.html）和书架的点读宿主（library.html）用的是同一张卡片，两边都测。
   真实页面和阅读层模块在无头 Edge 里运行，查词后端换成替身。没装 Edge 时跳过。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const LINE = '君達はその8千人のトップの80人である！';
const entry = (surface, base, reading, pos, def, forms) => ({ surface, morphology: { base, reading, wordClass: pos, ...(forms ? { surface, forms, rules: ['连用形'] } : {}) },
  entries: def ? [{ spellings: [base], readings: [reading], pos: [pos], definitions: [def] }] : [] });
const WORD = { surface: '君達', start: 0, end: 2, morphology: { base: '君達', reading: 'きみたち', wordClass: '代名詞' },
  entries: [{ spellings: ['君達', '君たち'], readings: ['きみたち'], pos: ['代名詞'], definitions: ['你们；你们各位'] }] };
const SENTENCE = { surface: LINE, selection_analysis: { exact: false, surface: LINE, parts: [
  entry('君達', '君達', 'きみたち', '代名詞', '你们；你们各位'), entry('は', 'は', 'は', '助詞', '（提示主题）'), entry('その', 'その', 'その', '連体詞', '那个；那；那一'),
  entry('8千', '8千', 'はっせん', '名詞', ''), entry('人', '人', 'にん', '接尾辞', '……人'), entry('の', 'の', 'の', '助詞', '的'), entry('トップ', 'トップ', 'トップ', '名詞', '顶部；顶端'),
  entry('の', 'の', 'の', '助詞', '的'), entry('80', '80', 'はちじゅう', '名詞', ''), entry('人', '人', 'にん', '接尾辞', '……人'), entry('で', 'だ', 'で', '助動詞', '是', ['连用形']),
  entry('ある', 'ある', 'ある', '動詞', '存在；有'), entry('！', '！', '', '補助記号', '')] } };
const STUB = `<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message'){const m=r.message||{};
   if(m.type==='learningRequest')return {replies:[{method:'learningDeliver',args:[m.id,m.args&&m.args.end-m.args.start>4?${JSON.stringify(SENTENCE)}:${JSON.stringify(WORD)}]}]};
   if(m.type==='lookupTranslate')return {replies:[{method:'lookupDeliver',args:[m.id,{text:'你们是那8000人中的前80名！',provider:'test'}]}]};
   if(m.type==='v4')return {replies:[{method:'v4Deliver',args:[m.id,{}]}]};return {replies:[]};}
  return {};}return null;}};</script>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(WEB, rel);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file);
    if (/^\/reader\/(index|library)\.html$/.test(rel)) data = Buffer.from(String(data).replace('<head>', '<head>' + STUB));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
async function open(t, file, width, height) {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-card-layout-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/reader/${file}` });
  for (let i = 0; i < 300 && !await cdp.evaluate('window.__MEGULIT_READER_READY__===true'); i++) await sleep(100);
  assert.equal(await cdp.evaluate('window.__MEGULIT_READER_READY__===true'), true, file + ' 没有启动');
  if (file === 'index.html') await cdp.evaluate(`window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');window.__megulitChinese.galStatus({bound:true});1`);
  await sleep(600);
  return cdp;
}
/* 打开一张卡：书架走宿主接口（带「校订原文」），游戏走阅读层的同一个入口 */
const show = (file, whole) => {
  const rects = JSON.stringify([{ left: 700, top: 900, right: 900, bottom: 940, width: 200, height: 40 }]);
  const args = whole ? `{text:'${LINE}',start:0,end:20,rects:${rects}}` : `{text:'${LINE}',position:0,rects:${rects}}`;
  if (file === 'library.html') return `(()=>{const h=window.__megulitLibraryHost;h.setArea({top:0});const a=${args};a.actions=[{label:'校订原文',icon:'edit',run:()=>{}}];h.${whole ? 'range' : 'word'}(a);return 1})()`;
  return `(()=>{window.__megulitChinese.${whole ? 'lookupRange' : 'lookupAt'}(${args});return 1})()`;
};
/* 卡片顶上那一行：看得见的按钮各在第几行（按上沿分组），以及卡片里有没有另起一行的按钮条 */
const TOP = `(()=>{const card=document.querySelector('.megulit-selection-card');if(!card)return null;const header=card.querySelector(':scope>header');
 const seen=[...header.querySelectorAll('button')].filter(b=>b.getClientRects().length&&b.getBoundingClientRect().width>0);
 const rows=[...new Set(seen.map(b=>Math.round(b.getBoundingClientRect().top/6)))];
 const c=card.getBoundingClientRect();
 return {width:Math.round(c.width),rows:rows.length,names:seen.map(b=>b.title||b.getAttribute('aria-label')||b.textContent.trim()),
  inside:seen.every(b=>{const r=b.getBoundingClientRect();return r.left>=c.left-1&&r.right<=c.right+1;}),
  extraRows:[...card.children].filter(n=>n!==header&&n.querySelector?.(':scope>button')&&n.getClientRects().length&&!n.matches('.megulit-selection-body,.megulit-card-meta')).map(n=>n.className)};})()`;
const CHUNKS = `(()=>{const list=[...document.querySelectorAll('.megulit-selection-card .megulit-chunk')];if(!list.length)return null;
 return list.map(n=>Math.round(n.getBoundingClientRect().height));})()`;

for (const file of ['library.html', 'index.html']) {
  const where = file === 'library.html' ? '书架' : '游戏里';
  for (const [width, height] of [[1440, 900], [1920, 1080]]) {
    test(`${where}的点读卡（${width}px 窗口）：顶上的工具排成一行，不另起一行放「校订原文」`, { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
      const cdp = await open(t, file, width, height);
      await cdp.evaluate(show(file, false)); await sleep(1500);
      const top = await cdp.evaluate(TOP);
      assert.ok(top, '卡片打开了');
      assert.equal(top.rows, 1, `顶上的按钮排成 ${top.rows} 行（卡宽 ${top.width}px）：${top.names.join(' / ')}`);
      assert.ok(top.inside, '按钮都在卡片里，没有被挤出边');
      assert.deepEqual(top.extraRows, [], '卡片里没有另起一行的按钮条');
      for (const name of ['上下文解释', 'Weblio', '收藏', 'Anki']) assert.ok(top.names.some(n => n.includes(name)), `顶上有「${name}」：${top.names.join(' / ')}`);
      if (file === 'library.html') assert.ok(top.names.includes('校订原文'), '「校订原文」在顶上那一行里');
    });
  }
  test(`${where}拖选整句：逐词分段每个词组一行，不是一张张大卡片`, { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
    const cdp = await open(t, file, 1920, 1080);
    await cdp.evaluate(show(file, true)); await sleep(1800);
    const heights = await cdp.evaluate(CHUNKS);
    assert.ok(heights && heights.length === 6, `分出 6 个词组（${heights}）`);
    for (const h of heights) assert.ok(h <= 48, `每个词组不超过两行字高（现在 ${heights.join(' / ')} px）`);
    assert.ok(heights.reduce((a, b) => a + b, 0) <= 300, `六个词组合计 ${heights.reduce((a, b) => a + b, 0)} px`);
  });
}
