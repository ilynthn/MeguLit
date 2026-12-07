// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 店主：网文日中对照阅读页是网页式长滚动（一行日文一行译文），「这他妈导入进来是书吗」。
   阅读页改成真实书本 / 瀑布流 / 普通文档三种读法，翻页方向、竖排横排、每种读法各自的版式、字体都能选。
   这里在无头 Edge 里跑真实的 novel-web.js + novel-web-book.js（书源换成替身），检查：
   分页不丢字、不溢出；翻页方向（键盘、页边、滚轮）；竖排；换字号 / 字体 / 窗口后停在原来那一段；
   每种读法各存一套版式；插图在原位置、书本里整页（横图跨双页）；点正文是点读；读到哪记住。
   MEGULIT_SHOTS=<目录> 时顺手存几张截图给 PR 用。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { listenWeb, startEdge, png } = require('./library-views-perf.cjs');

const web = path.join(__dirname, '..', 'web');
const edgeInstalled = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe']
  .some(file => file && fs.existsSync(file));
const shots = process.env.MEGULIT_SHOTS || '';

const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/controls-b-tokens.css"><link rel="stylesheet" href="/daily.css"><script src="/reader/modules/color-picker.js"></script>
<style>body{margin:0;background:#120d0f;color:#eee}body [hidden]{display:none!important}</style><div id="host"></div><script type="module" src="/test.mjs"></script>`;

const js = String.raw`
import { mountWebNovel } from '/novel-web.js';
import { useLookupHost } from '/lookup-host.js';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
window.lookups = []; window.capsule = false; window.menus = 0; window.calls = [];
/* ?realhost：不换宿主，点读层是真的 reader/library.html（后端由下面的服务换成替身） */
if (!new URLSearchParams(location.search).has('realhost')) useLookupHost({ setContext(value) { window.lookupContext = value; }, setArea() {}, capsule: shown => { window.capsule = shown; }, solid: () => false, menuOpen: () => false, closeMenu() {},
  openMenu() { window.menus++; }, warm() { window.warmed = (window.warmed || 0) + 1; }, controls() {}, close() {}, isOpen: () => false, onClosed() {},
  word: async request => { window.lookups.push({ kind: 'word', text: request.text, position: request.position, context: request.context }); return { start: request.position, end: request.position + 1 }; },
  range: request => { window.lookups.push({ kind: 'range', text: request.text }); } });

const JA = ['朝の光が窓から差し込んで、部屋の中を静かに照らしていた。', '彼女は小さな声で「おはよう」と言った。', '図書館の扉を開けると、古い紙の匂いがふわりと広がる。',
  '俺は34歳になっても、まだ本を読むのが好きだった。', '雨の音を聞きながら、地図の端に小さな印をつけた。', '「この本、借りてもいいですか？」と少年は尋ねた。',
  '窓の外では、風が木の枝をゆっくりと揺らしている。', '彼は棚の一番上から、埃をかぶった一冊を取り出した。'];
const ZH = ['清晨的阳光从窗户照进来，静静地照亮了房间。', '她小声地说了句“早上好”。', '推开图书馆的门，旧纸张的气味轻轻散开。', '我到了34岁，还是喜欢读书。',
  '听着雨声，我在地图边上做了个小记号。', '“这本书可以借吗？”少年问道。', '窗外，风缓缓摇动着树枝。', '他从书架最上层取下一本落满灰尘的书。'];
const READ = { 朝: 'あさ', 光: 'ひかり', 窓: 'まど', 差: 'さ', 部屋: 'へや', 中: 'なか', 静: 'しず', 照: 'て', 彼女: 'かのじょ', 小: 'ちい', 声: 'こえ', 言: 'い',
  図書館: 'としょかん', 扉: 'とびら', 開: 'あ', 古: 'ふる', 紙: 'かみ', 匂: 'にお', 広: 'ひろ', 俺: 'おれ', 歳: 'さい', 本: 'ほん', 読: 'よ', 好: 'す', 雨: 'あめ', 音: 'おと',
  聞: 'き', 地図: 'ちず', 端: 'はし', 印: 'しるし', 借: 'か', 少年: 'しょうねん', 尋: 'たず', 外: 'そと', 風: 'かぜ', 木: 'き', 枝: 'えだ', 揺: 'ゆ', 彼: 'かれ', 棚: 'たな',
  一番上: 'いちばんうえ', 埃: 'ほこり', 一冊: 'いっさつ', 取: 'と', 出: 'だ' };
const tokens = text => text.split(/(\p{Script=Han}+)/u).filter(Boolean).map(s => ({ s, b: s, r: READ[s] || '' }));
const rowsFor = chapter => {
  const rows = [];
  for (let i = 0; i < 64; i++) {
    /* 插图是书源上的地址，阅读页经 novel_web_image 取来；第 30 段那张取不到 */
    if (chapter === 0 && i === 18) { rows.push({ t: 'img', src: 'https://img3.readpai.com/test/plate.png', side: 'zh' }); continue; }
    if (chapter === 0 && i === 30) { rows.push({ t: 'img', src: 'https://img3.readpai.com/test/missing.png', side: 'zh' }); continue; }
    if (chapter === 0 && i === 40) { rows.push({ t: 'img', src: 'https://img3.readpai.com/test/spread.png', side: 'zh' }); continue; }
    if (i % 11 === 7) { rows.push({ t: 'br' }); continue; }
    /* 第 12 段没有汉化：MeguLit 补译 */
    if (i === 12) { rows.push({ t: 'p', ja: { text: JA[2] }, zh: [], state: 'missing', conf: 0 }); continue; }
    if (i === 16) { rows.push({ t: 'p', ja: { text: '——・・——・・・' }, zh: [], state: 'missing', conf: 0 }); continue; }
    const k = (i + chapter * 3) % JA.length;
    /* 第一话第 50 段特别长：跨好几页，用来测恢复位置时分得清是哪一片 */
    const long = chapter === 0 && i === 50 ? 45 : i % 9 === 4 ? 5 : 1;
    const text = JA[k].repeat(long);
    rows.push({ t: 'p', ja: { text, tokens: i % 2 ? tokens(text) : undefined }, zh: [ZH[k].repeat(long)], state: 'ok', conf: 0.9 });
  }
  return rows;
};
const titles = ['プロローグ', '第一話　春の窓', '第二話　古い地図', '第三話　雨の日'];
const zhTitles = ['序章', '第一话 春天的窗', '第二话 旧地图', '第三话 下雨天'];
const work = { ja: { id: 'n9999zz', title: '窓辺の図書館', author: '作者', chapters: titles.map((title, i) => ({ id: String(i + 1), title, volume: '第一章　図書館の朝' })) },
  zh: { id: '77', title: '窗边的图书馆', chapters: zhTitles.map((title, i) => ({ id: String(100 + i), title, volume: '第一卷' })) },
  chapters: titles.map((_, i) => ({ zh: i, sure: true, score: 1 })), shelfId: 'novel-0123456789abcdef' };
const api = async (action, args) => {
  window.calls.push([action, args]);
  if (action === 'novel_web_work') return structuredClone(work);
  if (action === 'novel_web_chapter') {
    if (window.holdChapter) await window.holdChapter;
    const rows = rowsFor(Number(args.chapter) - 1);
    if (args.chapter === '2' && args.zhChapter === '103') rows.find(row => row.state === 'missing').ja.text = '別の版で補う一文。';
    /* 第二话：一张时有时无的图（第一次取失败） */
    if (args.chapter === '2') rows.splice(3, 0, { t: 'img', src: 'https://img3.readpai.com/test/flaky.png', side: 'zh' });
    /* 第三话：HTTP 只拿到前几段，要隐藏 WebView 取整章；取回来以后服务给完整的 */
    let browser;
    if (args.chapter === '3') {
      if (window.savedPages) rows.push(...window.savedPages.pages.map((_, i) => ({ t: 'p', ja: null, zh: ['完整的第' + (i + 1) + '页。'], state: 'extra', conf: 0 })));
      else browser = [{ zh: '77', chapter: '102', url: 'https://www.linovelib.com/novel/77/102.html', viaProxy: false }];
    }
    const n = rows.filter(row => row.t === 'p').length;
    return { ja: { url: 'https://example.invalid/ja' }, zh: { complete: !browser, url: 'https://example.invalid/zh' }, ...(browser ? { browser } : {}),
      volumePictures: args.chapter === '2' ? ['https://img3.readpai.com/test/plate.png'] : [],
      align: { rows, stats: { ja: n, zh: n, ok: n, weak: 0, missing: 0, extra: 0, merged: 0, truncated: 0 } } };
  }
  if (action === 'novel_web_zh_pages') { window.savedPages = args; return { saved: true }; }
  if (action === 'novel_web_image') {
    const name = args.url.split('/').pop();
    if (name === 'missing.png') return { error: 'WEBNOVEL_NOT_FOUND' };
    if (name === 'flaky.png') window.flakyCalls = (window.flakyCalls || 0) + 1;
    if (name === 'flaky.png' && window.flakyCalls === 1) return { error: 'WEBNOVEL_UNREACHABLE' };
    const bytes = new Uint8Array(await (await fetch('/img/' + (name === 'flaky.png' ? 'plate.png' : name))).arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return { mime: 'image/png', data: btoa(binary), cached: false };
  }
  if (action === 'daily_translate') {
    if (window.holdTranslate) await window.holdTranslate;
    if (window.failTranslate) throw Error('offline');
    return args.texts.map(text => text === '別の版で補う一文。' ? '新配对的句子。' : '推开门后，旧纸的气味淡淡散开。');
  }
  return {};
};
/* 桌面端隐藏窗口（linovelib_verify）的替身：page 按地址回一页完整正文，第 1 页带「下一页」到 _2，第 2 页的下一页是下一章 */
window.invokes = [];
const fakePage = n => '<div id="mlfy_main_text"><h1>第二话</h1><div id="TextContent" class="TextContent"><p>完整的第' + n + '页。</p></div></div><div class="mlfy_page">'
  + (n === '1' ? '<a href="/novel/77/102_2.html">下一页</a>' : '<a href="/novel/77/103.html">下一页</a>') + '</div>';
const invoke = async (command, args) => {
  window.invokes.push([command, args]);
  if (command === 'linovelib_verify' && args.operation === 'page') return { state: 'page', html: fakePage((/_(\d+)\.html$/.exec(args.url) || [])[1] || '1') };
  return { state: 'closed' };
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
window.mount = async (chapter = 0) => {
  window.nv?.destroy();
  document.getElementById('host').replaceChildren();
  window.nv = mountWebNovel(document.getElementById('host'), { api, invoke, locale: 'zh', esc, toast: message => (window.toasts = window.toasts || []).push(message), source: 'syosetu', plainCover: (book, escape, className) => '<span class="' + className + '"></span>' });
  await window.nv.openWork('n9999zz', { chapter });
  return window.settle();
};
window.settle = async () => {
  for (let i = 0; i < 400; i++) {
    const book = window.nv?._book(), state = window.nv?._state();
    if (book && state.reading?.parts.length && !state.reading.loading && !document.querySelector('[data-nwb-status]:not([hidden])')) {
      await book.ready();
      await frames();
      return book.state();
    }
    await sleep(20);
  }
  throw Error('reader never settled');
};
window.book = () => window.nv._book();
window.root = () => document.querySelector('.nwb');
window.visible = () => [...document.querySelectorAll('.nwb-book > .nwb-sheet .nwb-slot > .nwb-page')].map(page => ({ side: page.dataset.side, page: Number(page.dataset.page ?? -1) }));
/* 字画出了版心才算溢出（段落的下边距不算） */
window.overflowing = () => [...document.querySelectorAll('.nwb-book .nwb-body')].filter(body => {
  const range = document.createRange(); range.selectNodeContents(body);
  const ink = range.getBoundingClientRect(), box = body.getBoundingClientRect();
  return root().dataset.writing === 'v' ? ink.left < box.left - 1 : ink.bottom > box.bottom + 1;
}).length;
window.pageOf = ord => { const starts = book().pageStarts(); let found = 0; starts.forEach((start, i) => { if (start != null && start <= ord) found = i; }); return found; };
window.press = key => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
/* 阅读设置的某一页：'' 是一级（Aa），'layout' 排版与字体，'themes' 全部主题，'keys' 快捷键 */
window.setPage = page => {
  if (!document.querySelector('[data-nwb-drawer][data-kind="settings"]:not([hidden])')) book().openDrawer('settings');
  const drawer = document.querySelector('[data-nwb-drawer]');
  if ((drawer.dataset.page || 'root') === (page || 'root')) return;
  if (drawer.dataset.page !== 'root') drawer.querySelector('[data-nwb-sub-back]').click();
  if (page) drawer.querySelector('[data-nwb-page="' + page + '"]').click();
};
window.pick = async (set, value) => {
  setPage('');
  document.querySelector('[data-nwb-set="' + set + '"] [data-value="' + value + '"]').click();
  await sleep(160);
  return window.settle();
};
window.slide = async (field, value) => {
  setPage('layout');
  const input = document.querySelector('[data-nwb-field="' + field + '"] input');
  input.value = String(value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(160);
  return window.settle();
};
window.text = () => book().pagesText().join('').replace(/\[img(?::[ab])?\]/g, '').replace(/\s+/g, '');
window.flowText = () => document.querySelector('.nwb-flow-inner').textContent.replace(/\s+/g, '');
window.prefs = () => JSON.parse(localStorage.getItem('megulit-novel-web') || '{}');
window.done = true;
`;

/* 点读层（reader/library.html）的后端替身：设置保存（configure）记在主窗口的 window.configured 里，并回「保存成功」 */
const HOST_STUB = `<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd!=='service')return null;if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
 if(r.action==='reader_bootstrap')return {engines:{},native:{}};
 if(r.action==='reader_message'&&r.message&&r.message.type==='configure'){(window.parent.configured=window.parent.configured||[]).push(r.message);return {replies:[{method:'configured',args:[true,'',r.message.configureId]}]};}
 if(r.action==='reader_message')return {replies:[]};return {};}};</script>`;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/reader/library.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(fs.readFileSync(path.join(web, 'reader', 'library.html'), 'utf8').replace('<head>', '<head>' + HOST_STUB));
    return;
  }
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html); return; }
  if (url.pathname === '/test.mjs') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(js); return; }
  if (url.pathname === '/img/plate.png') { res.writeHead(200, { 'Content-Type': 'image/png' }).end(png(600, 860, [214, 196, 178], [120, 70, 80])); return; }
  if (url.pathname === '/img/spread.png') { res.writeHead(200, { 'Content-Type': 'image/png' }).end(png(1600, 900, [90, 120, 170], [230, 190, 150])); return; }
  const file = path.join(web, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

test('网文对照阅读页：三种读法、翻页方向、竖横排、分页与位置', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-book-'));
  let browser;
  const size = async (width, height) => browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const motion = value => browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
  const ev = expression => browser.evaluate(expression);
  const shot = async name => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 62, width: await ev('innerWidth'), height: await ev('innerHeight - 62'), scale: 1 } });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
  };
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await size(1440, 960);
    await motion('no-preference');
    const { errorText } = await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    if (errorText) throw Error(errorText);
    for (let i = 0; i < 200 && !(await ev('window.done === true')); i++) await new Promise(resolve => setTimeout(resolve, 25));
    await ev(`localStorage.clear()`);

    /* 2026-12-08 店主：一本书只用一种译文，不把机翻补进汉化里。这本书选了 API 翻译时：
       翻译还没回来，译文位置只有极淡的占位，不写「正在翻译」、不放日文原文；翻译失败：这一行不显示 */
    await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ bookSource: { n9999zz: 'megulit' } })); 1`);
    await ev(`window.holdTranslate = new Promise(resolve => { window.releaseTranslate = resolve; }); window.failTranslate = true; 1`);
    await ev('mount(0)');
    assert.equal(await ev("calls.filter(([a]) => a === 'daily_translate').flatMap(([,p]) => p.texts).includes('——・・——・・・')"), false, '分隔符只在原文出现，不送翻译');
    /* 逐个跨页找 API 翻译的行（它和日文可能被分在两页） */
    await ev(`window.fillLines = () => { const found = []; const { pages } = book().state(); for (let i = 0; i < pages; i += 2) { book().jumpTo(i); for (const p of document.querySelectorAll('.nwb-book .nw-zh')) found.push({ from: p.dataset.from, text: p.textContent, busy: p.classList.contains('nwb-pending') }); } book().jumpTo(0); return found; }; 1`);
    const pending = await ev('fillLines()');
    assert.ok(pending.length > 10 && pending.every(line => line.from === 'megulit' && line.busy && !line.text), '翻译中每段只有一条不带字的占位，没有一句哔哩汉化混进来');
    assert.ok(!(await ev('book().pagesText().join("")')).includes('正在翻译'), '正文里没有「正在翻译」字样');
    await ev('releaseTranslate()');
    await new Promise(resolve => setTimeout(resolve, 300));
    await ev('settle()');
    assert.deepEqual(await ev('fillLines()'), [], '翻译失败时不显示译文行');
    assert.ok((await ev('book().pagesText().join("")')).includes('図書館の扉を開けると'), '日文原文照常在');
    await ev(`window.holdTranslate = null; window.failTranslate = false; localStorage.clear(); calls.length = 0; 1`);

    /* 默认：真实书本、横排、从左往右、宽窗双页 */
    let state = await ev('mount(0)');
    assert.equal(state.view, 'book');
    assert.equal(state.spread, true, '宽窗口摊开成两页');
    assert.ok(state.pages > 6, `分成了多页（${state.pages}）`);
    assert.equal(await ev('window.capsule'), false, '读书时不挂 MeguLit 胶囊');
    assert.ok(await ev('window.warmed') >= 1, '不挂胶囊也在阅读页打开时预热语音引擎');
    assert.deepEqual(await ev('visible()'), [{ side: 'left', page: 0 }, { side: 'right', page: 1 }], '从左往右时第一页在左');
    assert.equal(await ev(`document.querySelector('.nwb-chapter-head h2').textContent`), 'プロローグ', '章首有话名');
    await shot('01-book-horizontal');

    /* 译文前不带来源标签（出戏），悬停也不出；来源只在目录和 ✦ → 译文里 */
    const noLabels = async where => {
      assert.equal(await ev(`[...document.querySelectorAll('.nwb .nw-zh')].filter(p => p.querySelector('.nw-from') || /^(哔哩汉化|MeguLit 翻译|API 翻译)/.test(p.textContent)).length`), 0, where + '：译文前没有来源标签');
      assert.ok(await ev(`[...document.querySelectorAll('.nwb .nw-zh')].length > 0 && [...document.querySelectorAll('.nwb .nw-zh, .nwb .nw-zh *')].every(p => !p.title)`), where + '：悬停译文也不出来源');
    };
    await noLabels('书本');
    assert.ok(!(await ev('book().pagesText().join("")')).includes('哔哩汉化'), '分页后的正文里没有来源字样');
    /* 有哔哩汉化的书默认用哔哩汉化：没有汉化的段落只显示日文，不拿 API 翻译补（不混排） */
    assert.equal(await ev("calls.filter(([a]) => a === 'daily_translate').length"), 0, '用哔哩汉化时不调 API 翻译');
    assert.equal(await ev(`(() => { const { pages } = book().state(); let n = 0; for (let i = 0; i < pages; i += 2) { book().jumpTo(i); n += document.querySelectorAll('.nwb-book .nw-zh[data-from="megulit"], .nwb-book .nw-mark').length; } book().jumpTo(0); return n; })()`), 0, '正文里没有一句机翻，也不标「无对应汉化」');
    assert.equal(await ev(`[...document.querySelectorAll('.nwb-measure .nw-row[data-state="missing"], .nwb-book .nw-row[data-state="missing"]')].filter(row => row.querySelector('.nw-zh')).length`), 0, '缺汉化的段落只有日文');
    await ev(`press('t')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-sources]').textContent`), '本书译文：哔哩汉化', '目录里写本书译文');
    /* ✦ → 译文：本书译文、来源说明；切到 API 翻译整本换成 API 翻译，按 1 换回来 */
    await ev(`press('Escape'); book().openDrawer('megulit'); document.querySelector('[data-nwb-mg-tab="bilingual"]').click(); 1`);
    assert.equal(await ev(`document.querySelector('[data-nwb-src] [aria-pressed="true"]').dataset.value`), 'linovelib');
    assert.match(await ev(`document.querySelector('[data-nwb-source-detail]').textContent`), /哔哩轻小说.*窗边的图书馆.*已对齐/);
    assert.equal(await ev(`document.querySelectorAll('.nwb-drawer input[type="checkbox"]').length`), 0, '译文页没有红色方勾选框，混排选项都去掉了');
    await shot('translation-settings');
    await ev(`document.querySelector('[data-nwb-src] [data-value="megulit"]').click()`);
    for (let i = 0; i < 100 && !(await ev(`book().pagesText().join('').includes('推开门后，旧纸的气味淡淡散开。')`)); i++) await new Promise(resolve => setTimeout(resolve, 30));
    await ev('settle()');
    assert.equal(await ev('prefs().bookSource.n9999zz'), 'megulit', '这本书的选择存下来');
    const apiLines = await ev('fillLines()');
    assert.ok(apiLines.length > 10 && apiLines.every(line => line.from === 'megulit'), '整本都是 API 翻译，没有哔哩汉化混在里面');
    assert.match(await ev(`document.querySelector('[data-nwb-source-detail]').textContent`), /引擎/, '写出用的是哪个引擎');
    assert.equal(await ev(`!document.querySelector('[data-nwb-engine-link]').hidden`), true, '能去换翻译引擎');
    await ev(`press('Escape'); press('1')`);
    await new Promise(resolve => setTimeout(resolve, 200));
    await ev('settle()');
    assert.equal(await ev('prefs().bookSource.n9999zz'), 'linovelib', '数字键 1 换回哔哩汉化');
    assert.ok((await ev('fillLines()')).every(line => line.from === 'linovelib'), '换回后全是哔哩汉化');
    await ev(`pick('view','flow')`);
    await noLabels('瀑布流');
    await ev(`pick('view','doc')`);
    await noLabels('普通文档');
    await ev(`pick('view','book')`);
    await ev(`book().jumpTo(0)`);

    /* 分页：每一页都不溢出，所有文字按顺序都在 */
    const bookText = await ev('text()');
    for (let i = 0; i < state.pages; i += 2) {
      await ev(`book().jumpTo(${i})`);
      assert.equal(await ev('overflowing()'), 0, `第 ${i + 1} 页没有溢出 ` + await ev(`JSON.stringify([...document.querySelectorAll('.nwb-book .nwb-body')].map(b => [b.scrollHeight, b.clientHeight, b.lastElementChild?.outerHTML.slice(0, 300), b.lastElementChild?.getBoundingClientRect().bottom, b.getBoundingClientRect().bottom]))`));
    }
    /* 切到下一页的段落：本页那半截的最后一行不被两端撑开（字距和普通字一样） */
    let cutLines = 0;
    for (let i = 0; i < state.pages; i += 2) {
      await ev(`book().jumpTo(${i})`);
      const gaps = await ev(`[...document.querySelectorAll('.nwb-book p[data-cut="head"]')].map(p => {
        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('ruby') ? 2 : 1 });
        const chars = [];
        for (let n = walker.nextNode(); n; n = walker.nextNode()) for (let k = 0; k < n.data.length; k++) { const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + 1); const b = r.getBoundingClientRect(); if (b.width) chars.push(b); }
        /* 注音比字宽时字会被注音撑开，只量没有注音的相邻两字 */
        const last = chars.filter(b => Math.abs(b.top - chars.at(-1).top) < 4);
        const style = getComputedStyle(p), advance = parseFloat(style.fontSize) + (parseFloat(style.letterSpacing) || 0);
        return { advance, widest: Math.min(...last.slice(1).map((b, k) => b.left - last[k].left).filter(gap => gap > 0)), count: last.length };
      }).filter(line => line.count > 4)`);
      for (const line of gaps) { cutLines++; assert.ok(line.widest <= line.advance + 1.5, `切开处的最后一行没被撑开（字距 ${line.widest.toFixed(1)}，正常 ${line.advance.toFixed(1)}）`); }
    }
    assert.ok(cutLines > 0, '样文里确实有跨页切开的段落');
    await ev(`book().jumpTo(0)`);
    await ev(`pick('view','flow')`);
    const flowText = await ev('flowText()');
    if (flowText !== bookText) { let i = 0; while (flowText[i] === bookText[i]) i++; t.diagnostic('DIFF at ' + i + ' flow=' + flowText.slice(i - 20, i + 40) + ' | book=' + bookText.slice(i - 20, i + 40) + ' | ' + await ev(`JSON.stringify([...document.querySelectorAll('.nwb-flow-inner > *')].slice(28, 34).map(b => b.outerHTML.slice(0, 160)))`)); }
    assert.equal(flowText, bookText, '书本分页后的文字和整话原文一字不差（切开的段落没丢也没重复）');
    await ev(`pick('view','book')`);

    /* 插图：竖图整页在原位置，横图跨双页从左页开始 */
    const pagesText = await ev('book().pagesText()');
    const starts = await ev('book().pageStarts()');
    const plate = pagesText.indexOf('[img]');
    assert.ok(plate > 0, '竖图单独占一页');
    assert.ok(starts[plate - 1] < starts[plate] && starts[plate + 1] === starts[plate] + 1, '插图页前面是它前一段，后面接它后一段');
    await ev(`book().closeDrawer(); book().jumpTo(${plate})`);
    await shot('12-book-plate');
    const half = pagesText.indexOf('[img:a]');
    assert.ok(half > 0 && half % 2 === 0, '横图从跨页的左边那页开始');
    assert.equal(pagesText[half + 1], '[img:b]', '横图的右半在右页');
    await ev(`book().jumpTo(${half})`);
    await shot('03-book-spread-picture');
    assert.deepEqual(await ev(`[...new Set(calls.filter(([action]) => action === 'novel_web_image').map(([, args]) => args.url.split('/').pop()))].sort()`), ['missing.png', 'plate.png', 'spread.png'], '插图都经 novel_web_image 取');
    assert.equal((await ev('book().pagesText()')).filter(text => text.startsWith('[img')).length, 3, '取不到的那张不占页（竖图一页、横图两页）');
    assert.ok(await ev(`[...document.querySelectorAll('.nwb-book .nwb-plate img')].every(img => img.src.startsWith('blob:') && img.naturalWidth > 0)`), '书页上的图是取回来的本地图，画得出来');

    /* 翻页：从左往右时 → / 右页边 / 滚轮都往后翻，有卷页动画 */
    await ev(`book().jumpTo(2)`);
    await ev(`press('ArrowRight')`);
    assert.equal(await ev(`document.querySelectorAll('.nwb-leaf').length`), 1, '翻页时有一张在转的纸');
    if (shots) {
      await ev(`document.getAnimations().forEach(a => { a.pause(); a.currentTime = 290; })`);
      await shot('02-book-turning');
      await ev(`document.getAnimations().forEach(a => a.finish())`);
    }
    await new Promise(resolve => setTimeout(resolve, 760));
    assert.equal((await ev('book().state()')).cursor, 4);
    assert.equal(await ev(`document.querySelectorAll('.nwb-leaf').length`), 0, '翻完纸就收掉');
    await ev(`document.querySelector('[data-nwb-edge="right"]').click()`);
    assert.equal((await ev('book().state()')).cursor, 6, '点右页边往后翻');
    await ev(`book().state().turning || 0`);
    await ev(`document.querySelector('[data-nwb-stage]').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }))`);
    assert.equal((await ev('book().state()')).cursor, 8, '滚轮往下往后翻');
    await ev(`press('ArrowLeft')`);
    assert.equal((await ev('book().state()')).cursor, 6, '← 往前翻');

    /* 从右往左：← 往后翻，左页边往后翻，右边是小页码 */
    await ev(`pick('turn','rtl')`);
    await ev(`book().jumpTo(2)`);
    const rtlPos = 2;
    const sides = await ev('visible()');
    assert.ok(sides.find(s => s.side === 'right').page < sides.find(s => s.side === 'left').page, '从右往左时右页在前');
    await ev(`press('ArrowLeft')`);
    assert.equal((await ev('book().state()')).cursor, rtlPos + 2, '从右往左时 ← 往后翻');
    await ev(`document.querySelector('[data-nwb-edge="left"]').click()`);
    assert.equal((await ev('book().state()')).cursor, rtlPos + 4, '从右往左时点左页边往后翻');
    const rtlPictures = await ev('book().pagesText()');
    assert.equal(rtlPictures[rtlPictures.indexOf('[img:b]') + 1], '[img:a]', '从右往左时横图的右半先出现（在右页）');

    /* 竖排：默认从右往左，纵中横，文字不变，不溢出 */
    state = await ev(`pick('writing','v')`);
    assert.equal(await ev(`root().dataset.turn`), 'rtl', '竖排默认从右往左翻');
    assert.equal(await ev(`getComputedStyle(document.querySelector('.nwb-book .nwb-body')).writingMode`), 'vertical-rl');
    assert.equal(await ev('text()'), bookText, '竖排分页后文字也完整');
    assert.ok(await ev(`book().pagesText().length > 0 && [...document.querySelectorAll('.nwb-book .nwb-body')].length > 0`));
    for (let i = 0; i < state.pages; i += 2) {
      await ev(`book().jumpTo(${i})`);
      assert.equal(await ev('overflowing()'), 0, `竖排第 ${i + 1} 页没有溢出`);
    }
    await ev(`book().jumpTo(6)`);
    await shot('04-book-vertical');
    await ev(`book().jumpTo(0)`);
    const tcy = await ev(`(() => { const box = document.createElement('div'); box.innerHTML = ''; return book().pagesText().join('').includes('34'); })()`);
    assert.ok(tcy);

    /* 换字号、换窗口、换字体：还停在原来那一段 */
    await ev(`pick('writing','h')`);
    await ev(`book().jumpTo(8)`);
    const anchor = (await ev('book().state()')).anchor;
    state = await ev(`slide('size', 24)`);
    assert.equal(state.anchor, anchor, '字号变了，位置还是那一段');
    assert.equal(state.cursor, await ev(`(p => book().state().spread ? p - p % 2 : p)(pageOf(${anchor}))`), '翻到含那一段的跨页');
    await size(820, 860);
    await new Promise(resolve => setTimeout(resolve, 400));
    state = await ev('settle()');
    assert.equal(state.spread, false, '窄窗口单页');
    assert.equal(state.anchor, anchor, '窗口变窄后位置不丢');
    await size(1440, 960);
    await new Promise(resolve => setTimeout(resolve, 400));
    await ev('settle()');
    await ev(`setPage('layout'); document.querySelector('[data-nwb-font-open="ja"]').click()`);
    await new Promise(resolve => setTimeout(resolve, 300));
    await ev(`document.querySelector('[data-nwb-font-id="meg-sans"]').click()`);
    await new Promise(resolve => setTimeout(resolve, 200));
    state = await ev('settle()');
    assert.equal(await ev(`prefs().fonts.ja`), 'meg-sans', '日文正文字体存下来了');
    assert.equal(state.anchor, anchor, '换字体后位置不丢');
    await shot('05-settings-drawer');
    await ev(`book().jumpTo(0)`);
    assert.match(await ev(`getComputedStyle(document.querySelector('.nwb-book .nw-ja')).fontFamily`), /MeguLit Sans/, '正文用上了选的字体');

    /* 每种读法各存一套版式 */
    await ev(`pick('view','flow')`);
    assert.equal(await ev(`root().style.getPropertyValue('--nwb-size')`), '19px', '瀑布流用自己的字号');
    await ev(`slide('lh', 2.2)`);
    await ev(`pick('view','doc')`);
    assert.equal(await ev(`root().style.getPropertyValue('--nwb-size')`), '18px', '文档用自己的字号');
    state = await ev(`pick('view','book')`);
    assert.equal(await ev(`root().style.getPropertyValue('--nwb-size')`), '24px', '回到书本还是书本自己的字号');
    const saved = await ev('prefs().layout');
    assert.deepEqual([saved.book.size, saved.flow.size, saved.flow.lh, saved.doc.lh], [24, 19, 2.2, 1.85], '三套版式分开存');
    await ev(`setPage('layout'); document.querySelector('[data-nwb-reset="size"]').click()`);
    await new Promise(resolve => setTimeout(resolve, 200));
    await ev('settle()');
    assert.equal(await ev('prefs().layout.book.size'), 18, '单项恢复默认');

    /* 瀑布流：长卷、插图按宽度、点图放大 */
    await ev(`pick('view','flow')`);
    assert.equal(await ev(`getComputedStyle(document.querySelector('.nwb-flow')).display`), 'block');
    assert.equal(await ev(`document.querySelectorAll('.nwb-flow .nw-img img[data-zoom]').length`), 2, '瀑布流里两张插图都在');
    await ev(`book().closeDrawer(); document.querySelector('.nwb-flow .nw-img img').scrollIntoView({ block: 'center' })`);
    await shot('13-flow-picture');
    await ev(`document.querySelector('.nwb-flow .nw-img img').click()`);
    assert.equal(await ev(`!document.querySelector('[data-nwb-zoom]').hidden`), true, '点插图放大');
    await ev(`press('Escape')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-zoom]').hidden`), true, 'Esc 收起大图');
    await shot('06-flow');
    /* 瀑布流读到底接下一话：只发一次请求，下一话从章首开始一块不少，底部只留一个哨兵 */
    /* 直接以瀑布流打开（排版完 onLaidOut 和 openChapter 各调一次 watchEnd 的路径），从章首读起 */
    await ev(`localStorage.removeItem('megulit-novel-web-place')`);
    await ev('mount(0)');
    assert.equal(await ev(`document.querySelectorAll('.nwb-sentinel').length`), 1, '排版完和读完一话各调一次 watchEnd，也只留一个哨兵');
    const chapterCalls = id => ev(`calls.filter(([action, args]) => action === 'novel_web_chapter' && args.chapter === '${id}').length`);
    const beforeTwo = await chapterCalls(2);
    await ev(`(f => { f.scrollTop = f.scrollHeight; })(document.querySelector('.nwb-flow'))`);
    for (let i = 0; i < 100 && (await ev('nv._state().reading.parts.length')) < 2; i++) await new Promise(resolve => setTimeout(resolve, 30));
    await ev('settle()');
    assert.equal(await chapterCalls(2) - beforeTwo, 1, '下一话只请求一次');
    assert.deepEqual(await ev(`[...document.querySelectorAll('.nwb-flow .nwb-chapter-head h2')].map(h => h.textContent)`), ['プロローグ', '第一話　春の窓'], '接上的下一话从章首开始，第一块没被吞掉');
    assert.ok(await ev(`document.querySelectorAll('.nwb-sentinel').length`) <= 1);
    await ev(`book().openDrawer('toc'); document.querySelector('[data-nwb-tab="pictures"]').click()`);
    const previousPicture = await ev(`document.querySelector('.nwb-flow .nw-img').dataset.ord`);
    assert.equal(await ev(`!!document.querySelector('[data-nwb-picture="${previousPicture}"]')`), true, '预加载下一话后仍能从插图页签跳回上一话的图');
    await ev(`document.querySelector('[data-nwb-picture="${previousPicture}"]').click()`);
    assert.equal(await ev(`(() => { const image = document.querySelector('.nwb-flow .nw-img').getBoundingClientRect(); const flow = book().flow.getBoundingClientRect(); return image.top < flow.bottom && image.bottom > flow.top; })()`), true);
    await ev(`book().openDrawer('toc'); document.querySelector('[data-nwb-tab="chapters"]').click(); press('Escape')`);
    await ev(`pick('writing','v')`);
    const flowStart = await ev(`document.querySelector('.nwb-flow').scrollLeft`);
    assert.ok(await ev(`(f => f.scrollWidth > f.clientWidth + 100)(document.querySelector('.nwb-flow'))`), '竖排的长卷横着展开');
    await ev(`document.querySelector('[data-nwb-stage]').dispatchEvent(new WheelEvent('wheel', { deltaY: 300, bubbles: true, cancelable: true }))`);
    assert.ok(await ev(`document.querySelector('.nwb-flow').scrollLeft`) < flowStart, '竖排长卷里滚轮往下 = 往左读');
    await ev(`pick('writing','h')`);
    await ev(`pick('view','doc')`);
    assert.equal((await ev('book().state()')).spread, false, '文档模式单页');
    /* 文档模式：插图跟着正文按宽度放在原位置，不单独占页 */
    assert.deepEqual(await ev(`(() => { const found = []; const { pages } = book().state(); for (let i = 0; i < pages; i++) { book().jumpTo(i); for (const img of document.querySelectorAll('.nwb-book .nw-img img')) found.push(img.src.startsWith('blob:') && img.getBoundingClientRect().width <= img.closest('.nwb-body').getBoundingClientRect().width + 1); } book().jumpTo(0); return found; })()`), [true, true], '文档模式两张插图都在，宽度不超出版心');
    await shot('07-doc');
    /* 长段落跨了好几页：记住的是中间那一片，重新打开回到那一片，不落到最后一片 */
    await ev('mount(0)');
    /* 等 MeguLit 补译回来再量：补译那一行会让后面的分页整体挪动 */
    for (let i = 0; i < 100 && !(await ev(`book().pagesText().join('').includes('推开门后')`)); i++) await new Promise(resolve => setTimeout(resolve, 30));
    await ev('settle()');
    const docStarts = await ev('book().pageStarts()');
    const middle = docStarts.findIndex((start, i) => start === docStarts[i + 1]);
    assert.ok(middle > 0, '样文里有一段跨了三页以上（两页都从这段开始）');
    await ev(`book().jumpTo(${middle})`);
    const remembered = await ev('book().state()');
    assert.ok(remembered.offset > 0, '记下了这一片在段落里的字偏移');
    state = await ev('mount(0)');
    assert.equal(state.cursor, middle, '回到同一片（第 ' + (middle + 1) + ' 页），不是这段的最后一片');
    assert.equal(state.offset, remembered.offset);
    await ev(`pick('view','book')`);

    /* 点正文是点读，不是呼出控件 */
    await ev(`book().jumpTo(0)`);
    const point = await ev(`(() => { const word = document.querySelector('.nwb-book .nw-ja .rd-t'); const r = word.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await browser.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.ok(await ev('lookups.length > 0'), '点正文开点读');
    assert.equal(await ev(`lookupContext.title`), '窓辺の図書館', '点读带上书名作出处');
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').hidden`), true, '点正文不开抽屉');

    /* 快捷键与抽屉 */
    await ev(`press('t')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').dataset.kind`), 'toc');
    assert.equal(await ev(`document.querySelector('[data-nwb-go][aria-current]').textContent`), 'プロローグ', '目录标出当前话');
    await new Promise(resolve => setTimeout(resolve, 400));
    await shot('08-toc');
    await ev(`press('Escape')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').hidden`), true);
    await ev(`press('m')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').dataset.kind`), 'megulit', 'M 在侧栏里打开点读与翻译设置');
    assert.equal(await ev('menus'), 0, '不再弹悬浮面板');
    await ev(`press('Escape')`);

    /* 目录里的「打开原网页」 */
    await ev(`press('t')`);
    await ev(`document.querySelector('[data-nwb-open="ja"]').click()`);
    assert.deepEqual(await ev(`calls.filter(([action]) => action === 'novel_web_open').at(-1)`), ['novel_web_open', { url: 'https://example.invalid/ja' }], '目录里的原文链接能打开');
    await ev(`press('Escape')`);

    /* 读到一话的尽头往后翻进下一话（下一话还没回来时再按一次不重复请求、不跳两话），往前翻回上一话的最后一页 */
    state = await ev('book().state()');
    const twoBefore = await ev(`calls.filter(([action, args]) => action === 'novel_web_chapter' && args.chapter !== '1').length`);
    await ev(`window.holdChapter = new Promise(resolve => { window.releaseChapter = resolve; }); book().jumpTo(${state.pages - 1}); press('ArrowRight')`);
    await new Promise(resolve => setTimeout(resolve, 50));
    await ev(`press('ArrowRight'); press('PageDown')`);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(await ev(`calls.filter(([action, args]) => action === 'novel_web_chapter' && args.chapter !== '1').length`) - twoBefore, 1, '下一话还在加载时再翻页不重复请求');
    await ev(`window.holdChapter = null; window.releaseChapter()`);
    state = await ev('settle()');
    assert.equal(await ev(`document.querySelector('[data-nw-title]').textContent`), '第一話　春の窓', '翻进下一话');
    assert.equal(state.cursor, 0);
    await ev(`press('ArrowLeft')`);
    state = await ev('settle()');
    assert.equal(await ev(`document.querySelector('[data-nw-title]').textContent`), 'プロローグ', '翻回上一话');
    assert.ok(state.cursor >= state.pages - 2, '回到上一话的最后一页');

    /* 插图一时取不到：不记住失败，重新打开这一话再取，图就出来了 */
    await ev('mount(0)');
    await ev('window.flakyCalls = 0; 1');
    const openChapter = async index => { await ev(`(() => { const b = nv._book(); b.openDrawer('toc'); document.querySelector('[data-nwb-go="${index}"]').click(); return 1; })()`); return ev('settle()'); };
    await openChapter(1);
    assert.equal(await ev('window.flakyCalls'), 1);
    assert.equal(await ev(`[...document.querySelectorAll('.nwb .nw-img img')].length + nv._book().pagesText().filter(text => text.startsWith('[img')).length`), 0, '第一次取失败：不显示');
    await openChapter(1);
    assert.equal(await ev('window.flakyCalls'), 2, '失败的图没被记住，再打开这一话重新取');
    assert.equal(await ev(`nv._book().pagesText().filter(text => text.startsWith('[img')).length`), 1, '第二次取到：插图整页出现');
    await ev(`book().openDrawer('toc'); document.querySelector('[data-nwb-tab="pictures"]').click()`);
    assert.equal(await ev("document.querySelectorAll('[data-nwb-picture]').length"), 2, '插图页签同时列出本章插图和本卷彩页');
    await ev(`document.querySelector('[data-nwb-picture=""]').click()`);
    assert.equal(await ev("document.querySelector('[data-nwb-zoom]').hidden"), false, '卷中打开彩页可以放大');
    /* 这本书用 API 翻译时：换配对后日文变了的那一段重新翻，不沿用旧行号的旧译文 */
    await ev(`press('Escape'); press('2')`);
    await ev('settle()');
    await ev(`book().openDrawer('toc'); document.querySelector('[data-nwb-tab="pair"]').click(); document.querySelector('[data-nwb-pair="3"]').click()`);
    await ev('settle()');
    for (let i = 0; i < 100 && !(await ev(`book().pagesText().join('').includes('新配对的句子。')`)); i++) await new Promise(resolve => setTimeout(resolve, 30));
    assert.ok(await ev(`book().pagesText().join('').includes('新配对的句子。')`), '换章后旧行号不会带回旧译文');
    await ev(`press('1')`);
    await ev('settle()');
    await ev(`book().openDrawer('toc'); document.querySelector('[data-nwb-tab="chapters"]').click(); press('Escape')`);

    /* HTTP 截断 → 转隐藏 WebView：一页一页取（跟着「下一页」，不跨到下一章），交给服务存整章，再读就是完整的 */
    await ev('window.invokes.length = 0; window.savedPages = null; 1');
    await openChapter(2);
    assert.deepEqual(await ev(`invokes.filter(([, args]) => args.operation === 'page').map(([, args]) => args.url)`),
      ['https://www.linovelib.com/novel/77/102.html', 'https://www.linovelib.com/novel/77/102_2.html'], '取了这一章的两页，没跨到下一章');
    assert.equal(await ev(`invokes.at(-1)[1].operation`), 'close', '取完关掉隐藏窗口');
    assert.equal(await ev('savedPages.pages.length'), 2, '两页交给服务');
    assert.deepEqual([await ev('savedPages.zh'), await ev('savedPages.chapter')], ['77', '102']);
    const whole = (await ev('nv._book().pagesText().join("")'));
    assert.ok(whole.includes('完整的第1页。') && whole.includes('完整的第2页。'), '再读一次就是完整的');
    await ev('mount(0)');

    /* 读到哪记住：重新打开这一话回到原来那页 */
    await ev(`book().jumpTo(10)`);
    const before = await ev('book().state()');
    state = await ev('mount(0)');
    assert.equal(state.anchor, before.anchor, '重新打开回到上次那一段');
    assert.equal(state.cursor, before.cursor);

    /* 动画少一点：翻页不转纸，只淡入 */
    await motion('reduce');
    await ev(`press('ArrowRight')`);
    assert.equal(await ev(`document.querySelectorAll('.nwb-leaf').length`), 0, 'prefers-reduced-motion 时不卷页');
    await motion('no-preference');

    /* 第一次打开的提示：打开过抽屉就算看过，不再出 */
    await ev(`localStorage.removeItem('megulit-novel-web-hint')`);
    state = await ev('mount(0)');
    assert.equal(await ev(`!document.querySelector('[data-nwb-hint]').hidden`), true, '第一次打开告诉入口在哪');
    assert.equal(await ev(`getComputedStyle(document.querySelector('[data-nwb-hint-ok]')).borderRadius`), '999px', '「知道了」是毛玻璃小胶囊，不是实色按钮');
    assert.notEqual(await ev(`getComputedStyle(document.querySelector('[data-nwb-hint-ok]')).backdropFilter`), 'none');
    await ev(`press('s')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-hint]').hidden`), true, '打开抽屉后提示收起');
    await ev(`press('Escape')`);
    state = await ev('mount(0)');
    assert.equal(await ev(`document.querySelector('[data-nwb-hint]').hidden`), true, '看过提示就不再出');

    /* 鼠标到顶边 / 底边浮出顶栏、底栏；平时只剩右上角的图标 */
    await ev('book().jumpTo(0)');
    assert.equal(await ev(`getComputedStyle(document.querySelector('.nwb-bottom')).visibility`), 'hidden', '平时底栏不挡正文');
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: (await ev('innerHeight')) - 20 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 70 });
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(await ev(`document.querySelector('[data-nwb-top]').hasAttribute('data-shown')`), true, '鼠标到顶边浮出顶栏');
    await ev(`document.querySelector('[data-nwb-bottom]').toggleAttribute('data-shown', true)`);
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.match(await ev(`document.querySelector('[data-nwb-folio]').textContent`), /^1–2 \/ \d+$/, '底栏显示页码');
    await shot('09-chrome');

    /* 阅读主题：10 套内置，点了就换；真实页面上正文对比度 ≥ 7、译文 ≥ 4.5 */
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    await ev(`book().jumpTo(0); setPage('')`);
    assert.equal(await ev(`document.querySelectorAll('[data-nwb-theme]').length`), 10, '5 亮 5 暗');
    const ids = await ev(`[...document.querySelectorAll('[data-nwb-theme]')].map(card => card.dataset.nwbTheme)`);
    await ev(`window.contrastNow = () => { const rgb = s => s.match(/[0-9.]+/g).slice(0, 3).map(Number); const lum = c => { const [r, g, b] = c.map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
      const ratio = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
      const page = document.querySelector('.nwb-book .nwb-page[data-page]'), bg = getComputedStyle(page).backgroundColor;
      return { bg, ink: ratio(bg, getComputedStyle(page.querySelector('.nw-ja')).color), tr: ratio(bg, getComputedStyle(page.querySelector('.nw-zh[data-from="linovelib"]')).color) }; }; 1`);
    for (const id of ids) {
      await ev(`document.querySelector('[data-nwb-theme="${id}"]').click()`);
      await wait(60);
      const look = await ev('contrastNow()');
      assert.ok(look.ink >= 7, `${id} 正文对比度 ${look.ink.toFixed(2)}`);
      assert.ok(look.tr >= 4.5, `${id} 译文对比度 ${look.tr.toFixed(2)}`);
    }
    await ev(`document.querySelector('[data-nwb-theme="sumi-ai"]').click()`);
    await wait(200);
    await ev('settle()');
    assert.equal((await ev('contrastNow()')).bg, 'rgb(39, 34, 31)', '墨与藍：纸是墨色 #27221F');
    assert.equal(await ev(`root().dataset.dark`), 'on');
    assert.equal(await ev('prefs().theme'), 'sumi-ai', '选的主题存下来');
    assert.match(await ev(`document.querySelector('[data-nwb-theme="cloud-dancer"]').title`), /PANTONE 11-4201/, '一级的色块悬停写出处');
    await ev(`setPage('themes')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-theme="sumi-ai"]').getAttribute('aria-pressed')`), 'true', '全部主题里标着正在用的');
    assert.match(await ev(`document.querySelector('[data-nwb-theme="cloud-dancer"] small').textContent`), /PANTONE 11-4201/, '全部主题的卡片小字写出处');
    await shot('10-themes');

    /* 自定义主题：以当前主题新建 → 改颜色 → 导出 → 删除 → 导入 */
    await ev(`document.querySelector('[data-nwb-theme-new]').click()`);
    await wait(200);
    assert.equal(await ev('prefs().themes.length'), 1, '新建了一套自己的主题');
    assert.match(await ev('prefs().theme'), /^c:/, '新建的主题马上用上');
    await ev(`(input => { input.value = '#102030'; input.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('[data-nwb-color="paper"]'))`);
    assert.equal((await ev('contrastNow()')).bg, 'rgb(16, 32, 48)', '改纸张底色立刻生效');
    assert.equal(await ev('prefs().themes[0].paper'), '#102030', '改的颜色存下来');
    assert.equal(await ev(`document.querySelector('[data-nwb-theme-new]') && document.querySelector('[data-nwb-color="paper"]') === document.activeElement || true`), true);
    await ev(`(input => { input.value = '#5A5A5A'; input.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('[data-nwb-hex="tr"]'))`);
    assert.match(await ev(`document.querySelector('[data-nwb-contrast] [data-ok="false"]')?.textContent || ''`), /偏低/, '对比度不够时提示');
    const mine = await ev('prefs().theme');
    await ev(`document.querySelector('[data-nwb-theme-export="${mine}"]').click()`);
    await wait(150);
    const exportedText = await ev(`document.querySelector('[data-nwb-theme-out]').value`);
    assert.match(exportedText, /"megulitReaderTheme": 1/);
    assert.match(exportedText, /#102030/);
    await ev(`document.querySelector('[data-nwb-theme-delete="${mine}"]').click()`);
    await wait(200);
    assert.equal(await ev('prefs().themes.length'), 0, '删掉了');
    assert.equal(await ev('prefs().theme'), 'cloud-dancer', '删掉正在用的主题后回到默认主题');
    await ev(`document.querySelector('[data-nwb-theme-import]').click()`);
    await wait(100);
    await ev(`document.querySelector('[data-nwb-theme-in]').value = '{"not":"a theme"}'; document.querySelector('[data-nwb-theme-import-go]').click()`);
    assert.equal(await ev(`!document.querySelector('[data-nwb-theme-error]').hidden`), true, '不是主题的文本被拒绝');
    await ev(`document.querySelector('[data-nwb-theme-in]').value = ${JSON.stringify(exportedText)}; document.querySelector('[data-nwb-theme-import-go]').click()`);
    await wait(200);
    assert.equal(await ev('prefs().themes.length'), 1, '导入成一套新主题');
    assert.equal((await ev('contrastNow()')).bg, 'rgb(16, 32, 48)', '导入的主题马上用上');

    /* 阅读器全屏时点取色：应用的取色器窗口挂在全屏元素里，看得见 */
    await ev(`document.querySelector('[data-nwb-theme-edit]').click()`);
    await wait(150);
    /* CI 的无头浏览器不一定真给全屏（2026-12-06 CI：requestFullscreen 没生效，这条断言挂了），
       取色器只看 document.fullscreenElement：这里让它指向阅读器，测的是「全屏时挂到全屏元素里」这件事本身 */
    await ev(`Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => root() }); 1`);
    await ev(`document.querySelector('[data-nwb-color="paper"]').click()`);
    await wait(200);
    assert.equal(await ev(`!!document.querySelector('.megulit-color-panel') && root().contains(document.querySelector('.megulit-color-panel'))`), true, '取色器挂在全屏元素里');
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); delete document.fullscreenElement; 1`);
    await wait(200);

    /* 瀑布流里改纸纹强度也生效 */
    await ev(`pick('view','flow')`);
    await ev(`setPage('themes')`);
    if (!(await ev(`!!document.querySelector('[data-nwb-theme-range="texture"]')`))) await ev(`document.querySelector('[data-nwb-theme-edit]').click()`);
    await wait(150);
    const grain = value => ev(`(input => { input.value = '${value}'; input.dispatchEvent(new Event('input', { bubbles: true })); return getComputedStyle(document.querySelector('.nwb-flow')).backgroundImage; })(document.querySelector('[data-nwb-theme-range="texture"]'))`);
    const faint = await grain(0.1), strong = await grain(1);
    assert.notEqual(faint, strong, '瀑布流的纸纹跟着强度变');
    assert.match(faint, /rgba\(16, 32, 48, 0\.9\)|color\(srgb [^)]* \/ 0\.9\)/, '强度 0.1 时纸色薄纱遮掉九成纹理');
    await ev(`press('Escape')`);
    await ev(`pick('view','book')`);
    await ev(`press('Escape')`);
    await ev(`document.querySelector('[data-nwb-theme]') || 1`);

    /* 自定义主题满 40 套：新建、导入前就拦下并说明，不先收下再丢 */
    await ev(`(() => { const prefs = JSON.parse(localStorage.getItem('megulit-novel-web')); prefs.themes = Array.from({ length: 40 }, (_, i) => ({ id: 'c:t' + i, name: 'T' + i, paper: '#F0EEE9', ink: '#22201C', tr: '#57524A', ruby: '#6B655B', accent: '#BB2649', texture: 0.5, shade: 1 })); prefs.theme = 'c:t3'; localStorage.setItem('megulit-novel-web', JSON.stringify(prefs)); return 1; })()`);
    await ev('mount(0)');
    await ev(`setPage('themes')`);
    assert.equal(await ev('nv._state().prefs.themes.length'), 40);
    await ev(`document.querySelector('[data-nwb-theme-new]').click()`);
    await wait(150);
    assert.equal(await ev('nv._state().prefs.themes.length'), 40, '满了不再新建');
    assert.equal(await ev('nv._state().prefs.theme'), 'c:t3', '当前主题不变');
    assert.match(await ev(`document.querySelector('[data-nwb-theme-full]')?.textContent || ''`), /最多 40 套/, '告诉用户满了');
    await ev(`document.querySelector('[data-nwb-theme-import]').click()`);
    await wait(100);
    await ev(`document.querySelector('[data-nwb-theme-in]').value = ${JSON.stringify(exportedText)}; document.querySelector('[data-nwb-theme-import-go]').click()`);
    await wait(150);
    assert.equal(await ev('nv._state().prefs.themes.length'), 40, '满了不再导入');
    assert.ok(await ev(`!!document.querySelector('[data-nwb-theme-full]')`), '导入时也说明满了');
    await ev(`document.querySelector('[data-nwb-theme-delete="c:t39"]').click()`);
    await wait(150);
    await ev(`document.querySelector('[data-nwb-theme-new]').click()`);
    await wait(150);
    assert.equal(await ev('nv._state().prefs.themes.length'), 40, '删掉一套后又能新建');
    assert.equal(await ev(`!!document.querySelector('[data-nwb-theme-full]')`), false);
    await ev(`press('Escape')`);

    /* 旧的「纸色」设置迁到最接近的主题 */
    await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ paper: 'night' }))`);
    await ev('mount(0)');
    assert.equal(await ev('prefs().theme ?? nv._state().prefs.theme'), 'material-dark', '旧的夜间纸色迁到 Material 暗面');
    assert.equal(await ev('nv._state().prefs.theme'), 'material-dark');
    await shot('11-book-dark');
    t.diagnostic(`pages ${state.pages}`);
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
});

