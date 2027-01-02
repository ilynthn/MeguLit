// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 放着小说和漫画的文件服务器（WebDAV、共享文件夹、AList、目录网页、单个文件链接）当书库用：
   列文件夹和取文件用网盘那一份（remote-games/providers.cjs），搜索用资源的本机名单（resources/search.cjs）。 */
const { provider } = require('../../remote-games/providers.cjs');
const search = require('../../resources/search.cjs');
const { error } = require('../../remote-connections.cjs');

const BOOK = /\.(epub|pdf|cbz|zip|txt)$/i, PAGE = 200;
const leaf = path => path.slice(path.lastIndexOf('/') + 1);
/* 普通 zip 分不清是漫画还是别的，只有书的后缀才当书；zip 在漫画文件夹里常见，也列 */
function shown(path, dir) {
  if (dir) return { kind: 'folder', title: leaf(path), target: { path } };
  const ext = BOOK.exec(path)?.[1].toLowerCase();
  return ext ? { kind: 'book', title: leaf(path).slice(0, -ext.length - 1), key: path, file: { path, ext: ext === 'zip' ? 'cbz' : ext } } : null;
}
function open(root, id, config, checkConnection) {
  const settings = config.protocol === 'video-dav' ? { ...config, protocol: 'webdav' } : config;
  return { address: settings.address, protocol: 'files', checkConnection, root, id, source: signal => provider(settings, signal) };
}
async function browse(net, target = {}, query = '') {
  if (query && !target.path) {
    const words = search.wordsOf(query);
    const rows = await search.whole(net.root, net.id, net.source, ([path, dir]) => !dir && BOOK.test(path) && !/\.zip$/i.test(path) && words.every(word => search.fold(leaf(path)).includes(word)));
    return { items: rows.map(([path]) => shown(path, false)) };
  }
  const items = [], source = await net.source(AbortSignal.timeout(20000));
  for await (const item of source.list(target.path || '/')) { const one = shown(item.path, item.dir); if (one) items.push(one); }
  items.sort((a, b) => (a.kind === 'book') - (b.kind === 'book') || a.title.localeCompare(b.title, 'ja', { numeric: true }));
  const from = target.from || 0;
  return { items: items.slice(from, from + PAGE), next: items.length > from + PAGE ? { path: target.path || '/', from: from + PAGE } : null };
}
async function download(net, item, max, onProgress) {
  const signal = AbortSignal.timeout(180000), source = await net.source(signal), path = item.file.path, name = leaf(path);
  const file = await source.file({ path, name, dir: false, size: null });
  if (file.size > max) throw error('SIZE');
  const answer = await file.fetch(file.url, { headers: {}, signal });
  if (!answer.ok) { answer.body.destroy(); throw error('RESPONSE'); }
  const chunks = [];
  let size = 0;
  for await (const chunk of answer.body) {
    size += chunk.length;
    if (size > max) { answer.body.destroy(); throw error('SIZE'); }
    chunks.push(chunk); onProgress?.(size, file.size);
  }
  if (size !== file.size) throw error('NETWORK');
  net.checkConnection();
  return Buffer.concat(chunks, size);
}
module.exports = { open, browse, download };
