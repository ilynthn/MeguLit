// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 店主：「要能够识别各种汉化过的格式啊，可以让用户自己导入，然后我们来做完美匹配」。
   这里在无头 Edge 里跑真实的 novel-web.js + novel-web-import.js（服务和文件选择框换成替身），检查「导入汉化」的界面：
   作品页配对卡上的入口（选文件 / 选文件夹）、导入之后的卡片、「检查全部」的进度和每话的标记、对不上的话说明原因、
   移除、阅读页目录抽屉里的入口、中日英三种语言。服务那一半在 novel-translation-import.test.cjs。
   MEGULIT_SHOTS=<目录> 时顺手存几张截图给 PR 用。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');

const web = path.join(__dirname, '..', 'web');
const edgeInstalled = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe']
  .some(file => file && fs.existsSync(file));
const shots = process.env.MEGULIT_SHOTS || '';

const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/controls-b-tokens.css"><link rel="stylesheet" href="/novel.css"><link rel="stylesheet" href="/daily.css">
<script src="/reader/modules/color-picker.js"></script>
<style>body{margin:0;padding:24px;background:#120d0f;color:#eee;font:14px/1.6 system-ui}body [hidden]{display:none!important}</style><div id="host"></div><script type="module" src="/test.mjs"></script>`;

const js = String.raw`
import { mountWebNovel } from '/novel-web.js';
import { useLookupHost } from '/lookup-host.js';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
useLookupHost({ setContext() {}, setArea() {}, capsule() {}, solid: () => false, menuOpen: () => false, closeMenu() {}, openMenu() {}, warm() {}, controls() {}, close() {}, isOpen: () => false, onClosed() {},
  word: async () => null, range() {} });
window.calls = []; window.invokes = []; window.toasts = [];
const titles = ['第一話　雨の日の古本屋', '第二話　借りた傘', '第三話　晴れた朝', '第四話　図書館の夜'];
const zhTitles = ['第一话 雨天的旧书店', '第二话 借来的伞', '第三话 放晴的早晨'];
const ja = { id: 'n0000aa', title: '雨の日の古本屋', author: '試験', chapters: titles.map((title, i) => ({ id: String(i + 1), title, volume: '' })) };
/* 服务的替身：一开始配的是哔哩轻小说；导入以后是导入的汉化（三话，原文第四话没有） */
window.imported = false;
const workNow = () => window.imported
  ? { ja, zh: { source: 'import', id: 'import', title: '雨天的旧书店', author: '', url: '', files: [{ name: '雨天的旧书店.txt', format: 'txt', chapters: 3 }], chapters: zhTitles.map((title, i) => ({ id: String(i + 1), title, volume: '' })) },
      candidates: [], manual: true, chapters: [{ zh: 0, score: .6, sure: true }, { zh: 1, score: .7, sure: true }, { zh: 1, score: .3, sure: false, candidates: [1, 2] }, { zh: null, score: 0, sure: false }],
      perfect: null, judged: {}, coverage: {} }
  : { ja, zh: { source: 'linovelib', id: '77', title: '雨天的旧书店（书籍版）', author: '試験', url: 'https://example.invalid/77', chapters: zhTitles.map((title, i) => ({ id: String(100 + i), title, volume: '' })) },
      candidates: [], manual: false, chapters: titles.map((_, i) => i < 3 ? { zh: i, score: 1, sure: true } : { zh: null, score: 0, sure: false }), perfect: null, judged: {}, coverage: {} };
/* 检查的结果：第一话对上；第二话对不上；第三话话名配错了，凭正文找到的是第三个；第四话汉化里没有 */
const verdicts = { 1: { perfect: true, reason: '', coverage: { ja: 1, zh: .98 }, zhIndex: 0 }, 2: { perfect: false, reason: 'edition', coverage: { ja: .59, zh: .36 }, zhIndex: 1 },
  3: { perfect: true, reason: '', coverage: { ja: .97, zh: .9 }, zhIndex: 2 }, 4: { perfect: null, reason: 'none', coverage: { ja: 0, zh: 0 }, zhIndex: null } };
const rows = n => Array.from({ length: 6 }, (_, i) => ({ t: 'p', ja: { text: '第' + n + '話の文' + (i + 1) + '。' }, zh: ['第' + n + '话的句子' + (i + 1) + '。'], state: 'ok' }));
const api = async (action, args) => {
  window.calls.push([action, structuredClone(args)]);
  if (action === 'novel_web_work') return args.pair === false ? { ja, zh: null, candidates: [], chapters: [], manual: false, pairing: true } : structuredClone(workNow());
  if (action === 'novel_web_import') {
    if (window.holdImport) await window.holdImport;
    if (args.paths[0].endsWith('空的.txt')) return { imported: false, title: '空的', chapters: 0, files: [], skipped: [{ name: '空的.txt', reason: 'empty' }, { name: '扫描版.pdf', reason: 'format' }] };
    window.imported = true;
    return { imported: true, title: '雨天的旧书店', chapters: 3, files: [{ name: '雨天的旧书店.txt', format: 'txt', chapters: 3 }], skipped: [] };
  }
  if (action === 'novel_web_import_remove') { window.imported = false; return { removed: true }; }
  if (action === 'novel_web_check') {
    if (window.holdCheck) await window.holdCheck;
    return window.failCheck === args.chapter ? { error: 'WEBNOVEL_UNREACHABLE' } : structuredClone(verdicts[args.chapter]);
  }
  if (action === 'novel_web_chapter') {
    /* window.alignMs：带汉化的那一话算得慢（CI 的慢机器上对齐要一会儿） */
    if (args.zh && !args.only && window.alignMs) await new Promise(resolve => setTimeout(resolve, window.alignMs));
    /* window.partial：这一话的汉化只导了一部分（汉化都对得上，原文大半没有译文） */
    const verdict = window.partial === args.chapter ? { perfect: false, reason: 'edition', coverage: { ja: .4, zh: .98 }, zhIndex: verdicts[args.chapter].zhIndex } : verdicts[args.chapter];
    const found = args.zh && !args.only && verdict.perfect !== null;
    /* only: 'ja'（tokens: false）：和服务一样只给原文，阅读页先画原文、再补分词和汉化 */
    return { ...(args.only ? { only: args.only, ...(args.tokens === false ? { plain: true } : {}) } : {}),
      ja: { url: 'https://example.invalid/ja' }, zh: found ? { complete: true, url: '', route: 'import' } : null, zhIndex: found ? verdict.zhIndex : undefined, volumePictures: [],
      align: { rows: rows(args.chapter), perfect: found ? verdict.perfect : false, reason: found ? verdict.reason : 'none', coverage: verdict.coverage, stats: { ja: 6, zh: 6, ok: 6, missing: 0, extra: 0, joined: 0, truncated: 0 } } };
  }
  return {};
};
/* 桌面端的文件选择框 */
window.pickFile = 'D:/下载/雨天的旧书店.txt'; window.pickFolder = ['D:/下载/汉化'];
const invoke = async (command, args) => {
  window.invokes.push([command, structuredClone(args)]);
  if (command === 'pick_patch_file') return window.pickFile;
  if (command === 'pick_directories') return window.pickFolder;
  return null;
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
window.mount = async (locale = 'zh') => {
  window.nv?.destroy();
  document.getElementById('host').replaceChildren();
  window.nv = mountWebNovel(document.getElementById('host'), { api, invoke, locale, esc, toast: text => window.toasts.push(text), plainCover: (book, escape, className) => '<span class="' + className + '"></span>' });
  await window.nv.openWork('n0000aa');
  return window.until(() => document.querySelector('.nw-toc:not(.nw-toc-skeleton)') && !document.querySelector('.nw-pair[aria-busy]'));
};
window.until = async ready => { for (let i = 0; i < 300; i++) { if (ready()) return true; await sleep(20); } throw Error('timed out: ' + ready); };
window.panel = () => document.querySelector('.nw-pair');
window.text = selector => (document.querySelector(selector)?.textContent || '').replace(/\s+/g, ' ').trim();
window.tocCells = () => [...document.querySelectorAll('.nw-toc .nw-toc-zh')].map(cell => cell.textContent.replace(/\s+/g, ' ').trim());
window.done = true;
`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html); return; }
  if (url.pathname === '/test.mjs') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(js); return; }
  const file = path.join(web, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

test('网文对照的「导入汉化」：入口、导入结果、检查全部、每话的标记、移除、阅读页里的入口、三种语言', { skip: !edgeInstalled && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-import-'));
  let browser;
  const ev = expression => browser.evaluate(expression);
  const shot = async name => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
  };
  const calls = action => ev(`calls.filter(([name]) => name === ${JSON.stringify(action)}).map(([, args]) => args)`);
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 900, deviceScaleFactor: 1, mobile: false });
    const { errorText } = await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    if (errorText) throw Error(errorText);
    for (let i = 0; i < 200 && !(await ev('window.done === true')); i++) await new Promise(resolve => setTimeout(resolve, 25));
    await ev('localStorage.clear()');

    /* 已经配了哔哩轻小说：配对卡上有「导入汉化」，展开是说明和两个按钮 */
    await ev('mount()');
    assert.equal(await ev("text('.nw-pair-title b')"), '雨天的旧书店（书籍版）');
    assert.equal(await ev("text('.nw-pair .nw-import summary')"), '导入汉化');
    assert.match(await ev("text('.nw-pair .nw-import')"), /TXT、EPUB、DOCX、HTML \/ MHTML.*Markdown.*只存在这台电脑上，不会上传/);
    assert.deepEqual(await ev("[...document.querySelectorAll('.nw-import [data-nw-import]')].map(button => [button.dataset.nwImport, button.textContent])"), [['file', '选文件'], ['folder', '选文件夹']]);
    await ev("document.querySelector('.nw-import').open = true; 1");
    await shot('import-1-entry');

    /* 没读出正文：说清楚哪些文件为什么没读，原来的配对不动 */
    await ev("window.pickFile = 'D:/下载/空的.txt'; document.querySelector('[data-nw-import=file]').click(); until(() => toasts.length >= 2)");
    assert.deepEqual(await ev('toasts'), ['正在读取汉化…', '没有读出正文。\n2 个文件没有读：空的.txt（没有正文）、扫描版.pdf（不认识的格式）']);
    assert.equal(await ev("panel().hasAttribute('data-imported')"), false);
    /* 文件选择框点了取消：什么都不做 */
    await ev("window.pickFile = null; toasts.length = 0; document.querySelector('[data-nw-import=file]').click(); new Promise(resolve => setTimeout(resolve, 80))");
    assert.deepEqual(await calls('novel_web_import'), [{ id: 'n0000aa', paths: ['D:/下载/空的.txt'] }]);

    /* 选文件夹导入：读的时候再点一次不会重复导入；导入完配对卡换成「导入的汉化」 */
    await ev(`window.holdImport = new Promise(resolve => { window.releaseImport = resolve; });
      document.querySelector('[data-nw-import=folder]').click(); until(() => calls.filter(([name]) => name === 'novel_web_import').length === 2)`);
    await ev("document.querySelector('[data-nw-import=file]').click(); new Promise(resolve => setTimeout(resolve, 60))");
    await ev("releaseImport(); window.holdImport = null; until(() => panel().hasAttribute('data-imported'))");
    assert.deepEqual((await calls('novel_web_import')).at(-1), { id: 'n0000aa', paths: ['D:/下载/汉化'] });
    assert.equal((await calls('novel_web_import')).length, 2, '读取中不重复导入');
    assert.deepEqual((await ev('invokes')).at(-1), ['pick_directories', { multiple: false, initial: null }]);
    assert.equal((await ev('toasts')).at(-1), '已导入《雨天的旧书店》，共 3 话');
    assert.equal(await ev("text('.nw-pair .nw-chip')"), '导入的汉化');
    assert.equal(await ev("text('.nw-pair-title b')"), '雨天的旧书店');
    assert.equal(await ev("text('.nw-pair-title small')"), '3 话 · 1 个文件 · 原文 4 话，按话名配上 3 话；其余的读到时按正文找');
    assert.equal(await ev("text('[data-nw-import-status]')"), '还没有检查过');
    assert.deepEqual(await ev('tocCells()'), ['第一话 雨天的旧书店', '第二话 借来的伞', '第二话 借来的伞不确定', '—']);
    assert.equal(await ev("document.querySelector('[data-nw-change]')"), null, '导入的汉化没有「更换」哔哩轻小说那个按钮');

    /* 检查全部：一话一话问，进度在卡上；可以停，停了再点接着查剩下的 */
    await ev(`window.holdCheck = new Promise(resolve => { window.releaseCheck = resolve; }); document.querySelector('[data-nw-check]').click();
      until(() => text('[data-nw-import-status]') === '正在检查 0 / 4 话…')`);
    assert.equal(await ev("text('[data-nw-check]')"), '停止');
    await ev("document.querySelector('[data-nw-check]').click(); releaseCheck(); window.holdCheck = null; new Promise(resolve => setTimeout(resolve, 120))");
    assert.equal(await ev("text('[data-nw-check]')"), '检查全部');
    assert.equal((await calls('novel_web_check')).length, 1, '停止以后不再接着问');
    /* 停止时告诉服务：在路上的那一话的对齐也停掉（检查用自己的阅读页号） */
    const checker = (await calls('novel_web_check'))[0].reader;
    assert.match(checker, /^nw-check-[a-z0-9]+$/);
    assert.deepEqual(await calls('novel_web_cancel'), [{ reader: checker }]);
    assert.equal(await ev("text('[data-nw-import-status]')"), '还没有检查过', '停止时还在路上的那一话不算');
    const before = await ev("document.querySelector('.nw-hero-cover').firstElementChild.dataset.kept = '1'; scrollY");
    await ev("document.querySelector('[data-nw-check]').click(); until(() => text('[data-nw-check]') === '检查全部' && calls.filter(([name]) => name === 'novel_web_check').length === 5)");
    assert.deepEqual((await calls('novel_web_check')).slice(1).map(({ reader, ...rest }) => (assert.equal(reader, checker), rest)), [
      { id: 'n0000aa', chapter: '1', zh: 'import', zhChapter: '1' }, { id: 'n0000aa', chapter: '2', zh: 'import', zhChapter: '2' },
      { id: 'n0000aa', chapter: '3', zh: 'import', candidates: [1, 2], zhChapter: '2' }, { id: 'n0000aa', chapter: '4', zh: 'import' }]);
    assert.equal(await ev("text('[data-nw-import-status]')"), '检查了 3 话：2 话逐句对上，1 话对不上；1 话在汉化里没找到');
    assert.equal(await ev("document.querySelector('[data-nw-import-status]').dataset.tone"), 'bad');
    assert.equal(await ev("document.querySelector('.nw-hero-cover').firstElementChild.dataset.kept"), '1', '检查时只改卡片和那一话的标记，不重画整页');
    assert.equal(await ev('scrollY'), before);
    /* 每话的标记：对上了是小勾；对不上是标签，悬停说差在哪；凭正文找到的话名换成对的那一话 */
    assert.deepEqual(await ev("[...document.querySelectorAll('.nw-toc li > button')].map(row => [row.querySelector('.nw-toc-zh span')?.textContent, row.querySelector('[data-fit]')?.dataset.fit || '', row.querySelector('[data-fit]')?.textContent || ''])"),
      [['第一话 雨天的旧书店', 'yes', '✓'], ['第二话 借来的伞', 'no', '对不上'], ['第三话 放晴的早晨', 'yes', '✓'], ['—', '', '']]);
    assert.deepEqual(await ev('tocCells()'), ['第一话 雨天的旧书店✓', '第二话 借来的伞对不上', '第三话 放晴的早晨✓', '—'], '正文对上了的话不再写「不确定」');
    assert.equal(await ev("document.querySelector('.nw-toc [data-fit=no]').title"),
      '这一话的汉化和原文差得太多：原文只有 59% 找到了对应的译文，汉化只有 36% 用得上。多半不是同一个版本，或者有大段增删。读这一话时不用这份汉化。');
    assert.equal(await ev("document.querySelector('.nw-toc [data-fit=yes]').title"), '逐句对上了');
    await shot('import-2-checked');
    /* 再点一次：都查过了，不再问 */
    await ev("document.querySelector('[data-nw-check]').click(); new Promise(resolve => setTimeout(resolve, 80))");
    assert.equal((await calls('novel_web_check')).length, 5);

    /* 原文没取到：检查停下来并说明，已经查出来的留着 */
    await ev("mount(); 1");
    await ev("until(() => panel().hasAttribute('data-imported'))");
    await ev("window.failCheck = '2'; document.querySelector('[data-nw-check]').click(); until(() => text('[data-nw-import-status]').startsWith('检查中断了'))");
    assert.equal(await ev("text('[data-nw-import-status]')"), '检查中断了：原文没取到。 检查了 1 话，全部逐句对上');
    await ev('window.failCheck = null; 1');

    /* 进阅读页读一话：话名没配上的第三话也带着 zh 去问（服务按正文找）；目录抽屉里有导入入口；读过的话回到目录有标记 */
    await ev("mount(); 1");
    await ev("until(() => panel().hasAttribute('data-imported'))");
    await ev("calls.length = 0; document.querySelector('.nw-toc [data-nw-read=\"3\"]').click(); until(() => nv._state().reading?.parts.length && !nv._state().reading.loading && calls.some(([name, args]) => name === 'novel_web_chapter' && args.zh))");
    /* 原文先出（只要原文），带汉化的那一次请求带阅读页的号 */
    const { reader: readerId, ...asked } = (await calls('novel_web_chapter')).find(call => call.zh);
    assert.deepEqual(asked, { id: 'n0000aa', chapter: '4', zh: 'import' });
    assert.match(readerId, /^nw-[a-z0-9]+$/);
    await ev("nv._book().openDrawer('toc'); until(() => document.querySelector('[data-nwb-import]'))");
    assert.deepEqual(await ev("[...document.querySelectorAll('[data-nwb-import]')].map(button => [button.dataset.nwbImport, button.textContent])"), [['file', '导入汉化文件'], ['folder', '导入汉化文件夹']]);
    assert.equal(await ev("document.querySelector('[data-nwb-open=zh]')"), null, '导入的汉化没有网页可开');
    await shot('import-3-reader');
    await ev("window.pickFile = 'D:/下载/雨天的旧书店.txt'; document.querySelector('[data-nwb-import=file]').click(); until(() => calls.some(([name]) => name === 'novel_web_import'))");
    assert.deepEqual((await calls('novel_web_import')).at(-1), { id: 'n0000aa', paths: ['D:/下载/雨天的旧书店.txt'] });
    /* 导入完这一话重新带着汉化问一次 */
    await ev("until(() => calls.findLastIndex(([name, args]) => name === 'novel_web_chapter' && args.zh) > calls.findIndex(([name]) => name === 'novel_web_import') && !nv._state().reading.loading)");
    assert.equal(await ev("nv._state().view"), 'read', '在阅读页导入完还留在阅读页');

    /* 读过的一话回到目录就有标记（不用点检查）；汉化都对得上、只是原文大半没译文的，说的是「这一话没导全」 */
    await ev("mount(); 1");
    await ev("until(() => panel().hasAttribute('data-imported'))");
    /* 「读过」= 这一话的汉化补上、对齐判定完了（原文先出、汉化后补：只等原文出来就回目录，后台那次对齐会随阅读页关掉一起停掉，没有判定） */
    await ev("window.partial = '1'; window.alignMs = 300; document.querySelector('.nw-toc [data-nw-read=\"0\"]').click(); until(() => nv._state().reading?.parts.length && !nv._state().reading.loading && nv._state().reading.parts.every(part => part.zh !== null) && !nv._state().filling)");
    await ev("document.querySelector('[data-nwb-back]').click(); until(() => document.querySelector('.nw-toc [data-fit]'))");
    assert.equal(await ev("document.querySelector('.nw-toc [data-nw-read=\"0\"] [data-fit=no]').title"),
      '汉化只有这一话的一部分：原文只有 40% 找到了对应的译文，汉化本身都对得上。多半是这一话没有导全。读这一话时不用这份汉化。');
    assert.equal(await ev("text('[data-nw-import-status]')"), '检查了 1 话：0 话逐句对上，1 话对不上');
    await ev('window.partial = null; window.alignMs = 0; 1');

    /* 移除：只告诉服务删它自己存的那份，回到原来的配对 */
    await ev("mount(); 1");
    await ev("until(() => panel().hasAttribute('data-imported'))");
    await ev("toasts.length = 0; document.querySelector('[data-nw-import-remove]').click(); until(() => !panel().hasAttribute('data-imported'))");
    assert.deepEqual(await calls('novel_web_import_remove'), [{ id: 'n0000aa' }]);
    assert.deepEqual(await ev('toasts'), ['已移除导入的汉化，你的原文件没有动。']);
    assert.equal(await ev("text('.nw-pair-title b')"), '雨天的旧书店（书籍版）');

    /* 日文、英文界面 */
    await ev("window.imported = false; mount('ja')");
    assert.equal(await ev("text('.nw-pair .nw-import summary')"), '翻訳を取り込む');
    assert.deepEqual(await ev("[...document.querySelectorAll('.nw-import [data-nw-import]')].map(button => button.textContent)"), ['ファイルを選ぶ', 'フォルダーを選ぶ']);
    await ev("window.pickFile = 'D:/下载/雨天的旧书店.txt'; document.querySelector('[data-nw-import=file]').click(); until(() => panel().hasAttribute('data-imported'))");
    assert.equal(await ev("text('.nw-pair .nw-chip')"), '取り込んだ翻訳');
    assert.equal((await ev('invokes')).at(-1)[1].title, '翻訳ファイルを選択（TXT / EPUB / DOCX / HTML / MHTML / Markdown / ZIP）');
    await ev("document.querySelector('[data-nw-check]').click(); until(() => text('[data-nw-check]') === 'すべて確認' && document.querySelector('.nw-toc [data-fit=no]'))");
    assert.equal(await ev("text('[data-nw-import-status]')"), '3 話を確認：2 話は文ごとに対応、1 話は対応しません、1 話は翻訳に見つかりません');
    assert.equal(await ev("text('.nw-toc [data-fit=no]')"), '対応しません');
    await ev("mount('en')");
    await ev("until(() => panel().hasAttribute('data-imported'))");
    assert.equal(await ev("text('.nw-pair .nw-chip')"), 'Imported translation');
    assert.equal(await ev("text('.nw-pair-title small')"), '3 episodes · 1 file · 3 of 4 episodes paired by title; the rest are found by their text when you read them');
    await ev("document.querySelector('[data-nw-check]').click(); until(() => text('[data-nw-check]') === 'Check all' && document.querySelector('.nw-toc [data-fit=no]'))");
    assert.equal(await ev("text('[data-nw-import-status]')"), '3 episodes checked: 2 line up sentence by sentence, 1 does not; 1 not found in the translation');
    assert.equal(await ev("[...document.querySelectorAll('.nw-import-foot button')].map(button => button.textContent).join('|')"), 'Import again|Choose a folder|Remove');
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
});