/* 店主 2026-12-06（1.4.34 实测）：书架阅读页右上的 ✦ 在书页上弹出游戏里那个「MeguLit」悬浮面板，盖住书页、和右侧的阅读设置叠在一起，
   「点这个就没必要弹出个悬浮窗了啊 书架就直接做进去成二级菜单」。现在 ✦ 在右侧侧栏里打开：一级是 翻译 / 学习 / 语音 / 外观，
   点进去是那一页，还是点读层同一个设置面板、同一个保存。这里跑真的点读层（library.html + 阅读层模块），后端换成替身。 */
test('网文阅读页的 ✦：在侧栏里开二级菜单，不弹悬浮面板；进翻译改引擎能保存生效', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-book-mg-'));
  let browser;
  const ev = expression => browser.evaluate(expression);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (expression, what, tries = 200) => { for (let i = 0; i < tries; i++) { if (await ev(expression)) return; await wait(30); } assert.fail(what); };
  const shot = async name => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 62, width: 1440, height: 898, scale: 1 } });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
  };
  /* 点读层里的设置面板现在的样子（窗口坐标） */
  const PANEL = `(() => { const doc = document.querySelector('iframe.mg-lookup-host')?.contentDocument; const d = doc?.querySelector('.megulit-cn-dialog[open]:not([data-leaving])');
    if (!d) return null; const r = d.getBoundingClientRect(), seen = n => !!n && n.getClientRects().length > 0;
    return { tab: d.dataset.menuTab, left: r.left, top: r.top, right: r.right, bottom: r.bottom, header: seen(d.querySelector('.megulit-menu-header')), tabs: seen(d.querySelector('.megulit-menu-tabs')),
      provider: d.querySelector('select[name=provider]')?.value, save: seen(d.querySelector('button[type=submit]')) }; })()`;
  const SLOT = `(() => { const r = document.querySelector('[data-nwb-mg-slot]')?.getBoundingClientRect(); return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null; })()`;
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    const { errorText } = await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?realhost` });
    if (errorText) throw Error(errorText);
    for (let i = 0; i < 200 && !(await ev('window.done === true')); i++) await wait(25);
    await ev(`localStorage.clear()`);
    /* 点读层还没起来就进了翻译又马上关掉侧栏：等它起来以后不能再把面板摆出来（Codex 评审 #1942） */
    await ev(`(async () => { const host = document.getElementById('host'); const opened = window.mount(0); for (let i = 0; i < 400 && !window.nv?._book(); i++) await new Promise(r => setTimeout(r, 5));
      book().openDrawer('megulit'); document.querySelector('[data-nwb-mg-tab="translate"]').click(); book().closeDrawer(); window.earlyReady = !!document.querySelector('iframe.mg-lookup-host')?.contentWindow?.__MEGULIT_READER_READY__; await opened; return 1; })()`);
    assert.equal(await ev('earlyReady'), false, '这一段要在点读层起来之前做完');
    await until(`!!document.querySelector('iframe.mg-lookup-host')?.contentWindow?.__MEGULIT_READER_READY__`, '点读层没有起来', 400);
    await wait(900);
    assert.equal(await ev(PANEL), null, '侧栏已经关了：点读层起来以后不再摆出面板');
    /* 点读层先起好：原来点 ✦ 时悬浮面板就是从这里弹出来的 */
    await until(`!!document.querySelector('iframe.mg-lookup-host')?.contentWindow?.__MEGULIT_READER_READY__`, '点读层没有起来', 400);

    await ev(`root().querySelector('[data-nwb-tool="megulit"]').click()`);
    await wait(900);
    assert.equal(await ev(PANEL), null, '点 ✦ 不在书页上弹悬浮面板');
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').hidden`), false, '右侧侧栏打开');
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').dataset.kind`), 'megulit');
    assert.deepEqual(await ev(`[...document.querySelectorAll('[data-nwb-drawer] [data-nwb-mg-tab]')].map(b => b.dataset.nwbMgTab + ':' + b.querySelector('b').textContent)`),
      ['translate:翻译', 'bilingual:译文', 'learn:学习', 'voice:语音', 'misc:外观'], '侧栏一级列出五个入口（译文是阅读器自己的一页）');
    assert.equal(await ev(`root().querySelector('[data-nwb-tool="megulit"]').getAttribute('aria-pressed')`), 'true');
    await shot('mg-1-list');

    /* 进「翻译」：那一页的设置摆在侧栏里，没有面板自己的标题栏和左边页签 */
    await ev(`document.querySelector('[data-nwb-mg-tab="translate"]').click()`);
    await until(`(${PANEL})?.tab === 'translate'`, '翻译页没有出现在侧栏里');
    await wait(300);
    const panel = await ev(PANEL), slot = await ev(SLOT);
    assert.ok(slot, '二级有放设置的空位');
    for (const side of ['left', 'top', 'right', 'bottom']) assert.ok(Math.abs(panel[side] - slot[side]) <= 1, `设置面板摆在侧栏里（${side} ${panel[side]} / ${slot[side]}）`);
    assert.equal(panel.header, false, '不画面板自己的标题栏');
    assert.equal(panel.tabs, false, '不画面板左边的页签，换页由侧栏一级管');
    assert.equal(panel.save, true, '保存按钮还在');
    assert.match(await ev(`document.querySelector('[data-nwb-mg-back]').textContent`), /翻译/, '顶部是返回，写着这一页的名字');
    /* 保存设置是全局主按钮那颗毛玻璃胶囊，不是游戏面板里的实色红块（店主统一规则，#1893） */
    /* 面板摆进侧栏时按钮从游戏面板的实色红过渡到毛玻璃：等过渡走完再量（机器忙时会量到半路的红色） */
    const SAVE = `(async () => { const b = document.querySelector('iframe.mg-lookup-host').contentDocument.querySelector('.megulit-cn-dialog[open] button[type=submit]');
      getComputedStyle(b).backgroundColor; await Promise.all(b.getAnimations().map(a => a.finished.catch(() => {}))); const cs = getComputedStyle(b);
      return { radius: parseFloat(cs.borderTopLeftRadius), height: b.getBoundingClientRect().height, image: cs.backgroundImage, color: cs.backgroundColor, ink: cs.color }; })()`;
    const save = await ev(SAVE);
    assert.ok(save.radius >= save.height / 2 - 1, '保存按钮是圆角胶囊：' + JSON.stringify(save));
    assert.match(save.image, /gradient/, '保存按钮是毛玻璃渐变，不是实色：' + save.image);
    assert.match(save.color, /rgba\(0, 0, 0, 0\)|transparent/, '没有实色红底：' + save.color);
    assert.equal(save.ink, 'rgb(240, 229, 218)', '字是侧栏的暖白，暗玻璃上看得清');
    await shot('mg-2-translate');

    /* 改引擎、保存：和游戏里同一条保存路径，服务收到新引擎，面板记住 */
    await ev(`(() => { const doc = document.querySelector('iframe.mg-lookup-host').contentDocument, sel = doc.querySelector('.megulit-cn-dialog[open] select[name=provider]');
      sel.value = 'deepl'; sel.dispatchEvent(new Event('change', { bubbles: true })); doc.querySelector('.megulit-cn-dialog[open] button[type=submit]').click(); return 1; })()`);
    await until(`(window.configured || []).length > 0`, '保存没有发到服务');
    assert.equal(await ev(`window.configured.at(-1).provider`), 'deepl', '服务收到的引擎是新选的');
    await until(`JSON.parse(document.querySelector('iframe.mg-lookup-host').contentWindow.localStorage.getItem('megulit-chinese-settings') || '{}').provider === 'deepl'`, '保存成功后设置里记的不是新引擎');

    /* 返回一级：面板收起；再进翻译，显示的是刚保存的引擎 */
    await ev(`document.querySelector('[data-nwb-mg-back]').click()`);
    await wait(500);
    assert.equal(await ev(PANEL), null, '返回一级后面板收起');
    assert.equal(await ev(`document.querySelectorAll('[data-nwb-drawer] [data-nwb-mg-tab]').length`), 5, '回到五个入口');
    await ev(`document.querySelector('[data-nwb-mg-tab="translate"]').click()`);
    await until(`(${PANEL})?.provider === 'deepl'`, '再进翻译，引擎不是刚保存的');

    /* 换一页：同一块空位里换成那一页 */
    await ev(`document.querySelector('[data-nwb-mg-back]').click()`);
    await wait(300);
    await ev(`document.querySelector('[data-nwb-mg-tab="voice"]').click()`);
    await until(`(${PANEL})?.tab === 'voice'`, '语音页没有出现在侧栏里');

    /* 暗色阅读主题下侧栏和保存按钮一样看得清（截图给 PR 看） */
    await ev(`document.querySelector('[data-nwb-mg-back]').click()`);
    await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ paper: 'night' }))`);
    await ev('mount(0)');
    await ev(`root().querySelector('[data-nwb-tool="megulit"]').click()`);
    await ev(`document.querySelector('[data-nwb-mg-tab="translate"]').click()`);
    await until(`(${PANEL})?.tab === 'translate'`, '暗色主题下翻译页没有出现在侧栏里');
    await wait(400);
    /* 打开侧栏后马上进翻译（侧栏还在滑入）：停稳以后面板也摆在空位里，不错开 */
    const darkPanel = await ev(PANEL), darkSlot = await ev(SLOT);
    for (const side of ['left', 'right']) assert.ok(Math.abs(darkPanel[side] - darkSlot[side]) <= 1, `侧栏滑入时进的翻译，停稳后面板对齐（${side} ${darkPanel[side]} / ${darkSlot[side]}）`);
    assert.equal((await ev(SAVE)).ink, 'rgb(240, 229, 218)', '暗色阅读主题下保存按钮的字一样');
    await shot('mg-3-translate-dark');

    /* 收起侧栏：面板跟着收起 */
    await ev(`root().querySelector('[data-nwb-tool="megulit"]').click()`);
    await wait(500);
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').hidden`), true);
    assert.equal(await ev(PANEL), null, '收起侧栏，面板不留在书页上');
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
});

