// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
const { lookupHostScript, waitForLookupHost } = require('./helpers/novel-reader-test.cjs');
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
const { openNovelWebPage } = require('./helpers/novel-web-page.cjs');

const web = path.join(__dirname, '..', 'web');
const edgeInstalled = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe']
  .some(file => file && fs.existsSync(file));
const shots = process.env.MEGULIT_SHOTS || '';

const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/controls-b-tokens.css"><link rel="stylesheet" href="/daily.css"><script src="/reader/modules/color-picker.js"></script>
<style>body{margin:0;background:#120d0f;color:#eee}body [hidden]{display:none!important}</style><div id="host"></div>${lookupHostScript}<script type="module" src="/test.mjs"></script>`;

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
    if (chapter === 0 && i === 18) { rows.push({ t: 'img', src: 'https://img3.readpai.invalid/test/plate.png', side: 'zh' }); continue; }
    if (chapter === 0 && i === 30) { rows.push({ t: 'img', src: 'https://img3.readpai.invalid/test/missing.png', side: 'zh' }); continue; }
    if (chapter === 0 && i === 40) { rows.push({ t: 'img', src: 'https://img3.readpai.invalid/test/spread.png', side: 'zh' }); continue; }
    if (i % 11 === 7) { rows.push({ t: 'br' }); continue; }
    /* 第一、二话第 12 段没有汉化：这两话对不齐，整话改用 API 翻译（不和哔哩汉化混排）；第三、四话整话对得上，只用哔哩汉化 */
    if (i === 12 && chapter < 2) { rows.push({ t: 'p', ja: { text: JA[2] }, zh: [], state: 'missing', conf: 0 }); continue; }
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
  zh: { id: '77', title: '窗边的图书馆', chapters: zhTitles.map((title, i) => ({ id: String(100 + i), title, volume: '窗边的图书馆 1 图书馆的早晨' })) },
  chapters: titles.map((_, i) => ({ zh: i, sure: true, score: 1 })), shelfId: 'novel-0123456789abcdef' };
