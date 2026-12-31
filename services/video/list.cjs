// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* M3U 列表：用户自己给的一个地址或文件，里面写着许多视频的名字和地址。每条只记它的名字算出来的编号，要播的时候再从列表里找地址，
   列表换了口令也接得上。列表在外网时，里面的地址也只许在外网（link.cjs）。 */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const local = require('./local.cjs'), link = require('./link.cjs'), names = require('./names.cjs'), places = require('./places.cjs');
const { code } = require('./media-server.cjs');

const PAGE = 60, BYTES = 16 * 1024 * 1024, LINE = 8000, ENTRIES = 50000, FRESH = 10 * 60000, KEPT = 2, HEADER = 'group:';
const isFile = address => !/^https?:/i.test(address);
const word = (value, size) => value.replace(/[\x00-\x1f]+/g, ' ').trim().slice(0, size);
/* 逐个找引号，不用正则：一行几千个字也只走一遍 */
function attribute(line, name) {
  const from = line.indexOf(name + '="'); if (from < 0) return '';
  const start = from + name.length + 2, end = line.indexOf('"', start);
  return end < 0 ? '' : line.slice(start, end);
}
function parse(bytes) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('gb18030').decode(bytes); }
  /* 一整个视频文件里也找得出「一行一行」来 */
  if (/^\s*</.test(text.slice(0, 200)) || text.includes('\0')) throw Error('VIDEO_LIST_FORMAT');
  if (/^#EXT-X-(TARGETDURATION|STREAM-INF|MEDIA-SEQUENCE)/m.test(text.slice(0, 65536))) throw Error('VIDEO_LIST_STREAM');
  const out = [], times = new Map(), marked = /^\ufeff?#EXT(M3U|INF)/m.test(text.slice(0, 65536));
  let about = null, group = '';
  for (let from = 0; from < text.length && out.length < ENTRIES;) {
    let end = text.indexOf('\n', from); if (end < 0) end = text.length;
    const line = end - from > LINE ? '' : text.slice(from, end).trim(); from = end + 1;
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      const comma = line.indexOf(',', line.lastIndexOf('"') + 1);
      about = { name: comma < 0 ? '' : line.slice(comma + 1), group: attribute(line, 'group-title'), logo: attribute(line, 'tvg-logo') }; continue;
    }
    if (line.startsWith('#EXTGRP:')) { group = line.slice(8); continue; }
    if (line[0] === '#') continue;
    const one = { name: word(about?.name || '', 300), group: word(about?.group || group, 200), logo: about?.logo || '', href: line };
    about = null; group = '';
    /* 没写 #EXTM3U 的，只认看着就是地址或视频文件的行 */
    if (!marked && !/^https?:/i.test(line) && !local.isVideo(line)) continue;
    /* 只有 http 和文件；别的协议放不了 */
    if (/^[a-z][a-z\d+.-]+:/i.test(line) && !/^https?:/i.test(line)) continue;
    if (!one.name) try { one.name = word(link.named('', new URL(line, 'http://x/').href) || path.basename(line.split('?')[0]), 300); } catch { continue; }
    if (!one.name) continue;
    /* 同一组里同名的按先后区分 */
    const base = one.group + '\n' + one.name, n = (times.get(base) || 0) + 1; times.set(base, n);
    one.id = crypto.createHash('sha256').update(base + '\n' + n).digest('hex').slice(0, 20);
    out.push(one);
  }
  if (!out.length) throw Error('VIDEO_LIST_FORMAT');
  return out;
}
async function read(address) {
  if (!isFile(address)) {
    const { bytes } = await link.client(address).request(address, { max: BYTES }).catch(error => { throw Error(error.message === 'VIDEO_SUBTITLE_SIZE' ? 'VIDEO_LIST_SIZE' : error.message); });
    return parse(bytes);
  }
  const info = fs.statSync(address, { throwIfNoEntry: false });
  if (!info?.isFile()) throw Error('VIDEO_FILE_MISSING');
  if (info.size > BYTES) throw Error('VIDEO_LIST_SIZE');
  return parse(fs.readFileSync(address));
}
const seen = new Map();
async function open(root, connection, crypt, fresh = false) {
  const had = seen.get(connection);
  if (had && !fresh && Date.now() - had.time < FRESH) return had;
  let address; try { ({ address } = places.config(root, connection, crypt)); } catch (error) { throw code(error); }
  const entries = await read(address), groups = new Map();
  for (const one of entries) { if (!groups.has(one.group)) groups.set(one.group, []); groups.get(one.group).push(one); }
  const book = { time: Date.now(), address, entries, groups, made: new Map() };
  seen.delete(connection); seen.set(connection, book);
  while (seen.size > KEPT) seen.delete(seen.keys().next().value);
  return book;
}
/* 一组里的各集归成一部，算过的留着 */
const worksOf = (book, group) => { if (!book.made.has(group)) book.made.set(group, names.together(book.groups.get(group) || [], '')); return book.made.get(group); };
const find = (book, id) => { const one = book.entries.find(item => item.id === id); if (!one) throw Error('VIDEO_LIST_GONE'); return one; };

