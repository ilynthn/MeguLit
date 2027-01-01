// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页混合推荐（2027-01-02 店主）背后的整理：一部作品是番剧、日剧、美剧还是电影（web/work-kind.js），原文是哪种语言，
   进度、长度、简介怎么写（web/home-works.js），以及 Bangumi 列表怎么取（services/home-works.cjs）。不联网。 */
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), test = require('node:test');
const K = require('../web/work-kind.js'), W = require('../web/home-works.js'), S = require('../services/home-works.cjs');
const subject = (type, name, extra = {}) => ({ id: 1, type, name, name_cn: '', platform: '', meta_tags: [], tags: [], infobox: [], nsfw: false, ...extra });
const tags = (...names) => names.map(name => ({ name, count: 9 }));

test('具体类型按条目资料判断：番剧、日剧、美剧、电影…，判断不了的才写「影视」', () => {
  const kind = one => K.kindName(K.workKind(one), 'zh');
  assert.equal(kind(subject(2, '葬送のフリーレン', { platform: 'TV', meta_tags: ['日本', 'TV'] })), '番剧');
  assert.equal(kind(subject(2, '君の名は。', { platform: '剧场版', meta_tags: ['日本', '剧场版'] })), '电影', '动画电影算电影');
  assert.equal(kind(subject(6, '半沢直樹', { platform: '日剧', meta_tags: ['日本', '日剧'] })), '日剧');
  assert.equal(kind(subject(6, 'Breaking Bad', { platform: '欧美剧', meta_tags: ['美国', '欧美剧'] })), '美剧');
  assert.equal(kind(subject(6, 'Sherlock', { platform: '欧美剧', meta_tags: ['英国', '欧美剧'] })), '英剧');
  assert.equal(kind(subject(6, '응답하라 1988', { platform: '电视剧', tags: tags('韩剧', '韩国') })), '韩剧');
  assert.equal(kind(subject(6, 'Inception', { platform: '电影', meta_tags: ['美国', '电影'] })), '电影');
  assert.equal(kind(subject(6, '某个节目')), '影视', '资料里看不出来的不猜');
  assert.deepEqual(['zh', 'en', 'ja'].map(l => K.kindName('anime', l)), ['番剧', 'Anime', 'アニメ']);
});

test('条目资料还没取到时不猜：一集的动画可能是电影，先写「影视」', () => {
  const kind = one => K.kindName(S.roughForm(one, one.title), 'zh');
  assert.equal(kind({ title: '君の名は。', form: 'anime', count: 1 }), '影视', '君の名は。（你的名字。）是电影，不能先写成番剧');
  assert.equal(kind({ title: '葬送のフリーレン', form: 'anime', count: 3 }), '番剧');
  assert.equal(kind({ title: 'SPY×FAMILY', form: 'anime', count: 12 }), '影视');
  assert.equal(kind({ title: '半沢直樹', form: 'series', count: 10 }), '影视');
});

test('原文语言看条目和名字；判断不了的是空，不冒充日语', () => {
  assert.equal(K.workLanguage(subject(2, '葬送のフリーレン', { meta_tags: ['日本'] })), 'ja');
  assert.equal(K.workLanguage(subject(6, 'Breaking Bad', { platform: '欧美剧', meta_tags: ['美国'] })), 'en');
  assert.equal(K.titleLanguage('응답하라'), 'ko');
  assert.equal(K.titleLanguage('三体'), '', '全是汉字的名字看不出来');
  assert.equal(K.workLanguage(subject(6, '某个节目')), '');
});

test('进度：四种类型都是一个主数字加一句说明；游戏写真实时长和字数；没开始的没有', () => {
  const at = (kind, own) => W.progressOf({ kind, own }, 'zh');
  assert.deepEqual(at('game', { readingSeconds: 2160, characters: 4731 }), { main: '36 分钟', rest: '读了 4,731 字' });
  assert.deepEqual(at('video', { started: true, episodes: 28, number: 2, left: 880, progress: .4 }), { main: '第 2 集', rest: '还剩 14:40' });
  assert.deepEqual(at('video', { started: true, episodes: 1, left: 3320, progress: .48 }), { main: '48%', rest: '还剩 55:20' }, '电影没有集数，写看到百分之几');
  assert.deepEqual(at('novel', { chapterCount: 286, progress: { percent: .05, chapterIdx: 12 } }), { main: '5%', rest: '第 13 话' });
  assert.deepEqual(at('manga', { volume: { number: 3 }, progress: { percent: .3, page: 41 } }), { main: '第 3 卷', rest: '第 42 页' });
  for (const [kind, own] of [['game', { readingSeconds: 0, characters: 0 }], ['video', { started: false, episodes: 12 }], ['novel', { progress: null }], ['manga', { progress: null }], ['video', undefined]]) assert.equal(at(kind, own), null, kind + ' 还没开始');
});

test('长度：没有资料就是空，那一行不出现；库里的小说写手头这本有多长', () => {
  const length = (work, locale = 'zh') => W.lengthOf(work, locale);
  assert.deepEqual(length({ kind: 'video', count: 11, minutes: 46 }), ['11 集', '每集 46 分钟']);
  assert.deepEqual(length({ kind: 'video', count: 1, minutes: 124 }), ['124 分钟']);
  assert.deepEqual(length({ kind: 'game', minutes: 372 }), ['约 6 小时']);
  assert.deepEqual(length({ kind: 'novel', count: 26, own: { chars: 0, chapterCount: 286 } }), ['286 话']);
  assert.deepEqual(length({ kind: 'manga', count: 15 }), ['15 卷']);
  for (const kind of ['game', 'video', 'manga', 'novel']) assert.deepEqual(length({ kind }), [], kind);
});

