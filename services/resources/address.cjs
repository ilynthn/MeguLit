// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 地址怎么算同一个、从文件名看得出什么、导入文件怎么读。全是纯计算，不联网也不碰磁盘。 */
const path = require('node:path');
const { createHash } = require('node:crypto');
const { KINDS } = require('./notes.cjs');

/* 导入导出文件里 type 写的就是这些；aggregate 和 site-index 是本机清单那边的，不从这里加 */
const TYPES = ['website', 'link', 'opds', 'komga', 'lanraragi', 'alist', 'webdav', 'smb', 'http-index', 'jellyfin', 'emby', 'video-list', 'video-service'];
const FORMAT = 1, LIMITS = { bytes: 1024 * 1024, items: 1000, name: 100, address: 2048 };
const fail = code => Error('RESOURCE_' + code);

const VIDEO = /\.(?:mp4|m4v|mkv|webm|mov|avi|ts|m2ts)$/i, BOOK = /\.(?:epub|pdf|txt)$/i, COMIC = /\.(?:cbz|cbr|cb7)$/i, AUDIO = /\.(?:m4b|mp3|m4a|aac|flac|ogg|opus|wav)$/i, GAME = /\.(?:zip|7z|rar|iso|mds|exe|(?:7z|zip)\.001)$/i, LIST = /\.m3u8?$/i;
/* 文件名看得出是哪一类：'' 是看不出 */
const kindOf = name => VIDEO.test(name) ? 'video' : COMIC.test(name) ? 'comic' : BOOK.test(name) ? 'novel' : AUDIO.test(name) ? 'audiobook' : GAME.test(name) ? 'game' : '';
function fromName(address) {
  let name;
  try { name = decodeURIComponent(new URL(address).pathname.split('/').pop()); } catch { return null; }
  if (LIST.test(name)) return { type: 'video-list', kinds: ['video'] };
  const kind = kindOf(name);
  return kind ? { type: 'link', kinds: [kind], name: name.replace(/\.[^.]+$/, '') } : null;
}
/* 自己家里的机器一般没有 https */
const home = host => /^(?:localhost|[^.]+|.*\.(?:local|lan|home)|10\..*|127\..*|192\.168\..*|172\.(?:1[6-9]|2\d|3[01])\..*)$/i.test(host);
/* 用户粘进来的：共享文件夹原样，网址补上协议；带账号密码的不收（账号有自己的格子，写在地址里会被存成明文） */
function typed(value) {
  const text = String(value || '').trim();
  if (!text || text.length > LIMITS.address || /[\x00-\x1f]/.test(text)) throw fail('ADDRESS');
  if (/^\\\\/.test(text)) return text;
  const bare = !/^[a-z][a-z\d+.-]*:\/\//i.test(text), host = text.split(/[/:?#]/)[0];
  if (bare && !/^[\p{L}\p{N}.-]+$/u.test(host)) throw fail('ADDRESS');
  return web(bare ? (home(host) ? 'http://' : 'https://') + text : text);
}
function web(value) {
  let url;
  try { url = new URL(value); } catch { throw fail('ADDRESS'); }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.href.length > LIMITS.address) throw fail('ADDRESS');
  if (url.username || url.password) throw fail('ACCOUNT_IN_ADDRESS');
  url.hash = '';
  return url.href;
}
/* 协议大小写、默认端口、结尾斜杠、www 不算不同；http 和 https、路径、查询都算不同 */
function plain(address) {
  if (/^\\\\/.test(address)) return address.replace(/[\\/]+$/, '').toLowerCase();
  const url = new URL(address);
  return url.protocol + '//' + url.host.replace(/^www\./, '') + url.pathname.replace(/\/+$/, '') + url.search;
}
const family = type => ({ 'video-dav': 'webdav', 'site-index': 'website' })[type] || type;
const digest = text => createHash('sha256').update(text).digest('hex').slice(0, 32);
/* 存进明文的只有加了盐的摘要：地址里可能带口令 */
const keyOf = (salt, type, address) => digest([salt, family(type), plain(address)].join('\n'));
const accountOf = (salt, account) => account ? digest([salt, 'account', account].join('\n')) : '';

/* 用不了的那条照文件里写的给人看：去掉控制符和账号，太长就截断 */
const raw = value => { const text = (typeof value === 'string' ? value : '').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\/\/[^/@\s]*@/, '//…@').trim(); return text.length > 120 ? text.slice(0, 80) + '…' + text.slice(-30) : text; };
/* 导入文件是别人给的：每一条都重新核对，不认识的字段不理，不合格的那条跳过并说明为什么 */
function parse(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > LIMITS.bytes) throw fail('FILE_SIZE');
  let file;
  try { file = JSON.parse(text.replace(/^\ufeff/, '')); } catch { throw fail('FILE'); }
  const rows = Array.isArray(file) ? file : file?.items;
  if (!Array.isArray(rows) || !Array.isArray(file) && file.megulitResources !== FORMAT) throw fail('FILE');
  if (rows.length > LIMITS.items) throw fail('FILE_SIZE');
  return rows.map(row => {
    const name = typeof row?.name === 'string' ? row.name.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, LIMITS.name) : '';
    try {
      if (!row || typeof row !== 'object' || typeof row.address !== 'string') throw fail('ADDRESS');
      if (/^\\\\|^(?!https?:)[a-z][a-z\d+.-]*:/i.test(row.address.trim())) throw fail('SCHEME');
      const address = web(row.address.trim()), guess = fromName(address);
      if (row.type !== undefined && (!TYPES.includes(row.type) || row.type === 'smb')) throw fail('TYPE');
      const type = row.type || guess?.type || 'website', kinds = Array.isArray(row.kinds) ? KINDS.filter(kind => row.kinds.includes(kind)) : [];
      return { name: name || guess?.name || new URL(address).hostname, address, type, kinds: kinds.length ? kinds : guess?.kinds || usual(type),
        open: row.open === 'app' ? 'app' : 'system', disabled: row.disabled === true, login: row.account === true || ['jellyfin', 'emby'].includes(type) };
    } catch (error) { return { name, address: raw(row?.address), problem: /^RESOURCE_/.test(error.message) ? error.message : 'RESOURCE_ADDRESS' }; }
  });
}
/* 连接方式本身就说明了放的是什么；文件服务器和网页看不出，留空由用户选 */
const usual = type => ({ opds: ['novel', 'comic'], komga: ['comic'], lanraragi: ['comic'], jellyfin: ['video'], emby: ['video'], 'video-list': ['video'], 'video-service': ['video'], 'video-dav': ['video'] })[type] || [];

module.exports = { home, TYPES, FORMAT, LIMITS, fail, kindOf, fromName, typed, web, plain, family, keyOf, accountOf, parse, usual, extension: name => path.extname(name).slice(1).toLowerCase() };
