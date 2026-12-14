// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 书架打开网页的唯一出口（2026-12-15 店主：书架的网页也做成 shinnku 那样直接浏览，不跳系统浏览器，也不让人觉得 MeguLit 里单开了
   个浏览器）。书源书页、目录结果、书籍资料里的来源链接、网页书源的书都经这里：
   - read：后台浏览器会话（services/browser/site-browser.cjs，配置目录 cache/novel-pages）打开网页，readable.cjs 读成正文 / 目录 /
     上一页下一页，书架用自己的界面画（web/novel-page-view.js）。成为小说家吧的作品页不读网页，交给书架自己的网文阅读器；
   - verify：站点要人机验证时，界面先说明，再弹无地址栏的验证窗口（标题「需要在 xxx 完成验证」），过了自动关窗回到书架；
   - open：读不出正文也读不出目录的网页才在窗口里打开（退路）。 */
const { SiteBrowser } = require('../browser/site-browser.cjs');
const { interfaceLocale } = require('../browser/titles.cjs');
const { READ } = require('../browser/readable.cjs');

const browsers = new Map();
function browserOf(root, locale, start) {
  let entry = browsers.get(root);
  if (!entry) {
    entry = { locale: 'zh', verifying: new Map(), read: new Map() };
    entry.browser = new SiteBrowser(root, { dir: 'novel-pages', downloads: false, locale: () => entry.locale,
      fail: code => Error('NOVEL_PAGE_' + code), ...(start ? { start } : {}) });
    browsers.set(root, entry);
  }
  entry.locale = interfaceLocale(root, locale);
  return entry;
}

function pageUrl(raw) {
  let url;
  try { url = new URL(String(raw ?? '')); } catch { throw Error('URL_NOT_ALLOWED'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) throw Error('URL_NOT_ALLOWED');
  url.hash = '';
  return url;
}

/* 成为小说家吧的作品页和各话：书架的网文阅读器（novel-web.js）直接读，不显示网页 */
function webNovelRoute(url) {
  if (!/^(?:ncode|novel18)\.syosetu\.com$/.test(url.hostname)) return null;
  const [, id, chapter] = /^\/(n\d{4}[a-z]{1,3})\/(?:(\d{1,5})\/?)?$/i.exec(url.pathname) || [];
  return id ? { kind: 'webnovel', id: id.toLowerCase(), ...(chapter ? { chapter: Number(chapter) } : {}) } : null;
}

const shaped = (result, url) => result?.kind && result.kind !== 'none' ? result : { fallback: true, url: url.href, site: url.hostname };

async function read(root, request, options = {}) {
  const url = pageUrl(request.url);
  const route = request.route !== false && webNovelRoute(url);
  if (route) return { route, url: url.href, site: url.hostname };
  const entry = browserOf(root, request.locale, options.start);
  const host = url.hostname;
  /* 验证窗口里顺手读到的这一页（Cloudflare 的通过凭据只认通过验证的那个浏览器，后台会话拿不到它） */
  const verified = entry.read.get(url.href);
  if (verified) { entry.read.delete(url.href); return verified; }
  const pending = entry.verifying.get(host);
  if (pending?.state === 'pending') return { auth: 'verify', pending: true, url: url.href, site: host };
  if (pending?.state === 'closed') { entry.verifying.delete(host); return { auth: 'verify', closed: true, url: url.href, site: host }; }
  entry.verifying.delete(host);
  try { return shaped(await entry.browser.read(url.href, READ, null, { verify: false }), url); }
  catch (error) {
    if (error.message === 'NOVEL_PAGE_CHALLENGE') return { auth: 'verify', url: url.href, site: host };
    return { error: /^NOVEL_PAGE_[A-Z]+$/.test(error.message) ? error.message : 'NOVEL_PAGE_NETWORK', url: url.href, site: host };
  }
}

/* 验证在后台进行，书架轮询 read：窗口过了验证就在窗口里读这一页，然后关窗 */
function verify(root, request, options = {}) {
  const url = pageUrl(request.url);
  const entry = browserOf(root, request.locale, options.start);
  const host = url.hostname;
  if (entry.verifying.get(host)?.state === 'pending') return { pending: true };
  const job = { state: 'pending' };
  entry.verifying.set(host, job);
  const done = async window => {
    if (await entry.browser.challenged(window)) return false;
    if (!await window.evaluate('document.readyState === "complete"').catch(() => false)) return false;
    const result = await window.evaluate(READ, 30000).catch(() => null);
    if (result) entry.read.set(url.href, shaped(result, url));
    return true;
  };
  entry.browser.verify(url.href, null, { done })
    .then(() => { job.state = 'done'; }, () => { job.state = 'closed'; });
  return { pending: true };
}

/* 退路：读不了的网页在无地址栏的 MeguLit 窗口里打开 */
function open(root, raw, locale, options = {}) {
  const url = pageUrl(raw);
  return browserOf(root, locale, options.start).browser.browse(url.href).then(() => ({ opened: true }));
}

async function close() {
  const entries = [...browsers.values()];
  browsers.clear();
  await Promise.all(entries.map(entry => entry.browser.close()));
}

module.exports = { read, verify, open, close, pageUrl, webNovelRoute };