test('库里的书用本机存着的在线信息补齐；没有信息的照样能用，不编', () => {
  const book = { id: 'novel-1', title: 'ある小説', author: '作者', chapterCount: 20, progress: { percent: .1, chapterIdx: 2, updatedAt: 1700000000 } };
  const rich = W.ownBook(book, { sid: '12', zh: '某小说', score: 8.2, votes: 900, year: 2014, tags: ['异世界', '冒险'], summary: '中文简介。', intro: '日本語の紹介。', count: 3 }, 'zh');
  assert.deepEqual([rich.zh, rich.score, rich.year, rich.keys, rich.summary], ['某小说', 8.2, 2014, ['adventure', 'isekai'], '中文简介。']);
  assert.equal(W.ownBook(book, { summary: '中文简介。', intro: '日本語の紹介。' }, 'ja').summary, '日本語の紹介。');
  const bare = W.ownBook(book);
  assert.deepEqual([bare.zh, bare.score, bare.votes, bare.keys, bare.summary, bare.maker], ['', 0, 0, [], '', '作者']);
});

test('简介：分成整句、去掉分隔线；原文译文各一段时，中文界面只留中文', () => {
  assert.deepEqual(W.sentences('第一句。第二句！「还有一句？」最后'), ['第一句。', '第二句！', '「还有一句？」', '最后']);
  const both = '爛れてゆく。何もかもが歪み、爛れてゆく。\n------------\n这个故事通篇充斥着腐烂和异臭，然而她却又纯洁得不能再纯洁。大家都这么说。';
  assert.equal(W.readable(both, 'zh'), '这个故事通篇充斥着腐烂和异臭，然而她却又纯洁得不能再纯洁。\n大家都这么说。');
  assert.ok(!/----/.test(W.readable(both, 'ja')) && /爛れて/.test(W.readable(both, 'ja')));
  assert.equal(W.readable('高校生の日々を描く。', 'zh'), '高校生の日々を描く。', '只有日文的照原样');
});

test('四种类型轮流排，哪一类也不占满', () => {
  assert.deepEqual(W.interleave([['g1', 'g2', 'g3', 'g4'], ['v1'], ['m1', 'm2'], ['n1']]), ['g1', 'v1', 'm1', 'n1', 'g2', 'm2', 'g3', 'g4']);
});

test('每集多长的几种写法', () => {
  assert.deepEqual(['24分钟', '00:46:10', '约1小时', '2h 30m', '124 分', '不定'].map(S.minutesOf), [24, 46, 60, 150, 124, 0]);
});

test('列表服务：成人条目不要、同一部剧只留靠前的一季、慢的那份不拖着别的、问过的存下来，连不上时不报错', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megu-home-works-')), relay = process.env.MEGULIT_RELAY_BASE;
  t.after(() => { if (relay === undefined) delete process.env.MEGULIT_RELAY_BASE; else process.env.MEGULIT_RELAY_BASE = relay; fs.rmSync(root, { recursive: true, force: true }); });
  process.env.MEGULIT_RELAY_BASE = 'https://relay.invalid';
  const row = (id, type, name, extra) => subject(type, name, { id, images: { common: `https://lain.bgm.tv/pic/${id}.jpg`, large: `https://lain.bgm.tv/pic/l/${id}.jpg` }, rating: { score: 8, total: 500 }, date: '2020-04-01', ...extra });
  const anime = [row(1, 2, 'ある番組 第2期', { platform: 'TV', meta_tags: ['日本'] }), row(2, 2, 'ある番組', { platform: 'TV', meta_tags: ['日本'], eps: 12 }), row(3, 2, '大人のやつ', { platform: 'TV', nsfw: true })];
  const drama = [row(4, 6, '半沢直樹', { platform: '日剧', meta_tags: ['日本', '日剧'], infobox: [{ key: '集数', value: '10' }, { key: '每集长', value: '54分' }, { key: '导演', value: '福澤克雄' }] })];
  let asked = 0, release; const slow = new Promise(done => { release = done; }), answer = list => new Response(JSON.stringify({ data: list }), { status: 200, headers: { 'content-type': 'application/json' } });
  const fetcher = async url => { asked++; const q = String(url); if (/type=2/.test(q)) return answer(anime); if (/cat=1&/.test(q)) return answer(drama); await slow; return answer([]); };
  const first = await S.works(root, { kind: 'video', fetch: fetcher, patience: 300 });
  assert.deepEqual([first.items.map(one => [one.title, one.form, one.lang]), first.pending], [[['ある番組', 'anime', 'ja'], ['半沢直樹', 'jdrama', 'ja']], true], '慢的还没到，先给到了的');
  const drawn = first.items[1]; assert.deepEqual([drawn.count, drawn.minutes, drawn.director], [10, 54, '福澤克雄']);
  release(); await new Promise(done => setTimeout(done, 100));
  const before = asked; await S.works(root, { kind: 'manga', fetch: async () => { throw Error('offline'); }, patience: 300 }).then(got => assert.deepEqual([got.items, got.offline], [[], true], '连不上给空的，不报错'));
  const again = await S.works(root, { kind: 'video', fetch: fetcher, patience: 300 });
  assert.equal(again.items.length, 2); assert.ok(asked - before <= 4, '到手的两份不再问');
  await assert.rejects(S.works(root, { kind: 'game' }), /BAD_KIND/);
  assert.deepEqual(await S.volumes(root, '9', { fetch: async () => { throw Error('offline'); } }), { covers: [] }, '后几卷封面取不到，大卡用主图');
});
