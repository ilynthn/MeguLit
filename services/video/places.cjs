// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 用户自己加的来源：Jellyfin / Emby、WebDAV、M3U 列表、照 docs/video-source.md 写的视频服务。地址里可能带口令，都进系统加密存储
   （remote-connections.cjs），明文里只有名字和种类。每种来源给出同一组函数，core.cjs 不用管是哪一种：
   connect(root, request, crypt)、browse / work / image(root, request, crypt)、play(root, ref, crypt, can)，有的还有 resume。 */
const remote = require('../remote-connections.cjs');

const KINDS = { jellyfin: './media-server.cjs', emby: './media-server.cjs', 'video-dav': './dav.cjs', 'video-list': './list.cjs', 'video-service': './video-service.cjs' };
const list = root => remote.list(root, Object.keys(KINDS));
const kind = protocol => { if (!Object.hasOwn(KINDS, protocol)) throw Error('VIDEO_SERVER_ADDRESS'); return require(KINDS[protocol]); };
function of(root, id) {
  const one = list(root).find(item => item.id === id);
  if (!one) throw Error('VIDEO_SERVER_GONE');
  return kind(one.protocol);
}

/* 解开过的地址留在内存里：每翻一页都去解一次太慢 */
const opened = new Map();
function config(root, id, crypt) {
  if (!opened.has(id)) opened.set(id, remote.load(root, id, crypt));
  return opened.get(id);
}
/* 同一个地址、同一个账号再加一次还是原来那条，库里的作品接得上；replace 是换了地址或密码的那一条 */
function save(root, input, crypt, { label, replace = '' }) {
  const next = remote.settings(input), same = remote.list(root, Object.keys(KINDS), { every: true }).filter(one => one.protocol === next.protocol);
  const known = same.find(one => one.id === replace) || same.find(one => { try { const had = config(root, one.id, crypt); return had.address === next.address && had.username === next.username; } catch { return false; } });
  let name = known?.name || label;
  for (let at = 2; !known && same.some(one => one.name === name); at++) name = label + ' ' + at;
  if (known) opened.delete(known.id);
  return remote.save(root, { ...next, name }, crypt, known?.id || '');
}
/* 地址或登录在别处改过了：下次用时重新读 */
function forget(id) { opened.delete(id); require('./media-server.cjs').forget(id); return { forgotten: true }; }
function remove(root, id) {
  forget(id);
  try { remote.remove(root, id); } catch { throw Error('VIDEO_SERVER_GONE'); }
  return { removed: true };
}

module.exports = { list, kind, of, config, save, forget, remove };
