// SPDX-License-Identifier: GPL-3.0-or-later
/* 点读卡顶上的圆形图标按钮，图标要落在圆心（店主 12-19 实测截图：「≡」偏右、「☆」偏左）。
   1. 收藏句子的「☆」是 ::before 画的，按钮文字缩成 0 号字但仍是一个 flex 项目，按钮的 6px gap 把星标往左挤了 3px；
   2. 「归纳义项」的列表图标左边三个圆点用 h.01 的线头画，14px 下直径不到 1px 等于看不见，只剩右边三条横线，整体偏右约 1.5px。
   真实阅读层页面在无头 Edge 里运行，查词后端换成替身；伪元素的位置经 CDP 的 DOM 接口取。没装 Edge 时跳过。 */
'use strict';
const { openReaderHost } = require('./helpers/novel-reader-test.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const LINE = 'その人は来なかった。';
const WORD = { surface: 'その人', start: 0, end: 3, morphology: { base: 'その人', reading: 'そのひと', wordClass: '名詞' },
  entries: [{ spellings: ['その人'], readings: ['そのひと'], pos: ['名詞'], definitions: ['那个人；所说的人'] }] };
const STUB = `<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message'){const m=r.message||{};
   if(m.type==='learningRequest')return {replies:[{method:'learningDeliver',args:[m.id,${JSON.stringify(WORD)}]}]};
   if(m.type==='v4')return {replies:[{method:'v4Deliver',args:[m.id,{}]}]};return {replies:[]};}
  return {};}return null;}};</script>`;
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

/* 「归纳义项」按钮里每一笔实际画出来的范围（几何外框加半个描边宽），只算看得见（长边至少 1.5px）的笔画 */
const SUMMARY = `(()=>{const b=document.querySelector('.megulit-selection-card .mg-ai-btn[data-mg-ai=summary]');if(!b)return null;
 const r=b.getBoundingClientRect(),svg=b.querySelector('svg'),marks=[];
 for(const m of svg.querySelectorAll('path,circle,rect,line')){const s=getComputedStyle(m),half=s.stroke!=='none'?parseFloat(s.strokeWidth)/2:0,box=m.getBBox(),M=m.getScreenCTM();
  for(const part of m.tagName==='path'?m.getAttribute('d').match(/M[^M]*/g).map(d=>{const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);svg.appendChild(p);const q=p.getBBox();p.remove();return q;}):[box]){
   const k=M.a,left=M.e+(part.x-half)*k,top=M.f+(part.y-half)*k,w=(part.width+2*half)*k,h=(part.height+2*half)*k;marks.push({left,top,w,h});}}
 const seen=marks.filter(m=>Math.max(m.w,m.h)>=1.5);
 const L=Math.min(...seen.map(m=>m.left)),R=Math.max(...seen.map(m=>m.left+m.w)),T=Math.min(...seen.map(m=>m.top)),B=Math.max(...seen.map(m=>m.top+m.h));
 return {dx:(L+R)/2-(r.left+r.width/2),dy:(T+B)/2-(r.top+r.height/2),hidden:marks.length-seen.length};})()`;

test('点读卡顶上的「☆ 收藏句子」和「≡ 归纳义项」图标落在圆形按钮的圆心', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-card-icons-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await openReaderHost(cdp, `http://127.0.0.1:${server.address().port}/reader/index.html`);
  await cdp.evaluate(`window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');window.__megulitChinese.galStatus({bound:true});1`);
  await sleep(600);
  await cdp.evaluate(`window.__megulitChinese.lookupAt({text:'${LINE}',position:0,rects:[{left:700,top:900,right:900,bottom:940,width:200,height:40}]});1`);
  await sleep(1500);

  const button = await cdp.evaluate(`(()=>{const b=document.querySelector('.megulit-selection-card .megulit-save-sentence-button');if(!b)return null;const r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width};})()`);
  assert.ok(button, '点读卡上有收藏句子按钮');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.megulit-selection-card .megulit-save-sentence-button' });
  const { node } = await cdp.send('DOM.describeNode', { nodeId, depth: 1 });
  const before = (node.pseudoElements || []).find(p => p.pseudoType === 'before');
  assert.ok(before, '星标由 ::before 画出');
  const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: before.backendNodeId });
  const q = model.border, star = { x: (q[0] + q[2]) / 2, y: (q[1] + q[5]) / 2 };
  assert.ok(Math.abs(star.x - button.x) <= 0.5 && Math.abs(star.y - button.y) <= 0.5,
    `☆ 偏离圆心 ${(star.x - button.x).toFixed(1)}, ${(star.y - button.y).toFixed(1)} px（按钮宽 ${button.w}px）`);

  const summary = await cdp.evaluate(SUMMARY);
  assert.ok(summary, '点读卡上有归纳义项按钮');
  assert.equal(summary.hidden, 0, `≡ 图标有 ${summary.hidden} 笔小到看不见`);
  assert.ok(Math.abs(summary.dx) <= 0.75 && Math.abs(summary.dy) <= 0.75, `≡ 看得见的笔画偏离圆心 ${summary.dx.toFixed(1)}, ${summary.dy.toFixed(1)} px`);
});
