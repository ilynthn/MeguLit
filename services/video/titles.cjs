// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 每一集的标题：原文、中文、英文、日文各一份，界面按语言挑（web/episode-title.js）。
   三个公开接口，都不用帐号和 key：Bangumi（原文、中文）、TVmaze（英文）、Wikidata（中英日）。只发片名和条目编号。
   认集靠播出日期：各家的季分得不一样（连续编号、分割放送、特别篇），日期是一样的。没有日期才按集数，集数有两种解释的不填。
   译名是不是官方定的，三家都不标，界面上不写「官方」。取不到就留着上次的，过一阵再取。 */
const { api, routedFetch } = require('../novel/bangumi-network.cjs');
const anime = require('./anime.cjs'), names = require('./names.cjs');
const { signal: limited } = require('./guard.cjs');
const { hans } = require('../chinese-script.cjs');

const TVMAZE = 'https://api.tvmaze.com', WIKIDATA = 'https://query.wikidata.org/sparql';
const HOUR = 3600, DAY = 86400, MAX = 8 * 1024 * 1024, SUBJECTS = 10;
const { fold } = names;
const now = () => Math.floor(Date.now() / 1000);
const text = (value, size = 200) => typeof value === 'string' ? value.replace(/[\x00-\x1f]+/g, ' ').trim().slice(0, size) : '';
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u, HAN = /\p{Script=Han}/u, LATIN = /\p{Script=Latin}/u, HANGUL = /\p{Script=Hangul}/u;
/* 「第 3 集」「Episode 3」「TBA」不是标题 */
const PLAIN = /^(?:(?:episode|ep\.?|folge|chapter|エピソード)\s*#?\d+|第?\s*[\d一二三四五六七八九十百]+\s*[集话話回화회]|#?\d+(?:\.\d+)?|tba|tbd|未定)$/i;
const real = value => { const said = text(value); return said && !PLAIN.test(said.normalize('NFKC')) ? said : ''; };
/* 日文念法拼成的罗马字不算英文标题 */
const SOUND = /^(?:(?:[kgnhbpmr]y|sh|ch|ts|j|[kgsznhbpmyrwdtf])?[aiueoāīūēō]|n(?![aiueo])|(?:kk|ss|tt|pp|cc)(?=[a-z]))+$/, PARTICLE = /^(?:no|wa|ga|wo|ni|to|de|mo|na)$/, NOT = /ti|tu|di|du|si|hu|zi/;
const romaji = value => { const words = value.toLowerCase().split(/[^a-zāīūēō]+/).filter(Boolean); return words.length > 1 && words.some(one => PARTICLE.test(one)) && words.every(one => SOUND.test(one) && !NOT.test(one)); };
const day = value => /^\d{4}-\d{2}-\d{2}/.exec(value || '')?.[0] || '';
const shift = (date, by) => new Date(Date.parse(date + 'T00:00:00Z') + by * DAY * 1000).toISOString().slice(0, 10);

/* 一家一家慢慢问，同一家两次之间隔开；被拒绝、连不上就整次算没取全 */
const last = new Map(), pace = { gap: 600 };
async function ask(ctx, url, { init = {}, timeout } = {}) {
  const { host } = new URL(url), wait = (last.get(host) || 0) + pace.gap - Date.now();
  last.set(host, Date.now() + Math.max(0, wait));
  if (wait > 0) await new Promise(done => setTimeout(done, wait));
  const go = () => routedFetch(ctx.root, ctx.fetcher, url, { ...init, redirect: 'manual', headers: { Accept: 'application/json', ...init.headers }, signal: limited(timeout || 15000) }, { direct: true, timeout });
  /* 偶尔断一下的再问一次；对方明说不行的（4xx）不再问 */
  const answer = await go().catch(async error => { if (limited().aborted || /_HTTP_4/.test(error?.message)) throw error; await new Promise(done => setTimeout(done, pace.gap * 2)); return go(); });
  if (answer.status === 404) { await answer.body?.cancel().catch(() => {}); return null; }
  if (answer.status >= 300) { await answer.body?.cancel().catch(() => {}); return { moved: answer.headers.get('location') || '' }; }
  return JSON.parse(await anime.limited(answer, MAX));
}

/* 两边按播出日期对：深夜档有的算当天有的算第二天，整部差一天也认。同一天放好几集的，两边集数一样才按先后对。
   对上的太少说明不是同一部、同一季，一集都不认。
   sure：已经按编号确定是同一部，只是那边收得不全，对上几集算几集；差一天的仍要对上三集以上才认 */
function byDate(left, right, { part = 0.6, least = 2, sure = false } = {}) {
  const dated = left.filter(one => one.date), group = (list, key) => { const out = new Map(); for (const one of list) for (const date of new Set(key(one))) { if (!out.has(date)) out.set(date, []); out.get(date).push(one); } return out; };
  let best = new Map();
  for (const by of [0, 1, -1]) {
    const mine = group(dated, one => [shift(one.date, by)]), theirs = group(right, one => one.dates), pairs = new Map(), used = new Set();
    for (const [date, list] of mine) {
      const other = (theirs.get(date) || []).filter(one => !used.has(one));
      const pair = list.length === other.length ? list.map((one, at) => [one, other[at]]) : list.map(one => { const same = other.filter(item => item.number === one.number); return [one, same.length === 1 ? same[0] : null]; });
      for (const [one, item] of pair) if (item && !used.has(item)) { used.add(item); pairs.set(one, item); }
    }
    if (pairs.size > best.size && (!sure || !by || pairs.size > 2)) best = pairs;
  }
  return sure || best.size >= Math.min(least, dated.length) && best.size >= dated.length * part ? best : new Map();
}

/* ── Bangumi ── */
async function subjectOf(ctx, id) {
  const one = await ask(ctx, `${api}/subjects/${id}`);
  return one?.id ? { id, entry: anime.subject(one), type: Number(one.type), name: text(one.name), platform: text(one.platform, 40), country: (Array.isArray(one.meta_tags) ? one.meta_tags : []).join(' '), names: anime.aliases(one).map(name => text(name)).filter(Boolean) } : null;
}
async function partsOf(ctx, id) {
  const out = [];
  for (let offset = 0; offset < 2000;) {
    const page = await ask(ctx, `${api}/episodes?subject_id=${id}&limit=200&offset=${offset}`), list = Array.isArray(page?.data) ? page.data : [];
    for (const one of list) if (one?.type === 0 || one?.type === 1) out.push({ special: one.type === 1, ep: Number(one.ep) || 0, sort: Number(one.sort) || 0, number: Number(one.ep) || Number(one.sort) || 0, date: day(one.airdate), dates: [day(one.airdate)].filter(Boolean), name: real(one.name), cn: real(one.name_cn), about: text(one.desc, 600) });
    offset += list.length;
    if (!list.length || offset >= (Number(page.total) || 0)) break;
  }
  return out;
}
const related = async (ctx, id, type) => { const list = await ask(ctx, `${api}/subjects/${id}/subjects`); return (Array.isArray(list) ? list : []).filter(one => Number(one?.type) === type && ['续集', '前传'].includes(one.relation)).sort((a, b) => (a.relation === '前传') - (b.relation === '前传')).map(one => ({ id: Number(one.id), name: text(one.name), next: one.relation === '续集' })); };
/* 分割放送的后半：名字是前半的再加「第2クール」「Part 2」 */
const second = (name, whole) => fold(whole).startsWith(fold(name)) && /第\s*[2-9二三]\s*(?:クール|部分)|\bpart\.?\s*(?:[2-9]|ii)|(?:2nd|second)\s*cour|後半|后半/i.test(whole.normalize('NFKC'));

/* 是哪个条目。给不准的是空的 */
async function starts(ctx, group) {
  if (group.subject) return [group.subject];
  const dated = group.list.some(one => one.date);
  for (const title of group.titles.slice(0, 2)) {
    const list = await anime.find(ctx.root, title, { fetcher: ctx.fetcher, signal: limited(20000) }), named = anime.exact(list, title, group.season), same = named.length || !(group.season > 1) ? named : anime.exact(list, title, null);
    /* 第几季叫了别的名字：只对上第一季的，往后找要靠日期认 */
    if (same.length === 1 && !named.length && !dated) continue;
    if (same.length === 1) return [same[0].id];
    if (same.length > 1) {
      /* 两季同名（第二季没写「第2期」）：有日期就逐个对，没有就要写明第几季，而且一个接一个真的是续集 */
      const order = same.sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9')));
      if (dated) return order.map(one => one.id);
      if (!group.season || !order[group.season - 1]) return [];
      for (let at = 1; at < order.length; at++) if (!(await related(ctx, order[at - 1].id, Number(order[at].type))).some(one => one.next && one.id === order[at].id)) return [];
      return [order[group.season - 1].id];
    }
  }
  return [];
}
async function fromBangumi(ctx, group) {
  const found = new Map(), ids = await starts(ctx, group), out = { found, subject: null, all: [] };
  if (!ids.length) return out;
  const dated = group.list.filter(one => one.date), seen = new Set(ids), queue = [...ids], parts = new Map();
  if (dated.length) {
    /* 有日期：把前后几季都当成一张表来对，季怎么分都不怕 */
    let any = false;
    while (queue.length && parts.size < SUBJECTS) {
      const id = queue.shift(), list = await partsOf(ctx, id);
      parts.set(id, list); any ||= list.some(one => one.date);
      const pool = [...parts.values()].flat(), pairs = new Map([...byDate(dated.filter(one => !one.special), pool.filter(one => !one.special)), ...(dated.some(one => one.special) ? byDate(dated.filter(one => one.special), pool.filter(one => one.special), { part: 0 }) : [])]);
      if (pairs.size > found.size) { found.clear(); for (const [one, item] of pairs) found.set(one, item); }
      const mine = [...parts].find(([, rows]) => rows.some(row => [...found.values()].includes(row)))?.[0];
      if (mine) { out.id = mine; out.all = parts.get(mine).filter(one => !one.special); }
      if (found.size >= dated.length) break;
      if (!out.subject) out.subject = await subjectOf(ctx, id);
      for (const one of out.subject ? await related(ctx, id, out.subject.type) : []) if (!seen.has(one.id)) { seen.add(one.id); queue.push(one.id); }
    }
    if (any) {
      if (out.id && out.subject?.id !== out.id) out.subject = await subjectOf(ctx, out.id);
      /* 服务器有几集没写日期：前后都对上了的那个条目里按集数补 */
      if (out.id) for (const one of group.list) if (!one.date && !one.special && !found.has(one)) { const same = out.all.filter(row => row.ep === one.number); if (same.length === 1 && [...found].every(([mine, row]) => mine.special || row.ep === mine.number)) found.set(one, same[0]); }
      return out;
    }
    if (ids.length > 1) return out;
  }
  const id = ids[0], subject = await subjectOf(ctx, id), list = parts.get(id) || await partsOf(ctx, id), main = list.filter(one => !one.special);
  Object.assign(out, { id, subject, all: main });
  if (!subject || !main.length) return out;
  const regular = group.list.filter(one => !one.special), whole = regular.filter(one => Number.isInteger(one.number)), wanted = whole.map(one => one.number), count = Math.max(0, ...main.map(one => one.ep));
  const put = (rows, key, minus = 0) => { for (const one of whole) { const same = rows.filter(row => row[key] === one.number - minus); if (same.length === 1 && !found.has(one)) found.set(one, same[0]); } };
  /* 接着上一季数的编号：第 2 季从 13 集起 */
  const shifted = main.some(one => one.ep && one.sort !== one.ep), inSort = shifted && wanted.every(n => main.some(one => one.sort === n)), inside = wanted.filter(n => n <= count), splits = async () => (await related(ctx, id, subject.type)).filter(one => one.next && second(subject.name, one.name));
  if (!count) put(main, 'sort');
  else if (wanted.length && inside.length === wanted.length) { if (!inSort) put(main, 'ep'); }
  else if (inSort) { if (inside.length || !(await splits()).length) put(main, 'sort'); }
  else if (inside.length) { put(main, 'ep'); let before = count; for (const one of (await splits()).slice(0, 1)) put((await partsOf(ctx, one.id)).filter(row => !row.special), 'ep', before); }
  else if (!group.season && !shifted) {
    /* 没写第几季、从头数到底的编号：往后面几季找 */
    let from = id;
    for (let step = 0; step < 6 && found.size < whole.length; step++) {
      const next = (await related(ctx, from, subject.type)).filter(one => one.next && !seen.has(one.id));
      if (next.length !== 1) break;
      from = next[0].id; seen.add(from);
      const rows = (await partsOf(ctx, from)).filter(row => !row.special);
      if (!rows.some(one => one.ep && one.sort !== one.ep)) continue;
      put(rows, 'sort');
    }
  }
  for (const one of regular) if (Number.isFinite(one.number) && !Number.isInteger(one.number)) { const same = list.filter(row => row.sort === one.number); if (same.length === 1) found.set(one, same[0]); }
  return out;
}

/* ── TVmaze ── */
const tv = (ctx, path) => ask(ctx, TVMAZE + path);
const showOf = one => ({ id: Number(one.id), name: text(one.name), language: text(one.language, 40), year: day(one.premiered).slice(0, 4), imdb: /^tt\d+$/.test(one.externals?.imdb || '') ? one.externals.imdb : '', tvdb: Number(one.externals?.thetvdb) || 0 });
async function showById(ctx, { imdb, tvdb }) {
  for (const query of [tvdb ? 'thetvdb=' + tvdb : '', imdb ? 'imdb=' + imdb : ''].filter(Boolean)) {
    const answer = await tv(ctx, '/lookup/shows?' + query), id = answer?.id || /\/shows\/(\d+)/.exec(answer?.moved || '')?.[1];
    if (id) { const one = answer.id ? answer : await tv(ctx, '/shows/' + id); if (one?.id) return showOf(one); }
  }
  return null;
}
const sections = async (ctx, show) => { const list = await tv(ctx, `/shows/${show.id}/episodes?specials=1`); return (Array.isArray(list) ? list : []).slice(0, 4000).map(one => ({ season: Number(one.season) || 0, number: Number(one.number) || 0, special: one.type !== 'regular', date: day(one.airdate), dates: [day(one.airdate)].filter(Boolean), name: real(one.name) })); };
const SEASON = /\s*[(（]?(?:season|series)\s*\d+[)）]?\s*$|\s*\d+(?:st|nd|rd|th) season\s*$|\s*[(（]\d{4}[)）]\s*$|\s*第\s*\S+\s*[期季]\s*$/i;
/* ladder：要认的那一季完整的各集（Bangumi 有就用它的，比手里的几集全） */
/* TVmaze 只认英文名和少数别名：拿原名在 Wikidata 里找完全同名的剧，只有一部才用它记着的编号 */
async function byName(ctx, title, language) {
  const said = title.replace(/["\\\r\n]/g, ''), answer = await ask(ctx, WIKIDATA + '?' + new URLSearchParams({ format: 'json', query: `SELECT ?s ?i ?t WHERE { ?s rdfs:label "${said}"@${language}; wdt:P31/wdt:P279* wd:Q5398426. OPTIONAL { ?s wdt:P345 ?i } OPTIONAL { ?s wdt:P4835 ?t } } LIMIT 20` }), { timeout: 25000, init: { headers: { Accept: 'application/sparql-results+json' } } });
  const list = Array.isArray(answer?.results?.bindings) ? answer.results.bindings : [];
  return new Set(list.map(one => one.s?.value)).size === 1 ? { imdb: /^tt\d+$/.test(list[0].i?.value || '') ? list[0].i.value : '', tvdb: Number(list[0].t?.value) || 0 } : {};
}
async function fromTv(ctx, group, { titles, ladder, origin }) {
  const regular = ladder.filter(one => !one.special), dated = regular.filter(one => one.date), trust = group.ids.imdb || group.ids.tvdb ? await showById(ctx, group.ids) : null;
  const wanted = new Set(titles.map(one => fold(one.replace(SEASON, '')))), shows = [];
  if (trust) shows.push({ ...trust, exact: true });
  else {
    const queries = [...new Set(titles.map(one => one.replace(SEASON, '').trim()))].sort((a, b) => HAN.test(a) - HAN.test(b)).slice(0, 3);
    for (const query of queries) {
      const list = (await tv(ctx, '/search/shows?q=' + encodeURIComponent(query))) || [];
      for (const { show } of Array.isArray(list) ? list.slice(0, 8) : []) if (show?.id && !shows.some(one => one.id === show.id)) { const one = showOf(show); shows.push({ ...one, exact: wanted.has(fold(one.name)) }); }
      if (shows.some(one => one.exact)) break;
    }
  }
  const exact = shows.filter(one => one.exact), tongue = { ja: 'Japanese', en: 'English', zh: 'Chinese', ko: 'Korean' }[origin];
  const order = [...exact, ...(dated.length > 2 ? shows.filter(one => !one.exact && one.language === tongue) : [])].slice(0, 4);
  const other = async () => {
    const title = (titles.find(one => KANA.test(one) || HAN.test(one)) || '').replace(SEASON, ''), ids = title && dated.length > 1 && ['ja', 'zh'].includes(origin) ? await byName(ctx, title, origin) : {}, show = ids.imdb || ids.tvdb ? await showById(ctx, ids) : null;
    return show && !shows.some(one => one.id === show.id) ? [{ ...show, exact: true }] : [];
  };
  for (let at = 0; at < order.length || !trust && at === order.length && order.push(...await other()); at++) {
    const show = order[at];
    const all = await sections(ctx, show), list = all.filter(one => !one.special);
    let pairs = dated.length && (dated.length > 1 || show.exact) ? byDate(dated, list, show.exact ? {} : { part: 0.9, least: 3 }) : new Map();
    /* 两边都没有日期可对：名字完全一样而且只有这一部，才按第几季第几集。动画的季各家分法不同，只有一季的才敢用 */
    if (!pairs.size && !dated.length && exact.length === 1 && show.exact) {
      const seasons = new Set(list.map(one => one.season)), season = show.language === 'Japanese' ? seasons.size === 1 && !(group.season > 1) && Math.max(...regular.map(one => one.number || 0)) <= list.length ? [...seasons][0] : 0 : group.season || (seasons.size === 1 ? [...seasons][0] : 0);
      if (season) pairs = new Map(regular.map(one => [one, list.find(row => row.season === season && row.number === one.number)]).filter(one => one[1]));
    }
    if (pairs.size) { for (const [one, item] of byDate(ladder.filter(row => row.special && row.date), all.filter(row => row.special), { part: 0 })) pairs.set(one, item); return { show, pairs }; }
  }
  return { show: trust, pairs: new Map() };
}

/* ── Wikidata ── */
const QUERY = claim => `SELECT ?e ?d ?sn ?n (LANG(?l) AS ?g) ?l WHERE { ?s ${claim}. ?e wdt:P179 ?s; wdt:P31/wdt:P279* wd:Q1983062. OPTIONAL { ?e wdt:P577 ?d } OPTIONAL { ?e p:P4908 ?x. ?x ps:P4908 ?y. OPTIONAL { ?x pq:P1545 ?n } OPTIONAL { ?y p:P179/pq:P1545 ?sn } } ?e rdfs:label ?l FILTER(LANG(?l) IN ("en","ja","zh","zh-hans","zh-cn","zh-hant","zh-tw","zh-hk")) }`;
const bare = value => value.replace(/\s*[(（][^()（）]*(?:エピソード|ドラマ|アニメ|episode|剧|劇|集|话|話)[^()（）]*[)）]$/i, '').trim();
async function fromWikidata(ctx, ids) {
  const claim = ids.imdb ? `wdt:P345 "${ids.imdb}"` : ids.tvdb ? `wdt:P4835 "${ids.tvdb}"` : ids.tvmaze ? `wdt:P8600 "${ids.tvmaze}"` : '';
  if (!claim) return [];
  const answer = await ask(ctx, WIKIDATA + '?' + new URLSearchParams({ format: 'json', query: QUERY(claim) }), { timeout: 25000, init: { headers: { Accept: 'application/sparql-results+json' } } }), out = new Map();
  for (const row of Array.isArray(answer?.results?.bindings) ? answer.results.bindings : []) {
    const key = row.e?.value; if (!key) continue;
    if (!out.has(key)) out.set(key, { dates: [], said: {}, season: Number(row.sn?.value) || 0, number: Number(row.n?.value) || 0 });
    const one = out.get(key), date = day(row.d?.value);
    if (date && !one.dates.includes(date)) one.dates.push(date);
    if (row.l) one.said[row.g.value] = real(bare(text(row.l.value)));
  }
  return [...out.values()].sort((a, b) => a.season - b.season || a.number - b.number).map(({ said, ...one }) => ({ ...one, en: LATIN.test(said.en || '') ? said.en : '',
    /* 没有译名的条目常把英文原样填在别的语言里 */
    ja: KANA.test(said.ja || '') || HAN.test(said.ja || '') ? said.ja : '', zh: [said['zh-hans'], said['zh-cn'], said.zh, said['zh-tw'], said['zh-hk'], said['zh-hant']].find(one => HAN.test(one || '') && !KANA.test(one)) || '' }));
}

/* ── 合起来 ── */
function originOf(subject, parts, show, titles) {
  const place = (subject?.platform || '') + ' ' + (subject?.country || '');
  if (subject?.type === 6) { if (/日剧/.test(place)) return 'ja'; if (/欧美/.test(place)) return show && show.language !== 'English' ? '' : 'en'; if (/华语/.test(place)) return 'zh'; if (/韩/.test(place)) return 'ko'; }
  if (subject?.type === 2) { if (KANA.test(subject.name) || parts.some(one => KANA.test(one.name))) return 'ja'; if (/中国/.test(place)) return 'zh'; if (/美国|英国|欧美/.test(place)) return 'en'; if (HAN.test(subject.name)) return 'ja'; }
  const told = { Japanese: 'ja', English: 'en', Chinese: 'zh', Korean: 'ko' }[show?.language];
  return told || (show ? '' : titles.some(one => KANA.test(one)) ? 'ja' : '');
}
/* 一季（文件夹里有好几季的一季一季来）。group: { list, season, titles, subject, ids }，list 是 { id, number, date, special } */
async function season(ctx, group) {
  const rows = {}, failed = [], once = async (name, run, otherwise) => { try { return await run(); } catch (error) { if (limited().aborted || /^VIDEO_CANCELLED$/.test(error?.message)) throw error; failed.push(name); return otherwise; } };
  const book = await once('bangumi', () => fromBangumi(ctx, group), { found: new Map(), subject: null, all: [] });
  const titles = [...new Set([...(book.subject?.names || []), ...group.titles])], ladder = book.all.length ? [...new Set([...book.all, ...book.found.values()])] : group.list;
  const origin = originOf(book.subject, book.all, null, titles), { show, pairs } = await once('tvmaze', () => fromTv(ctx, group, { titles, ladder, origin }), { show: null, pairs: new Map() });
  const ids = { imdb: group.ids.imdb || show?.imdb, tvdb: group.ids.tvdb || show?.tvdb, tvmaze: show?.id }, wiki = show || group.ids.imdb || group.ids.tvdb ? await once('wikidata', () => fromWikidata(ctx, ids), []) : [];
  const dated = ladder.map(one => ({ one, number: one.number, date: one.date || pairs.get(one)?.date || '' })), known = new Map([...byDate(dated, wiki, { sure: true })].map(([row, item]) => [row.one, item]));
  for (const [one, item] of pairs) if (!known.has(one) && !item.special) { const same = wiki.filter(row => row.season === item.season && row.number === item.number); if (same.length === 1 && (!same[0].dates.length || fold(same[0].en) === fold(item.name))) known.set(one, same[0]); }
  const source = originOf(book.subject, book.all, show, titles);
  for (const mine of group.list) {
    const part = book.found.get(mine), key = part || mine, item = pairs.get(key), label = known.get(key), row = {};
    const english = item?.name && LATIN.test(item.name) && !(source === 'ja' && romaji(item.name)) ? item.name : label?.en && !(source === 'ja' && romaji(label.en)) ? label.en : '';
    Object.assign(row, { zh: await hans(part?.cn || label?.zh), en: english, ja: label?.ja, about: await hans(part?.about) });
    /* Bangumi 的原名就是原文；欧美剧的条目偶尔填的是译名，文字对不上的不当原文 */
    const own = part?.name || '', fits = { ja: !HANGUL.test(own), zh: HAN.test(own) && !KANA.test(own), ko: HANGUL.test(own), en: LATIN.test(own) && !HAN.test(own) }[source] ?? true;
    if (own && fits) { row.own = own; if (source) row[source] = own; } else if (source && row[source]) row.own = row[source];
    rows[mine.id] = Object.fromEntries(Object.entries(row).filter(([, value]) => value));
  }
  /* 正片全落在同一个条目里，才说得上「就是这一部」：接着数到下一季、分割放送两个条目的都不算 */
  const main = group.list.filter(one => !one.special && book.found.has(one));
  return { rows, failed, origin: source, entry: main.length && main.every(one => book.all.includes(book.found.get(one))) ? book.subject?.entry || null : null };
}

const SPECIAL = /(?:^|[\s[(._-])(?:SP|OVA|OAD|NC(?:OP|ED)|PV|CM|Menu|Extras?|Bonus)\s*\d*(?=$|[\s\])._-])|特[别別]篇|特別編|番外|特典|スペシャル/i;
/* work 是库里的一行（store.row），episodes 是各集，facts 是服务器自己知道的（media-server.cjs facts） */
function groups(work, episodes, info, facts = null) {
  const own = names.parse(work.title), titles = [...new Set([facts?.original, work.guess, work.original, facts?.name, work.guess ? '' : own.title].filter(Boolean).map(one => names.bare(one, names.parse(one).season)))], out = new Map();
  for (const one of episodes) {
    const told = facts?.episodes[one.ref.item], file = ['local', 'link', 'dav', 'list'].includes(work.source), known = file ? names.parse(one.title.split(' / ').pop()) : null;
    /* 子文件夹写着第几季的，文件名里不一定再写 */
    const folder = file && one.title.includes(' / ') ? names.parse(one.title.split(' / ')[0]).season : null, number = told?.season ?? known?.season ?? folder ?? facts?.season ?? own.season;
    const special = number === 0 || file && SPECIAL.test(one.title) && !SPECIAL.test(work.title), key = special && facts ? facts.season ?? 0 : number ?? '';
    if (!out.has(key)) out.set(key, { season: number === 0 ? facts?.season || null : number, titles, ids: facts?.ids || {}, list: [] });
    /* 文件里的特别篇没有日期可对，认不准，留着不填 */
    if (!special || told?.date) out.get(key).list.push({ id: one.episode_id, number: one.number, date: told?.date || '', special });
  }
  const list = [...out.values()].filter(one => one.list.length);
  /* 用户选过或对准过的条目：只有一季时就是它；好几季混在一起时自动对准的是第一季，用户自己选的说不准是哪一季 */
  if (info.bangumi) { const first = list.length === 1 ? list[0] : info.manual ? null : list.find(one => !(one.season > 1)); if (first) first.subject = info.bangumi; }
  return list;
}

/* 该不该去取：没取过、换了条目、多出了新的集马上取；取全了的隔很久看一眼，刚播的隔一天；没取到的越隔越久 */
function due(work, episodes) {
  const info = work.info ? JSON.parse(work.info) : {}, kept = info.titles;
  if (work.form === 'film' || !episodes.some(one => Number.isFinite(one.number)) && episodes.length < 2) return false;
  if (['service', 'list'].includes(work.source) && !info.bangumi) return false;
  if (!kept || (info.bangumi || 0) !== kept.bangumi || episodes.some(one => !Object.hasOwn(kept.rows, one.episode_id))) return !kept?.fails || kept.next <= now();
  return kept.next <= now();
}
/* 返回 { titles, entry }：entry 是认准了的 Bangumi 条目，没查过资料的作品拿它补封面和简介 */
async function collect(ctx, work, episodes, facts = null) {
  const info = work.info ? JSON.parse(work.info) : {}, before = info.titles && (info.bangumi || 0) === info.titles.bangumi ? info.titles : null, parts = [];
  for (const group of groups(work, episodes, info, facts)) parts.push(await season(ctx, group));
  const failed = [...new Set(parts.flatMap(one => one.failed))], rows = {};
  /* 有一家没连上：它上次给的先留着 */
  for (const { episode_id: id } of episodes) { const fresh = parts.find(one => one.rows[id])?.rows[id] || {}; const row = failed.length ? { ...before?.rows[id], ...fresh } : fresh; if (!failed.length || Object.keys(row).length) rows[id] = row; }
  const fails = failed.length ? Math.min(8, (before?.fails || 0) + 1) : 0, full = Object.keys(rows).length === episodes.length && Object.values(rows).every(one => one.own && one.zh && one.en && one.ja);
  const entry = !info.bangumi && parts.length === 1 && parts[0].entry || null;
  return { entry, titles: { bangumi: info.bangumi || 0, origin: parts.find(one => one.origin)?.origin || before?.origin || '', rows, fails, next: now() + (fails ? Math.min(DAY, HOUR / 2 * 2 ** (fails - 1)) : full ? 90 * DAY : Object.values(rows).some(one => !one.own) ? DAY : 7 * DAY) } };
}
/* 整次都没成（超时、服务器连不上）也记一笔，别每次打开都去撞 */
const missed = work => { const info = work.info ? JSON.parse(work.info) : {}, kept = info.titles, fails = Math.min(8, (kept?.fails || 0) + 1); return { bangumi: kept?.bangumi ?? (info.bangumi || 0), origin: kept?.origin || '', rows: kept?.rows || {}, fails, next: now() + Math.min(DAY, HOUR / 2 * 2 ** (fails - 1)) }; };

module.exports = { due, collect, missed, groups, byDate, real, pace };
