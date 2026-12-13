// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 系列合集 (owner: "这个合集是不是也有点问题" — The Shell Part I stood outside its series, the 合集 that held
   Part II was named after one install and looked like a series of two works although 虚ノ少女 and The Shell Part II are
   one work, VNDB v5922, a Chinese build and the Steam release).
   Which works form one series, and what that series is called. One owner: series.cjs calls group() from autoGroup;
   library-dedupe.cjs asks workName() for the name of the versions of one work.
   - A series is the works that VNDB links as prequel, sequel, fandisc, side or parent story, original or alternative
     version, or "same series" (official links only). Sharing a brand, characters or a setting is not enough.
   - Works without VNDB links (no VNDB entry, or not asked yet) join only when their titles are the same title followed by a
     part number (Part II, 2, 第二章); a title merely starting alike does not count.
   - The installs of one work (Steam, retail, Chinese build) are one work in the series, with their version notes.
   - What the user decided stays: a game the user put somewhere by hand, took out of a 合集 or whose 合集 was dissolved is
     never moved; a series the user renamed keeps its name. Games inside the automatic versions-of-one-work 合集
     (library-dedupe.cjs) move into the series, keeping their version notes; that 合集, left empty, is deleted.
   - The name: the shared leading part of the titles the library shows ("The Shell"), else of the works' original
     titles, else of their romanised titles (when that is one work's whole title, as "Kara no Shoujo" is for the first
     part, that work's name stands for the series); else the first work's title. */
const crypto = require('node:crypto');

/* VNDB relation kinds that make a series; "char" (shares characters) and "set" (same setting) do not */
const LINKS = new Set(['seq', 'preq', 'fan', 'orig', 'par', 'side', 'ser', 'alt']);
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const WORD = /[\p{L}\p{N}]/u;
const TRAIL = /[\s:：\-–—~～・/|_,.、。!！?？"'「」『』【】()（）[\]〜]+$/u;
const PART_WORD = /(?:^|[\s:：\-–—~～・])(?:part|episode|ep|chapter|ch|vol|volume|act|season|book|第)\.?$/iu;
/* a part number at the end of a title, and whatever subtitle follows it: "Part II: Purgatorio", "2", "第二章", "II" */
/* "I" and "一" count only after a part word or 第 ("Part I", "第一章"): a bare trailing "I" or "一" is part of the title */
const NUMBER = String.raw`(?:\d{1,2}|ii|iii|iv|v|vi|vii|viii|ix|x|[２-９]|[二三四五六七八九十])`;
const PART = new RegExp(String.raw`^(.+?)(?:[\s:：\-–—~～・]+(?:(?:part|episode|ep\.?|chapter|ch\.?|vol\.?|act)\s*(?:${NUMBER}|i)|${NUMBER})|第(?:${NUMBER}|一))(?:章|話|部|作|st|nd|rd|th)?(?:\s*[:：\-–—~～].*)?$`, 'iu');

const parse = row => { try { return JSON.parse(row.original || '{}'); } catch { return {}; } };
const clean = value => String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim();

function trimStem(value) {
  let text = value, before;
  do { before = text; text = text.replace(TRAIL, '').replace(PART_WORD, ''); } while (text !== before);
  return text.trim();
}
/* the leading part two titles share, ending on a whole word (Latin words are not cut in the middle) */
function stemOf(a, b) {
  const x = [...a], y = [...b];
  let i = 0;
  while (i < x.length && i < y.length && x[i].toLowerCase() === y[i].toLowerCase()) i++;
  let stem = x.slice(0, i).join('');
  const latin = c => WORD.test(c || '') && !CJK.test(c || '');
  if (i > 0 && ((i < x.length && latin(x[i]) && latin(x[i - 1])) || (i < y.length && latin(y[i]) && latin(y[i - 1])))) stem = stem.replace(/[\p{L}\p{N}]+$/u, '');
  return trimStem(stem);
}
/* a stem that stops on a particle ("サクラノ", "Sakura no" of サクラノ詩 / サクラノ刻) is half a title, not a name */
const usable = stem => !/(?:[のノ之的とと]|\s(?:no|to|wo|ga|of|and|the))$/iu.test(stem) &&
  (CJK.test(stem) ? [...stem].length >= 2 : stem.replace(/^the\s+/i, '').length >= 4 && /\p{L}/u.test(stem));
/* one title per work, chosen so that they share the longest leading part; '' when they share nothing usable */
function sharedStem(lists) {
  if (lists.length < 2 || lists.some(list => !list.length)) return '';
  let best = '';
  for (const first of lists[0]) {
    let stem = clean(first);
    for (const list of lists.slice(1)) {
      let pick = '';
      for (const title of list) { const s = stemOf(stem, clean(title)); if (s.length > pick.length) pick = s; }
      stem = pick;
      if (!stem) break;
    }
    if (usable(stem) && [...stem].length > [...best].length) best = stem;
  }
  return best;
}
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

/* works: [{shown:[titles the library shows], original:[original-script titles], latin:[romanised and other names]}],
   oldest first -> {name, originalName} */
function seriesName(works) {
  const pick = key => works.map(work => [...new Set((work[key] || []).map(clean).filter(Boolean))]);
  const shown = pick('shown'), original = pick('original'), latin = pick('latin');
  let name = sharedStem(shown), originalName = sharedStem(original);
  const latinStem = sharedStem(latin);
  /* the romanised titles share one work's whole title: that work names the series */
  const whole = latinStem ? works.findIndex((work, i) => latin[i].some(title => same(title, latinStem))) : -1;
  if (!name && whole >= 0) name = shown[whole][0] || original[whole][0] || '';
  if (!name) name = originalName || latinStem || shown[0][0] || original[0][0] || latin[0][0] || '';
  if (!originalName && whole >= 0) originalName = original[whole][0] || '';
  if (same(originalName, name)) originalName = '';
  return { name: name.slice(0, 200), originalName: originalName.slice(0, 200) };
}

const typed = o => o.titleSource === 'user' || o.titleSource === 'folder';
/* the name of the versions of one work (library-dedupe.cjs): a title two installs share, else the work's VNDB name, else
   the first install whose name was not typed for that one copy or taken from its folder; entries come ranked, best first */
function workName(entries, editionTitle = value => clean(value)) {
  const titles = entries.map(e => editionTitle(e.row.title)).filter(Boolean);
  const shared = titles.find((title, i) => titles.indexOf(title) !== i);
  if (shared) return shared;
  const vndb = entries.map(e => clean(e.o.vndbTitle)).find(Boolean);
  if (vndb) return vndb;
  const plain = entries.find(e => !typed(e.o) && editionTitle(e.row.title));
  return editionTitle((plain || entries[0])?.row.title) || '';
}

/* what a game's work is judged from (game-detail.cjs workIdentity keys its answers the same way) */
const workKey = row => JSON.stringify([row.executable, row.title, row.original || '']);
/* known: work ids judged beforehand (workIds below); a row changed since then is judged again here */
function libraryGames(db, root, known = null) {
  const workId = require('./game-metadata.cjs').workId;
  const rows = db.prepare('SELECT * FROM games WHERE removed_at IS NULL AND hidden_at IS NULL').all();
  // Share parent-folder and hash-file stats only for this synchronous pass.
  return require('../core/request-cache.cjs').within(() => rows.map(row => {
    const o = parse(row), kept = known?.get(row.id);
    let vid = '';
    if (kept && kept.key === workKey(row)) vid = kept.vid;
    else try { vid = workId(root, row, o) || ''; } catch {}
    return { row, o, vid };
  }));
}
/* 2026-12-13 (CI #2244: reader_status took 2.1 s as a 576-game scan finished) every game's work is judged on the disk (Seed
   profiles, steam_appid.txt, the program's own stats), and autoGroup did it for the whole library in one synchronous pass, after
   each scan and after each game's VNDB details: page requests waited behind it. The same judgement, a slice of games at a time,
   the service free between slices; group() then uses these and judges only rows that changed since. A change made only on the
   disk while the slices run (a steam_appid.txt, a Seed profile update) leaves the row and its key as they were, so that game keeps
   the work judged before it; the next autoGroup judges it again and puts it right. Equal to the single pass otherwise:
   validation/series-sliced-works.test.cjs. */
async function workIds(db, root, { slice = 12 } = {}) {
  const { setImmediate: nextTurn } = require('node:timers/promises');
  const workId = require('./game-metadata.cjs').workId;
  const rows = db.prepare('SELECT * FROM games WHERE removed_at IS NULL AND hidden_at IS NULL').all();
  const known = new Map();
  let i = 0;
  while (i < rows.length) {
    const deadline = performance.now() + slice;
    require('../core/request-cache.cjs').within(() => {
      do {
        const row = rows[i++];
        let vid = '';
        try { vid = workId(root, row, parse(row)) || ''; } catch {}
        known.set(row.id, { key: workKey(row), vid });
      } while (i < rows.length && performance.now() < deadline);
    });
    if (i < rows.length) await nextTurn();
  }
  return known;
}
function workRows(db, ids) {
  const out = new Map();
  if (!ids.length) return out;
  const query = db.prepare('SELECT * FROM vndb_works WHERE vndb_id=?');
  for (const id of ids) { const row = query.get(id); if (row) out.set(id, row); }
  return out;
}
const linksOf = row => { if (!row || row.missing || row.relations == null) return null; try { return JSON.parse(row.relations); } catch { return null; } };
function partBase(title) {
  const m = PART.exec(clean(title));
  return m && usable(trimStem(m[1])) ? trimStem(m[1]).toLowerCase() : '';
}

/* [{key, works:[[game entries of one work]...]}] for every series of two or more works in the library */
function plan(db, root, known = null) {
  const games = libraryGames(db, root, known);
  const byWork = new Map();
  for (const g of games) { const key = g.vid || 'game:' + g.row.id; if (!byWork.has(key)) byWork.set(key, []); byWork.get(key).push(g); }
  const meta = workRows(db, [...byWork.keys()].filter(key => /^v\d+$/.test(key)));
  const parent = new Map([...byWork.keys()].map(key => [key, key]));
  const find = key => { while (parent.get(key) !== key) { parent.set(key, parent.get(parent.get(key))); key = parent.get(key); } return key; };
  const join = (a, b) => { const x = find(a), y = find(b); if (x !== y) parent.set(x > y ? x : y, x > y ? y : x); };
  const linked = new Set();
  for (const [key, row] of meta) {
    const links = linksOf(row);
    if (!links) continue;
    linked.add(key);
    for (const link of links) if (link.official !== false && LINKS.has(link.relation) && byWork.has(link.id)) join(key, link.id);
  }
  /* last resort, only between works VNDB has said nothing about: "<same title> <part number>" */
  const bases = new Map();
  for (const [key, list] of byWork) {
    if (linked.has(key)) continue;
    const titles = list.flatMap(g => [g.row.title, g.o.vndbTitle]).filter(Boolean);
    const base = titles.map(partBase).find(Boolean);
    const plain = titles.map(t => clean(t).toLowerCase()).filter(t => usable(t));
    for (const b of new Set([base, ...plain].filter(Boolean))) { if (!bases.has(b)) bases.set(b, { numbered: [], plain: [] }); bases.get(b)[b === base ? 'numbered' : 'plain'].push(key); }
  }
  for (const { numbered, plain } of bases.values()) {
    const keys = [...new Set([...numbered, ...plain])];
    if (numbered.length && keys.length > 1) for (const key of keys.slice(1)) join(keys[0], key);
  }
  const groups = new Map();
  for (const key of byWork.keys()) { const root = find(key); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(key); }
  return [...groups.values()].filter(keys => keys.length > 1).map(keys => {
    const vids = keys.filter(key => /^v\d+$/.test(key)).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
    const key = vids.length ? 'series:vndb:' + vids[0] : 'series:title:' + crypto.createHash('sha256').update(keys.sort().join('|')).digest('hex').slice(0, 16);
    return { key, works: keys.map(k => ({ key: k, games: byWork.get(k), meta: meta.get(k) || null })) };
  });
}

const released = work => {
  const date = work.meta?.released || work.games.map(g => String(g.o.library?.release_date || '')).find(Boolean) || '';
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
};
function nameFor(works) {
  const ordered = [...works].sort((a, b) => (released(a) || '9999').localeCompare(released(b) || '9999'));
  return seriesName(ordered.map(work => {
    const plain = work.games.filter(g => !typed(g.o)), titles = (plain.length ? plain : work.games).map(g => g.row.title);
    const lib = work.games.flatMap(g => g.o.library?.names || []);
    return {
      shown: titles,
      original: [work.meta?.alttitle, ...work.games.map(g => g.o.vndbTitle)].filter(Boolean),
      latin: [work.meta?.title, ...lib].filter(Boolean)
    };
  }));
}

/* run inside series.cjs autoGroup's transaction */
function group(db, root, known = null) {
  let assigned = 0;
  const member = db.prepare('SELECT m.*,s.source series_source,s.recognition_key series_key FROM series_memberships m JOIN series s ON s.id=m.series_id WHERE m.game_id=?');
  const blocked = id => !!db.prepare('SELECT blocked FROM series_overrides WHERE game_id=?').get(id)?.blocked;
  const ignored = (id, key) => !!db.prepare('SELECT 1 FROM series_ignored WHERE game_id=? AND series_key=?').get(id, key);
  const versionsOnly = m => m && m.series_source === 'automatic' && String(m.series_key || '').startsWith('work:');
  for (const series of plan(db, root, known)) {
    const entries = series.works.flatMap(work => work.games.map(g => ({ ...g, work, m: member.get(g.row.id) })));
    /* where the series already lives: the 合集 (other than a versions-of-one-work one) holding most of its works */
    const homes = new Map();
    for (const e of entries) if (e.m && !versionsOnly(e.m)) { if (!homes.has(e.m.series_id)) homes.set(e.m.series_id, new Set()); homes.get(e.m.series_id).add(e.work.key); }
    /* a 合集 the user made is a home only while everything in it belongs to this series: new works never land in 「我的最爱」 */
    const ids = new Set(entries.map(e => e.row.id));
    const fits = id => entries.find(e => e.m?.series_id === id).m.series_source === 'automatic'
      || db.prepare('SELECT game_id FROM series_memberships WHERE series_id=?').all(id).every(m => ids.has(m.game_id));
    let home = [...homes.entries()].filter(([id]) => fits(id)).sort((a, b) => b[1].size - a[1].size)[0]?.[0] || db.prepare('SELECT id FROM series WHERE recognition_key=?').get(series.key)?.id || '';
    const movable = entries.filter(e => !blocked(e.row.id) && !ignored(e.row.id, series.key) && (!e.m || (versionsOnly(e.m) && e.m.source === 'automatic')));
    const inside = entries.filter(e => home && e.m?.series_id === home);
    if (new Set([...inside, ...movable].map(e => e.work.key)).size < 2 || !movable.length) continue;
    const t = Date.now();
    if (!home) {
      const { name, originalName } = nameFor(series.works);
      const developer = series.works.flatMap(w => w.games.map(g => String(g.o.library?.developer || ''))).find(Boolean) || '';
      home = 'series-' + crypto.randomUUID();
      db.prepare("INSERT INTO series(id,name,original_name,aliases,developer,recognition_key,sort_mode,source,created_at,updated_at) VALUES(?,?,?,?,?,?,'release','automatic',?,?)")
        .run(home, name || series.key, originalName, '[]', developer.slice(0, 200), series.key, t, t);
    }
    let order = db.prepare('SELECT COALESCE(MAX(custom_order),0) n FROM series_memberships WHERE series_id=?').get(home).n;
    const left = new Set();
    for (const e of movable.sort((a, b) => (released(a.work) || '9999').localeCompare(released(b.work) || '9999'))) {
      if (e.m) left.add(e.m.series_id);
      db.prepare(`INSERT INTO series_memberships(game_id,series_id,custom_order,source,evidence,edition,released_on) VALUES(?,?,?,'automatic',?,?,?)
        ON CONFLICT(game_id) DO UPDATE SET series_id=excluded.series_id,custom_order=excluded.custom_order,source='automatic',evidence=excluded.evidence,
        released_on=CASE WHEN series_memberships.released_on='' THEN excluded.released_on ELSE series_memberships.released_on END,story_order=NULL,release_order=NULL`)
        .run(e.row.id, home, ++order, e.work.key.startsWith('v') ? 'vndb:' + e.work.key : '', e.m?.edition || '', released(e.work));
      db.prepare('DELETE FROM series_suggestions WHERE game_id=?').run(e.row.id);
      assigned++;
    }
    /* works already in the 合集 before VNDB knew their date get it now, so release order holds */
    for (const e of inside) if (!e.m.released_on && released(e.work)) db.prepare("UPDATE series_memberships SET released_on=? WHERE game_id=? AND released_on=''").run(released(e.work), e.row.id);
    /* a versions-of-one-work 合集 left empty goes; one the user named or gave a cover stays (it shows nothing while empty) */
    for (const id of left) {
      const row = db.prepare('SELECT * FROM series WHERE id=?').get(id);
      if (row && !row.cover && !row.name_locked && !db.prepare('SELECT 1 FROM series_memberships WHERE series_id=?').get(id)) db.prepare('DELETE FROM series WHERE id=?').run(id);
    }
    db.prepare('UPDATE series SET updated_at=? WHERE id=?').run(t, home);
  }
  rename(db, root);
  return assigned;
}

/* an automatic series follows its works' names until the user renames it (series.name_locked) */
function rename(db, root) {
  const rows = db.prepare("SELECT * FROM series WHERE source='automatic' AND recognition_key LIKE 'series:%' AND COALESCE(name_locked,0)=0").all();
  if (!rows.length) return;
  const games = new Map(libraryGames(db, root).map(g => [g.row.id, g]));
  for (const row of rows) {
    const members = db.prepare('SELECT game_id FROM series_memberships WHERE series_id=?').all(row.id).map(m => games.get(m.game_id)).filter(Boolean);
    const byWork = new Map();
    for (const g of members) { const key = g.vid || 'game:' + g.row.id; if (!byWork.has(key)) byWork.set(key, []); byWork.get(key).push(g); }
    if (byWork.size < 2) continue;
    const meta = workRows(db, [...byWork.keys()].filter(key => /^v\d+$/.test(key)));
    const { name, originalName } = nameFor([...byWork].map(([key, list]) => ({ key, games: list, meta: meta.get(key) || null })));
    if (name && (name !== row.name || originalName !== row.original_name)) db.prepare('UPDATE series SET name=?,original_name=?,updated_at=? WHERE id=?').run(name, originalName, Date.now(), row.id);
  }
}

module.exports = { group, plan, workIds, seriesName, workName, stemOf, LINKS };
