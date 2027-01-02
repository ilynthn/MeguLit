// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 影视分区的推荐。每一部都带着依据，页面照着写理由，没有依据的不推：
     also      看过某一部的人也推荐它：AniList 上这部作品的 recommendations，rating 是净赞成票
     writer / director  和看过的某部真人剧同一位编剧或导演：Bangumi 的人物条目
     score     没看过片子时，和不够时补上的：AniList 的平均分，Bangumi 的评分和打分人数
   网络上只发片名、作品编号和人物编号，不发文件名、路径、链接、进度和帐号。结果存一天，断网用存着的；
   库里已经有的、成人的、某一部的续作不列。不给播放链接。 */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { api, routedFetch } = require('../novel/bangumi-network.cjs');
const anime = require('./anime.cjs'), pictures = require('./pictures.cjs'), store = require('./store.cjs'), { fold } = require('./names.cjs'), { signal } = require('./guard.cjs');

const DAY = 864e5, MOST = 31, SEEDS = 4, MIN_ALSO = 10, MIN_VOTES = 200, KEEP = 24;
const ADULT = new Set(['Hentai', 'Ecchi']);
const FIELDS = 'id type format isAdult genres episodes duration averageScore popularity countryOfOrigin startDate{year} title{native romaji english} coverImage{large} relations{edges{relationType}}';
const ALSO = `query($s:String){Page(perPage:6){media(search:$s,type:ANIME,isAdult:false){id title{native romaji english} synonyms recommendations(sort:RATING_DESC,perPage:14){nodes{rating mediaRecommendation{${FIELDS}}}}}}}`;
const BEST = `query($format:MediaFormat){Page(perPage:40){media(type:ANIME,format:$format,countryOfOrigin:"JP",isAdult:false,sort:SCORE_DESC,popularity_greater:120000){${FIELDS}}}}`;
/* Bangumi 真人剧和电影的排行：标签、平台、说的语言 */
const RANKS = { jdrama: { meta: ['日本', '电视剧'], platform: /日剧/, language: 'ja', form: 'series' }, usdrama: { meta: ['美国', '电视剧'], platform: /欧美剧/, language: 'en', form: 'series' }, jfilm: { meta: ['日本', '电影'], platform: /电影/, language: 'ja', form: 'film' }, ufilm: { meta: ['美国', '电影'], platform: /电影/, language: 'en', form: 'film' } };
const text = (value, size = 200) => typeof value === 'string' ? value.replace(/[\x00-\x1f]+/g, ' ').trim().slice(0, size) : '';
const offline = () => process.env.MEGULIT_OFFLINE === '1';

/* 去掉「第几季」以后的片名：同一部的几季只算一部，只推第一季 */
const SEASON = /[\s:：(（]*(?:season\s*(\d+)|第\s*([0-9一二三四五六七八九十]+)\s*[季期]|シーズン\s*(\d+))[)）]?\s*$/i;
const base = name => fold(String(name || '').replace(SEASON, ''));
const later = name => { const found = SEASON.exec(String(name || '')); return !!found && !/^(1|一)$/.test(found[1] || found[2] || found[3]); };

/* ── 两家来源 ── */
async function graph(query, variables, fetcher) {
  const answer = await fetcher('https://graphql.anilist.co', { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'MeguLit' }, body: JSON.stringify({ query, variables }), signal: signal(12000) });
  if (!answer.ok) throw Error('VIDEO_INFO_OFFLINE');
  return JSON.parse(await anime.limited(answer, 4 * 1024 * 1024))?.data?.Page?.media || [];
}
async function bangumi(root, route, body, fetcher) {
  const answer = await routedFetch(root, fetcher, api + route, { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, signal: signal(15000) });
  if (!answer.ok) throw Error('VIDEO_INFO_OFFLINE');
  return JSON.parse(await anime.limited(answer, 4 * 1024 * 1024));
}
const cover = value => { try { const url = new URL(value); return url.protocol === 'https:' && /(^|\.)anilist\.co$/.test(url.hostname) ? url.href : ''; } catch { return ''; } };
function fromAniList(one, reason) {
  const sequel = (one?.relations?.edges || []).some(edge => ['PREQUEL', 'PARENT'].includes(edge?.relationType));
  if (!Number.isSafeInteger(one?.id) || one.type !== 'ANIME' || one.isAdult || sequel || !['TV', 'TV_SHORT', 'MOVIE', 'ONA'].includes(one.format) || (one.countryOfOrigin && one.countryOfOrigin !== 'JP') || (one.genres || []).some(genre => ADULT.has(genre))) return null;
  const title = text(one.title?.native) || text(one.title?.romaji);
  return title && { id: 'al:' + one.id, title, names: { en: text(one.title?.english) || text(one.title?.romaji) || title }, year: Number(one.startDate?.year) || 0, episodes: Number(one.episodes) || 0, minutes: Number(one.duration) || 0, language: 'ja', form: one.format === 'MOVIE' ? 'film' : 'anime',
    image: cover(one.coverImage?.large), url: 'https://anilist.co/anime/' + one.id, reason: reason || { kind: 'score', score: (Number(one.averageScore) || 0) / 10, votes: 0 } };
}
function fromBangumi(one, reason, rank) {
  const made = one && Number(one.type) === 6 && !one.nsfw ? anime.subject(one) : null;
  if (!made?.id || !made.name) return null;
  const votes = Number(one.rating?.total) || 0, score = Number(one.rating?.score) || 0, language = rank?.language || made.language;
  return { id: 'bgm:' + made.id, title: made.name, names: { zh: made.nameCn || made.name }, year: Number(made.year) || 0, episodes: Number(one.total_episodes || one.eps) || 0, minutes: 0, language, form: rank?.form || made.form, image: made.image || made.large, url: 'https://bgm.tv/subject/' + made.id, votes, reason: reason || { kind: 'score', score, votes } };
}

