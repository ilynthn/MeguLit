// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 2026-12-06 店主：「万一遇到了需要验证码的情况呢」——哔哩轻小说回验证页时的后备。
   1. 书源服务（假站点，用录下来的哔哩验证页）：没验证时配对报 WEBNOVEL_CHALLENGE 并带上那一页的地址；
      桌面端交回会话 cookie（novel_web_config session）后，后台请求带上它，同一部作品配上中文版。
   2. 隐藏 WebView 里跑的页面脚本（desktop/src/linovelib_verify.rs 里的原文）在无头 Edge 里对本地假验证码站点跑一遍：
      认出验证码并取出图片、换一张会换图、填错还是验证码页、填对后判为通过。验证码由「用户」（测试里写死）填，不做识别。
   3. 桌面端用的 User-Agent 和抓取层一致（站点把验证结果记在会话上），命令已注册。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createFetcher, USER_AGENT } = require('../services/novel/webnovel/fetch.cjs');
const webnovel = require('../services/novel/webnovel/index.cjs');
const linovelib = require('../services/novel/webnovel/linovelib.cjs');

const FIX = path.join(__dirname, 'fixtures', 'novel-web');
const read = name => fs.readFileSync(path.join(FIX, name), 'utf8');
const rust = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 'linovelib_verify.rs'), 'utf8');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const PAGES = {
  'https://ncode.syosetu.com/n4830bu/': 'syosetu-toc.html',
  [`https://www.linovelib.invalid/authorarticle/${encodeURIComponent('香月美夜')}.html`]: 'linovelib-author.html',
  'https://www.linovelib.invalid/novel/73.html': 'linovelib-book-73.html',
  'https://www.linovelib.invalid/novel/73/catalog': 'linovelib-catalog-73.html',
};

test('a linovelib captcha page stops pairing with its address; after the verified session is handed over, the same work pairs', async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-linovelib-verify-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cookies = [];
  const transport = async (url, options) => {
    if (url.startsWith('https://api.syosetu.com/')) return { status: 200, body: read('syosetu-api-search.json') };
    if (/^https:\/\/ncode\.syosetu\.com\/n4830bu\/\?p=\d+$/.test(url)) return { status: 200, body: read('syosetu-toc.html').replace(/<a [^>]*c-pager__item--last[^>]*>[^<]*<\/a>/, '') };
    if (url.startsWith('https://www.linovelib.invalid/')) {
      cookies.push(options.headers?.Cookie || '');
      if (options.headers?.Cookie !== 'PHPSESSID=verified') return { status: 200, body: read('linovelib-search-captcha.html') };
    }
    return PAGES[url] ? { status: 200, body: read(PAGES[url]) } : { status: 404, body: 'not found' };
  };
  const options = { fetcher: createFetcher({ transport, sleep: async () => {} }), proxy: '' };

  const blocked = await webnovel.work(root, { id: 'n4830bu' }, options);
  assert.equal(blocked.zh, null);
  assert.equal(blocked.zhError?.error, 'WEBNOVEL_CHALLENGE');
  assert.match(blocked.zhError.url, /^https:\/\/www\.linovelib\.invalid\//, '验证页的地址交给桌面端去开');

  assert.throws(() => webnovel.config(root, { operation: 'session', source: 'linovelib', cookie: 'a=b\r\nX-Evil: 1' }), /WEBNOVEL_BAD_ID/);
  assert.throws(() => webnovel.config(root, { operation: 'session', source: 'syosetu', cookie: 'a=b' }), /WEBNOVEL_BAD_ID/);
  assert.deepEqual(webnovel.config(root, { operation: 'session', source: 'linovelib', cookie: 'PHPSESSID=verified' }), { saved: true });

  const paired = await webnovel.work(root, { id: 'n4830bu' }, options);
  assert.equal(paired.zhError, undefined);
  assert.equal(paired.zh?.id, '73', '验证通过后照常配上中文版');
  assert.equal(cookies.at(-1), 'PHPSESSID=verified', '后台请求带上了验证后的会话');
  assert.ok(!JSON.stringify(webnovel.config(root, { operation: 'get' })).includes('verified'), '会话不出现在书源设置里');
});

