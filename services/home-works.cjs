// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页混合推荐（web/home-discover.js）要的作品资料，都来自软件已经接着的 VNDB 和 Bangumi 公开数据，不发库里的内容：
   - works()：影视、漫画、小说各一份 Bangumi 列表（按排名，只要全年龄的）。一次列表请求就带着评分、简介、集数、每集多长、制作，不用再逐部问。
     和 home-feed.cjs 存在同一个缓存里，12 小时内直接用，旧的先给、后台再问。一份份各存各的：慢的那份不拖着别的，先答已经到了的，pending 说还有没到的，页面过一会儿再来问。
     列表接口中转上没有，直连和用户自己设的代理都不通时给空的，页面用别的来源顶上。
   - games()：几部 VNDB 作品的原文语言、游玩时长、评分和截图（大卡的「长度」，以及库里的游戏是哪种语言），按作品号存；另答哪几部已适配。
   - scenes()：库里的游戏玩的时候留下的、没有台词的画面。
   - videos()：库里的影视，配上认出来的那部 Bangumi 条目的资料。条目要上网问的最多等一会儿，没等到的下次就有。
   - books()：库里的小说和漫画，配上本机存着的在线信息。
   - volumes()：一套漫画或小说的单行本封面。
   是番剧还是日剧、原文是哪种语言，由 web/work-kind.js 判断。 */
const fs = require('node:fs'), path = require('node:path');
const { workKind, workLanguage, titleLanguage } = require('../web/work-kind.js');
const { cached, online, work: vndbWork, FIELDS } = require('./home-feed.cjs');
const { hans } = require('./chinese-script.cjs');
const { api, routedFetch } = require('./novel/bangumi-network.cjs');

const DAY = 864e5, KEEP = 30 * DAY;
const text = (value, size) => typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim().slice(0, size) : '';
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const picture = value => /^https?:\/\/lain\.bgm\.tv\/[\w./-]+\.(jpe?g|png|webp)$/i.test(value || '') ? value.replace(/^http:/, 'https:') : '';
const fact = (raw, ...keys) => {
  for (const key of keys) {
    const value = (Array.isArray(raw.infobox) ? raw.infobox : []).find(row => row?.key === key)?.value;
    const written = text(Array.isArray(value) ? value.map(one => one?.v || '').filter(Boolean).join('、') : value, 200);
    if (written) return written;
  }
  return '';
};
/* 「15分钟」「00:23:30」「约1小时」「2h 30m」→ 分钟数；写法认不出来就是 0 */
function minutesOf(value) {
  const clock = /^(\d{1,2}):(\d{2}):\d{2}/.exec(value); if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const hours = /(\d+(?:\.\d+)?)\s*(?:小时|小時|時間|h)/i.exec(value), minutes = /(\d+)\s*(?:分|min|m\b|’|')/i.exec(value);
  return Math.round((hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0));
}
/* 「18（佐藤）→17（鈴木）」这样的长名单只留第一位，去掉括号里的话数 */
const maker = value => value.replace(/[（(][^）)]*[）)]/g, '').replace(/^[^：:、,，]{1,6}[：:]\s*/, '').split(/[、,，/／;；・→]|\s{2,}/)[0].trim().slice(0, 60);