/* ── 依据一：看过它的人还推荐什么 ── */
async function also(work, fetcher) {
  const names = [work.original, work.title].filter(Boolean).map(fold);
  const found = (await graph(ALSO, { s: work.original || work.title }, fetcher)).find(one => [one.title?.native, one.title?.romaji, one.title?.english, ...(one.synonyms || [])].some(name => name && names.includes(fold(name))));
  return (found?.recommendations?.nodes || []).filter(one => one?.rating >= MIN_ALSO).map(one => fromAniList(one.mediaRecommendation, { kind: 'also', title: work.title, votes: one.rating })).filter(Boolean);
}
/* ── 依据二：同一位编剧，没写编剧的看导演 ── */
async function sameHands(root, work, fetcher) {
  const id = Number(work.bangumi) || (await anime.search(root, work.original || work.title, { fetcher, signal: signal(15000) })).match?.id;
  if (!id) return [];
  const staff = await bangumi(root, `/subjects/${id}/persons`, null, fetcher), role = [['writer', /脚本|编剧/], ['director', /导演/]].map(([kind, match]) => ({ kind, match, people: (Array.isArray(staff) ? staff : []).filter(one => match.test(one?.relation || '')) })).find(one => one.people.length);
  if (!role) return [];
  const out = [];
  for (const person of role.people.slice(0, 2)) {
    const made = (await bangumi(root, `/persons/${Number(person.id)}/subjects`, null, fetcher)).filter(one => Number(one?.type) === 6 && role.match.test(one.staff || '') && one.id !== id);
    const full = await Promise.all([...new Map(made.map(one => [one.id, one])).values()].slice(0, 12).map(one => bangumi(root, `/subjects/${Number(one.id)}`, null, fetcher).catch(() => null)));
    out.push(...full.map(one => fromBangumi(one, { kind: role.kind, title: work.title })).filter(one => one && one.votes >= MIN_VOTES / 2).sort((a, b) => b.votes - a.votes));
  }
  return out;
}
/* ── 依据三：多少人打了几分 ── */
const best = async (format, fetcher) => (await graph(BEST, { format }, fetcher)).map(one => fromAniList(one)).filter(one => one?.reason.score);
async function ranked(root, name, fetcher) {
  const rank = RANKS[name], page = offset => bangumi(root, `/search/subjects?limit=20&offset=${offset}`, { keyword: '', sort: 'rank', filter: { type: [6], meta_tags: rank.meta, rank: ['>0'], nsfw: false } }, fetcher);
  const data = (await Promise.all([0, 20].map(page))).flatMap(one => Array.isArray(one?.data) ? one.data : []);
  /* 特摄另有观众，不混进日剧里推 */
  return data.filter(one => rank.platform.test(one?.platform || '') && !(one.tags || []).some(tag => /特[摄撮攝]/.test(tag?.name || ''))).map(one => fromBangumi(one, null, rank)).filter(one => one && one.votes >= MIN_VOTES);
}