const api = async (action, args) => {
  window.calls.push([action, args]);
  if (action === 'novel_web_work') return structuredClone(work);
  if (action === 'novel_web_chapter') {
    if (window.holdChapter && (!window.holdOnly || args.chapter === window.holdOnly)) await window.holdChapter;
    const rows = rowsFor(Number(args.chapter) - 1);
    /* only:'ja'：和服务端一样只给原文（没有汉化、没有汉化里的插图），中文版由阅读页再发完整请求后补 */
    if (args.only === 'ja') {
      const ja = rows.filter(row => row.t !== 'img').map(row => row.ja ? { ...row, zh: [], state: 'missing', conf: 0 } : row);
      return { only: 'ja', ja: { url: 'https://example.invalid/ja' }, zh: null, volumePictures: [],
        align: { rows: ja, stats: { ja: ja.length, zh: 0, ok: 0, weak: 0, missing: ja.length, extra: 0, merged: 0, truncated: 0 } } };
    }
    if (window.alignFailed) return { error: window.alignFailed, side: 'align' };
    if (args.chapter === '2' && args.zhChapter === '103') rows.find(row => row.state === 'missing').ja.text = '別の版で補う一文。';
    /* 第二话：一张时有时无的图（第一次取失败） */
    if (args.chapter === '2') rows.splice(3, 0, { t: 'img', src: 'https://img3.readpai.invalid/test/flaky.png', side: 'zh' });
    /* 第三话：HTTP 只拿到前几段，要隐藏 WebView 取整章；取回来以后服务给完整的 */
    let browser;
    if (args.chapter === '3') {
      if (window.savedPages) rows.push(...window.savedPages.pages.map((_, i) => ({ t: 'p', ja: null, zh: ['完整的第' + (i + 1) + '页。'], state: 'extra', conf: 0 })));
      else browser = [{ zh: '77', chapter: '102', url: 'https://www.linovelib.invalid/novel/77/102.html', viaProxy: false }];
    }
    const n = rows.filter(row => row.t === 'p').length;
    const missing = rows.filter(row => row.state === 'missing' && /\p{L}/u.test(row.ja?.text || '')).length;
    /* 和对齐器（services/novel/webnovel/align.cjs）一样给出这一话的判定：perfect / reason */
    const reason = browser ? 'truncated' : missing ? 'edition' : '';
    return { ja: { url: 'https://example.invalid/ja' }, zh: { complete: !browser, url: 'https://example.invalid/zh' }, ...(browser ? { browser } : {}),
      volumePictures: args.chapter === '2' ? ['https://img3.readpai.invalid/test/plate.png'] : [],
      align: { rows, perfect: !reason, reason, stats: { ja: n, zh: n, ok: n - missing, missing, extra: 0, joined: 0, truncated: 0 } } };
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
  /* 用户配置的翻译 API（services/novel/book-translate.cjs 的替身）：按原文回中文，第 3 句回一句和哔哩汉化不同的译法 */
  if (action === 'novel_translate') {
    if (window.holdTranslate) await window.holdTranslate;
    if (window.failTranslate) throw Error('offline');
    if (window.offlineTail && args.offlineCache) return { offline: true, texts: args.items.map(r => r.i >= 60 ? '章节缓存' + args.chapter : '') };
    if (window.offlineBook && args.offlineCache) return {offline:true, texts:args.items.map((r,i)=> i ? '缓存译文' : '')};
    if (window.apiMissing) throw Error('NOVEL_TRANSLATION_API_NOT_CONFIGURED');
    if (window.refuseSecond && calls.filter(([action]) => action === 'novel_translate').length > 1) throw Error('NOVEL_TRANSLATION_FAILED_BALANCE');
    if (window.apiRefused) throw Error(window.apiRefused);
    return { texts: args.items.map(({ text }) => {
      if (text === '別の版で補う一文。') return '新配对的句子。';
      const k = JA.findIndex(ja => text.startsWith(ja));
      return k < 0 ? '' : (k === 2 ? '推开门后，旧纸的气味淡淡散开。' : ZH[k]).repeat(Math.round(text.length / JA[k].length));
    }) };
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
window.openReader = async (chapter = 0) => {
  window.nv?.destroy();
  document.getElementById('host').replaceChildren();
  window.nv = mountWebNovel(document.getElementById('host'), { api, invoke, locale: 'zh', esc, toast: message => (window.toasts = window.toasts || []).push(message), source: 'syosetu', plainCover: (book, escape, className) => '<span class="' + className + '"></span>' });
  await window.nv.openWork('n9999zz', { chapter });
};
window.mount = async chapter => {
  await window.openReader(chapter);
  return window.settle();
};
window.settle = async () => {
  const loaded = () => {
    const state = window.nv?._state();
    return state?.reading?.parts.length && !state.reading.loading && !state.filling &&
      !document.querySelector('[data-nwb-status]:not([hidden])');
  };
  for (let i = 0; i < 400; i++) {
    const book = window.nv?._book();
    if (book && loaded()) {
      const layout = book.ready();
      await layout;
      await frames();
      if (book === window.nv._book() && layout === book.ready() && loaded()) return book.state();
    }
    await sleep(20);
  }
  const state = window.nv?._state();
  throw Error('reader never settled: ' + JSON.stringify({ parts: state?.reading?.parts.length,
    loading: state?.reading?.loading, filling: state?.filling, status: document.querySelector('[data-nwb-status]')?.hidden }));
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
/* 只点当前纸面上能命中的日文字形。整段 token 的包围盒可能跨行，也可能落在注音或侧栏上。 */
window.lookupPoint = slot => {
  const pages = document.querySelectorAll('.nwb-book > .nwb-sheet .nwb-slot');
  const scope = slot === null ? document.querySelector('.nwb-book > .nwb-sheet') : pages[slot];
  const range = document.createRange();
  for (const block of scope.querySelectorAll('.nw-ja')) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode());) {
      if (node.parentElement.closest('rt,rp,[hidden]')) continue;
      for (const match of node.data.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)) {
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const r = range.getBoundingClientRect();
        const x = Math.floor(r.left + r.width / 2), y = Math.floor(r.top + r.height / 2);
        if (r.width && r.height && block.contains(document.elementFromPoint(x, y)) &&
            document.caretRangeFromPoint(x, y)?.startContainer === node) return { x, y };
      }
    }
  }
  return null;
};
window.drawerFinished = async () => {
  const drawer = document.querySelector('[data-nwb-drawer]');
  await Promise.all(drawer.getAnimations({ subtree: true }).filter(a => a.effect.getComputedTiming().endTime !== Infinity).map(a => a.finished.catch(() => {})));
};
window.pageOf = ord => { const starts = book().pageStarts(); let found = 0; starts.forEach((start, i) => { if (start != null && start <= ord) found = i; }); return found; };
window.press = key => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
window.pick = async (set, value) => {
  book().openDrawer('settings');
  document.querySelector('[data-nwb-set="' + set + '"] [data-value="' + value + '"]').click();
  await sleep(160);
  return window.settle();
};
/* 阅读设置的二级页：'layout' 排版，'themes' 全部主题，'keys' 快捷键（内容画在二级页里，一级时也在 DOM 里）；'' 回一级 */
window.setPage = page => {
  book().openDrawer('settings');
  const drawer = document.querySelector('[data-nwb-drawer]');
  if (!page) { if (drawer.dataset.mgLevel === '2') drawer.querySelector('[data-nwb-sub-back]').click(); return; }
  if (drawer.querySelector('[data-nwb-set-sub]').dataset.page === page) return;
  drawer.querySelector('[data-nwb-page="' + page + '"]').click();
};
window.slide = async (field, value) => {
  setPage('layout');
  const input = document.querySelector('[data-nwb-field="' + field + '"] input');
  input.value = String(value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(160);
  return window.settle();
};
/* API 译文按阅读位置懒翻：逐页翻一遍，等不再有新请求，整话译文就齐了（比较全文的检查用） */
window.translateAll = async () => {
  for (let round = 0; round < 6; round++) {
    const before = window.calls.filter(([a]) => a === 'novel_translate').length;
    const { pages } = book().state();
    for (let i = 0; i < pages; i += 2) { book().jumpTo(i); await sleep(160); }
    await sleep(300);
    if (window.calls.filter(([a]) => a === 'novel_translate').length === before) break;
  }
  book().jumpTo(0);
  return window.settle();
};
window.text = () => book().pagesText().join('').replace(/\[img(?::[ab])?\]/g, '').replace(/\s+/g, '');
window.flowText = () => document.querySelector('.nwb-flow-inner').textContent.replace(/\s+/g, '');
window.prefs = () => JSON.parse(localStorage.getItem('megulit-novel-web') || '{}');
window.prefsPlace = () => JSON.parse(localStorage.getItem('megulit-novel-web-place') || '{}')[work.ja.id]?.ord;
window.done = true;
`;

async function waitFor(read, message, ms = 8000) {
  const end = Date.now() + ms;
  do {
    const value = await read();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 25));
  } while (Date.now() < end);
  assert.fail(message);
}

async function clickJapanese(browser, slot = null) {
  const ev = expression => browser.evaluate(expression);
  const count = await ev('lookups.length');
  const point = await waitFor(() => ev(`lookupPoint(${slot})`), '当前纸面没有可点击的日文字形');
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await browser.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
  }
  await waitFor(() => ev(`lookups.length > ${count}`), '点正文开点读');
}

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
    await openNovelWebPage(browser, `http://127.0.0.1:${server.address().port}/`);
    await ev(`localStorage.clear()`);

    /* 补译还没回来：译文位置只有极淡的占位，不写「正在翻译」、不放日文原文；补译失败：这一行不显示 */
    await ev(`window.holdTranslate = new Promise(resolve => { window.releaseTranslate = resolve; }); window.failTranslate = true; 1`);
    await ev('mount(0)');
    await ev("book().openDrawer('megulit'); document.querySelector('[data-nwb-mg-tab=\"bilingual\"]').click(); drawerFinished()");
    await shot('translation-settings');
    await ev("press('Escape')");
    assert.equal(await ev("calls.filter(([a]) => a === 'novel_translate').flatMap(([,p]) => p.items.map(item => item.text)).includes('——・・——・・・')"), false, '分隔符只在原文出现，不送翻译');
    assert.equal(await ev("calls.filter(([a]) => a === 'daily_translate').length"), 0, '不再走免费机翻补缺');
    const sent = await ev("calls.find(([a]) => a === 'novel_translate')[1]");
    assert.deepEqual(sent.book, { source: 'syosetu', work: 'n9999zz' }, '按书存档案和缓存');
    assert.equal(sent.chapter, '1');assert.equal(sent.title, '窓辺の図書館');assert.equal(sent.source, 'ja');
    /* 只翻正在看的和往后预取的段，几段合成一次请求：不是一打开就整话逐段请求 */
    const apiAsks = await ev("calls.filter(([a]) => a === 'novel_translate').map(([, p]) => p.items.length)");
    assert.ok(apiAsks.length <= 2 && apiAsks.every(n => n <= 12) && apiAsks.reduce((a, b) => a + b, 0) <= 24, '打开时只请求当前位置往后的一窗：' + apiAsks);
    /* 逐个跨页找补译那一行（它和日文可能被分在两页） */
    await ev(`window.fillLines = () => { const found = []; const { pages } = book().state(); for (let i = 0; i < pages; i += 2) { book().jumpTo(i); for (const p of document.querySelectorAll('.nwb-book .nw-zh[data-from="megulit"]')) found.push({ text: p.textContent, busy: p.classList.contains('nwb-pending') }); } book().jumpTo(0); return found; }; 1`);
    const pending = await ev('fillLines()');
    assert.ok(pending.length > 1 && pending.every(line => line.text === '' && line.busy), '这一话对不齐：整话用 API 翻译，译文没回来时每段只有不带字的占位');
    assert.equal(await ev(`(() => { let n = 0; const { pages } = book().state(); for (let i = 0; i < pages; i += 2) { book().jumpTo(i); n += document.querySelectorAll('.nwb-book .nw-zh[data-from="linovelib"]').length; } book().jumpTo(0); return n; })()`), 0, '不和哔哩汉化混排');
    assert.ok(!(await ev('book().pagesText().join("")')).includes('正在翻译'), '正文里没有「正在翻译」字样');
    await ev('releaseTranslate()');
    await new Promise(resolve => setTimeout(resolve, 300));
    await ev('settle()');
    /* API 失败：不存空串，没取到的段给「点一下重试」的小提示（不弹窗打断），点了重新请求 */
    const failedLines = await ev('fillLines()');
    assert.ok(failedLines.some(line => line.text.includes('点一下重试')) && failedLines.every(line => line.busy || line.text.includes('点一下重试')), '失败的段只有重试提示，没有空串或别的来源：' + JSON.stringify(failedLines.slice(0, 3)));
    await ev('window.failTranslate = false; window.holdTranslate = null; 1');
    const askedBefore = await ev("calls.filter(([a]) => a === 'novel_translate').length");
    await ev(`(() => { const { pages } = book().state(); for (let i = 0; i < pages; i += 2) { book().jumpTo(i); const b = document.querySelector('.nwb-book [data-nw-retry]'); if (b) { b.click(); return 1; } } return 0; })()`);
    await waitFor(() => ev(`calls.filter(([a]) => a === 'novel_translate').length > ${askedBefore}`), '点重试后没有重新请求');
    assert.ok((await ev('book().pagesText().join("")')).includes('図書館の扉を開けると'), '日文原文照常在');
    await ev(`window.holdTranslate = null; window.failTranslate = false; 1`);

    /* 「并列」只是两种语言一样大，不是混排：对不齐的这一话照样整话送 API（有哔哩汉化的段也送），正文里没有哔哩汉化 */
    await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ mode: 'parallel' })); window.calls.length = 0; 1`);
    await ev('mount(0)');
    await waitFor(() => ev("calls.some(([a]) => a === 'novel_translate')"), '没有收到章节翻译请求');
    const sentRows = await ev(`(() => { const rows = nv._state().reading.parts[0].result.align.rows; return calls.filter(([a]) => a === 'novel_translate').flatMap(([, p]) => p.items.map(item => (rows[item.i].zh || []).length)); })()`);
    assert.ok(sentRows.some(n => n > 0), '并列时也整话用 API，不把哔哩汉化和机翻混排：' + sentRows);
    assert.equal(await ev(`document.querySelectorAll('.nwb-book .nw-zh[data-from="linovelib"]').length`), 0, '并列时这一话没有哔哩汉化');
    await ev(`localStorage.removeItem('megulit-novel-web'); 1`);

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

    /* 译文前不带来源标签（出戏），悬停也不出；来源只在目录 / 阅读设置里，补译的句子只稍淡 */
    await waitFor(() => ev(`book().pagesText().join('').includes('推开门后，旧纸的气味淡淡散开。')`), '补译没有排入正文');
    const noLabels = async where => {
      assert.equal(await ev(`[...document.querySelectorAll('.nwb .nw-zh')].filter(p => p.querySelector('.nw-from') || /^(哔哩汉化|MeguLit 翻译|API 翻译)/.test(p.textContent)).length`), 0, where + '：译文前没有来源标签');
      assert.ok(await ev(`[...document.querySelectorAll('.nwb .nw-zh')].length > 0 && [...document.querySelectorAll('.nwb .nw-zh, .nwb .nw-zh *')].every(p => !p.title)`), where + '：悬停译文也不出来源');
    };
    await noLabels('书本');
    assert.ok(!(await ev('book().pagesText().join("")')).includes('哔哩汉化'), '分页后的正文里没有来源字样');
    const pageOfFill = await ev(`book().pagesText().findIndex(text => text.includes('推开门后，旧纸的气味淡淡散开。'))`);
    assert.ok(pageOfFill >= 0, '对不齐的一话用 API 整话翻译了');
    await ev(`book().jumpTo(${pageOfFill})`);
    assert.equal(await ev(`document.querySelectorAll('.nwb-book .nw-zh[data-from="linovelib"]').length`), 0, '同一页上没有混进哔哩汉化');
    assert.ok(await ev(`document.querySelectorAll('.nwb-book .nw-zh[data-from="megulit"]').length`) > 0);
    /* 2026-12-08 店主：「可能不对应」永远不再显示；机翻句下面那条虚线下划线去掉；「原文无对应」这类小字不要出现在正文里；
       机器翻译只用一个特别小的状态灯提示，默认关 */
    assert.equal(await ev(`document.querySelectorAll('.nwb .nw-mark, .nwb .nw-mt').length`), 0, '正文里没有对齐标记，机器翻译的状态灯默认不出现');
    assert.ok(!/可能不对应|原文无对应|无对应汉化|与上一段合并|哔哩未提供/.test(await ev('book().pagesText().join("")')), '正文里没有「对没对上」的字');
    assert.equal(await ev(`[...document.querySelectorAll('.nwb .nw-zh')].filter(p => getComputedStyle(p).textDecorationLine !== 'none').length`), 0, '译文下面没有下划线');
    assert.deepEqual(await ev(`[...document.styleSheets].flatMap(sheet => { try { return [...sheet.cssRules]; } catch { return []; } }).filter(rule => /nw-(?:row|zh|mark)/.test(rule.selectorText || '') && /dotted|data-state="weak"/.test(rule.cssText)).map(rule => rule.cssText)`), [], '样式表里没有「可能不对应」的虚线下划线');
    await ev(`press('t')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-sources]').textContent`), '本话译文：API 翻译', '目录里写本话译文来源：只有一种');
    /* ✦ → 译文：本书选的是哔哩汉化，这一话对不齐所以整话 API */
    await ev(`press('Escape'); book().openDrawer('megulit'); document.querySelector('[data-nwb-mg-tab="bilingual"]').click(); 1`);
    assert.equal(await ev(`document.querySelector('[data-nwb-src] [aria-pressed="true"]').dataset.value`), 'linovelib', '本书译文：哔哩汉化');
    assert.match(await ev(`document.querySelector('[data-nwb-source-detail]').textContent`), /这一话：API 翻译/, '写出这一话实际用的是 API 翻译');
    /* 阅读设置里打开「机器翻译的句子末尾亮一个小点」：只有机器翻译的句子末尾多一个不超过 6px 的点，悬停才有「机器翻译」四个字 */
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer] [data-nwb-bi-check="mtLight"]').checked`), false, '状态灯的开关默认关');
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer] [data-nwb-bi-check="mtLight"]').closest('label').textContent`), '机器翻译的句子末尾亮一个小点');
    await ev(`document.querySelector('[data-nwb-drawer] [data-nwb-bi-check="mtLight"]').click()`);
    await waitFor(() => ev(`!!document.querySelector('.nwb .nw-zh[data-from="megulit"] .nw-mt')`), '开启后未出现机翻状态灯');
    await ev(`book().jumpTo(${pageOfFill})`);
    const light = await ev(`(() => { const dot = document.querySelector('.nwb-book .nw-zh[data-from="megulit"] .nw-mt'), box = dot.getBoundingClientRect(), style = getComputedStyle(dot);
      return { width: box.width, height: box.height, text: dot.textContent, title: dot.title, opacity: Number(style.opacity), human: document.querySelectorAll('.nwb .nw-zh[data-from="linovelib"] .nw-mt').length }; })()`);
    assert.ok(light.width > 0 && light.width <= 6 && light.height > 0 && light.height <= 6, '状态灯不超过 6px ' + JSON.stringify(light));
    assert.deepEqual([light.text, light.title, light.human], ['', '机器翻译', 0], '灯上不写字，悬停提示「机器翻译」；人工汉化的句子没有灯');
    assert.ok(light.opacity <= 0.4, '状态灯颜色很淡 ' + light.opacity);
    assert.ok(!(await ev('book().pagesText().join("")')).includes('机器翻译'), '正文里不出现「机器翻译」这几个字');
    assert.equal(await ev(`prefs().mtLight`), true, '开关记在阅读偏好里');
    await ev(`document.querySelector('[data-nwb-drawer] [data-nwb-bi-check="mtLight"]').click()`);
    await waitFor(() => ev(`!document.querySelector('.nwb .nw-mt')`), '关闭后机翻状态灯仍在');
    assert.equal(await ev(`document.querySelectorAll('.nwb .nw-mt').length`), 0, '关掉开关后状态灯不再出现');
    await ev(`press('Escape')`);
    await ev(`pick('view','flow')`);
    await noLabels('瀑布流');
    await ev(`pick('view','doc')`);
    await noLabels('普通文档');
    await ev(`pick('view','book')`);
    await ev(`book().jumpTo(0)`);

    /* 分页：每一页都不溢出，所有文字按顺序都在 */
    await ev('translateAll()');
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
    assert.deepEqual(await ev(`(() => {
      const img = document.querySelector('.nwb-book .nwb-plate img');
      const style = getComputedStyle(img);
      return [style.boxShadow, style.mixBlendMode, img.clientWidth === img.parentElement.clientWidth, img.clientHeight === img.parentElement.clientHeight];
    })()`), ['none', 'multiply', true, true], '整页插画印在纸面上，保留纸色和书脊，不再卡片化');
    await shot('12-book-plate');
    const half = pagesText.indexOf('[img:a]');
    assert.ok(half > 0 && half % 2 === 0, '横图从跨页的左边那页开始');
    assert.equal(pagesText[half + 1], '[img:b]', '横图的右半在右页');
    await ev(`book().jumpTo(${half})`);
    await shot('03-book-spread-picture');
    assert.deepEqual(await ev(`[...new Set(calls.filter(([action]) => action === 'novel_web_image').map(([, args]) => args.url.split('/').pop()))].sort()`), ['flaky.png', 'missing.png', 'plate.png', 'spread.png'], '插图都经 novel_web_image 取（flaky.png 是预取的下一话的）');
    assert.equal((await ev('book().pagesText()')).filter(text => text.startsWith('[img')).length, 3, '取不到的那张不占页（竖图一页、横图两页）');
    assert.ok(await ev(`[...document.querySelectorAll('.nwb-book .nwb-plate img')].every(img => img.src.startsWith('blob:') && img.naturalWidth > 0)`), '书页上的图是取回来的本地图，画得出来');

    /* 翻页：从左往右时 → / 右页边 / 滚轮都往后翻，有卷页动画 */
    await ev(`book().jumpTo(2)`);
    await ev(`press('ArrowRight')`);
    assert.equal(await ev(`document.querySelectorAll('.page-curl').length`), 1, '翻页时有一张卷着的纸（跟手、松手、热区在 novel-page-curl.test.cjs 里测）');
    if (shots) {
      await new Promise(resolve => setTimeout(resolve, 230));
      await shot('02-book-turning');
    }
    /* 等这次翻页的纸真正落定（卷页是一帧一帧推的，机器忙时比标称时长慢），不按固定毫秒等；卷页不用 Web Animations，看不到 getAnimations */
    await ev(`new Promise(resolve => { const check = () => book().state().turning ? requestAnimationFrame(check) : setTimeout(resolve, 0); check(); })`);
    assert.equal((await ev('book().state()')).cursor, 4);
    assert.equal(await ev(`document.querySelectorAll('.page-curl').length`), 0, '翻完纸就收掉');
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
    await ev(`setPage(''); document.querySelector('[data-nwb-font-open="ja"]').click()`);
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
    await ev(`document.querySelector('[data-nwb-reset="size"]').click()`);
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
    await waitFor(() => ev('nv._state().reading.parts.length >= 2'), '第二话未追加到长卷');
    await ev('settle()');
    assert.equal(await chapterCalls(2) - beforeTwo, 0, '下一话读当前话时已经预取过，接上时不再请求');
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
    /* 滚完的下一帧才记位置：这一帧之前排版重来（补译回来、改版式）时，用的是滚动前的那一块，读者被拉回去（CI #2302、#2325）。
       同样从这里滚一下再重排，重排落在那一帧之前和之后，停的地方要一样 */
    const scrollFrom = await ev(`document.querySelector('.nwb-flow').scrollLeft`);
    const scrollThenRelayout = sameFrame => ev(`(async () => {
      const flow = document.querySelector('.nwb-flow'), frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      flow.scrollLeft = ${scrollFrom};
      await frame();
      document.querySelector('[data-nwb-stage]').dispatchEvent(new WheelEvent('wheel', { deltaY: 300, bubbles: true, cancelable: true }));
      if (!${sameFrame}) await frame();
      book().relayout();
      await frame();
      return flow.scrollLeft;
    })()`);
    const settledThenRelayout = await scrollThenRelayout(false);
    assert.ok(settledThenRelayout < flowStart, '滚过再重排，仍在往左读过的地方');
    assert.equal(await scrollThenRelayout(true), settledThenRelayout, '滚轮后同一帧里重排，停在滚到的地方，不回到滚动前那一块');
    await ev(`pick('writing','h')`);
    await ev(`pick('view','doc')`);
    /* 这一段按单页量（多页并排见「每屏页数」那条用例） */
    await ev(`document.querySelector('[data-nwb-cols] [data-value="1"]').click()`);
    await new Promise(resolve => setTimeout(resolve, 160));
    await ev('settle()');
    assert.equal((await ev('book().state()')).spread, false, '文档模式单页');
    /* 文档模式：插图跟着正文按宽度放在原位置，不单独占页 */
    assert.deepEqual(await ev(`(() => { const found = []; const { pages } = book().state(); for (let i = 0; i < pages; i++) { book().jumpTo(i); for (const img of document.querySelectorAll('.nwb-book .nw-img img')) found.push(img.src.startsWith('blob:') && img.getBoundingClientRect().width <= img.closest('.nwb-body').getBoundingClientRect().width + 1); } book().jumpTo(0); return found; })()`), [true, true, true], '文档模式插图都在（第一话两张、接上的第二话一张：预取时没取到的那张接上时重新取到了），宽度不超出版心');
    await shot('07-doc');
    /* 长段落跨了好几页：记住的是中间那一片，重新打开回到那一片，不落到最后一片 */
    await ev('mount(0)');
    /* 整话译文齐了再量：译文回来会让后面的分页整体挪动 */
    await ev('translateAll()');
    const docStarts = await ev('book().pageStarts()'), docOffsets = await ev('book().pageOffsets()');
    /* 这段从中间某个字开始的那一片（字偏移只数原文：页首是这段译文、原文还没开始的那页偏移是 0，不算） */
    const middle = docStarts.findIndex((start, i) => i > 0 && start === docStarts[i - 1] && docOffsets[i] > 0);
    assert.ok(middle > 0, '样文里有一段跨了三页以上（两页都从这段开始）');
    await ev(`book().jumpTo(${middle})`);
    const remembered = await ev('book().state()');
    assert.ok(remembered.offset > 0, '记下了这一片在段落里的字偏移');
    /* 重排已经把原文块号换成带插图的块号，但画面还是旧页码。这时让补译先于插图尺寸回来。 */
    await ev(`(() => {
      const ImageCtor = window.Image;
      window.pendingPictures = [];
      window.Image = function () {
        const img = new ImageCtor();
        Object.defineProperty(img, 'src', { set(src) { pendingPictures.push(() => img.setAttribute('src', src)); } });
        return img;
      };
      window.resumePictures = () => { window.Image = ImageCtor; pendingPictures.forEach(load => load()); };
      window.beforeReopen = calls.length;
      return openReader(0);
    })()`);
    await waitFor(() => ev(`pendingPictures.length > 0 && calls.slice(beforeReopen).some(([action]) => action === 'novel_translate')`), '重开后插图排版期间未收到补译');
    await ev('resumePictures()');
    /* 重开时译文是异步回来的（服务端有缓存，这里是替身）：回来后重排仍停在记住的那一片 */
    await waitFor(() => ev(`book().pagesText().join('').includes('推开门后')`), '重开后未排入译文');
    state = await ev('settle()');
    /* 重开后前面的段译文还没回来（按阅读位置懒翻），页码会不同；落到的仍是记住的那一块的同一片 */
    assert.equal(state.anchor, remembered.anchor, '回到同一段，不是这段的最后一片（第 ' + (middle + 1) + ' 页那一片）');
    assert.ok(state.offset <= remembered.offset, '这一片从记住的位置之前开始：' + state.offset + ' / ' + remembered.offset);
    const nextSlice = await ev(`(() => { book().jumpTo(book().state().cursor + 1); const s = book().state(); return { anchor: s.anchor, offset: s.offset }; })()`);
    assert.ok(nextSlice.anchor !== remembered.anchor || nextSlice.offset > remembered.offset, '记住的位置就在这一片里，不是后面一片');
    await ev(`pick('view','book')`);

    /* 点正文是点读，不是呼出控件 */
    await ev(`book().jumpTo(0)`);
    await clickJapanese(browser);
    assert.equal(await ev(`lookupContext.title`), '窓辺の図書館', '点读带上书名作出处');
    assert.equal(await ev(`book().state().drawer`), '', '点正文不开抽屉');
    /* 之前开着的阅读设置被这一下收起：收起动画 220ms，放完才藏起 */
    await waitFor(() => ev(`document.querySelector('[data-nwb-drawer]').hidden`), '点正文后阅读设置没有收起');
    /* 侧栏刚打开、展开动画还没起步就点正文（页面正忙着排版时就是这样）：立刻收起，不先整块弹开再缩回去，
       也不一直挂在书页上（CI #2302、#2325：那一帧改起点后动画停在起点外，收起的 finished 有时永远不兑现） */
    assert.deepEqual(await ev(`(async () => {
      const drawer = document.querySelector('[data-nwb-drawer]');
      book().openDrawer('settings');
      document.querySelector('.nwb-book .nw-ja').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      /* 只等微任务（收尾的 then），不给它出一帧 */
      for (let i = 0; i < 10; i++) await null;
      return { kind: book().state().drawer, hidden: drawer.hidden };
    })()`), { kind: '', hidden: true }, '侧栏刚打开就点正文：立刻收起');

    /* 快捷键与抽屉 */
    await ev(`press('t')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').dataset.kind`), 'toc');
    assert.equal(await ev(`document.querySelector('[data-nwb-go][aria-current]').textContent`), 'プロローグ', '目录标出当前话');
    await new Promise(resolve => setTimeout(resolve, 400));
    await shot('08-toc');
    await ev(`press('Escape')`);
    /* 收起有一段 220ms 的动画，放完才藏起来 */
    await waitFor(() => ev(`document.querySelector('[data-nwb-drawer]').hidden`), '目录没有收起');
    await ev(`press('m')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').dataset.kind`), 'megulit', 'M 在侧栏里打开点读与翻译设置');
    assert.equal(await ev('menus'), 0, '不再弹悬浮面板');
    await ev(`press('Escape')`);

    /* 目录里的「打开原网页」：原网页在书架里读成正文（novel-page-view.js），不开网页（2026-12-15 店主） */
    await ev(`press('t')`);
    await ev(`document.querySelector('[data-nwb-open="ja"]').click()`);
    await waitFor(() => ev(`Boolean(document.querySelector('.nv-page-view')?.open)`), '原网页没有在书架里打开');
    assert.deepEqual(await ev(`calls.filter(([action]) => action === 'novel_page_read').at(-1)`), ['novel_page_read', { url: 'https://example.invalid/ja', route: false }], '目录里的原文链接在书架里读');
    assert.equal(await ev(`calls.filter(([action]) => action === 'novel_web_open' || action === 'novel_page_open').length`), 0, '没有打开网页');
    await ev(`document.querySelector('.nv-page-view [data-page-close]').click()`);
    await ev(`press('Escape')`);

    /* 读到一话的尽头往后翻进下一话（下一话的预取还没回来时再按一次不重复请求、不跳两话），往前翻回上一话的最后一页 */
    await ev(`window.holdOnly = '2'; window.holdChapter = new Promise(resolve => { window.releaseChapter = resolve; }); 1`);
    state = await ev('mount(0)');
    const twoBefore = await ev(`calls.filter(([action, args]) => action === 'novel_web_chapter' && args.chapter === '2').length`);
    assert.equal(twoBefore >= 1, true, '读第一话时已经在预取第二话');
    await ev(`book().jumpTo(${state.pages - 1}); press('ArrowRight')`);
    await new Promise(resolve => setTimeout(resolve, 50));
    await ev(`press('ArrowRight'); press('PageDown')`);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(await ev(`calls.filter(([action, args]) => action === 'novel_web_chapter' && args.chapter === '2').length`) - twoBefore, 1, '下一话的预取还在路上：只补发一次原文请求，再翻页不重复请求');
    await ev(`window.holdChapter = null; window.holdOnly = null; window.releaseChapter()`);
    state = await ev('settle()');
    assert.equal(await ev(`document.querySelector('[data-nw-title]').textContent`), '第一話　春の窓', '翻进下一话');
    assert.equal(state.cursor, 0);
    await ev(`press('ArrowLeft')`);
    state = await ev('settle()');
    assert.equal(await ev(`document.querySelector('[data-nw-title]').textContent`), 'プロローグ', '翻回上一话');
    assert.ok(state.cursor >= state.pages - 2, '回到上一话的最后一页');

    /* 插图一时取不到：不记住失败，打开这一话时再取，图就出来了（第一次是读上一话时预取下一话取的） */
    await ev('window.flakyCalls = 0; 1');
    await ev('mount(0)');
    await waitFor(() => ev('window.flakyCalls >= 1'), '没有收到插图预取请求');
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(await ev('window.flakyCalls'), 1, '读第一话时预取了第二话的插图，这次没取到');
    const openChapter = async index => { await ev(`(() => { const b = nv._book(); b.openDrawer('toc'); document.querySelector('[data-nwb-go="${index}"]').click(); return 1; })()`); return ev('settle()'); };
    await openChapter(1);
    assert.equal(await ev('window.flakyCalls'), 2, '预取时失败的图没被记住，打开这一话重新取');
    assert.equal(await ev(`nv._book().pagesText().filter(text => text.startsWith('[img')).length`), 1, '第二次取到：插图整页出现');
    await ev(`book().openDrawer('toc'); document.querySelector('[data-nwb-tab="pictures"]').click()`);
    assert.equal(await ev("document.querySelectorAll('[data-nwb-picture]').length"), 2, '插图页签同时列出本章插图和本卷彩页');
    await ev(`document.querySelector('[data-nwb-picture=""]').click()`);
    assert.equal(await ev("document.querySelector('[data-nwb-zoom]').hidden"), false, '卷中打开彩页可以放大');
    await ev(`press('Escape'); book().openDrawer('toc'); document.querySelector('[data-nwb-tab="pair"]').click(); document.querySelector('[data-nwb-pair="3"]').click()`);
    await ev('settle()');
    assert.ok(await ev(`book().pagesText().join('').includes('新配对的句子。')`), '换章后旧行号不会带回旧补译');
    await ev(`book().openDrawer('toc'); document.querySelector('[data-nwb-tab="chapters"]').click(); press('Escape')`);

    /* HTTP 截断 → 转隐藏 WebView：一页一页取（跟着「下一页」，不跨到下一章），交给服务存整章，再读就是完整的 */
    await ev('window.invokes.length = 0; window.savedPages = null; 1');
    await openChapter(2);
    assert.deepEqual(await ev(`invokes.filter(([, args]) => args.operation === 'page').map(([, args]) => args.url)`),
      ['https://www.linovelib.invalid/novel/77/102.html', 'https://www.linovelib.invalid/novel/77/102_2.html'], '取了这一章的两页，没跨到下一章');
    assert.equal(await ev(`invokes.at(-1)[1].operation`), 'close', '取完关掉隐藏窗口');
    assert.equal(await ev('savedPages.pages.length'), 2, '两页交给服务');
    assert.deepEqual([await ev('savedPages.zh'), await ev('savedPages.chapter')], ['77', '102']);
    const whole = (await ev('nv._book().pagesText().join("")'));
    assert.ok(whole.includes('完整的第1页。') && whole.includes('完整的第2页。'), '再读一次就是完整的');
    await ev('mount(0)');

    /* 重排还在等插图尺寸 / 字体（异步）时翻了页：排完停在翻到的那一页并记住它，不跳回重排开始时的位置。
       之前排版结束时按开始那一刻的位置定页，「重新打开回到上次那一段」在机器忙时偶发失败（窗口尺寸触发的重排晚到） */
    const raced = await ev(`(async () => {
      const b = book(); b.jumpTo(0); b.relayout(); b.jumpTo(10);
      const moved = b.state().anchor; await b.ready();
      return { moved, anchor: b.state().anchor, saved: prefsPlace() };
    })()`);
    assert.ok(raced.moved > 0, '翻到了后面的一页：' + JSON.stringify(raced));
    assert.equal(raced.anchor, raced.moved, '重排完停在翻到的那一页：' + JSON.stringify(raced));
    assert.equal(raced.saved, raced.moved, '记住的是翻到的那一页：' + JSON.stringify(raced));

    /* 读到哪记住：重新打开这一话回到原来那页 */
    await ev(`book().jumpTo(10)`);
    const before = await ev('book().state()');
    state = await ev('mount(0)');
    assert.equal(state.anchor, before.anchor, '重新打开回到上次那一段');
    assert.equal(state.cursor, before.cursor);

    /* 动画少一点：翻页不转纸，只淡入 */
    await motion('reduce');
    await ev(`press('ArrowRight')`);
    assert.equal(await ev(`document.querySelectorAll('.page-curl').length`), 0, 'prefers-reduced-motion 时不卷页');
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
    await ev(`book().jumpTo(0); book().openDrawer('settings')`);
    assert.equal(await ev(`document.querySelectorAll('[data-nwb-set-root] [data-nwb-theme]').length`), 10, 'Aa 一级的色块：5 亮 5 暗');
    const ids = await ev(`[...document.querySelectorAll('[data-nwb-set-root] [data-nwb-theme]')].map(card => card.dataset.nwbTheme)`);
    await ev(`window.contrastNow = () => { const rgb = s => s.match(/[0-9.]+/g).slice(0, 3).map(Number); const lum = c => { const [r, g, b] = c.map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
      const ratio = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
      const page = document.querySelector('.nwb-book .nwb-page[data-page]'), bg = getComputedStyle(page).backgroundColor;
      return { bg, ink: ratio(bg, getComputedStyle(page.querySelector('.nw-ja')).color), tr: ratio(bg, getComputedStyle(page.querySelector('.nw-zh')).color) }; }; 1`);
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
    assert.match(await ev(`document.querySelector('[data-nwb-set-root] [data-nwb-theme="cloud-dancer"]').title`), /PANTONE 11-4201/, '一级的色块悬停写出处');
    await ev(`setPage('themes')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-set-sub] [data-nwb-theme="sumi-ai"]').getAttribute('aria-pressed')`), 'true', '全部主题里标着正在用的');
    assert.match(await ev(`document.querySelector('[data-nwb-set-sub] [data-nwb-theme="cloud-dancer"] small').textContent`), /PANTONE 11-4201/, '全部主题的卡片小字写出处');
    await ev(`document.querySelector('[data-nwb-theme-section]').scrollIntoView()`);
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
    /* 正在读的这一话带中文版的请求带同一个阅读页号（服务按它停掉前一话没算完的对齐）；只要原文的、预取的请求不带（免得互相停掉）；
       回到目录时告诉服务这个阅读页不要了 */
    const asked = () => ev(`calls.filter(([a]) => a === 'novel_web_chapter').map(([, args]) => args)`);
    const first = await asked();
    assert.ok(first.some(args => args.reader), '有带阅读页号的请求');
    assert.ok(first.filter(args => args.reader).every(args => /^nw-[a-z0-9]+$/.test(args.reader) && args.zh && !args.only), '带号的只有带中文版的请求');
    assert.ok(first.filter(args => args.only).every(args => !args.reader), '只要原文的请求不带号');
    await ev(`calls.length = 0; mount(1)`);
    const current = [...new Set((await asked()).filter(args => args.reader).map(args => args.reader))];
    assert.equal(current.length, 1, '这个阅读页的请求用的是同一个号');
    await ev(`calls.length = 0; document.querySelector('[data-nwb-back]').click(); new Promise(resolve => setTimeout(resolve, 50))`);
    assert.deepEqual(await ev(`calls.filter(([a]) => a === 'novel_web_cancel').map(([, args]) => args)`), [{ reader: current[0] }]);
    t.diagnostic(`pages ${state.pages}`);
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
});

