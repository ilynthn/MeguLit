// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 聚合搜索 (2026-12-14, approved by the maintainer): one search across the sites a combined search service indexes, through
   the service the user configures (its protocol and where it comes from: THIRD-PARTY.md; none of its code is used). Only the
   keyword is sent. The default address lives in aggregate.json (empty: the user's own connection or the local list gives it).
   The service answers one JSON object per line: {total}, then {progress, result?:{name, color, tags, items, error}} as each
   site finishes, then {done}. This module owns reading that stream into per-site groups, and deciding which results the site
   file index downloads directly (site-index.cjs resolve: an index's file page); the window only asks and draws. */
const { randomUUID } = require('node:crypto');
const connections = require('../remote-connections.cjs');
const siteIndex = require('./site-index.cjs');
const siteRules = require('./site-rules.cjs');
const release = require('./release-name.cjs');
const { archive } = require('./paths.cjs');
const CONFIG = require('./aggregate.json');

/* the README's tag table (标签说明) plus OnlinePlay, which its platform list uses; anything else is not shown */
const TAGS = new Set(['NoReq','Login','LoginPay','LoginRep','SuDrive','NoSplDrive','SplDrive','MixDrive','BTmag','magic','OnlinePlay']);
/* 2026-12-18 店主：要付费的站（服务标 LoginPay 的）从在线搜索里彻底去掉，展开也不显示 */
const PAID = 'LoginPay';
/* a file beside the games that is not one (an index may list README.md next to every folder) */
const NOT_A_WORK = /\.(?:md|txt|url|html?|nfo|jpe?g|png)$/i;
/* a synopsis a site put where the title goes: sentences, not a name */
const SYNOPSIS = name => name.length > 40 && /[。！？]/.test(name);
const LIMIT = { groups:100, items:60, line:1 << 20, wait:10000, idle:120000, total:120000, sessions:4 };

function direct(href) {
  try {
    const { site, base } = siteIndex.resolve(href);
    return base && archive(base.slice(base.lastIndexOf('/') + 1)) ? { site:site.id, host:site.hosts[0], path:'/' + base } : null;
  } catch { return null; }
}
/* the folder a listed file sits in, when the link ends in that file: release-name mends a file name the site cut short */
function folderOf(url, name) {
  try {
    const parts = decodeURIComponent(url.pathname).split('/');
    return parts.at(-1) === name && parts.length > 2 ? parts.at(-2) : undefined;
  } catch { return undefined; }
}
function group(result) {
  if (!result || typeof result.name !== 'string' || !result.name.trim()) return null;
  if (Array.isArray(result.tags) && result.tags.includes(PAID)) return null;
  const items = (Array.isArray(result.items) ? result.items : []).flatMap(item => {
    let url;
    try { url = new URL(item?.url); } catch { return []; }
    if (!['https:','http:'].includes(url.protocol) || url.username || url.password || typeof item.name !== 'string' || !item.name.trim() || NOT_A_WORK.test(item.name.trim()) || SYNOPSIS(item.name.trim())) return [];
    const name = item.name.trim().slice(0, 300);
    return [{ name, url:url.href, direct:!!direct(url.href), ...(workPage(url.href) ? { fetch:true } : {}), release:release.parse(name, { folder:folderOf(url, name) }) }];
  }).slice(0, LIMIT.items);
  const error = typeof result.error === 'string' && result.error.trim() ? result.error.trim().slice(0, 300) : null;
  if (!items.length && !error) return null;
  return { name:result.name.trim().slice(0, 80), tags:(Array.isArray(result.tags) ? result.tags : []).filter(tag => TAGS.has(tag)), items, error };
}

class Aggregate {
  constructor({ address = CONFIG.address } = {}) { this.address = address; this.sessions = new Map(); this.publicFiles = new Set(); }
  host() { try { return new URL(this.address).host; } catch { return String(this.address); } }
  start(query) {
    const keyword = String(query || '').trim().slice(0, 100);
    if (!this.address) throw connections.error('ADDRESS');
    if (!keyword) throw connections.error('FORMAT');
    for (const [id, s] of this.sessions) if (Date.now() - s.at > LIMIT.idle) this.cancel(id);
    if (this.sessions.size >= LIMIT.sessions) this.cancel(this.sessions.keys().next().value);
    const id = randomUUID();
    const s = { groups:[], sent:0, total:null, completed:0, done:false, error:null, at:Date.now(), version:0, seen:0, wake:null, controller:new AbortController() };
    this.sessions.set(id, s);
    void this.read(s, keyword);
    return id;
  }
  changed(s) { s.version++; s.wake?.(); }
  async read(s, keyword) {
    const timer = setTimeout(() => { s.error ??= { code:'TIMEOUT' }; s.controller.abort(); }, LIMIT.total);
    try {
      const base = this.address.replace(/\/?$/, '/');
      const response = await connections.client({ address:base, auth:'none', protocol:'aggregate' }).stream(new URL('gal', base).href, {
        method:'POST', payload:new URLSearchParams({ game:keyword }).toString(), credentials:false, signal:s.controller.signal,
        headers:{ 'Content-Type':'application/x-www-form-urlencoded; charset=utf-8', Accept:'text/event-stream', 'User-Agent':'MeguLit (+https://github.com/ilynthn/MeguLit)' } });
      if (!response.ok) { response.body.destroy(); s.error = { code:'STATUS', status:response.status }; return; }
      let buffer = '', started = false;
      const decoder = new TextDecoder();
      const take = line => {
        const text = line.trim().replace(/^data:\s?/, '');
        if (!text) return;
        let event;
        try { event = JSON.parse(text); } catch { event = null; }
        if (!event || typeof event !== 'object') { if (!started) throw connections.error('RESPONSE'); return; }
        if (!started && !('total' in event)) throw connections.error('RESPONSE');
        started = true;
        if (Number.isSafeInteger(event.total)) s.total = event.total;
        if (Number.isSafeInteger(event.progress?.completed)) s.completed = event.progress.completed;
        const found = event.result && group(event.result);
        if (found && s.groups.length < LIMIT.groups) {
          /* Resolve artwork only for public catalogue titles that hold the search words, so each work of a series gets its
             cover. Never register a user's query or local path. */
          const key = release.fold(keyword);
          for (const item of found.items) {
            const { title, names } = item.release;
            if (title !== item.name && title.normalize('NFKC').toLowerCase() === keyword.normalize('NFKC').toLowerCase()) item.title = title;
            for (const name of names) if (key && release.fold(name).includes(key)) require('../work-store.cjs').rememberPublicWork(name);
          }
          s.groups.push(found);
          for (const item of found.items) if (item.direct) {
            if (this.publicFiles.size >= LIMIT.groups * LIMIT.items) this.publicFiles.delete(this.publicFiles.values().next().value);
            this.publicFiles.add(item.url);
          }
        }
        if (event.done === true) s.done = true;
        this.changed(s);
      };
      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream:true });
        if (buffer.length > LIMIT.line) throw connections.error('RESPONSE');
        const lines = buffer.split('\n'); buffer = lines.pop();
        for (const line of lines) take(line);
        if (s.done) break;
      }
      take(buffer + decoder.decode());
      if (!started) throw connections.error('RESPONSE');
      if (!s.done) s.error ??= { code:'INTERRUPTED' };
    } catch (e) {
      if (!s.error && !s.controller.signal.aborted) s.error = { code:/HOSTED_(RESPONSE|CERT)/.test(e?.message) ? e.message.slice(7) : s.version ? 'INTERRUPTED' : 'NETWORK' };
    } finally {
      clearTimeout(timer); s.controller.abort(); s.done = true; this.changed(s);
    }
  }
  /* long poll: answers as soon as something new arrived (a site finished), or after LIMIT.wait with only the progress */
  async next(id) {
    const s = this.sessions.get(id);
    if (!s || s.wake) throw connections.error('EXPIRED');
    if (s.version === s.seen && !s.done) await new Promise(resolve => { const timer = setTimeout(resolve, LIMIT.wait); s.wake = () => { clearTimeout(timer); resolve(); }; });
    s.wake = null; s.at = Date.now(); s.seen = s.version;
    const groups = s.groups.slice(s.sent); s.sent = s.groups.length;
    if (s.done) this.sessions.delete(id);
    return { groups, total:s.total, completed:s.completed, done:s.done, error:s.error && { ...s.error, host:this.host() }, cursor:s.done ? null : id };
  }
  cancel(id) {
    const s = this.sessions.get(id);
    this.sessions.delete(id);
    if (s) { s.controller.abort(); s.wake?.(); }
    return { cancelled:!!s };
  }
}

