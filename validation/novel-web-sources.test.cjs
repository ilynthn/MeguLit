// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 2026-11-28 网文日中对照（syosetu 原文；中文配对来源由本机签名组件提供，测它的部分随组件走）。
   fixtures/novel-web/syosetu-* 是 2026-11-28 录下来的页面，正文只留开头几段：本好きの下剋上（小书痴的下克上）网络版 n4830bu。
   全部离线：传输层换成读 fixture 的假实现，不连网，临时目录结束时删除。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures', 'novel-web');
const read = name => fs.readFileSync(path.join(FIX, name), 'utf8');
const { createFetcher, judge } = require('../services/novel/webnovel/fetch.cjs');
const syosetu = require('../services/novel/webnovel/syosetu.cjs');
const { rankWorks, matchChapters } = require('../services/novel/webnovel/match.cjs');
const { alignChapter } = require('../services/novel/webnovel/align.cjs');
const webnovel = require('../services/novel/webnovel/index.cjs');

const tempRoot = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-web-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const PAGES = {
  'https://ncode.syosetu.com/n4830bu/': 'syosetu-toc.html',
  'https://ncode.syosetu.com/n4830bu/1/': 'syosetu-chapter-1.html',
};
/* 录下来的站点：目录第 2–7 页用第 1 页去掉翻页代替 */
function siteTransport(log = []) {
  return async (url, options) => {
    log.push({ url, proxy: options.proxy });
    if (url.startsWith('https://api.syosetu.com/')) return { status: 200, body: read('syosetu-api-search.json') };
    const page = /^(https:\/\/ncode\.syosetu\.com\/n4830bu\/)\?p=\d+$/.exec(url);
    if (page) return { status: 200, body: read('syosetu-toc.html').replace(/<a [^>]*c-pager__item--last[^>]*>[^<]*<\/a>/, '') };
    return PAGES[url] ? { status: 200, body: read(PAGES[url]) } : { status: 404, body: 'not found' };
  };
}
const offline = (log, extra = {}) => ({ fetcher: createFetcher({ transport: siteTransport(log), sleep: async () => {}, ...extra }), proxy: '' });

/* ---------------- 解析 ---------------- */

test('syosetu: search API, table of contents with volumes and paging, chapter text keeps ruby and blank lines', () => {
  const found = syosetu.parseSearch(read('syosetu-api-search.json'));
  assert.ok(found.length >= 2);
  assert.ok(found.every(item => /^n\d{4}[a-z]+$/.test(item.id) && item.title && item.author));
  const toc = syosetu.parseToc(read('syosetu-toc.html'), 'n4830bu');
  assert.equal(toc.title, '本好きの下剋上　～司書になるためには手段を選んでいられません～');
  assert.equal(toc.author, '香月　美夜');
  assert.equal(toc.last, 7);
  assert.deepEqual(toc.chapters.slice(0, 2), [
    { id: '1', title: 'プロローグ', volume: '第一部　兵士の娘' }, { id: '2', title: '新しい生活', volume: '第一部　兵士の娘' }]);
  assert.equal(toc.chapters[5].title, '閑話　変になった妹');
  const chapter = syosetu.parseChapter(read('syosetu-chapter-1.html'));
  assert.equal(chapter.title, 'プロローグ');
  assert.deepEqual(chapter.blocks[0], { t: 'p', text: '　本須　麗乃、22歳。', ruby: [{ text: '　' }, { text: '本須　麗乃', rt: 'もとすうらの' }, { text: '、22歳。' }] });
  assert.equal(chapter.blocks[1].text, '　わたしは本が好きだ。大好きだ。');
  assert.deepEqual(chapter.blocks[3], { t: 'br' }, '<p><br /></p> stays a blank line');
  assert.ok(!chapter.blocks.some(block => /もとすうらの|（/.test(block.text || '') && !block.ruby), 'reading only lives in ruby segments');
  assert.equal(syosetu.ncodeOf('https://ncode.syosetu.com/N4830BU/1/'), 'n4830bu');
  assert.equal(syosetu.ncodeOf('本好き'), '');
});

/* ---------------- 日中匹配 ---------------- */

test('库网文从作者的正篇和同名续篇中选中正篇，译名同样含糊时仍待确认', () => {
  const ja = { title: '無職転生 - 異世界行ったら本気だす -', author: '理不尽な孫の手' };
  const rank = titles => rankWorks(ja, titles.map(title => ({ title, author: '理不尽な孙の手' })));
  const main = '无职转生 ～到了异世界就拿出真本事～';
  assert.equal(rank([main, '无职转生 ～蛇足篇～']).find(book => book.match.sure)?.title, main);
  assert.equal(rank([main, main]).some(book => book.match.sure), false);
});

