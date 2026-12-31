// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 游戏库筛选用的作品资料：品牌、标签、时长、发售日、有哪些语言的版本。来自 VNDB，按 VNDB 作品号存在
   megulit.sqlite 的 vndb_works 表里，游戏库离线时只读这张表。
   两处写入：详情页的资料更新（game-enrichment.cjs 取作品时带上 FIELDS，取回后交给 save），
   以及这里的 refresh：把库里还没有资料、或资料超过 30 天的作品一次问完（每次最多 100 个，只发作品号）。
   标签怎么归成类型和题材由 game-classification.cjs 解释。
   2026-12-12 系列合集：同一行还存作品的罗马字名（title）、原文名（alttitle）和 VNDB 作品关系（前作、续作、FD 等），
   哪些作品算同一系列由 series-relations.cjs 解释。旧库加列（migrate），没存过关系的作品下次打开游戏库时补问一次。 */
const fs = require('node:fs');
const path = require('node:path');
const { classify, lengthBucket, labels } = require('./game-classification.cjs');

const VNDB = 'https://api.vndb.org/kana/vn';
const FIELDS = 'released,length,length_minutes,languages,developers.id,developers.name,developers.original,tags.id,tags.rating,tags.spoiler,tags.lie,tags.category,relations.id,relations.relation,relations.relation_official';
/* game-enrichment.cjs asks title and alttitle itself on the same request, so they are added only to the library's own query */
const REFRESH_FIELDS = FIELDS + ',title,alttitle';
const DAY = 864e5;
const FRESH = 30 * DAY;
const MISS = 7 * DAY;
const RETRY = 10 * 6e4;
const PAGE = 100;
const TIMEOUT = 8000;
const SCHEMA = `CREATE TABLE IF NOT EXISTS vndb_works (
  vndb_id TEXT PRIMARY KEY, developers TEXT NOT NULL DEFAULT '[]', tags TEXT NOT NULL DEFAULT '[]',
  length INTEGER NOT NULL DEFAULT 0, released TEXT NOT NULL DEFAULT '', languages TEXT NOT NULL DEFAULT '[]',
  missing INTEGER NOT NULL DEFAULT 0, fetched_at INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '', alttitle TEXT NOT NULL DEFAULT '', relations TEXT
);`;
/* columns added after the table first shipped: additive only, existing rows keep every value (relations stays NULL = not asked yet) */
const ADDED = [['title', "TEXT NOT NULL DEFAULT ''"], ['alttitle', "TEXT NOT NULL DEFAULT ''"], ['relations', 'TEXT']];
const missingColumns = db => { const have = new Set(db.prepare('PRAGMA table_info(vndb_works)').all().map(column => column.name)); return ADDED.filter(([name]) => !have.has(name)); };
/* runs inside series-migration.cjs's v2 transaction, so the columns and series.name_locked land together or not at all */
function migrate(db) {
  for (const [name, type] of missingColumns(db)) db.exec(`ALTER TABLE vndb_works ADD COLUMN ${name} ${type}`);
}

const vid = value => require('./nsfw.cjs').vid(value);
const list = value => Array.isArray(value) ? value : [];
const text = (value, max) => String(value || '').slice(0, max);

