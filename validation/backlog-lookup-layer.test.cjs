// SPDX-License-Identifier: GPL-3.0-or-later
/* 对话记录里点选、拖选查词（店主 12-19 实测：记录里点字、拖选都没反应；记录面板下面压着游戏那句台词的地方，点下去查的是下面那句）。
   点读的取字只认阅读层台词的 .sentence-text，记录里的字不在里面，于是顺着指针下方的元素往下层找，找到压在记录下面的台词；
   下面没有台词就什么都不查。规矩：指针在 MeguLit 的界面上时，点击、拖动只交给这层界面，不穿到下面的阅读层。
   真实阅读层页面在无头 Edge 里运行，用 CDP 发真实鼠标事件，查词请求在发往后端的出口截下。没装 Edge 时跳过。 */
'use strict';
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const OLD = 'なんでこんなにガッチリ留めてあるの？', GAME = '各曜日の空の色だって変えたって良かったんじゃないですかっ！';
const now = Date.now();
const entries = [...Array.from({ length: 4 }, (_, i) => ({ src: 'でもさ、その' + i + '。', tr: '但是呢，' + i, at: now - 60000 + i * 1000 })), { src: OLD, tr: '为什么固定得这么牢？', at: now - 5000 }];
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

test('对话记录里点字、拖选查的是记录里那一行；面板空白处压着台词也不穿下去查台词', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-log-lookup-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await openAppPage(cdp, 'reader', `http://127.0.0.1:${server.address().port}/reader/index.html`);
  /* 游戏台词在阅读层上，然后打开对话记录；把那句台词挪到记录面板中部的下面（店主截图里台词正压在记录下半截） */
  const at = await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');
   const b=window.__megulitChinese;b.hookActive=true;b.hookSourceText=${JSON.stringify(GAME)};b.onSourceText(b.hookSourceText);await w(800);
   window.__lookups=[];const real=window.__megulitTranslateRequest;window.__megulitTranslateRequest=s=>{try{const m=JSON.parse(s);if(m.type==='learningRequest'&&m.command!=='tokenize_text')window.__lookups.push(m);}catch{}return real?.(s);};
   setTimeout(()=>dispatchEvent(new CustomEvent('megulit-region-applied',{detail:{surfaceWidth:innerWidth,surfaceHeight:innerHeight}})),0);
   const cap=document.querySelector('#mg-cap');
   cap.dataset.style='a';cap.removeAttribute('data-out');cap.hidden=false;
   b.openBacklog();await w(1200);
   const row=[...document.querySelectorAll('.megulit-log-src')].find(n=>n.__logText===${JSON.stringify(OLD)});row.scrollIntoView({block:'center'});await w(300);
   const chars=[...row.querySelectorAll('.char-token')],mid=n=>{const r=n.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};};
   const panel=document.querySelector('.megulit-backlog').getBoundingClientRect(),line=document.querySelector('#reader-host .sentence-text');
   line.style.cssText+=';position:fixed!important;left:0!important;top:'+Math.round(panel.top+panel.height*.4)+'px!important;width:'+innerWidth+'px!important;z-index:0!important';await w(200);
   const lr=line.getBoundingClientRect(),gap={x:panel.left+12,y:lr.top+lr.height/2};
   const top=document.elementFromPoint(gap.x,gap.y);
   return {ga:mid(chars[7]),ri:mid(chars[10]),gap,gapInPanel:!!top?.closest('.megulit-backlog')&&!top.closest('.megulit-log-src'),
    under:document.elementsFromPoint(gap.x,gap.y).some(n=>n.closest('#reader-host .sentence-text'))};})()`);
  assert.ok(at.gapInPanel && at.under, '测试布置：面板空白处的下面压着游戏台词 ' + JSON.stringify(at));
  const mouse = (type, x, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  const take = () => cdp.evaluate(`(()=>{const l=window.__lookups;window.__lookups=[];return l.map(m=>({command:m.command,text:m.args?.text,position:m.args?.position,start:m.args?.start,end:m.args?.end}));})()`);

  await mouse('mouseMoved', at.ga.x, at.ga.y, 0); await mouse('mousePressed', at.ga.x, at.ga.y, 1); await mouse('mouseReleased', at.ga.x, at.ga.y, 0); await sleep(900);
  const click = await take();
  assert.ok(click.some(m => m.text === OLD && m.position === 7), '点记录里的「ガ」查的是记录那一行的第 8 个字：' + JSON.stringify(click));
  assert.ok(!click.some(m => m.text === GAME), '没有查下面的游戏台词：' + JSON.stringify(click));
  await cdp.evaluate(`window.__megulitChinese.closeLocalSelection?.();1`); await sleep(300); await take();

  await mouse('mouseMoved', at.ga.x, at.ga.y, 0); await mouse('mousePressed', at.ga.x, at.ga.y, 1);
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', at.ga.x + (at.ri.x - at.ga.x) * i / 6, at.ga.y, 1);
  await mouse('mouseReleased', at.ri.x, at.ri.y, 0); await sleep(900);
  const drag = await take();
  assert.ok(drag.some(m => m.text === OLD && m.start === 7 && m.end === 11), '从「ガ」拖到「リ」，查的是记录那一行里的「ガッチリ」：' + JSON.stringify(drag));
  assert.ok(!drag.some(m => m.text === GAME), '拖选没有查下面的游戏台词：' + JSON.stringify(drag));
  await cdp.evaluate(`window.__megulitChinese.closeLocalSelection?.();getSelection().removeAllRanges();1`); await sleep(300); await take();

  await mouse('mouseMoved', at.gap.x, at.gap.y, 0); await mouse('mousePressed', at.gap.x, at.gap.y, 1); await mouse('mouseReleased', at.gap.x, at.gap.y, 0); await sleep(900);
  const gap = await take();
  assert.deepEqual(gap, [], '点在记录面板的空白处，不穿到下面查游戏台词');
  const bounds=await cdp.evaluate(`(async()=>{
    const b=window.__megulitChinese,log=document.querySelector('.megulit-backlog');
    b.localLookup=async()=>({entries:[{spellings:['朝'],readings:['あさ'],definitions:['早晨']}]});
    const range=document.createRange();
    range.selectNode(log.querySelector('.megulit-log-src .char-token'));
    b.openLocalSelection({text:'朝',start:0,end:1},range);
    await new Promise(r=>setTimeout(r,450));
    const box=log.getBoundingClientRect(),card=document.querySelector('.megulit-selection-card').getBoundingClientRect();
    return {left:card.left-box.left,right:box.right-card.right,top:box.top};
  })()`);
  assert.ok(bounds.left>=0&&bounds.right>=0, '从首字打开点读卡，卡片两边不越出记录窗口 '+JSON.stringify(bounds));
  assert.ok(bounds.top>=64, '保留顶部胶囊的位置'+JSON.stringify(bounds));

});

test('阅读层页面上拖选仍只在起点那一句里，原生选区不会从台词上开始（E422）', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-page-drag-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await openAppPage(cdp, 'reader', `http://127.0.0.1:${server.address().port}/reader/index.html`);
  const at = await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');
   const b=window.__megulitChinese;b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});b.galStatus({hookActive:true,dialogVisible:true,hookSequence:3,hookSourceOrigin:'live',hookSource:${JSON.stringify(GAME)}});await w(900);
   window.__lookups=[];const real=window.__megulitTranslateRequest;window.__megulitTranslateRequest=s=>{try{const m=JSON.parse(s);if(m.type==='learningRequest'&&m.command!=='tokenize_text')window.__lookups.push(m);}catch{}return real?.(s);};
   setTimeout(()=>dispatchEvent(new CustomEvent('megulit-region-applied',{detail:{surfaceWidth:innerWidth,surfaceHeight:innerHeight}})),0);await w(300);
   const line=document.querySelector('#reader-host .sentence-text'),chars=[...line.querySelectorAll('.char-token')],r=n=>n.getBoundingClientRect(),lr=r(line);
   window.__inLine=()=>{const s=getSelection();if(!s||!s.rangeCount)return 'none';const g=s.getRangeAt(0);return line.contains(g.startContainer)&&line.contains(g.endContainer)?'inside':'outside';};
   return {from:{x:r(chars[2]).left+r(chars[2]).width/2,y:r(chars[2]).top+r(chars[2]).height/2},out:{x:Math.min(innerWidth-4,lr.right+120),y:Math.min(innerHeight-4,lr.bottom+160)}};})()`);
  const mouse = (type, x, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved', at.from.x, at.from.y, 0); await mouse('mousePressed', at.from.x, at.from.y, 1);
  for (let i = 1; i <= 8; i++) await mouse('mouseMoved', at.from.x + (at.out.x - at.from.x) * i / 8, at.from.y + (at.out.y - at.from.y) * i / 8, 1);
  const during = await cdp.evaluate(`window.__inLine()`);
  await mouse('mouseReleased', at.out.x, at.out.y, 0); await sleep(900);
  const drag = await cdp.evaluate(`(()=>window.__lookups.map(m=>({text:m.args?.text,start:m.args?.start,end:m.args?.end})))()`);
  assert.notEqual(during, 'outside', '拖出这一句后，选区仍然只在起点那一句里（没有原生选区跨到别处）');
  assert.ok(drag.length > 0, '拖选查了词（原生拖放没有把这次拖动取消）：' + JSON.stringify(drag));
  for (const m of drag) assert.ok(m.text === GAME && m.start >= 0 && m.end > m.start && m.end <= [...GAME].length, '查的范围在起点那一句之内：' + JSON.stringify(m));
});