test('the desktop verifier uses the fetcher’s User-Agent and is registered as a command', () => {
  assert.ok(rust.includes(`pub const USER_AGENT: &str = "${USER_AGENT}";`), 'desktop/src/linovelib_verify.rs 的 USER_AGENT 要和 fetch.cjs 一样');
  const main = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 'main.rs'), 'utf8');
  assert.match(main, /generate_handler!\[[^\]]*linovelib_verify::linovelib_verify/);
  assert.match(main, /"linovelib-profile"/, '独立 profile 也走管理员 / 普通分开的检查');
});

/* rust 源里的页面脚本原文 */
const script = name => rust.match(new RegExp(`const ${name}: &str = r#"([\\s\\S]*?)"#;`))[1];
const submitScript = code => rust.match(/format!\(r#"([\s\S]*?)"#, json!\(code\)\)/)[1]
  .replace(/\{\{/g, '{').replace(/\}\}/g, '}').replace('{}', JSON.stringify(code));

/* 假验证码站点挂在 https://www.linovelib.invalid/ 上（CDP 拦请求，本地出页面），页面检查只认这个站点的 https 页面 */
test('the hidden-view page scripts read the captcha, refresh it, and see a wrong and a right code on a local captcha site', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const { startEdge } = require('./library-views-perf.cjs');
  /* 1×1 的 PNG，当验证码图片 */
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const captcha = (error = '') => read('linovelib-search-captcha.html').replace('<form', `${error ? `<p class="error">${error}</p>` : ''}<form`);
  const html = body => ({ type: 'text/html; charset=utf-8', body: Buffer.from(body) });
  let images = 0;
  const site = request => {
    if (request.url.includes('/checkcode.php')) { images++; return { type: 'image/png', body: png }; }
    if (request.method === 'POST') {
      return new URLSearchParams(request.postData || '').get('search_code') === 'ab12'
        ? html('<!doctype html><title>搜索结果</title><p>无职转生</p>') : html(captcha('验证码错误'));
    }
    return html(captcha());
  };
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'linovelib-verify-edge-'));
  let browser;
  t.after(async () => {
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Fetch.enable', { patterns: [{ urlPattern: 'https://www.linovelib.invalid/*' }] });
  browser.on('Fetch.requestPaused', ({ requestId, request }) => {
    const { type, body } = site(request);
    void browser.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: type }], body: body.toString('base64') }).catch(() => {});
  });
  /* 和 linovelib_verify.rs 的 settle 一样：反复看，直到不是 loading */
  const settle = async () => {
    for (let i = 0; i < 60; i++) {
      const state = await browser.evaluate(script('INSPECT')).catch(() => ({ state: 'loading' }));
      if (state.state !== 'loading') return state;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return { state: 'timeout' };
  };

  /* 审查 #1904：隐藏窗口刚建好、还没导航到验证页时是 about:blank（readyState 也是 complete），不能当成通过 */
  await browser.send('Page.navigate', { url: 'about:blank' });
  assert.equal((await browser.evaluate(script('INSPECT'))).state, 'loading', 'about:blank 不算通过');

  await browser.send('Page.navigate', { url: 'https://www.linovelib.invalid/S6/?searchkey=x' });
  const first = await settle();
  assert.equal(first.state, 'captcha');
  assert.match(first.image, /^data:image\/png;base64,/, '只取验证码图片');
  assert.equal(first.message, '');
  const before = images;
  assert.equal(await browser.evaluate(script('REFRESH')), true);
  assert.equal((await settle()).state, 'captcha');
  assert.ok(images > before, '换一张会重新取图');

  /* 换地址前做了记号的上一页，在新页面加载好之前也不算通过 */
  assert.equal(await browser.evaluate(script('MARK_STALE')), true);
  assert.equal((await browser.evaluate(script('INSPECT'))).state, 'loading', '上一页不算');
  await browser.send('Page.navigate', { url: 'https://www.linovelib.invalid/S6/?searchkey=y' });

  assert.equal((await settle()).state, 'captcha', '新页面加载好了才认');
  assert.equal(await browser.evaluate(submitScript('zz99')), true);
  const wrong = await settle();
  assert.deepEqual([wrong.state, wrong.message], ['captcha', '验证码错误'], '填错了还是验证码，带上站点的提示');

  assert.equal(await browser.evaluate(submitScript('ab12')), true);
  assert.equal((await settle()).state, 'passed');
});

