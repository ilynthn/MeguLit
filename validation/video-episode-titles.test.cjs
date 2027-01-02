// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 每一集的标题：原文一行、界面语言的译名一行。三个网站都是假的，按真实接口的样子回答。 */
const { test, after, beforeEach } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { pathToFileURL } = require('node:url');
const { openStore } = require('../services/store.cjs');
const core = require('../services/video/core.cjs'), store = require('../services/video/store.cjs'), host = require('../services/video/index.cjs');
/* 在没有这份文件的旧版本上也能跑到断言 */
const titles = (() => { try { return require('../services/video/titles.cjs'); } catch { return { pace: {} }; } })();
titles.pace.gap = 0;

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-titles-')), db = openStore(root), servers = [];
const crypt = (action, text) => action === 'seal' ? 'locked:' + Buffer.from(text).toString('hex') : Buffer.from(text.slice(7), 'hex').toString();
let world = {}, sent = [], down = new Set();
const offline = () => { throw Error('offline'); };
const ask = (action, params = {}) => core.dispatch({ action, ...params }, { db, root, crypt, fetcher: answer });
after(() => { core.stop(root); for (const one of servers) { one.closeAllConnections(); one.close(); } db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
beforeEach(() => { world = { subjects: {}, parts: {}, next: {}, shows: [], sections: {}, wiki: [] }; sent = []; down = new Set(); });

async function answer(href, init = {}) {
  const url = new URL(href), at = url.pathname; sent.push(href + (init.body || ''));
  if (down.has(url.hostname)) offline();
  const json = (value, status = 200) => value === undefined ? new Response('', { status: 404 }) : Response.json(value, { status });
  if (url.hostname === 'api.bgm.tv') {
    const id = /subjects\/(\d+)/.exec(at)?.[1];
    if (at === '/v0/search/subjects') { const { keyword } = JSON.parse(init.body); return json({ data: Object.values(world.subjects).filter(one => one.name.includes(keyword) || keyword.includes(one.name)) }); }
    if (at === '/v0/episodes') { const rows = world.parts[url.searchParams.get('subject_id')] || []; return json({ total: rows.length, data: rows.slice(Number(url.searchParams.get('offset')) || 0).slice(0, 200) }); }
    if (/\/subjects$/.test(at) && id) return json((world.next[id] || []).map(([to, relation]) => ({ id: to, relation, type: world.subjects[to].type, name: world.subjects[to].name })));
    return json(world.subjects[id]);
  }
  if (url.hostname === 'api.tvmaze.com') {
    if (at === '/search/shows') return json(world.shows.filter(one => one.name.toLowerCase().includes(url.searchParams.get('q').toLowerCase())).map(show => ({ show })));
    if (at === '/lookup/shows') { const one = world.shows.find(show => String(show.externals.thetvdb) === url.searchParams.get('thetvdb') || show.externals.imdb && show.externals.imdb === url.searchParams.get('imdb')); return one ? new Response(null, { status: 301, headers: { Location: 'https://api.tvmaze.com/shows/' + one.id } }) : json(); }
    const id = /\/shows\/(\d+)/.exec(at)?.[1];
    return /episodes$/.test(at) ? json(world.sections[id] || []) : json(world.shows.find(one => String(one.id) === id));
  }
  if (url.hostname === 'lain.bgm.tv') return world.cover ? new Response(world.cover) : json();
  if (url.hostname === 'query.wikidata.org') return json({ results: { bindings: world.wiki } });
  return offline();
}
const plus = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const subject = (id, name, more = {}) => { world.subjects[id] = { id, type: 2, platform: 'TV', name, name_cn: '', date: '2022-01-01', infobox: [], images: {}, ...more }; return id; };
/* 每周一集 */
const weekly = (id, from, names, { sort = 1, type = 0 } = {}) => { world.parts[id] = [...world.parts[id] || [], ...names.map(([name, name_cn = ''], at) => ({ type, ep: type ? 0 : at + 1, sort: sort + at, airdate: plus(from, at * 7), name, name_cn, desc: '' }))]; };
const show = (id, name, language, seasons, ids = {}) => { world.shows.push({ id, name, language, premiered: seasons[0][0], externals: { imdb: null, thetvdb: null, ...ids } }); world.sections[id] = seasons.flatMap(([from, names], at) => names.map((name, n) => ({ season: at + 1, number: n + 1, type: 'regular', airdate: plus(from, n * 7), name }))); };
const label = (season, number, date, said) => world.wiki.push(...Object.entries(said).map(([language, value]) => ({ e: { value: `e${season}-${number}` }, d: { value: date + 'T00:00:00Z' }, sn: { value: String(season) }, n: { value: String(number) }, g: { value: language }, l: { value } })));

let serial = 0;
function add(title, files, { guess = title, info = '' } = {}) {
  const id = store.save(db, { key: 'k' + ++serial, title, guess, source: 'local', ref: {} }, files.map((name, at) => ({ key: serial + '-' + at, title: name, number: require('../services/video/names.cjs').parse(name).episode, ref: {} })));
  db.prepare('UPDATE video_works SET info=? WHERE id=?').run(info, id);
  return id;
}
/* 详情页打开时做的事，再把每一集在某种语言里的两行读出来 */
async function open(id) {
  const { work } = await ask('video_detail', { id });
  if (!work.info) await ask('video_lookup', { id, auto: true });
  return ask('video_titles', { id }).catch(error => { if (error.message !== 'UNKNOWN_ACTION') throw error; return {}; });
}
const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);
async function lines(id, locale = 'zh') {
  const { episodeTitle } = await web('episode-title.js'), { work, episodes } = await ask('video_detail', { id });
  return episodes.map(one => { const { main, sub } = episodeTitle(one, work, locale); return [main, sub]; });
}
const later = id => { const info = JSON.parse(store.row(db, id).info); info.titles.next = 0; db.prepare('UPDATE video_works SET info=? WHERE id=?').run(JSON.stringify(info), id); };

test('对上了条目却没有各集标题的旧作品，打开一次就补上，不再是一排「第 N 集」', async () => {
  subject(100, '星の旅'); weekly(100, '2022-01-01', [['出発の朝', '出发的早晨'], ['遠い町', '遥远的小镇']]);
  const id = add('星の旅', ['星の旅 - 01', '星の旅 - 02'], { info: '{"bangumi":100}' });
  await open(id);
  const { episodeName } = await web('video-i18n.js'), { work, episodes } = await ask('video_detail', { id });
  assert.deepEqual(episodes.map(one => episodeName(one, work, 'ja')), ['出発の朝', '遠い町']);
});

test('没连上网先照常能看，过一阵再补；补过的断网也还在', async () => {
  subject(100, '星の旅'); weekly(100, '2022-01-01', [['出発の朝', '出發的早晨'], ['遠い町', '遥远的小镇']]);
  const id = add('星の旅', ['星の旅 - 01', '星の旅 - 02']); down = new Set(['api.bgm.tv', 'api.tvmaze.com', 'query.wikidata.org']);
  assert.equal((await ask('video_titles', { id })).changed, false);
  assert.deepEqual(await lines(id), [['', ''], ['', '']]);
  const tried = sent.length; down.clear(); await ask('video_titles', { id });
  assert.equal(sent.length, tried, '刚失败过不马上再问');
  later(id); assert.equal((await ask('video_titles', { id })).changed, true);
  assert.deepEqual(await lines(id), [['出発の朝', '出发的早晨'], ['遠い町', '遥远的小镇']], '繁体译名在简体界面里转成简体');
  const asked = sent.length; await ask('video_titles', { id }); assert.equal(sent.length, asked, '取到了就不再每次都问');
  down.add('api.bgm.tv'); later(id); await ask('video_titles', { id });
  assert.deepEqual(await lines(id, 'ja'), [['出発の朝', ''], ['遠い町', '']]);
});

test('新出的集：文件夹里多了一集就去取它的', async () => {
  subject(100, '星の旅'); weekly(100, '2022-01-01', [['一', '甲'], ['二つ目', '乙']]);
  const id = add('星の旅', ['星の旅 - 01']); await open(id);
  db.prepare("INSERT INTO video_episodes(work_id,episode_id,position,title,ref,number) VALUES(?,'ep-new',1,'星の旅 - 02','{}',2)").run(id);
  assert.equal((await ask('video_titles', { id })).changed, true);
  assert.deepEqual((await lines(id))[1], ['二つ目', '乙']);
});

test('换了条目就按新的条目重新取，不混着旧的', async () => {
  subject(100, '星の旅'); weekly(100, '2022-01-01', [['古い', '旧']]); subject(101, '月の旅'); weekly(101, '2022-01-01', [['新しい', '新']]);
  const id = add('星の旅', ['星の旅 - 01']); await open(id); assert.deepEqual(await lines(id), [['古い', '旧']]);
  await ask('video_lookup', { id, query: '月の旅' }); await ask('video_match', { id, subject: 101 });
  assert.deepEqual(await lines(id), [['', '']]);
  await ask('video_titles', { id }); assert.deepEqual(await lines(id), [['新しい', '新']]);
});

test('第二季：单独从 1 数、接着上一季数，两种编号都落在第二季上', async () => {
  subject(100, '星の旅'); weekly(100, '2022-01-01', Array.from({ length: 12 }, (_, at) => [`一期の${at + 1}`])); subject(101, '星の旅 第2期', { date: '2023-01-01' }); weekly(101, '2023-01-01', Array.from({ length: 12 }, (_, at) => [`二期の${at + 1}`]), { sort: 13 });
  world.next = { 100: [[101, '续集']], 101: [[100, '前传']] };
  const own = add('星の旅 第2期', ['星の旅 第2期 - 01', '星の旅 第2期 - 02'], { guess: '星の旅' }); await open(own);
  assert.deepEqual((await lines(own)).map(one => one[0]), ['二期の1', '二期の2']);
  const going = add('星の旅 第2期', ['星の旅 第2期 - 13', '星の旅 第2期 - 14'], { guess: '星の旅' }); await open(going);
  assert.deepEqual((await lines(going)).map(one => one[0]), ['二期の1', '二期の2']);
  const whole = add('星の旅', ['星の旅 - 14']); await open(whole);
  assert.deepEqual((await lines(whole)).map(one => one[0]), ['二期の2'], '没写第几季、从头数下来的第 14 集');
  const mixed = add('星の旅', ['Season 1 / 星の旅 S01E01', 'Season 2 / 星の旅 S02E01']); await open(mixed);
  assert.deepEqual((await lines(mixed)).map(one => one[0]), ['一期の1', '二期の1'], '一个文件夹里两季');
});

test('分割放送：下半部分接在后面；只有「第 13 集」、两种都说得通时不填', async () => {
  const half = word => Array.from({ length: 12 }, (_, at) => [`${word}の${at + 1}`]);
  subject(100, '星の旅'); weekly(100, '2022-01-01', half('一期')); subject(101, '星の旅 第2期'); weekly(101, '2023-01-01', half('前半'), { sort: 13 }); subject(102, '星の旅 第2期 第2クール'); weekly(102, '2023-07-01', half('後半'), { sort: 25 });
  world.next = { 100: [[101, '续集']], 101: [[100, '前传'], [102, '续集']], 102: [[101, '前传']] };
  const id = add('星の旅 第2期', ['01', '12', '13', '24'].map(n => `星の旅 S02E${n}`), { guess: '星の旅' }); await open(id);
  assert.deepEqual((await lines(id)).map(one => one[0]), ['前半の1', '前半の12', '後半の1', '後半の12']);
  const alone = add('星の旅 第2期', ['星の旅 第2期 - 13'], { guess: '星の旅' }); await open(alone);
  assert.deepEqual(await lines(alone), [['', '']]);
});

test('特别篇不拿正片的标题；两部同名又没写第几季的不填', async () => {
  subject(100, '星の旅'); weekly(100, '2022-01-01', [['本編の一'], ['本編の二']]);
  const id = add('星の旅', ['星の旅 - 01', '星の旅 SP - 02']); await open(id);
  assert.deepEqual((await lines(id)).map(one => one[0]), ['本編の一', '']);
  subject(201, '銀行の人', { type: 6, platform: '日剧', date: '2013-07-07' }); weekly(201, '2013-07-07', [['倍返し']]); subject(202, '銀行の人', { type: 6, platform: '日剧', date: '2020-07-19' }); weekly(202, '2020-07-19', [['新たな敵']]);
  world.next = { 201: [[202, '续集']], 202: [[201, '前传']] };
  const vague = add('銀行の人', ['銀行の人 - 01']); await open(vague); assert.deepEqual(await lines(vague), [['', '']]);
  const second = add('銀行の人', ['銀行の人 S02E01']); await open(second); assert.deepEqual((await lines(second))[0][0], '新たな敵');
});

test('英文从 TVmaze、缺的语言从 Wikidata 来，按播出日期对；罗马字和「Episode 3」不算标题', async () => {
  subject(100, '星の旅', { infobox: [{ key: '别名', value: [{ v: 'Star Journey' }] }] }); weekly(100, '2022-01-01', [['出発の朝', '出发'], ['遠い町', '小镇'], ['夜の海', '夜海'], ['終わり', '终']]);
  /* 那边整部晚一天，季也分得不一样 */
  show(7, 'Star Journey', 'Japanese', [['2020-01-01', ['Another Thing']], ['2022-01-02', ['Morning of Departure', 'Tooi Machi no Hanashi', 'Episode 3', 'The End']]], { imdb: 'tt007' });
  label(1, 3, '2022-01-15', { en: 'Night Sea', ja: '夜の海' });
  const id = add('星の旅', [1, 2, 3, 4].map(n => `星の旅 - 0${n}`)); await open(id);
  assert.deepEqual(await lines(id, 'en'), [['出発の朝', 'Morning of Departure'], ['遠い町', ''], ['夜の海', 'Night Sea'], ['終わり', 'The End']]);
});

test('欧美剧：原文是英文，中文、日文译名放下面；同名但日期对不上的剧不认', async () => {
  subject(300, 'River Town', { type: 6, platform: '欧美剧' }); weekly(300, '2008-01-20', [['Pilot'], ['Gray Matter'], ['The River']]);
  show(8, 'River Town', 'English', [['1995-03-01', ['Wrong One', 'Wrong Two', 'Wrong Three']]], { imdb: 'tt1' }); show(9, 'River Town', 'English', [['2008-01-20', ['Pilot', 'Gray Matter', 'The River']]], { imdb: 'tt2' });
  label(1, 1, '2008-01-20', { en: 'Pilot', ja: '化学教師', 'zh-tw': '試播' }); label(1, 2, '2008-01-27', { en: 'Gray Matter', ja: 'Gray Matter', zh: 'Gray Matter' });
  const id = add('River Town', [1, 2, 3].map(n => `River Town S01E0${n}`)); await open(id);
  assert.deepEqual(await lines(id, 'zh'), [['Pilot', '试播'], ['Gray Matter', ''], ['The River', '']], '英文原样填在中文里的不当译名');
  assert.deepEqual((await lines(id, 'ja'))[0], ['Pilot', '化学教師']); assert.deepEqual((await lines(id, 'en'))[0], ['Pilot', '']);
});

test('媒体服务器：自己的标题留着一行，缺的补上；编号和网站不同也按日期认，特别篇只认日期', async () => {
  const from = '2023-01-01', eps = [['r1', 1, 1, from, 'Shall We Go'], ['r2', 1, 2, plus(from, 7), 'Episode 2'], ['s1', 0, 1, plus(from, 3), 'Specials 1']];
  const home = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), json = data => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    for await (const _ of req);
    if (url.pathname === '/Users/AuthenticateByName') return json({ AccessToken: 'T', User: { Id: 'u' } });
    if (url.pathname === '/Shows/s/Seasons') return json({ Items: [{ Id: 'k2', Name: 'Season 2', IndexNumber: 2 }, { Id: 'k3', Name: 'Season 3', IndexNumber: 3 }] });
    /* 有的服务器把当地零点写成前一天 */
    if (url.pathname === '/Shows/s/Episodes') return json({ Items: eps.map(([Id, ParentIndexNumber, IndexNumber, date, Name]) => ({ Id, Name, ParentIndexNumber: ParentIndexNumber && 2, IndexNumber, PremiereDate: plus(date, -1) + 'T15:00:00.0000000Z' })), TotalRecordCount: 3 });
    if (url.pathname === '/Users/u/Items/k2') return json({ Id: 'k2', Type: 'Season', SeriesId: 's', IndexNumber: 2, Name: 'Season 2' });
    if (url.pathname === '/Users/u/Items/s') return json({ Id: 's', Type: 'Series', Name: 'Star Journey', OriginalTitle: '星の旅', ProviderIds: { Tvdb: '77' }, Genres: ['Anime'] });
    res.writeHead(404); res.end();
  });
  servers.push(home); await new Promise(done => home.listen(0, '127.0.0.1', done));
  subject(100, '星の旅'); weekly(100, '2022-01-01', [['一期の一'], ['一期の二']]); subject(101, '星の旅 遥かなる章'); weekly(101, from, [['じゃあ行こうか', '那我们走吧'], ['南の勇者', '南方勇者']], { sort: 3 });
  world.parts[101].push({ type: 1, ep: 0, sort: 1, airdate: plus(from, 3), name: '総集編', name_cn: '总集篇', desc: '' });
  world.next = { 100: [[101, '续集']], 101: [[100, '前传']] };
  show(7, 'Star Journey', 'Japanese', [['2022-01-01', ['Old One', 'Old Two']], [from, ['Shall We Go, Then?', 'The Hero of the South']]], { thetvdb: 77 });
  const { id: connection } = await ask('video_servers', { operation: 'connect', protocol: 'jellyfin', address: `http://127.0.0.1:${home.address().port}`, username: 'a', password: 'b', allowHttp: true });
  const { id } = await ask('video_add', { connection, id: 'k2', locale: 'zh' }); await open(id);
  assert.deepEqual(await lines(id, 'zh'), [['じゃあ行こうか', '那我们走吧'], ['南の勇者', '南方勇者'], ['総集編', '总集篇']]);
  assert.deepEqual((await lines(id, 'en')).slice(0, 2), [['じゃあ行こうか', 'Shall We Go'], ['南の勇者', 'The Hero of the South']], '服务器自己写的英文标题优先');
  assert.ok(sent.every(one => !/127\.0\.0\.1|Season 2 /.test(one)));
});