/* VNDB 的一条作品 -> 表里的一行。标签只留投票人没有否定（lie）的，每个存成 [数字 id, 评分, 剧透级别, 是否成人类]。 */
function record(vn) {
  return {
    developers: list(vn.developers).filter(item => /^p\d{1,7}$/.test(String(item?.id || '')))
      .map(item => ({ id: item.id, name: text(item.original || item.name, 120), latin: text(item.name, 120) })),
    tags: list(vn.tags).filter(tag => tag && !tag.lie && /^g\d{1,7}$/.test(String(tag.id || '')) && Number(tag.rating) >= 1)
      .map(tag => [Number(String(tag.id).slice(1)), Math.round(Number(tag.rating) * 10) / 10, Number(tag.spoiler) || 0, tag.category === 'ero' ? 1 : 0]),
    length: lengthBucket(vn.length, vn.length_minutes),
    released: /^\d{4}(-\d{2}){0,2}$/.test(String(vn.released || '')) ? vn.released : '',
    languages: list(vn.languages).filter(code => typeof code === 'string').map(code => text(code, 12)),
    title: text(vn.title, 300),
    alttitle: text(vn.alttitle, 300),
    /* VNDB lists every related entry; the kind (seq, preq, fan …) and whether it is official decide later what a series is.
       Both queries ask for them, so an answer without any is a work without relations ([]); NULL is left for rows stored
       before relations were asked, which wanted() asks again once */
    relations: list(vn.relations).filter(item => /^v\d{1,7}$/.test(String(item?.id || '')))
      .map(item => ({ id: item.id, relation: text(item.relation, 8), official: item.relation_official !== false }))
  };
}

/* a run that did not ask for titles or relations (an answer without them) keeps the ones already stored */
const upsert = db => db.prepare(`INSERT INTO vndb_works (vndb_id,developers,tags,length,released,languages,missing,fetched_at,title,alttitle,relations) VALUES (?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(vndb_id) DO UPDATE SET developers=excluded.developers,tags=excluded.tags,length=excluded.length,released=excluded.released,
  languages=excluded.languages,missing=excluded.missing,fetched_at=excluded.fetched_at,
  title=CASE WHEN excluded.title!='' THEN excluded.title ELSE vndb_works.title END,
  alttitle=CASE WHEN excluded.alttitle!='' THEN excluded.alttitle ELSE vndb_works.alttitle END,
  relations=COALESCE(excluded.relations,vndb_works.relations)`);

function save(db, vn, now = Date.now()) {
  const id = vid(vn?.id);
  if (!id) return false;
  const row = record(vn);
  upsert(db).run(id, JSON.stringify(row.developers), JSON.stringify(row.tags), row.length, row.released, JSON.stringify(row.languages), 0, now,
    row.title, row.alttitle, JSON.stringify(row.relations));
  return true;
}

const settings = root => {
  let library = {};
  try { library = JSON.parse(fs.readFileSync(path.join(root, 'data', 'config', 'library.json'), 'utf8')) || {}; } catch {}
  return { adult: require('./nsfw.cjs').enabled(root), spoilers: library.spoilerTags === true };
};

/* 游戏库每张卡要的那几项，按作品号取：{developers:[{id,name}], genres, themes, length:0–5, year:0|公历年, released:''|YYYY[-MM[-DD]], languages, chinese:布尔}。
   没有资料的作品不在结果里。类型和题材已经按设置去掉了成人和剧透的。 */
function views(db, root, id = null) {
  const options = settings(root);
  const out = new Map();
  const rows = id === null
    ? db.prepare('SELECT * FROM vndb_works WHERE missing=0').all()
    : db.prepare('SELECT * FROM vndb_works WHERE missing=0 AND vndb_id=?').all(id);
  for (const row of rows) {
    const tags = JSON.parse(row.tags).map(([id, rating, spoiler, adult]) => ({ id, rating, spoiler, adult: adult === 1 }));
    const languages = [...new Set(JSON.parse(row.languages))];
    out.set(row.vndb_id, {
      developers: JSON.parse(row.developers).map(({ id, name }) => ({ id, name })),
      ...classify(tags, options),
      length: row.length,
      year: Number(row.released.slice(0, 4)) || 0, released: row.released,
      languages, chinese: languages.some(code => /^zh/.test(code))
    });
  }
  return out;
}

/* 一部游戏是哪部作品，只认详情页用的那一个判定（game-detail.cjs 的 workIdentity）：手动填的作品号、Steam 应用号对上的、
   Seed 认出的、非 Steam 游戏按标题配到的。Steam 游戏里留着的旧作品号没有和它的应用号对上过，不算。 */