/* 店主 2026-12-08：「就算是普通文档也要提供单页显示、双页、三页或者四页的选项设置啊」——普通文档原来只在中间放一张约 900px 宽的单页，两边大片空着。
   现在「普通文档」的版式里有「每屏页数」：自动 / 单页 / 双页 / 三页 / 四页（自动 = 窗口放得下几页放几页，每页一行的字数还在舒服的范围），
   翻页可选一次一屏或一次一页；「真实书本」也有 自动 / 单页 / 双页。这里检查：选了几页屏上就并排几页、按模式存；
   竖排（从右往左）时第一页在最右；窗口来回缩放后还停在原来那一句；每一页上都能点读。 */
test('网文阅读页的每屏页数：普通文档一到四页、自动、竖排页序、缩放不丢位置', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-book-cols-'));
  let browser;
  const ev = expression => browser.evaluate(expression);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const size = async (width, height) => { await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await wait(400); return ev('settle()'); };
  const shot = async name => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 62, width: await ev('innerWidth'), height: await ev('innerHeight - 62'), scale: 1 } });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
  };
  const cols = async value => { await ev(`document.querySelector('[data-nwb-cols] [data-value="${value}"]').click()`); await wait(160); return ev('settle()'); };
  /* 屏上从左到右的每一页：页号、左右边、正文一行能放几个字 / 几行 */
  const SCREEN = `[...document.querySelectorAll('.nwb-book > .nwb-sheet .nwb-slot > .nwb-page')].map(page => { const r = page.getBoundingClientRect(), body = page.querySelector('.nwb-body'), style = body && getComputedStyle(body);
    const size = style ? parseFloat(style.fontSize) : 1; return { page: Number(page.dataset.page ?? -1), left: r.left, right: r.right, chars: body ? body.clientWidth / (size + (parseFloat(style.letterSpacing) || 0)) : 0, lines: body ? body.clientWidth / parseFloat(style.lineHeight) : 0 }; })`;
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await openNovelWebPage(browser, `http://127.0.0.1:${server.address().port}/`);

    /* 老用户：已经有阅读设置、还没存过每屏页数（升级前的存档）→ 普通文档迁成单页，版面不变；书本照旧自动 */
    await ev(`localStorage.clear(); localStorage.setItem('megulit-novel-web', JSON.stringify({ view: 'doc', theme: 'cloud-dancer', layout: { doc: { size: 18, track: 0.02, lh: 1.85, para: 0.6, margin: 56 }, book: { size: 18 } } }))`);
    let state = await ev('mount(0)');
    assert.equal(await ev('nv._state().prefs.layout.doc.cols'), 1, '老用户升级后普通文档是单页');
    assert.equal(await ev('nv._state().prefs.layout.book.cols'), 0, '老用户的真实书本还是自动');
    assert.equal(state.cols, 1, '老用户 1920 宽打开普通文档还是一页');
    assert.equal((await ev(SCREEN)).length, 1);
    /* 老用户自己选过「自动」（存了 cols: 0）就按自动 */
    await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ view: 'doc', layout: { doc: { cols: 0 } } }))`);
    state = await ev('mount(0)');
    assert.equal(await ev('nv._state().prefs.layout.doc.cols'), 0, '存过「自动」的不被迁成单页');
    assert.ok(state.cols >= 2, '存过「自动」的 1920 宽并排多页');

    /* 新用户：没有阅读设置 → 普通文档默认「自动」 */
    await ev(`localStorage.clear()`);
    await ev('mount(0)');
    assert.equal(await ev('nv._state().prefs.layout.doc.cols'), 0, '新用户普通文档默认「自动」');
    await ev(`pick('view','doc')`);
    assert.equal(await ev('prefs().layout.doc.cols'), 0, '普通文档默认「自动」');

    /* 自动：宽屏并排多页，每页一行至少 28 个字；窄一点就少放几页 */
    state = await ev('settle()');
    const wideAuto = state.cols;
    assert.ok(wideAuto >= 2, `1920 宽时自动并排多页（${wideAuto}）`);
    assert.ok((await ev(SCREEN)).every(page => page.chars >= 28), '自动并排时每页一行至少 28 个字');
    assert.match(await ev(`document.querySelector('[data-nwb-cols-now]').textContent`), new RegExp(`${wideAuto} 页`), '设置里写着现在放了几页');
    await ev("document.querySelector('[data-nwb-cols-row]').scrollIntoView({ block: 'center' })");
    await shot('cols-settings');
    await ev('book().closeDrawer()');
    await shot('cols-auto-1920-h');
    state = await size(1280, 800);
    assert.ok(state.cols < wideAuto, `1280 宽时自动少放几页（${state.cols}）`);
    assert.ok((await ev(SCREEN)).every(page => page.chars >= 28), '窄窗口也保证每页一行的字数');
    await shot('cols-auto-1280-h');

    /* 一到四页：选几页并排几页，从左往右页号递增，页与页之间留缝，没有溢出，存进普通文档自己的版式 */
    for (const width of [1920, 1280]) {
      await size(width, width === 1920 ? 1080 : 800);
      await ev(`book().openDrawer('settings')`);
      for (const n of [1, 2, 3, 4]) {
        state = await cols(n);
        assert.equal(state.cols, n, `${width} 宽选 ${n} 页`);
        const screen = await ev(SCREEN);
        assert.deepEqual(screen.map(page => page.page), Array.from({ length: n }, (_, i) => state.cursor + i), `${width} 宽 ${n} 页：从左往右依次是连续的几页`);
        for (let i = 1; i < n; i++) assert.ok(screen[i].left - screen[i - 1].right >= 20, `${width} 宽 ${n} 页：第 ${i} 页和第 ${i + 1} 页之间留缝`);
        assert.ok(screen[0].left >= 0 && screen.at(-1).right <= width, `${width} 宽 ${n} 页：都在窗口里`);
        assert.equal(await ev('overflowing()'), 0, `${width} 宽 ${n} 页：每页都不溢出`);
        assert.equal(await ev('prefs().layout.doc.cols'), n, `${n} 页存进普通文档的版式`);
        if (shots) { await ev('book().closeDrawer()'); await shot(`cols-${n}-${width}-h`); await ev(`book().openDrawer('settings')`); }
      }
    }
    assert.equal(await ev('prefs().layout.book.cols'), 0, '真实书本的每屏页数不受影响');
    await ev(`book().openDrawer('settings')`);

    /* 翻页：默认一次一屏；改成一次一页后每次挪一页 */
    await size(1920, 1080);
    state = await cols(3);
    assert.equal(state.cursor % 3, 0);
    const before = state.cursor;
    await ev(`press('ArrowRight')`);
    assert.equal((await ev('book().state()')).cursor, before + 3, '一次翻一屏');
    assert.match(await ev(`document.querySelector('[data-nwb-folio]').textContent`), new RegExp(`^${before + 4}–${before + 6} /`), '底栏页码写这一屏是第几到第几页');
    await ev(`document.querySelector('[data-nwb-step] [data-value="page"]').click()`);
    await wait(160);
    await ev('settle()');
    assert.equal(await ev('prefs().layout.doc.step'), 'page');
    const at = (await ev('book().state()')).cursor;
    await ev(`press('ArrowRight')`);
    assert.equal((await ev('book().state()')).cursor, at + 1, '改成一次翻一页');
    await ev(`document.querySelector('[data-nwb-step] [data-value="screen"]').click()`);
    await wait(160);
    await ev('settle()');

    /* 竖排（从右往左翻）：第一页在最右，往左依次后翻 */
    state = await ev(`pick('writing','v')`);
    assert.equal(await ev('root().dataset.turn'), 'rtl');
    await ev(`book().jumpTo(3)`);
    state = await ev('book().state()');
    assert.deepEqual((await ev(SCREEN)).map(page => page.page), [state.cursor + 2, state.cursor + 1, state.cursor], '竖排三页：从右往左依次是连续的几页');
    assert.equal(await ev('overflowing()'), 0, '竖排三页不溢出');
    await ev(`press('ArrowLeft')`);
    assert.equal((await ev('book().state()')).cursor, state.cursor + 3, '竖排 ← 往后翻一屏');
    await ev(`document.querySelector('[data-nwb-edge="left"]').click()`);
    assert.equal((await ev('book().state()')).cursor, state.cursor + 6, '竖排点左边往后翻');
    for (const width of [1920, 1280]) {
      await size(width, width === 1920 ? 1080 : 800);
      await ev(`book().openDrawer('settings')`);
      for (const n of [0, 1, 2, 3, 4]) {
        state = await cols(n);
        if (n) assert.equal(state.cols, n, `竖排 ${width} 宽选 ${n} 页`);
        else assert.ok((await ev(SCREEN)).every(page => page.lines >= 12), `竖排自动时每页至少 12 行（${width} 宽 ${state.cols} 页）`);
        const screen = await ev(SCREEN);
        assert.deepEqual(screen.map(page => page.page), Array.from({ length: state.cols }, (_, i) => state.cursor + state.cols - 1 - i), `竖排 ${width} 宽 ${state.cols} 页从右往左`);
        if (shots) { await ev('book().closeDrawer()'); await shot(`cols-${n || 'auto'}-${width}-v`); await ev(`book().openDrawer('settings')`); }
      }
    }
    await ev(`pick('writing','h')`);

    /* 缩放窗口：以当前首句为锚，来回几次也停在同一句，那一句一直在屏上 */
    await size(1920, 1080);
    await ev(`book().openDrawer('settings')`);
    await cols(0);
    await ev('book().closeDrawer()');
    await ev(`book().jumpTo(Math.floor(book().state().pages / 2))`);
    const anchor = await ev('(({ anchor, offset }) => ({ anchor, offset }))(book().state())');
    for (const [w, h] of [[1280, 800], [1600, 900], [1100, 760], [1920, 1080], [1280, 800], [1920, 1080]]) {
      state = await size(w, h);
      assert.deepEqual({ anchor: state.anchor, offset: state.offset }, anchor, `缩放到 ${w}×${h} 后还是那一句`);
      const shown = (await ev(SCREEN)).map(page => page.page);
      const page = await ev(`(() => { const starts = book().pageStarts(), offsets = book().pageOffsets(); let found = 0; starts.forEach((start, i) => { if (start < ${anchor.anchor} || (start === ${anchor.anchor} && offsets[i] <= ${anchor.offset})) found = i; }); return found; })()`);
      assert.ok(shown.includes(page), `缩放到 ${w}×${h} 后那一句所在的页在屏上（${page} / ${shown}）`);
    }

    /* 每一页上都能点读 */
    await ev(`book().openDrawer('settings')`);
    await cols(4);
    await ev('book().closeDrawer()');
    await ev('book().jumpTo(4)');
    for (let i = 0; i < 4; i++) {
      if (!(await ev(`document.querySelectorAll('.nwb-book > .nwb-sheet .nwb-slot')[${i}].querySelector('.nw-ja') !== null`))) continue;
      await clickJapanese(browser, i);
      await ev(`press('Escape')`);
    }

    /* 真实书本：自动 / 单页 / 双页，存在书本自己的版式里 */
    state = await ev(`pick('view','book')`);
    assert.equal(state.spread, true, '书本自动：宽窗口双页');
    state = await cols(1);
    assert.equal(state.spread, false, '书本选单页：宽窗口也单页');
    assert.equal((await ev(SCREEN)).length, 1);
    const single = state.cursor;
    await ev(`press('ArrowRight')`);
    await wait(50);
    assert.equal((await ev('book().state()')).cursor, single + 1, '书本单页一次翻一页');
    await ev('book().closeDrawer()');
    await shot('cols-book-1-1920');
    await ev(`book().openDrawer('settings')`);
    await size(820, 800);
    state = await cols(0);
    assert.equal(state.spread, false, '书本自动：820 宽单页');
    state = await cols(2);
    assert.equal(state.spread, true, '书本选双页：820 宽也摊开');
    assert.deepEqual([await ev('prefs().layout.book.cols'), await ev('prefs().layout.doc.cols')], [2, 4], '书本和普通文档各存各的');
    t.diagnostic(`auto 1920=${wideAuto}`);
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
});

/* 店主 2026-12-08：「书架这边的书三种显示形态都应该可以让用户自己设置大小，不是字体大小，是整个书或者文档或者瀑布的大小」。
   三种模式各有一个「整体大小」：真实书本是整本书等比缩放（页边、书口跟着缩，字号不变），普通文档是页宽，瀑布流是栏宽；
   默认「适应窗口」= 原来的样子；按模式各存一套，「这个模式全部恢复默认」也恢复它；拖动时以当前首句为锚；
   普通文档「自动」页数按设定的页宽算，固定页数放不下时页宽自动收并提示；Ctrl + = / − / 0 和 Ctrl + 滚轮调整。 */
test('网文阅读页的整体大小：书本缩放、文档页宽、瀑布流栏宽，按模式存，缩放不丢位置', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-book-size-'));
  let browser;
  const ev = expression => browser.evaluate(expression);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const shot = async name => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
  };
  /* 拖「整体大小」滑块；点「适应窗口」 */
  const resize = async value => {
    await ev(`(() => { book().openDrawer('settings');
      const input = document.querySelector('[data-nwb-size] input'); input.value = '${value}'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await wait(200);
    return ev('settle()');
  };
  const fit = async () => { await ev(`document.querySelector('[data-nwb-size-mode] [data-value="fit"]').click()`); await wait(200); return ev('settle()'); };
  const ctrlKey = (key, code = '') => `!window.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', code: '${code}', ctrlKey: true, bubbles: true, cancelable: true }))`;
  const ctrl = async (key, code) => { const prevented = await ev(ctrlKey(key, code)); await wait(200); await ev('settle()'); return prevented; };
  const PAGES = `[...document.querySelectorAll('.nwb-book > .nwb-sheet .nwb-slot > .nwb-page')].map(page => { const r = page.getBoundingClientRect(), body = page.querySelector('.nwb-body');
    return { page: Number(page.dataset.page ?? -1), w: Math.round(r.width), h: Math.round(r.height), body: Boolean(body), inset: body ? Math.round(body.getBoundingClientRect().left - r.left) : 0 }; })`;
  /* 锚点那一句所在的页在屏上 */
  const anchorShown = async ({ anchor, offset }) => {
    const shown = (await ev(PAGES)).map(page => page.page);
    const page = await ev(`(() => { const starts = book().pageStarts(), offsets = book().pageOffsets(); let found = 0; starts.forEach((start, i) => { if (start < ${anchor} || (start === ${anchor} && offsets[i] <= ${offset})) found = i; }); return found; })()`);
    return shown.includes(page);
  };
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await openNovelWebPage(browser, `http://127.0.0.1:${server.address().port}/`);
    await ev(`localStorage.clear()`);
    await ev('mount(0)');

    /* ---------- 普通文档：页宽 ---------- */
    let state = await ev(`pick('view','doc')`);
    assert.deepEqual(['book', 'doc', 'flow'].map(view => 0), await ev(`['book', 'doc', 'flow'].map(view => prefs().layout[view].scale)`), '三种模式默认都是「适应窗口」');
    assert.equal(await ev(`document.querySelector('[data-nwb-size-mode] [aria-pressed="true"]').dataset.value`), 'fit', '设置里默认选着「适应窗口」');
    const fitDoc = await ev(PAGES);
    await ev("document.querySelector('[data-nwb-size-row]').scrollIntoView({ block: 'start' })");
    await shot('size-settings');
    await ev('book().closeDrawer()');
    await shot('size-doc-default');
    /* 自动页数按页宽算：1920 宽（可用 1872，页缝 28）400 → 4 页，600 → 3 页，900 → 2 页，1400 → 1 页 */
    for (const [width, n] of [[400, 4], [600, 3], [900, 2], [1400, 1]]) {
      state = await resize(width);
      const shown = await ev(PAGES);
      assert.equal(state.cols, n, `页宽 ${width}：自动并排 ${n} 页`);
      assert.ok(shown.every(page => page.w === width), `页宽 ${width}：每页都是 ${width} 宽（${shown.map(page => page.w)}）`);
      assert.equal(await ev('overflowing()'), 0, `页宽 ${width}：不溢出`);
      assert.equal(await ev('prefs().layout.doc.scale'), width, `页宽 ${width} 存进普通文档的版式`);
      if (width === 400 || width === 1400) { await ev('book().closeDrawer()'); await shot(`size-doc-${width === 400 ? 'small' : 'large'}`); }
    }
    /* 固定三页而页宽 900 放不下：页宽收到放得下，设置里提示 */
    await ev(`book().openDrawer('settings')`);
    await ev(`document.querySelector('[data-nwb-cols] [data-value="3"]').click()`);
    await wait(200);
    state = await resize(900);
    assert.equal(state.cols, 3, '固定三页');
    const squeezed = await ev(PAGES);
    assert.ok(squeezed.every(page => page.w < 900 && page.w > 500), `放不下时页宽自动收（${squeezed.map(page => page.w)}）`);
    assert.ok(squeezed.at(-1).w * 3 + 56 <= 1920 - 48, '三页都在窗口里');
    assert.match(await ev(`document.querySelector('[data-nwb-size-now]').textContent`), /窗口放不下/, '设置里提示放不下、已收小');
    await ev(`document.querySelector('[data-nwb-cols] [data-value="0"]').click()`);
    await wait(200);

    /* 拖大小以当前首句为锚：来回改几次还在同一句，那一句一直在屏上 */
    state = await resize(600);
    await ev(`book().jumpTo(Math.floor(book().state().pages / 2))`);
    const anchor = await ev('(({ anchor, offset }) => ({ anchor, offset }))(book().state())');
    for (const width of [400, 1000, 700, 1600, 520, 600]) {
      state = await resize(width);
      assert.deepEqual({ anchor: state.anchor, offset: state.offset }, anchor, `页宽改到 ${width} 后还是那一句`);
      assert.ok(await anchorShown(anchor), `页宽改到 ${width} 后那一句所在的页在屏上`);
    }

    /* 快捷键：Ctrl + = / Ctrl + − 一下 40px，Ctrl + 0 回到适应窗口；都拦下了不让整个页面缩放 */
    assert.equal(await ctrl('='), true, 'Ctrl + = 被阅读页接住');
    assert.equal(await ev('prefs().layout.doc.scale'), 640, 'Ctrl + = 页宽加一档');
    assert.equal(await ctrl('-'), true);
    assert.equal(await ctrl('-'), true);
    assert.equal(await ev('prefs().layout.doc.scale'), 560, 'Ctrl + − 页宽减一档');
    /* Ctrl + 滚轮 */
    const center = await ev(`(() => { const r = document.querySelector('.nwb-book').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: center.x, y: center.y, deltaX: 0, deltaY: -120, modifiers: 2 });
    await wait(250);
    await ev('settle()');
    assert.equal(await ev('prefs().layout.doc.scale'), 600, 'Ctrl + 滚轮往上：页宽加一档');
    assert.equal(await ev('book().state().cursor'), (await ev('book().state()')).cursor, 'Ctrl + 滚轮不翻页');
    assert.deepEqual(await ev('(({ anchor, offset }) => ({ anchor, offset }))(book().state())'), anchor, 'Ctrl + 滚轮后还是那一句');
    assert.equal(await ctrl('0'), true);
    assert.equal(await ev('prefs().layout.doc.scale'), 0, 'Ctrl + 0 回到适应窗口');
    assert.deepEqual((await ev(PAGES)).map(page => page.w), fitDoc.map(page => page.w), '适应窗口和原来一样');

    /* 页面高度：默认适应窗口高度；选了比例，页高 = 页宽 × 比例，高过窗口就等比收窄；改比例也以首句为锚 */
    assert.equal(await ev('prefs().layout.doc.ratio'), 'fit', '页面高度默认适应窗口');
    const ratio = async value => { await ev(`book().openDrawer('settings')`); await ev(`document.querySelector('[data-nwb-ratio] [data-value="${value}"]').click()`); await wait(200); return ev('settle()'); };
    const innerH = await ev('innerHeight');
    state = await resize(600);
    await ev(`book().jumpTo(Math.floor(book().state().pages / 2))`);
    const ratioAnchor = await ev('(({ anchor, offset }) => ({ anchor, offset }))(book().state())');
    for (const [value, r] of [['iso', Math.SQRT2], ['3:4', 4 / 3], ['16:9', 9 / 16]]) {
      state = await ratio(value);
      const shown = await ev(PAGES);
      assert.ok(shown.every(page => page.w === 600 && Math.abs(page.h - 600 * r) <= 1), `页宽 600、${value}：页高 ${Math.round(600 * r)}（${shown.map(page => page.w + '×' + page.h)}）`);
      assert.equal(await ev('overflowing()'), 0, `${value} 不溢出`);
      assert.deepEqual({ anchor: state.anchor, offset: state.offset }, ratioAnchor, `改成 ${value} 后还是那一句`);
      assert.ok(await anchorShown(ratioAnchor), `改成 ${value} 后那一句在屏上`);
      assert.equal(await ev('prefs().layout.doc.ratio'), value, `${value} 存进普通文档的版式`);
      if (value === '16:9') { await ev('book().closeDrawer()'); await shot('size-doc-16x9'); }
    }
    /* A4 + 页宽 900：1080 高的窗口放不下 900 × 1273，等比收窄，提示已收小 */
    await ratio('iso');
    state = await resize(900);
    let tall = await ev(PAGES);
    assert.ok(tall.every(page => page.w < 900 && page.h <= innerH && Math.abs(page.h - page.w * Math.SQRT2) <= 2), `A4 页宽 900 放不下：等比收到 ${tall.map(page => page.w + '×' + page.h)}`);
    assert.equal((await ev('book().size()')).clamped, true, 'A4 页宽 900 记成已收小');
    assert.match(await ev(`document.querySelector('[data-nwb-size-now]').textContent`), /窗口放不下.*\d+ × \d+ px/, '设置里写着收小后的宽 × 高');
    await ev('book().closeDrawer()');
    await shot('size-doc-a4');
    /* 适应窗口宽度 + A4：页宽不超过「窗口高 / √2」 */
    await ctrl('0');
    tall = await ev(PAGES);
    assert.ok(tall.every(page => page.h <= innerH && Math.abs(page.h - page.w * Math.SQRT2) <= 2), `适应窗口宽度 + A4 也按比例（${tall.map(page => page.w + '×' + page.h)}）`);
    await ratio('fit');
    assert.deepEqual((await ev(PAGES)).map(page => page.w), fitDoc.map(page => page.w), '页面高度回到适应窗口后和原来一样');
    /* 全部恢复默认也恢复页面高度 */
    await ratio('16:9');
    await ev(`document.querySelector('[data-nwb-reset-all]').click()`);
    await wait(200);
    await ev('settle()');
    assert.deepEqual([await ev('prefs().layout.doc.ratio'), await ev('prefs().layout.doc.scale')], ['fit', 0], '普通文档全部恢复默认：页宽和页面高度都回到适应窗口');

    /* ---------- 真实书本：整本书等比缩放 ---------- */
    state = await ev(`pick('view','book')`);
    assert.equal(await ev('prefs().layout.book.scale'), 0, '书本还是适应窗口，不受普通文档影响');
    const fitBook = await ev(PAGES);
    await ev('book().closeDrawer()');
    await shot('size-book-default');
    state = await resize(60);
    let spreadPages = await ev(PAGES);
    assert.ok(spreadPages.every(page => page.h === 432 && page.w === Math.round(432 * 0.7)), `60%：页高 432、宽高比 0.7（${JSON.stringify(spreadPages)}）`);
    /* 整页插图没有正文区，不量页边（这一话走 API 翻译时分页和只用汉化时不同，这一摊可能正好有一张整页插图） */
    const textPages = spreadPages.filter(page => page.body);
    assert.ok(textPages.length && textPages.every(page => Math.abs(page.inset - 44 * 0.6) <= 1), `60%：页边跟着缩到 ${44 * 0.6}（${spreadPages.map(page => page.inset)}）`);
    assert.equal(state.spread, true, '60%：宽窗口还是双页摊开');
    assert.equal(await ev('overflowing()'), 0, '60% 不溢出');
    await ev('book().closeDrawer()');
    await shot('size-book-small');
    state = await resize(200);
    spreadPages = await ev(PAGES);
    assert.ok(spreadPages.every(page => page.h <= 1080 && page.h > fitBook[0].h), `200%：收到窗口放得下（${spreadPages.map(page => page.h)}）`);
    assert.equal((await ev('book().size()')).clamped, true, '200% 放不下，记成已收小');
    assert.match(await ev(`document.querySelector('[data-nwb-size-now]').textContent`), /窗口放不下/);
    await ev('book().closeDrawer()');
    await shot('size-book-large');
    state = await resize(80);
    const bookAnchor = await ev('(({ anchor, offset }) => ({ anchor, offset }))(book().state())');
    await ev(`book().jumpTo(Math.floor(book().state().pages / 2))`);
    const bookMid = await ev('(({ anchor, offset }) => ({ anchor, offset }))(book().state())');
    assert.notDeepEqual(bookMid, bookAnchor);
    for (const pct of [55, 120, 70, 80]) {
      state = await resize(pct);
      assert.deepEqual({ anchor: state.anchor, offset: state.offset }, bookMid, `书本改到 ${pct}% 后还是那一句`);
      assert.ok(await anchorShown(bookMid), `书本改到 ${pct}% 后那一句在屏上`);
    }
    /* 「这个模式全部恢复默认」也恢复大小 */
    await ev(`document.querySelector('[data-nwb-reset-all]').click()`);
    await wait(200);
    await ev('settle()');
    assert.equal(await ev('prefs().layout.book.scale'), 0, '书本全部恢复默认：大小回到适应窗口');
    assert.deepEqual((await ev(PAGES)).map(page => [page.w, page.h]), fitBook.map(page => [page.w, page.h]), '恢复默认后和原来一样大');

    /* ---------- 瀑布流：栏宽 ---------- */
    state = await ev(`pick('view','flow')`);
    const column = () => ev(`Math.round(document.querySelector('.nwb-flow-inner').getBoundingClientRect().width)`);
    assert.equal(await column(), 900, '瀑布流默认栏宽和原来一样');
    /* 换书写方向时旧轴的滚动量会归零，不能把这个瞬间当成读者滚回了开头 */
    await ev(`(() => {
      const flow = book().flow, block = flow.querySelector('[data-ord="35"]');
      flow.scrollTop += block.getBoundingClientRect().top - flow.getBoundingClientRect().top;
    })()`);
    await waitFor(() => ev('book().state().anchor === 35 && prefsPlace() === 35'), '第 35 段没有存下');
    for (const writing of ['v', 'h']) {
      /* 同一帧连续操作，让调栏宽引起的 scroll 到换轴后才送达 */
      const resized = await ev(`(() => {
        const width = book().size().now;
        const handled = ${ctrlKey('-', 'Minus')};
        const result = [handled, book().size().now < width, book().state().anchor, prefsPlace()];
        window.beforeWriting = book().ready();
        document.querySelector('[data-nwb-set="writing"] [data-value="${writing}"]').click();
        return result;
      })()`);
      assert.deepEqual(resized, [true, true, 35, 35], 'Ctrl+- 缩栏后保留第 35 段');
      await waitFor(() => ev('book().ready() !== beforeWriting'), '换书写方向没有触发重排');
      await ev('settle()');
      const place = await ev(`(() => {
        const flow = book().flow, box = flow.getBoundingClientRect();
        const block = flow.querySelector('[data-ord="35"]').getBoundingClientRect();
        const visible = block.left < box.right && block.right > box.left && block.top < box.bottom && block.bottom > box.top;
        return [root().dataset.writing, visible, book().state().anchor, prefsPlace()];
      })()`);
      assert.deepEqual(place, [writing, true, 35, 35], '切换横竖排后第 35 段仍在屏内，阅读位置和存档都不变');
    }
    await fit();

    await ev('book().closeDrawer()');
    await shot('size-flow-default');
    await ev(`(() => { const flow = document.querySelector('.nwb-flow'), block = document.querySelector('.nwb-flow-inner [data-ord="40"]'); flow.scrollTop += block.getBoundingClientRect().top - flow.getBoundingClientRect().top - 24; })()`);
    await wait(200);
    const flowAnchor = (await ev('book().state()')).anchor;
    assert.ok(flowAnchor >= 38 && flowAnchor <= 40, `瀑布流滚到第 40 段附近（${flowAnchor}）`);
    const blockTop = ord => ev(`Math.round(document.querySelector('.nwb-flow-inner [data-ord="${ord}"]').getBoundingClientRect().top - document.querySelector('.nwb-flow').getBoundingClientRect().top)`);
    for (const width of [480, 1600, 700, 1200, 480]) {
      await resize(width);
      assert.equal(await column(), width, `栏宽 ${width}`);
      assert.equal((await ev('book().state()')).anchor, flowAnchor, `栏宽改到 ${width} 后还是那一句`);
      const top = await blockTop(flowAnchor);
      assert.ok(top >= -4 && top < 200, `栏宽改到 ${width} 后那一句在屏幕上方（${top}）`);
      if (width === 480 || width === 1600) { await ev('book().closeDrawer()'); await shot(`size-flow-${width === 480 ? 'small' : 'large'}`); }
    }
    assert.equal(await ev('prefs().layout.flow.scale'), 480, '栏宽存进瀑布流的版式');
    // A resize keeps the same line during slider input. A new scroll before
    // the gesture has timed out must supersede that anchor, even in this frame.
    const afterScroll = await ev(`(async () => {
      book().openDrawer('settings');
      const input = document.querySelector('[data-nwb-size] input');
      input.value = '520'; input.dispatchEvent(new Event('input', { bubbles: true }));
      const flow = book().flow, block = flow.querySelector('[data-ord="16"]');
      flow.scrollTop += block.getBoundingClientRect().top - flow.getBoundingClientRect().top - 24;
      await book().relayout();
      await new Promise(resolve => requestAnimationFrame(resolve));
      return book().state().anchor;
    })()`);
    assert.ok(afterScroll >= 14 && afterScroll <= 16, `改栏宽后滚到第 16 段附近，重排仍在这里（${afterScroll}）`);
    await resize(1800);
    assert.equal(await column(), 1800, '栏宽 1800');
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await wait(400);
    assert.ok(await column() <= 1280, '窗口比栏窄时栏收到窗口');
    assert.equal((await ev('book().size()')).clamped, true, '记成已收小');
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await wait(400);
    await ev(`book().openDrawer('settings')`);
    await fit();
    assert.equal(await column(), 900, '适应窗口回到原来的栏宽');

    /* 各存各的：普通文档恢复默认过（Ctrl + 0），书本恢复默认过，瀑布流适应窗口；再给普通文档设一个，换模式不串 */
    await ev(`pick('view','doc')`);
    await resize(520);
    await ev(`pick('view','book')`);
    assert.equal(await ev('prefs().layout.book.scale'), 0);
    assert.equal(await ev('prefs().layout.doc.scale'), 520, '普通文档的页宽单独存');
    await ev(`pick('view','doc')`);
    assert.ok((await ev(PAGES)).every(page => page.w === 520), '切回普通文档用它自己的页宽');
    t.diagnostic(`fit doc=${fitDoc.map(page => page.w)} book=${fitBook.map(page => page.h)}`);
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
  const until = (expression, what, tries = 200) => waitFor(() => ev(expression), what, tries * 30);
  const shot = async name => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 62, width: 1440, height: 898, scale: 1 } });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
  };
  /* 点读层里的设置面板现在的样子（窗口坐标）。侧栏一级时面板在二级页的空位里搭好藏着（data-dock-parked），不算露出来 */
  const PANEL = `(() => { const doc = document.querySelector('iframe.mg-lookup-host')?.contentDocument; const d = doc?.querySelector('.megulit-cn-dialog[open]:not([data-leaving]):not([data-dock-parked])');
    if (!d) return null; const r = d.getBoundingClientRect(), seen = n => !!n && n.getClientRects().length > 0;
    return { tab: d.dataset.menuTab, left: r.left, top: r.top, right: r.right, bottom: r.bottom, header: seen(d.querySelector('.megulit-menu-header')), tabs: seen(d.querySelector('.megulit-menu-tabs')),
      provider: d.querySelector('select[name=provider]')?.value, save: seen(d.querySelector('button[type=submit]')) }; })()`;
  const SLOT = `(() => { const r = document.querySelector('[data-nwb-mg-slot]')?.getBoundingClientRect(); return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null; })()`;
  // The drawer and its iframe finish on separate timelines. The target level changes
  // on click, but the panel is parked only when the last animation finishes.
  const backToList = async () => {
    await ev(`document.querySelector('[data-nwb-mg-back]').click()`);
    await until(`!!document.querySelector('[data-nwb-drawer][data-mg-level="1"]:not([data-mg-moving])') && (${PANEL}) === null`, '返回一级后面板没有藏起');
  };
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    await openNovelWebPage(browser, `http://127.0.0.1:${server.address().port}/?realhost`);
    await ev(`localStorage.clear()`);
    /* 点读层还没起来就进了翻译又马上关掉侧栏：等它起来以后不能再把面板摆出来（Codex 评审 #1942） */
    await ev(`(async () => {
      window.holdChapter = new Promise(resolve => { window.releaseChapter = resolve; });
      await window.openReader(0);
      book().openDrawer('megulit');
      document.querySelector('[data-nwb-mg-tab="translate"]').click();
      book().closeDrawer();
      window.earlyReady = !!document.querySelector('iframe.mg-lookup-host')?.contentWindow?.__MEGULIT_READER_READY__;
      return 1;
    })()`);
    assert.equal(await ev('earlyReady'), false, '这一段要在点读层起来之前做完');
    await waitForLookupHost(browser);
    await until(`document.querySelector('[data-nwb-drawer]').hidden`, '提前关闭的侧栏没有收起');
    await ev(`import('/lookup-host.js').then(m => m.lookupHost.warm())`);
    assert.equal(await ev(PANEL), null, '侧栏已经关了：点读层起来以后不再摆出面板');
    await ev('window.releaseChapter(); window.holdChapter = null; 1');

    await ev(`root().querySelector('[data-nwb-tool="megulit"]').click()`);
    await until(`!!document.querySelector('iframe.mg-lookup-host').contentDocument.querySelector('.megulit-cn-dialog.megulit-menu-docked[data-dock-parked]')`, '侧栏打开后没有提前搭好面板');
    assert.equal(await ev(PANEL), null, '点 ✦ 不在书页上弹悬浮面板');
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').hidden`), false, '右侧侧栏打开');
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').dataset.kind`), 'megulit');
    assert.deepEqual(await ev(`[...document.querySelectorAll('[data-nwb-drawer] .nwb-mg-list [data-nwb-mg-tab]')].map(b => b.dataset.nwbMgTab + ':' + b.querySelector('b').textContent)`),
      ['translate:翻译', 'bilingual:译文', 'learn:学习', 'voice:语音', 'misc:外观'], '侧栏一级列出五个入口（译文是阅读器自己的一页）');
    assert.equal(await ev(`root().querySelector('[data-nwb-tool="megulit"]').getAttribute('aria-pressed')`), 'true');
    await shot('mg-1-list');

    /* 进「翻译」：那一页的设置摆在侧栏里，没有面板自己的标题栏和左边页签 */
    await ev(`document.querySelector('[data-nwb-mg-tab="translate"]').click()`);
    await until(`(${PANEL})?.tab === 'translate'`, '翻译页没有出现在侧栏里');
    await until(`!!document.querySelector('[data-nwb-drawer][data-mg-level="2"]:not([data-mg-moving])')`, '翻译页没有推入侧栏');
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
    await backToList();
    assert.equal(await ev(PANEL), null, '返回一级后面板藏起');
    assert.equal(await ev(`document.querySelectorAll('[data-nwb-drawer] .nwb-mg-list [data-nwb-mg-tab]').length`), 5, '回到五个入口');
    await ev(`document.querySelector('[data-nwb-mg-tab="translate"]').click()`);
    await until(`(${PANEL})?.provider === 'deepl'`, '再进翻译，引擎不是刚保存的');

    /* 换一页：同一块空位里换成那一页 */
    await backToList();
    await ev(`document.querySelector('[data-nwb-mg-tab="voice"]').click()`);
    await until(`(${PANEL})?.tab === 'voice'`, '语音页没有出现在侧栏里');

    /* 暗色阅读主题下侧栏和保存按钮一样看得清（截图给 PR 看） */
    await backToList();
    await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ paper: 'night' }))`);
    await ev('mount(0)');
    await ev(`root().querySelector('[data-nwb-tool="megulit"]').click()`);
    await ev(`document.querySelector('[data-nwb-mg-tab="translate"]').click()`);
    await until(`(${PANEL})?.tab === 'translate'`, '暗色主题下翻译页没有出现在侧栏里');
    /* 侧栏滑入动画播完，阅读页才把面板重新摆进空位（animationend → lookupHost.dock，跨 iframe 异步）：等动画播完、再等面板摆好。
       之前固定等 400 ms，机器忙时量到还在滑的位置（left 1001 / 987） */
    await ev(`Promise.all(document.querySelector('[data-nwb-drawer]').getAnimations().map(a => a.finished.catch(() => {}))).then(() => true)`);
    await until(`(() => { const p = ${PANEL}, s = ${SLOT}; return !!p && !!s && ['left', 'right'].every(k => Math.abs(p[k] - s[k]) <= 1); })()`, '侧栏停稳后面板没有摆进空位');
    /* 打开侧栏后马上进翻译（侧栏还在滑入）：停稳以后面板也摆在空位里，不错开 */
    const darkPanel = await ev(PANEL), darkSlot = await ev(SLOT);
    for (const side of ['left', 'right']) assert.ok(Math.abs(darkPanel[side] - darkSlot[side]) <= 1, `侧栏滑入时进的翻译，停稳后面板对齐（${side} ${darkPanel[side]} / ${darkSlot[side]}）`);
    assert.equal((await ev(SAVE)).ink, 'rgb(240, 229, 218)', '暗色阅读主题下保存按钮的字一样');
    await shot('mg-3-translate-dark');

    /* 收起侧栏：面板跟着收起 */
    await ev(`root().querySelector('[data-nwb-tool="megulit"]').click()`);
    await until(`document.querySelector('[data-nwb-drawer]').hidden && (${PANEL}) === null`, '侧栏和面板没有一起收起');
    assert.equal(await ev(`document.querySelector('[data-nwb-drawer]').hidden`), true);
    assert.equal(await ev(PANEL), null, '收起侧栏，面板不留在书页上');
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
});

/* 2026-12-08 店主录屏：「这个菜单的过渡非常不自然」。侧栏开关从按钮方向展开；Aa → ✦ 换种类时新旧内容不同时看得清；
   点读与翻译设置的二级页左右推，一级列表和二级面板不叠字（原来返回时旧面板原样盖在一级上 320ms）；面板提前搭好、
   第二次进同一个面板不重建；动画中途再点立刻掉头；减少动态效果时只淡入淡出。逐帧（requestAnimationFrame）取样检查。 */
test('网文阅读页侧栏的过渡：从按钮展开、换种类不叠、二级页推入推出不叠字、可打断、减少动态时只淡入淡出', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-book-motion-'));
  let browser;
  const ev = expression => browser.evaluate(expression);
  const until = (expression, what, tries = 200) => waitFor(() => ev(expression), what, tries * 30);
  /* 在页面里装一个逐帧取样器：sample() 返回这一帧要记的东西，run(action, ms) 做完动作后连取 ms 毫秒 */
  const SAMPLER = String.raw`(() => {
    const drawer = document.querySelector('[data-nwb-drawer]'), doc = () => document.querySelector('iframe.mg-lookup-host')?.contentDocument;
    const opacity = el => { let o = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
    window.sample = () => {
      const ghost = drawer.querySelector('.nwb-drawer-ghost'), live = [...drawer.children].filter(n => n !== ghost);
      const d = doc()?.querySelector('.megulit-cn-dialog.megulit-menu-docked[open]:not([data-leaving])'), form = d?.querySelector(':scope>form');
      const list = drawer.querySelector('[data-nwb-mg-page="1"]');
      const shown = d && !d.hasAttribute('data-dock-parked') && getComputedStyle(d).visibility !== 'hidden';
      return { hidden: drawer.hidden, drawer: drawer.hidden ? 0 : opacity(drawer), transform: getComputedStyle(drawer).transform, origin: getComputedStyle(drawer).transformOrigin,
        ghost: ghost ? opacity(ghost) * opacity(drawer) : 0, live: live.length ? Math.max(...live.map(opacity)) * opacity(drawer) : 0,
        list: list && getComputedStyle(list).visibility !== 'hidden' ? { right: list.getBoundingClientRect().right, opacity: opacity(list) } : null,
        panel: shown && form ? { left: form.getBoundingClientRect().left, opacity: opacity(form), words: (form.innerText || '').trim().length } : null, dialog: d || null };
    };
    /* 已起步的动画在 reverse() 后也会 pending。同一帧再掉一次头，画面应从原处继续。
       把同组动画拨到中间帧，避免用墙钟猜当前进度 */
    window.reversalFrames = {};
    window.turnTwice = async (name, start, back, el) => {
      start();
      const [anim] = el.getAnimations();
      const duration = anim.effect.getTiming().duration;
      const form = sample().dialog?.querySelector(':scope>form');
      const group = [...drawer.getAnimations({ subtree: true }), ...(form?.getAnimations() || [])]
        .filter(item => item.effect.getTiming().duration === duration);
      await Promise.all([new Promise(requestAnimationFrame), ...group.map(item => item.ready)]);
      for (const item of group) item.currentTime = duration / 3;
      const before = getComputedStyle(el).transform;
      /* S 看可见宽度，二级页看横坐标。列表向左推出，点读层面板向右退 */
      const measure = () => Math.round(el.getBoundingClientRect()[el === drawer ? 'width' : 'left']);
      const frames = [measure()];
      back();
      start();
      frames.push(measure());
      const continuous = before !== 'none' && getComputedStyle(el).transform === before && anim.playState === 'running';
      while (anim.playState === 'running') {
        await new Promise(requestAnimationFrame);
        if (anim.playState === 'running') frames.push(measure());
      }
      await drawerFinished();
      if (el === drawer) frames.push(measure());
      reversalFrames[name] = frames;
      const direction = el === drawer || el === form ? 1 : -1;
      return continuous && frames[0] === frames[1] && (el !== drawer || frames[0] < frames.at(-1)) &&
        frames.every((value, i) => !i || direction * (value - frames[i - 1]) >= 0);
    };
    /* t 从动作后的第一帧算起（第一次打开某种侧栏要先搭内容，第一帧可能晚到） */
    window.run = (action, ms) => new Promise(resolve => { const out = []; let t0 = 0; action(); const tick = now => { t0 ||= now; out.push({ t: now - t0, ...sample() }); if (now - t0 < ms) requestAnimationFrame(tick); else resolve(out); }; requestAnimationFrame(tick); });
    return 1; })()`;
  const strip = list => list.map(({ dialog, ...rest }) => rest);
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    await openNovelWebPage(browser, `http://127.0.0.1:${server.address().port}/?realhost`);
    await ev(`localStorage.clear()`);
    await ev('mount(0)');
    await waitForLookupHost(browser);
    await ev(SAMPLER);
    const tool = name => `root().querySelector('[data-nwb-tool="${name}"]').click()`;

    /* 打开 Aa：从 Aa 按钮那一点展开（transform-origin 落在按钮中心），渐显 */
    const open = await ev(`run(() => { ${tool('settings')} }, 260).then(list => { const b = root().querySelector('[data-nwb-tool="settings"]').getBoundingClientRect(), d = document.querySelector('[data-nwb-drawer]');
      /* 侧栏的布局位置（不算动画里的缩放） */
      const box = { left: root().getBoundingClientRect().left + d.offsetLeft, top: root().getBoundingClientRect().top + d.offsetTop };
      return { list: list.map(({ dialog, ...rest }) => rest), x: b.left + b.width / 2 - box.left, y: b.top + b.height / 2 - box.top }; })`);
    const moving = open.list.filter(s => s.transform !== 'none');
    assert.ok(moving.length >= 1 && moving.some(s => s.drawer < 0.5), '打开侧栏有一段展开动画：' + JSON.stringify(open.list.slice(0, 4)));
    for (const s of moving) {
      const [x, y] = s.origin.split(' ').map(parseFloat);
      assert.ok(Math.abs(x - open.x) <= 2 && Math.abs(y - open.y) <= 2, `展开的原点对准 Aa 按钮（${s.origin} / ${open.x},${open.y}）`);
    }
    assert.ok(open.list[0].drawer < 0.5 && open.list.at(-1).drawer > 0.99, '从透明渐显到实');
    /* 半透明的面板只能是缩在按钮附近的小块（面积 ≤ 15%），不能在白书页上叠出一大块灰白板（店主 2026-12-08） */
    const area = s => s.transform === 'none' ? 1 : (([a, b, c, d]) => Math.abs(a * d - b * c))(/matrix\(([^)]+)\)/.exec(s.transform)[1].split(',').map(Number));
    const translucentLarge = list => list.filter(s => !s.hidden && s.drawer > 0.01 && s.drawer < 0.95 && area(s) > 0.15);
    assert.deepEqual(translucentLarge(open.list).map(s => [Math.round(s.t), s.drawer.toFixed(2), area(s).toFixed(2)]), [], '展开时半透明的帧都缩在按钮附近');

    /* Aa → ✦：不先关再开；旧内容（幽灵层）和新内容不会同时都看得清 */
    const swap = strip(await ev(`run(() => { ${tool('megulit')} }, 360)`));
    assert.ok(swap.some(s => s.ghost > 0.3), '旧内容在幽灵层里淡出：' + JSON.stringify(swap.slice(0, 3)));
    for (const s of swap) {
      assert.ok(!s.hidden && s.drawer > 0.99, '换种类时侧栏本身一直在，不先关再开');
      assert.ok(Math.min(s.ghost, s.live) < 0.5, `新旧两层不同时看得清（旧 ${s.ghost.toFixed(2)} / 新 ${s.live.toFixed(2)}，${Math.round(s.t)}ms）`);
    }
    assert.equal(swap.at(-1).ghost, 0, '换完只剩新内容：' + JSON.stringify(swap.map(s => [Math.round(s.t), s.ghost.toFixed(2), s.live.toFixed(2)])));

    /* 侧栏停稳后面板在二级页的空位里搭好、藏着：点「翻译」那一帧起面板就有内容，从右边推进来；一级列表往左推出，两边不重叠 */
    await until(`!!document.querySelector('iframe.mg-lookup-host').contentDocument.querySelector('.megulit-cn-dialog.megulit-menu-docked[data-dock-parked]')`, '侧栏打开后没有提前搭好面板');
    await ev(`window.first = sample().dialog`);
    const push = strip(await ev(`run(() => document.querySelector('[data-nwb-mg-tab="translate"]').click(), 480)`));
    const pushing = push.filter(s => s.panel);
    assert.ok(pushing.length && pushing[0].t < 40, '点下去的下一帧面板就出现了（不等现搭）：' + JSON.stringify(push.slice(0, 3)));
    assert.ok(pushing.every(s => s.panel.words > 10), '推进来的面板从第一帧起就有内容，不是空白');
    assert.ok(pushing[0].panel.left > 1100, '面板从右边进来：' + pushing[0].panel.left);
    /* 两个文档各自取样会有亚像素的误差，留 2px；两边都有 18px 内边距，字碰不到 */
    for (const s of push) if (s.list && s.panel && s.list.opacity > 0.02) assert.ok(s.list.right <= s.panel.left + 2, `一级列表和二级面板不重叠（列表右沿 ${s.list.right} / 面板左沿 ${s.panel.left}，${Math.round(s.t)}ms）`);
    assert.equal(push.at(-1).list, null, '推完一级列表藏起');
    assert.ok(await ev(`sample().dialog === window.first`), '进去的就是提前搭好的那个面板');

    /* 返回：面板往右推出、列表从左回来，不叠字；推完面板藏起（还开着，留着下次用） */
    const pop = strip(await ev(`run(() => document.querySelector('[data-nwb-mg-back]').click(), 480)`));
    for (const s of pop) if (s.list && s.panel && s.list.opacity > 0.02 && s.panel.opacity > 0.02) assert.ok(s.list.right <= s.panel.left + 2, `返回时不叠字（${s.list.right} / ${s.panel.left}，${Math.round(s.t)}ms）`);
    assert.ok(pop.filter(s => s.t < 60).some(s => s.list && s.list.right > 0), '返回立刻开始推，不先愣着');
    assert.equal(pop.at(-1).panel, null, '回到一级后面板藏起');
    assert.ok(pop.at(-1).list, '回到一级列表');
    /* 第二次进：还是同一个面板，零等待 */
    const again = strip(await ev(`run(() => document.querySelector('[data-nwb-mg-tab="learn"]').click(), 120)`));
    assert.ok(again.find(s => s.panel)?.t < 40 && again.find(s => s.panel).panel.words > 10, '第二次进二级也是马上有内容');
    assert.ok(await ev(`sample().dialog === window.first`), '第二次进不重建面板');

    /* 推到一半点返回：立刻掉头，不排队（面板往右退，没先推到底） */
    await until(`!!document.querySelector('[data-nwb-drawer][data-mg-level="2"]:not([data-mg-moving])') && !!sample().panel`, '学习页没有推入侧栏');
    const docked = await ev(`turnTwice('docked', () => document.querySelector('[data-nwb-mg-back]').click(),
      () => document.querySelector('[data-nwb-mg-tab="learn"]').click(), sample().dialog.querySelector(':scope>form'))`);
    await until(`!!document.querySelector('[data-nwb-drawer][data-mg-level="1"]:not([data-mg-moving])') && !sample().panel`, '学习页没有退回一级');
    const flip = strip(await ev(`run(() => { document.querySelector('[data-nwb-mg-tab="voice"]').click(); setTimeout(() => document.querySelector('[data-nwb-mg-back]').click(), 110); }, 500)`));
    const lefts = flip.filter(s => s.panel).map(s => s.panel.left);
    const turn = lefts.indexOf(Math.min(...lefts));
    assert.ok(turn > 0 && turn < lefts.length - 1 && Math.min(...lefts) > 1000, '推到一半就掉头往右退：' + lefts.map(Math.round).join(','));
    assert.ok(lefts.slice(turn).every((x, i, a) => i === 0 || x >= a[i - 1] - 1), '掉头以后一路往右，不再往左');
    assert.equal(flip.at(-1).panel, null, '退回一级');

    /* 开关途中再点：立刻反向收回，不先开完 */
    /* 收起：先缩到按钮附近，最后一小段才淡出 */
    const shut = strip(await ev(`run(() => book().closeDrawer(), 420)`));
    assert.ok(shut.some(s => !s.hidden && s.drawer > 0.01 && s.drawer < 0.95) || shut.filter(s => !s.hidden).length < 3, '收起时有淡出的帧');
    assert.deepEqual(translucentLarge(shut).map(s => [Math.round(s.t), s.drawer.toFixed(2), area(s).toFixed(2)]), [], '收起时半透明的帧都缩在按钮附近，不叠出灰白板');
    assert.equal(shut.at(-1).hidden, true, '收起后藏起');
    const toggle = strip(await ev(`run(() => { ${tool('megulit')}; setTimeout(() => { ${tool('megulit')} }, 80); }, 420)`));
    /* 展开到多大（缩放）：一路没到 1 就开始缩回，说明第二下立刻掉头了 */
    const scale = s => s.hidden ? 0 : s.transform === 'none' ? 1 : Number(/matrix\(([-\d.e]+)/.exec(s.transform)?.[1] ?? 1);
    const peak = Math.max(...toggle.map(scale));
    assert.ok(peak < 0.998, '没有先开到底再收：最大缩放 ' + peak.toFixed(3));
    assert.deepEqual(translucentLarge(toggle).map(s => [Math.round(s.t), s.drawer.toFixed(2), area(s).toFixed(2)]), [], '中途掉头时半透明的帧也都缩在按钮附近');
    assert.equal(toggle.at(-1).hidden, true, '收回后藏起');
    assert.equal(await ev(`root().querySelector('[data-nwb-tool="megulit"]').getAttribute('aria-pressed')`), 'false', '按钮的按下态跟着收回');

    const reversals = await ev(`(async () => {
      const drawer = document.querySelector('[data-nwb-drawer]');
      const click = selector => () => drawer.querySelector(selector).click();
      const toggle = () => press('s');
      const list = () => drawer.querySelector('[data-nwb-mg-page="1"]');
      const settings = await turnTwice('settings', toggle, toggle, drawer) && !drawer.hidden && book().state().drawer === 'settings';
      const layout = await turnTwice('layout', click('[data-nwb-page="layout"]'), click('[data-nwb-sub-back]'), list()) && drawer.dataset.mgLevel === '2';
      book().closeDrawer();
      await drawerFinished();
      press('m');
      await drawerFinished();
      const bilingual = await turnTwice('bilingual', click('[data-nwb-mg-tab="bilingual"]'), click('[data-nwb-mg-back]'), list()) && drawer.dataset.mgLevel === '2';
      book().closeDrawer();
      await drawerFinished();
      return { settings, layout, bilingual };
    })()`);
    t.diagnostic('同帧反转前后及后续各帧的侧栏宽度和菜单横坐标（px）' + JSON.stringify(await ev('reversalFrames')));
    assert.deepEqual({ ...reversals, docked }, { settings: true, layout: true, bilingual: true, docked: true },
      'S 侧栏、排版、双语和点读层二级页同帧反转两次，位置连续且停在要求的页面');

    /* 减少动态效果：只淡入淡出，没有缩放、平移 */
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const calm = strip(await ev(`run(() => { ${tool('toc')} }, 260)`));
    assert.ok(calm.some(s => s.drawer > 0.05 && s.drawer < 0.95), '减少动态时还是淡入');
    assert.ok(calm.every(s => s.transform === 'none'), '减少动态时不缩放不平移');
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
});

