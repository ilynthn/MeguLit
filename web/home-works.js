// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页的一部作品：游戏、影视、漫画、小说，库里的和推荐来的，都在这里整理成同一种样子，大卡、封面条和下面各排只认这一种（2027-01-02 店主：四种类型同一套排法）。
   {kind:'game'|'video'|'manga'|'novel', form:work-kind.js 的键, key, lang, title, zh, cover, big, year, score, votes, from:评分来源, keys:[类型题材的键], tags:[Bangumi 原样标签],
    minutes, count, chars, maker, makerKind, summary, gameId|bookId|videoId, at:上次打开（毫秒）, done, progress:{main, rest}}
   只用已经取到的资料，不发请求。没有的字段就是空，页面那一行不出现。 */
import { titleLanguage } from './work-kind.js';
import { BOOK_PREFIX, VIDEO_PREFIX } from './library-items.js';

export const KINDS = ['game', 'video', 'manga', 'novel'];
const ms = value => { const n = typeof value === 'string' ? Date.parse(value) : Number(value) || 0; return n > 0 && n < 1e11 ? n * 1000 : n || 0; };

/* Bangumi 的用户标签 → 类型题材的键（和游戏用的是同一套键，口味才比得到一起）；没有键的几个自己带三语 */
const TAGS = [['romance', /恋爱|恋愛|爱情|纯爱|ラブコメ/], ['fantasy', /奇幻|魔幻|ファンタジー/], ['scifi', /科幻|^SF$/], ['mystery', /推理|悬疑|侦探|ミステリ/], ['thriller', /惊悚/], ['horror', /恐怖/],
  ['comedy', /搞笑|喜剧|コメディ/], ['healing', /治愈|治癒|癒し/], ['sliceOfLife', /日常/], ['adventure', /冒险/], ['action', /热血|战斗|动作|バトル/], ['school', /校园|学园|学園|青春/], ['isekai', /异世界|異世界/], ['magic', /魔法/],
  ['history', /历史|歴史|古装/], ['war', /战争/], ['crime', /犯罪/], ['family', /家庭/], ['sports', /运动|体育/], ['music', /音乐|音楽/], ['idol', /偶像/], ['mecha', /机战/], ['tokusatsu', /特摄/],
  ['yuri', /百合|^GL$/], ['boysLove', /耽美|^BL$/], ['nakige', /催泪/], ['utsuge', /致郁/], ['drama', /剧情/]];
const OWN_WORDS = { healing: { zh: '治愈', en: 'Heartwarming', ja: '癒し' }, adventure: { zh: '冒险', en: 'Adventure', ja: '冒険' }, history: { zh: '历史', en: 'Historical', ja: '歴史' }, tokusatsu: { zh: '特摄', en: 'Tokusatsu', ja: '特撮' } };
export const tagKeys = tags => TAGS.filter(([, match]) => (tags || []).some(tag => match.test(tag))).map(([key]) => key);
export const genreNames = (work, labels, locale, n = 3) => (work.keys || []).map(key => OWN_WORDS[key] || labels?.genres?.[key] || labels?.themes?.[key]).filter(Boolean).slice(0, n).map(label => label[locale] || label.zh);

/* 首页列表来的（services/home-works.cjs、home-feed.cjs 的 subject） */
export function bangumiWork(one) {
  return { ...one, from: 'Bangumi', keys: tagKeys(one.tags), maker: one.author || one.studio || one.director || '', makerKind: one.author ? 'author' : one.studio ? 'studio' : 'director' };
}
/* VNDB 来的（home-feed.cjs 的 work）；原来的字段都留着，下载、截图那些还要用 */
export function vndbGame(one, lang = '') {
  return { ...one, kind: 'game', form: 'game', key: one.vndb, lang: one.lang || lang, score: one.rating, from: 'VNDB', keys: [...(one.genres || []), ...(one.themes || [])], maker: one.dev || '', makerKind: 'studio' };
}

