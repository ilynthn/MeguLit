// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns/promises');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { SecretStore } = require('../core/secrets.cjs');
const notes = require('./resources/notes.cjs');

const books = ['opds', 'komga', 'lanraragi'];
const games = ['alist', 'webdav', 'smb', 'http-index', 'link', 'site-index', 'website', 'aggregate'];
/* 里面就是一个个文件的：游戏、书、视频都可能放在这里，由用户说这条放哪几类 */
const files = ['alist', 'webdav', 'smb', 'http-index', 'link'];
/* 看视频用的媒体服务器（services/video/media-server.cjs）；登录后的令牌由它给（config.sessionHeaders），密码不随每个请求发 */
const videos = ['jellyfin', 'emby', 'video-dav', 'video-list', 'video-service'];
/* saved combined search connections carry this protocol name in profile.json and the vault; only list, save and load see it */
const STORED_AGGREGATE = 'searchgal';
const stored = protocol => protocol === 'aggregate' ? STORED_AGGREGATE : protocol;
const named = protocol => protocol === STORED_AGGREGATE ? 'aggregate' : protocol;
function siteSupported(address) {
  try { return !!require('./remote-games/site-index.cjs').resolve(address); } catch { return false; }
}
const error = code => Error('HOSTED_' + code);
const profiles = root => path.join(root, 'data', 'remote-connections');
const validId = id => typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);