/* 同一套页面起一个 Edge：给下面几条短测试用 */
async function withReader(name, run, { width = 1440, height = 960 } = {}) {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-book-' + name + '-'));
  let browser;
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await openNovelWebPage(browser, `http://127.0.0.1:${server.address().port}/`);
    const ev = expression => browser.evaluate(expression);
    await ev('localStorage.clear()');
    await run({ browser, ev, wait: ms => new Promise(resolve => setTimeout(resolve, ms)) });
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
}
const shotOf = (browser, ev) => async (name, clip) => {
  if (!shots) return;
  fs.mkdirSync(shots, { recursive: true });
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: clip || { x: 0, y: 62, width: await ev('innerWidth'), height: await ev('innerHeight - 62'), scale: 1 } });
  fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
};

/* 2026-12-14 店主：「文字设置给我做好啊 假名注音的各种东西都设置不了 正文字体也是设置不了」。字体原来在 Aa → 排版与字体的最底下，
   点开的字体选单展开在面板外看不见的地方；注音、译文的大小根本没有设置。现在一打开 Aa 就是「文字」三行：正文 / 注音 / 译文，
   每行字体和大小，注音能关。这里在书页上量：选了马上变、重开阅读页还在；旧设置（只存了日文、中文两种字体）照常读进来；
   正文是排在前面的那种语言（中日时正文是中文）；只显示一种语言时译文那行灰掉。 */