const clock = (seconds, locale) => { const all = Math.max(0, Math.round(seconds)), h = Math.floor(all / 3600), m = Math.floor(all / 60) % 60, s = String(all % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
const PROGRESS = {
  zh: { episode: n => `第 ${n} 集`, left: x => `还剩 ${x}`, chapter: n => `第 ${n} 话`, volume: n => `第 ${n} 卷`, page: n => `第 ${n} 页`, chars: n => `读了 ${n} 字`, percent: n => `${n}%`, hours: (h, m) => m ? `${h} 小时 ${m} 分钟` : `${h} 小时`, minutes: m => `${m} 分钟` },
  en: { episode: n => `Episode ${n}`, left: x => `${x} left`, chapter: n => `Chapter ${n}`, volume: n => `Volume ${n}`, page: n => `Page ${n}`, chars: n => `${n} characters read`, percent: n => `${n}%`, hours: (h, m) => m ? `${h} h ${m} min` : `${h} h`, minutes: m => `${m} min` },
  ja: { episode: n => `第${n}話`, left: x => `残り ${x}`, chapter: n => `第${n}章`, volume: n => `第${n}巻`, page: n => `${n}ページ`, chars: n => `${n}文字読みました`, percent: n => `${n}%`, hours: (h, m) => m ? `${h}時間${m}分` : `${h}時間`, minutes: m => `${m}分` }
};
export const durationText = (seconds, locale) => { const p = PROGRESS[locale] || PROGRESS.zh, all = Math.max(1, Math.round(seconds / 60)); return all < 60 ? p.minutes(all) : p.hours(Math.floor(all / 60), all % 60); };
/* 走到哪了：四种类型同一个样子，一个主数字加一句说明。游戏没有百分比，就是玩了多久、读了多少字；还没开始的是 null（2027-01-01 店主） */
export function progressOf(work, locale) {
  const p = PROGRESS[locale] || PROGRESS.zh, o = work.own; if (!o) return null;
  if (work.kind === 'game') return o.readingSeconds > 0 ? { main: durationText(o.readingSeconds, locale), rest: o.characters > 0 ? p.chars(Number(o.characters).toLocaleString(locale)) : '' }
    : o.characters > 0 ? { main: p.chars(Number(o.characters).toLocaleString(locale)), rest: '' } : null;
  if (work.kind === 'video') { if (!o.started) return null; const left = o.left > 0 ? p.left(clock(o.left, locale)) : ''; return o.episodes > 1 && (o.number || o.at) ? { main: p.episode(o.number || o.at), rest: left } : o.progress > 0 ? { main: p.percent(Math.max(1, Math.round(o.progress * 100))), rest: left } : null; }
  const b = o.progress; if (!b) return null;
  const percent = Math.round(b.percent * 100);
  if (work.kind === 'manga') { const main = o.volume?.number ? p.volume(o.volume.number) : o.chapterCount > 1 ? p.chapter((b.chapterIdx || 0) + 1) : ''; const rest = b.page > 0 ? p.page(b.page + 1) : percent ? p.percent(percent) : ''; return main || rest ? { main: main || rest, rest: main ? rest : '' } : null; }
  return { main: percent ? p.percent(percent) : p.chapter((b.chapterIdx || 0) + 1), rest: percent ? work.chapterTitle || (o.chapterCount > 1 ? p.chapter((b.chapterIdx || 0) + 1) : '') : work.chapterTitle || '' };
}
/* 右栏「长度」：一项或几项，没有就是空的 */
const LENGTH = {
  zh: { episodes: (n, m) => [`${n} 集`, m && `每集 ${m} 分钟`], minutes: m => `${m} 分钟`, hours: h => `约 ${h} 小时`, volumes: n => `${n} 卷`, chapters: n => `${n} 话`, chars: n => n >= 1e4 ? `${Math.round(n / 1e3) / 10} 万字` : `${n} 字` },
  en: { episodes: (n, m) => [`${n} episodes`, m && `${m} min each`], minutes: m => `${m} min`, hours: h => `About ${h} hours`, volumes: n => n === 1 ? '1 volume' : `${n} volumes`, chapters: n => `${n} chapters`, chars: n => `${n.toLocaleString('en')} characters` },
  ja: { episodes: (n, m) => [`全${n}話`, m && `1話${m}分`], minutes: m => `${m}分`, hours: h => `約${h}時間`, volumes: n => `${n}巻`, chapters: n => `全${n}話`, chars: n => n >= 1e4 ? `${Math.round(n / 1e3) / 10}万字` : `${n}字` }
};
export function lengthOf(work, locale) { return [lengthParts(work, locale)].flat().filter(Boolean); }
function lengthParts(work, locale) {
  const l = LENGTH[locale] || LENGTH.zh;
  if (work.kind === 'game') return work.minutes >= 60 ? l.hours(Math.round(work.minutes / 60)) : work.minutes > 0 ? l.minutes(work.minutes) : '';
  if (work.kind === 'video') return work.count > 1 ? l.episodes(work.count, work.minutes) : work.minutes > 0 ? l.minutes(work.minutes) : '';
  /* 库里的小说说手头这本有多长（字数，网文是话数），别的说一套几卷 */
  if (work.kind === 'novel' && work.own) { if (work.own.chars > 0) return l.chars(work.own.chars); if (work.own.chapterCount > 1) return l.chapters(work.own.chapterCount); }
  return work.count > 0 ? l.volumes(work.count) : '';
}

/* 库里的三类 → 同一种作品。facts：home_games 问到的 VNDB 资料（可能没有） */
export function ownGame(game, facts) {
  const base = facts ? vndbGame(facts) : { kind: 'game', form: 'game', shots: [], from: 'VNDB', rating: 0, votes: 0, zh: '', latin: '', year: 0, keys: [...(game.work?.genres || []), ...(game.work?.themes || [])], lang: '' };
  return { ...base, key: 'game:' + game.id, vndb: /^v\d+$/.test(game.vndbId || '') ? game.vndbId : '', title: facts?.title || game.title, lang: base.lang || titleLanguage(game.title), cover: game.cover || base.cover || '', own: game, gameId: game.id, seed: !!game.seed || !!base.seed,
    at: ms(game.lastPlayedAt || game.lastLaunchedAt), weight: 1 + Math.log1p((game.readingSeconds || 0) / 3600) + Math.log1p((game.characters || 0) / 1e4) };
}
/* facts：home_books 给的本机在线信息（可能没有）；中文界面先用中文简介，其余先用书自己的简介 */
export function ownBook(book, facts = {}, locale = 'zh') {
  const manga = book.classification?.kind === 'comic', language = String(book.language || '').split('-')[0];
  return { kind: manga ? 'manga' : 'novel', form: manga ? 'manga' : 'novel', key: BOOK_PREFIX + book.id, sid: facts.sid || '', from: 'Bangumi', lang: language || titleLanguage(book.title), title: book.title, zh: facts.zh || '', cover: book.cover || '', big: '', year: Number(book.publicationYear) || facts.year || 0,
    score: facts.score || 0, votes: facts.votes || 0, tags: facts.tags || [], keys: [...new Set([...(book.classification?.genres || []), ...(book.classification?.themes || []), ...tagKeys(facts.tags)])], count: facts.count || 0, maker: book.author || facts.author || '', makerKind: 'author',
    summary: (locale === 'zh' ? facts.summary || facts.intro : facts.intro || facts.summary) || '', own: book, bookId: book.id,
    at: book.progress || book.lastOpenedAt ? Math.max(ms(book.lastOpenedAt), ms(book.progress?.updatedAt)) : 0, done: (book.progress?.percent || 0) >= .995, weight: (book.lastOpenedAt ? 1 : 0) + 3 * (book.progress?.percent || 0) };
}
export function ownVideo(one) {
  const work = one.work ? bangumiWork(one.work) : { keys: [], tags: [], summary: '', score: 0, votes: 0, minutes: 0, maker: '' }, title = work.title || one.original || one.title;
  return { ...work, kind: 'video', form: one.kindForm || 'video', key: BOOK_PREFIX + VIDEO_PREFIX + one.id, lang: one.lang || '', title, zh: work.zh || (one.title !== title ? one.title : ''), cover: one.cover || work.cover || '', big: work.big || '', year: work.year || Number(one.year) || 0,
    count: work.count || (one.episodes > 1 ? one.episodes : 0), own: one, videoId: one.id, at: one.started ? ms(one.openedAt) : 0, done: one.progress >= .995, weight: one.started ? 1 + 3 * one.progress : 0 };
}

/* 几类作品轮流排：每一轮各出一部，哪类先排完就跳过，不让某一类占满 */
export function interleave(lists) {
  const out = [], most = Math.max(0, ...lists.map(list => list.length));
  for (let i = 0; i < most; i++) for (const list of lists) if (list[i]) out.push(list[i]);
  return out;
}
/* 简介里的分隔线去掉；中日两种文字都有时（Bangumi、VNDB 常见原文译文各一段），中文界面只留中文那几句 */
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/gu;
export function readable(text, locale) {
  const plain = String(text || '').replace(/^[\s\-=_*~―─—]{4,}$/gm, '');
  if (locale !== 'zh') return plain;
  const list = sentences(plain), japanese = one => (one.match(KANA) || []).length > one.length * .15, own = list.filter(one => !japanese(one));
  return own.length && own.length < list.length && own.join('').length >= 24 ? own.join('\n') : plain;
}
/* 简介分成整句：大卡只放完整的句子，放不下就少放一句，不切半句 */
export function sentences(text) {
  const plain = String(text || '').replace(/\r/g, '').replace(/[ \t　]*\n+[ \t　]*/g, '\n').trim();
  return plain.replace(/\b(Dr|Mr|Mrs|Ms|St|vs|Jr|Sr)\. /g, '$1.\u00a0').split('\n').flatMap(line => line.match(/[^。！？!?…]+?(?:\.(?=\s+[A-Z"“])|[。！？!?…]+)[”"」』）)]*|[^。！？!?…]+$/g) || []).map(one => one.trim()).filter(Boolean);
}