/* a direct result is downloaded through the site file index: the site's connection is reused (or added, as its list entry button
   would) and the job joins the existing download queue */
function download(service, href, locale) {
  if (service.sites?.accepted() !== true) throw connections.error('CONSENT');
  const target = direct(String(href || ''));
  if (!target) throw connections.error('ADDRESS');
  const same = ({ id }) => {
    try { const { site, base } = siteIndex.resolve(connections.load(service.root, id, service.crypt).address); return site.id === target.site && !base; }
    catch { return false; }
  };
  const libraryId = connections.list(service.root, ['site-index']).find(same)?.id ||
    connections.save(service.root, { protocol:'site-index', address:'https://' + target.host + '/', name:target.host.replace(/^www\./, ''), auth:'none', locale }, service.crypt).id;
  const name = target.path.slice(target.path.lastIndexOf('/') + 1);
  const work = require('./volumes.cjs').title(name);
  const job = service.downloads.start(libraryId, target.path, { install:true, work });
  // Only a public catalogue result can opt its cleaned title into metadata lookup.
  if (service.aggregate?.publicFiles?.has(href)) require('../work-store.cjs').rememberPublicWork(work);
  return { libraryId, job };
}

/* a work on a site read by rules (site-rules.cjs route), not its front page */
function workPage(href) { const route = siteRules.route(href); return route && route.path !== '/' ? route : null; }
/* which of a work's resources a click downloads: the release the result was listed under (Japanese original or translated; untagged ones next),
   and of those the game rather than a patch, CG pack or save: the largest */