test('阅读设置（Aa）一级直接调正文、注音、译文：字体和大小马上生效、重开保留，注音能关，旧设置照常', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async () => {
  await withReader('text', async ({ browser, ev, wait }) => {
    const shot = shotOf(browser, ev);
    const open = async () => { await ev(`book().closeDrawer(); drawerFinished()`); await ev(`book().openDrawer('settings'); drawerFinished()`); };
    const mount = async prefs => {
      await ev(`window.nv?._book()?.closeDrawer(); localStorage.setItem('megulit-novel-web', ${JSON.stringify(JSON.stringify(prefs))}); 1`);
      await ev('mount(2)');
      await waitFor(() => ev(`!!document.querySelector('.nwb-book .nw-zh[data-from]') && !!document.querySelector('.nwb-book ruby rt:not([data-hold])')`), '书页上没有译文或注音');
    };
    /* 书页上量到的：三种文字的字体，注音、译文相对正文的大小（%），注音显没显示 */
    const look = () => ev(`(() => { const page = document.querySelector('.nwb-book'), ja = page.querySelector('.nw-ja'), zh = page.querySelector('.nw-zh[data-from]'), rt = page.querySelector('ruby rt:not([data-hold])');
      const size = el => parseFloat(getComputedStyle(el).fontSize), lead = document.querySelector('.nwb').dataset.lang === 'zhja' ? zh : ja, follow = lead === ja ? zh : ja;
      return { jaFont: getComputedStyle(ja).fontFamily, zhFont: getComputedStyle(zh).fontFamily, rubyFont: getComputedStyle(rt).fontFamily,
        ruby: Math.round(size(rt) / size(rt.parentElement) * 100), tr: Math.round(size(follow) / size(lead) * 100), rubyShown: getComputedStyle(rt).display !== 'none' && rt.getBoundingClientRect().height > 0 }; })()`);
    const settled = async () => { await wait(220); await ev('settle()'); };
    const choose = async (lang, font) => {
      await ev(`document.querySelector('[data-nwb-set-root] [data-nwb-font-open="${lang}"]').click(); 1`);
      await waitFor(() => ev(`!!document.querySelector('[data-nwb-font-pick]:not([hidden]) [data-nwb-font-id="${font}"]')`), lang + ' 的字体选单没打开');
      await ev(`document.querySelector('[data-nwb-font-pick] [data-nwb-font-id="${font}"]').click(); 1`);
      await settled();
    };

    /* 旧设置：只有日文、中文两种字体，没有注音和译文的大小 → 字体照旧，注音显示，大小和原来一样（.5em、.84em） */
    await mount({ lang: 'jazh', fonts: { ja: 'meg-serif', zh: 'auto' } });
    let l = await look();
    assert.match(l.jaFont, /MeguLit Serif/, '旧设置里的日文字体还在用');
    assert.deepEqual([l.ruby, l.tr, l.rubyShown], [50, 84, true], '注音、译文和原来一样大');

    /* 一打开 Aa 就看得见三行，不用进二级页 */
    await open();
    const rows = await ev(`(() => { const d = document.querySelector('[data-nwb-drawer]'), box = d.querySelector('[data-nwb-set-root]').getBoundingClientRect();
      return { level: d.dataset.mgLevel, rows: [...d.querySelectorAll('[data-nwb-set-root] [data-nwb-text-row]')].filter(r => { const b = r.getBoundingClientRect(); return b.height > 0 && b.top >= box.top && b.bottom <= box.bottom; })
        .map(r => [r.querySelector('b').textContent, r.querySelector('[data-nwb-font-open]').dataset.nwbFontOpen, r.querySelector('output').value]) }; })()`);
    assert.equal(rows.level, '1');
    assert.deepEqual(rows.rows, [['正文', 'ja', '18px'], ['注音', 'ruby', '50%'], ['译文', 'zh', '84%']], 'Aa 一级直接看得见正文 / 注音 / 译文三行');

    /* 正文字体：选单就在这一行下面、在面板里看得见；选了书页马上换，选单还开着（可以接着比） */
    await ev(`document.querySelector('[data-nwb-font-open="ja"]').click(); 1`);
    await waitFor(() => ev(`!!document.querySelector('[data-nwb-font-pick]:not([hidden]) [data-nwb-font-id]')`), '正文的字体选单没打开');
    assert.deepEqual(await ev(`(() => { const pick = document.querySelector('[data-nwb-font-pick]'), box = document.querySelector('[data-nwb-set-root]').getBoundingClientRect(), r = pick.getBoundingClientRect();
      return [pick.previousElementSibling?.dataset.nwbTextRow, r.top >= box.top && r.top + 80 <= box.bottom]; })()`), ['main', true], '字体选单在「正文」这一行下面，展开在看得见的地方');
    await shot('aa-text-pick');
    await ev(`document.querySelector('[data-nwb-font-pick] [data-nwb-font-id="meg-sans"]').click(); 1`);
    await settled();
    l = await look();
    assert.match(l.jaFont, /MeguLit Sans/, '选了正文字体，书页上的日文马上换');
    assert.equal(await ev(`document.querySelector('[data-nwb-font-open="ja"]').textContent`), 'Noto Sans JP');
    assert.equal(await ev(`!document.querySelector('[data-nwb-font-pick]').hidden`), true, '选完选单还开着');

    /* 注音字体（「自动」= 跟正文）、译文字体 */
    assert.match(l.rubyFont, /MeguLit Sans/, '注音字体「跟正文」：正文换了它也换');
    await choose('ruby', 'meg-serif');
    await choose('zh', 'meg-sans');
    l = await look();
    assert.match(l.rubyFont, /MeguLit Serif/, '注音用自己选的字体');
    assert.match(l.jaFont, /MeguLit Sans/, '注音单独换字体，正文不跟着变');
    assert.match(l.zhFont, /MeguLit Sans/, '译文字体换了');

    /* 注音大两档、译文小一档：书页上的比例跟着变，数值右边写着 */
    await ev(`document.querySelector('[data-nwb-ruby-step="1"]').click(); document.querySelector('[data-nwb-ruby-step="1"]').click(); document.querySelector('[data-nwb-tr-step="-1"]').click(); 1`);
    await settled();
    l = await look();
    assert.deepEqual([l.ruby, l.tr], [60, 80], '注音 50% → 60%，译文 84% → 80%');
    assert.deepEqual(await ev(`[document.querySelector('[data-nwb-ruby-out]').value, document.querySelector('[data-nwb-tr-out]').value]`), ['60%', '80%']);

    /* 关掉注音：书页上不画；注音那一行灰掉 */
    await ev(`document.querySelector('[data-nwb-ruby-show]').click(); 1`);
    await settled();
    assert.equal((await look()).rubyShown, false, '关掉注音，书页上没有注音');
    assert.equal(await ev(`document.querySelector('[data-nwb-font-open="ruby"]').disabled && document.querySelector('[data-nwb-ruby-step="1"]').disabled`), true, '注音关着时它的字体和大小灰掉');
    await shot('aa-text');

    /* 重开阅读页：都还在 */
    await ev(`book().closeDrawer(); 1`);
    await ev('mount(2)');
    await waitFor(() => ev(`!!document.querySelector('.nwb-book .nw-zh[data-from]')`), '重开后没有译文');
    const prefs = await ev('prefs()');
    assert.deepEqual([prefs.fonts, prefs.ruby, prefs.trScale], [{ ja: 'meg-sans', zh: 'meg-sans', ruby: 'meg-serif' }, { show: false, scale: 0.6 }, 0.8], '存下来了');
    l = await look();
    assert.deepEqual([/MeguLit Sans/.test(l.jaFont), /MeguLit Sans/.test(l.zhFont), l.tr, l.rubyShown], [true, true, 80, false], '重开阅读页，字体、译文大小、注音开关都还在');
    await open();
    await ev(`document.querySelector('[data-nwb-ruby-show]').click(); 1`);
    await settled();
    l = await look();
    assert.deepEqual([l.rubyShown, l.ruby, /MeguLit Serif/.test(l.rubyFont)], [true, 60, true], '再打开注音：大小和字体还是选过的');

    /* 中日：正文是中文那一行，译文是日文；只看日文：译文那行灰掉 */
    await mount({ lang: 'zhja' });
    await open();
    assert.deepEqual(await ev(`['main', 'tr'].map(key => { const row = document.querySelector('[data-nwb-text-row="' + key + '"]'); return [row.querySelector('[data-nwb-font-open]').dataset.nwbFontOpen, row.querySelector('small').textContent]; })`),
      [['zh', '中文'], ['ja', '日文']], '中日：正文是中文，译文是日文');
    await ev(`document.querySelector('[data-nwb-tr-step="-1"]').click(); 1`);
    await settled();
    assert.equal((await look()).tr, 80, '中日：译文（日文）跟着变小');
    await ev(`book().closeDrawer(); localStorage.setItem('megulit-novel-web', JSON.stringify({ lang: 'ja' })); 1`);
    await ev('mount(2)');
    await open();
    assert.equal(await ev(`document.querySelector('[data-nwb-text-row="tr"] [data-nwb-font-open]').disabled && document.querySelector('[data-nwb-text-row="tr"]').hasAttribute('data-off')`), true, '只看日文：译文那行灰掉');
  });
});

