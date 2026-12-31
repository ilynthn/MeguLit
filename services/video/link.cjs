// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 粘贴的视频链接（直链或 m3u8）。链接里常带口令，所以：地址只存在本机加密存储里（和密钥同一套 SecretStore），
   数据库里只有一个编号；报错只用代码，日志、诊断包和页面都拿不到地址。直接连对方服务器，不经过我们的任何服务器。
   照地址原样请求，不伪造来源、不绕任何防护；跳转照跟。 */
const http = require('node:http'), https = require('node:https'), dns = require('node:dns/promises'), net = require('node:net');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const zlib = require('node:zlib'), { pipeline } = require('node:stream');
const { localIp } = require('../remote-connections.cjs');
const { signal } = require('./guard.cjs');
const { SecretStore } = require('../../core/secrets.cjs');

const EXPIRED = [401, 403, 404, 410];
const refused = status => EXPIRED.includes(status) ? 'VIDEO_LINK_EXPIRED' : status === 429 || status >= 500 ? 'VIDEO_LINK_BUSY' : 'VIDEO_LINK_REFUSED';

const here = ip => localIp(ip) || /^0\.|^::$/.test(ip);

function clean(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw Error('VIDEO_LINK_ADDRESS'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.href.length > 8000) throw Error('VIDEO_LINK_ADDRESS');
  url.hash = '';
  return url.href;
}

/* base：网页视频返回的地址用贴进来的那个网页当起点，网页在外网，地址就也只许在外网 */
function client(address, { base = '', refused: refuse = refused } = {}) {
  /* 第一次跳转以后记住落点，拖动时不用每次重新跳；落点失效了再从原地址走一遍 */
  const landed = new Map();
  let outside = null;
  const find = async host => net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : dns.lookup(host, { all: true });
  async function once(href, { method = 'GET', headers, signal }) {
    const url = new URL(href), host = url.hostname.replace(/^\[|\]$/g, '');
    let records;
    try { records = await find(host); if (outside === null && base) outside = !(await find(new URL(base).hostname.replace(/^\[|\]$/g, ''))).every(record => here(record.address)); } catch { throw Error('VIDEO_LINK_OFFLINE'); }
    /* 名字只要有一个外网地址就算外网：一个外网名字顺带登记一个内网地址，不能就此把下面的检查关掉 */
    outside ??= !records.every(record => here(record.address));
    /* 外网的链接和清单不能把播放器引到本机或局域网里去：同时指着外网和内网的名字，只连外网那几个 */
    if (outside) { records = records.filter(record => !here(record.address)); if (!records.length) throw Error('VIDEO_LINK_REFUSED'); }
    const auth = url.username ? 'Basic ' + Buffer.from(decodeURIComponent(url.username) + ':' + decodeURIComponent(url.password)).toString('base64') : '';
    url.username = ''; url.password = '';
    return new Promise((resolve, reject) => {
      const lookup = (_, options, done) => options.all ? done(null, records) : done(null, records[0].address, records[0].family);
      const request = (url.protocol === 'https:' ? https : http).request(url, { agent: false, method, lookup, signal, headers: { 'User-Agent': 'MeguLit', ...headers, ...(auth ? { Authorization: auth } : {}) } }, body => resolve({ status: body.statusCode, headers: new Headers(Object.entries(body.headers).flatMap(([name, item]) => [].concat(item).map(one => [name, one]))), url: href, body }));
      request.setTimeout(20000, () => request.destroy(Error('VIDEO_LINK_OFFLINE')));
      request.on('error', () => reject(signal?.aborted ? signal.reason : Error('VIDEO_LINK_OFFLINE')));
      request.end();
    });
  }
  /* 转到同一台主机上时账号照带，转到别处就不带 */
  const beside = (next, from) => { const to = new URL(next), was = new URL(from); if (to.origin === was.origin && was.username && !to.username) { to.username = was.username; to.password = was.password; } return to.href; };
  async function stream(href, options = {}) {
    let at = landed.get(href) || href;
    for (let step = 0; step < 8; step++) {
      const answer = await once(at, options), next = answer.headers.get('location');
      if ([301, 302, 303, 307, 308].includes(answer.status) && next) { answer.body.destroy(); at = beside(resolve(next, at), at); continue; }
      if (EXPIRED.includes(answer.status) && landed.has(href)) { answer.body.destroy(); landed.delete(href); at = href; continue; }
      if (at !== href && answer.status < 300) landed.set(href, at);
      return answer;
    }
    throw Error('VIDEO_LINK_REFUSED');
  }
  const resolve = (href, base = address) => { try { return clean(new URL(href, base).href); } catch { throw Error('VIDEO_LINK_REFUSED'); } };
  /* 边收边数，压缩过的按解开以后的大小算 */
  async function request(href, { max }) {
    const own = signal(30000), answer = await stream(href, { signal: own }).catch(error => { throw own.aborted ? Error('VIDEO_SOURCE_SLOW') : error; }), chunks = []; let size = 0;
    if (answer.status !== 200 && answer.status !== 206) { answer.body.destroy(); throw Error(refuse(answer.status)); }
    const packed = String(answer.headers.get('content-encoding') || '').toLowerCase(), open = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress }[packed];
    const body = open ? pipeline(answer.body, open(), () => {}) : answer.body;
    try { for await (const chunk of body) { size += chunk.length; if (size > max) throw Error('VIDEO_SUBTITLE_SIZE'); chunks.push(chunk); } }
    catch (error) { throw /^VIDEO_/.test(error?.message) ? error : Error(own.aborted ? 'VIDEO_SOURCE_SLOW' : 'VIDEO_LINK_OFFLINE'); } finally { answer.body.destroy(); }
    return { bytes: Buffer.concat(chunks), headers: answer.headers };
  }
  return { address, stream, request, resolve, refused: refuse };
}

