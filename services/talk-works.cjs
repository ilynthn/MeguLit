// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 交流里的作品：帖子写着哪部作品（VNDB 或 Bangumi 编号，没有编号就按作品名），在这台电脑的库里对上它，给出封面和读到哪。
   只读本机，不发任何请求；进度只用来在这台电脑上决定哪些帖子先收着，写帖时由用户自己决定要不要带上。 */
const { within } = require('../core/request-cache.cjs');

const parse = value => { try { return JSON.parse(value || '{}') || {}; } catch { return {}; } };
/* 和服务器 relay/src/validate.js 的 gameKey 同一个写法 */
const keyOf = title => String(title || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const clip = (value, size) => [...String(value || '')].slice(0, size).join('');
const has = (db, table) => db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;

/* 读到哪：单卷的书按卷（读完才算这一卷），多章的按章，其余按百分比；读完了是 done */
function bookProgress(volume, chapters, read) {
  if (!read) return null;
  if (volume != null) return Number.isInteger(volume) && volume >= 1 && volume <= 9999 && read.percent > 0 ? { unit: 'volume', value: volume } : null;
  if (read.percent >= 0.995) return { unit: 'done' };
  if (chapters > 1) return { unit: 'chapter', value: Math.min(9999, read.chapter_idx + 1) };
  const percent = Math.round(read.percent * 100);
  return percent >= 1 ? { unit: 'percent', value: percent } : null;
}

function games(db, root) {
  const { workId } = require('./game-metadata.cjs');
  return db.prepare(`SELECT g.*, MAX(s.started_at) last_read_at, COALESCE(SUM(s.characters),0) characters FROM games g
    LEFT JOIN reading_sessions s ON s.game_id=g.id WHERE g.removed_at IS NULL AND g.hidden_at IS NULL GROUP BY g.id`).all().map(row => ({
    key: 'game:' + row.id, type: 'game', title: row.title, id: workId(root, row, parse(row.original)) || null, progress: null,
    characters: row.characters, at: Math.max(row.last_launched_at || 0, row.last_read_at || 0),
    cover: () => require('./store.cjs').imageData(root, 'covers', row.cover)
  }));
}

function books(db, root) {
  if (!has(db, 'novels')) return [];
  const library = require('./novel/library.cjs'), { label } = require('./novel/editions.cjs'), classification = require('./novel/classification.cjs');
  const kinds = new Map(has(db, 'novel_classification') ? db.prepare('SELECT * FROM novel_classification').all().map(row => [row.novel_id, row]) : []);
  return db.prepare(`SELECT n.*, p.chapter_idx, p.percent FROM novels n LEFT JOIN novel_progress p ON p.novel_id=n.id
    WHERE n.status='active' AND n.source!='hosted-preview'`).all().map(row => {
    const online = library.readOnlineInfo(root, row.id), wished = row.source === 'wish' && /^bangumi:(\d+)$/.exec(row.remote_id || '');
    const subject = online?.subjectId || Number(wished?.[1]) || 0;
    return {
      key: 'book:' + row.id, type: classification.resolve(kinds.get(row.id)).kind === 'comic' ? 'comic' : 'novel', title: row.title, id: subject ? 'b' + subject : null,
      progress: bookProgress(label(row.title).volume, row.chapter_count, row.percent == null ? null : row), characters: 0, at: row.last_opened_at || 0,
      cover: () => library.bookCover(root, row, online)
    };
  });
}

function videos(db, root) {
  if (!has(db, 'video_works')) return [];
  const seen = db.prepare(`SELECT e.number, e.position, p.finished FROM video_progress p JOIN video_episodes e ON e.work_id=p.work_id AND e.episode_id=p.episode_id
    WHERE p.work_id=? ORDER BY p.updated_at DESC LIMIT 1`), count = db.prepare('SELECT COUNT(*) n FROM video_episodes WHERE work_id=?');
  return db.prepare('SELECT id,title,original,info,cover,opened_at FROM video_works WHERE removed_at IS NULL').all().map(row => {
    const now = seen.get(row.id), many = count.get(row.id).n > 1, number = now && (Number.isInteger(now.number) && now.number > 0 ? now.number : now.position + 1);
    const subject = Number(parse(row.info).bangumi) || 0;
    return {
      key: 'video:' + row.id, type: 'video', title: row.original || row.title, id: subject ? 'b' + subject : null,
      progress: !now ? null : many ? { unit: 'episode', value: Math.min(9999, number) } : now.finished ? { unit: 'done' } : null, characters: 0, at: row.opened_at || 0,
      cover: () => require('./video/pictures.cjs').readCover(root, row.cover)
    };
  });
}

/* 最近读过的在前；同一部作品的几个版本、几卷，先遇到的（最近的）作数 */
const all = (db, root) => within(() => [...games(db, root), ...books(db, root), ...videos(db, root)].sort((a, b) => b.at - a.at));
const shown = row => ({ key: row.key, type: row.type, title: clip(row.title, 120), id: row.id, progress: row.progress, characters: row.characters, cover: row.cover() || '' });

/* 「你在看的」：最近打开过的几部 */
function recent(db, root, { limit = 4, query = '' } = {}) {
  const wanted = keyOf(query), seen = new Set(), out = [];
  for (const row of all(db, root)) {
    if (wanted ? !keyOf(row.title).includes(wanted) : !row.at) continue;
    const same = row.id || keyOf(row.title);
    if (seen.has(same)) continue;
    seen.add(same); out.push(shown(row));
    if (out.length >= Math.max(1, Math.min(40, limit))) break;
  }
  return out;
}
function one(db, root, { key = '', id = '', title = '' } = {}) {
  const rows = all(db, root), name = keyOf(title);
  const row = key && rows.find(x => x.key === key) || id && rows.find(x => x.id === id) || name && rows.find(x => keyOf(x.title) === name);
  return row ? shown(row) : null;
}
/* 帖子 → 库里的作品：{ 帖子编号: 库条目 }，封面只读用得到的 */
function match(db, root, posts) {
  const ids = new Map(), names = new Map(), out = {}, ready = new Map();
  if (!posts.some(post => post.work || post.game)) return out;
  for (const row of all(db, root)) {
    if (row.id && !ids.has(row.id)) ids.set(row.id, row);
    if (!names.has(keyOf(row.title))) names.set(keyOf(row.title), row);
  }
  for (const post of posts) {
    const row = post.work && ids.get(post.work.id) || post.game && names.get(keyOf(post.game));
    if (!row) continue;
    if (!ready.has(row.key)) ready.set(row.key, shown(row));
    out[post.id] = ready.get(row.key);
  }
  return out;
}

/* ---- 引用的句子里的词 ---- */
/* 列出来的词：有汉字的，或两个字以上的片假名词；から、ばかり 这种平假名的语法词不列 */
const WORD = /[\p{Script=Han}々]|^[\p{Script=Katakana}ー]{2,}$/u;
/* lookup：这台电脑上的 JMdict（查词窗口用的同一本）；只有旧词库时用旧词库的第一行 */
async function quotes(db, runtime, texts, lookup = null, language = 'zh') {
  const list = (Array.isArray(texts) ? texts : []).slice(0, 120).map(text => clip(text, 200)), { paragraphTokens, dictFor } = require('./daily.cjs');
  const lines = await paragraphTokens(runtime, list), words = [], seen = new Set(), known = db.prepare('SELECT 1 FROM vocabulary WHERE spelling=?');
  const ready = runtime?.learning?.(), learning = lookup && ready?.installed?.() ? ready : null;
  for (const [at, line] of lines.entries()) {
    for (const token of line.tokens || []) {
      const base = token.b || token.s;
      if (words.length >= 12 || seen.has(base) || !WORD.test(base)) continue;
      seen.add(base);
      const full = learning && await lookup(learning, base, token.s, language).catch(() => null);
      const entry = full ? { reading: full.readings?.[0], gloss: clip(String(full.definitions?.[0] || '').split(/[；;]/).map(x => x.trim()).filter(Boolean).slice(0, 2).join('；'), 30), spelling: full.spellings?.[0] } : dictFor(db, base);
      if (!entry?.gloss) continue;
      words.push({ base, surface: token.s, reading: entry.reading || token.r || '', gloss: entry.gloss, line: at, saved: !!(known.get(base) || entry.spelling && known.get(entry.spelling)) });
    }
  }
  return { lines, words };
}
/* 收进单词本：例句就是帖子里引用的那一句 */
async function saveWord(db, runtime, lookup, { base = '', surface = '', sentence = '' } = {}) {
  const learning = runtime?.learning?.();
  if (!learning?.installed?.()) throw Error('TOKENIZER_MISSING');
  const word = clip(base, 40), shape = clip(surface || base, 40), text = clip(sentence, 200);
  const entry = word && await lookup(learning, word, shape);
  if (!entry) throw Error('WORD_NOT_FOUND');
  const start = text.indexOf(shape), from = start < 0 ? 0 : [...text.slice(0, start)].length;
  const saved = require('./learning-insights.cjs').saveWord(db, entry, text ? { text, start: from, end: start < 0 ? 0 : from + [...shape].length } : null);
  runtime.emit?.('reader-event', { type: 'word-status-changed' });
  return saved;
}

module.exports = { keyOf, recent, one, match, quotes, saveWord, bookProgress };