function workId(root, row, original) {
  return vid(require('./game-detail.cjs').workIdentity(root, row, original).vndbId);
}

/* 库里（没移除、没隐藏的）游戏的作品号。 */
function libraryIds(db, root) {
  const ids = new Set();
  for (const row of db.prepare('SELECT * FROM games WHERE removed_at IS NULL AND hidden_at IS NULL').all()) {
    let original = {};
    try { original = JSON.parse(row.original || '{}'); } catch {}
    const id = workId(root, row, original);
    if (id) ids.add(id);
  }
  return [...ids];
}

function wanted(db, root, now = Date.now()) {
  const known = new Map(db.prepare('SELECT vndb_id,missing,fetched_at,relations FROM vndb_works').all().map(row => [row.vndb_id, row]));
  return libraryIds(db, root).filter(id => {
    const row = known.get(id);
    return !row || now - row.fetched_at > (row.missing ? MISS : FRESH) || !row.missing && row.relations == null;
  });
}

const failedAt = new Map();
const busy = new Map();
/* 把缺的和过期的问回来。true：表里有新内容。网络不通时十分钟内不再问，已有的资料原样留着。 */
async function refresh(root, { fetcher = globalThis.fetch, now = Date.now(), openStore = require('./store.cjs').openStore } = {}) {
  let db = openStore(root);
  let ids;
  try { ids = wanted(db, root, now); } finally { db.close(); }
  if (!ids.length || !fetcher || now - (failedAt.get(root) || 0) < RETRY) return false;
  try {
    const answers = [];
    for (let at = 0; at < ids.length; at += PAGE) {
      const part = ids.slice(at, at + PAGE);
      const response = await fetcher(VNDB, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters: part.length === 1 ? ['id', '=', part[0]] : ['or', ...part.map(id => ['id', '=', id])], fields: REFRESH_FIELDS, results: PAGE }),
        signal: AbortSignal.timeout(TIMEOUT) });
      if (!response.ok) throw Error('VNDB_HTTP_' + response.status);
      const body = await response.json();
      if (!Array.isArray(body?.results)) throw Error('VNDB_BAD_ANSWER');
      answers.push({ part, results: body.results });
    }
    db = openStore(root);
    try {
      for (const { part, results } of answers) {
        const seen = new Set();
        for (const vn of results) if (part.includes(vid(vn?.id)) && save(db, vn, now)) seen.add(vid(vn.id));
        for (const id of part) if (!seen.has(id)) upsert(db).run(id, '[]', '[]', 0, '', '[]', 1, now, '', '', null);
      }
      /* the answers can join works into one series (前作・续作・FD) */
      try { require('./series.cjs').autoGroup(db, root); } catch (error) { console.warn('series regroup', error.message); }
    } finally { db.close(); }
    failedAt.delete(root);
    return true;
  } catch {
    failedAt.set(root, now);
    return false;
  }
}

/* 打开游戏库时调用：有要问的就在后台问一次，问到了叫 onChange（页面据此重新取列表）。 */
function refreshInBackground(db, root, onChange, options = {}) {
  if (busy.has(root) || !wanted(db, root, options.now).length) return null;
  const job = refresh(root, options).then(changed => { if (changed) onChange?.(); })
    /* nobody waits for this one: a library that could not be opened (busy, disk full) ended the service. The next opening asks again */
    .catch(error => { console.warn('game metadata', error.message); }).finally(() => busy.delete(root));
  busy.set(root, job);
  return job;
}

/* 后台正在问、还有作品没问到：页面显示「作品资料更新中」。 */
const pending = (db, root) => busy.has(root) && wanted(db, root).length > 0;

module.exports = { FIELDS, SCHEMA, migrate, missingColumns, labels, record, save, views, workId, wanted, refresh, refreshInBackground, pending };
