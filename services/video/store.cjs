// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库里的视频。四张新表，纯新增：不改、不读、不搬任何旧表；旧版本打开同一个数据库时看不到它们，也不会动它们。
   作品编号 video-<16 位十六进制>，由来源算出，同一部重复添加还是同一条。移出库只打 removed_at，再加回来时看到哪里还在。
   listed：0 是只在服务器上点开看过介绍、还没播也没加入库的，库里不列。guess：从文件名认出的片名，用来查资料、建议归到一起。
   joined：用户归进来的一集（链接），重新扫文件夹时不删它。
   layout：这部作品的字幕怎么显示（哪几种语言、怎么排、放哪里、底色），空的跟着上一部。
   video_subtitles.role：file:… 是用户载入的一份字幕（以前是 study / assist / third），前面带 off: 的是他又不勾了的；inside:… 是取全过的内嵌字幕。
   form：anime / series / film，认不出是空的，用户能改。study：这部作品用户选的学习语言，空的跟着字幕走。
   ref 是来源自己的定位（本地路径、服务器里的编号），只在服务里用，不交给页面。 */
const crypto = require('node:crypto');
const names = require('./names.cjs');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS video_works (id TEXT PRIMARY KEY, title TEXT NOT NULL, source TEXT NOT NULL, ref TEXT NOT NULL, cover TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '', year TEXT NOT NULL DEFAULT '', offset_ms INTEGER NOT NULL DEFAULT 0, added_at INTEGER NOT NULL, opened_at INTEGER, removed_at INTEGER,
  listed INTEGER NOT NULL DEFAULT 1, guess TEXT NOT NULL DEFAULT '', original TEXT NOT NULL DEFAULT '', named INTEGER NOT NULL DEFAULT 0, info TEXT NOT NULL DEFAULT '', form TEXT NOT NULL DEFAULT '', study TEXT NOT NULL DEFAULT '', layout TEXT NOT NULL DEFAULT '', apart INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS video_episodes (work_id TEXT NOT NULL, episode_id TEXT NOT NULL, position INTEGER NOT NULL, title TEXT NOT NULL, ref TEXT NOT NULL, number REAL, about TEXT NOT NULL DEFAULT '', minutes INTEGER NOT NULL DEFAULT 0, joined INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (work_id, episode_id));
CREATE TABLE IF NOT EXISTS video_progress (work_id TEXT NOT NULL, episode_id TEXT NOT NULL, seconds REAL NOT NULL, duration REAL NOT NULL, finished INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, still TEXT NOT NULL DEFAULT '', line TEXT NOT NULL DEFAULT '', meaning TEXT NOT NULL DEFAULT '', PRIMARY KEY (work_id, episode_id));
CREATE TABLE IF NOT EXISTS video_subtitles (work_id TEXT NOT NULL, episode_id TEXT NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL, language TEXT NOT NULL DEFAULT '', cues TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (work_id, episode_id, role));
`;
const FORMS = ['anime', 'series', 'film'], MAX_EPISODES = 3000, MAX_OFFSET = 10 * 60 * 1000;
const hash = value => crypto.createHash('sha256').update(value).digest('hex').slice(0, 16);
/* 这个来源的这一部已经在库里了吗 */
const known = (db, source, key) => { const id = workId(source + '|' + key); return ensure(db).prepare('SELECT 1 FROM video_works WHERE id=? AND removed_at IS NULL AND listed=1').get(id) ? id : ''; };
const workId = key => 'video-' + hash(key);
const episodeId = key => 'ep-' + hash(key);
const clip = (value, size) => String(value ?? '').replace(/[\x00-\x1f]+/g, ' ').trim().slice(0, size);
const now = () => Math.floor(Date.now() / 1000);

/* 停下那一刻的原文和译文（line、meaning）是 2027-01-02 加的列：旧库补上空的，原来的进度和停帧不动 */
function ensure(db) {
  db.exec(SCHEMA);
  const has = new Set(db.prepare('PRAGMA table_info(video_progress)').all().map(one => one.name));
  for (const name of ['line', 'meaning']) if (!has.has(name)) db.exec(`ALTER TABLE video_progress ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`);
  return db;
}
/* 在视频线程里自己开一条连接，用完就关：恢复备份要换掉整个数据库文件，不能一直占着。
   请求返回以后才有结果的（整集字幕）也走这里，那时请求自己的连接已经关了 */
function open(root) {
  const db = new (require('node:sqlite').DatabaseSync)(require('../brand-migration.cjs').databasePath(root));
  try { db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;'); return db; } catch (error) { db.close(); throw error; }
}
function transaction(db, run) {
  db.exec('BEGIN IMMEDIATE');
  try { const value = run(); db.exec('COMMIT'); return value; } catch (error) { try { db.exec('ROLLBACK'); } catch {} throw error; }
}
function row(db, id) {
  const found = ensure(db).prepare('SELECT * FROM video_works WHERE id=? AND removed_at IS NULL').get(String(id || ''));
  if (!found) throw Error('VIDEO_NOT_FOUND');
  return { ...found, ref: JSON.parse(found.ref) };
}
function episode(db, id, episodeKey) {
  const found = db.prepare('SELECT * FROM video_episodes WHERE work_id=? AND episode_id=?').get(id, String(episodeKey || ''));
  if (!found) throw Error('VIDEO_EPISODE_NOT_FOUND');
  return { ...found, ref: JSON.parse(found.ref) };
}

/* work: { key, title, source, ref, cover, summary, year }；episodes: [{ key, title, ref }]。再次添加时更新标题和分集，不动进度、偏移和字幕 */
function save(db, work, episodes, { listed = true } = {}) {
  ensure(db);
  if (!episodes.length) throw Error('VIDEO_NO_EPISODES');
  const id = workId(work.source + '|' + work.key);
  return transaction(db, () => {
    db.prepare(`INSERT INTO video_works(id,title,source,ref,cover,summary,year,added_at,listed,guess,form) VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=CASE WHEN named OR info<>'' THEN title ELSE excluded.title END,ref=excluded.ref,cover=CASE WHEN excluded.cover='' THEN cover ELSE excluded.cover END,
      summary=CASE WHEN excluded.summary='' THEN summary ELSE excluded.summary END,year=CASE WHEN excluded.year='' THEN year ELSE excluded.year END,form=CASE WHEN form='' THEN excluded.form ELSE form END,
      listed=CASE WHEN removed_at IS NULL THEN MAX(listed,excluded.listed) ELSE excluded.listed END,added_at=CASE WHEN removed_at IS NULL THEN added_at ELSE excluded.added_at END,removed_at=NULL`)
      .run(id, clip(work.title, 300) || '—', work.source, JSON.stringify(work.ref || {}), String(work.cover || ''), clip(work.summary, 4000), clip(work.year, 10), now(), listed ? 1 : 0, clip(work.guess, 200), FORMS.includes(work.form) ? work.form : '');
    db.prepare('DELETE FROM video_episodes WHERE work_id=? AND joined=0').run(id);
    const insert = db.prepare('INSERT OR IGNORE INTO video_episodes(work_id,episode_id,position,title,ref,number,about,minutes) VALUES(?,?,?,?,?,?,?,?)');
    episodes.slice(0, MAX_EPISODES).forEach((one, index) => insert.run(id, episodeId(one.key), index, clip(one.title, 300) || String(index + 1), JSON.stringify(one.ref || {}), Number.isFinite(one.number) ? one.number : null, clip(one.about, 1000), Math.round(one.minutes) || 0));
    arrange(db, id);
    /* 只点开看过、没播也没加入的，一周后清掉 */
    for (const { id: old } of db.prepare('SELECT id FROM video_works w WHERE listed=0 AND added_at<? AND NOT EXISTS(SELECT 1 FROM video_progress p WHERE p.work_id=w.id)').all(now() - 7 * 86400)) erase(db, old);
    return id;
  });
}

function erase(db, id) { for (const table of ['video_episodes', 'video_progress', 'video_subtitles']) db.prepare(`DELETE FROM ${table} WHERE work_id=?`).run(id); db.prepare('DELETE FROM video_works WHERE id=?').run(id); }
/* 归进来的一集按集数插到该在的位置；有一集没写集数就排在最后 */
function arrange(db, id) {
  const list = db.prepare('SELECT episode_id,number,joined FROM video_episodes WHERE work_id=? ORDER BY joined,position').all(id);
  if (!list.some(one => one.joined)) return;
  const sorted = list.every(one => one.number !== null) ? [...list].sort((a, b) => a.number - b.number) : list, move = db.prepare('UPDATE video_episodes SET position=? WHERE work_id=? AND episode_id=?');
  sorted.forEach((one, at) => move.run(at, id, one.episode_id));
}
/* 把一条链接归进另一部，当它的一集：进度、字幕、存过的词和句子一起过去 */
function join(db, id, into, number) {
  const from = row(db, id), to = row(db, into), episodes = db.prepare('SELECT * FROM video_episodes WHERE work_id=?').all(from.id);
  if (from.source !== 'link' || from.id === to.id) throw Error('VIDEO_JOIN_INVALID');
  return transaction(db, () => {
    for (const one of episodes) {
      const wanted = Number.isFinite(number) && episodes.length === 1 ? number : one.number;
      db.prepare('INSERT OR REPLACE INTO video_episodes(work_id,episode_id,position,title,ref,number,about,minutes,joined) VALUES(?,?,100000,?,?,?,?,?,1)').run(to.id, one.episode_id, one.title, one.ref, wanted, one.about, one.minutes);
      for (const table of ['video_progress', 'video_subtitles']) db.prepare(`UPDATE OR REPLACE ${table} SET work_id=? WHERE work_id=? AND episode_id=?`).run(to.id, from.id, one.episode_id);
    }
    /* 旧的那一部自己也是一条链接时，它的那一集跟着按集数排 */
    if (to.source === 'link') db.prepare('UPDATE video_episodes SET joined=1 WHERE work_id=?').run(to.id);
    for (const table of ['examples', 'saved_sentences', 'lookup_events']) db.prepare(`UPDATE ${table} SET original=json_set(original,'$.bookId',?,'$.bookTitle',?) WHERE json_valid(original) AND json_extract(original,'$.bookId')=?`).run(to.id, to.title, from.id);
    if (from.opened_at > (to.opened_at || 0)) db.prepare('UPDATE video_works SET opened_at=? WHERE id=?').run(from.opened_at, to.id);
    erase(db, from.id); arrange(db, to.id);
    return { id: to.id };
  });
}
/* 刚贴的这一条和库里哪一部是同一部：片名一样就建议归到一起，归不归由用户定 */
function suggestion(works) {
  /* works 从新到旧排 */
  const known = works.filter(one => one.guess), age = one => known.indexOf(one);
  for (const one of known) {
    if (one.source !== 'link' || one.apart || one.count !== 1) continue;
    const same = known.filter(other => other.id !== one.id && ['link', 'local'].includes(other.source) && names.fold(other.guess) === names.fold(one.guess));
    /* 归进集数多的那部；都只有一集就归进先贴的 */
    const into = same.sort((a, b) => b.count - a.count || age(b) - age(a))[0];
    if (into && (into.count > 1 || age(into) > age(one))) return { id: one.id, title: one.name, into: into.id, intoTitle: into.title };
  }
  return null;
}
/* 库里已经有的同一部叫什么 */
const called = (db, guess) => guess ? db.prepare("SELECT title,original,guess FROM video_works WHERE removed_at IS NULL AND listed=1 ORDER BY added_at").all().find(one => [one.title, one.original, one.guess].some(name => names.fold(name) === names.fold(guess)))?.title || '' : '';
const keepApart = (db, id) => { db.prepare('UPDATE video_works SET apart=1 WHERE id=?').run(row(db, id).id); return { apart: true }; };

const lasting = one => one ? { episode: one.episode_id, seconds: one.seconds, duration: one.duration, finished: !!one.finished, updatedAt: one.updated_at } : null;
/* 接着看哪一集：最近看的那集；看完了就是下一集，没有下一集还是它 */
function resume(episodes, latest) {
  if (!latest) return { episode: episodes[0]?.episode_id || '', seconds: 0 };
  const at = episodes.findIndex(one => one.episode_id === latest.episode_id);
  if (at < 0) return { episode: episodes[0]?.episode_id || '', seconds: 0 };
  if (latest.finished && episodes[at + 1]) return { episode: episodes[at + 1].episode_id, seconds: 0 };
  return { episode: latest.episode_id, seconds: latest.finished ? 0 : latest.seconds };
}
/* 片子说的是哪种语言：用户选过的、查到的资料写着的最准；再看原名的文字和存过的字幕。看不出来就空着 */
const KANA = /[\u3041-\u3096\u30a1-\u30fa]/, HAN = /\p{Script=Han}/u, HANGUL = /\p{Script=Hangul}/u;
function languageOf(work, subtitle = '') {
  const info = work.info ? JSON.parse(work.info) : {}, name = work.original || work.title;
  const known = work.study || info.language || info.titles?.origin || '';
  if (known) return String(known).split('-')[0];
  if (work.form === 'anime' || KANA.test(name)) return 'ja';
  if (HANGUL.test(name)) return 'ko';
  /* 全是汉字、又和中文名写法不同的，是日文原名（半沢直樹） */
  if (HAN.test(name)) return subtitle || (work.original && work.original !== work.title ? 'ja' : '');
  return subtitle || (work.original ? 'en' : '');
}
/* 用户勾着要学的那一行字幕是哪种语言（自动翻译、母语那行不算） */
const chosenTongue = work => (work.layout ? readLayout(work.layout).lines || [] : []).find(one => !one.auto && one.language && one.slot !== 'native')?.language.split('-')[0] || '';
/* 正要看的那一集的标题，给「接着看」用 */
function titleOf(work, episode) { const { titles } = work.info ? JSON.parse(work.info) : {}, row = titles?.rows[episode]; return row ? { origin: titles.origin, rows: { [episode]: row } } : null; }
function shelf(db) {
  ensure(db);
  const episodes = db.prepare('SELECT episode_id,title,position,number FROM video_episodes WHERE work_id=? ORDER BY position');
  const latest = db.prepare('SELECT * FROM video_progress WHERE work_id=? ORDER BY updated_at DESC,rowid DESC LIMIT 1');
  const watched = db.prepare('SELECT COUNT(*) n FROM video_progress p JOIN video_episodes e ON e.work_id=p.work_id AND e.episode_id=p.episode_id WHERE p.work_id=? AND p.finished=1');
  const status = db.prepare('SELECT status FROM library_item_statuses WHERE item_id=?');
  return db.prepare('SELECT * FROM video_works WHERE removed_at IS NULL AND listed=1 ORDER BY added_at DESC,rowid DESC').all().map(work => {
    const list = episodes.all(work.id), last = latest.get(work.id), next = resume(list, last), at = list.findIndex(one => one.episode_id === next.episode);
    /* 单集按看到的时间算，多集按看完的集数算，正在看的那集按比例加进去 */
    const part = last && !last.finished && last.duration ? Math.min(1, last.seconds / last.duration) : 0;
    return { id: work.id, title: work.title, original: work.original, cover: work.cover, still: last?.still || '', line: last?.line || '', meaning: last?.meaning || '', source: work.source, form: work.form, language: languageOf(work, chosenTongue(work)), bangumi: work.info ? JSON.parse(work.info).bangumi || 0 : 0,
      /* 查到了资料、只有一集又不写第几集的动画是电影 */
      film: work.form === 'film' || work.form === 'anime' && !!work.info && (JSON.parse(work.info).film === true || list.length === 1 && list[0].number === null), origin: JSON.parse(work.ref).connection || '', item: work.ref, guess: work.guess, apart: work.apart, count: list.length, name: list[0]?.title || '', year: work.year, addedAt: work.added_at, openedAt: work.opened_at,
      episodes: list.length, at: at + 1, episode: next.episode, episodeTitle: list[at]?.title || '', titles: titleOf(work, next.episode), number: list[at]?.number ?? null, seconds: next.seconds, left: next.seconds && last?.duration ? last.duration - next.seconds : 0, started: !!last, progress: list.length ? Math.min(1, (watched.get(work.id).n + part) / list.length) : 0,
      libraryStatus: status.get('book:video:' + work.id)?.status || null };
  });
}
function detail(db, id) {
  const work = row(db, id);
  const progress = new Map(db.prepare('SELECT * FROM video_progress WHERE work_id=?').all(work.id).map(one => [one.episode_id, one]));
  const episodes = db.prepare('SELECT episode_id,title,position,number,about,minutes,ref FROM video_episodes WHERE work_id=? ORDER BY position').all(work.id);
  const latest = [...progress.values()].sort((a, b) => b.updated_at - a.updated_at)[0];
  return { work: { id: work.id, title: work.title, cover: work.cover, source: work.source, original: work.original, form: work.form, origin: work.ref.connection || '', seasons: work.ref.seasons || [], season: work.ref.item || '', info: work.info ? JSON.parse(work.info) : null, listed: !!work.listed, summary: work.summary, year: work.year, openedAt: work.opened_at, offsetMs: work.offset_ms },
    episodes: episodes.map(one => ({ id: one.episode_id, title: one.title, number: one.number, about: one.about, minutes: one.minutes, link: !!JSON.parse(one.ref).link, still: !!progress.get(one.episode_id)?.still, picture: JSON.parse(one.ref).picture || '', progress: lasting(progress.get(one.episode_id)) })), resume: resume(episodes, latest) };
}
/* 最后十来秒是片尾：剩不到 5%（最多 90 秒）就算看完 */
const ended = (at, duration) => duration > 0 && duration - at <= Math.min(90, duration * 0.05);
function saveProgress(db, id, episodeKey, at, duration) {
  const work = row(db, id), one = episode(db, work.id, episodeKey);
  if (!Number.isFinite(at) || at < 0 || !Number.isFinite(duration) || duration < 0) throw Error('VIDEO_PROGRESS_INVALID');
  const finished = ended(at, duration) ? 1 : 0;
  db.prepare(`INSERT INTO video_progress(work_id,episode_id,seconds,duration,finished,updated_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(work_id,episode_id) DO UPDATE SET seconds=excluded.seconds,duration=excluded.duration,finished=MAX(finished,excluded.finished),updated_at=excluded.updated_at`)
    .run(work.id, one.episode_id, at, duration, finished, Date.now());
  /* 服务器上的真的播过才算进了库；点开几秒就关的不算 */
  db.prepare('UPDATE video_works SET opened_at=?,listed=MAX(listed,?) WHERE id=?').run(now(), at >= 10 ? 1 : 0, work.id);
  return { saved: true, finished: !!finished };
}
function progress(db, id, episodeKey) {
  const one = db.prepare('SELECT * FROM video_progress WHERE work_id=? AND episode_id=?').get(id, episodeKey);
  /* 看完过又重新打开的从头放；重看到一半的接着放 */
  return one && !ended(one.seconds, one.duration) ? one.seconds : 0;
}
function saveOffset(db, id, value) {
  const work = row(db, id), offset = Math.round(Number(value));
  if (!Number.isFinite(offset) || Math.abs(offset) > MAX_OFFSET) throw Error('VIDEO_OFFSET_INVALID');
  db.prepare('UPDATE video_works SET offset_ms=? WHERE id=?').run(offset, work.id);
  return { offsetMs: offset };
}
function saveCover(db, id, cover, { replace = false } = {}) {
  const work = row(db, id);
  if (!work.cover || replace) db.prepare('UPDATE video_works SET cover=? WHERE id=?').run(cover, work.id);
}
/* 记住的显示方式：放哪里、底色、眼下是全显示还是只看第一行；lines 是显示哪几行字幕，从上到下，没有上限。
   一行：{ language, name } 是一条轨，{ language, auto } 是翻成这种语言的自动翻译；size、fade、peek 是这一行自己的样子，没写的用默认的 */
const LAYOUT = { view: ['all', 'first', 'none'], place: ['bottom', 'split'], back: ['none', 'shade', 'glass'] }, SLOTS = ['study', 'native', 'other'], MAX_LINES = 60;
const NUMBERS = { lift: [-20, 80] }, STYLE = { size: [30, 150], fade: [20, 100] };
const within = (given, limits) => Object.fromEntries(Object.entries(limits).filter(([name]) => Number.isFinite(given?.[name])).map(([name, [low, high]]) => [name, Math.max(low, Math.min(high, given[name]))]));
const lineOf = one => ({ ...(SLOTS.includes(one?.slot) && { slot: one.slot }), ...(typeof one?.language === 'string' && { language: clip(one.language, 63) }), ...(one?.auto === true && { auto: true }), ...(typeof one?.name === 'string' && { name: clip(one.name, 200) }), ...within(one, STYLE), ...(one?.peek === true && { peek: true }) });
/* 2027-01-01 以前最多三行：原文、译文、第三种语言，各有自己的几项，显示几行由 mode 定。读的时候换成上面那种单子，数据库里的原样不动，用户下次改了才存新的。
   没动过的默认值不算用户调过（更早的版本默认值还不一样，looks 不是 2 的就是）。看不懂的当没存过 */
const WAS = { assistSize: 64, thirdSize: 64, assistFade: 100, thirdFade: 87 }, OLDER = { assistSize: 60, thirdSize: 50, assistFade: 88, thirdFade: 70 };
function fromRoles(saved) {
  const { mode = 'dual', assist, third } = saved, value = name => saved[name] === WAS[name] || saved.looks !== 2 && saved[name] === OLDER[name] ? undefined : saved[name];
  const row = (name, slot, set) => lineOf({ slot: set === 'auto' ? 'native' : slot, auto: set === 'auto', size: value(name + 'Size'), fade: value(name + 'Fade'), peek: mode === 'peek' });
  const second = assist === 'off' ? [] : [row('assist', 'native', assist)], last = third !== 'off' && ['triple', 'peek'].includes(mode) ? [row('third', 'other', third)] : [];
  return { view: { main: 'first', none: 'none' }[mode] || 'all', lines: [{ slot: 'study' }, ...(saved.swapped ? [...last, ...second] : [...second, ...last])] };
}
function readLayout(text) {
  let saved; try { saved = JSON.parse(text); } catch { return {}; }
  if (!saved || typeof saved !== 'object') return {};
  const out = { ...Object.fromEntries(Object.entries(LAYOUT).filter(([name, allowed]) => allowed.includes(saved[name])).map(([name]) => [name, saved[name]])), ...within(saved, NUMBERS) };
  return Array.isArray(saved.lines) ? { ...out, lines: saved.lines.slice(0, MAX_LINES).map(lineOf) } : { ...out, ...fromRoles(saved) };
}
function layoutOf(db, id) {
  const text = row(db, id).layout || db.prepare("SELECT layout FROM video_works WHERE layout<>'' ORDER BY opened_at DESC LIMIT 1").get()?.layout;
  return text ? readLayout(text) : {};
}
const writeLayout = (db, id, layout) => { db.prepare('UPDATE video_works SET layout=? WHERE id=?').run(JSON.stringify(layout), row(db, id).id); return { layout }; };
/* 页面只交放哪里、底色这几项，哪几行不归它管 */
function saveLayout(db, id, given) {
  const { lines } = layoutOf(db, id), out = {};
  for (const [name, allowed] of Object.entries(LAYOUT)) if (allowed.includes(given?.[name])) out[name] = given[name];
  return writeLayout(db, id, { ...out, ...within(given, NUMBERS), ...(lines && { lines }) });
}
const saveLines = (db, id, lines) => writeLayout(db, id, { ...layoutOf(db, id), lines: lines.slice(0, MAX_LINES).map(lineOf) });
function saveSubtitle(db, id, episodeKey, role, name, language, cues, signs = []) {
  db.prepare(`INSERT INTO video_subtitles(work_id,episode_id,role,name,language,cues,updated_at) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(work_id,episode_id,role) DO UPDATE SET name=excluded.name,language=excluded.language,cues=excluded.cues,updated_at=excluded.updated_at`)
    .run(id, episodeKey, role, clip(name, 200), language, JSON.stringify({ cues, signs }), now());
}
const moveSubtitle = (db, id, episodeKey, role, next) => db.prepare('UPDATE OR REPLACE video_subtitles SET role=? WHERE work_id=? AND episode_id=? AND role=?').run(next, id, episodeKey, role);
function subtitles(db, id, episodeKey) {
  const out = {};
  for (const one of db.prepare('SELECT role,name,language,cues FROM video_subtitles WHERE work_id=? AND episode_id=?').all(id, episodeKey)) out[one.role] = { name: one.name, language: one.language, ...JSON.parse(one.cues) };
  return out;
}
/* 链接过期后重新贴的一条：还是这部作品，进度、偏移、字幕都留着 */
function relink(db, id, episodeKey, ref) {
  const work = row(db, id), one = episode(db, work.id, episodeKey), next = JSON.stringify(ref);
  if (!one.ref.link) throw Error('VIDEO_NOT_FOUND');
  if (work.ref.link === one.ref.link) db.prepare('UPDATE video_works SET ref=? WHERE id=?').run(next, work.id);
  db.prepare('UPDATE video_episodes SET ref=? WHERE work_id=? AND episode_id=?').run(next, work.id, one.episode_id);
  return one.ref.link;
}
/* 文件挪了地方：按文件名对回原来的分集，对不上名字的按顺序；编号不变，进度、字幕、存过的词都还在 */
function relocate(db, id, found) {
  const work = row(db, id), old = db.prepare('SELECT * FROM video_episodes WHERE work_id=? AND joined=0 ORDER BY position').all(work.id);
  if (work.source !== 'local') throw Error('VIDEO_NOT_FOUND');
  const left = [...found.episodes], base = value => String(value).split(/[\\/]/).pop().toLowerCase();
  const pairs = old.map(one => { const at = left.findIndex(item => base(item.ref.path) === base(JSON.parse(one.ref).path)); return [one, at >= 0 ? left.splice(at, 1)[0] : null]; });
  if (old.length === 1 && !pairs[0][1]) pairs[0][1] = left[0];
  if (!pairs.some(one => one[1])) throw Error('VIDEO_RELOCATE_MISMATCH');
  transaction(db, () => {
    db.prepare('UPDATE video_works SET ref=? WHERE id=?').run(JSON.stringify(found.work.ref), work.id);
    for (const [one, item] of pairs) if (item) db.prepare('UPDATE video_episodes SET ref=? WHERE work_id=? AND episode_id=?').run(JSON.stringify(item.ref), work.id, one.episode_id);
  });
  return { id: work.id };
}
/* 查到的资料：标题用户自己改过就不动 */
function saveInfo(db, id, info, one = null) {
  const work = row(db, id), titles = work.info ? JSON.parse(work.info).titles : null;
  db.prepare('UPDATE video_works SET info=? WHERE id=?').run(JSON.stringify({ ...info, ...(titles && titles.bangumi === (info.bangumi || 0) ? { titles } : {}) }), work.id);
  if (one) db.prepare('UPDATE video_works SET title=CASE WHEN named THEN title ELSE ? END,original=?,summary=?,year=?,form=? WHERE id=?').run(clip(one.title, 300) || work.title, clip(one.original, 300), clip(one.summary, 4000), clip(one.year, 10), one.form || work.form, work.id);
}
/* 各集的标题和资料放在一起；取的时候要好一会儿，资料可能已经换了，重新读一遍再写 */
function saveTitles(db, id, titles) {
  const work = row(db, id), info = work.info ? JSON.parse(work.info) : {};
  if ((info.bangumi || 0) !== titles.bangumi) return false;
  db.prepare('UPDATE video_works SET info=? WHERE id=?').run(JSON.stringify({ ...info, titles }), work.id);
  return JSON.stringify(info.titles?.rows || {}) !== JSON.stringify(titles.rows);
}
const parts = (db, id) => db.prepare('SELECT episode_id,title,number,ref FROM video_episodes WHERE work_id=? ORDER BY position').all(id).map(one => ({ ...one, ref: JSON.parse(one.ref) }));
/* 最近动过的在前 */
const recent = db => ensure(db).prepare('SELECT id FROM video_works WHERE removed_at IS NULL AND listed=1 ORDER BY MAX(COALESCE(opened_at,0),added_at) DESC').all().map(one => one.id);
/* 每一集停下的那一帧 */
const saveStill = (db, id, episodeKey, name, { line = '', meaning = '' } = {}) => db.prepare('UPDATE video_progress SET still=?,line=?,meaning=? WHERE work_id=? AND episode_id=?').run(name, clip(line, 300), clip(meaning, 300), row(db, id).id, String(episodeKey));
const still = (db, id, episodeKey) => db.prepare('SELECT still FROM video_progress WHERE work_id=? AND episode_id=?').get(row(db, id).id, String(episodeKey))?.still || '';
function saveForm(db, id, form) { if (!FORMS.includes(form)) throw Error('VIDEO_TITLE_INVALID'); db.prepare('UPDATE video_works SET form=? WHERE id=?').run(form, row(db, id).id); return { form }; }
const saveStudy = (db, id, tag) => db.prepare('UPDATE video_works SET study=? WHERE id=?').run(tag, row(db, id).id);
/* 没有单独选过的作品：上次给别的作品选的是哪种 */
const lastStudy = db => db.prepare("SELECT study FROM video_works WHERE study<>'' ORDER BY opened_at DESC LIMIT 1").get()?.study || '';
const list = (db, id) => { db.prepare('UPDATE video_works SET listed=1 WHERE id=?').run(row(db, id).id); return { listed: true }; };
/* 这条链接已经在库里的哪一部、哪一集 */
const linked = (db, key) => { const one = db.prepare("SELECT e.work_id id,e.episode_id episode FROM video_episodes e JOIN video_works w ON w.id=e.work_id WHERE json_extract(e.ref,'$.link')=? AND w.removed_at IS NULL ORDER BY e.position LIMIT 1").get(key); return one ? { ...one } : null; };
const usesLink = (db, key) => !!linked(db, key);
const links = (db, id) => db.prepare("SELECT DISTINCT json_extract(ref,'$.link') link FROM video_episodes WHERE work_id=?").all(row(db, id).id).map(one => one.link).filter(Boolean);
/* 服务器上的这一集在这台电脑上看过没有 */
const watched = (db, key) => !!db.prepare('SELECT 1 FROM video_progress p JOIN video_works w ON w.id=p.work_id WHERE p.episode_id=? AND w.removed_at IS NULL').get(episodeId(key));
function rename(db, id, title) {
  const work = row(db, id), next = clip(title, 300);
  if (!next) throw Error('VIDEO_TITLE_INVALID');
  db.prepare('UPDATE video_works SET title=?,named=1 WHERE id=?').run(next, work.id);
  return { title: next };
}
function remove(db, id) {
  const work = row(db, id);
  db.prepare('UPDATE video_works SET removed_at=? WHERE id=?').run(now(), work.id);
  return { removed: true };
}
const exists = (db, id) => !!ensure(db).prepare('SELECT 1 FROM video_works WHERE id=? AND removed_at IS NULL').get(id);

module.exports = { known, saveTitles, parts, recent, open, called, join, suggestion, keepApart, relocate, usesLink, links, watched, saveInfo, saveStill, still, saveForm, saveLayout, saveLines, layoutOf, saveStudy, lastStudy, list, episodeId, ensure, row, episode, save, shelf, detail, progress, saveProgress, saveOffset, saveCover, saveSubtitle, moveSubtitle, subtitles, relink, linked, rename, remove, exists, resume, workId };
