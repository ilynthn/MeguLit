// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 游戏库下载站的内置浏览器（2026-12-14 店主：不跳系统浏览器，也不要让人觉得 MeguLit 里单开了个浏览器）。会话本身是
   services/browser/session.cjs，这里只管游戏库怎么用它：
   - 后台会话（无窗口）替站点规则（site-rules.cjs）打开页面、读列表和资源链接；
   - 窗口只在三种时候出现，都是无地址栏的 app 窗口，标题写明为什么出现：站点要人机验证 / 登录（完成后自动收回）、资源在网盘
     页上要用户点一下下载、规则读不了的站（常用下载站按钮的退路）；
   - 窗口里开始的每个下载都由 MeguLit 接管：落到下载目录旁的 .megulit-browser，进度进下载面板，完成后解压入库
     （downloads.cjs viaBrowser）。窗口和后台会话各用 MeguLit cache 下自己的配置目录，验证或登录后把 cookie 交给后台会话。 */
const fs = require('node:fs'), path = require('node:path');
const { startBrowser } = require('../browser/session.cjs');
const { browserPath, launchArgs, initializeProfile } = require('../browser/profile.cjs');
const { error } = require('../remote-connections.cjs');

const CHALLENGE = /just a moment|attention required|checking your browser|请稍候|請稍候/i;
const WAIT = { verify:5 * 60000, download:20 * 60000 };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms).unref?.());
const words = {
  verify:{ zh:host => `需要在 ${host} 完成验证 · MeguLit`, en:host => `Verify on ${host} · MeguLit`, ja:host => `${host} で認証してください · MeguLit` },
  download:{ zh:(name, code) => `在 MeguLit 中下载：${name}${code ? `（提取码 ${code}）` : ''}`,
    en:(name, code) => `Download in MeguLit: ${name}${code ? ` (code ${code})` : ''}`, ja:(name, code) => `MeguLit でダウンロード：${name}${code ? `（パスワード ${code}）` : ''}` },
  site:{ zh:host => `${host} · MeguLit`, en:host => `${host} · MeguLit`, ja:host => `${host} · MeguLit` }
};