/* 2026-12-08 店主：「原文匹配有问题啊」。哔哩轻小说的章节页在浏览器里铺满之后，正文的 <p> 之间混着不显示的重复段落
   （同一页别的段落的副本，位置随机；藏它们的样式规则由脚本插进样式表，HTML 上分不出来）。隐藏窗口早先把整块 HTML 交回去，
   对照阅读里就多出重复、错位的汉化。READ_PAGE 现在只交回页面上实际显示的段落。假页面照 2026-12-08 实测的结构做。 */
test('reading a chapter page hands back only the paragraphs the page displays, not the hidden duplicates', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const { startEdge } = require('./library-views-perf.cjs');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const chapterPage = `<!doctype html><meta charset="utf-8"><title>第一话</title><style>#TextContent p{margin:.5em 0}</style>
    <div id="mlfy_main_text"><h1>第一话</h1><div id="TextContent" class="TextContent">
    <p data-k2678692681>我们在黄昏时分到达。</p><p data-k336559983>马车停下。</p><p data-k41>「你知道那是什么吗？」</p>
    <p data-k42><img src="https://www.linovelib.invalid/files/a.png"></p><p data-k43>我们在黄昏时分到达。</p><p data-k44>马车停下。</p><p data-k45>进入宅邸。</p></div></div>
    <div class="mlfy_page"><a href="/novel/2013/72050_2.html">下一页</a></div>
    <script>
      /* 站点的做法：规则插进样式表（<style> 的文字是空的），被选中的段落不占位置、缩成零 */
      const sheet = document.head.appendChild(document.createElement('style')).sheet;
      sheet.insertRule('#TextContent p[data-k336559983], #TextContent p[data-k43] { position: absolute; transform: scale(0); }');
    </script>`;
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'linovelib-page-edge-'));
  let browser;
  t.after(async () => {
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Fetch.enable', { patterns: [{ urlPattern: 'https://www.linovelib.invalid/*' }] });
  browser.on('Fetch.requestPaused', ({ requestId, request }) => {
    const image = request.url.endsWith('.png');
    void browser.send('Fetch.fulfillRequest', { requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: image ? 'image/png' : 'text/html; charset=utf-8' }],
      body: (image ? png : Buffer.from(chapterPage)).toString('base64') }).catch(() => {});
  });
  await browser.send('Page.navigate', { url: 'https://www.linovelib.invalid/novel/2013/72050.html' });
  let got = { state: 'loading' };
  for (let i = 0; i < 60 && got.state !== 'page'; i++) {
    got = await browser.evaluate(script('READ_PAGE')).catch(() => ({ state: 'loading' }));
    if (got.state !== 'page') await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(got.state, 'page');
  const parsed = linovelib.parsePage(got.html, '2013', '72050');
  assert.deepEqual(parsed.blocks.map(block => block.t === 'p' ? block.text : block.t),
    ['我们在黄昏时分到达。', '「你知道那是什么吗？」', 'img', '马车停下。', '进入宅邸。'],
    '藏起来的两段（「马车停下。」的副本、「我们在黄昏时分到达。」的副本）不交回去；显示出来的段落和插图按原来的顺序都在');
  assert.equal(parsed.shown, true, '交回去的页面带「只有显示出来的段落」的记号');
  assert.equal(parsed.nextPage, 2, '页码栏照常交回');

  /* 书源服务只收带记号的页面；没有记号的旧缓存（混着重复段落）不再用 */
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-linovelib-shown-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.throws(() => webnovel.savePages(root, { zh: '2013', chapter: '72050', pages: [got.html.replace(' data-shown="1"', '')] }), /WEBNOVEL_RESPONSE/);
  assert.deepEqual(webnovel.savePages(root, { zh: '2013', chapter: '72050', pages: [got.html] }), { saved: true, complete: true, paragraphs: 4, images: 1 });
  const file = path.join(root, 'cache', 'novel-web-browser', 'linovelib-2013-72050.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.blocks.filter(block => block.t === 'p').length, 4);
  const transport = async url => url === 'https://ncode.syosetu.com/n9669bk/13/'
    ? { status: 200, body: '<h1 class="p-novel__title">第十二話</h1><div class="p-novel__body"><div class="js-novel-text p-novel__text"><p>ロアに到着した。</p></div></div>' }
    : { status: 200, body: `<div id="mlfy_main_text"><h1>第一话</h1><div id="TextContent"><p>只有前几段……（內容加載失敗！請刷新或更換瀏覽器）</p></div></div><div class="mlfy_page"><a href="/novel/2013/72051.html">下一页</a></div>` };
  const options = { fetcher: createFetcher({ transport, sleep: async () => {} }), proxy: '' };
  const request = { id: 'n9669bk', chapter: '13', zh: '2013', zhChapter: '72050' };
  assert.equal((await webnovel.chapter(root, request, options)).zh.browser, true, '整章缓存照常用');
  fs.writeFileSync(file, JSON.stringify({ ...saved, v: undefined }));
  const stale = await webnovel.chapter(root, request, options);
  assert.equal(stale.zh.browser, undefined, '没有记号的旧缓存不用');
  assert.deepEqual(stale.browser?.map(job => job.chapter), ['72050'], '重新用隐藏窗口取这一话');
});

