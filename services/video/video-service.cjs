// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「视频服务」：使用者自己填的 HTTP 服务，协议见 docs/video-source.md。
   http 只连回环和局域网地址（按真正连上的那个 IP 判断），外面的要用 https；只认同一个来源的地址；返回的东西一律当不可信数据，逐项校验再用。 */
const remote = require('../remote-connections.cjs'), places = require('./places.cjs');

const { code } = require('./media-server.cjs');
const { signal: limited } = require('./guard.cjs');
const PAGE = 60, PROTOCOL = 'megulit-video', VERSION = 1, JSON_BYTES = 1024 * 1024, TIMEOUT = 15000;
const STREAMS = new Set(['mp4', 'webm', 'hls']);
const invalid = () => Error('VIDEO_SERVICE_RESPONSE');

function clean(address) {
  let url;
  try { url = new URL(String(address || '').trim()); } catch { throw Error('VIDEO_SERVICE_ADDRESS'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error('VIDEO_SERVICE_ADDRESS');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}
const client = address => remote.client({ protocol: 'video-service', address, auth: 'none', privateOnly: address.startsWith('http:') });
function connected(root, id, crypt) {
  try { return client(places.config(root, id, crypt).address); } catch (error) { throw code(error); }
}
/* 连不上、超时、不是局域网地址、回了错误，各有各的说法 */
function reason(error) {
  if (/^VIDEO_/.test(error?.message)) return error;
  if (error?.name === 'TimeoutError') return Error('VIDEO_SERVICE_TIMEOUT');
  return Error({ HOSTED_PRIVATE: 'VIDEO_SERVICE_PRIVATE', HOSTED_NETWORK: 'VIDEO_SERVICE_OFFLINE', HOSTED_SIZE: 'VIDEO_SERVICE_SIZE', HOSTED_ORIGIN: 'VIDEO_SERVICE_ORIGIN', HOSTED_REDIRECT: 'VIDEO_SERVICE_ORIGIN' }[error?.message] || 'VIDEO_SERVICE_RESPONSE');
}
async function ask(link, name, query = {}) {
  const url = new URL(name, link.address);
  for (const [key, value] of Object.entries(query)) if (value !== '' && value != null) url.searchParams.set(key, value);
  try {
    const signal = limited(TIMEOUT);
    const { bytes } = await link.request(url.href, { max: JSON_BYTES, accept: 'application/json', signal }).catch(error => { throw signal.aborted ? signal.reason : error; });
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid();
    return data;
  } catch (error) { throw reason(error); }
}

const text = (value, size) => typeof value === 'string' ? value.replace(/[\x00-\x09\x0b-\x1f\x7f]+/g, ' ').trim().slice(0, size) : '';
const line = (value, size) => text(value, size).replace(/\n+/g, ' ');
const key = value => { if (typeof value !== 'string' || !value || value.length > 500 || /[\x00-\x1f]/.test(value)) throw invalid(); return value; };
const list = (value, size) => { if (!Array.isArray(value) || value.length > size) throw invalid(); return value; };
const address = (link, value) => {
  if (typeof value !== 'string' || !value || value.length > 4000) throw invalid();
  try { return remote.sameOrigin(link.address, value).href; } catch { throw Error('VIDEO_SERVICE_ORIGIN'); }
};
/* 地址里可能带口令：给页面的只有来源后面的那一段 */
const inside = (link, value) => { const url = new URL(address(link, value)); return url.pathname + url.search; };
const summary = (link, item) => {
  if (!item || typeof item !== 'object') throw invalid();
  const title = line(item.title, 300);
  if (!title) throw invalid();
  return { id: key(item.id), title, subtitle: line(item.subtitle, 200), year: /^\d{4}$/.test(String(item.year ?? '')) ? String(item.year) : '', cover: item.cover ? inside(link, item.cover) : '' };
};

async function hello(input) {
  const link = client(clean(input)), data = await ask(link, 'manifest');
  if (data.protocol !== PROTOCOL) throw Error('VIDEO_SERVICE_PROTOCOL');
  if (data.version !== VERSION) throw Error('VIDEO_SERVICE_VERSION');
  return { name: line(data.name, 80), address: link.address };
}
async function connect(root, request, crypt) {
  const { name, address } = await hello(request.address);
  try { return places.save(root, { protocol: 'video-service', address, auth: 'none' }, crypt, { label: name || line(request.name, 80) || 'MeguLit', replace: String(request.replace || '') }); } catch (error) { throw code(error); }
}
async function browse(root, { connection, query = '', cursor = '' }, crypt) {
  const link = connected(root, connection, crypt), data = await ask(link, 'search', { q: String(query).slice(0, 200), cursor: String(cursor).slice(0, 500) });
  return { items: list(data.items, 200).slice(0, PAGE).map(item => ({ ...summary(link, item), kind: 'work' })), next: data.next == null || data.next === '' ? '' : key(data.next) };
}
async function work(root, { connection, id }, crypt) {
  const link = connected(root, connection, crypt), data = await ask(link, 'work', { id: key(id) }), info = summary(link, { ...data, id });
  const episodes = list(data.episodes, 3000).map((one, index) => ({ key: key(one?.id), title: line(one.title, 300) || String(index + 1), ref: { connection, work: id, episode: one.id } }));
  if (new Set(episodes.map(one => one.key)).size !== episodes.length) throw invalid();
  return { work: { key: connection + '|' + id, title: info.title, source: 'service', ref: { connection, work: id }, summary: text(data.summary, 4000), year: info.year }, cover: info.cover, episodes };
}
async function play(root, ref, crypt) {
  const link = connected(root, ref.connection, crypt), data = await ask(link, 'play', { work: ref.work, episode: ref.episode });
  const streams = list(data.streams, 20).map(one => {
    if (!STREAMS.has(one?.type)) throw invalid();
    return { label: line(one.label, 40), kind: one.type === 'hls' ? 'hls' : 'file', type: one.type === 'hls' ? 'application/vnd.apple.mpegurl' : 'video/' + one.type, client: link, href: address(link, one.url) };
  });
  if (!streams.length) throw invalid();
  const subtitles = list(data.subtitles ?? [], 60).map(one => {
    if (!one || typeof one !== 'object') throw invalid();
    const href = address(link, one.url);
    return { label: line(one.label, 100), language: /^[a-z]{2,3}(-[a-z0-9]{1,8})*$/i.test(one.language || '') ? one.language.toLowerCase() : '',
      read: () => link.request(href, { max: require('./subtitles.cjs').MAX_BYTES }).then(result => result.bytes, error => { throw reason(error); }) };
  });
  return { streams, subtitles };
}
/* 只取这个服务自己的图，图是不是图由调用方按文件头判断 */
async function image(root, { connection, cover }, crypt) {
  if (!cover) return null;
  const link = connected(root, connection, crypt);
  try { return (await link.request(address(link, cover), { max: 4 * 1024 * 1024, signal: limited(TIMEOUT) })).bytes; } catch (error) { throw reason(error); }
}

module.exports = { PROTOCOL, VERSION, connect, browse, work, play, image };