class SiteBrowser {
  constructor(root, { start = startBrowser, binary = () => browserPath(), folder, onCapture = () => {}, locale = () => 'zh' } = {}) {
    this.root = root; this.start = start; this.binary = binary; this.onCapture = onCapture; this.locale = locale;
    this.folder = folder || (() => path.join(root, 'cache', 'remote-game-sites', 'downloads'));
    this.profiles = { hidden:path.join(root, 'cache', 'remote-game-sites', 'hidden'), window:path.join(root, 'cache', 'remote-game-sites', 'window') };
    this.hidden = null; this.window = null; this.opening = {}; this.queue = Promise.resolve();
    this.captures = new Map(); this.waiters = []; this.cookies = [];
  }
  text(kind, ...values) { return (words[kind][this.locale()] || words[kind].zh)(...values); }
  async session(kind) {
    const current = this[kind];
    if (current && !current.exited()) return current;
    if (this.opening[kind]) return this.opening[kind];
    this.opening[kind] = (async () => {
      initializeProfile(this.profiles[kind]);
      let binary;
      try { binary = this.binary(); } catch { throw error('BROWSER'); }
      const browser = await this.start(binary, launchArgs(this.profiles[kind]), kind === 'window' ? { visible:true, app:true } : { visible:false });
      if (kind === 'hidden' && this.cookies.length) await browser.restoreCookies(this.cookies).catch(() => {});
      this.watch(browser);
      this[kind] = browser;
      return browser;
    })();
    try { return await this.opening[kind]; } finally { this.opening[kind] = null; }
  }
  /* the window's downloads: each one is a capture a waiting job claims, or a new job (onCapture) when nobody waits */
  watch(browser) {
    const folder = this.folder();
    fs.mkdirSync(folder, { recursive:true });
    void browser.takeDownloads(folder).catch(() => {});
    browser.on('Browser.downloadWillBegin', ({ guid, url, suggestedFilename }) => {
      let settle;
      const capture = { guid, url, name:String(suggestedFilename || 'download'), file:path.join(folder, guid), received:0, total:0, listeners:new Set(),
        cancel:() => browser.cancelDownload(guid).catch(() => {}) };
      capture.done = new Promise((resolve, reject) => { settle = { resolve, reject }; });
      capture.done.catch(() => {});
      capture.settle = settle;
      this.captures.set(guid, capture);
      const waiter = this.waiters.shift();
      if (waiter) waiter(capture); else this.onCapture(capture);
      if (browser === this.window) void browser.hide().catch(() => {});
    });
    browser.on('Browser.downloadProgress', ({ guid, receivedBytes, totalBytes, state }) => {
      const capture = this.captures.get(guid);
      if (!capture) return;
      capture.received = receivedBytes || 0; capture.total = totalBytes || capture.total;
      for (const listener of capture.listeners) listener(capture);
      if (state === 'completed') { this.captures.delete(guid); capture.settle.resolve(capture); }
      if (state === 'canceled') { this.captures.delete(guid); capture.settle.reject(error('CANCELLED')); }
    });
    browser.onExit(() => {
      for (const [guid, capture] of this.captures) { this.captures.delete(guid); capture.settle.reject(error('CANCELLED')); }
      for (const waiter of this.waiters.splice(0)) waiter(null);
      if (this.window === browser) this.window = null;
      if (this.hidden === browser) this.hidden = null;
    });
  }
  /* a login made in the window goes on with the hidden session: only that site's cookies, and never Cloudflare's clearance,
     which is tied to the browser that solved the check (handed over, it makes the hidden session fail the check for good) */
  async handOver(url) {
    const site = new URL(url).hostname.split('.').slice(-2).join('.');
    const cookies = (await this.window?.cookies().catch(() => null) || [])
      .filter(c => !/^(?:cf_clearance|__cf_bm|_cfuvid|cf_chl_)/.test(c.name) && (c.domain.replace(/^\./, '') === site || c.domain.endsWith('.' + site)));
    if (!cookies.length) return;
    this.cookies = [...this.cookies.filter(c => !cookies.some(n => n.name === c.name && n.domain === c.domain)), ...cookies];
    if (this.hidden && !this.hidden.exited()) await this.hidden.restoreCookies(cookies).catch(() => {});
  }
  /* one page at a time in the hidden session: load url, run the page script, pop the window when the site asks for a check */
  read(url, script, signal) {
    const run = this.queue.then(() => this.readNow(url, script, signal));
    this.queue = run.catch(() => {});
    return run;
  }
  async readNow(url, script, signal) {
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      const browser = await this.session('hidden');
      const result = await browser.navigate(url);
      if (result?.errorText) throw error(/PROXY|TUNNEL/.test(result.errorText) ? 'PROXY' : 'NETWORK');
      for (let i = 0; i < 40; i++) {
        if (await browser.evaluate('document.readyState !== "loading" && location.href !== "about:blank"').catch(() => false)) break;
        await sleep(150);
      }
      // a check that passes by itself (Cloudflare's JS check) clears in a few seconds; only one that stays needs the user
      for (let i = 0; i < 16 && await this.challenged(browser); i++) await sleep(750);
      if (await this.challenged(browser)) {
        if (attempt) throw error('CHALLENGE');
        await this.verify(url, signal);
        continue;
      }
      return browser.evaluate(script, 30000);
    }
  }
  challenged(browser) {
    return browser.evaluate(`${CHALLENGE}.test(document.title) || !!document.querySelector('#challenge-form, #cf-challenge-running, .cf-turnstile')`).catch(() => false);
  }
  /* 人机验证 / 登录: the window shows the page, says why in its title, and goes away by itself once the page is through */
  async verify(url, signal, { done } = {}) {
    const host = new URL(url).hostname;
    const browser = await this.session('window');
    await browser.title(this.text('verify', host));
    await browser.navigate(url);
    await browser.show().catch(() => {});
    const deadline = Date.now() + WAIT.verify;
    try {
      while (Date.now() < deadline && !browser.exited()) {
        signal?.throwIfAborted();
        await sleep(1500);
        const passed = done ? await done(browser) : !(await this.challenged(browser)) &&
          await browser.evaluate('document.readyState === "complete"').catch(() => false);
        if (passed) { await this.handOver(url); return; }
      }
      throw error(browser.exited() ? 'CANCELLED' : 'CHALLENGE');
    } finally {
      if (!browser.exited() && !this.captures.size) await browser.close().catch(() => {});
    }
  }
  /* a page the user acts on (a network drive share, the resource page when the link needs an account): the first download
     started in the window afterwards belongs to the caller; its progress goes to onProgress */
  async download(url, { title, signal, onProgress = () => {} } = {}) {
    const browser = await this.session('window');
    await browser.title(title || this.text('site', new URL(url).hostname));
    let claim;
    const claimed = new Promise(resolve => { claim = resolve; });
    this.waiters.push(claim);
    const drop = () => { const i = this.waiters.indexOf(claim); if (i >= 0) this.waiters.splice(i, 1); };
    await browser.navigate(url);
    await browser.show().catch(() => {});
    let timer, onAbort;
    const capture = await Promise.race([claimed, new Promise((_, reject) => {
      timer = setTimeout(() => { drop(); reject(error('TIMEOUT')); }, WAIT.download);
      onAbort = () => { drop(); reject(signal.reason); };
      signal?.addEventListener('abort', onAbort, { once:true });
    })]).catch(async e => { await this.idle(); throw e; })
      .finally(() => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); });
    if (!capture) throw error('CANCELLED');
    return this.follow(capture, { signal, onProgress });
  }
  /* a file the drive hands out directly (a share's own download link): downloaded by the hidden session, no window at all */
  fetchFile(url, { signal, onProgress = () => {} } = {}) {
    let claim;
    const claimed = new Promise(resolve => { claim = resolve; });
    const drop = () => { const i = this.waiters.indexOf(claim); if (i >= 0) this.waiters.splice(i, 1); };
    const start = this.queue.then(async () => {
      signal?.throwIfAborted();
      const browser = await this.session('hidden');
      this.waiters.push(claim);
      const result = await browser.navigate(url);
      if (result?.errorText && !result.isDownload) { drop(); throw error(/PROXY|TUNNEL/.test(result.errorText) ? 'PROXY' : 'NETWORK'); }
    });
    this.queue = start.catch(() => {});
    return start.then(async () => {
      let timer, onAbort;
      const capture = await Promise.race([claimed, new Promise((_, reject) => {
        timer = setTimeout(() => { drop(); reject(error('FORMAT')); }, 60000);
        onAbort = () => { drop(); reject(signal.reason); };
        signal?.addEventListener('abort', onAbort, { once:true });
      })]).finally(() => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); });
      if (!capture) throw error('CANCELLED');
      return this.follow(capture, { signal, onProgress });
    });
  }
  /* the window goes away once nothing in it belongs to a download any more */
  async idle() {
    if (!this.captures.size && !this.waiters.length) await this.window?.close().catch(() => {});
  }
  async follow(capture, { signal, onProgress = () => {} } = {}) {
    const listener = () => onProgress(capture);
    capture.listeners.add(listener); listener();
    const stop = () => capture.cancel();
    signal?.addEventListener('abort', stop, { once:true });
    try { return await capture.done; }
    finally {
      capture.listeners.delete(listener); signal?.removeEventListener('abort', stop);
      await this.idle();
    }
  }
  /* 常用下载站 a rule cannot read: the site in the window, its downloads still MeguLit's */
  async browse(url) {
    const browser = await this.session('window');
    await browser.title(this.text('site', new URL(url).hostname));
    await browser.navigate(url);
    await browser.show().catch(() => {});
    return { opened:true, url };
  }
  capture(guid) { return this.captures.get(guid) || null; }
  async close() {
    await Promise.all([this.hidden?.close(), this.window?.close()].map(p => p?.catch(() => {})));
  }
}
module.exports = { SiteBrowser, CHALLENGE };