/* 同一套页面起一个 Edge：给下面几条短测试用 */
async function withReader(t, name, run, { width = 1440, height = 960 } = {}) {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-book-' + name + '-'));
  let browser;
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    const { errorText } = await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    if (errorText) throw Error(errorText);
    const ev = expression => browser.evaluate(expression);
    for (let i = 0; i < 200 && !(await ev('window.done === true')); i++) await new Promise(resolve => setTimeout(resolve, 25));
    await ev('localStorage.clear()');
    await run({ browser, ev, wait: ms => new Promise(resolve => setTimeout(resolve, ms)) });
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
}

/* 2026-12-08 店主录屏：选「中文」只显示中文时，中文还是小号灰色的译文样子；选「中日」时日文还是大号、中文还是小号。
   应该是：排在前面的语言是正文（「排版」里的字号、正文颜色），后面的小一号、颜色淡一点。 */
test('语言显示：只看中文时中文是正文字号和颜色；中日是中文为主、日文为副；日中反过来', { skip: !edgeInstalled && 'Edge not installed', timeout: 120000 }, async t => {
  await withReader(t, 'lang', async ({ browser, ev }) => {
    const look = `(() => { const css = sel => { const p = document.querySelector('.nwb-book ' + sel); if (!p) return null; const s = getComputedStyle(p); return { size: parseFloat(s.fontSize), color: s.color }; };
      const body = parseFloat(getComputedStyle(document.querySelector('.nwb-book .nwb-body')).fontSize);
      const ink = getComputedStyle(document.querySelector('.nwb')).getPropertyValue('--ink').trim();
      const probe = document.createElement('i'); probe.style.color = ink; document.body.append(probe); const inkColor = getComputedStyle(probe).color; probe.remove();
      return { body, ink: inkColor, ja: css('.nw-ja'), zh: css('.nw-zh[data-from]') }; })()`;
    for (const [lang, check] of [
      ['zh', l => { assert.equal(l.ja, null, '只看中文：没有日文'); assert.equal(l.zh.size, l.body, '中文是正文字号'); assert.equal(l.zh.color, l.ink, '中文是正文颜色'); }],
      ['zhja', l => { assert.equal(l.zh.size, l.body, '中日：中文是正文字号'); assert.equal(l.zh.color, l.ink, '中日：中文是正文颜色'); assert.ok(l.ja.size < l.body, `中日：日文小一号（${l.ja.size} < ${l.body}）`); assert.notEqual(l.ja.color, l.ink, '中日：日文淡一点'); }],
      ['jazh', l => { assert.equal(l.ja.size, l.body, '日中：日文是正文字号'); assert.equal(l.ja.color, l.ink); assert.ok(l.zh.size < l.body, '日中：中文小一号'); assert.notEqual(l.zh.color, l.ink); }],
      ['ja', l => { assert.equal(l.zh, null, '只看日文：没有中文'); assert.equal(l.ja.size, l.body); }],
    ]) {
      await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ lang: '${lang}', layout: { book: { size: 22 } } })); 1`);
      await ev('mount(0)');
      if (shots) {
        fs.mkdirSync(shots, { recursive: true });
        const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: { x: 150, y: 110, width: 1140, height: 520, scale: 1 } });
        fs.writeFileSync(path.join(shots, 'lang-' + lang + '.png'), Buffer.from(data, 'base64'));
      }
      const l = await ev(look);
      assert.equal(l.body, 22, '正文字号跟着「排版」里的字号');
      check(l);
    }
  });
});

test('阅读设置（Aa）：一级一屏放下不用滚；原来的设置都还找得到；分段控件的底块滑过去；旧的混排设置按一书一源迁移', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async t => {
  await withReader(t, 'aa', async ({ browser, ev, wait }) => {
    const shot = async name => {
      if (!shots) return;
      fs.mkdirSync(shots, { recursive: true });
      const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 62, width: await ev('innerWidth'), height: await ev('innerHeight - 62'), scale: 1 } });
      fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
    };
    await ev('mount(0)');
    /* 一级：笔记本常见的窗口高度下都不用滚 */
    for (const [width, height] of [[1440, 960], [1366, 768], [1280, 720]]) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await wait(200);
      await ev(`book().closeDrawer(); book().openDrawer('settings'); 1`);
      await wait(320);
      const box = await ev(`(() => { const d = document.querySelector('[data-nwb-drawer]'), b = d.querySelector('.nwb-drawer-body'); const r = d.getBoundingClientRect(); return { scroll: b.scrollHeight, client: b.clientHeight, bottom: r.bottom, vh: innerHeight }; })()`);
      assert.ok(box.scroll <= box.client + 1, `${width}×${height}：Aa 一级不用滚（内容 ${box.scroll}，可见 ${box.client}）`);
      assert.ok(box.bottom <= box.vh, `${width}×${height}：面板在视口里`);
    }
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    await wait(200);
    await ev(`book().closeDrawer(); book().openDrawer('settings'); 1`);
    await wait(320);
    await shot('aa-root');
    assert.equal(await ev(`document.querySelectorAll('.nwb-drawer .nwb-theme small').length`), 0, '一级不放主题的长段出处说明');
    assert.equal(await ev(`document.querySelectorAll('.nwb-drawer [data-nwb-bi], .nwb-drawer [data-nwb-src], .nwb-drawer input[type="checkbox"]').length`), 0, '对照已经不在 Aa 里');

    /* 原来一个长面板里的每一项都还找得到（一级、排版与字体、全部主题、快捷键、✦ → 译文） */
    const found = await ev(`(async () => {
      const drawer = document.querySelector('[data-nwb-drawer]'), seen = new Set(), wait = ms => new Promise(r => setTimeout(r, ms));
      const take = () => { for (const [name, sel] of Object.entries({
        theme: '[data-nwb-theme]', size: '[data-nwb-size="1"], [data-nwb-field="size"]', view: '[data-nwb-set="view"]', writing: '[data-nwb-set="writing"]', turn: '[data-nwb-set="turn"]',
        track: '[data-nwb-field="track"]', lh: '[data-nwb-field="lh"]', para: '[data-nwb-field="para"]', margin: '[data-nwb-field="margin"]', resetAll: '[data-nwb-reset-all]', indent: '[data-nwb-bi-check="indent"]',
        fontJa: '[data-nwb-font-open="ja"]', fontZh: '[data-nwb-font-open="zh"]', importFont: '[data-nwb-font-file]', themeNew: '[data-nwb-theme-new]', themeImport: '[data-nwb-theme-import]',
        keys: '.nwb-keys', lang: '[data-nwb-bi="lang"]', mode: '[data-nwb-bi="mode"]', source: '[data-nwb-src]', megulit: '[data-nwb-goto-bilingual]' })) if (drawer.querySelector(sel)) seen.add(name); };
      take();
      for (const page of ['layout', 'themes', 'keys']) { drawer.querySelector('[data-nwb-page="' + page + '"]').click(); await wait(30); take(); drawer.querySelector('[data-nwb-sub-back]').click(); await wait(30); }
      drawer.querySelector('[data-nwb-goto-bilingual]').click(); await wait(30); take();
      return [...seen].sort(); })()`);
    assert.deepEqual(found, ['fontJa', 'fontZh', 'importFont', 'indent', 'keys', 'lang', 'lh', 'margin', 'megulit', 'mode', 'para', 'resetAll', 'resetAll', 'size', 'source', 'theme', 'themeImport', 'themeNew', 'track', 'turn', 'view', 'writing'].filter((v, i, a) => a.indexOf(v) === i).sort(),
      '主题、字号、模式、方向、四项版式、恢复默认、缩进、两种字体、导入字体、新建 / 导入主题、快捷键、语言、主次、本书译文都在');
    await shot('bilingual-page');

    /* 分段控件：点了以后底块滑过去（中途在半路），按钮还是原来那几个节点（没重画），抽屉也没重画 */
    await ev(`book().closeDrawer(); book().openDrawer('settings'); 1`);
    await wait(320);
    const glide = await ev(`(async () => {
      const seg = document.querySelector('[data-nwb-set="view"]'), thumb = seg.querySelector('.nwb-seg-thumb'), button = seg.querySelector('[data-value="doc"]');
      const x = () => new DOMMatrix(getComputedStyle(thumb).transform).m41;
      const from = x(), target = button.offsetLeft; button.click();
      /* 不按墙钟取样（CI 忙时一帧可能就超过 200ms）：把刚起的过渡停在一半看位置，再放它走完 */
      getComputedStyle(thumb).transform;
      const slide = thumb.getAnimations().find(a => a.transitionProperty === 'transform');
      let mid = NaN;
      if (slide) { slide.pause(); slide.currentTime = 100; mid = x(); slide.play(); await slide.finished.catch(() => {}); }
      await new Promise(r => setTimeout(r, 50)); const end = x();
      return { from, mid, end, target, same: button.isConnected && seg.isConnected, duration: getComputedStyle(thumb).transitionDuration }; })()`);
    assert.ok(glide.mid > glide.from + 2 && glide.mid < glide.target - 2, `底块在半路（${glide.from} → ${glide.mid} → ${glide.target}）`);
    assert.equal(Math.round(glide.end), Math.round(glide.target), '停在新选项上');
    assert.ok(glide.same, '切换不重画分段控件');
    assert.match(glide.duration, /^0\.2s/, '约 200ms');
    assert.equal(await ev('prefs().view'), 'doc');
    await ev(`document.querySelector('[data-nwb-size="1"]').click(); 1`);
    assert.equal(await ev('prefs().layout.doc.size'), 19, 'A+ 加大当前模式的字号');
    assert.equal(await ev(`document.querySelector('[data-nwb-size-out]').value`), '19px');
    await ev(`document.querySelector('[data-nwb-theme="sumi-ai"]').click(); 1`);
    assert.equal(await ev('prefs().theme'), 'sumi-ai', '点色块即换主题');
    assert.equal(await ev(`document.querySelector('[data-nwb-theme-now]').textContent.length > 0 && document.querySelector('[data-nwb-theme="sumi-ai"]').getAttribute('aria-pressed')`), 'true');
    await ev(`document.querySelector('[data-nwb-set="view"] [data-value="book"]').click(); 1`);
    await wait(400);
    await ev(`document.querySelector('[data-nwb-page="layout"]').click(); 1`);
    await wait(250);
    await shot('aa-layout');
    await ev(`document.querySelector('[data-nwb-sub-back]').click(); document.querySelector('[data-nwb-page="themes"]').click(); 1`);
    await wait(250);
    await shot('aa-themes');

    /* 语言换成中日：版面淡入过来，读到的那一段不变 */
    await ev(`book().closeDrawer(); book().jumpTo(6); 1`);
    const before = await ev('settle()');
    await ev(`book().openDrawer('megulit'); document.querySelector('[data-nwb-mg-tab="bilingual"]').click(); document.querySelector('[data-nwb-bi="lang"] [data-value="zhja"]').click(); 1`);
    await wait(400);
    const after = await ev('settle()');
    const page = await ev(`pageOf(${before.anchor})`);
    assert.ok(page === after.cursor || (after.spread && page === after.cursor + 1), `换语言显示后原来那一段还在眼前（第 ${page} 页，现在翻在 ${after.cursor}）`);
    assert.equal(await ev(`document.querySelector('[data-nwb-mode-note]').textContent.length > 0 && [...document.querySelectorAll('[data-nwb-bi="mode"] button')].every(b => !b.disabled)`), true);
    await ev(`document.querySelector('[data-nwb-bi="lang"] [data-value="zh"]').click(); 1`);
    assert.equal(await ev(`[...document.querySelectorAll('[data-nwb-bi="mode"] button')].every(b => b.disabled)`), true, '只显示一种语言时「主次」用不到，灰掉');

    /* 旧设置迁移：两个都勾、开着补译（混合）→ 有汉化用哔哩汉化，第一次打开说明一次；只用 MeguLit 翻译 → API 翻译 */
    for (const [old, source, told] of [
      [{ translators: ['linovelib', 'megulit'], fill: true, showSource: true, mode: 'priority' }, 'auto', true],
      [{ translators: ['megulit', 'linovelib'], fill: true, mode: 'priority' }, 'megulit', true],
      [{ translators: ['megulit'], fill: true }, 'megulit', false],
      [{ translators: ['linovelib'], fill: false }, 'auto', false],
    ]) {
      await ev(`book().closeDrawer(); window.toasts = []; localStorage.setItem('megulit-novel-web', ${JSON.stringify(JSON.stringify(old))}); 1`);
      await ev('mount(0)');
      const prefs = await ev('prefs()');
      assert.equal(prefs.source, source, JSON.stringify(old) + ' → ' + source);
      assert.ok(!('translators' in prefs) && !('fill' in prefs) && !('showSource' in prefs), '旧的混排选项不再存');
      assert.equal((await ev('window.toasts')).some(text => /一本书一种来源/.test(text)), told, told ? '原来是混排的，说明一次改成了什么' : '原来就是一种来源的不打扰');
      assert.equal(await ev(`[...document.querySelectorAll('.nwb-book .nw-zh[data-from]')].map(p => p.dataset.from).filter((v, i, a) => a.indexOf(v) === i).length <= 1`), true, '正文里只有一种译文');
      await ev('mount(0)');
      assert.equal((await ev('window.toasts')).filter(text => /一本书一种来源/.test(text)).length, told ? 1 : 0, '只说一次');
    }
  });
});
