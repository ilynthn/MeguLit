// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 读网站的内置浏览器（2026-12-14 店主：不跳系统浏览器，也不要让人觉得 MeguLit 里单开了个浏览器）。会话本身是
   session.cjs；游戏库的清单入口（remote-games，cache/remote-game-sites）和书架的网页（novel/pages.cjs，cache/novel-pages）各用一份：
   - 后台会话（无窗口）打开页面，交给调用方的页面脚本读成 MeguLit 自己的界面（站点规则 site-rules.cjs、readable.cjs）；
   - 窗口只在站点要人机验证 / 登录时出现（完成后自动收回），以及游戏库里要用户在网盘页上点下载、规则读不了的站这两种退路，
     都是无地址栏的 app 窗口，标题写明为什么出现；
   - 窗口里开始的每个下载都由 MeguLit 接管：落到下载目录旁的 .megulit-browser，进度进下载面板，完成后解压入库
     （remote-games/downloads.cjs viaBrowser）。窗口和后台会话各用自己的配置目录，验证或登录后把 cookie 交给后台会话。 */
const fs = require('node:fs'), path = require('node:path');
const { startBrowser } = require('./session.cjs');
const { browserPath, launchArgs, initializeProfile } = require('./profile.cjs');
const { windowTitle } = require('./titles.cjs');