/* ---------------- 段落对齐 ---------------- */

test('alignment: a faithful 1:1 translation stays 1:1, and unrelated text is never called aligned', () => {
  const ja = ['「おはよう」と彼女は言った。', '魔法の国へ行く。', '旅人は空を飛んで城門の前に降りた。', '「ようこそ、魔女様」'].map(text => ({ t: 'p', text }));
  const zh = ['「早安」她说。', '前往魔法之国。', '旅人飞过天空，降落在城门前。', '「欢迎，魔女大人」'].map(text => ({ t: 'p', text }));
  const good = alignChapter(ja, zh);
  assert.deepEqual(good.rows.map(row => row.zh.join('')), zh.map(block => block.text));
  assert.ok(good.rows.every(row => row.state === 'ok'), good.rows.map(row => row.state).join());
  assert.equal(good.perfect, true);
  const bad = alignChapter(ja, ['今天的天气很好，我们一起去公园散步吧，顺便买点水果回来。'].map(text => ({ t: 'p', text })));
  assert.ok(bad.rows.every(row => row.state === 'missing' && !row.zh.length), 'unrelated Chinese is never shown under a Japanese line');
  assert.ok(bad.rows.every(row => row.ja), 'and never on a line of its own');
  assert.deepEqual([bad.perfect, bad.reason], [false, 'edition']);
  assert.equal(bad.rows.flatMap(row => [...(row.extraBefore || []), ...(row.extra || [])]).join(''), '今天的天气很好，我们一起去公园散步吧，顺便买点水果回来。', 'it is kept aside, not lost');
  const empty = alignChapter(ja, []);
  assert.ok(empty.rows.every(row => row.state === 'missing'));
  assert.deepEqual([empty.perfect, empty.reason], [false, 'none']);
});

/* 店主 11-28：「注音和点读拖动之类的查询依旧用我们读新闻的接口就可以了」 */
test('Japanese paragraphs get the same tokens and settled readings as the 日报 reader', async t => {
  const root = tempRoot(t);
  /* 学习组件的替身：按「本須」「麗乃」切词，词典给出读音 */
  const learning = {
    installed: () => true,
    tokenize: async text => text.split(/(本須|麗乃)/).filter(Boolean).map(surface => ({ surface, base_form: surface,
      reading: surface === '本須' ? 'もとす' : surface === '麗乃' ? 'うらの' : '', readingSource: /本須|麗乃/.test(surface) ? 'dictionary' : 'guess' })),
    readings: { resolve: list => list },
  };
  const runtime = { learning: () => learning };
  const result = await webnovel.chapter(root, { id: 'n4830bu', chapter: '1' }, { ...offline([]), runtime });
  const first = result.align.rows.find(row => row.ja).ja;
  assert.deepEqual(first.tokens.filter(token => token.r), [{ s: '本須', b: '本須', r: 'もとす' }, { s: '麗乃', b: '麗乃', r: 'うらの' }]);
  const daily = require('../services/daily.cjs');
  assert.deepEqual((await daily.paragraphTokens(runtime, [first.text]))[0].tokens, first.tokens, 'one tokenizer for both readers');
  /* 没装学习组件：照常能读，只是没有分词 */
  const plain = await webnovel.chapter(root, { id: 'n4830bu', chapter: '1' }, offline([]));
  assert.equal(plain.align.rows.find(row => row.ja).ja.tokens, undefined);
});

/* ---------------- 网络回退 ---------------- */

