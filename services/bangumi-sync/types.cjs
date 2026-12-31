// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库里的作品 → Bangumi 条目，一种作品一个适配器。对条目这件事仍归各自原来的模块（game-reviews.cjs、novel/online.cjs），
   这里只读它们存下的结果，按「一个条目一份」归好组。加一种作品 = 在 TYPES 里加一个适配器：
     subjectTypes  Bangumi 的条目类型：1 书籍、2 动画、4 游戏、6 三次元
     ready(db)     这一类在这个库里还没有时返回 false，不拉它的收藏（可以不写）
     byEpisode     进度要一集一集标，不能直接写第几话（动画、三次元）
     collect(db, root) → { units, unsure, hidden }（hidden：用户藏起来的作品对着的条目，不同步，也不说库里没有）
     episode / volume / saveEpisode / restoreEpisode  有进度可同步的才写
     bind({ db, root, runtime, items, subject })  用户选定条目
     add({ db, root, runtime, subject }) → 库条目编号；不写就是库里放不了还没有内容的作品，收藏里多出来的也不列
   unit = { type, id: 条目编号, title, items: [库条目编号], fields, vndb?, chosen, progress? }
   unsure = { type, item, title, items, reason, candidate? }，不参与同步，列出来让用户选 */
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
  subjectTypes: [4],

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
  subjectTypes: [1],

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
    for (const part of unit.whole.filter(part => part.count === eps)) {
      const id = part.item.slice(5);
      before.push([id, db.prepare('SELECT chapter_idx,char_offset,page,percent,updated_at FROM novel_progress WHERE novel_id=?').get(id) || null]);
      const opened = db.prepare('SELECT last_opened_at at FROM novels WHERE id=?').get(id).at;
      library.saveProgress(db, id, { chapterIdx: Math.min(ep, eps - 1), charOffset: 0, page: 0, percent: Math.min(1, ep / eps) });
      part.read = { chapter_idx: Math.min(ep, eps - 1), percent: ep / eps };
      db.prepare('UPDATE novels SET last_opened_at=? WHERE id=?').run(opened, id);
    }
    return before;
  },
  /* 同步之后又读过的不动 */
  restoreEpisode(db, before, ep) {
    const read = db.prepare('SELECT p.chapter_idx, p.char_offset, n.chapter_count FROM novel_progress p JOIN novels n ON n.id=p.novel_id WHERE p.novel_id=?');
    for (const [id, old] of before) {
      const now = read.get(id);
      if (!now || now.char_offset || now.chapter_idx !== Math.min(ep, now.chapter_count - 1)) continue;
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

/* 影视：动画、日剧、美剧、电影。表由影视分区（services/video/store.cjs）建，还没有这个分区的库里什么都不做。
   对条目归它自己（video_works.info 里的 bangumi），这里只读 */
const video = {
  subjectTypes: [2, 6],
  byEpisode: true,
  ready: db => db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='video_works'").get() !== undefined,

  collect(db) {
    if (!video.ready(db)) return { units: [], unsure: [], hidden: [] };
    const episodes = db.prepare(`SELECT e.episode_id id, e.number, e.position, p.finished FROM video_episodes e
      LEFT JOIN video_progress p ON p.work_id=e.work_id AND p.episode_id=e.episode_id WHERE e.work_id=? ORDER BY e.position`);
    const groups = db.prepare('SELECT id,title,info FROM video_works WHERE removed_at IS NULL AND listed=1').all().map(work => {
      const info = parse(work.info), rows = episodes.all(work.id);
      /* 有一集认不出集数，就全按排列顺序数 */
      const numbered = rows.every(row => Number.isInteger(row.number) && row.number > 0);
      return { title: work.title, items: ['book:video:' + work.id], entries: info.bangumi ? [{ id: info.bangumi, title: work.title, manual: info.manual === true }] : [],
        fields: ['status', 'rate', 'ep'], whole: [{ item: 'book:video:' + work.id, id: work.id, episodes: rows.map((row, at) => ({ id: row.id, number: numbered ? row.number : at + 1, finished: row.finished === 1 })) }] };
    });
    return { ...gather('video', groups), hidden: [] };
  },

  /* 集数超出条目的，多半是按整个系列编的号，对不上就不同步进度 */
  matching: (unit, eps) => (unit.whole || []).filter(part => eps > 0 && part.episodes.every(one => one.number <= eps)),
  episode: (unit, eps) => Math.max(0, ...video.matching(unit, eps).flatMap(part => part.episodes.filter(one => one.finished).map(one => one.number))) || null,
  saveEpisode(db, unit, eps, ep) {
    const before = [], read = db.prepare('SELECT seconds,duration,finished,updated_at FROM video_progress WHERE work_id=? AND episode_id=?');
    const save = db.prepare(`INSERT INTO video_progress(work_id,episode_id,seconds,duration,finished,updated_at) VALUES(?,?,0,0,1,?)
      ON CONFLICT(work_id,episode_id) DO UPDATE SET finished=1,updated_at=excluded.updated_at`);
    for (const part of video.matching(unit, eps)) {
      let at = Date.now();
      /* 时间依次往后：最后看的是第 ep 集，「接着看」就是下一集 */
      for (const one of [...part.episodes].sort((a, b) => a.number - b.number)) {
        if (one.number > ep || one.finished) continue;
        before.push([part.id, one.id, read.get(part.id, one.id) || null, ++at]);
        save.run(part.id, one.id, at);
        one.finished = true;
      }
    }
    return before;
  },
  restoreEpisode(db, before) {
    const put = db.prepare('UPDATE video_progress SET seconds=?,duration=?,finished=?,updated_at=? WHERE work_id=? AND episode_id=? AND updated_at=?');
    const drop = db.prepare('DELETE FROM video_progress WHERE work_id=? AND episode_id=? AND updated_at=?');
    for (const [work, id, old, at] of before) {
      if (old) put.run(old.seconds, old.duration, old.finished, old.updated_at, work, id, at); else drop.run(work, id, at);
    }
  },

  async bind({ db, items, subject }) {
    for (const item of items) {
      const id = item.slice(11), row = db.prepare('SELECT info FROM video_works WHERE id=?').get(id);
      db.prepare('UPDATE video_works SET info=? WHERE id=?').run(JSON.stringify({ ...parse(row?.info), bangumi: subject.id, manual: true }), id);
    }
  }
};

const TYPES = { game, book, video };
const typeOf = item => /^book:video:/.test(item) ? video : TYPES[String(item).split(':')[0]];
const typeName = subjectType => Object.keys(TYPES).find(name => TYPES[name].subjectTypes.includes(subjectType));

module.exports = { TYPES, typeOf, typeName, sources };