const CHALLENGE = /just a moment|attention required|checking your browser|请稍候|請稍候/i;
const WAIT = { verify:5 * 60000, download:20 * 60000 };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms).unref?.());
class SiteBrowser {
  /* dir: the profiles' folder under MeguLit's cache (one per user of this class); fail: code → the caller's own error;
     downloads:false leaves the window's downloads to the browser (the shelf has nothing to take them into) */
  constructor(root, { start = startBrowser, binary = () => browserPath(), folder, onCapture = () => {}, locale = () => 'zh',
    dir = 'remote-game-sites', fail = code => Error('BROWSER_' + code), downloads = true } = {}) {
    this.root = root; this.start = start; this.binary = binary; this.onCapture = onCapture; this.locale = locale;
    this.error = fail; this.downloads = downloads;
    this.folder = folder || (() => path.join(root, 'cache', dir, 'downloads'));
    this.profiles = { hidden:path.join(root, 'cache', dir, 'hidden'), window:path.join(root, 'cache', dir, 'window') };
    this.hidden = null; this.window = null; this.opening = {}; this.closing = {}; this.queue = Promise.resolve();
    this.captures = new Map(); this.waiters = []; this.cookies = [];
  }
  text(kind, ...values) { return windowTitle(kind, this.locale(), ...values); }
  async session(kind) {
    const current = this[kind];
    if (current && !current.exited()) return current;
    if (this.opening[kind]) return this.opening[kind];
    this.opening[kind] = (async () => {
      await this.closing[kind]; // two browsers cannot hold one profile
      initializeProfile(this.profiles[kind]);
      let binary;
      try { binary = this.binary(); } catch { throw this.error('BROWSER'); }
      const browser = await this.start(binary, launchArgs(this.profiles[kind]), kind === 'window' ? { visible:true, app:true } : { visible:false });
      if (kind === 'hidden' && this.cookies.length) await browser.restoreCookies(this.cookies).catch(() => {});
      /* downloads:false (the shelf): nothing takes the window's downloads, the session only forgets an exited browser */
      if (this.downloads) this.watch(browser);
      else browser.onExit(() => { if (this[kind] === browser) this[kind] = null; });
      this[kind] = browser;
      return browser;
    })();
    try { return await this.opening[kind]; } finally { this.opening[kind] = null; }
  }
  /* close a session without making the caller wait: Edge may take many seconds to exit on a busy PC, and a finished file or an
     answered check has nothing to do with that. Only the next session of the same profile waits (session above). */
  retire(kind) {
    const browser = this[kind];
    if (!browser) return this.closing[kind];
    this[kind] = null;
    const closing = browser.close().catch(() => {}).finally(() => { if (this.closing[kind] === closing) this.closing[kind] = null; });
    return this.closing[kind] = closing;
  }
  /* the download that begins next in this browser belongs to the caller; drop() gives the claim up */
  claim(browser) {
    const waiter = { browser }, claimed = new Promise(resolve => { waiter.take = resolve; });
    this.waiters.push(waiter);
    return { claimed, drop:() => { const i = this.waiters.indexOf(waiter); if (i >= 0) this.waiters.splice(i, 1); } };
  }
  /* the window's downloads: each one is a capture a waiting job claims, or a new job (onCapture) when nobody waits */
  watch(browser) {
    const folder = this.folder();
    fs.mkdirSync(folder, { recursive:true });
    void browser.takeDownloads(folder).catch(() => {});
    browser.on('Browser.downloadWillBegin', ({ guid, url, suggestedFilename }) => {
      let settle;
      const capture = { browser, guid, url, name:String(suggestedFilename || 'download'), file:path.join(folder, guid), received:0, total:0, listeners:new Set(),
        cancel:() => browser.cancelDownload(guid).catch(() => {}) };
      capture.done = new Promise((resolve, reject) => { settle = { resolve, reject }; });
      capture.done.catch(() => {});
      capture.settle = settle;
      this.captures.set(guid, capture);
      const waiting = this.waiters.findIndex(w => w.browser === browser);
      if (waiting >= 0) this.waiters.splice(waiting, 1)[0].take(capture); else this.onCapture(capture);
      if (browser === this.window) void browser.hide().catch(() => {});
    });
    browser.on('Browser.downloadProgress', ({ guid, receivedBytes, totalBytes, state }) => {
      const capture = this.captures.get(guid);
      if (!capture) return;
      capture.received = receivedBytes || 0; capture.total = totalBytes || capture.total;
      for (const listener of capture.listeners) listener(capture);
      if (state === 'completed') { this.captures.delete(guid); capture.settle.resolve(capture); }
      if (state === 'canceled') { this.captures.delete(guid); capture.settle.reject(this.error('CANCELLED')); }
    });
    browser.onExit(() => {
      // only this browser's own: the other session may be downloading while this one finishes closing
      for (const [guid, capture] of this.captures) if (capture.browser === browser) { this.captures.delete(guid); capture.settle.reject(this.error('CANCELLED')); }
      for (const waiter of this.waiters.filter(w => w.browser === browser)) { this.waiters.splice(this.waiters.indexOf(waiter), 1); waiter.take(null); }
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
  /* verify:false — a check that stays throws CHALLENGE instead of popping the window, so the caller can say why first */
  read(url, script, signal, { verify = true } = {}) {
    const run = this.queue.then(() => this.readNow(url, script, signal, verify));
    this.queue = run.catch(() => {});
    return run;
  }
  async readNow(url, script, signal, verify = true) {
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      const browser = await this.session('hidden');
      const result = await browser.navigate(url);
      if (result?.errorText) throw this.error(/PROXY|TUNNEL/.test(result.errorText) ? 'PROXY' : 'NETWORK');
      for (let i = 0; i < 40; i++) {
        if (await browser.evaluate('document.readyState !== "loading" && location.href !== "about:blank"').catch(() => false)) break;
        await sleep(150);
      }
      // a check that passes by itself (Cloudflare's JS check) clears in a few seconds; only one that stays needs the user
      for (let i = 0; i < 16 && await this.challenged(browser); i++) await sleep(750);
      if (await this.challenged(browser)) {
        if (attempt || !verify) throw this.error('CHALLENGE');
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
      throw this.error(browser.exited() ? 'CANCELLED' : 'CHALLENGE');
    } finally {
      if (this.window === browser && !browser.exited() && !this.captures.size) this.retire('window');
    }
  }
  /* a page the user acts on (a network drive share, the resource page when the link needs an account): the first download
     started in the window afterwards belongs to the caller; its progress goes to onProgress */
  async download(url, { title, signal, onProgress = () => {} } = {}) {
    const browser = await this.session('window');
    await browser.title(title || this.text('site', new URL(url).hostname));
    const { claimed, drop } = this.claim(browser);
    await browser.navigate(url);
    await browser.show().catch(() => {});
    let timer, onAbort;
    const capture = await Promise.race([claimed, new Promise((_, reject) => {
      timer = setTimeout(() => { drop(); reject(this.error('TIMEOUT')); }, WAIT.download);
      onAbort = () => { drop(); reject(signal.reason); };
      signal?.addEventListener('abort', onAbort, { once:true });
    })]).catch(e => { this.idle(); throw e; })
      .finally(() => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); });
    if (!capture) throw this.error('CANCELLED');
    return this.follow(capture, { signal, onProgress });
  }
  /* a file the drive hands out directly (a share's own download link): downloaded by the hidden session, no window at all */
  fetchFile(url, { signal, onProgress = () => {} } = {}) {
    let claim;
    const start = this.queue.then(async () => {
      signal?.throwIfAborted();
      const browser = await this.session('hidden');
      claim = this.claim(browser);
      const result = await browser.navigate(url);
      if (result?.errorText && !result.isDownload) { claim.drop(); throw this.error(/PROXY|TUNNEL/.test(result.errorText) ? 'PROXY' : 'NETWORK'); }
    });
    this.queue = start.catch(() => {});
    return start.then(async () => {
      const { claimed, drop } = claim;
      let timer, onAbort;
      const capture = await Promise.race([claimed, new Promise((_, reject) => {
        timer = setTimeout(() => { drop(); reject(this.error('FORMAT')); }, 60000);
        onAbort = () => { drop(); reject(signal.reason); };
        signal?.addEventListener('abort', onAbort, { once:true });
      })]).finally(() => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); });
      if (!capture) throw this.error('CANCELLED');
      return this.follow(capture, { signal, onProgress });
    });
  }
  /* the window goes away once nothing in it belongs to a download any more */
  idle() {
    if (!this.captures.size && !this.waiters.length) this.retire('window');
  }
  async follow(capture, { signal, onProgress = () => {} } = {}) {
    const listener = () => onProgress(capture);
    capture.listeners.add(listener); listener();
    const stop = () => capture.cancel();
    signal?.addEventListener('abort', stop, { once:true });
    try { return await capture.done; }
    finally {
      capture.listeners.delete(listener); signal?.removeEventListener('abort', stop);
      this.idle();
    }
  }
  /* a list entry no rule can read: the site in the window, its downloads still MeguLit's */
  async browse(url) {
    const browser = await this.session('window');
    await browser.title(this.text('site', new URL(url).hostname));
    await browser.navigate(url);
    await browser.show().catch(() => {});
    return { opened:true, url };
  }
  capture(guid) { return this.captures.get(guid) || null; }
  async close() {
    await Promise.all([this.retire('hidden'), this.retire('window')]);
  }
}
module.exports = { SiteBrowser, CHALLENGE };
