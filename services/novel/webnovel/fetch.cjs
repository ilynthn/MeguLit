// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 网文抓取层：每个书源一条「线路」清单，按顺序试，第一条通的记下来下次先用。
     proxy  用户在书源设置里填的 HTTP 代理
     direct 本机直连（国内直连 linovelib；在日本或开了全局代理的机器上 syosetu 也能直连）
     relay  MeguLit 自家只读抓取代理（api.megulit.com/novel/fetch，见 docs/novel-relay-proxy.md）
     mirror 评估过、对方同意的第三方反代（目前一个都没有，Novelia 的接口不是公开反代，见 PR 说明）
   礼貌访问：同一站点最多 lanes 条（默认 1 条）请求同时在路上，每条之间留间隔，结果落盘缓存，同一章不重复抓；
   同一个地址同时只抓一次（读当前话和预取下一话撞上时共用）；遇到 429 / 验证页立即停下并提示。
   stale：过期的缓存先拿来用，后台再抓一次换新（目录、作者页这种变得慢的页面），用户不用等网络。 */
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const crypto = require('node:crypto');

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 MeguLit';
const MAX_BODY = 6 * 1024 * 1024;
/* 每个请求默认带的头；书源模块可以按站点覆盖（哔哩轻小说的 Accept-Language 见 linovelib.cjs） */
const DEFAULT_HEADERS = { 'User-Agent': USER_AGENT, 'Accept-Encoding': 'identity', 'Accept-Language': 'ja,zh-CN;q=0.8,en;q=0.5' };

const RELAY = { enabled: true, url: 'https://api.megulit.com/novel/fetch' };
/* 第三方反代：须对方书面同意后才登记在这里 */
const MIRRORS = [];

class RouteError extends Error {
  constructor(code, detail = {}) {
    super(code);
    Object.assign(this, detail);
  }
}

/* encoding：网页按 utf8 读；插图按 base64 读（服务端不落成字符串乱码） */
function httpsTransport(url, { proxy, headers = {}, timeout = 12000, encoding = 'utf8' } = {}) {
  const agent = proxy ? new https.Agent({ proxyEnv: { HTTPS_PROXY: proxy } }) : undefined;
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: 'GET', agent, signal: AbortSignal.timeout(timeout),
      headers: { ...DEFAULT_HEADERS, ...headers },
    }, res => {
      const parts = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_BODY) { res.destroy(Error('WEBNOVEL_RESPONSE_TOO_LARGE')); return; }
        parts.push(chunk);
      });
      res.on('end', () => { agent?.destroy(); resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts).toString(encoding) }); });
      res.on('error', error => { agent?.destroy(); reject(error); });
    });
    req.once('error', error => { agent?.destroy(); reject(error); });
    req.end();
  });
}