/* ── 存着的 ── */
const file = root => path.join(root, 'data', 'cache', 'video-recommend.json');
function read(root) { try { const saved = JSON.parse(fs.readFileSync(file(root), 'utf8')); return { lists: saved.lists || {}, names: saved.names || {}, items: saved.items || {} }; } catch { return { lists: {}, names: {}, items: {} }; } }
function write(root, change) {
  const saved = read(root); change(saved);
  saved.lists = Object.fromEntries(Object.entries(saved.lists).sort((a, b) => b[1].at - a[1].at).slice(0, KEEP));
  const used = new Set(Object.values(saved.lists).flatMap(one => one.ids));
  for (const id of Object.keys(saved.items)) if (!used.has(id)) delete saved.items[id];
  /* 中文名按作品号（al:…）存，不是按单子里的那一项（条件#作品号）：留着的单子里还有的才留 */
  const named = new Set(Object.values(saved.items).map(one => one.id));
  for (const id of Object.keys(saved.names)) if (!named.has(id)) delete saved.names[id];
  try { fs.mkdirSync(path.dirname(file(root)), { recursive: true }); fs.writeFileSync(file(root) + '.tmp', JSON.stringify(saved)); fs.renameSync(file(root) + '.tmp', file(root)); } catch { /* 存不下就下次再问 */ }
}