/* 自己编的一小话（原文和它的译文），只为测「没筛过的页面」和「原文没有文字」 */
const STORY_JA = ['雨は夕方になっても止まなかった。', '「この傘を使いなさい。返すのは明日でいい」', '源蔵が差し出したのは黒い大きな傘だった。',
  '美咲は礼を言って、川沿いのアパートへ歩いていった。', '家に着いたのは夜の七時だった。猫が窓辺で彼女を待っていた。', '彼女は詩集を机に置き、明日は必ず傘を返しに行こうと決めた。'];
const STORY_ZH = ['雨到了傍晚也没有停。', '「这把伞你拿去用吧。明天再还就行。」', '源藏递过来的是一把黑色的大伞。',
  '美咲道了谢，朝着河边的公寓走去。', '回到家已经是晚上七点了。猫正趴在窗边等她。', '她把诗集放在桌上，决定明天一定要去还伞。'];
const syosetuPage = inner => `<h1 class="p-novel__title">第二話</h1><div class="p-novel__body"><div class="js-novel-text p-novel__text">${inner}</div></div>`;
/* 哔哩轻小说给完整正文时的样子：每段带一个随机名字的属性，中间混着别处段落的副本（页面上不显示，HTML 里分不出来） */
const withAttributes = lines => lines.map((line, index) => `<p data-k${7000 + index * 13}="">${line}</p>`).join('');
const zhPage = (lines, shown) => `<div id="mlfy_main_text"${shown ? ' data-shown="1"' : ''}><h1>第二话</h1><div id="TextContent" class="TextContent">${withAttributes(lines)}</div></div><div class="mlfy_page"><a href="/novel/2013/72051.html">下一章</a></div>`;
const MIXED = [STORY_ZH[0], STORY_ZH[4], STORY_ZH[1], STORY_ZH[2], STORY_ZH[0], STORY_ZH[3], STORY_ZH[5], STORY_ZH[4], STORY_ZH[2], STORY_ZH[5], STORY_ZH[1]];
const verdictFile = root => path.join(root, 'cache', 'novel-web-align.json');

