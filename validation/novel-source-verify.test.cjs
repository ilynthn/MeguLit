// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 店主：「万一遇到了需要验证码的情况呢」——网文配对来源回验证页时的后备窗口（desktop/src/source_verify.rs）。
   桌面端不写任何来源的地址和页面结构，每次向本地服务要规则（novel_web_verify_rules，由本机签名组件的配对来源提供）。
   1. 没有组件时服务回 WEBNOVEL_SOURCE_DISABLED；有组件时回它的根地址、profile 名和选择器。
   2. 隐藏 WebView 里跑的页面脚本（rust 源里的原文，规则按 script() 的方式代进去）在无头 Edge 里对本地假站点跑一遍：
      认出验证码并取出图片、换一张会换图、填错还是验证码页、填对后判为通过；取章节时只交回页面上显示出来的段落。
   3. 桌面端用的 User-Agent 和抓取层一致（站点把验证结果记在会话上），命令已注册。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { USER_AGENT } = require('../services/novel/webnovel/fetch.cjs');
const { key, install } = require('./helpers/site-code-pack.cjs');

const rust = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 'source_verify.rs'), 'utf8');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

/* a neutral paired source: its verify rules are what the desktop window gets */
const VERIFY = { title:'Reader A', profile:'reader-a', captcha:{ image:'#code-image', input:'#code', note:'.error' },
  page:{ box:'#text', loading:'loading failed', title:'h1', pager:'.pager', wrapper:'main' } };
const PARTNER = { 'index.cjs': `'use strict';
module.exports = { api: 1, activate() {
  return { partner: { id: 'reader-a', origin: 'https://reader-a.invalid', SITE: { id: 'reader-a', routes: ['direct'] }, verify: ${JSON.stringify(VERIFY)},
    create() { return {}; }, bookIdOf() { return ''; }, chapterUrl() { return ''; }, nextPage() { return null; }, parsePage() { return {}; } } };
} };
` };

test('the window asks the service for its rules: none without a component, the paired source’s rules with one', async t => {
  const signer = key('t1');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-source-verify-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const novel = require('../services/novel/index.cjs');
  const config = require('../services/source-config.cjs');
  const ask = () => novel.dispatch({ action: 'novel_web_verify_rules' }, { root });
  config.current = config.read(root, { keys: [signer.entry] });
  assert.deepEqual(await ask(), { error: 'WEBNOVEL_SOURCE_DISABLED' });
  install(root, { signer, files: PARTNER });
  config.current = config.read(root, { keys: [signer.entry] });
  assert.deepEqual(await ask(), { origin: 'https://reader-a.invalid/', profile: 'reader-a', title: 'Reader A', captcha: VERIFY.captcha, page: VERIFY.page });
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'services', 'bridge.cjs'), 'utf8'), /case 'novel_web_verify_rules'/, '桌面端经桥接调到这个动作');
});

test('the desktop verifier uses the fetcher’s User-Agent and is registered as a command', () => {
  assert.ok(rust.includes(`pub const USER_AGENT: &str = "${USER_AGENT}";`), 'desktop/src/source_verify.rs 的 USER_AGENT 要和 fetch.cjs 一样');
  const main = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 'main.rs'), 'utf8');
  assert.match(main, /generate_handler!\[[^\]]*source_verify::source_verify/);
  assert.match(rust, /crate::run_service\(root, json!\(\{ "action": "novel_web_verify_rules" \}\)\)/, '规则每次向本地服务要');
});

/* rust 源里的页面脚本原文，规则代进 __RULES__（和 source_verify.rs 的 script() 一样） */
const page = JSON.stringify({ captcha: VERIFY.captcha, page: VERIFY.page });
const script = name => rust.match(new RegExp(`const ${name}: &str = r#"([\\s\\S]*?)"#;`))[1].replace('__RULES__', page);
const submitScript = code => rust.match(/format!\(r#"([\s\S]*?)"#, json!\(code\)\)/)[1]
  .replace(/\{\{/g, '{').replace(/\}\}/g, '}').replace('{}', JSON.stringify(code)).replace('__RULES__', page);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const html = body => ({ type: 'text/html; charset=utf-8', body: Buffer.from(body) });
async function browserFor(t, site) {
  const { startEdge } = require('./library-views-perf.cjs');
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'source-verify-edge-'));
  let browser;
  t.after(async () => {
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Fetch.enable', { patterns: [{ urlPattern: 'https://reader-a.invalid/*' }] });
  browser.on('Fetch.requestPaused', ({ requestId, request }) => {
    const { type, body } = site(request);
    void browser.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: type }], body: body.toString('base64') }).catch(() => {});
  });
  return browser;
}