/* 一部 Bangumi 条目 → 首页的一部作品 */
async function subjectWork(raw) {
  if (!plain(raw) || raw.nsfw !== false || !Number.isSafeInteger(raw.id)) return null;
  const form = workKind(raw), kind = ['novel', 'manga'].includes(form) ? form : 'video', cover = picture(raw.images?.common) || picture(raw.images?.large);
  if (!form || form === 'game' || !raw.name) return null;
  const count = Number.parseInt(fact(raw, ...(kind === 'video' ? ['集数', '话数'] : ['册数', '卷数'])), 10) || Number(kind === 'video' ? raw.eps : raw.volumes) || 0;
  const [zh, summary] = await Promise.all([hans(text(raw.name_cn, 200)), hans(text(raw.summary, 900))]);
  return { kind, form, key: 'bgm' + raw.id, sid: String(raw.id), lang: workLanguage(raw), title: text(raw.name, 200), zh, summary,
    cover, big: picture(raw.images?.large) || cover, year: Number(/^\d{4}/.exec(raw.date || '')?.[0]) || 0,
    score: Number(raw.rating?.score) || 0, votes: Number(raw.rating?.total) || 0, count, minutes: kind === 'video' ? minutesOf(fact(raw, '每集长', '片长')) : 0,
    author: kind === 'video' ? '' : fact(raw, '作者', '原作').replace(/\s*[（(][^）)]*[）)]/g, ''), publisher: kind === 'video' ? '' : fact(raw, '出版社'),
    studio: kind === 'video' ? maker(fact(raw, '动画制作', '制作', '製作')) : '', director: kind === 'video' ? maker(fact(raw, '导演')) : '',
    tags: [...new Set([...(raw.meta_tags || []), ...(Array.isArray(raw.tags) ? raw.tags : []).map(tag => tag?.name)].filter(tag => typeof tag === 'string'))].slice(0, 24) };
}

const LISTS = {
  video: now => ['type=2&sort=rank&limit=50', `type=2&sort=rank&limit=30&year=${new Date(now).getFullYear()}`, 'type=6&cat=1&sort=rank&limit=40', 'type=6&cat=2&sort=rank&limit=50', 'type=6&cat=6001&sort=rank&limit=30', 'type=6&cat=6002&sort=rank&limit=50'],
  manga: () => ['type=1&cat=1001&series=true&sort=rank&limit=50'],
  novel: () => ['type=1&cat=1002&series=true&sort=rank&limit=50']
};
/* 同一部剧的每一季 Bangumi 都单列一条：只留一条，留集数靠前的那季 */
const SEASON = /\s*[（(]?\s*(?:(?:series|season|part)\s*(\d+)|第\s*(\d+|[一二三四五六七八九十]+)\s*[期季部])\s*[)）]?\s*$/i, NUMBERS = '一二三四五六七八九十';
const seasonOf = title => { const hit = SEASON.exec(title); if (!hit) return { name: title, n: 1 }; const written = hit[1] || hit[2]; return { name: title.slice(0, hit.index), n: Number(written) || NUMBERS.indexOf(written) + 1 || 1 }; };
function oncePerSeries(list) {
  const kept = new Map();
  for (const one of list) {
    const { name, n } = seasonOf(one.title), key = one.form + name.normalize('NFKC').toLowerCase().replace(/[\s:：]+/g, ''), had = kept.get(key);
    if (!had) kept.set(key, { one, n }); else if (n < had.n) kept.set(key, { one, n });
  }
  return [...kept.values()].map(entry => entry.one);
}
async function json(root, url, { fetch: fetcher = fetch, patience = 1 } = {}) {
  const answer = await routedFetch(root, fetcher, url, { headers: { Accept: 'application/json' } }, { patience });
  if (!answer.ok) throw Error('BANGUMI_HTTP_' + answer.status);
  return answer.json();
}
async function works(root, { kind, retry = false, now = Date.now(), patience = 2000, ...options } = {}) {
  if (!LISTS[kind]) throw Error('BAD_KIND');
  const answers = [];
  const all = Promise.all(LISTS[kind](now).map(async (query, at) => {
    answers[at] = { data: null, offline: false, waiting: true };
    answers[at] = await cached(root, 'works:' + query, now, async () => {
      const page = await json(root, api + '/subjects?' + query, { ...options, patience: 7 });
      const list = (await Promise.all((Array.isArray(page?.data) ? page.data : []).map(subjectWork))).filter(one => one && one.kind === kind && one.cover);
      if (!list.length) throw Error('NO_CONTENT');
      return list;
    }, { retry });
  }));
  let timer; await Promise.race([all, new Promise(done => { timer = setTimeout(done, patience); })]); clearTimeout(timer);
  const seen = new Set(), items = answers.flatMap(one => one.data || []).filter(one => !seen.has(one.key) && seen.add(one.key));
  const pending = answers.some(one => one.waiting);
  return { items: oncePerSeries(items), pending, offline: !pending && !items.length };
}