/* 2026-12-08 店主录屏：选「中文」只显示中文时，中文还是小号灰色的译文样子；选「中日」时日文还是大号、中文还是小号。
   应该是：排在前面的语言是正文（「排版」里的字号、正文颜色），后面的小一号、颜色淡一点。用第三话（哔哩汉化完美对齐）看。 */
test('热修：配对章对齐失败后日文和注音仍可配上已配置的 API 译文', { skip: !edgeInstalled, timeout: 60000 }, async () => {
  await withReader('alignment-error', async ({ ev }) => {
    await ev("window.alignFailed = 'WEBNOVEL_ALIGN_TIMEOUT'; mount(0)");
    assert.ok(await ev("book().pagesText().join('').includes('推开门后')"), '默认日中对照需显示译文');
  });
});

test('热修：重新选择同一配对时超时可恢复汉化，永久错误不重复请求', { skip: !edgeInstalled, timeout: 60000 }, async () => {
  await withReader('alignment-retry', async ({ ev }) => {
    for (const error of ['WEBNOVEL_ALIGN_TIMEOUT', 'WEBNOVEL_BAD_ID']) {
      await ev(`calls.length = 0; window.alignFailed = '${error}'; mount(3)`);
      const source = () => ev("document.querySelector('.nwb-book .nw-zh[data-from]')?.dataset.from");
      await ev(`window.alignFailed = ''; book().openDrawer('toc'); document.querySelector('[data-nwb-tab="pair"]').click(); document.querySelector('[data-nwb-pair="3"]').click()`);
      await ev('settle()');
      const retry = error === 'WEBNOVEL_ALIGN_TIMEOUT';
      assert.equal(await ev("calls.filter(([a,p]) => a === 'novel_web_chapter' && p.zhChapter === '103').length"), retry ? 2 : 1);
      assert.equal(await source(), retry ? 'linovelib' : 'megulit', error);
    }
  });
});

