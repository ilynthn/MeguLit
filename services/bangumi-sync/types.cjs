// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库里的作品 → Bangumi 条目，一种作品一个适配器。对条目这件事仍归各自原来的模块（game-reviews.cjs、novel/online.cjs），
   这里只读它们存下的结果，按「一个条目一份」归好组。加一种作品 = 在 TYPES 里加一个适配器：
     key          库条目编号的前缀（game:…、book:…）
     subjectType  Bangumi 的条目类型
     collect(db, root) → { units, unsure, hidden }（hidden：用户藏起来的作品对着的条目，不同步，也不说库里没有）
     episode / volume / saveEpisode / restoreEpisode  有进度可同步的才写
     bind({ db, root, runtime, items, subject })  用户选定条目
     add({ db, root, runtime, subject }) → 库条目编号
   unit = { type, id: 条目编号, title, items: [库条目编号], fields, vndb?, chosen, progress? }
   unsure = { type, item, title, items, reason, candidate? }，不参与同步，列出来让用户选
   动画：番剧分区合进来后照样加一个（subjectType 2）。单集看过不走 ep_status，用 api.cjs 的 episodes / saveEpisodes。 */
const crypto = require('node:crypto');
const { within } = require('../../core/request-cache.cjs');

const parse = value => { try { return JSON.parse(value || '{}') || {}; } catch { return {}; } };
const push = (map, key, value) => map.has(key) ? map.get(key).push(value) : map.set(key, [value]);

/* 每组 { title, items, entries: [{ id, title, manual }], ... } 合成 unit。用户选过的为准；
   一组里对出两个不同条目时说不准是哪个，不同步 */
function decide(type, group) {
  const chosen = group.entries.filter(entry => entry.manual);
  const pool = chosen.length ? chosen : group.entries;
  const ids = new Set(pool.map(entry => Number(entry.id)));
  if (!ids.size) return null;
  const unsure = reason => ({ unsure: { type, item: group.items[0], items: group.items, title: group.title, reason,
    candidate: { id: Number(pool[0].id), title: pool[0].title || '' } } });
  if (ids.size > 1) return unsure('several');
  if (!chosen.length && group.doubt) return unsure(group.doubt);
  return { unit: { ...group, entries: undefined, doubt: undefined, type, id: [...ids][0], chosen: chosen.length > 0 } };
}

function gather(type, groups) {
  const units = new Map(), unsure = [];
  for (const group of groups) {
    const result = decide(type, group);
    if (result?.unsure) unsure.push(result.unsure);
    if (!result?.unit) continue;
    const unit = result.unit, same = units.get(unit.id);
    if (!same) { units.set(unit.id, unit); continue; }
    /* 同一条目的不同发行版、同一系列的几卷：只算一份 */
    same.items.push(...unit.items);
    same.chosen ||= unit.chosen;
    same.fields = [...new Set([...same.fields, ...unit.fields])];
    same.volumes = [...same.volumes || [], ...unit.volumes || []];
    same.whole = [...same.whole || [], ...unit.whole || []];
  }
  return { units: [...units.values()], unsure };
}

const game = {
  key: 'game',
  subjectType: 4,

  collect: (db, root) => within(() => {
    const { workId } = require('../game-metadata.cjs');
    const saved = sources(root);
    const groups = new Map(), hidden = [];
    for (const row of db.prepare('SELECT * FROM games WHERE removed_at IS NULL').all()) {
      if (row.hidden_at != null) { hidden.push(Number(saved[row.id]?.bangumi?.id) || 0); continue; }
      const vndb = workId(root, row, parse(row.original));
      const entry = saved[row.id]?.bangumi;
      const key = vndb || row.id;
      if (!groups.has(key)) groups.set(key, { title: row.title, items: [], entries: [], fields: ['status', 'rate'], vndb });
      const group = groups.get(key);
      group.items.push('game:' + row.id);
      /* 严格同名之前存下的编号可能是相近名字配到的，重新对过才用 */
      if (entry?.id && (entry.manual || entry.exact)) group.entries.push(entry);
    }
    return { ...gather('game', groups.values()), hidden };
  }),

  async bind({ runtime, items, subject }) {
    for (const item of items) runtime.reviews().chooseBangumi(item.slice(5), { id: subject.id, title: subject.nameCn || subject.name });
  },

  /* 库里没有的游戏：先按「还没装」放进来，装上同名的游戏后就接在这一条上（library.cjs matchGame） */
  async add({ db, root, runtime, subject, signal }) {
    const id = 'game-' + crypto.randomUUID();
    const title = subject.name || subject.nameCn;
    db.prepare('INSERT INTO games(id,title,executable,source,original) VALUES (?,?,?,?,?)')
      .run(id, title, '', 'wish', JSON.stringify({ titleSource: 'work', library: { names: [subject.nameCn].filter(Boolean) } }));
    runtime.reviews().chooseBangumi(id, { id: subject.id, title: subject.nameCn || subject.name });
    /* R18 条目不取 Bangumi 的封面：没有分级，盖不上遮罩。等 VNDB 资料带着分级来补 */
    if (subject.cover && !subject.nsfw) try {
      const { data } = await require('../novel/source/catalogs.cjs').cover({ source: 'bangumi', url: subject.cover }, { root, runtime, signal });
      const file = runtime.metadata().saveCover(id, data);
      if (file) db.prepare('UPDATE games SET cover=? WHERE id=?').run(file, id);
    } catch { /* 没有封面时库里画书名卡 */ }
    runtime.metadata().enqueue([id]);
    return 'game:' + id;
  }
};

