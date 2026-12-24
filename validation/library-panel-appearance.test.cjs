// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架 / 漫画 / 日报里的点读框和 Alt+T 面板（店主 2026-12-06：「书架的时候选外观完全不起作用啊 点读框和alt+t啥的一直是实色」，
   「音量这边滑条长度不对」）：
   1. 外观里选了纯色 45%，书架里的面板仍是不透明的实色；选了毛玻璃，面板也不模糊背后的书页。
   2. 语音页的音量、语速滑条只有三十来像素长（游戏里的 Alt+T 也一样）。
   真实的 lookup-host.js、library.html、index.html 和阅读层模块在无头 Edge 里运行，后端换成替身。没装 Edge 时跳过。 */
'use strict';
const { lookupHostScript, openReaderFixture, openReaderHost, waitForLookupHost } = require('./helpers/novel-reader-test.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
/* v4 也要回话：外观设置（background.js）等 backgroundGet 回来才把面板的外观画上去 */
const STUB = `<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message'){const m=r.message||{};if(m.type==='v4')return {replies:[{method:'v4Deliver',args:[m.id,m.action==='aivisSpeakers'?[]:{}]}]};return {replies:[]};}
  return {};}return null;}};</script>`;
/* 主窗口的阅读页：书页上铺满文字，点读层由 lookup-host.js 挂上来 */
const SHELL = `<!doctype html><html><head><meta charset="utf-8"><style>:root{color-scheme:dark}body{margin:0;background:#c8102e;color:#fff;font:20px/1.5 serif}</style></head>
<body>${lookupHostScript}<p>${'吾輩は猫である。名前はまだ無い。'.repeat(80)}</p><script type="module">import {lookupHost} from '/lookup-host.js';lookupHost.capsule(true);</script></body></html>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(WEB, rel);
    if (rel === '/page.html') { res.writeHead(200, { 'content-type': TYPES['.html'] }); return res.end(SHELL); }
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file);
    if (/^\/reader\/(index|library)\.html$/.test(rel)) data = Buffer.from(String(data).replace('<head>', '<head>' + STUB));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
const LOOK = surface => `localStorage.setItem('megulit-menu-background',JSON.stringify({surfaces:{menu:'${surface}',log:'${surface}',card:'${surface}'},
 panels:{menu:{alpha:45},log:{alpha:45},card:{alpha:45}}}))`;
/* 在点读层里执行（书架时是 lookup-host.js 挂的 iframe，游戏时就是页面本身） */
const inside = js => `(async()=>{const w=document.querySelector('iframe.mg-lookup-host')?.contentWindow||window;return await w.eval(${JSON.stringify('(async()=>{' + js + '})()')});})()`;
async function open(t, url, surface) {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-library-look-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  const base = `http://127.0.0.1:${server.address().port}`;
  /* 先在同源下存好外观设置（面板的外观存在 localStorage，书架和游戏共用这一份），再打开页面 */
  await cdp.send('Page.navigate', { url: base + '/reader/scrollbar.css' });
  /* 刚启动的 Edge 可能还没换到这一页，忙的时候要好几秒 */
  for (let i = 0; i < 600 && !(await cdp.evaluate(`location.origin===${JSON.stringify(base)}&&document.readyState==='complete'`).catch(() => false)); i++) await sleep(50);
  await cdp.evaluate(LOOK(surface) + `;localStorage.setItem('megulit-menu-tab-library','voice');localStorage.setItem('megulit-menu-tab','voice');1`);
  if (url === '/page.html') {
    await openReaderFixture(cdp, base + url);
    await waitForLookupHost(cdp);
  } else {
    await openReaderHost(cdp, base + url);
  }
  await sleep(1500);
  return cdp;
}
/* 面板现在的样子：自己的底色、背景层是否画出来以及它的不透明度、页面上垫在它下面的模糊 */
const LOOKS = sel => inside(`const p=document.querySelector(${JSON.stringify(sel)});if(!p)return null;const layer=p.querySelector(':scope>.megulit-menu-bg'),c=getComputedStyle(p),r=p.getBoundingClientRect();
 const alpha=s=>{const m=String(s).match(/rgba?\\(([^)]+)\\)/);if(!m)return 1;const v=m[1].split(/[ ,\\/]+/).filter(Boolean);return v.length>3?Number(v[3]):1;};
 const plates=window.parent===window?[]:[...parent.document.querySelectorAll('.mg-lookup-glass')].map(n=>{const b=n.getBoundingClientRect();return {rect:[b.left,b.top,b.width,b.height].map(Math.round),filter:getComputedStyle(n).backdropFilter};});
 return {own:alpha(c.backgroundColor),layer:layer?getComputedStyle(layer).display:'none',layerOpacity:layer?Number(getComputedStyle(layer).opacity):0,layerBase:layer?alpha(getComputedStyle(layer).backgroundColor):1,
  rect:[r.left,r.top,r.width,r.height].map(Math.round),plates};`);