/* 假验证码站点挂在 https://reader-a.invalid/ 上（CDP 拦请求，本地出页面），页面检查只认这个站点的 https 页面 */
test('the hidden-view page scripts read the captcha, refresh it, and see a wrong and a right code on a local captcha site', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const captcha = (error = '') => `<!doctype html><title>Search</title>${error ? `<p class="error">${error}</p>` : ''}
    <form method="post" action="/search"><img id="code-image" src="/code.png?x=1"><input id="code" name="code"><button>Go</button></form>`;
  let images = 0;
  const browser = await browserFor(t, request => {
    if (request.url.includes('/code.png')) { images++; return { type: 'image/png', body: png }; }
    if (request.method === 'POST') {
      return new URLSearchParams(request.postData || '').get('code') === 'ab12' ? html('<!doctype html><title>Results</title><p>found</p>') : html(captcha('wrong code'));
    }
    return html(captcha());
  });
  /* 和 source_verify.rs 的 settle 一样：反复看，直到不是 loading */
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

  await browser.send('Page.navigate', { url: 'https://reader-a.invalid/search?q=x' });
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
  await browser.send('Page.navigate', { url: 'https://reader-a.invalid/search?q=y' });

  assert.equal((await settle()).state, 'captcha', '新页面加载好了才认');
  assert.equal(await browser.evaluate(submitScript('zz99')), true);
  const wrong = await settle();
  assert.deepEqual([wrong.state, wrong.message], ['captcha', 'wrong code'], '填错了还是验证码，带上站点的提示');

  assert.equal(await browser.evaluate(submitScript('ab12')), true);
  assert.equal((await settle()).state, 'passed');
});

/* 2026-12-08 店主：「原文匹配有问题啊」。有的章节页在浏览器里铺满之后，正文的 <p> 之间混着不显示的重复段落（藏它们的样式规则由脚本
   插进样式表，HTML 上分不出来）。READ_PAGE 只交回页面上实际显示的段落，并打上本地服务认的记号 */
test('reading a chapter page hands back only the paragraphs the page displays, not the hidden duplicates', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const chapter = `<!doctype html><meta charset="utf-8"><title>One</title><style>#text p{margin:.5em 0}</style>
    <h1>第一话</h1><div id="text">
    <p data-a>我们在黄昏时分到达。</p><p data-b>马车停下。</p><p data-c>「你知道那是什么吗？」</p>
    <p data-d><img src="https://reader-a.invalid/files/a.png"></p><p data-e>我们在黄昏时分到达。</p><p data-f>马车停下。</p><p data-g>进入宅邸。</p></div>
    <div class="pager"><a href="/1/2.html">next</a></div>
    <script>
      const sheet = document.head.appendChild(document.createElement('style')).sheet;
      sheet.insertRule('#text p[data-b], #text p[data-e] { position: absolute; transform: scale(0); }');
    </script>`;
  const browser = await browserFor(t, request => request.url.endsWith('.png') ? { type: 'image/png', body: png } : html(chapter));
  await browser.send('Page.navigate', { url: 'https://reader-a.invalid/1/1.html' });
  let got = { state: 'loading' };
  for (let i = 0; i < 60 && got.state !== 'page'; i++) {
    got = await browser.evaluate(script('READ_PAGE')).catch(() => ({ state: 'loading' }));
    if (got.state !== 'page') await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(got.state, 'page');
  const paragraphs = [...got.html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map(m => /<img/.test(m[1]) ? 'img' : m[1]);
  assert.deepEqual(paragraphs, ['我们在黄昏时分到达。', '「你知道那是什么吗？」', 'img', '马车停下。', '进入宅邸。'],
    '藏起来的两段不交回去；显示出来的段落和插图按原来的顺序都在');
  assert.match(got.html, /^<div id="main" data-shown="1"><h1>第一话<\/h1>/, '包在规则给的外层里，带「只有显示出来的段落」的记号和标题');
  assert.match(got.html, /<div class="pager"><a href="\/1\/2\.html">next<\/a><\/div>$/, '页码栏照常交回');
});