/* 返回 null 表示内容可用，否则是失败原因 */
function judge(response) {
  const { status, body = '' } = response;
  if (status === 429) return 'rate';
  if (/<title>\s*(?:Just a moment|Attention Required|搜索验证)/i.test(body) || /cf-chl-|challenge-platform\/h\//.test(body)) return 'challenge';
  if (status === 403 || status === 451) return 'blocked';
  if (status === 404) return 'missing';
  if (status >= 500) return 'server';
  if (status >= 300 && status < 400) return 'redirect';
  if (status !== 200) return 'http';
  return null;
}

function createFetcher({ root, transport = httpsTransport, now = Date.now, sleep = ms => new Promise(r => setTimeout(r, ms)),
  china = require('../../../core/fast-download.cjs').inChina(), relay = RELAY, mirrors = MIRRORS, proxy = '' } = {}) {
  const cacheDir = root ? path.join(root, 'cache', 'novel-web') : '';
  const queues = new Map();
  const lastAt = new Map();
  const preferred = new Map();

  const cacheFile = url => path.join(cacheDir, crypto.createHash('sha1').update(url).digest('hex') + '.json');
  function readCache(url, ttl, stale = false) {
    if (!cacheDir || !ttl) return null;
    try {
      const saved = JSON.parse(fs.readFileSync(cacheFile(url), 'utf8'));
      if (saved.url !== url) return null;
      return now() - saved.at < ttl ? saved : stale ? { ...saved, stale: true } : null;
    } catch { return null; }
  }
  function writeCache(url, body, route) {
    if (!cacheDir) return;
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      const file = cacheFile(url);
      fs.writeFileSync(file + '.tmp', JSON.stringify({ url, at: now(), route, body }));
      fs.renameSync(file + '.tmp', file);
    } catch { /* 缓存写不进去不影响阅读 */ }
  }

  /* 同一 host 分成 lanes 条队列：每条串行并保持最小间隔，新请求排进排队最短的一条 */
  const waiting = new Map();
  function polite(host, gap, task, lanes = 1) {
    let lane = 0;
    for (let i = 1; i < lanes; i++) if ((waiting.get(host + '#' + i) || 0) < (waiting.get(host + '#' + lane) || 0)) lane = i;
    const key = host + '#' + lane;
    waiting.set(key, (waiting.get(key) || 0) + 1);
    const previous = queues.get(key) || Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      const wait = lastAt.has(key) ? lastAt.get(key) + gap - now() : 0;
      if (wait > 0) await sleep(wait);
      try { return await task(); } finally { lastAt.set(key, now()); waiting.set(key, waiting.get(key) - 1); }
    });
    queues.set(key, next);
    return next;
  }

  function routesFor(site, url) {
    const host = new URL(url).hostname;
    const list = [];
    for (const name of site.routes) {
      if (name === 'proxy') list.push(proxy ? { name, proxy } : { name, skip: 'unset' });
      else if (name === 'direct') list.push({ name });
      else if (name === 'relay') list.push(relay.enabled && relay.url ? { name, via: relay.url } : { name, skip: 'not-deployed' });
      else if (name === 'mirror') {
        const mirror = mirrors.find(entry => entry.hosts.includes(host));
        list.push(mirror ? { name, via: mirror.url } : { name, skip: 'none-approved' });
      }
    }
    // 仅目录、正文和第一页搜索可中转，不把图片、外站或深分页的查询发给 Worker。
    const middle = list.find(route => route.name === 'relay');
    if (middle && relay === RELAY) {
      const target = new URL(url);
      const eligible = site.id === 'syosetu' && (target.origin === 'https://ncode.syosetu.com' &&
        /^\/n\d{4}[a-z]{1,3}\/(?:\d{1,6}\/)?$/.test(target.pathname) ||
        target.origin === 'https://api.syosetu.com' && target.pathname === '/novelapi/api/' && !target.searchParams.has('st'));
      if (!eligible) middle.skip = 'unsupported';
      else if (china) {
        list.splice(list.indexOf(middle), 1);
        list.splice(list.findIndex(route => route.name === 'direct'), 0, middle);
      }
    }
    const first = preferred.get(site.id);
    return first ? [...list.filter(route => route.name === first), ...list.filter(route => route.name !== first)] : list;
  }

  async function attempt(route, url, options) {
    const target = route.via ? `${route.via}?url=${encodeURIComponent(url)}` : url;
    const timeout = route.name === 'direct' && options.site.routes[0] !== 'direct' ? 8000 : 15000;
    // 中转全局回源间隔是一秒，不能让预取和多页目录同时抢同一个名额。
    if (route.name === 'relay') return polite('novel-relay', 1050, () => transport(target, { timeout }));
    return transport(target, { proxy: route.proxy || '', headers: options.headers, timeout, ...(options.encoding ? { encoding: options.encoding } : {}) });
  }

  /* 指定 parse 时，返回解析后的 body，只缓存已成功解析的原始响应。 */
  async function get(url, { site, ttl = 0, headers = {}, parse = body => body, encoding, stale = false } = {}) {
    const hit = readCache(url, ttl, stale);
    if (hit) {
      try {
        const body = parse(hit.body);
        /* 过期的先用着，后台换新；换新失败就留着旧的，下次再试 */
        if (hit.stale) fetchOnce(url, { site, headers, parse, encoding }).catch(() => {});
        return { body, route: hit.route, cached: true, ...(hit.stale ? { stale: true } : {}) };
      }
      catch { /* 旧版也缓存过没有正文的 200 响应，按本次请求重新取。 */ }
    }
    const { raw, route } = await fetchOnce(url, { site, headers, parse, encoding });
    return { body: parse(raw), route, cached: false };
  }

  /* 同一地址同时只抓一次：后来的调用方拿同一份原始响应，各自解析 */
  const inflight = new Map();
  function fetchOnce(url, options) {
    const key = url + ' ' + (options.encoding || '');
    if (!inflight.has(key)) {
      const done = () => inflight.delete(key);
      inflight.set(key, fetchNow(url, options).finally(done));
    }
    return inflight.get(key);
  }

  function fetchNow(url, { site, headers, parse, encoding }) {
    const host = new URL(url).hostname;
    return polite(host, site.gap || 1000, async () => {
      const attempts = [];
      for (const route of routesFor(site, url)) {
        if (route.skip) { attempts.push({ route: route.name, state: 'skipped', reason: route.skip }); continue; }
        let response;
        try { response = await attempt(route, url, { site, headers, encoding }); }
        catch (error) {
          attempts.push({ route: route.name, state: 'failed', reason: /timeout|abort/i.test(String(error?.name) + error?.message) ? 'timeout' : 'network' });
          continue;
        }
        const reason = judge(response);
        if (!reason) {
          parse(response.body);
          preferred.set(site.id, route.name);
          writeCache(url, response.body, route.name);
          return { raw: response.body, route: route.name };
        }
        attempts.push({ route: route.name, state: 'failed', reason, status: response.status });
        /* 中转自己的 404（还没部署）、429（每 IP 限流）、503（全站回源间隔）是这条线路不通，换下一条；
           只有 Worker 标明是原站原样转回来的状态码，才按作品不存在或原站限流处理 */
        if (route.name === 'relay' && !response.headers?.['x-megulit-upstream']) { attempts.at(-1).reason = 'relay-' + reason; continue; }
        /* 站点明确拒绝时不换线路硬闯：限流、验证页、作品不存在都直接告诉用户 */
        if (reason === 'rate') throw new RouteError('WEBNOVEL_RATE_LIMIT', { attempts });
        if (reason === 'challenge') throw new RouteError('WEBNOVEL_CHALLENGE', { attempts, url });
        if (reason === 'missing') throw new RouteError('WEBNOVEL_NOT_FOUND', { attempts });
      }
      throw new RouteError('WEBNOVEL_UNREACHABLE', { attempts });
    }, site.lanes || 1);
  }

  return { get, routesFor, preferred };
}

module.exports = { createFetcher, httpsTransport, judge, RouteError, RELAY, MIRRORS, USER_AGENT, DEFAULT_HEADERS };