function settings(value) {
  const { protocol, auth = 'none', username = '', secret = '' } = value;
  if (![...books, ...games, ...videos].includes(protocol)) throw error('ADDRESS');
  let address = String(value.address || '').trim();
  if (protocol === 'smb') {
    // A normal UNC share, using the user's Windows session. Exclude device namespaces and alternate streams.
    if (!/^\\\\[a-z\d_\-\u0080-\uffff][a-z\d._\-\u0080-\uffff]*\\[^\\]+(?:\\[^\\]+)*\\?$/i.test(address) ||
        address.slice(2).split('\\').some(segment => /[/:*?"<>|\x00-\x1f]|[. ]$/.test(segment))) throw error('ADDRESS');
    if (auth !== 'none') throw error('AUTH');
  } else if (protocol === 'video-list' && path.isAbsolute(address) && !/^[\\/]{2}/.test(address)) {
    // An M3U file on this PC; the caller has read it already.
    if (auth !== 'none') throw error('AUTH');
  } else {
    let url;
    try { url = new URL(address); } catch { throw error('ADDRESS'); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) throw error('ADDRESS');
    if (protocol === 'website' || protocol === 'aggregate') {
      if (protocol === 'aggregate' && (url.protocol !== 'https:' || url.search)) throw error('ADDRESS');
      if (auth !== 'none' || username || secret) throw error('AUTH');
    }
    if (protocol === 'http-index' && siteSupported(url.href)) throw error('SITEINDEX');
    if (protocol === 'site-index') {
      if (auth !== 'none' || secret || username) throw error('AUTH');
      if (!siteSupported(url.href)) throw error('ADDRESS');
    }
    address = url.href;
  }
  if (!['none', 'basic', 'key'].includes(auth) || [username, secret].some(s => typeof s !== 'string' || /[\r\n\0]/.test(s)) ||
      (auth === 'basic' && (!username || username.includes(':'))) || (auth !== 'none' && !secret) ||
      (auth === 'key' && ['webdav', 'http-index'].includes(protocol))) throw error('AUTH');
  const label = { website:{zh:'网站',ja:'ウェブサイト',en:'Website'}[value.locale || 'zh'], aggregate:{zh:'聚合搜索',ja:'横断検索',en:'Combined search'}[value.locale || 'zh'], alist:'AList / OpenList', webdav:'WebDAV', smb:'SMB',
    link:{zh:'文件链接',ja:'ファイルのリンク',en:'File link'}[value.locale || 'zh'],
    'http-index':{zh:'HTTP 目录列表',ja:'HTTP ディレクトリ一覧',en:'HTTP directory listing'}[value.locale || 'zh'],
    'site-index':{zh:'网站文件索引',ja:'ウェブサイトのファイル一覧',en:'Website file index'}[value.locale || 'zh'] }[protocol];
  const fallback = label ? label+' · '+(protocol==='smb'?address.slice(2).split('\\')[0]:new URL(address).hostname) : protocol;
  return { name: String(value.name || fallback).trim().slice(0, 100), protocol, address, auth,
    username: auth === 'basic' ? username : '', secret: auth === 'none' ? '' : secret, allowHttp: value.allowHttp === true };
}

function folder(root, id) {
  if (!validId(id)) throw error('LIBRARY');
  return path.join(profiles(root), id);
}
function vault(dir, root, crypt) {
  return new SecretStore(dir, crypt, path.join(root, 'native', 'KeyVault.exe'));
}
/* 这条资源归哪一边用：用户没选内容类型时按连接方式算；选过的以用户选的为准。
   放文件的连接可以同时给几边用，WebDAV 给影视那边时叫 video-dav（services/video/dav.cjs） */
const sides = { books: ['novel', 'comic'], games: ['game'], videos: ['video'] };
const sideOf = protocol => books.includes(protocol) ? 'books' : videos.includes(protocol) ? 'videos' : 'games';
function fits(protocol, kinds, wanted) {
  const side = sideOf(wanted[0]), chosen = kinds.length ? kinds.some(kind => sides[side].includes(kind)) : sideOf(protocol) === side && protocol !== 'link';
  /* 影视那边翻不了的文件服务器、有声书，放在网盘窗口里翻 */
  if (wanted === games && files.includes(protocol) && kinds.some(kind => kind === 'audiobook' || kind === 'video' && protocol !== 'webdav')) return protocol;
  if (wanted.includes(protocol)) return chosen ? protocol : '';
  if (!chosen || !kinds.length) return '';
  if (side === 'books' && wanted === books) return protocol === 'video-dav' ? 'webdav' : files.includes(protocol) ? protocol : '';
  if (protocol === 'webdav' && wanted.includes('video-dav')) return 'video-dav';
  return protocol === 'video-dav' && wanted.includes('webdav') ? 'webdav' : '';
}
/* every：停用的、等登录的、重复的也列，也不按内容类型挑 */
function list(root, protocols, { every = false } = {}) {
  let entries;
  try { entries = fs.readdirSync(profiles(root), { withFileTypes: true }); }
  catch (e) { if (e.code === 'ENOENT') return []; throw error('LIBRARY'); }
  const view = notes.view(root);
  return entries.filter(item => item.isDirectory() && validId(item.name)).flatMap(item => {
    try {
      const profile = JSON.parse(fs.readFileSync(path.join(folder(root, item.name), 'profile.json'))), name = profile.name, protocol = named(profile.protocol), note = view.of(item.name);
      if (every || !protocols) return (!protocols || protocols.includes(protocol)) && (every || notes.active(note)) ? [{ id: item.name, name, protocol }] : [];
      const as = notes.active(note) && fits(protocol, note.kinds, protocols);
      return as ? [{ id: item.name, name, protocol: as }] : [];
    } catch { return []; }
  });
}
function rename(root, id, name) {
  const file = path.join(folder(root, id), 'profile.json');
  let profile;
  try { profile = JSON.parse(fs.readFileSync(file)); } catch { throw error('LIBRARY'); }
  fs.writeFileSync(file + '.tmp', JSON.stringify({ ...profile, name }));
  fs.renameSync(file + '.tmp', file);
}
/* replace：重新登录同一个服务器时沿用原来的编号，写不进去也不删原来的 */
function save(root, input, crypt, replace = '') {
  const config = settings(input), id = replace || randomUUID(), dir = folder(root, id), known = fs.existsSync(dir);
  fs.mkdirSync(dir, { recursive: true });
  try {
    // Even the address may contain an access token. Only the user-chosen label and protocol are public locally.
    vault(dir, root, crypt).set('connection', JSON.stringify({ ...config, protocol: stored(config.protocol) }));
    fs.writeFileSync(path.join(dir, 'profile.json'), JSON.stringify({ name: config.name, protocol: stored(config.protocol) }));
  } catch {
    if (!known) fs.rmSync(dir, { recursive: true, force: true });
    throw error('VAULT');
  }
  notes.added(root, id);
  return { id, name: config.name, protocol: config.protocol };
}
function load(root, id, crypt) {
  const dir = folder(root, id);
  if (!fs.existsSync(path.join(dir, 'profile.json'))) throw error('LIBRARY');
  try {
    const raw = JSON.parse(Object.fromEntries(vault(dir, root, crypt).entries()).connection), saved = { ...raw, protocol: named(raw.protocol) };
    // A saved HTTPS bookmark remains removable even when its optional index is unavailable.
    if (saved.protocol === 'site-index' && !siteSupported(saved.address)) return settings({ ...saved, protocol:'website' });
    return settings(saved);
  }
  catch { throw error('VAULT'); }
}
function remove(root, id) {
  fs.rmSync(folder(root, id), { recursive: true, force: true });
  notes.drop(root, id);
}
function allowHttp(root, id, origin, crypt) {
  const config = load(root, id, crypt);
  if (config.protocol === 'smb' || new URL(config.address).protocol !== 'http:' || new URL(config.address).origin !== origin) throw error('ADDRESS');
  try { vault(folder(root, id), root, crypt).set('connection', JSON.stringify({ ...config, allowHttp:true })); }
  catch { throw error('VAULT'); }
}

const local = new net.BlockList();
for (const [ip, bits] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16]]) {
  local.addSubnet(ip, bits);
}
local.addAddress('::1', 'ipv6');
local.addSubnet('fc00::', 7, 'ipv6');
local.addSubnet('fe80::', 10, 'ipv6');
const localIp = ip => local.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');

function sameOrigin(address, href, base = address) {
  let url;
  try { url = new URL(href, base); } catch { throw error('ADDRESS'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.origin !== new URL(address).origin ||
      url.username || url.password || url.hash) throw error('ORIGIN');
  return url;
}

function hasUrlCredential(url, protocol) {
  if ([...url.searchParams.keys()].some(key => /token|sign|auth|secret|pass|api.?key|credential|^key$|^sig$|^ticket$/i.test(key))) return true;
  if (protocol !== 'opds') return false;
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { throw error('ADDRESS'); }
  // Kavita embeds the API key directly after /api/opds/, including behind a reverse proxy.
  return /\/(?:api\/opds|opds\/v\d+\/key)\/[^/]+/i.test(pathname);
}

// A public site has no account to get wrong: it refused the request, or it is busy.
function refusal(status, publicSite) {
  if (publicSite) return [401, 403].includes(status) ? 'REFUSED' : [429, 503].includes(status) ? 'BUSY' : 'RESPONSE';
  return [401, 403, 429].includes(status) ? 'AUTH' : 'RESPONSE';
}

function client(config, beforeRequest) {
  const origin = new URL(config.address);
  async function stream(href, options = {}, redirects = 0) {
    const url = sameOrigin(config.address, href);
    const { method = 'GET', headers: extra, payload, credentials = true, signal, follow = true } = options;
    const headers = { ...extra };
    if (beforeRequest) {
      await beforeRequest(signal);
      headers['User-Agent']='MeguLit/1.0 (website file index)';
    }
    if (credentials && config.sessionHeaders) Object.assign(headers, config.sessionHeaders());
    else if (credentials && config.protocol !== 'alist') {
      if (config.auth === 'basic') headers.Authorization = 'Basic ' + Buffer.from(config.username + ':' + config.secret).toString('base64');
      if (config.auth === 'key') {
        if (config.protocol === 'lanraragi') headers.Authorization = 'Bearer ' + Buffer.from(config.secret).toString('base64');
        else headers['X-API-Key'] = config.secret;
      }
    }
    const restricted = url.protocol === 'http:' && !config.allowHttp &&
      (config.auth !== 'none' || hasUrlCredential(origin, config.protocol) || hasUrlCredential(url, config.protocol));
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (config.publicOnly && (url.protocol!=='https:' || net.isIP(host))) throw error('ORIGIN');
    if (config.privateOnly && net.isIP(host) && !localIp(host)) throw error('PRIVATE');
    if (restricted && net.isIP(host) && !localIp(host)) throw error('INSECURE');
    // Check the records actually handed to the socket. DNS must not be resolved a second time.
    const lookup = (hostname, options, callback) => {
      dns.lookup(hostname, { all: true, family: options.family || 0 }).then(records => {
        if (config.publicOnly && records.some(r=>localIp(r.address)||/^0\.|^::$/.test(r.address))) { callback(error('ORIGIN')); return; }
        if (config.privateOnly && records.some(record => !localIp(record.address))) { callback(error('PRIVATE')); return; }
        if (!records.length || (restricted && records.some(record => !localIp(record.address)))) {
          callback(error(restricted ? 'INSECURE' : 'NETWORK')); return;
        }
        if (options.all) callback(null, records);
        else callback(null, records[0].address, records[0].family);
      }, () => callback(error('NETWORK')));
    };
    const res = await new Promise((resolve, reject) => {
      const transport = url.protocol === 'https:' ? https : http;
      const req = transport.request(url, { agent: false, method, headers, lookup, signal }, resolve);
      req.setTimeout(30000, () => req.destroy(error('NETWORK')));
      req.on('error', e => reject(signal?.aborted ? signal.reason : ['HOSTED_INSECURE', 'HOSTED_PRIVATE'].includes(e.message) ? e :
        error(/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/.test(e.code || '') ? 'CERT' : 'NETWORK')));
      req.end(payload);
    });
    if (follow && [301, 302, 303, 307, 308].includes(res.statusCode)) {
      res.destroy();
      if (redirects >= 4 || !res.headers.location) throw error('REDIRECT');
      const next = sameOrigin(config.address, res.headers.location, url.href);
      // Do not replay a password or an authenticated mutation at a redirect target.
      if (payload != null && method !== 'PROPFIND') throw error('REDIRECT');
      return stream(next.href, options, redirects + 1);
    }
    return { status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, headers: new Headers(res.headers),
      url: url.href, body: res };
  }
  async function request(href, { body, rawBody, method, headers, max = 4 * 1024 * 1024, accept = '*/*', signal, onProgress } = {}) {
    const payload = body === undefined ? rawBody : JSON.stringify(body);
    const res = await stream(href, { payload, method: method || (payload == null ? 'GET' : 'POST'),
      headers: { Accept: accept, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      signal: signal || AbortSignal.timeout(max > 4 * 1024 * 1024 ? 180000 : 20000) });
    try {
      if (!res.ok) throw Object.assign(error(refusal(res.status, config.publicOnly)), { status: res.status });
      const total = Number(res.headers.get('content-length')) || 0;
      if (total > max) throw error('SIZE');
      onProgress?.(0, total);
      const chunks = [];
      let size = 0;
      for await (const chunk of res.body) {
        size += chunk.length;
        if (size > max) throw error('SIZE');
        chunks.push(chunk);
        onProgress?.(size, total);
      }
      return { bytes: Buffer.concat(chunks, size), url: res.url, type: res.headers.get('content-type') || '' };
    } catch (e) { throw /^HOSTED_[A-Z]+$/.test(e.message) ? e : error('NETWORK'); }
    finally { res.body.destroy(); }
  }
  return { address: config.address, stream, request, async json(href, body, options) {
    const { bytes } = await request(href, { ...options, body, accept: 'application/json' });
    try { return JSON.parse(bytes); } catch { throw error('RESPONSE'); }
  } };
}
module.exports = { siteSupported, hasUrlCredential, client, refusal, settings, list, rename, save, load, remove, allowHttp, sameOrigin, localIp, error, books, games, files, videos };