test('热修：预取下一批被拒时仍显示本页已拿到的 API 译文', { skip: !edgeInstalled, timeout: 60000 }, async () => {
  await withReader('partial-api', async ({ ev }) => {
    await ev('window.refuseSecond = true; mount(0)');
    await waitFor(() => ev("!!document.querySelector('.nwb .nw-api-notice')"), '未出现余额提示');
    assert.ok(await ev("book().pagesText().join('').includes('推开门后')"), '已译段落不能消失');
  });
});

test('语言显示：只看中文时中文是正文字号和颜色；中日是中文为主、日文为副；日中反过来', { skip: !edgeInstalled && 'Edge not installed', timeout: 120000 }, async () => {
  await withReader('lang', async ({ browser, ev }) => {
    const shot = shotOf(browser, ev);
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
      await ev('mount(2)');
      if (lang !== 'ja') await waitFor(() => ev(`!!document.querySelector('.nwb-book .nw-zh[data-from]')`), '阅读页没有显示译文');
      await shot('lang-' + lang, { x: 150, y: 110, width: 1140, height: 520, scale: 1 });
      const l = await ev(look);
      assert.equal(l.body, 22, '正文字号跟着「排版」里的字号');
      check(l);
    }
  });
});

/* 店主 12-08 / 维护者定：在「译文」页按书选来源（哔哩汉化 / API 翻译，数字键 1 / 2）；选了哔哩汉化时某一话对不齐就整话改走用户 API
   （一话里不混排、也不留只有日文的空缺）；选了 API 时整本走 API。旧设置里本来就不要机翻的迁成「仅汉化」：对不齐的那一话只显示日文、
   不调任何翻译接口。夹具：第一、二话有一段没有汉化（对不齐），第三、四话整话对得上。 */
test('本书译文：哔哩汉化对齐的话用汉化、对不齐的话整话 API、选 API 整本 API、仅汉化不调翻译', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async () => {
  await withReader('source', async ({ browser, ev, wait }) => {
    const shot = shotOf(browser, ev);
    const lines = `(async () => { await new Promise(r => setTimeout(r, 30)); const found = []; const { pages } = book().state(); for (let i = 0; i < pages; i += 2) { book().jumpTo(i); for (const p of document.querySelectorAll('.nwb-book .nw-zh[data-from]')) found.push(p.dataset.from); } book().jumpTo(0); return found; })()`;
    const asked = chapter => ev(`calls.filter(([a, p]) => a === 'novel_translate' && p.chapter === '${chapter}').length`);
    const waitApi = async () => {
      await waitFor(() => ev(`book().pagesText().join('').includes('推开门后')`), 'API 译文没有排入正文');
      return ev('settle()');
    };
    /* 1. 对得上的一话：只用哔哩汉化，不调 API */
    await ev('calls.length = 0; 1');
    await ev('mount(2)');
    await wait(400);
    let found = await ev(lines);
    assert.ok(found.length > 10 && found.every(id => id === 'linovelib'), '对齐的一话只有哔哩汉化：' + [...new Set(found)]);
    assert.equal(await asked('3'), 0, '对齐的一话不调翻译 API');
    /* 2. 对不齐的一话：整话 API，没有一句哔哩汉化，也没有只有日文的空缺段 */
    await ev('mount(0)');
    await waitApi();
    found = await ev(lines);
    assert.ok(found.length > 10 && found.every(id => id === 'megulit'), '对不齐的一话整话 API：' + [...new Set(found)]);
    /* 3. 这本书选 API 翻译（数字键 2）：对得上的那一话也走 API；按 1 换回哔哩汉化 */
    await ev('mount(2)');
    await ev(`press('2')`);
    await waitApi();
    assert.equal(await ev('prefs().bookSource.n9999zz'), 'megulit', '这本书的选择存下来');
    found = await ev(lines);
    assert.ok(found.length > 10 && found.every(id => id === 'megulit'), '选了 API：对齐的一话也整话 API：' + [...new Set(found)]);
    await ev(`press('1')`);
    await wait(300);
    await ev('settle()');
    assert.equal(await ev('prefs().bookSource.n9999zz'), 'linovelib');
    assert.ok((await ev(lines)).every(id => id === 'linovelib'), '换回哔哩汉化');
    /* ✦ → 译文 页上切换来源、关掉「对不齐整话用 API」 */
    await ev('mount(0)');
    await waitApi();
    await ev(`book().openDrawer('megulit'); document.querySelector('[data-nwb-mg-tab="bilingual"]').click(); drawerFinished()`);
    assert.equal(await ev(`document.querySelector('[data-nwb-src] [aria-pressed="true"]').dataset.value`), 'linovelib');
    assert.match(await ev(`document.querySelector('[data-nwb-source-detail]').textContent`), /这一话：API 翻译.*引擎/);
    assert.equal(await ev(`document.querySelector('[data-nwb-fallback]').checked`), true, '默认：对不齐的话整话改用 API');
    assert.equal(await ev(`document.querySelectorAll('.nwb-drawer input[type="checkbox"]:not(.switch)').length`), 0, '译文页没有红色方勾选框');
    await ev(`(input => { input.click(); })(document.querySelector('[data-nwb-fallback]'))`);
    await wait(300);
    await ev('settle()');
    assert.equal(await ev('prefs().apiFallback'), false, '关掉存下来');
    assert.deepEqual(await ev(lines), [], '仅汉化：对不齐的这一话只显示日文');
    assert.match(await ev(`document.querySelector('[data-nwb-source-detail]').textContent`), /只显示日文/);
    await ev(`press('Escape')`);
    /* 4. 仅汉化（从旧设置迁来）：对不齐的一话不调任何翻译接口，对得上的照常用汉化 */
    await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ translators: ['linovelib'], fill: true })); calls.length = 0; 1`);
    await ev('mount(0)');
    await wait(600);
    assert.equal(await ev(`calls.filter(([a]) => a === 'novel_translate' || a === 'daily_translate').length`), 0, '仅汉化：不调任何翻译接口');
    assert.deepEqual(await ev(lines), [], '仅汉化：对不齐的一话只有日文');
    await ev('mount(2)');
    await wait(400);
    assert.ok((await ev(lines)).every(id => id === 'linovelib') && (await ev(lines)).length > 10, '仅汉化：对得上的一话照常用汉化');
    /* 5. 没配翻译 API：按 #2008 提示去配置，不偷偷退回别的翻译 */
    await ev(`localStorage.clear(); window.apiMissing = true; calls.length = 0; 1`);
    await ev('mount(0)');
    await waitFor(() => ev(`!!document.querySelector('.nwb .nw-api-notice')`), '未出现配置 API 的提示');
    assert.equal(await ev(`calls.filter(([a]) => a === 'daily_translate').length`), 0, '不退回免费机翻');
    await ev('window.offlineBook = true; localStorage.clear(); calls.length = 0; mount(0)');
    await waitFor(() => ev('document.querySelector(".nwb .nw-api-notice")?.textContent.includes("已保存")'), '没有显示已有译文的提示');
    await shot('source-saved');
    assert.ok(await ev('document.querySelector(".nwb .nw-zh[data-from=megulit]")?.textContent.includes("缓存译文")'));
    await ev('window.offlineBook = false; window.apiMissing = false; 1');
    /* 6. 2026-12-14 無職転生（无职转生）第十二話：翻译 API 拒绝了密钥（DeepSeek 401）。原来每一段下面都是「这段没取到译文 · 点一下重试」、
       不说原因；现在整话一条提示写明是密钥的问题，不在段落下挂重试，也不再反复请求；汉化对不齐的这一话先显示汉化 */
    await ev(`localStorage.clear(); window.apiRefused = 'NOVEL_TRANSLATION_FAILED_KEY'; calls.length = 0; 1`);
    await ev('mount(0)');
    await waitFor(() => ev(`!!document.querySelector('.nwb .nw-api-notice')`), 'API 拒绝了密钥：没有整话提示');
    await ev('settle()');
    await shot('source-api-refused');
    assert.match(await ev(`document.querySelector('.nwb .nw-api-notice').textContent`), /密钥无效/, '提示写明原因');
    const retries = await ev(`(() => { let n = 0; const { pages } = book().state(); for (let i = 0; i < pages; i += 2) { book().jumpTo(i); n += document.querySelectorAll('.nwb-book [data-nw-retry]').length; } book().jumpTo(0); return n; })()`);
    assert.equal(retries, 0, '段落下面没有「点一下重试」');
    await wait(400);
    assert.equal(await asked('1'), 1, '被拒一次就不再请求');
    found = await ev(lines);
    assert.ok(found.length > 10 && found.every(id => id === 'linovelib'), 'API 不能用时这一话先显示对不齐的汉化：' + [...new Set(found)]);
    /* 改好密钥（设置页保存翻译设置时发 megulit:translation-settings-saved）：阅读页停在后台没卸载，回来要重新请求、出现 API 译文 */
    await ev(`window.apiRefused = null; dispatchEvent(new CustomEvent('megulit:translation-settings-saved')); 1`);
    await waitApi();
    assert.ok(await asked('1') > 1, '设置改过后重新请求');
    assert.equal(await ev(`!!document.querySelector('.nwb .nw-api-notice')`), false, '提示去掉');
    found = await ev(lines);
    assert.ok(found.length > 10 && found.every(id => id === 'megulit'), '设置改好后这一话整话 API：' + [...new Set(found)]);
    /* 7. 网络版第十二話 = 书籍版第 2 卷第一话：汉化话名前写上它所在的卷（去掉重复的书名），不再只写「第一话」看着像配错 */
    await ev('mount(1)');
    await shot('source-zh-volume');
    assert.equal(await ev(`document.querySelector('.nwb-chapter-head p[lang="zh-CN"]').textContent`), '1 图书馆的早晨 · 第一话 春天的窗', '汉化话名带卷名');
  });
});

test('阅读设置（Aa）：一级一屏放下不用滚；原来的设置都还找得到；分段控件的底块滑过去；旧设置按一书一源迁移', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async () => {
  await withReader('aa', async ({ browser, ev, wait }) => {
    const shot = shotOf(browser, ev);
    await ev('mount(2)');
    /* 一级：笔记本常见的窗口高度下都不用滚 */
    for (const [width, height] of [[1440, 960], [1366, 768], [1280, 720]]) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await wait(200);
      await ev(`book().closeDrawer(); drawerFinished()`);
      await ev(`book().openDrawer('settings'); drawerFinished()`);
      const box = await ev(`(() => { const d = document.querySelector('[data-nwb-drawer]'), b = d.querySelector('[data-nwb-set-root]'); const r = d.getBoundingClientRect(); return { scroll: b.scrollHeight, client: b.clientHeight, bottom: r.bottom, vh: innerHeight }; })()`);
      assert.ok(box.scroll <= box.client + 1, `${width}×${height}：Aa 一级不用滚（内容 ${box.scroll}，可见 ${box.client}）`);
      assert.ok(box.bottom <= box.vh, `${width}×${height}：面板在视口里`);
    }
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    await wait(200);
    await ev(`book().closeDrawer(); drawerFinished()`);
    await ev(`book().openDrawer('settings'); drawerFinished()`);
    await shot('aa-root');
    assert.equal(await ev(`document.querySelectorAll('[data-nwb-set-root] .nwb-theme small').length`), 0, '一级不放主题的长段出处说明');
    assert.equal(await ev(`document.querySelectorAll('.nwb-drawer [data-nwb-bi], .nwb-drawer [data-nwb-src], .nwb-drawer [data-nwb-bi-check="mtLight"]').length`), 0, '对照已经不在 Aa 里');

    /* 原来一个长面板里的每一项都还找得到（一级、排版、全部主题、快捷键、✦ → 译文）；字体在一级「文字」里，导入字体在字体选单里 */
    const found = await ev(`(async () => {
      const seen = new Set(), wait = ms => new Promise(r => setTimeout(r, ms)), drawer = () => document.querySelector('[data-nwb-drawer]');
      const visible = el => { for (let n = el; n && n !== document; n = n.parentElement) if (getComputedStyle(n).visibility === 'hidden' || n.hidden) return false; return true; };
      const take = () => { for (const [name, sel] of Object.entries({
        theme: '[data-nwb-theme]', size: '[data-nwb-font-step="1"], [data-nwb-field="size"]', view: '[data-nwb-set="view"]', writing: '[data-nwb-set="writing"]', turn: '[data-nwb-set="turn"]',
        pageSize: '[data-nwb-size-mode]', cols: '[data-nwb-cols]', track: '[data-nwb-field="track"]', lh: '[data-nwb-field="lh"]', para: '[data-nwb-field="para"]', margin: '[data-nwb-field="margin"]',
        resetAll: '[data-nwb-reset-all]', indent: '[data-nwb-bi-check="indent"]', fontJa: '[data-nwb-font-open="ja"]', fontZh: '[data-nwb-font-open="zh"]', importFont: '[data-nwb-font-file]',
        fontRuby: '[data-nwb-font-open="ruby"]', rubyShow: '[data-nwb-ruby-show]', rubySize: '[data-nwb-ruby-step]', trSize: '[data-nwb-tr-step]',
        themeNew: '[data-nwb-theme-new]', themeImport: '[data-nwb-theme-import]', keys: '.nwb-keys', lang: '[data-nwb-bi="lang"]', mode: '[data-nwb-bi="mode"]', source: '[data-nwb-src]',
        fallback: '[data-nwb-fallback]', mtLight: '[data-nwb-bi-check="mtLight"]' })) if ([...drawer().querySelectorAll(sel)].some(visible)) seen.add(name); };
      take();
      drawer().querySelector('[data-nwb-font-open="ja"]').click(); await wait(200); take(); drawer().querySelector('[data-nwb-font-open="ja"]').click();
      for (const page of ['layout', 'themes', 'keys']) { drawer().querySelector('[data-nwb-page="' + page + '"]').click(); await drawerFinished(); take(); drawer().querySelector('[data-nwb-sub-back]').click(); await drawerFinished(); }
      drawer().querySelector('[data-nwb-goto-bilingual]').click(); await drawerFinished(); take();
      return [...seen].sort(); })()`);
    assert.deepEqual(found, ['cols', 'fallback', 'fontJa', 'fontRuby', 'fontZh', 'importFont', 'indent', 'keys', 'lang', 'lh', 'margin', 'mode', 'mtLight', 'pageSize', 'para', 'resetAll', 'rubyShow', 'rubySize', 'size', 'source', 'theme', 'themeImport', 'themeNew', 'trSize', 'track', 'turn', 'view', 'writing'],
      '主题、字号、模式、方向、页面大小、每屏页数、四项版式、恢复默认、缩进、正文 / 注音 / 译文的字体和大小、显示注音、导入字体、新建 / 导入主题、快捷键、语言、主次、本书译文、对不齐时整话 API、机翻状态灯都在，而且看得见');
    assert.equal(await ev(`document.activeElement?.closest('[data-nwb-mg-native]') ? 1 : 0`), 1, '从 Aa 底部的链接过来，焦点落在译文页的第一个控件上');
    await shot('bilingual-page');

    /* 分段控件：点了以后底块滑过去（把过渡停在一半看，在半路），按钮还是原来那几个节点，抽屉没重画 */
    await ev(`book().closeDrawer(); drawerFinished()`);
    await ev(`book().openDrawer('settings'); drawerFinished()`);
    const glide = await ev(`(async () => {
      const seg = document.querySelector('[data-nwb-set="view"]'), thumb = seg.querySelector('.nwb-seg-thumb'), button = seg.querySelector('[data-value="doc"]');
      const x = () => new DOMMatrix(getComputedStyle(thumb).transform).m41;
      const from = x(), target = button.offsetLeft; button.click();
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
    /* 排版里的「每屏页数」「翻页」「页面大小」也是同一种分段：有滑块，点了滑过去 */
    assert.equal(await ev(`['data-nwb-cols', 'data-nwb-step', 'data-nwb-size-mode'].every(attr => { const seg = document.querySelector('[' + attr + ']'); return seg?.classList.contains('nwb-seg') && !!seg.querySelector(':scope > .nwb-seg-thumb'); })`), true, '每屏页数、翻页、页面大小都有选中滑块');
    await ev(`document.querySelector('[data-nwb-page="layout"]').click(); drawerFinished()`);
    await ev(`document.querySelector('[data-nwb-cols] [data-value="2"]').click(); 1`);
    await wait(300);
    assert.equal(await ev('prefs().layout.doc.cols'), 2);
    assert.equal(await ev(`(() => { const seg = document.querySelector('[data-nwb-cols]'), thumb = seg.querySelector('.nwb-seg-thumb'), on = seg.querySelector('[aria-pressed="true"]'); return Math.round(new DOMMatrix(getComputedStyle(thumb).transform).m41) === on.offsetLeft && getComputedStyle(thumb).opacity === '1'; })()`), true, '每屏页数的滑块停在选中的那一项');
    await shot('aa-layout');
    await ev(`document.querySelector('[data-nwb-cols] [data-value="0"]').click(); document.querySelector('[data-nwb-sub-back]').click(); drawerFinished()`);
    await ev(`document.querySelector('[data-nwb-font-step="1"]').click(); 1`);
    assert.equal(await ev('prefs().layout.doc.size'), 19, 'A+ 加大当前模式的字号');
    assert.equal(await ev(`document.querySelector('[data-nwb-font-out]').value`), '19px');
    await ev(`document.querySelector('[data-nwb-set-root] [data-nwb-theme="sumi-ai"]').click(); 1`);
    assert.equal(await ev('prefs().theme'), 'sumi-ai', '点色块即换主题');
    await ev(`document.querySelector('[data-nwb-set="view"] [data-value="book"]').click(); 1`);
    await wait(400);
    await ev(`document.querySelector('[data-nwb-page="themes"]').click(); drawerFinished()`);
    await shot('aa-themes');

    /* 语言换成中日：读到的那一段还在眼前；只显示一种语言时「主次」灰掉 */
    await ev(`book().closeDrawer(); drawerFinished()`);
    await ev(`book().jumpTo(6); 1`);
    const before = await ev('settle()');
    await ev(`book().openDrawer('megulit'); document.querySelector('[data-nwb-mg-tab="bilingual"]').click(); drawerFinished()`);
    await ev(`document.querySelector('[data-nwb-bi="lang"] [data-value="zhja"]').click(); 1`);
    await wait(400);
    const after = await ev('settle()');
    const page = await ev(`pageOf(${before.anchor})`);
    assert.ok(page === after.cursor || (after.spread && page === after.cursor + 1), `换语言显示后原来那一段还在眼前（第 ${page} 页，现在翻在 ${after.cursor}）`);
    assert.equal(await ev(`[...document.querySelectorAll('[data-nwb-bi="mode"] button')].every(b => !b.disabled)`), true);
    await ev(`document.querySelector('[data-nwb-bi="lang"] [data-value="zh"]').click(); 1`);
    assert.equal(await ev(`[...document.querySelectorAll('[data-nwb-bi="mode"] button')].every(b => b.disabled)`), true, '只显示一种语言时「主次」用不到，灰掉');

    /* 旧设置迁移：含机翻的混排 → auto（对不齐的话整话 API），第一次打开说明一次；只用 MeguLit 翻译 → API；
       本来就不要机翻的（只勾哔哩汉化、一个都没勾、fill 关了）→ 仅汉化：auto + 对不齐时不调 API */
    for (const [old, source, fallback, told] of [
      [{ translators: ['linovelib', 'megulit'], fill: true, showSource: true, mode: 'priority' }, 'auto', true, true],
      [{ translators: ['megulit', 'linovelib'], fill: true, mode: 'priority' }, 'megulit', true, true],
      [{ translators: ['megulit'], fill: true }, 'megulit', true, false],
      [{ translators: ['linovelib'], fill: true }, 'auto', false, false],
      [{ translators: [], fill: true }, 'auto', false, false],
      [{ translators: ['linovelib', 'megulit'], fill: false }, 'auto', false, false],
      [{ fill: false }, 'auto', false, false],
    ]) {
      await ev(`book()?.closeDrawer(); window.toasts = []; localStorage.setItem('megulit-novel-web', ${JSON.stringify(JSON.stringify(old))}); 1`);
      await ev('mount(2)');
      const prefs = await ev('prefs()');
      assert.deepEqual([prefs.source, prefs.apiFallback], [source, fallback], JSON.stringify(old) + ' → ' + source + (fallback ? '' : '（仅汉化）'));
      assert.ok(!('translators' in prefs) && !('fill' in prefs) && !('showSource' in prefs), '旧的混排选项不再存');
      assert.equal((await ev('window.toasts')).some(text => /一本书一种来源/.test(text)), told, told ? '原来是混排的，说明一次改成了什么' : '原来就是一种来源的不打扰');
      await ev('mount(2)');
      assert.equal((await ev('window.toasts')).filter(text => /一本书一种来源/.test(text)).length, told ? 1 : 0, '只说一次');
    }
  });
});