test('只发片名和编号：文件名、路径、季集写法都不出去，也不走自己的服务器', async () => {
  subject(100, '星の旅'); weekly(100, '2022-01-01', [['朝'], ['昼の町']]);
  const id = add('星の旅', ['[Grp] 星の旅 - 01 [1080p][ABCD1234]', '[Grp] 星の旅 - 02 [1080p]']); down.add('api.tvmaze.com'); await open(id);
  assert.ok(sent.length > 3);
  for (const one of sent) { assert.doesNotMatch(decodeURIComponent(one), /Grp|1080p|ABCD|\\|megulit/i); assert.match(new URL(one.split('{')[0]).hostname, /^(api\.bgm\.tv|api\.tvmaze\.com|query\.wikidata\.org)$/); }
});

/* 详情页上看得到的：标题、原名、年份、简介、对着哪个条目 */
const about = async id => { const { work } = await ask('video_detail', { id }); return [work.title, work.original, work.year, work.summary, work.info?.bangumi || 0]; };
test('文件夹叫「第2期」的自动对上第二季的条目，封面和简介不空着', async () => {
  subject(100, '星の旅', { summary: '第一季' }); weekly(100, '2022-01-01', [['一期の一']]); subject(101, '星の旅 第2期', { name_cn: '星之旅 第二季', date: '2023-01-01', summary: '第二季', images: { common: 'https://lain.bgm.tv/pic/cover/c/1.jpg' } }); weekly(101, '2023-01-01', [['二期の一']]);
  world.cover = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 16, 0, 16, ...Buffer.alloc(64)]);
  const id = add('星の旅 第2期', ['星の旅 第2期 - 01']); await ask('video_lookup', { id, auto: true });
  assert.deepEqual(await about(id), ['星之旅 第二季', '星の旅 第2期', '2023', '第二季', 101]);
  assert.match((await ask('video_detail', { id })).work.cover, /^data:image\/jpeg/);
});
test('两季同名：标题认准是哪一季，封面、简介就用那一条；用户改过的名字、选过的条目不动', async () => {
  subject(201, '銀行の人', { type: 6, platform: '日剧', name_cn: '银行的人', date: '2013-07-07', summary: '第一部' }); weekly(201, '2013-07-07', [['倍返し'], ['土下座する']]); subject(202, '銀行の人', { type: 6, platform: '日剧', name_cn: '银行的人2', date: '2020-07-19', summary: '第二部' }); weekly(202, '2020-07-19', [['新たな敵'], ['決着の日']]);
  world.next = { 201: [[202, '续集']], 202: [[201, '前传']] };
  const files = ['銀行の人 S01E01', '銀行の人 S01E02'], id = add('銀行の人', files); await open(id);
  assert.deepEqual(await about(id), ['银行的人', '銀行の人', '2013', '第一部', 201]);
  assert.deepEqual((await lines(id)).map(one => one[0]), ['倍返し', '土下座する']);
  const asked = sent.length; await ask('video_titles', { id }); assert.equal(sent.length, asked, '补上资料以后不再从头取一遍');
  const named = add('銀行の人', files); await ask('video_rename', { id: named, title: '我起的名字' }); await open(named);
  assert.deepEqual((await about(named)).slice(0, 2), ['我起的名字', '銀行の人']);
  const chosen = add('銀行の人', files, { info: '{"bangumi":202,"manual":true}' }); await open(chosen);
  assert.equal((await about(chosen))[4], 202); assert.deepEqual((await lines(chosen))[0][0], '新たな敵');
  const vague = add('銀行の人', ['銀行の人 - 01', '銀行の人 - 02']); await open(vague);
  assert.deepEqual(await about(vague), ['銀行の人', '', '', '', 0], '没写第几季的拿不准，不填');
});
test('从头数下来跨到下一季的、一个文件夹两季的：标题有，封面和简介不拿其中一季的充数', async () => {
  subject(100, '星の旅', { summary: '第一季' }); weekly(100, '2022-01-01', [['一期の一']]); subject(101, '星の旅 第2期', { summary: '第二季' }); weekly(101, '2023-01-01', [['二期の一']], { sort: 2 }); world.next = { 100: [[101, '续集']], 101: [[100, '前传']] };
  for (const files of [['星の旅 - 02'], ['Season 1 / 星の旅 S01E01', 'Season 2 / 星の旅 S02E01']]) { const id = add('星の旅', files); await ask('video_titles', { id }); assert.equal((await lines(id)).at(-1)[0], '二期の一'); assert.equal((await about(id))[4], 0); }
});