/* 垫片跟着面板的上报来，机器忙时会晚几帧：等它到位再断言，一直不来才算没有 */
async function plated(cdp, sel) {
  let look, plate;
  for (let i = 0; i < 100; i++) {
    look = await cdp.evaluate(LOOKS(sel));
    plate = look?.plates.find(p => p.rect.every((v, k) => Math.abs(v - look.rect[k]) <= 2));
    if (plate) break;
    await sleep(100);
  }
  return { look, plate };
}

test('库里的 Alt+T 面板跟外观设置走：纯色 45% 时透出书页，不是不透明的实色', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const cdp = await open(t, '/page.html', 'plain');
  await cdp.evaluate(inside(`window.__megulitChinese.toggleGalMenu();return 1`)); await sleep(1500);
  const menu = await cdp.evaluate(LOOKS('.megulit-cn-dialog[open]'));
  assert.ok(menu, '面板打开了');
  assert.equal(menu.own, 0, '面板自己不铺底色，底色交给背景层');
  assert.equal(menu.layer, 'block', '背景层画出来了');
  assert.ok(Math.abs(menu.layerOpacity - 0.45) < 0.02, `背景层按设置的 45% 画（现在 ${menu.layerOpacity}）`);
});

test('库里选了毛玻璃：Alt+T 面板背后的书页被模糊，面板不再是黑底', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const cdp = await open(t, '/page.html', 'glass');
  await cdp.evaluate(inside(`window.__megulitChinese.toggleGalMenu();return 1`)); await sleep(1500);
  const { look: menu, plate } = await plated(cdp, '.megulit-cn-dialog[open]');
  assert.ok(menu, '面板打开了');
  assert.equal(menu.own, 0);
  assert.equal(menu.layerBase, 0, '背景层不垫实色（游戏里那层实色是给游戏画面打底的）');
  assert.ok(plate, `书页上在面板正下方垫了一块模糊（面板 ${menu.rect}，垫片 ${JSON.stringify(menu.plates)}）`);
  assert.match(plate.filter, /blur\(/);
  /* 收起面板，垫片跟着撤掉 */
  await cdp.evaluate(inside(`window.__megulitChinese.toggleGalMenu();return 1`)); await sleep(1200);
  assert.equal(await cdp.evaluate(`document.querySelectorAll('.mg-lookup-glass').length`), 0, '面板收起后书页上不留模糊');
});

/* #1885 评审：拖动毛玻璃面板时，游戏里那份毛玻璃画面在面板里跟着走，所以拖动中固定不重读；书架的模糊垫片在书页上，
   拖动中不跟着走就会留下一块错位的模糊，面板自己又没了玻璃。按住拖到一半时看垫片在不在面板正下方 */