const weave = lists => { const out = []; for (let at = 0; lists.some(list => at < list.length); at++) for (const list of lists) if (list[at]) out.push(list[at]); return out; };
/* 库里有的（按名字）和它的续作都不列 */
function unseen(items, works) {
  const mine = works.flatMap(one => [one.original, one.title]).map(base).filter(name => name.length > 1), had = new Set();
  return items.filter(one => {
    const all = [one.title, ...Object.values(one.names || {})], names = all.map(base).filter(Boolean);
    if (all.some(later)) return false;
    if (names.some(name => mine.some(own => name === own || own.length > 3 && name.startsWith(own)) || had.has(name))) return false;
    names.forEach(name => had.add(name)); return true;
  });
}
async function build(root, { form, language, learning }, seeds, fetcher) {
  const wants = (forms, speaks) => (form === 'all' || forms.includes(form)) && (!language || language === speaks);
  const anim = seeds.filter(one => one.form === 'anime' && wants(['anime', 'film'], 'ja')).slice(0, SEEDS), live = seeds.filter(one => one.form !== 'anime' && wants([one.form === 'film' ? 'film' : one.language === 'en' ? 'usdrama' : 'jdrama'], one.language)).slice(0, SEEDS - 1);
  const asks = [...anim.map(one => also(one, fetcher)), ...live.map(one => sameHands(root, one, fetcher))], personal = asks.length;
  const ja = [wants(['anime'], 'ja') && best('TV', fetcher), wants(['film'], 'ja') && best('MOVIE', fetcher), wants(['jdrama'], 'ja') && ranked(root, 'jdrama', fetcher), form === 'film' && wants(['film'], 'ja') && ranked(root, 'jfilm', fetcher)];
  const en = [wants(['usdrama'], 'en') && ranked(root, 'usdrama', fetcher), form === 'film' && wants(['film'], 'en') && ranked(root, 'ufilm', fetcher)];
  asks.push(...(learning === 'en' ? [...en, ...ja] : [...ja, ...en]).filter(Boolean));
  const answers = await Promise.allSettled(asks), lists = answers.map(one => one.status === 'fulfilled' ? one.value : []);
  if (!answers.some(one => one.status === 'fulfilled')) throw Error('VIDEO_INFO_OFFLINE');
  const fits = one => !!one && (form === 'all' || (one.form === 'film' ? form === 'film' : one.form === 'anime' ? form === 'anime' : form === (one.language === 'en' ? 'usdrama' : 'jdrama'))) && (!language || one.language === language);
  /* 正在学的语言先来；有依据是「你看过什么」的排在只有分数的前面 */
  const first = list => [...list.filter(one => one.language === learning), ...list.filter(one => one.language !== learning)];
  return { whole: answers.every(one => one.status === 'fulfilled'), items: [...first(weave(lists.slice(0, personal).map(list => list.filter(fits)))), ...weave(lists.slice(personal).map(list => list.filter(fits)))] };
}
const working = new Map();
async function list(request, { db, root, fetcher = fetch }) {
  const works = store.shelf(db), forms = ['all', 'anime', 'jdrama', 'usdrama', 'film'], form = forms.includes(request.form) ? request.form : 'all', language = /^[a-z]{2}$/.test(request.language || '') ? request.language : '', learning = /^[a-z]{2}$/.test(request.learning || '') ? request.learning : 'ja';
  const seeds = works.filter(one => one.started && ['anime', 'series', 'film'].includes(one.form)).sort((a, b) => b.openedAt - a.openedAt).slice(0, 12).map(one => ({ id: one.id, title: one.title, original: one.original, form: one.form, language: one.language, bangumi: one.bangumi }));
  const wanted = [form, language, learning].join('|'), key = wanted + '|' + crypto.createHash('sha256').update(seeds.map(one => one.id).join()).digest('hex').slice(0, 12);
  let saved = read(root);
  const fresh = saved.lists[key] && Date.now() - saved.lists[key].at < DAY;
  if (!fresh && !(offline() && fetcher === fetch)) {
    if (!working.has(root + key)) working.set(root + key, build(root, { form, language, learning }, seeds, fetcher).then(({ items, whole }) => {
      const kept = unseen(items, works).slice(0, MOST);
      /* 有一家没答上来的只存一会儿 */
      if (kept.length) write(root, now => { now.lists[key] = { at: whole ? Date.now() : Date.now() - DAY + 6e5, ids: kept.map(one => one.id) }; for (const { votes, ...one } of kept) now.items[key + '#' + one.id] = one; now.lists[key].ids = kept.map(one => key + '#' + one.id); });
    }).finally(() => working.delete(root + key)));
    await working.get(root + key).catch(() => {});
    saved = read(root);
  }
  /* 这次没问到：用同样种类和语言、存得最近的那一份 */
  const held = saved.lists[key] || Object.entries(saved.lists).filter(([name]) => name.startsWith(wanted + '|')).sort((a, b) => b[1].at - a[1].at)[0]?.[1];
  const items = unseen((held?.ids || []).map(id => saved.items[id]).filter(Boolean), works);
  return { items: items.map(({ image, ...one }) => ({ ...one, names: { ...one.names, ...(saved.names[one.id] ? { zh: saved.names[one.id] } : {}) } })) };
}
const byId = (root, id) => Object.values(read(root).items).find(one => one.id === id);
/* 拿原名去 Bangumi 对：名字完全对得上才算，同名的有好几部时年份也要一样 */
async function known(one, { root, fetcher }) {
  const name = one.title.replace(/\s*[(（]\d{4}[)）]\s*$/, ''), { match, options = [] } = await anime.search(root, name, { fetcher, signal: signal(15000) }).catch(() => ({}));
  const same = options.filter(item => fold(item.name) === fold(name) && Number(item.year) === one.year);
  return options.find(item => 'bgm:' + item.id === one.id) || match || (same.length === 1 ? same[0] : null);
}
/* AniList 没有中文名 */
async function names(request, { root, fetcher = fetch }) {
  const saved = read(root).names, ids = [...new Set((Array.isArray(request.ids) ? request.ids : []).filter(id => /^al:\d+$/.test(id)))].slice(0, 12), found = {};
  await Promise.all(ids.map(async id => {
    const one = byId(root, id);
    if (saved[id] || !one || offline() && fetcher === fetch) { if (saved[id]) found[id] = saved[id]; return; }
    const match = await known(one, { root, fetcher });
    if (match?.nameCn) found[id] = match.nameCn;
  }));
  const added = Object.keys(found).filter(id => !saved[id]);
  if (added.length) writeNames(root, Object.fromEntries(added.map(id => [id, found[id]])));
  return { names: found };
}
const writeNames = (root, added) => write(root, saved => Object.assign(saved.names, added));
async function picture(request, { root, fetcher = fetch }) {
  const one = byId(root, String(request.id || ''));
  if (!one?.image) return { data: '' };
  const kept = pictures.readPoster(root, 'recommend|' + one.id);
  if (kept || offline() && fetcher === fetch) return { data: kept };
  try {
    const answer = one.id.startsWith('bgm:') ? await routedFetch(root, fetcher, one.image, { signal: signal(15000) }) : await fetcher(one.image, { redirect: 'error', signal: signal(15000) });
    if (!answer.ok) return { data: '' };
    const bytes = await anime.limited(answer, 4 * 1024 * 1024);
    pictures.writePoster(root, 'recommend|' + one.id, bytes);
    return { data: pictures.dataUrl(bytes) };
  } catch { return { data: '' }; }
}
/* 简介用 Bangumi 上的，名字要完全对得上；没有就空着 */
async function about(request, { root, fetcher = fetch }) {
  const one = byId(root, String(request.id || ''));
  if (!one || request.locale !== 'zh' || offline() && fetcher === fetch) return { summary: '' };
  return { summary: (await known(one, { root, fetcher }))?.summary || '' };
}
const dispatch = (request, context) => request.operation === 'picture' ? picture(request, context) : request.operation === 'about' ? about(request, context) : request.operation === 'names' ? names(request, context) : list(request, context);
module.exports = { dispatch, unseen };
