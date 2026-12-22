// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// 网页书源的内置浏览器：MeguLit 以管理员身份运行时启动 Edge、验证后的会话被后台读取沿用、连不上时给出具体原因。
// 用一个假 Chromium（走 CDP 管道）和一个假站点代替真实浏览器与网络。
const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const test = require('node:test');
const vm = require('node:vm');

const SITE = 'https://books.example.org/';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0';
const feed = { metadata: { title: 'Catalog' }, publications: [{ metadata: { title: '空の旅', language: 'ja' }, links: [] }] };

function fakeChromium({ unreachable = {}, elevated = true } = {}) {
  const launches = [];
  const persistent = new Map();
  function spawn(binary, args) {
    const child = new EventEmitter();
    const input = new PassThrough();
    const output = new PassThrough();
    child.stdio = [null, null, null, input, output];
    const headless = args.includes('--headless=new');
    const launch = { args, headless, exited: false, ua: headless ? UA.replace('Chrome/', 'HeadlessChrome/') : UA, session: [] };
    launches.push(launch);
    const profile = args.find(arg => arg.startsWith('--user-data-dir='));
    const exit = () => {
      if (launch.exited) return;
      launch.exited = true;
      setImmediate(() => { child.emit('exit', 0); launch.gone = true; });
    };
    launch.close = exit;
    // 管理员身份启动时，Chromium 会以普通身份重新启动自己，原进程马上退出，调试管道随之关闭。
    if (elevated && !args.includes('--do-not-de-elevate')) { exit(); return child; }
    const jar = () => [...(persistent.get(profile) || []), ...launch.session];
    const page = { href: 'about:blank', origin: 'null', title: '' };
    async function siteFetch(href, init = {}) {
      const cookie = jar().find(item => item.name === 'pass');
      // 站点把验证结果记在会话上，并和通过验证时的 User-Agent 绑定。
      const response = cookie?.value === launch.ua
        ? new Response(JSON.stringify(feed), { status: 200, headers: { 'content-type': 'application/opds+json' } })
        : new Response('<html><title>Just a moment...</title></html>', { status: 403, headers: { 'content-type': 'text/html', 'cf-mitigated': 'challenge' } });
      Object.defineProperty(response, 'url', { value: href });
      launch.lastRequest = { href, accept: init.headers?.Accept };
      return response;
    }
    class DOMParser {
      parseFromString(text) {
        return { title: /<title>(.*?)<\/title>/.exec(text)?.[1] || '', querySelector: () => null, querySelectorAll: () => [] };
      }
    }
    const context = vm.createContext({ fetch: siteFetch, location: page, document: { readyState: 'complete', get title() { return page.title; } },
      AbortSignal, TextDecoderStream, DOMParser, URL, Blob, FileReader: class {} });
    const handlers = {
      'Target.getTargets': () => ({ targetInfos: [{ type: 'page', targetId: 'page-1' }] }),
      'Target.attachToTarget': () => ({ sessionId: 'session-1' }),
      'Browser.getVersion': () => ({ userAgent: launch.ua }),
      'Emulation.setUserAgentOverride': ({ userAgent }) => { launch.ua = userAgent; return {}; },
      'Page.navigate': ({ url }) => {
        const host = new URL(url).hostname;
        if (unreachable[host]) return { frameId: 'f', errorText: unreachable[host] };
        Object.assign(page, { href: url, origin: new URL(url).origin });
        return { frameId: 'f' };
      },
      // like Chromium, a script that throws comes back as exceptionDetails, not as a broken pipe
      'Runtime.evaluate': async ({ expression }) => {
        try { return { result: { value: await vm.runInContext(expression, context) } }; }
        catch (error) { return { exceptionDetails: { text: String(error?.message || error) } }; }
      },
      'Browser.getWindowForTarget': () => ({ windowId: 1 }),
      'Browser.setWindowBounds': ({ bounds }) => { launch.windowState = bounds.windowState; return {}; },
      'Target.activateTarget': () => ({}),
      'Storage.getCookies': () => { launch.cookieReads = (launch.cookieReads || 0) + 1; return { cookies: jar() }; },
      'Storage.setCookies': ({ cookies }) => { launch.session.push(...cookies); return {}; },
      'Storage.clearDataForOrigin': () => ({}),
      'Network.clearBrowserCookies': () => { launch.session = []; persistent.delete(profile); return {}; },
      'Browser.close': () => { exit(); return {}; }
    };
    let packet = '';
    input.setEncoding('utf8');
    input.on('data', text => {
      packet += text;
      for (let index; (index = packet.indexOf('\0')) >= 0;) {
        const message = JSON.parse(packet.slice(0, index));
        packet = packet.slice(index + 1);
        Promise.resolve(handlers[message.method]?.(message.params || {}) ?? {}).then(result => {
          if (!launch.exited) output.write(JSON.stringify({ id: message.id, result }) + '\0');
        });
      }
    });
    return child;
  }
  return { spawn, launches };
}

