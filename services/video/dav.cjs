// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* WebDAV：一层一层翻文件夹，视频按片名归成一部。列目录只认同一个来源；取画面和字幕照地址走，
   网盘常把文件转到别的主机上，跟着去但不带密码，也不许从外网转进局域网（link.cjs）。
   编号就是相对于用户填的地址的路径，数据库里没有主机名和账号。 */
const remote = require('../remote-connections.cjs');
const { webdav } = require('../remote-games/catalogs.cjs');
const local = require('./local.cjs'), link = require('./link.cjs'), names = require('./names.cjs'), places = require('./places.cjs');
const { signal } = require('./guard.cjs');
const { code: told } = require('./media-server.cjs');

const PAGE = 60, BYTES = 8 * 1024 * 1024, FRESH = 60000, KEPT = 6;
const PROPS = '<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>';
const natural = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
const code = error => { const said = told(error); return said.message === 'VIDEO_SERVER_RESPONSE' ? Error('VIDEO_DAV_RESPONSE') : said; };
const refused = status => [401, 403].includes(status) ? 'VIDEO_SERVER_AUTH' : [404, 410].includes(status) ? 'VIDEO_SERVER_GONE' : link.refused(status);

/* 编号来自对方或页面：拼好以后必须还在用户填的那个地址下面 */
function at(address, id) {
  let url;
  try { url = new URL('./' + String(id || ''), address); } catch { throw Error('VIDEO_SERVER_GONE'); }
  if (!url.href.startsWith(address) || url.search || url.hash) throw Error('VIDEO_SERVER_GONE');
  return url;
}
const spoken = part => { try { return decodeURIComponent(part); } catch { return part; } };
/* 一个文件夹里直接放着的东西：[{ id, name, dir }] */
async function read(config, id) {
  const { address } = config, base = at(address, id), own = signal(), found = new Map();
  try {
    const net = remote.client({ ...config, protocol: 'webdav' });
    const { bytes } = await net.request(base.href, { method: 'PROPFIND', headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' }, rawBody: PROPS, max: BYTES, signal: own }).catch(error => { throw own.aborted ? Error('VIDEO_SOURCE_SLOW') : error; });
    for (const { href, dir } of webdav(bytes, base, '/', record => record)) {
      /* 反向代理后面的常把协议和主机写错，只看路径；真正去取时用的永远是用户填的那台主机 */
      let whole; try { whole = new URL(href, base).pathname.replace(/\/$/, ''); } catch { continue; }
      const last = whole.slice(whole.lastIndexOf('/') + 1), name = spoken(last);
      /* 自己那一条、不在这个文件夹里的、藏起来的都不列 */
      if (spoken(whole.slice(0, whole.length - last.length)) !== spoken(base.pathname) || !name || name.startsWith('.')) continue;
      found.set(name, { id: String(id) + last + (dir ? '/' : ''), name, dir: !!dir });
    }
  } catch (error) { throw [404, 410].includes(error.status) ? Error('VIDEO_SERVER_GONE') : code(error); }
  return [...found.values()].sort((a, b) => natural.compare(a.name, b.name));
}
/* 翻下一页、点开一部、开始播都要用同一份目录，不重复去要 */
const seen = new Map();
async function folder(root, connection, id, crypt, fresh = false) {
  const key = connection + '|' + id, had = seen.get(key);
  if (had && !fresh && Date.now() - had.time < FRESH) return had.items;
  let config; try { config = places.config(root, connection, crypt); } catch (error) { throw code(error); }
  const items = await read(config, id);
  seen.delete(key); seen.set(key, { time: Date.now(), items });
  while (seen.size > KEPT) seen.delete(seen.keys().next().value);
  return items;
}
const parentOf = id => String(id).slice(0, String(id).lastIndexOf('/') + 1);
const called = id => spoken(id.replace(/\/$/, '').split('/').pop());
const works = (items, id) => names.together(items.filter(one => !one.dir && local.isVideo(one.name)), called(id));

async function connect(root, request, crypt) {
  const username = String(request.username || '').trim(), password = String(request.password || ''), typed = String(request.address || '').trim();
  let address;
  try { const url = new URL(/^[a-z]+:\/\//i.test(typed) ? typed : 'http://' + typed); if (!url.pathname.endsWith('/')) url.pathname += '/'; if (url.search) throw 0; address = url.href; } catch { throw Error('VIDEO_SERVER_ADDRESS'); }
  const input = { protocol: 'video-dav', address, auth: username ? 'basic' : 'none', username, secret: password, allowHttp: request.allowHttp === true, name: 'WebDAV' };
  try { await read(remote.settings(input), ''); return places.save(root, input, crypt, { label: 'WebDAV', replace: String(request.replace || '') }); } catch (error) { throw code(error); }
}
/* 搜索只在打开的这个文件夹里找：WebDAV 没有搜索，整个盘翻一遍对方受不了 */
async function browse(root, { connection, parent = '', cursor = '', query = '', retry = false }, crypt) {
  const items = await folder(root, connection, parent, crypt, retry || !cursor), wanted = names.fold(query), from = Math.max(0, Number(cursor) || 0);
  const all = [...items.filter(one => one.dir).map(one => ({ id: one.id, kind: 'folder', title: one.name })), ...works(items, parent).map(one => ({ id: one.files[0].id, kind: 'work', title: one.title, season: one.season, count: one.files.length }))]
    .filter(one => !wanted || names.fold(one.title).includes(wanted));
  return { items: all.slice(from, from + PAGE), next: from + PAGE < all.length ? String(from + PAGE) : '' };
}
async function work(root, { connection, id, locale }, crypt) {
  const place = parentOf(id), one = works(await folder(root, connection, place, crypt), place).find(group => group.files.some(file => spoken(file.id) === spoken(id)));
  if (!one) throw Error('VIDEO_SERVER_GONE');
  return { work: { key: [connection, place, one.key].join('|'), title: names.titled(one, locale), guess: one.guess, form: one.files.length > 1 ? 'series' : '', source: 'dav', ref: { connection, item: id } },
    episodes: one.files.map(file => ({ key: file.id, title: local.stem(file.name), number: file.number, ref: { connection, item: file.id } })) };
}
async function play(root, ref, crypt) {
  let config; try { config = places.config(root, ref.connection, crypt); } catch (error) { throw code(error); }
  const href = id => { const url = at(config.address, id); if (config.auth === 'basic') { url.username = encodeURIComponent(config.username); url.password = encodeURIComponent(config.secret); } return url.href; };
  const client = link.client(href(''), { refused }), place = parentOf(ref.item), name = called(ref.item);
  /* 字幕：同一文件夹和常见的字幕子文件夹里同名的。列不出来不影响放 */
  const beside = async () => {
    const items = await folder(root, ref.connection, place, crypt), out = items.filter(one => !one.dir);
    for (const one of items.filter(item => item.dir && local.FOLDERS.has(item.name.toLowerCase())).slice(0, 2)) out.push(...(await folder(root, ref.connection, one.id, crypt)).filter(item => !item.dir));
    return out.filter(one => local.belongs(name, one.name)).slice(0, 40);
  };
  return { streams: [{ label: '', kind: 'file', type: '', client, href: href(ref.item) }],
    subtitles: (await beside().catch(() => [])).map(one => ({ label: one.name, language: '', read: () => client.request(href(one.id), { max: require('./subtitles.cjs').MAX_BYTES }).then(answer => answer.bytes) })) };
}

module.exports = { connect, browse, work, play, image: async () => null };