test('fetch routes: proxy → direct → relay → mirror, every attempt reported, clear failure when none works', async () => {
  const site = { id: 'syosetu', routes: ['proxy', 'direct', 'relay', 'mirror'], gap: 1000 };
  const calls = [];
  const timeout = async (url, options) => { calls.push(options.proxy || 'direct'); throw Object.assign(Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }); };
  const none = createFetcher({ relay: { enabled: false }, transport: timeout, sleep: async () => {} });
  await assert.rejects(none.get('https://ncode.syosetu.com/n4830bu/', { site }), error => {
    assert.equal(error.message, 'WEBNOVEL_UNREACHABLE');
    assert.deepEqual(error.attempts, [
      { route: 'proxy', state: 'skipped', reason: 'unset' }, { route: 'direct', state: 'failed', reason: 'timeout' },
      { route: 'relay', state: 'skipped', reason: 'not-deployed' }, { route: 'mirror', state: 'skipped', reason: 'none-approved' }]);
    return true;
  });
  assert.deepEqual(calls, ['direct'], 'the relay and third-party mirrors are not contacted when explicitly disabled');

  /* 用户填了代理：先走代理 */
  const viaProxy = createFetcher({ proxy: 'http://127.0.0.1:7890', sleep: async () => {},
    transport: async (url, options) => options.proxy ? { status: 200, body: 'ok' } : { status: 403, body: '' } });
  assert.equal((await viaProxy.get('https://ncode.syosetu.com/x/', { site })).route, 'proxy');

  /* 代理坏了：退到直连 */
  const fallback = createFetcher({ proxy: 'http://127.0.0.1:9', sleep: async () => {},
    transport: async (url, options) => { if (options.proxy) throw Error('connect ECONNREFUSED'); return { status: 200, body: 'ok' }; } });
  const got = await fallback.get('https://ncode.syosetu.com/x/', { site });
  assert.equal(got.route, 'direct');

  /* 开通后的中转站：只把目标地址作为参数交给它 */
  const relayed = [];
  const relay = createFetcher({ relay: { enabled: true, url: 'https://relay.test/novel/fetch' }, sleep: async () => {},
    transport: async url => { relayed.push(url); return url.startsWith('https://relay.test/') ? { status: 200, body: 'ok' } : { status: 403, body: '' }; } });
  assert.equal((await relay.get('https://ncode.syosetu.com/n1/', { site })).route, 'relay');
  assert.equal(relayed.at(-1), 'https://relay.test/novel/fetch?url=' + encodeURIComponent('https://ncode.syosetu.com/n1/'));
});

// 12-04 录制的成为小说家吧 API 响应：保留总数与首条作品的书名、作者和作品号。
test('Chinese search spellings find the Japanese work while original titles and N-codes keep their results', async t => {
  const root = tempRoot(t);
  const recorded = JSON.parse(read('syosetu-search-spellings.json'));
  const requests = [];
  const fetcher = createFetcher({ sleep: async () => {}, transport: async url => {
    const params = new URL(url).searchParams;
    const term = params.get('word') ?? params.get('ncode');
    requests.push(term);
    const rows = params.has('ncode') ? recorded['無職転生'] : recorded[term] || [{ allcount: 0 }];
    return { status: 200, body: JSON.stringify(rows) };
  } });
  for (const [query, expected, terms] of [
    ['无职转生', 'n9669bk', ['无职转生', '無職転生']],
    ['药屋', 'n9636x', ['药屋', '薬屋']],
    ['無職転生', 'n9669bk', ['無職転生']],
    ['Ｒｅ：ゼロ', 'n2267be', ['Ｒｅ：ゼロ']],
    ['n9669bk', 'n9669bk', ['n9669bk']],
    ['Re:0', undefined, ['Re:0']],
    ['发', undefined, ['发']], // 髪、発都是日文字形
    ['国', undefined, ['国']], // 日文也用「国」
  ]) {
    requests.length = 0;
    const result = await webnovel.search(root, { keyword: query }, { fetcher });
    assert.equal(result.error, undefined);
    assert.equal(result.items[0]?.id, expected, query);
    assert.deepEqual(requests, terms);
  }
  recorded['无职转生'] = recorded['無職転生'];
  requests.length = 0;
  assert.equal((await webnovel.search(root, { keyword: '无职转生' }, { fetcher })).items[0]?.id, 'n9669bk');
  assert.deepEqual(requests, ['无职转生'], 'keep an existing hit for the user’s original spelling');
});

test('the novel service and the desktop bridge route the new actions', async t => {
  const root = tempRoot(t);
  const { dispatch } = require('../services/novel/index.cjs');
  const result = await dispatch({ action: 'novel_web_config', operation: 'get' }, { db: null, root, runtime: null });
  assert.deepEqual(result.sources.map(source => source.id), ['syosetu'], '没装本机组件时只有原文来源，中文配对来源由组件提供');
  /* bridge.cjs 的白名单是一长串 case，起整个 bridge 要数据库和运行时；这里只核对每个动作都在白名单里 */
  const bridge = fs.readFileSync(path.join(ROOT, 'services', 'bridge.cjs'), 'utf8');
  for (const action of ['novel_web_config', 'novel_web_test', 'novel_web_search', 'novel_web_work', 'novel_web_pair', 'novel_web_chapter', 'novel_web_open', 'novel_web_verify_rules']) {
    assert.ok(bridge.includes(`case '${action}':`), action);
  }
});