async function connect(root, request, crypt) {
  let address = String(request.address || '').trim();
  if (path.isAbsolute(address)) { if (/^[\\/]{2}/.test(address)) throw Error('VIDEO_LIST_ADDRESS'); address = path.normalize(address); }
  else try { address = link.clean(address); } catch { throw Error('VIDEO_LIST_ADDRESS'); }
  await read(address);
  try { const saved = places.save(root, { protocol: 'video-list', address, auth: 'none', allowHttp: true, name: 'M3U' }, crypt, { label: 'M3U', replace: String(request.replace || '') }); seen.delete(saved.id); return saved; } catch (error) { throw code(error); }
}
async function browse(root, { connection, parent = '', cursor = '', query = '', retry = false }, crypt) {
  const book = await open(root, connection, crypt, retry), wanted = names.fold(query), from = Math.max(0, Number(cursor) || 0), group = String(parent).startsWith(HEADER) ? String(parent).slice(HEADER.length) : null;
  const cards = name => worksOf(book, name).map(one => ({ id: one.files[0].id, kind: 'work', title: one.title, season: one.season, count: one.files.length, image: !!one.files[0].logo && !isFile(book.address) }));
  /* 只有一组时直接列出来；有好几组先列组名，没写组的跟在后面 */
  const all = wanted ? [...book.groups.keys()].flatMap(cards).filter(one => names.fold(one.title).includes(wanted))
    : group !== null ? cards(group) : book.groups.size === 1 ? cards([...book.groups.keys()][0])
      : [...[...book.groups.keys()].filter(Boolean).map(name => ({ id: HEADER + name, kind: 'folder', title: name })), ...cards('')];
  return { items: all.slice(from, from + PAGE), next: from + PAGE < all.length ? String(from + PAGE) : '' };
}
async function work(root, { connection, id, locale }, crypt) {
  const book = await open(root, connection, crypt), { group } = find(book, id), one = worksOf(book, group).find(item => item.files.some(file => file.id === id));
  return { work: { key: [connection, group, one.key].join('|'), title: names.titled(one, locale), guess: one.guess, form: one.files.length > 1 ? 'series' : '', source: 'list', ref: { connection, item: id } }, image: id,
    episodes: one.files.map(file => ({ key: file.id, title: file.name, number: file.number, ref: { connection, item: file.id } })) };
}
async function play(root, ref, crypt) {
  const book = await open(root, ref.connection, crypt), one = find(book, ref.item), file = isFile(book.address);
  if (!/^https?:/i.test(one.href) && file) {
    const target = path.resolve(path.dirname(book.address), one.href);
    if (/^[\\/]{2}/.test(one.href) || /^[\\/]{2}/.test(target) || !local.isVideo(target)) throw Error('VIDEO_PATH_INVALID');
    return local.play({ path: target });
  }
  const href = link.clean(new URL(one.href, book.address).href);
  return { streams: [{ label: '', kind: 'file', type: '', client: link.client(href, { base: file ? '' : book.address }), href }], subtitles: [] };
}
async function image(root, { connection, id }, crypt) {
  const book = await open(root, connection, crypt), { logo } = find(book, id);
  if (!logo || isFile(book.address)) return null;
  const href = link.clean(new URL(logo, book.address).href);
  return (await link.client(href, { base: book.address }).request(href, { max: 4 * 1024 * 1024 })).bytes;
}

module.exports = { connect, browse, work, play, image, parse };