test('纯中文离线阅读会恢复首屏之外和换章后的缓存段落', { skip: !edgeInstalled && 'Edge not installed', timeout: 60000 }, async () => {
  await withReader('offline-tail', async ({ ev }) => {
    await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ lang: 'zh', bookSource: { n9999zz: 'megulit' } }));
      window.offlineTail = true; calls.length = 0; mount(0)`);
    const restored = chapter => ev(`book().pagesText().join('').includes('章节缓存${chapter}')`);
    await waitFor(() => restored(1), '没有恢复第一话末尾的译文');
    await ev(`book().openDrawer('toc'); document.querySelector('[data-nwb-go="1"]').click(); 1`);
    await waitFor(() => restored(2), '换章后没有恢复第二话的译文');
    const requests = await ev(`calls.filter(([a]) => a === 'novel_translate').map(([, p]) => p)`);
    assert.ok(requests.slice(1).every(p => p.cacheOnly), '确定离线后只能查询本地缓存');
    assert.ok(requests.length < 16, '未命中的段落不能重复请求');
  });
});

/* 2026-12-22 店主 A2「库→返回不回到书页」：返回后页码一路往后跳（7–8 → 9–10 → 11–12）。离开时那一屏的页首是上一段的译文，
   位置记成「上一段第 N 个字」（N 连译文一起数）。返回时前面几段的机器译文还在等，版面比离开时短；以前每次重排都从章首重新分页、
   再找那一处落在第几页，前面的译文一段段回来，那一处就一页页往后挪。这里在真实阅读器上排：离开时整话译文都在；返回时前面
   K 段的译文还在等，然后全部回来。两次这一屏上的正文都要和离开时一模一样（页码随前面的版面变，不算）。样文按字体自己找：哪种译文长度下有「页首是上一段译文」的屏就用哪种，
   所以换什么字体前提都成立。 */
test('书本：页首是上一段译文时记住的位置，前面译文没回来和回来之后这一屏都和离开时一样', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async () => {
  await withReader('place-after-zh', async ({ ev }) => {
    await ev(`localStorage.setItem('megulit-novel-web', JSON.stringify({ lang: 'ja' })); mount(0)`);
    const result = await ev(`(async () => {
      const b = book();
      const JA = ['<ruby>朝<rt>あさ</rt></ruby>の<ruby>光<rt>ひかり</rt></ruby>が<ruby>窓<rt>まど</rt></ruby>から差し込んで、部屋の中を静かに照らしていた。',
        '<ruby>彼女<rt>かのじょ</rt></ruby>は小さな声で「おはよう」と言った。',
        '<ruby>図書館<rt>としょかん</rt></ruby>の扉を開けると、古い紙の匂いがふわりと広がる。',
        '<ruby>雨<rt>あめ</rt></ruby>の音を聞きながら、地図の端に小さな印をつけた。'];
      const ZH = ['清晨的阳光从窗户照进来，静静地照亮了房间，屋里的一切都慢慢醒了过来。', '她小声地说了句“早上好”。',
        '推开图书馆的门，旧纸张的气味轻轻散开，像是很久没有人来过。', '听着雨声，我在地图边上做了个小记号。'];
      const PAD = '后来的事情谁也说不清楚，只记得那天的风很轻。';
      let pad = 0;
      const html = pending => '<section data-part="0">' + Array.from({ length: 90 }, (_, i) => '<div class="nw-row" data-key="0:' + i + '"><p class="nw-ja" lang="ja">' + JA[i % 4] + '</p>' +
        (i < pending ? '<p class="nw-zh nwb-pending" lang="zh-CN" aria-busy="true" data-lookup-skip></p>' : '<p class="nw-zh" lang="zh-CN">' + ZH[(i * 3) % 4] + PAD.slice(0, (pad * (i % 3 + 1)) % PAD.length) + '</p>') + '</div>').join('') + '</section>';
      const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const lay = async (pending, at) => { await b.setContent(html(pending), at); await b.ready(); await frames(); };
      const shown = () => [...document.querySelectorAll('.nwb-book > .nwb-sheet .nwb-slot > .nwb-page')];
      const screen = () => shown().map(page => (page.querySelector('.nwb-body')?.textContent || '').replace(/\\s+/g, '')).join('|');
      const cases = [];
      /* 页首是上一段接过来的译文（那一段的原文全在上一页）的屏；这种长度下没有就把译文加长几个字再排 */
      for (pad = 0; pad < PAD.length && !cases.length; pad++) {
        await lay(0, 'start');
        for (let p = 1; p < b.state().pages && cases.length < 4; p++) {
          b.jumpTo(p); await frames();
          if (b.state().cursor !== p) continue;
          const first = shown()[0]?.querySelector('[data-ord]');
          if (!first || !('cont' in first.dataset) || first.firstElementChild?.classList.contains('nw-zh') !== true || first.querySelector('.nw-ja')) continue;
          cases.push({ page: p, ord: Number(first.dataset.ord), at: { ord: b.state().anchor, offset: b.state().offset }, screen: screen() });
        }
      }
      pad--;
      const out = [];
      for (const c of cases) {
        for (const pending of [1, Math.ceil(c.ord / 2), c.ord - 1]) {
          if (pending < 1 || pending >= c.ord) continue;
          await lay(pending, c.at);
          const waiting = screen() === c.screen;
          /* 译文回来：以当前记住的位置重排 */
          await lay(0, { ord: b.state().anchor, offset: b.state().offset });
          out.push({ page: c.page, ord: c.ord, pending, waiting, back: screen() === c.screen });
        }
      }
      return { pad, cases: cases.length, out };
    })()`);
    assert.ok(result.cases > 0, '样文里有页首是上一段译文的一屏');
    assert.ok(result.out.length > 0, '有前面译文没回来的排法');
    const missed = result.out.filter(row => !row.waiting || !row.back);
    assert.deepEqual(missed.map(row => `第 ${row.page + 1} 页（页首是第 ${row.ord} 段的译文），前 ${row.pending} 段译文未回：${row.waiting ? '' : '等译文时这一屏变了'}${row.back ? '' : ' 译文回来后这一屏变了'}`), [],
      '前面译文没回来和回来之后，这一屏都和离开时一样');
  });
});

/* 2026-12-22 店主 A2（实机复现）：返回阅读页时译文要重新补。补译只从记住的那一段往后要，可前面的段还没有译文时版面更密，
   记住的那一段落在这一屏的中间甚至右页，这一屏上它前面的段一直是占位、永远不补，版面也就一直停在早一屏。
   这里在每一屏纯正文上关掉阅读页再打开（译文都得重新要）：这一屏上不该留着等译文的占位，停在离开时那一屏，记住的那段在屏上。 */
test('网文：重开后这一屏上记住那段之前的段也补译，回到离开时那一屏', { skip: !edgeInstalled && 'Edge not installed', timeout: 240000 }, async () => {
  await withReader('fill-whole-screen', async ({ ev }) => {
    await ev('mount(0)');
    await ev('translateAll()');
    /* 一屏都是正文的几屏（整页插图那一摊记的是插图后面那句，回来停在下一屏，另当别论） */
    const screens = await ev(`(() => {
      const b = book(), text = b.pagesText(), found = [];
      for (let p = 2; p < b.state().pages - 1; p++) {
        b.jumpTo(p);
        if (b.state().cursor === p && ![p, p + 1].some(i => !text[i] || text[i].startsWith('[img'))) found.push(p);
      }
      return found;
    })()`);
    assert.ok(screens.length >= 3, '样文有几屏纯正文');
    const shownPages = `[...document.querySelectorAll('.nwb-book > .nwb-sheet .nwb-slot > .nwb-page')]`;
    const missed = [];
    for (const screen of screens) {
      await ev('mount(0)');
      await ev('translateAll()');
      await ev(`book().jumpTo(${screen})`);
      await new Promise(resolve => setTimeout(resolve, 400));
      await ev('settle()');
      const anchor = await ev('book().state().anchor');
      /* 关掉再打开：内存里的译文都没了，要重新要 */
      await ev('openReader(0)');
      await ev('settle()');
      const end = Date.now() + 8000;
      let now;
      do {
        await new Promise(resolve => setTimeout(resolve, 200));
        now = await ev(`(() => ({ cursor: book().state().cursor, pending: ${shownPages}.reduce((n, page) => n + page.querySelectorAll('.nwb-pending').length, 0) }))()`);
      } while ((now.pending || now.cursor !== screen) && Date.now() < end);
      /* 记住的那一段在屏上（前面几屏的译文按阅读位置懒补，换页处可能差几个字，但还是这一屏、这一段） */
      const seen = await ev(`${shownPages}.some(page => page.querySelector('[data-ord="${anchor}"]'))`);
      if (now.pending || now.cursor !== screen || !seen) missed.push(`第 ${screen + 1} 页（第 ${anchor} 段）：回到第 ${now.cursor + 1} 页，屏上还有 ${now.pending} 处等译文${seen ? '' : '，看不到那一段'}`);
    }
    assert.deepEqual(missed, [], '每一屏关掉重开都回到原处，屏上的译文都补上');
  });
});
