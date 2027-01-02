// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { client, sameOrigin, error, refusal } = require('../remote-connections.cjs');
const { remotePath, relativeURL, entry } = require('./paths.cjs');
const { directoryIndex, webdav } = require('./catalogs.cjs');
const davProps = '<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/><D:getcontentlength/><D:getlastmodified/><D:getetag/></D:prop></D:propfind>';

function smb(config) {
  async function resolve(key) {
    const base = await fs.promises.realpath(config.address);
    const file = await fs.promises.realpath(path.join(base, ...remotePath(key).split('/')));
    const relative = path.relative(base, file);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw error('PATH');
    return file;
  }
  return {
    async *list(key) {
      const dir = await resolve(key);
      for (const file of await fs.promises.readdir(dir, { withFileTypes:true })) {
        if (!file.isFile() && !file.isDirectory()) continue;
        const item = entry(key, file.name, file.isDirectory());
        if (item) yield item;
      }
    },
    async file(item) {
      const file = await resolve(item.path), stat = await fs.promises.stat(file);
      if (!stat.isFile()) throw error('PATH');
      return { url:'smb://selected/file', size:stat.size, version:String(stat.mtimeMs), async fetch(_, { headers, signal }) {
        const fh = await fs.promises.open(await resolve(item.path), 'r');
        try {
          const current = await fh.stat();
          if (current.size !== stat.size || current.mtimeMs !== stat.mtimeMs) throw error('CHANGED');
          const range = headers.Range && /^bytes=(\d+)-(\d*)$/.exec(headers.Range);
          const start = range ? Number(range[1]) : 0;
          const end = range?.[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
          const body = fh.createReadStream({ start, end, signal, autoClose:true });
          return { ok:true, status:range ? 206 : 200, headers:{ 'content-range':'bytes '+start+'-'+end+'/'+stat.size, 'content-length':end-start+1 }, body };
        } catch (e) { await fh.close(); throw e; }
      } };
    }
  };
}

// Learn the actual byte length and validator before reserving storage or reopening any .part file.
// info.sign: the link is a presigned GET that expires. HEAD is not signed, and a refused request gets a fresh link once.
/* 2026-12-14: some index files sit in one Backblaze B2 account that every visitor shares, and B2 answers a share of
   all requests with 503 SlowDown ("Your account has made too many requests; try again later") in runs of up to six. A
   public site's 429/503 is asked again after a growing wait (or the wait it names), as B2 and S3 ask clients to do, so one
   busy answer to the size probe or to any piece no longer ends the download. */
const timing = { busyWaits:[1000,2000,4000,8000,16000,32000] };
async function busyRetry(ask, signal) {
  for (let i = 0;; i++) {
    const res = await ask();
    if (![429,503].includes(res.status) || i >= timing.busyWaits.length) return res;
    const named = Number(res.headers.get('retry-after'));
    res.body.destroy();
    await delay(Number.isFinite(named) && named > 0 ? Math.min(named*1000, 60000) : timing.busyWaits[i], null, { signal });
  }
}
async function httpFile(net, url, info, signal) {
  let current = url;
  const get = async options => {
    const ask = () => net.stream(current, { credentials:info.credentials, ...options });
    const send = info.website ? () => busyRetry(ask, options.signal) : ask;
    let res=await send();
    if (info.sign && [401,403].includes(res.status)) {
      res.body.destroy();
      current = await info.sign(options.signal);
      res = await send();
    }
    if (info.website && res.ok && /^(?:text\/html|application\/(?:json|xhtml))/i.test(res.headers.get('content-type')||'')) {
      res.body.destroy(); throw Object.assign(error('REFUSED'),{fatal:true});
    }
    return res;
  };
  let res = info.sign ? null : await get({ method:'HEAD', signal });
  let size = res?.headers.get('content-length');
  if (!res || res.status === 405 || res.status === 501 || (res.ok && size == null)) {
    res?.body.destroy();
    res = await get({ headers:{ Range:'bytes=0-0' }, signal });
    size = res.status === 206 ? /\/(\d+)$/.exec(res.headers.get('content-range') || '')?.[1] : res.headers.get('content-length');
  }
  res.body.destroy();
  if (!res.ok) throw error(refusal(res.status, info.website));
  if (size == null) size = info.size;
  if (size == null || !Number.isSafeInteger(Number(size)) || Number(size) < 0) throw error('SIZE');
  if (info.size != null && Number(size) !== info.size) throw error('CHANGED');
  const etag = res.headers.get('etag'), stamp = res.headers.get('last-modified');
  const condition = etag && !etag.startsWith('W/') ? { 'If-Match':etag } : stamp ? { 'If-Unmodified-Since':stamp } : {};
  return { size:Number(size), version:etag || stamp || info.modified || '', sha256:info.sha256 || '', url,
    async fetch(_, opts) {
      const response = await get({ signal:opts.signal, headers:{ ...opts.headers, ...condition } });
      if (response.status === 412 || etag && response.headers.has('etag') && response.headers.get('etag') !== etag) {
        response.body.destroy(); throw Object.assign(error('CHANGED'), { fatal:true });
      }
      if (response.status === 206) {
        const asked = /^bytes=(\d+)-(\d*)$/.exec(opts.headers.Range || '');
        const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(response.headers.get('content-range') || '');
        if (!asked || !range || Number(range[1]) !== Number(asked[1]) || Number(range[3]) !== Number(size) ||
            Number(range[2]) < Number(range[1]) || Number(range[2]) > (asked[2] ? Number(asked[2]) : Number(size) - 1)) {
          response.body.destroy(); throw Object.assign(error('CHANGED'), { fatal:true });
        }
      }
      return response;
    } };
}

async function provider(config, signal, transport) {
  if (['website','aggregate'].includes(config.protocol)) throw error('ADDRESS');
  if (config.protocol === 'site-index') return require('./site-index.cjs').open(config,signal,httpFile,transport);
  if (config.protocol === 'smb') return smb(config);
  const net = transport || client(config);
  if (config.protocol === 'alist') {
    const post = async (route, body, token) => {
      const res = await net.json(relativeURL(config.address, route), body, { headers:token ? { Authorization:token } : {}, signal });
      if (route === '/api/fs/search' && res.code !== 200 && /^search not available$/i.test(res.message)) throw error('NOINDEX');
      if (res.code !== 200) throw error([401,403].includes(res.code) || route.endsWith('/login') ? 'AUTH' : 'RESPONSE');
      return res.data;
    };
    let token = config.auth === 'key' ? config.secret : '';
    if (config.auth === 'basic') {
      token = (await post('/api/auth/login', { username:config.username, password:config.secret })).token;
      if (!token) throw error('AUTH');
    }
    async function* pages(parent, query) {
      const perPage = 100;
      for (let page = 1; ; page++) {
        const params = query ? { parent, keywords:query, scope:0 } : { path:parent, refresh:false };
        const data = await post(query ? '/api/fs/search' : '/api/fs/list', { ...params, page, per_page:perPage }, token);
        const rows = data?.content || [];
        if (!Array.isArray(rows)) throw error('FORMAT');
        for (const row of rows) {
          const folder = query ? remotePath(row.parent || '/') : parent;
          if (query && parent !== '/' && folder !== parent && !folder.startsWith(parent + '/')) continue;
          const result = entry(folder, row.name, row.is_dir, row.size, row.modified, row.modified);
          if (result) yield result;
        }
        if (!rows.length || (data.has_more ?? (rows.length >= perPage && page * perPage < Number(data.total))) === false) return;
      }
    }
    return { list:key => pages(key), search:pages, async file(item) {
      const data = await post('/api/fs/get', { path:item.path }, token);
      if (data.is_dir || data.name !== item.name) throw error('CHANGED');
      let url;
      try { url = sameOrigin(config.address, data.raw_url || relativeURL(config.address, '/p' + item.path)); }
      catch {
        // Cloud drivers often advertise a third-party direct link. Ask the user's own AList proxy instead.
        url = relativeURL(config.address, '/p' + item.path);
      }
      if (data.sign && !url.searchParams.has('sign')) url.searchParams.set('sign', data.sign);
      const hash = data.hash_info?.sha256 || data.hash_info?.sha256sum || '';
      return httpFile(net, url.href, { size:data.size, modified:data.modified, credentials:false, sha256:/^[a-f\d]{64}$/i.test(hash) ? hash : '' }, signal);
    } };
  }
  /* 一个直接给文件的链接：里面就这一个文件 */
  if (config.protocol === 'link') {
    const url = new URL(config.address);
    let name = url.pathname.split('/').pop();
    try { name = decodeURIComponent(name); } catch { /* 原样用 */ }
    const only = entry('/', name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_'), false);
    if (!only) throw error('ADDRESS');
    return { async *list() { yield only; }, file:() => httpFile(net, url.href, {}, signal) };
  }
  const dav = config.protocol === 'webdav';
  return { async *list(key) {
    const url = relativeURL(config.address, key, true);
    const res = await net.request(url, dav ? { method:'PROPFIND', headers:{ Depth:'1', 'Content-Type':'application/xml; charset=utf-8' }, rawBody:davProps, signal }
      : { accept:'application/json, text/html;q=0.9', signal });
    const items = dav ? webdav(res.bytes, url, key) : directoryIndex(res.bytes, res.type, url, key);
    yield* items;
  }, file:item => httpFile(net, relativeURL(config.address, item.path).href, item, signal) };
}

// An index-less WebDAV/SMB/HTTP server is searched one directory at a time. Yield between directories so callers can page even sparse matches.
async function* browse(source, parent, query) {
  if (query && source.search) {
    try { yield* source.search(parent, query); return; }
    catch (e) { if (e.message !== 'HOSTED_NOINDEX') throw e; }
  }
  const pending = [parent], needle = query.toLowerCase(), seen = new Set(pending);
  for (let i = 0; i < pending.length; i++) {
    for await (const item of source.list(pending[i])) {
      if (needle && item.dir && !seen.has(item.path)) {
        if (seen.size >= 20000) throw error('LIMIT');
        pending.push(item.path); seen.add(item.path);
      }
      if (!needle || item.name.toLowerCase().includes(needle)) yield item;
    }
    yield null;
  }
}
module.exports = { provider, browse, smb, httpFile, _timing:timing };