/* 按编号存的小缓存：{ 编号: { at, value } } */
const factsFile = (root, name) => path.join(root, 'data', 'cache', name + '.json');
function readFacts(root, name) { try { const value = JSON.parse(fs.readFileSync(factsFile(root, name), 'utf8')); return plain(value) ? value : {}; } catch { return {}; } }
function saveFacts(root, name, added) {
  const all = Object.entries({ ...readFacts(root, name), ...added }).sort((a, b) => b[1].at - a[1].at).slice(0, 400);
  const file = factsFile(root, name), part = `${file}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(part, JSON.stringify(Object.fromEntries(all))); fs.renameSync(part, file);
}

/* { 作品号: 首页的一部游戏，多了 lang（原文语言）、minutes（游玩时长，分钟） }。没问到的不在里面 */
async function games(root, ids, { now = Date.now(), fetch: fetcher } = {}) {
  const wanted = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(id => /^v\d+$/.test(id)).slice(0, 100), had = readFacts(root, 'home-games');
  const stale = wanted.filter(id => !had[id] || now - had[id].at > KEEP);
  if (stale.length && online(root)) {
    try {
      const filters = ['or', ...stale.map(id => ['id', '=', id])];
      const { results } = await require('./seed-catalog.cjs').queryVndb({ filters: stale.length === 1 ? filters[1] : filters, fields: FIELDS + ',olang,length_minutes', results: 100 }, { ...(fetcher ? { fetch: fetcher } : {}) });
      const added = {};
      for (const one of results) { const value = vndbWork(one, { adultOk: true }); if (value) added[one.id] = { at: now, value }; }
      if (Object.keys(added).length) { saveFacts(root, 'home-games', added); Object.assign(had, added); }
    } catch { /* 连不上就只给存下来的 */ }
  }
  /* 适配目录随版本更新，每次现算，不跟着资料一起存；资料没取到的也照样答 */
  const seeds = new Set(require('./seed-catalog.cjs').seedList().map(one => one.vndb));
  return { facts: Object.fromEntries(wanted.filter(id => had[id]).map(id => [id, had[id].value])), seeds: wanted.filter(id => seeds.has(id)) };
}

async function subjects(root, ids, { now = Date.now(), patience = 1500, ...options } = {}) {
  const had = readFacts(root, 'home-subjects'), stale = ids.filter(id => !had[id] || now - had[id].at > KEEP).slice(0, 24);
  if (stale.length && online(root)) {
    const queue = [...stale], added = {};
    const run = async () => { for (let id = queue.shift(); id; id = queue.shift()) try { const value = await subjectWork(await json(root, `${api}/subjects/${id}`, options)); if (value) added[id] = had[id] = { at: now, value }; } catch { /* 下次再问 */ } };
    const all = Promise.all([run(), run(), run(), run()]).then(() => { if (Object.keys(added).length) saveFacts(root, 'home-subjects', added); }).catch(() => {});
    let timer; await Promise.race([all, new Promise(done => { timer = setTimeout(done, patience); })]); clearTimeout(timer);
  }
  return had;
}
/* 库里的影视：库给的原样字段，加上 work（Bangumi 条目整理出来的资料，认不出来的没有）、form 和 lang */
/* 条目资料还没取到时：名字是日文、又不止一集的动画才写番剧。只有一集的可能是动画电影，别的看不出来，都先写「影视」 */
const roughForm = (one, title) => one.form === 'film' ? 'film' : one.form === 'anime' && one.count > 1 && titleLanguage(title) === 'ja' ? 'anime' : 'video';
async function videos(root, db, options = {}) {
  const store = require('./video/store.cjs'), { works: shelf } = require('./video/index.cjs').shelf(db, root);
  const infoOf = one => { try { return store.detail(db, one.id).work.info || {}; } catch { return {}; } };
  const rows = shelf.map(one => { const info = infoOf(one); return { one, id: String(Number(info.bangumi) || ''), origin: /^[a-z]{2}$/.test(info.titles?.origin || '') ? info.titles.origin : '' }; }), facts = await subjects(root, [...new Set(rows.map(row => row.id).filter(Boolean))], options);
  return { works: rows.map(({ one, id, origin }) => {
    const work = facts[id]?.value || null, title = one.original || one.title;
    const form = work?.form || roughForm(one, title);
    return { ...one, work, kindForm: form, lang: work?.lang || origin || titleLanguage(title) };
  }) };
}

/* 库里的小说和漫画，配上已经存在本机的在线信息（详情页那份，Bangumi）：{ 书号: { sid, zh, score, votes, year, tags, summary, intro, count, studio } }。只读本机，不上网 */
function books(root, db) {
  const { readOnlineInfo } = require('./novel/library.cjs'), rows = db.prepare("SELECT id,title,intro FROM novels WHERE status='active' ORDER BY last_opened_at DESC LIMIT 200").all();
  return Object.fromEntries(rows.map(row => {
    const one = readOnlineInfo(root, row.id) || {}, intro = text(row.intro, 1200);
    return [row.id, { sid: one.subjectId ? String(one.subjectId) : '', zh: text(one.alternate, 200), score: Number(one.score) || 0, votes: Number(one.votes) || 0, year: Number(String(one.date || '').slice(0, 4)) || 0,
      tags: Array.isArray(one.tags) ? one.tags.map(String).slice(0, 20) : [], author: text(one.author || one.artist, 200), summary: text(one.summary, 1200), intro, count: Number.parseInt(one.volumes, 10) || 0 }];
  }));
}

/* 一套书的单行本封面，按卷数排 */
const volumeNumber = name => Number(/(\d+)\s*[)）]?\s*$/.exec(String(name).normalize('NFKC'))?.[1]) || 0;
async function volumes(root, id, { now = Date.now(), ...options } = {}) {
  if (!/^[1-9]\d{0,9}$/.test(String(id))) throw Error('BAD_SUBJECT');
  const had = readFacts(root, 'home-volumes')[id];
  if (had && now - had.at < KEEP) return { covers: had.value };
  if (!online(root)) return { covers: [] };
  const rows = await json(root, `${api}/subjects/${id}/subjects`, options).catch(() => null);
  if (!rows) return { covers: [] };
  const covers = (Array.isArray(rows) ? rows : []).filter(one => one?.type === 1 && one.relation === '单行本').map(one => ({ n: volumeNumber(one.name), url: picture(one.images?.common) || picture(one.images?.large) }))
    .filter(one => one.url).sort((a, b) => a.n - b.n).slice(0, 12).map(one => one.url);
  saveFacts(root, 'home-volumes', { [id]: { at: now, value: covers } });
  return { covers };
}
/* 库里这部游戏玩的时候留下的、没有台词的整幅画面（sentence-scenes.cjs 只在对话框收起时截），新的在前。
   画面没有分级：作品确认全年龄，或用户开了显示成人内容，才放上首页 */
function scenes(root, db, id) {
  const game = db.prepare('SELECT original FROM games WHERE id=? AND removed_at IS NULL').get(id); if (!game) return { files: [] };
  if (!require('./nsfw.cjs').enabled(root) && require('./story-content-rating.cjs').gameRating(root, game).rating !== 'all-ages') return { files: [] };
  return { files: require('./sentence-scenes.cjs').list(root, id).slice(0, 4) };
}

module.exports = { roughForm, works, games, scenes, videos, books, volumes, subjectWork, minutesOf };