function sources(root) {
  const file = require('node:path').join(root, 'data', 'config', 'review-sources.json');
  try { return JSON.parse(require('node:fs').readFileSync(file, 'utf8')) || {}; } catch { return {}; }
}

const book = {
  key: 'book',
  subjectType: 1,

  collect: (db, root) => within(() => {
    const library = require('../novel/library.cjs');
    const { label } = require('../novel/editions.cjs');
    const classification = require('../novel/classification.cjs');
    const rows = new Map(db.prepare("SELECT id,title,source,remote_id,chapter_count FROM novels WHERE status='active' AND source!='hosted-preview'").all().map(row => [row.id, row]));
    const kinds = new Map(db.prepare('SELECT * FROM novel_classification').all().map(row => [row.novel_id, row]));
    const progress = new Map(db.prepare('SELECT * FROM novel_progress').all().map(row => [row.novel_id, row]));
    const groups = library.editionGroups(db, root).map(records => {
      const group = { title: rows.get(records[0].id)?.title || records[0].title, items: [], entries: [], fields: ['status', 'rate', 'ep'], whole: [], volumes: [] };
      for (const record of records) {
        const row = rows.get(record.id);
        if (!row) continue;
        const item = 'book:' + row.id, online = library.readOnlineInfo(root, row.id), volume = label(row.title).volume;
        const read = progress.get(row.id);
        group.items.push(item);
        const wished = row.source === 'wish' && /^bangumi:(\d+)$/.exec(row.remote_id || '');
        if (wished) group.entries.push({ id: wished[1], title: row.title, manual: true });
        if (online) {
          group.entries.push({ id: online.subjectId, title: online.alternate || online.title, manual: online.manual === true });
          const kind = classification.platformKind(online.platform), own = classification.resolve(kinds.get(row.id)).kind;
          if (record.subjectId !== online.subjectId) group.doubt = 'name';
          else if (kind && own && kind !== own) group.doubt = 'kind';
        }
        /* 单卷的书配到整个系列的条目：这一卷读完不等于系列读完，只用它数看到第几卷 */
        if (volume != null && online && label(online.title).volume == null) group.volumes.push({ item, volume, percent: read?.percent || 0 });
        else group.whole.push({ item, count: row.chapter_count, read: read || null });
      }
      if (group.volumes.length) group.fields = group.whole.length ? [...group.fields, 'vol'] : ['vol'];
      return group;
    });
    return { ...gather('book', groups), hidden: [] };
  }),

  /* 看到第几话：书的章数和条目的话数一样才对得上 */
  episode(unit, eps) {
    const same = (unit.whole || []).filter(part => eps > 1 && part.count === eps && part.read);
    const done = same.map(part => part.read.percent >= 0.999 ? eps : part.read.chapter_idx);
    return Math.max(0, ...done) || null;
  },
  volume(unit, status) {
    const read = (unit.volumes || []).filter(part => part.percent >= 0.999 || status(part.item) === 'finished').map(part => Math.floor(part.volume));
    return Math.max(0, ...read) || null;
  },

  /* 把进度往前挪到第 ep 话读完；返回改之前的样子，撤回用。上次打开的时间不动，「最近」不会被同步打乱 */
  saveEpisode(db, unit, eps, ep) {
    const library = require('../novel/library.cjs'), before = [];
    for (const part of (unit.whole || []).filter(part => part.count === eps)) {
      const id = part.item.slice(5);
      before.push([id, db.prepare('SELECT chapter_idx,char_offset,page,percent,updated_at FROM novel_progress WHERE novel_id=?').get(id) || null]);
      const opened = db.prepare('SELECT last_opened_at at FROM novels WHERE id=?').get(id).at;
      library.saveProgress(db, id, { chapterIdx: Math.min(ep, eps - 1), charOffset: 0, page: 0, percent: Math.min(1, ep / eps) });
      db.prepare('UPDATE novels SET last_opened_at=? WHERE id=?').run(opened, id);
    }
    return before;
  },
  restoreEpisode(db, before) {
    for (const [id, old] of before) {
      if (old) db.prepare('UPDATE novel_progress SET chapter_idx=?,char_offset=?,page=?,percent=?,updated_at=? WHERE novel_id=?')
        .run(old.chapter_idx, old.char_offset, old.page, old.percent, old.updated_at, id);
      else db.prepare('DELETE FROM novel_progress WHERE novel_id=?').run(id);
    }
  },

  async bind({ db, root, runtime, items, subject }) {
    for (const item of items) await require('../novel/online.cjs').save(db, root, runtime, item.slice(5), { provider: 'bangumi', subjectId: subject.id });
  },

  async add({ db, root, runtime, subject }) {
    const kind = require('../novel/classification.cjs').platformKind(subject.platform);
    const { bookId } = await require('../novel/discover-import.cjs').addWish({ provider: 'bangumi', id: subject.id, title: subject.name || subject.nameCn,
      author: subject.author, intro: subject.summary, cover: subject.nsfw ? '' : subject.cover, bookKind: kind || 'novel',
      url: 'https://bgm.tv/subject/' + subject.id, year: subject.date.slice(0, 4) }, { db, root, runtime });
    /* 配好的书目带着中文名和分类；取不到时书照样在库里，待读书自己记着条目编号 */
    try { await this.bind({ db, root, runtime, items: ['book:' + bookId], subject }); } catch {}
    return 'book:' + bookId;
  }
};

const TYPES = { game, book };
const typeOf = item => TYPES[String(item).split(':')[0]];

module.exports = { TYPES, typeOf, sources };