test('库里拖动毛玻璃的 Alt+T 面板：拖动中模糊垫片跟着面板走', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const cdp = await open(t, '/page.html', 'glass');
  await cdp.evaluate(inside(`window.__megulitChinese.toggleGalMenu();return 1`)); await sleep(1500);
  const grip = await cdp.evaluate(inside(`const h=document.querySelector('.megulit-cn-dialog[open] .megulit-menu-header');if(!h)return null;const r=h.getBoundingClientRect();return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)];`));
  assert.ok(grip, '面板标题栏在');
  const mouse = (type, x, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  const before = await cdp.evaluate(LOOKS('.megulit-cn-dialog[open]'));
  await mouse('mouseMoved', grip[0], grip[1], 0); await sleep(100);
  await mouse('mousePressed', grip[0], grip[1], 1);
  for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', grip[0] + i * 20, grip[1] + i * 12, 1); await sleep(30); }
  await sleep(500);
  const during = await cdp.evaluate(LOOKS('.megulit-cn-dialog[open]'));
  await mouse('mouseReleased', grip[0] + 240, grip[1] + 144, 0);
  assert.ok(during.rect[0] - before.rect[0] > 100, `面板被拖动了（${before.rect} → ${during.rect}）`);
  const plate = during.plates.find(p => p.rect.every((v, i) => Math.abs(v - during.rect[i]) <= 3));
  assert.ok(plate, `拖动中垫片在面板正下方（面板 ${during.rect}，垫片 ${JSON.stringify(during.plates.map(p => p.rect))}）`);
});

/* 2026-12-23：浅色书页上的点读框底色只有八九成不透明，正文的大字清楚地透进卡片，压在释义下面。不选毛玻璃也要把底下的书页模糊掉。
   「句中：」一行把原文的片假名写成平假名（ラグビー部 → らぐびーぶ），和词条读音 ラグビーぶ 看着像两个读音 */
test('库里的点读框总是模糊掉底下的书页；片假名照原文写', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const cdp = await open(t, '/page.html', 'plain');
  const card = (word, base, reading, entry) => cdp.evaluate(inside(`const b=window.__megulitChinese;b.closeLocalSelection?.();
    b.localLookup=async()=>(${JSON.stringify({ surface: word, morphology: { surface: word, base, reading, wordClass: '名词' }, entries: [{ id: 1, spellings: [base], readings: [entry], pos: ['名词'], definitions: ['释义'] }] })});
    const s=document.createElement('span');s.textContent=${JSON.stringify(word)};s.style.cssText='position:fixed;left:300px;top:200px';document.body.append(s);
    b.openLocalSelection({text:${JSON.stringify(word)},start:0,end:${[...word].length}},s);await new Promise(r=>setTimeout(r,1500));
    return document.querySelector('.megulit-selection-card .megulit-word-reading')?.textContent`));
  assert.equal(await card('ラグビー部', 'ラグビー部', 'らぐびーぶ', 'ラグビーぶ'), 'ラグビーぶ', '两个读音一样，不再多写一行');
  const { look, plate } = await plated(cdp, '.megulit-selection-card');
  assert.ok(plate, `点读框正下方垫着模糊（卡片 ${look.rect}，垫片 ${JSON.stringify(look.plates)}）`);
  assert.match(plate.filter, /blur\(1[2-9]px\)/);
  assert.match(await card('ジャム瓶', 'ジャム瓶', 'じゃむびん', 'ジャムびん・ジャムかめ'), /句中：ジャムびん/);
});

/* 音量、语速滑条的长度和它所在设置页内容区的宽度 */
const SLIDERS = inside(`const pane=document.querySelector('.megulit-cn-dialog [data-menu-category=voice]');if(!pane)return null;
 return {pane:Math.round(pane.getBoundingClientRect().width),sliders:['aivisVolume','aivisSpeed'].map(k=>Math.round(pane.querySelector('input[data-v4-key='+k+']')?.getBoundingClientRect().width||0))};`);
for (const [where, url, prep] of [['小说', '/page.html', ''], ['游戏里', '/reader/index.html', `window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');window.__megulitChinese.galStatus({bound:true});`]]) {
  test(`${where}的 Alt+T 语音页：音量、语速滑条有正常长度`, { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
    const cdp = await open(t, url, 'image');
    await cdp.evaluate(inside(prep + `window.__megulitChinese.toggleGalMenu();return 1`)); await sleep(1500);
    await cdp.evaluate(inside(`document.querySelector('.megulit-cn-dialog [data-menu-key=voice]')?.click();return 1`)); await sleep(600);
    const seen = await cdp.evaluate(SLIDERS);
    assert.ok(seen && seen.pane > 200, '语音页打开了');
    for (const width of seen.sliders) assert.ok(width >= seen.pane * 0.4, `滑条 ${width}px，设置页内容宽 ${seen.pane}px：滑条不能只有一小截`);
  });
}