test('库的「接着看」也拿得到那一集的标题；没给作品就把最近动过的补上；电影不去取', async () => {
  db.prepare('UPDATE video_works SET removed_at=1').run();
  subject(100, '星の旅'); weekly(100, '2022-01-01', [['朝の光', '晨光'], ['昼の町']]);
  const id = add('星の旅', ['星の旅 - 01', '星の旅 - 02']), film = add('長い映画', ['長い映画']); store.saveForm(db, film, 'film');
  assert.equal((await ask('video_titles')).changed, true);
  const one = host.shelf(db, root).works.find(work => work.id === id);
  assert.equal(one.titles.rows[one.episode].own, '朝の光'); assert.ok(sent.every(url => !url.includes('長い映画')));
  assert.equal(host.source(db, id, one.episode, 1).episodeTitle, '朝の光', '卡片出处也写标题，不写文件名');
});

test('界面：同一行字不写两遍，来源写的全汉字标题分得清中文日文，什么都没有就是空的', async () => {
  const { episodeTitle } = await web('episode-title.js'), work = { source: 'server', info: { titles: { origin: 'ja', rows: { a: { own: '討伐要請', ja: '討伐要請', zh: '讨伐委托' }, b: { own: '再会', ja: '再会', zh: '再会' }, c: {} } } } };
  const two = (one, locale) => { const { main, sub } = episodeTitle(one, work, locale); return [main, sub]; };
  assert.deepEqual(two({ id: 'a', number: 6, title: '6. 討伐要請' }, 'zh'), ['討伐要請', '讨伐委托']);
  assert.deepEqual(two({ id: 'a', number: 6, title: '6. 讨伐请求' }, 'zh'), ['討伐要請', '讨伐请求'], '服务器写的中文名优先');
  assert.deepEqual(two({ id: 'b', number: 1, title: '1. 再会' }, 'zh'), ['再会', '']);
  assert.deepEqual(two({ id: 'c', number: 2, title: '第 2 集' }, 'zh'), ['', '']);
  assert.deepEqual(two({ id: 'c', number: 2, title: '2. Somewhere' }, 'zh'), ['Somewhere', '']);
});