/* Connection settings identify the source, while the reader labels the paired text. */
test('reader distinguishes paired translations from the configured Chinese source', async () => {
  const { webMessages } = await import(require('node:url').pathToFileURL(path.join(ROOT, 'web', 'novel-web.js')).href);
  const zh = webMessages('zh');
  assert.equal(zh.paired, '中文来源');
  assert.equal(zh.from.paired, '配对译文');
  assert.equal(zh.prefs.paired, '配对译文');
  assert.equal(webMessages('ja').paired, '中国語のソース');
  const credits = fs.readFileSync(path.join(ROOT, 'web', 'credits.json'), 'utf8');
  for (const [name, text] of [['zh', JSON.stringify(zh)], ['ja', JSON.stringify(webMessages('ja'))], ['en', JSON.stringify(webMessages('en'))], ['credits', credits]]) {
    assert.ok(!/(?<!哔)哩哩/.test(text), name + ': no 哩哩 without 哔');
  }
  assert.match(credits, /"成为小说家吧"/);
  assert.doesNotMatch(credits, /中文配对来源/, 'the credits roll names no third-party source site');
});

/* ---------------- 致谢 ---------------- */

test('credits: the projects this feature learned from are in THIRD-PARTY.md and the credits roll', () => {
  const md = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY.md'), 'utf8');
  const credits = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'credits.json'), 'utf8'));
  const items = credits.groups.flatMap(group => group.items);
  for (const name of ['Novelia', 'Light-Novel-Yuedu-Source', 'linovelib2epub', 'Built-in web novel sources']) {
    assert.ok(md.includes(name), name + ' in THIRD-PARTY.md');
    assert.ok(items.some(item => (item.match || []).some(match => match === name || name.includes(match) || match.includes(name))), name + ' credited');
  }
  assert.match(md, /auto-novel[^\n]*GPL-3\.0[^\n]*54bad223/);
  assert.match(md, /linovelib2epub[^\n]*AGPL-3\.0[^\n]*no code taken/);
});

test('库的大卡：网文显示读到的那几段原文（带作者注音），记下的那一块找不到就从这一话开头，取不到才只剩章名', async t => {
  let db;
  /* 先关库再删临时目录：清理按登记的先后走 */
  t.after(() => db?.close());
  const root = tempRoot(t), { dispatch } = require('../services/novel/index.cjs');
  db = require('../services/store.cjs').openStore(root);
  const chapters = [{ id: '1', title: 'プロローグ' }, { id: '2', title: '二話' }], log = [];
  const id = require('../services/novel/library.cjs').addRemote(db, { source: 'syosetu', id: 'n4830bu', title: '本', language: 'ja', url: '', chapters });
  const web = { proxy: '', fetcher: createFetcher({ root, transport: siteTransport(log), sleep: async () => {} }) };
  const ask = place => dispatch({ action: 'novel_progress_excerpt', id, ...(place ? { place } : {}) }, { db, root, runtime: null, web });
  const lines = syosetu.parseChapter(read('syosetu-chapter-1.html')).blocks.filter(block => block.t === 'p');
  const first = await ask();
  assert.equal(first.paragraphs[0].text, lines[0].text);
  const at = await ask({ text: lines[2].text, nth: 0 });
  assert.equal(at.paragraphs[0].text, lines[2].text, '从停下的那一段开始');
  assert.equal((await ask({ text: '別の話の一文', nth: 0 })).paragraphs[0].text, lines[0].text);
  const noted = lines.find(block => block.ruby?.some(part => part.rt)), part = noted.ruby.find(one => one.rt);
  const [start, end, reading] = (await ask({ text: noted.text, nth: 0 })).paragraphs[0].ruby[0];
  assert.deepEqual([noted.text.slice(start, end), reading], [part.text, part.rt]);
  assert.equal(log.length, 1, '同一话只取一次，之后读缓存');
  db.prepare('UPDATE novels SET last_opened_at=NULL WHERE id=?').run(id);
  db.prepare('INSERT INTO novel_progress(novel_id,chapter_idx,char_offset,page,percent,updated_at) VALUES(?,1,0,0,1,1)').run(id);
  const missing = await ask();
  assert.deepEqual([missing.chapterTitle, missing.paragraphs], ['二話', []], '取不到：只有章名，不报错');
  assert.equal(db.prepare('SELECT last_opened_at FROM novels WHERE id=?').get(id).last_opened_at, null, '只读，不算打开过');
});