test('a complete chapter fetched over plain HTTP that still carries the site’s per-paragraph attributes is not judged: it goes to the hidden view, and only the filtered copy counts', async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-linovelib-unfiltered-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const transport = async url => url === 'https://ncode.syosetu.com/n9669bk/13/'
    ? { status: 200, body: syosetuPage(STORY_JA.map(line => `<p>${line}</p>`).join('')) }
    : { status: 200, body: zhPage(MIXED, false) };
  const options = { fetcher: createFetcher({ transport, sleep: async () => {} }), proxy: '' };
  const request = { id: 'n9669bk', chapter: '13', zh: '2013', zhChapter: '72050' };

  const parsed = linovelib.parsePage(zhPage(MIXED, false), '2013', '72050');
  assert.equal(parsed.truncated, false, '这一页是完整的，不是只有前几段');
  assert.equal(parsed.unfiltered, true, '每段带着站点的随机属性、又没经隐藏窗口筛过：可能混着不显示的重复段落');
  assert.equal(linovelib.parsePage(zhPage(STORY_ZH, true), '2013', '72050').unfiltered, false, '隐藏窗口筛过的页面（带记号）不算');
  assert.equal(linovelib.parsePage('<div id="mlfy_main_text"><h1>x</h1><div id="TextContent"><p>只有前几段……（內容加載失敗！請刷新或更換瀏覽器）</p></div></div>', '2013', '72050').unfiltered, false,
    '站点给脚本的前几段没有这些属性，不混重复段落');

  const first = await webnovel.chapter(root, request, options);
  assert.equal(first.zh.unfiltered, true);
  assert.deepEqual(first.browser?.map(job => job.chapter), ['72050'], '交给隐藏窗口重取这一话');
  assert.equal(first.align.reason, 'unfiltered');
  assert.equal(first.align.perfect, false, '没筛过的不说「能用」');
  assert.equal(fs.existsSync(verdictFile(root)), false, '也不给这本汉化记一票「不能用」');

  /* 隐藏窗口取回筛过的页面以后：用它，照常判定并记下来 */
  webnovel.savePages(root, { zh: '2013', chapter: '72050', pages: [zhPage(STORY_ZH, true)] });
  const second = await webnovel.chapter(root, request, options);
  assert.equal(second.zh.browser, true);
  assert.equal(second.browser, undefined);
  assert.equal(second.align.reason, '');
  assert.equal(second.align.perfect, true);
  assert.deepEqual(second.align.coverage, { ja: 1, zh: 1 });
  assert.deepEqual(JSON.parse(fs.readFileSync(verdictFile(root), 'utf8')), { 'syosetu:n9669bk': { zh: '2013', chapters: { 13: true }, coverage: { 13: [1, 1] } } });
});

test('an episode whose original has no text (illustrations only) has nothing to compare: reason none, and no vote against the translation', async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-linovelib-empty-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  webnovel.savePages(root, { zh: '2013', chapter: '72050', pages: [zhPage(STORY_ZH, true)] });
  const transport = async () => ({ status: 200, body: syosetuPage('<p><img src="https://img.example.invalid/plate.jpg"></p>') });
  const options = { fetcher: createFetcher({ transport, sleep: async () => {} }), proxy: '' };
  const result = await webnovel.chapter(root, { id: 'n9669bk', chapter: '13', zh: '2013', zhChapter: '72050' }, options);
  assert.equal(result.zh.browser, true, '汉化是筛过的完整一话');
  assert.equal(result.align.stats.ja, 0);
  assert.equal(result.align.reason, 'none', '原文没有句子，谈不上版本不同');
  assert.equal(result.align.perfect, false);
  assert.equal(fs.existsSync(verdictFile(root)), false, '不记成这本汉化对不上');
});