/* 名字：服务器给的文件名，或地址里带视频扩展名的那一段；都没有就空着，由页面用「视频」加日期。口令样子的一长串不拿来当名字 */
function named(disposition, href) {
  const star = /filename\*\s*=\s*[\w-]*'[^']*'([^;]+)/i.exec(disposition || '')?.[1], quoted = /filename\s*=\s*("?)([^";]+)\1/i.exec(disposition || '')?.[2];
  const last = new URL(href).pathname.split('/').pop();
  let name = star || quoted || (/\.(mkv|mp4|m4v|webm|ts|avi|m3u8)$/i.test(last) ? last : '');
  try { name = decodeURIComponent(name); } catch {}
  name = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[\x00-\x1f<>]/g, ' ').trim();
  return /^[A-Za-z0-9_\-+/=]{20,}$/.test(name) || /^(index|playlist|master|video|stream)$/i.test(name) ? '' : name.slice(0, 200);
}

const folder = root => path.join(root, 'data', 'video-links');
const vault = (root, crypt) => new SecretStore(folder(root), crypt, path.join(root, 'native', 'KeyVault.exe'));
const memory = new Map();
/* 同一条链接（或同一个文件、只换了口令）再贴一次还是同一部 */
const file = href => { if (href.includes(' ')) return href; const url = new URL(href); return /\.(mkv|mp4|m4v|webm|ts|avi)$/i.test(url.pathname) ? url.origin + url.pathname : href; };
/* 存不进加密存储（密钥组件坏了）时只留在内存里：这次能看，下次请用户重新贴，不落明文 */
function keep(root, href, crypt) {
  let saved = [];
  try { saved = vault(root, crypt).entries(); } catch {}
  const key = [...memory, ...saved].find(([, value]) => value && file(value) === file(href))?.[0] || 'l' + crypto.randomBytes(8).toString('hex');
  memory.set(key, href);
  try { fs.mkdirSync(folder(root), { recursive: true }); vault(root, crypt).set(key, href); } catch { /* 见上 */ }
  return key;
}
/* 一个播放列表里的各集存在一起，用空格隔开（地址里不会有空格），at 是第几集 */
function address(root, key, crypt, at = 0) { return whole(root, key, crypt).split(' ')[at] || (() => { throw Error('VIDEO_LINK_EXPIRED'); })(); }
function together(hrefs) { const out = []; let size = 0; for (const href of hrefs) { if ((size += href.length + 1) > 9900) break; out.push(href); } return out; }
function whole(root, key, crypt) {
  if (memory.has(key)) return memory.get(key);
  let found;
  try { found = Object.fromEntries(vault(root, crypt).entries())[key]; } catch {}
  if (!found) throw Error('VIDEO_LINK_EXPIRED');
  memory.set(key, found);
  return found;
}

function forget(root, key, crypt) { memory.delete(key); try { vault(root, crypt).set(key, ''); } catch {} }

module.exports = { clean, client, named, keep, together, address, forget, refused };
