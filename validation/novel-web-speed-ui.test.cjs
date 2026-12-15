// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 店主：书架里的网文点一话「整页空白，中间只有『正在读取本话…』，等很久」；补充截图里正文和插图都出来了，
   屏幕中央的「正在读取本话…」还挂着盖在书页上。原因是阅读页等带中文版的完整一话（哔哩轻小说同站 3 秒一页）、
   插图、分词全部回来才排版，后补中文版时又把这个提示重新打开。
   这里在无头 Edge 里跑真实的 novel-web.js + novel-web-book.js（书源换成替身，带中文版的请求一直不回）：
   书架上读过的书点开直接进那一话、原文在 1 秒内排出来、提示撤掉；中文版回来后原地补上、提示不再出现；
   读当前话时预取了前后话，翻到下一话不再等请求。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture } = require('./helpers/novel-reader-test.cjs');

const web = path.join(__dirname, '..', 'web');
const edgeInstalled = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe']
  .some(file => file && fs.existsSync(file));

/* 阅读器的样式表先放好（novel-web-book.js 第一次打开时才插，要是比第一次排版晚到，先排的那一版页宽不对，量高度会不准） */
const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/controls-b-tokens.css"><link rel="stylesheet" href="/daily.css"><link rel="stylesheet" href="/novel-web-book.css" data-novel-web-book><script src="/reader/modules/color-picker.js"></script>
<style>body{margin:0;background:#120d0f;color:#eee}body [hidden]{display:none!important}</style><div id="host"></div><script type="module" src="/test.mjs"></script>`;

const js = String.raw`
import { mountWebNovel } from '/novel-web.js';
import { useLookupHost } from '/lookup-host.js';
useLookupHost({ setContext() {}, setArea() {}, capsule() {}, solid: () => false, menuOpen: () => false, closeMenu() {}, openMenu() {}, warm() {}, controls() {}, close() {},
  isOpen: () => false, onClosed() {}, word: async request => ({ start: request.position, end: request.position + 1 }), range() {} });
window.calls = [];
const titles = ['プロローグ', '第一話　春の窓', '第二話　古い地図', '第三話　雨の日'];
const ja = { source: 'syosetu', id: 'n9999zz', title: '窓辺の図書館', author: '作者', chapters: titles.map((title, i) => ({ id: String(i + 1), title, volume: '' })) };
const zh = { id: '77', title: '窗边的图书馆', chapters: titles.map((title, i) => ({ id: String(100 + i), title: '第' + i + '话', volume: '' })) };
const chapters = titles.map((_, i) => ({ zh: i, sure: true, score: 1 }));
/* 书架上读过的书：作品页的「马上能给」是上一次的结果（cached），完整刷新一直不回；没读过的（pairing）只有目录 */
window.mode = 'cached';
let releaseZh;
window.zhGate = new Promise(resolve => { releaseZh = resolve; });
window.releaseZh = () => releaseZh();
/* 分词：一话四五百段要 3～4 秒，这里一直等到测试放行 */
let releaseTokens;
window.tokenGate = new Promise(resolve => { releaseTokens = resolve; });
window.releaseTokens = () => releaseTokens();
const never = new Promise(() => {});
const tokens = text => text.split(/(\p{Script=Han}+)/u).filter(Boolean).map(s => ({ s, b: s, r: /\p{Script=Han}/u.test(s) ? 'よみ' : '' }));
window.rowCount = 24;
/* 重新拦住分词和中文版 */
window.regate = () => {
  window.zhGate = new Promise(resolve => { releaseZh = resolve; });
  window.tokenGate = new Promise(resolve => { releaseTokens = resolve; });
  return 1;
};
/* 拖住字体：阅读器排版要等 document.fonts.ready，这期间翻页 */
window.holdFonts = n => { const face = new FontFace('Slow' + n, 'url(/slow-font?' + n + ')'); document.fonts.add(face); face.load().catch(() => {}); return 1; };
window.releaseFonts = () => fetch('/release-font').then(() => 1);
window.press = key => { window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); return 1; };
/* 书页上现在这几页里的原文段落 */
window.visibleTexts = () => [...document.querySelectorAll('.nwb-book > .nwb-sheet:not(.nwb-sheet-leaving) .nw-row[data-key]')].map(row => {
  const [part, i] = row.dataset.key.split(':').map(Number);
  return window.nv._state().reading.parts.find(entry => entry.index === part)?.result.align.rows[i]?.ja?.text || '';
}).filter(Boolean);
const rows = (chapter, withZh, plain) => Array.from({ length: window.rowCount }, (_, i) => {
  const text = '第' + chapter + '話の' + i + '段目。窓の外では風が木の枝を揺らしている。';
  return { t: 'p', ja: plain ? { text } : { text, tokens: tokens(text) },
    zh: withZh ? ['第' + chapter + '话第' + i + '段。窗外风吹树枝。'] : [], state: withZh ? 'ok' : 'missing', conf: withZh ? 0.9 : 0 };
});
const api = async (action, args) => {
  window.calls.push([action, args]);
  if (action === 'novel_web_work') {
    if (args.pair === false) return window.mode === 'cached' ? { ja, zh, chapters, candidates: [], manual: false, cached: true, refresh: true, shelfId: 'novel-1' }
      : { ja, zh: null, chapters: [], candidates: [], manual: false, pairing: true, shelfId: 'novel-1' };
    return never;
  }
  if (action === 'novel_web_chapter') {
    if (args.only === 'ja') {
      const plain = args.tokens === false;
      if (!plain) await window.tokenGate;
      return { only: 'ja', ...(plain ? { plain: true } : {}), ja: { url: 'https://example.invalid/ja' }, zh: null, volumePictures: [],
        align: { rows: rows(args.chapter, false, plain), stats: { ja: window.rowCount, zh: 0, ok: 0, weak: 0, missing: window.rowCount, extra: 0, merged: 0, truncated: 0 } } };
    }
    /* 带中文版的完整一话：哔哩轻小说同站 3 秒一页，这里一直等到测试放行 */
    await window.zhGate;
    return { ja: { url: 'https://example.invalid/ja' }, zh: { complete: true, url: 'https://example.invalid/zh' }, volumePictures: [],
      align: { rows: rows(args.chapter, true), stats: { ja: window.rowCount, zh: window.rowCount, ok: window.rowCount, weak: 0, missing: 0, extra: 0, merged: 0, truncated: 0 } } };
  }
  if (action === 'daily_translate') return never;
  return {};
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
window.open = chapter => {
  window.nv?.destroy();
  document.getElementById('host').replaceChildren();
  window.calls.length = 0;
  window.nv = mountWebNovel(document.getElementById('host'), { api, locale: 'zh', esc, toast: () => {}, source: 'syosetu', plainCover: () => '' });
  window.started = performance.now();
  window.nv.openWork('n9999zz', { chapter });
  return 1;
};
/* 原文排出来、提示撤掉的那一刻（毫秒，从点开算起） */
window.shownAt = async (limit = 3000) => {
  while (performance.now() - window.started < limit) {
    const text = document.querySelector('.nwb .nw-ja');
    const status = document.querySelector('[data-nwb-status]');
    if (text && status?.hidden) return Math.round(performance.now() - window.started);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  return -1;
};
window.statusShown = () => { const status = document.querySelector('[data-nwb-status]'); return Boolean(status && !status.hidden); };
/* 逐帧记录书页：每一帧有几张纸、正在淡出的那张多不透明、留下的那张上有没有正文 */
window.recordSheets = () => {
  window.sheetFrames = [];
  const started = performance.now();
  const tick = () => {
    const sheets = [...document.querySelectorAll('.nwb-book > .nwb-sheet')];
    const leaving = sheets.find(sheet => sheet.classList.contains('nwb-sheet-leaving'));
    const staying = sheets.find(sheet => !sheet.classList.contains('nwb-sheet-leaving'));
    window.sheetFrames.push({ t: Math.round(performance.now() - started), sheets: sheets.length,
      leaving: leaving ? Number(getComputedStyle(leaving).opacity) : null, rows: staying ? staying.querySelectorAll('.nw-row').length : 0,
      zh: staying ? staying.querySelectorAll('.nw-zh').length : 0 });
    if (performance.now() - started < 1200) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return 1;
};
window.chapterCalls = () => window.calls.filter(([action]) => action === 'novel_web_chapter').map(([, args]) => args);
window.done = true;
`;

/* 拖住的字体请求：/release-font 时一起回 404（字体加载失败，document.fonts.ready 照常结束） */
const heldFonts = [];
/* 内置网页字体晚到：/slow-fonts?on=1 以后 /fonts/ 下的字体文件 400 ms 后才回 */
let slowFonts = false;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/slow-font') { heldFonts.push(res); return; }
  if (url.pathname === '/slow-fonts') { slowFonts = url.searchParams.get('on') === '1'; res.writeHead(204).end(); return; }
  if (url.pathname.startsWith('/fonts/') && slowFonts && !req.late) { req.late = true; setTimeout(() => server.emit('request', req, res), 400); return; }
  if (url.pathname === '/release-font') { for (const held of heldFonts.splice(0)) held.writeHead(404).end(); res.writeHead(204).end(); return; }
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html); return; }
  if (url.pathname === '/test.mjs') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(js); return; }
  const file = path.join(web, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

test('书架网文：点开即读原文，「正在读取本话」随原文撤掉；中文版后补不再挡书页；前后话已预取', { skip: !edgeInstalled && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-speed-'));
  let browser;
  t.after(async () => {
    server.close();
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  await listenWeb(server);
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 860, deviceScaleFactor: 1, mobile: false });
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  /* 2026-12-15 (CI #2307)：页面的模块在忙的 runner 上加载得慢时，原来的有限次轮询直接放行，接着调用还没定义的 mount。
     模块（内联的也一样）在 DOMContentLoaded 之前跑完：等它和模块本身，不靠猜时长 */
  await openReaderFixture(browser, `http://127.0.0.1:${server.address().port}/`, '/test.mjs');
  const ev = expression => browser.evaluate(expression);
  assert.equal(await ev('window.done === true'), true, '测试页的模块没有跑完');
  await ev('localStorage.clear(); 1');
  await browser.send('DOM.enable');
  await browser.send('CSS.enable');
  /* Chrome 实际用来画这一段的字体（CDP） */
  const usedFonts = async selector => {
    const { root } = await browser.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await browser.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    return nodeId ? (await browser.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map(font => font.familyName) : [];
  };

  /* 本机没有前面的字体、落到内置网页字体（MeguLit Serif）时，字体到了才分页：第一次排出来就是最终的字形，不先按回退字体排、字体到了再一换
     （CI 机器没有 Yu Mincho：原来先按 Yu Gothic 排，后来换成 Noto Serif JP，补注音时第一段高度变了）。这一段放在最前面，网页字体还没载过 */
  await ev(`fetch('/slow-fonts?on=1').then(() => { document.head.insertAdjacentHTML('beforeend', '<style id="web-font-only">.nwb{--nwb-font-ja:"NoSuchFont","MeguLit Serif","MS Gothic" !important}</style>'); return 1; })`);
  await ev('open(1)');
  const fontShown = await ev('shownAt(3000)');
  assert.ok(fontShown >= 0, '原文出来了');
  const firstFonts = await usedFonts('.nwb-book > .nwb-sheet:not(.nwb-sheet-leaving) .nwb-page .nw-row[data-key] .nw-ja');
  t.diagnostic(`网页字体晚到 400 ms：原文 ${fontShown} ms 出来，用的字体 ${firstFonts.join(' / ')}`);
  assert.ok(firstFonts.length && firstFonts.every(name => /Noto Serif JP/.test(name)), `第一次排出来就用内置字体（${firstFonts.join(' / ')}），不是回退字体`);
  await ev(`fetch('/slow-fonts?on=0').then(() => { document.getElementById('web-font-only').remove(); return 1; })`);

  /* 书架上读到第二话的书：作品页刷新、带中文版的这一话都还没回来 */
  await ev('open(1)');
  const shown = await ev('shownAt()');
  t.diagnostic(`读过的书：原文排出来 ${shown} ms`);
  assert.ok(shown >= 0 && shown < 1000, `原文 1 秒内排出来、提示撤掉（${shown} ms）`);
  assert.equal(await ev(`document.querySelector('[data-nw-title]').textContent`), '第一話　春の窓', '直接进书架记的那一话');
  assert.deepEqual((await ev('chapterCalls()')).filter(call => call.chapter === '2')[0], { id: 'n9999zz', chapter: '2', only: 'ja', tokens: false }, '先只要原文，不等分词');
  assert.equal(await ev(`document.querySelectorAll('.nwb .nw-ja .rd-t').length`), 0, '分词还没回来');
  /* 预取：下一话分好词的原文和中文版、上一话的原文 */
  const calls = await ev('chapterCalls()');
  assert.ok(calls.some(call => call.chapter === '3' && call.only === 'ja' && call.tokens === undefined), '预取了下一话（分好词的）原文');
  assert.ok(calls.some(call => call.chapter === '1' && call.only === 'ja'), '预取了上一话原文');
  assert.ok(calls.some(call => call.chapter === '3' && call.zh === '77'), '预取了下一话的中文版');
  /* 分词回来：原地换上（可点读的词），提示不出现；汉字先留好了注音的行高，补上注音各段不变高、不重新分页
     （量排版高度 offsetHeight：书页翻页动画里有缩放，屏幕上的大小不算） */
  const heights = () => ev(`[...document.querySelectorAll('.nwb-book > .nwb-sheet:not(.nwb-sheet-leaving) .nwb-page .nw-row[data-key]')].map(row => row.dataset.key + ':' + row.offsetHeight)`);
  await ev('nv._book().ready().then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))');
  /* 排好以后窗口没变，书页不再按同样的尺寸整页重排（原来舞台的 ResizeObserver 一 observe 就报一次尺寸，140 ms 后整页重画，
     换掉了书页上的节点：CI 上下面量字体时 CDP 报 Could not find node with given id） */
  await ev(`document.querySelector('.nwb-book > .nwb-sheet:not(.nwb-sheet-leaving)').dataset.probe = 'laid'; 1`);
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.equal(await ev(`document.querySelector('.nwb-book > .nwb-sheet:not(.nwb-sheet-leaving)')?.dataset.probe || ''`), 'laid', '排好后窗口没变，书页没有再整页重排');
  /* 高度对不上时写清楚是哪一段、哪一行、用的是哪些字体（CI 机器上的字体和本机不同） */
  const detail = async () => {
    const lines = await ev(`[...document.querySelectorAll('.nwb-book > .nwb-sheet:not(.nwb-sheet-leaving) .nwb-page .nw-row[data-key]')].slice(0, 3).map(row => {
      const range = document.createRange(); range.selectNodeContents(row.querySelector('.nw-ja'));
      const box = row.getBoundingClientRect(), extent = new Map();
      for (const r of range.getClientRects()) { const top = Math.round(r.top - box.top); extent.set(top, Math.max(extent.get(top) || 0, Math.round(r.height))); }
      return row.dataset.key + ' h=' + row.offsetHeight + ' lines=' + [...extent].map(([top, h]) => top + '+' + h).join(',');
    }).join(' | ') + ' | fonts=' + [...document.fonts].map(face => face.family + ':' + face.status).join(',') + ' | family=' + getComputedStyle(document.querySelector('.nwb-book .nw-ja')).fontFamily`);
    const { root } = await browser.send('DOM.getDocument', { depth: 0 });
    const used = [];
    for (const key of ['1:0', '1:1']) {
      const { nodeId } = await browser.send('DOM.querySelector', { nodeId: root.nodeId, selector: `.nwb-book > .nwb-sheet:not(.nwb-sheet-leaving) .nwb-page .nw-row[data-key="${key}"] .nw-ja` });
      const { fonts } = nodeId ? await browser.send('CSS.getPlatformFontsForNode', { nodeId }) : { fonts: [] };
      used.push(key + ':' + fonts.map(font => font.familyName + '×' + font.glyphCount).join('/'));
    }
    return lines + ' | used=' + used.join(' ');
  };
  const plainHeights = await heights();
  const plainDetail = await detail();
  t.diagnostic('补注音前的排版：' + plainDetail);
  await ev('releaseTokens(); 1');
  for (let i = 0; i < 100 && !(await ev(`document.querySelectorAll('.nwb .nw-ja .rd-t').length > 0`)); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(await ev(`document.querySelectorAll('.nwb .nw-ja .rd-t').length > 0`), '注音、点读的词后补上了');
  await ev('nv._book().ready().then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))');
  assert.deepEqual(await heights(), plainHeights, `补上注音前后，书页上各段高度一样（不跳）
补之前：${plainDetail}
补之后：${await detail()}`);
  assert.equal(await ev(`document.querySelector('[data-nw-title]').textContent`), '第一話　春の窓');

  /* 中文版还在路上：提示一直不出现（店主截图里盖在书页中间的那个） */
  for (let i = 0; i < 10; i++) {
    assert.equal(await ev('statusShown()'), false, '等中文版时书页上没有「正在读取本话」');
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  assert.equal(await ev(`document.querySelectorAll('.nwb .nw-zh').length`), 0);
  /* 中文版回来：原地补上，提示也不出现；换上时旧的一版叠在上面约 180 ms 淡出，不一帧硬换（逐帧看） */
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await ev('recordSheets(); releaseZh(); 1');
  for (let i = 0; i < 100 && !(await ev(`document.querySelectorAll('.nwb .nw-zh').length > 0`)); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(await ev(`document.querySelector('.nwb .nw-zh')?.textContent.includes('第2话第')`), '中文版补上了');
  assert.equal(await ev('statusShown()'), false, '补中文版时不再打开提示');
  await new Promise(resolve => setTimeout(resolve, 1300));
  const frames = await ev('window.sheetFrames');
  const fading = frames.filter(frame => frame.leaving !== null);
  t.diagnostic(`补中文淡入：${fading.length} 帧，${fading.length ? fading.at(-1).t - fading[0].t : 0} ms，不透明度 ${fading.map(frame => frame.leaving.toFixed(2)).join(' ')}`);
  assert.ok(fading.length >= 3, '换上中文时有好几帧是旧的一版在淡出');
  assert.ok(fading.some(frame => frame.leaving > 0.2 && frame.leaving < 0.8), '淡出中间有半透明的帧');
  assert.ok(fading.every((frame, i) => !i || frame.leaving <= fading[i - 1].leaving + 0.01), '一路变淡，不回弹');
  const span = fading.at(-1).t - fading[0].t;
  assert.ok(span >= 100 && span <= 400, `淡出持续约 180 ms（${span} ms）`);
  assert.ok(frames.every(frame => frame.rows > 0), '每一帧书页上都有正文，没有空白帧');
  assert.ok(fading.every(frame => frame.zh > 0), '淡出时下面已经是带中文的新一版');
  assert.equal(frames.at(-1).sheets, 1, '淡完旧的一版拿掉');
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

  /* 翻到下一话：预取过，直接显示，不再发请求 */
  const before = (await ev('chapterCalls()')).length;
  await ev(`(() => { const b = nv._book(); b.openDrawer('toc'); document.querySelector('[data-nwb-go="2"]').click(); return 1; })()`);
  for (let i = 0; i < 100 && !(await ev(`document.querySelector('[data-nw-title]').textContent === '第二話　古い地図' && Boolean(document.querySelector('.nwb .nw-zh'))`)); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(await ev(`document.querySelector('.nwb .nw-zh')?.textContent.includes('第3话第')`), '下一话连中文版一起直接出来');
  assert.equal((await ev('chapterCalls()')).filter(call => call.chapter === '3').length, (await ev('chapterCalls()')).slice(0, before).filter(call => call.chapter === '3').length, '下一话没有再请求');

  /* 补注音、补中文期间翻页：换上新正文、重新排版的那段时间里翻了两页，排完停在翻到的那页，不被拉回补之前的位置 */
  await ev(`window.rowCount = 160; window.mode = 'cached'; regate(); localStorage.clear(); open(1)`);
  assert.ok(await ev('shownAt()') >= 0);
  const flipDuringFill = async (stage, release) => {
    await ev(`nv._book().jumpTo(2); 1`);
    await ev(`holdFonts(${stage}); ${release}(); 1`);
    /* 等后补的正文交给阅读器：排版卡在字体上，书页还是补之前那一套 */
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.ok(await ev('nv._state().filling') > 0, '还在补');
    await ev(`press('ArrowRight'); 1`);
    await new Promise(resolve => setTimeout(resolve, 120));
    await ev(`press('ArrowRight'); 1`);
    await new Promise(resolve => setTimeout(resolve, 120));
    const flipped = await ev('visibleTexts()[0]');
    assert.ok(await ev('nv._state().filling') > 0, '翻页时新正文还没排完');
    await ev('releaseFonts()');
    for (let i = 0; i < 150 && (await ev('nv._state().filling')) > 0; i++) await new Promise(resolve => setTimeout(resolve, 20));
    await ev('nv._book().ready()');
    await new Promise(resolve => setTimeout(resolve, 100));
    return { flipped, shown: await ev('visibleTexts()') };
  };
  const tokensFill = await flipDuringFill(1, 'releaseTokens');
  assert.ok(await ev(`document.querySelectorAll('.nwb .nw-ja .rd-t').length > 0`), '注音补上了');
  assert.ok(tokensFill.shown.includes(tokensFill.flipped), `补注音期间翻到「${tokensFill.flipped}」，补完还在这一页（现在：${tokensFill.shown.slice(0, 2).join(' / ')}）`);
  const zhFill = await flipDuringFill(2, 'releaseZh');
  assert.ok(await ev(`document.querySelectorAll('.nwb .nw-zh').length > 0`), '中文补上了');
  assert.ok(zhFill.shown.includes(zhFill.flipped), `补中文期间翻到「${zhFill.flipped}」，补完还在这一页（现在：${zhFill.shown.slice(0, 2).join(' / ')}）`);
  await ev('window.rowCount = 24; 1');

  /* 第一次打开（没有上一次的结果）、从书架接着读：不等找中文版，原文先出 */
  await ev(`window.mode = 'pairing'; window.zhGate = new Promise(() => {}); window.tokenGate = new Promise(() => {}); open(1)`);
  const first = await ev('shownAt()');
  t.diagnostic(`没读过的书：原文排出来 ${first} ms`);
  assert.ok(first >= 0 && first < 1000, `没读过的书也是原文先出（${first} ms）`);
});
