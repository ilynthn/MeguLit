// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 同一部作品的几种语言版本怎么存、怎么读（书架配对、双语对齐、下载后自动配对都从这里拿组）。
   - novel_edition_pairs：#2412 起的一对一配对，partner_id 为 NULL 表示读者明确把这本单列。旧版程序只认这张表，
     所以只有两本、而且两本都不在新表里的配对仍写在这里，升级前后都能读
   - novel_language_links：三种及以上语言，或已经在新表里的组，同组共用 group_id
   两张表一起读，用并查集合成组。旧数据不搬：第三种语言加入旧的一对时，才在 SAVEPOINT 里把整组写进新表，
   失败就回滚，旧行原样保留。 */
const { createHash } = require('node:crypto');
const editions = require('./editions.cjs');

function read(db) {
  const parent = new Map();
  const add = id => { if (!parent.has(id)) parent.set(id, id); };
  const find = id => {
    while (parent.get(id) !== id) {
      parent.set(id, parent.get(parent.get(id)));
      id = parent.get(id);
    }
    return id;
  };
  const union = (a, b) => {
    add(a); add(b);
    const left = find(a), right = find(b);
    if (left !== right) parent.set(right, left);
  };
  const separated = new Set();
  for (const { novel_id: id, partner_id: partner } of db.prepare('SELECT novel_id, partner_id FROM novel_edition_pairs ORDER BY rowid').all()) {
    if (partner === null) separated.add(id);
    else union(id, partner);
  }
  const first = new Map();
  for (const { novel_id: id, group_id: group } of db.prepare('SELECT novel_id, group_id FROM novel_language_links ORDER BY rowid').all()) {
    if (first.has(group)) union(first.get(group), id);
    else { first.set(group, id); add(id); }
  }
  const groups = new Map();
  for (const id of parent.keys()) {
    const root = find(id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(id);
  }
  return { groups: [...groups.values()], separated };
}

/* 给 editions.groups 用：组里每本 → 同一个组号（组里第一本），读者单列的 → null。
   组里已不在书架上的书、不能配的格式、重复的语言（简体和繁体算两种）都跳过，剩不到两本的组不算 */
function preferences(db, records) {
  const byId = new Map(records.map(book => [book.id, book]));
  const result = new Map();
  const { groups, separated } = read(db);
  for (const ids of groups) {
    const languages = new Set();
    const members = ids.filter(id => {
      const book = byId.get(id);
      if (!editions.pairable(book)) return false;
      const language = editions.variantOf(book);
      if (languages.has(language)) return false;
      languages.add(language);
      return true;
    });
    if (members.length < 2) continue;
    for (const id of members) result.set(id, members[0]);
  }
  for (const id of separated) if (!result.has(id)) result.set(id, null);
  return result;
}

/* 和这本在同一组的其他书（只看存储，不管书是否还在书架上） */
function partnersOf(db, id) {
  return (read(db).groups.find(group => group.includes(id)) || []).filter(other => other !== id);
}

function detach(db, id) {
  db.prepare('DELETE FROM novel_language_links WHERE novel_id=?').run(id);
  db.prepare('DELETE FROM novel_edition_pairs WHERE novel_id=? OR partner_id=?').run(id, id);
}

/* 把几本连成一组（下载后自动配对、读者补一种语言）。会并进这些书已有的组；
   组里每种语言只能有一本，否则 NOVEL_INVALID_PAIR，什么都不改。lookup(id) 返回 { languages, format } 或空 */
function link(db, ids, lookup) {
  const wanted = [...new Set(ids.filter(id => typeof id === 'string'))];
  if (wanted.length < 2) throw Error('NOVEL_INVALID_PAIR');
  db.exec('SAVEPOINT novel_language_link');
  try {
    const { groups } = read(db);
    const members = new Set(wanted);
    for (const id of wanted) for (const other of groups.find(group => group.includes(id)) || []) members.add(other);
    const books = new Map([...members].map(id => [id, lookup(id)]));
    if (wanted.some(id => !editions.pairable(books.get(id)))) throw Error('NOVEL_INVALID_PAIR');
    /* 旧组里已经删掉的书不跟着进新组 */
    const live = [...members].filter(id => editions.pairable(books.get(id)));
    const languages = live.map(id => editions.variantOf(books.get(id)));
    if (new Set(languages).size !== languages.length) throw Error('NOVEL_INVALID_PAIR');
    const placeholders = live.map(() => '?').join(',');
    const existing = db.prepare(`SELECT group_id FROM novel_language_links WHERE novel_id IN (${placeholders}) ORDER BY rowid LIMIT 1`).get(...live)?.group_id;
    for (const id of live) db.prepare('DELETE FROM novel_edition_pairs WHERE novel_id=? AND partner_id IS NULL').run(id);
    if (live.length === 2 && !existing) {
      /* 两本：照旧写一对一，旧版程序也读得到 */
      const [first, second] = live;
      db.prepare('DELETE FROM novel_edition_pairs WHERE novel_id IN (?,?) OR partner_id IN (?,?)').run(first, second, first, second);
      db.prepare('INSERT INTO novel_edition_pairs(novel_id,partner_id) VALUES(?,?)').run(first, second);
    } else {
      const group = existing || 'lang-' + createHash('sha256').update([...live].sort().join('\0')).digest('hex').slice(0, 16);
      const write = db.prepare('INSERT INTO novel_language_links(novel_id,group_id) VALUES(?,?) ON CONFLICT(novel_id) DO UPDATE SET group_id=excluded.group_id');
      for (const id of live) write.run(id, group);
    }
    db.exec('RELEASE novel_language_link');
    return { ids: live, languages };
  } catch (error) {
    db.exec('ROLLBACK TO novel_language_link; RELEASE novel_language_link');
    throw error;
  }
}

module.exports = { read, preferences, partnersOf, detach, link };
