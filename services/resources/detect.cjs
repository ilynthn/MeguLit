// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 这个地址是什么：先看写法和文件名，再匿名问几个公开的版本接口，最后交给 remote-games/detect.cjs 认网盘和目录。
   问的时候一律不带账号密码；对不上任何一种但确实是网页的，当网页。 */
const connections = require('../remote-connections.cjs');
const games = require('../remote-games/detect.cjs');
const { fail, fromName } = require('./address.cjs');

const ASK = 5000, HEAD = 64 * 1024;
const json = bytes => { try { return JSON.parse(bytes); } catch { return null; } };
/* 一次匿名请求：{ status, type, bytes } ；连不上给 { error } */
async function ask(address, route, accept, allowHttp) {
  const signal = AbortSignal.timeout(ASK);
  try {
    const net = connections.client({ protocol: 'website', address, auth: 'none', allowHttp }), base = address.replace(/[?#].*$/, '').replace(/\/?$/, '/');
    const answer = await net.stream(route == null ? address : new URL(route, base).href, { headers: { Accept: accept }, signal }), chunks = [];
    let size = 0;
    try { for await (const chunk of answer.body) { chunks.push(chunk); size += chunk.length; if (size >= HEAD) break; } } finally { answer.body.destroy(); }
    return { status: answer.status, ok: answer.ok, type: answer.headers.get('content-type') || '', login: answer.headers.has('www-authenticate'), bytes: Buffer.concat(chunks) };
  } catch (error) { return { status: 0, type: '', bytes: Buffer.alloc(0), error: signal.aborted ? 'HOSTED_NETWORK' : error.message }; }
}
async function probe(address, allowHttp = false) {
  const look = route => ask(address, route, 'application/json', allowHttp).then(answer => answer.ok ? json(answer.bytes) : null);
  const [page, media, emby, claim, info] = await Promise.all([ask(address, null, 'application/atom+xml, application/opds+json, text/html;q=0.9, */*;q=0.5', allowHttp), look('System/Info/Public'), look('emby/System/Info/Public'), look('api/v1/claim'), look('api/info')]);
  const server = [media, emby].find(one => one && typeof one.Id === 'string' && typeof one.Version === 'string');
  if (server) return { type: /jellyfin/i.test(server.ProductName || '') ? 'jellyfin' : 'emby', login: true };
  if (claim && typeof claim.isClaimed === 'boolean') return { type: 'komga', login: true };
  if (info && (info.version_name || info.archives_per_page) && info.version) return { type: 'lanraragi', login: true };
  const head = page.bytes.toString('utf8');
  if (page.ok && (/<feed[\s>]/.test(head.slice(0, 2000)) && head.includes('http://www.w3.org/2005/Atom') || /application\/opds\+json/i.test(page.type))) return { type: 'opds', login: false };
  if (page.status === 401 && /\/opds(?:\/|$|\?)/i.test(address)) return { type: 'opds', login: true };
  return { page };
}
/* auto(remoteGames, request) → { type, kinds?, name?, login?, config? }；config 是已经试过能列文件的那份 */
async function auto(remoteGames, request) {
  const { address } = request, secret = request.secret || '';
  if (/^\\\\/.test(address)) return { type: 'smb', config: await games.detect(remoteGames, { address }) };
  const named = fromName(address);
  if (named) return named;
  const host = new URL(address).hostname, known = require('../source-config.cjs').current.indexes.some(one => one.hosts.includes(host));
  if (!known) {
    const found = await probe(address, request.allowHttp === true);
    if (found.type) return found.login && secret ? { ...found, login: false } : found;
    /* 先交代清楚再认网盘：连都连不上就不用一种一种试了 */
    if (/HOSTED_(NETWORK|CERT|INSECURE)/.test(found.page.error || '')) throw Error(found.page.error);
    /* 要登录的页面，没填账号时先问账号；普通网页拒绝自动访问时只给 403，没有登录头 */
    if (found.page.login && !secret) return { type: 'webdav', login: true };
  }
  try {
    const config = await games.detect(remoteGames, { address, auth: request.auth, username: request.username, secret, allowHttp: request.allowHttp });
    return { type: config.protocol, config };
  } catch (error) {
    if (/HOSTED_(INSECURE|CERT|CONSENT|NETWORK)/.test(error.message) || secret && /HOSTED_AUTH/.test(error.message)) throw error;
    if (secret) throw fail('NOT_MATCHED');
    return { type: 'website' };
  }
}
/* 用户自己指定了类型：只按那一种试 */
async function files(remoteGames, type, request) {
  const config = remoteGames.authorize(connections.settings({ protocol: type, address: request.address, auth: request.auth, username: request.username, secret: request.secret, allowHttp: request.allowHttp }));
  const source = await remoteGames.open(config, AbortSignal.timeout(20000));
  for await (const row of source.list('/')) { void row; break; }
  return config;
}
module.exports = { auto, files, probe };
