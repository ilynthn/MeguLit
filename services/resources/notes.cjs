// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 用户给每条资源记下的事：叫什么、放哪几类、停没停用、网页用哪个浏览器开、怎么来的。
   地址和账号不在这里，还在原来的地方（remote-connections.cjs 的加密存储、novel-websites.json）；这份只按编号记，原来的存储一个字不改。
   第一次写这份文件时，当时已经有的连接都记成「以前加的」，网页照旧在 MeguLit 里打开；之后没有经过 MeguLit 就出现的，是外部写进配置的。 */
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const KINDS = ['game', 'novel', 'comic', 'video', 'audiobook'];
const ORIGINS = ['manual', 'import', 'config', 'earlier'];
const fileOf = root => path.join(root, 'data', 'config', 'resources.json');

/* null：还没有这份文件；unread：有，但读不懂 */
function load(root) {
  let text;
  try { text = fs.readFileSync(fileOf(root), 'utf8'); } catch (error) { return error.code === 'ENOENT' ? null : { unread: true, items: {} }; }
  try {
    const saved = JSON.parse(text);
    if (saved?.version === 1 && saved.items && typeof saved.items === 'object' && !Array.isArray(saved.items)) return { version: 1, salt: String(saved.salt || ''), items: saved.items };
  } catch { /* 写坏了 */ }
  return { unread: true, items: {} };
}
function clean(note, earlier) {
  const one = note && typeof note === 'object' ? note : {}, origin = ORIGINS.includes(one.origin) ? one.origin : earlier ? 'earlier' : 'config';
  const kinds = Array.isArray(one.kinds) ? KINDS.filter(kind => one.kinds.includes(kind)) : [];
  return { name: typeof one.name === 'string' ? one.name.slice(0, 100) : '', kinds, disabled: one.disabled === true, login: one.login === true, origin,
    open: ['app', 'system'].includes(one.open) ? one.open : origin === 'earlier' ? 'app' : 'system',
    copyOf: typeof one.copyOf === 'string' ? one.copyOf : '', key: typeof one.key === 'string' ? one.key : '', account: typeof one.account === 'string' ? one.account : '', added: Number(one.added) || 0 };
}
/* 一次读完，按编号问 */
function view(root) {
  const saved = load(root), earlier = !saved || saved.unread === true;
  return { of: id => clean(saved && Object.hasOwn(saved.items, id) ? saved.items[id] : null, earlier), salt: saved?.salt || '', ids: Object.keys(saved?.items || {}) };
}
/* 停用的、等着登录的、和另一条重复的，都不拿去用 */
const active = note => !note.disabled && !note.login && !note.copyOf;

function existing(root) {
  const ids = [];
  try { for (const one of fs.readdirSync(path.join(root, 'data', 'remote-connections'), { withFileTypes: true })) if (one.isDirectory()) ids.push(one.name); } catch { /* 没加过 */ }
  try { for (const one of JSON.parse(fs.readFileSync(path.join(root, 'data', 'config', 'novel-websites.json'), 'utf8'))) if (typeof one?.id === 'string') ids.push(one.id); } catch { /* 没加过 */ }
  return ids;
}
/* change(items)：改好再整份换上去，写到一半断电也还是旧的那份。读不懂的旧文件先留一份在旁边 */
function write(root, change, { fresh = '' } = {}) {
  const file = fileOf(root);
  let saved = load(root);
  if (saved?.unread) { try { fs.copyFileSync(file, file + '.unread-' + Date.now()); } catch { throw Error('RESOURCE_SAVE'); } }
  if (!saved || saved.unread) saved = { version: 1, salt: randomBytes(16).toString('hex'), items: Object.fromEntries(existing(root).filter(id => id !== fresh).map(id => [id, { origin: 'earlier', open: 'app' }])) };
  change(saved.items);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(saved, null, 1));
    fs.renameSync(file + '.tmp', file);
  } catch { throw Error('RESOURCE_SAVE'); }
}
const begin = root => { if (!load(root)) write(root, () => {}); };
function update(root, id, patch) {
  write(root, items => { items[id] = { ...(Object.hasOwn(items, id) ? items[id] : {}), ...patch }; });
}
/* 从 MeguLit 里新加的一条；已经记过的只重新启用 */
function added(root, id, patch = {}) {
  write(root, items => { const had = Object.hasOwn(items, id) ? items[id] : null; items[id] = had ? { ...had, disabled: false, login: false, ...patch } : { origin: 'manual', added: Date.now(), ...patch }; }, { fresh: id });
}
function drop(root, id) {
  const saved = load(root);
  if (!saved || saved.unread || !Object.hasOwn(saved.items, id) && !Object.values(saved.items).some(one => one?.copyOf === id)) return;
  write(root, items => { delete items[id]; for (const one of Object.values(items)) if (one?.copyOf === id) delete one.copyOf; });
}

module.exports = { KINDS, view, active, begin, update, write, added, drop };