const EXTRA = /补丁|補丁|存档|存檔|全cg|cg包|攻略|原声|原聲|壁纸|\b(?:patch|save|ost|fix)\b/i;
function pickResource(resources, translated) {
  /* a row's tags are the rules' [{ kind }] (site-rules.cjs fields) */
  const has = (r, kind) => !!r.tags?.some(t => t.kind === kind);
  const want = translated ? 'translated' : 'original', other = translated ? 'original' : 'translated';
  const rank = r => has(r, want) ? 0 : 1;
  return resources.filter(r => !EXTRA.test(r.name) && !has(r, other)).sort((a, b) => rank(a) - rank(b) || (b.size || 0) - (a.size || 0))[0] || null;
}
/* a work-page result (2026-12-19 店主：点了就在后台直接下载，不露网页、不跳浏览器): the site's connection is reused or added,
   the work's resources are read in the background session, the one that fits is picked and its first file (split archives bring
   their other parts) joins the download queue like any other job. A resource whose drive hands its files out only on its own
   page (an account, a drive MeguLit does not read) is HOSTED_ACCOUNT: the caller says so instead of opening that page. */
async function fetchWork(service, request) {
  if (service.sites?.accepted() !== true) throw connections.error('CONSENT');
  const route = workPage(String(request.url || ''));
  if (!route) throw connections.error('ADDRESS');
  const same = ({ id }) => {
    try { return route.hosts.includes(new URL(connections.load(service.root, id, service.crypt).address).hostname); } catch { return false; }
  };
  const libraryId = connections.list(service.root, ['site-index']).find(same)?.id ||
    connections.save(service.root, { protocol:'site-index', address:route.address, name:route.name, auth:'none', locale:request.locale }, service.crypt).id;
  const source = await service.open(service.config(libraryId));
  const rows = async key => { const out = []; for await (const row of source.list(key)) out.push(row); return out; };
  const resource = pickResource((await rows(route.path)).filter(r => r.dir), request.translated === true);
  if (!resource) throw connections.error('EMPTY');
  const file = (await rows(resource.path)).find(r => !r.dir && r.kind !== 'page');
  if (!file) throw connections.error('ACCOUNT');
  const work = typeof request.work === 'string' && request.work.trim() ? request.work : resource.name;
  return { libraryId, job:service.downloads.start(libraryId, file.path, { install:true, work, cover:request.cover }) };
}

async function handle(service, request) {
  if (!service.aggregate && request.operation==='aggregate_search' && !request.cursor) {
    let options=service.combinedSearch;
    if (!options) {
      const [saved]=connections.list(service.root,['aggregate']);
      if ((!saved && !service.sources?.search) || !service.sites.accepted()) return { groups:[], total:0, completed:0, done:true, cursor:null, error:null, configured:false };
      options={address:saved ? service.config(saved.id).address : service.sources.search};
    }
    service.aggregate=new Aggregate(options);
  }
  const aggregate=service.aggregate;
  if (!aggregate && request.operation==='aggregate_cancel') return {cancelled:false};
  if (!aggregate && request.operation==='aggregate_search') throw connections.error('EXPIRED');
  const { operation } = request;
  if (operation === 'aggregate_search') {
    const cursor = request.cursor || aggregate.start(request.query);
    return await aggregate.next(cursor);
  }
  if (operation === 'aggregate_cancel') return aggregate.cancel(request.cursor);
  if (operation === 'aggregate_download') return download(service, request.url, request.locale);
  if (operation === 'aggregate_fetch') return await fetchWork(service, request);
  throw connections.error('FORMAT');
}
module.exports = { Aggregate, handle, download, fetchWork, pickResource, direct, group, TAGS, PAID, CONFIG };
