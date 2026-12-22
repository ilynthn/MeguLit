// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 店主：「等待拉取界面都要好好改改啊」「就这个地方也要好好美化的」（配对卡）。
   （搜索结果页不在这里改：会被书架顶部的统一搜索取代。）
   无头 Edge 挂真实的书架页（假的 api）：打开作品先显示书名和两步进度（读目录 → 找中文版），能取消、失败写明原因能重试；读完目录就出作品页，中文版在配对卡里接着找；
   配对卡的候选按相似度排、书名对不上的不列，手动配对收起来，「只读日文」是次要链接；目录日中两列。
   MEGULIT_SHOTS=<目录> 时顺手存 PR 用的截图。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');

const web = path.join(__dirname, '..', 'web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sheets = [...fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(match => match[1]);
const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8">
${sheets.map(file => `<link rel="stylesheet" href="/${file}">`).join('')}
<style>body [hidden]{display:none!important}</style>
<div id="app"><div class="app-backdrop" aria-hidden="true"></div><div class="app-frame"><header class="titlebar"></header>
<div class="workspace"><main class="main" id="main" tabindex="-1"></main></div></div></div>
<script type="module" src="/test.mjs"></script>`;
const js = `import { mountNovel } from '/novel-page.js';
const kind = { kind: 'novel', manual: '', sub: '', genres: [], themes: [], status: '' };
const works = [
  { source: 'syosetu', id: 'n9669bk', title: '無職転生　- 異世界行ったら本気だす -', author: '理不尽な孫の手', episodes: 286, finished: true, short: false,
    intro: '３４歳職歴無し住所不定無職童貞のニートは、ある日家を追い出され、人生を後悔している間にトラックに轢かれて死んでしまう。目覚めた時、彼は赤ん坊になっていた。どうやら異世界に転生したらしい。彼は誓う、今度こそ本気だして後悔しない人生を送ると決意する。' },
  { source: 'syosetu', id: 'n1576cu', title: 'ジョブレス・オブリージュ', author: '理不尽な孫の手', episodes: 15, finished: true, short: false,
    intro: 'ジークハルト・サラディン・グレイラット。彼は無職である。' },
];
const chapters = [{ id: '1', title: 'プロローグ', volume: '第1章　幼年期' }, { id: '2', title: '第一話「もしかして：異世界」', volume: '第1章　幼年期' },
  { id: '3', title: '第二話「ドン引きのメイドさん」', volume: '第1章　幼年期' }, { id: '4', title: '第十二話「お嬢様の暴力」', volume: '第2章　少年期　家庭教師編' }];
const zhChapters = [{ id: '72034', title: '序章' }, { id: '72035', title: '第一话「难道是：异世界」' }, { id: '72036', title: '第二话「心生反感的N仆」' }];
const gates = {};
window.hold = name => { gates[name] = {}; gates[name].promise = new Promise(resolve => { gates[name].resolve = resolve; }); };
window.release = name => gates[name]?.resolve();
window.failToc = false;
window.challenge = false;
window.calls = [];
window.verifyCalls = [];
const captchaImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
window.invokeMock = async (command, args) => {
  if (command !== 'source_verify') return null;
  window.verifyCalls.push(args);
  /* 和 source_verify.rs 一样：字母数字以外的验证码不填，只回 captcha-invalid（不带图片） */
  if (args.operation === 'submit' && !/^[A-Za-z0-9]{1,8}$/.test(args.code)) return { state: 'captcha-invalid' };
  if (args.operation === 'submit') return args.code === 'ab12' ? { state: 'passed', cookie: 'session=verified' } : { state: 'captcha', image: captchaImage };
  return args.operation === 'close' ? { state: 'closed' } : { state: 'captcha', image: captchaImage };
};
const work = id => works.find(entry => entry.id === id);
const api = async (action, params = {}) => {
  window.calls.push([action, params]);
  if (action === 'novel_shelf') return { books: [], collections: [], totals: {}, categoryLabels: {} };
  if (action === 'novel_website_sources') return { sites: [] };
  if (action === 'novel_discover' || action === 'novel_search') return { provider: 'bangumi', catalog: true, books: [] };
  if (action === 'novel_web_search') return { items: works.map(item => ({ ...item, shelfId: '' })) };
  if (action === 'novel_web_shelf') return { bookId: 'novel-00000000000000b1' };
  if (action === 'novel_web_chapter') { const zh = Boolean(params.zh && !params.only);
    return { ja: { title: 'プロローグ', url: '' }, zh: zh ? { complete: true, url: '' } : null, ...(params.only ? { only: params.only } : {}),
      align: { stats: { ok: 1, weak: 0, missing: 0, extra: 0 }, rows: [{ t: 'p', state: 'ok', ja: { text: '本文。' }, zh: zh ? ['正文。'] : [] }] } }; }
  if (action === 'novel_web_config' && params.operation === 'session') { window.challenge = false; return { saved: true }; }
  if (action === 'novel_web_config' && params.operation === 'get') return { sources: [{ id: 'syosetu', lang: 'ja' }, { id: 'reader-a', lang: 'zh' }] };
  if (action === 'novel_web_work' && params.pair !== false && window.challenge) { const item = work(params.id);
    return { ja: { source: 'syosetu', id: item.id, title: item.title, author: item.author, chapters, url: '' }, zh: null, candidates: [], chapters: [], manual: false, shelfId: '',
      zhError: { error: 'WEBNOVEL_CHALLENGE', attempts: [{ route: 'direct', state: 'failed', reason: 'timeout' }, { route: 'proxy', state: 'failed', reason: 'challenge' }], url: 'https://www.novels-a.invalid/author/x.html' } }; }
  if (action === 'novel_source_config') return { proxy: 'http://127.0.0.1:7890', origin: '' };
  if (action === 'novel_web_work') {
    const gate = gates[params.pair === false ? 'toc' : 'zh'];
    if (gate) await gate.promise;
    if (params.pair === false && window.failToc) return { error: 'WEBNOVEL_UNREACHABLE', attempts: [{ route: 'direct', state: 'failed', reason: 'timeout' }] };
    const item = work(params.id);
    const ja = { source: 'syosetu', id: item.id, title: item.title, author: item.author, chapters, url: '' };
    if (params.pair === false) return { ja, zh: null, candidates: [], chapters: [], manual: false, shelfId: '', pairing: true };
    if (item.id === 'n9669bk') return { ja, zh: { id: '2013', title: '无职转生 ～到了异世界就拿出真本事～', author: '理不尽な孙の手', chapters: zhChapters },
      candidates: [], chapters: [{ zh: 0, sure: true }, { zh: 1, sure: true }, { zh: 2, sure: false }, { zh: null }], manual: false, shelfId: '' };
    return { ja, zh: null, chapters: [], manual: false, shelfId: '', searchUrl: 'https://www.novels-a.invalid/search?q=x', candidates: [
      { id: '2981', title: '半兽人英雄物语 忖度列传', author: '理不尽な孙の手', match: { score: 0.5, author: 1, title: 0.12, sure: false } },
      { id: '4325', title: '无职转生 ～蛇足篇～', author: '理不尽な孙の手', match: { score: 0.52, author: 1, title: 0.31, sure: false } },
      { id: '2013', title: '无职转生 ～到了异世界就拿出真本事～', author: '理不尽な孙の手', match: { score: 0.55, author: 1, title: 0.33, sure: false } }] };
  }
  return {};
};
window.mountShelf = async locale => {
  window.disposeNovel?.();
  window.calls.length = 0;
  window.disposeNovel = await mountNovel(document.querySelector('#main'),
    { api, invoke: (...args) => window.invokeMock(...args), esc: value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
      locale, toast: () => {}, isCurrent: () => true, openSettings: () => {} });
};`;

test('成为小说家吧作品：等待页有书名和两步进度、能取消能重试；配对卡候选按相似度；目录日中两列；配对来源要验证码时弹小窗', { skip: !edge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-discover-web-'));
  const server = http.createServer((request, response) => {
    if (request.url === '/') return response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    if (request.url === '/test.mjs') return response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(js);
    const file = path.join(web, decodeURIComponent(request.url.slice(1).split('?')[0]));
    if (!file.startsWith(web) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return response.writeHead(404).end();
    const type = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' }[path.extname(file)];
    response.writeHead(200, type ? { 'Content-Type': type } : {});
    fs.createReadStream(file).pipe(response);
  });
  let browser;
  t.after(async () => {
    server.close();
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  await listenWeb(server);
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 860, deviceScaleFactor: 1, mobile: false });
  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port + '/', '/test.mjs');
  const run = code => browser.evaluate(`(async () => { ${code} })()`);
  const until = expression => waitForReader(browser, expression);
  const shots = process.env.MEGULIT_SHOTS;
  const shot = async name => {
    if (!shots) return;
    await run('await new Promise(resolve => setTimeout(resolve, 250)); return true;');
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(shots, { recursive: true });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
  };
  const calls = action => run(`return calls.filter(call => call[0] === ${JSON.stringify(action)}).map(call => call[1]);`);
  await run('localStorage.clear(); localStorage.setItem("megulit-novel-hub", "syosetu"); await mountShelf("zh"); return true;');
  await until('Boolean(document.querySelector(".nv-toolbar [data-nv-browse-source]"))');
  await run('(document.querySelector(`.nv-toolbar [data-nv-browse-source="${localStorage.getItem("megulit-novel-hub")}"]`) || document.querySelector(".nv-toolbar [data-nv-browse-source]")).click(); return true;');
  await until('Boolean(document.querySelector("[data-hub-search]"))');
  await run(`const form = document.querySelector('[data-hub-search]'); form.elements.q.value = '無職転生'; form.requestSubmit(); return true;`);
  await until('document.querySelectorAll(".nw-item").length === 2');

  /* 等待页：书名先出来，第一步「读取目录」进行中，能取消 */
  await run('hold("toc"); hold("zh"); document.querySelector(".nw-item [data-nw-work]").click(); return true;');
  await until('Boolean(document.querySelector(".nw-steps"))');
  assert.deepEqual(await run(`return { title: document.querySelector('.nw-hero h1').textContent,
    steps: [...document.querySelectorAll('.nw-steps li')].map(step => [step.textContent, step.dataset.state]),
    cancel: document.querySelector('.nw-row-actions [data-nw-back]')?.textContent };`),
  { title: '無職転生　- 異世界行ったら本気だす -', steps: [['读取目录', 'active'], ['找中文版', 'wait']], cancel: '取消' });
  await shot('after-loading');
  /* 读完目录就出作品页，中文版在配对卡里接着找 */
  await run('release("toc"); return true;');
  await until('Boolean(document.querySelector(".nw-pair[aria-busy=true]"))');
  assert.equal(await run('return document.querySelectorAll(".nw-toc [data-nw-read]").length;'), 4, '目录已经能点');
  await run('release("zh"); return true;');
  await until('Boolean(document.querySelector(".nw-pair[data-paired]"))');
  assert.deepEqual(await calls('novel_web_work'), [{ id: 'n9669bk', pair: false }, { id: 'n9669bk' }]);
  assert.deepEqual(await run(`return [...document.querySelectorAll('.nw-toc li > button')].map(row => [row.querySelector('.nw-toc-ja').textContent, row.querySelector('.nw-toc-zh').textContent]);`),
    [['プロローグ', '序章'], ['第一話「もしかして：異世界」', '第一话「难道是：异世界」'], ['第二話「ドン引きのメイドさん」', '第二话「心生反感的N仆」不确定'], ['第十二話「お嬢様の暴力」', '—']]);
  await shot('after-work-paired');

  /* 没配上：候选按相似度排，书名对不上的（半兽人英雄物语）不列；手动配对收起；只读日文是链接 */
  await run('document.querySelector("[data-nw-back]").click(); return true;');
  await until('document.querySelectorAll(".nw-item").length === 2');
  await run('document.querySelectorAll(".nw-item [data-nw-work]")[1].click(); return true;');
  await until('Boolean(document.querySelector(".nw-pair[data-unpaired]"))');
  assert.deepEqual(await run(`const pair = document.querySelector('.nw-pair');
    return { picks: [...pair.querySelectorAll('[data-nw-pick]')].map(button => [button.dataset.nwPick, button.querySelector('.nw-chip').textContent]),
      manualOpen: pair.querySelector('.nw-manual').open, jaOnly: pair.querySelector('[data-nw-jaonly]').className };`),
  { picks: [['2013', '相似度 55%'], ['4325', '相似度 52%']], manualOpen: false, jaOnly: 'nw-link' });
  await run('document.querySelector(".nw-manual summary").click(); return true;');
  await shot('after-pair-card');

  /* 读目录失败：写明原因和下一步，能重试 */
  await run('document.querySelector("[data-nw-back]").click(); window.failToc = true; return true;');
  await until('document.querySelectorAll(".nw-item").length === 2');
  await run('document.querySelector(".nw-item [data-nw-work]").click(); return true;');
  await until('Boolean(document.querySelector("[data-nw-retry]"))');
  assert.deepEqual(await run(`return [...document.querySelectorAll('.nw-steps li')].map(step => step.dataset.state);`), ['failed', 'wait']);
  assert.match(await run('return document.querySelector(".nw-hero").textContent;'), /连不上来源[\s\S]*测试连接/);
  await shot('after-failed');
  await run('window.failToc = false; document.querySelector("[data-nw-retry]").click(); return true;');
  await until('Boolean(document.querySelector(".nw-pair[data-paired]"))');

  /* 审查 #1900：目录出来、中文版还在找时就点进一话读，配对结果不能被丢掉；回来后这一话带上中文，目录的配对卡也配上 */
  await run('document.querySelector("[data-nw-back]").click(); return true;');
  await until('document.querySelectorAll(".nw-item").length === 2');
  await run('hold("zh"); calls.length = 0; document.querySelector(".nw-item [data-nw-work]").click(); return true;');
  await until('Boolean(document.querySelector(".nw-pair[aria-busy=true]"))');
  await run('document.querySelector(".nw-toc [data-nw-read=\\"0\\"]").click(); return true;');
  await until('Boolean(document.querySelector(".nwb .nw-ja"))');
  /* 先只读日文（分词、中文版都后补）；带中文版的那一话请求带这个阅读页的号（reader：换话、离开时服务停掉前一话没算完的对齐），
     只要原文的请求不对齐汉化、不带号；比请求内容时不算号 */
  const asked = async () => (await calls('novel_web_chapter')).filter(call => call.chapter === '1').map(({ reader, ...rest }) => rest);
  assert.deepEqual((await asked())[0], { id: 'n9669bk', chapter: '1', only: 'ja', tokens: false }, '先只读日文（分词也后补）');
  assert.ok(!(await asked()).some(call => call.zh), '中文版还没配上：不读中文');
  assert.ok((await calls('novel_web_chapter')).filter(call => call.only).every(call => !call.reader), '只要原文的请求不带号');
  await run('release("zh"); return true;');
  await until('calls.some(call => call[0] === "novel_web_chapter" && call[1].chapter === "1" && call[1].zh) && Boolean(document.querySelector(".nwb .nw-zh"))');
  const withZh = (await calls('novel_web_chapter')).filter(call => call.chapter === '1' && call.zh);
  assert.match(withZh[0].reader, /^nw-[a-z0-9]+$/, '带中文版的请求带阅读页的号');
  assert.equal(new Set((await calls('novel_web_chapter')).filter(call => call.reader).map(call => call.reader)).size, 1, '同一个阅读页用同一个号');
  assert.deepEqual((await asked()).find(call => call.zh), { id: 'n9669bk', chapter: '1', zh: '2013', zhChapter: '72034' }, '中文版配上后这一话在后台带上中文');
  assert.match(await run('return document.querySelector(".nwb .nw-zh").textContent;'), /正文。/);
  await run('document.querySelector("[data-nwb-back]").click(); return true;');
  await until('Boolean(document.querySelector(".nw-pair[data-paired]"))');

  /* 中文配对来源要验证码：只弹毛玻璃小窗（图片 + 输入框 + 换一张 + 确定），用户填对后存会话、接着配上中文版 */
  await run('document.querySelector("[data-nw-back]").click(); window.challenge = true; return true;');
  await until('document.querySelectorAll(".nw-item").length === 2');
  await run('document.querySelector(".nw-item [data-nw-work]").click(); return true;');
  await until('Boolean(document.querySelector(".nv-import-dialog .nv-captcha-image"))');
  assert.deepEqual(await run(`const dialog = document.querySelector('.nv-import-dialog');
    return { kicker: dialog.querySelector('.rc-kicker').textContent, image: dialog.querySelector('.nv-captcha-image').src.startsWith('data:image/png'),
      input: Boolean(dialog.querySelector('.nv-captcha-input')), refresh: dialog.querySelector('[data-captcha-refresh]').textContent,
      buttons: [...dialog.querySelectorAll('.nv-import-actions button')].map(button => button.textContent), iframes: dialog.querySelectorAll('iframe, webview').length };`),
  { kicker: '中文版 · 验证', image: true, input: true, refresh: '换一张', buttons: ['取消', '确定'], iframes: 0 });
  assert.deepEqual(await run('return verifyCalls;'), [{ operation: 'open', url: 'https://www.novels-a.invalid/author/x.html', proxy: 'http://127.0.0.1:7890' }],
    '后台走来源代理碰到的验证页，隐藏窗口也走同一个代理');
  await shot('after-captcha');
  await run('document.querySelector("[data-captcha-refresh]").click(); return true;');
  await until('verifyCalls.length === 2 && Boolean(document.querySelector(".nv-captcha-input"))');
  /* 审查 #1904：输入里有字母数字以外的字，只提示格式，验证码图片留着，也不往页面里填 */
  await run(`document.querySelector('.nv-captcha-input').value = '验证'; document.querySelector('.nv-import-dialog [data-import-action=confirm]').click(); return true;`);
  await until('document.querySelector(".nv-import-dialog .rc-result")?.textContent === "验证码只有字母和数字"');
  assert.deepEqual(await run(`return [Boolean(document.querySelector('.nv-import-dialog .nv-captcha-image')), verifyCalls.length];`), [true, 2], '图片还在，没提交');
  await run(`document.querySelector('.nv-captcha-input').value = 'zz99'; document.querySelector('.nv-import-dialog [data-import-action=confirm]').click(); return true;`);
  await until('document.querySelector(".nv-import-dialog .rc-result")?.textContent === "验证码不对，再看一次"');
  await run(`document.querySelector('.nv-captcha-input').value = 'ab12'; document.querySelector('.nv-import-dialog [data-import-action=confirm]').click(); return true;`);
  await until('Boolean(document.querySelector(".nw-pair[data-paired]")) && !document.querySelector(".nv-import-dialog")');
  assert.deepEqual((await calls('novel_web_config')).filter(call => call.operation === 'session'), [{ operation: 'session', source: 'reader-a', cookie: 'session=verified' }], '会话交给服务里配置的那个中文来源');
  assert.deepEqual((await run('return verifyCalls;')).map(call => [call.operation, call.code]), [['open', undefined], ['refresh', undefined], ['submit', 'zz99'], ['submit', 'ab12'], ['close', undefined]]);
});