function fixture(t, options) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-website-browser-'));
  const edge = path.join(root, 'Microsoft/Edge/Application');
  fs.mkdirSync(edge, { recursive: true });
  fs.writeFileSync(path.join(edge, 'msedge.exe'), '');
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive: true });
  const previous = process.env.ProgramFiles;
  process.env.ProgramFiles = root;
  const chromium = fakeChromium(options);
  t.mock.method(childProcess, 'spawn', chromium.spawn);
  const modules = ['../services/browser/session.cjs', '../services/browser/profile.cjs', ...['website-catalog', 'websites'].map(name => '../services/novel/source/' + name + '.cjs')].map(file => require.resolve(file));
  for (const file of modules) delete require.cache[file];
  const websites = require('../services/novel/source/websites.cjs');
  t.after(() => {
    for (const launch of chromium.launches) launch.close();
    for (const file of modules) delete require.cache[file];
    if (previous === undefined) delete process.env.ProgramFiles; else process.env.ProgramFiles = previous;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const call = (operation, fields) => websites.dispatch({ operation, ...fields }, { root, db: null });
  return { call, chromium };
}

async function settle(check) {
  for (let attempt = 0; attempt < 40 && !check(); attempt++) await new Promise(resolve => setTimeout(resolve, 100));
}

async function until(check) {
  await settle(check);
  assert(check());
}

for (const [identity, elevated] of [['管理员', true], ['普通', false]]) test(identity + '身份运行时点「登录或验证」能打开浏览器；验证后关掉窗口，后台浏览沿用同一会话和 User-Agent', async t => {
  const { call, chromium } = fixture(t, { elevated });
  const { site } = await call('save', { name: '用户添加的网页书源', url: SITE, mode: 'system' });
  // 「跟随系统网络」不给 Chromium 任何代理参数，由它读取系统代理设置。
  assert.deepEqual(await call('authenticate', { id: site.id, reason: 'manual' }), { authStatus: 'pending' });
  const visible = chromium.launches.at(-1);
  assert.equal(visible.headless, false);
  assert.equal(visible.windowState, 'normal');
  assert(!visible.args.some(arg => /^--(?:no-)?proxy-server/.test(arg)));
  // 用户在弹出的窗口里过了人机验证：站点下发只在本次会话有效的 cookie，然后用户关掉窗口。
  visible.session.push({ name: 'pass', value: UA, domain: 'books.example.org', path: '/', secure: true, httpOnly: true, session: true });
  const reads = visible.cookieReads || 0;
  // 等 MeguLit 看过一次窗口里的会话（每 2.3 秒一次）再关窗口。
  await settle(() => (visible.cookieReads || 0) > reads);
  visible.close();
  await until(() => visible.gone);
  const result = await call('browse', { id: site.id });
  assert.deepEqual(result.books.map(book => book.title), ['空の旅']);
  assert.equal(result.auth, undefined);
  const hidden = chromium.launches.at(-1);
  assert.equal(hidden.headless, true);
  // 后台浏览的窗口不落在桌面上；给用户看的那个窗口不受影响。
  assert(hidden.args.includes('--window-position=-32000,-32000'));
  assert(!visible.args.includes('--window-position=-32000,-32000'));
  assert.equal(hidden.ua, UA);
  // 退出登录后不再带回这次会话。
  await call('logout', { id: site.id });
  assert.equal((await call('browse', { id: site.id })).auth, 'verify');
});

test('普通身份运行、还没验证时，后台浏览报需要验证，而不是连不上', async t => {
  const { call } = fixture(t, { elevated: false });
  const { site } = await call('save', { url: SITE, mode: 'direct' });
  const result = await call('browse', { id: site.id });
  assert.deepEqual([result.auth, result.error, result.books.length], ['verify', 'NOVEL_WEBSITE_CATALOG_UNAVAILABLE', 0]);
});

test('网站连不上时说明是域名解析、超时、被拒还是代理的问题', async t => {
  const unreachable = { 'dns.example.org': 'net::ERR_NAME_NOT_RESOLVED', 'slow.example.org': 'net::ERR_CONNECTION_TIMED_OUT',
    'reset.example.org': 'net::ERR_CONNECTION_RESET', 'proxy.example.org': 'net::ERR_PROXY_CONNECTION_FAILED' };
  const { call } = fixture(t, { unreachable, elevated: false });
  const { discoverMessages, errorText } = await import('../web/novel-discover.js');
  const expected = { 'dns.example.org': 'NOVEL_WEBSITE_DNS', 'slow.example.org': 'NOVEL_WEBSITE_TIMEOUT',
    'reset.example.org': 'NOVEL_WEBSITE_REFUSED', 'proxy.example.org': 'NOVEL_WEBSITE_PROXY' };
  const shown = {};
  for (const [host, code] of Object.entries(expected)) {
    const { site } = await call('save', { url: 'https://' + host + '/' });
    await assert.rejects(call('authenticate', { id: site.id, reason: 'manual' }), new RegExp('^Error: ' + code + '$'));
    await assert.rejects(call('browse', { id: site.id }), new RegExp('^Error: ' + code + '$'));
    for (const locale of ['zh', 'ja', 'en']) {
      const w = discoverMessages(locale);
      const text = errorText(w, code, w.unavailable);
      assert.notEqual(text, w.unavailable);
      (shown[locale] ||= new Set()).add(text);
    }
  }
  for (const texts of Object.values(shown)) assert.equal(texts.size, 4);
  // 页面迟迟不响应（调试管道超时）也按超时提示。
  for (const locale of ['zh', 'ja', 'en']) {
    const w = discoverMessages(locale);
    assert.equal(errorText(w, 'NOVEL_WEBSITE_BROWSER_TIMEOUT', w.unavailable), w.websiteTimeout);
  }
  assert.match(errorText(discoverMessages('zh'), 'NOVEL_WEBSITE_DNS', ''), /域名解析失败/);
  assert.match(errorText(discoverMessages('zh'), 'NOVEL_WEBSITE_TIMEOUT', ''), /需要代理/);
});
