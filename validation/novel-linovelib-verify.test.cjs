// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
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

const FIX = path.join(__dirname, 'fixtures', 'novel-web');
const read = name => fs.readFileSync(path.join(FIX, name), 'utf8');
const rust = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 'linovelib_verify.rs'), 'utf8');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const PAGES = {
  'https://ncode.syosetu.com/n4830bu/': 'syosetu-toc.html',
  [`https://www.linovelib.com/authorarticle/${encodeURIComponent('香月美夜')}.html`]: 'linovelib-author.html',
  'https://www.linovelib.com/novel/73.html': 'linovelib-book-73.html',
  'https://www.linovelib.com/novel/73/catalog': 'linovelib-catalog-73.html',
};

test('a linovelib captcha page stops pairing with its address; after the verified session is handed over, the same work pairs', async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-linovelib-verify-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cookies = [];
  const transport = async (url, options) => {
    if (url.startsWith('https://api.syosetu.com/')) return { status: 200, body: read('syosetu-api-search.json') };
    if (/^https:\/\/ncode\.syosetu\.com\/n4830bu\/\?p=\d+$/.test(url)) return { status: 200, body: read('syosetu-toc.html').replace(/<a [^>]*c-pager__item--last[^>]*>[^<]*<\/a>/, '') };
    if (url.startsWith('https://www.linovelib.com/')) {
      cookies.push(options.headers?.Cookie || '');
      if (options.headers?.Cookie !== 'PHPSESSID=verified') return { status: 200, body: read('linovelib-search-captcha.html') };
    }
    return PAGES[url] ? { status: 200, body: read(PAGES[url]) } : { status: 404, body: 'not found' };
  };
  const options = { fetcher: createFetcher({ transport, sleep: async () => {} }), proxy: '' };

  const blocked = await webnovel.work(root, { id: 'n4830bu' }, options);
  assert.equal(blocked.zh, null);
  assert.equal(blocked.zhError?.error, 'WEBNOVEL_CHALLENGE');
  assert.match(blocked.zhError.url, /^https:\/\/www\.linovelib\.com\//, '验证页的地址交给桌面端去开');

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

test('the hidden-view page scripts read the captcha, refresh it, and see a wrong and a right code on a local captcha site', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const { listenWeb, startEdge } = require('./library-views-perf.cjs');
  /* 1×1 的 PNG，当验证码图片 */
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const captcha = (error = '') => read('linovelib-search-captcha.html').replace('<form', `${error ? `<p class="error">${error}</p>` : ''}<form`);
  let images = 0;
  const server = http.createServer((request, response) => {
    if (request.url.startsWith('/checkcode.php')) { images++; return response.writeHead(200, { 'Content-Type': 'image/png' }).end(png); }
    if (request.method === 'POST') {
      let body = '';
      request.on('data', chunk => { body += chunk; });
      request.on('end', () => {
        const code = new URLSearchParams(body).get('search_code');
        if (code === 'ab12') response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'PHPSESSID=verified; HttpOnly' }).end('<!doctype html><title>搜索结果</title><p>无职转生</p>');
        else response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(captcha('验证码错误'));
      });
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(captcha());
  });
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'linovelib-verify-edge-'));
  let browser;
  t.after(async () => {
    server.close();
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  await listenWeb(server);
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/S6/?searchkey=x` });
  /* 和 linovelib_verify.rs 的 settle 一样：反复看，直到不是 loading */
  const settle = async () => {
    for (let i = 0; i < 60; i++) {
      const state = await browser.evaluate(script('INSPECT')).catch(() => ({ state: 'loading' }));
      if (state.state !== 'loading') return state;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return { state: 'timeout' };
  };

  const first = await settle();
  assert.equal(first.state, 'captcha');
  assert.match(first.image, /^data:image\/png;base64,/, '只取验证码图片');
  assert.equal(first.message, '');
  const before = images;
  assert.equal(await browser.evaluate(script('REFRESH')), true);
  assert.equal((await settle()).state, 'captcha');
  assert.ok(images > before, '换一张会重新取图');

  assert.equal(await browser.evaluate(submitScript('zz99')), true);
  const wrong = await settle();
  assert.deepEqual([wrong.state, wrong.message], ['captcha', '验证码错误'], '填错了还是验证码，带上站点的提示');

  assert.equal(await browser.evaluate(submitScript('ab12')), true);
  assert.equal((await settle()).state, 'passed');
});
