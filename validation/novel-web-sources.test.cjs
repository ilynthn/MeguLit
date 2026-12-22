// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 2026-11-28 文库内置书源（店主：默认内置 syosetu 和 linovelib，日中对照逐段对上，国内访问有回退）。
   fixtures/novel-web/ 是 2026-11-28 从两站录下来的页面，正文只留开头几段：
     syosetu-*：本好きの下剋上（小书痴的下克上）网络版 n4830bu；linovelib-*：同一作品的书籍版译文 /novel/73，
     其中正文页末尾带站点对脚本请求给的「（內容加載失敗！請刷新或更換瀏覽器）」截断占位，search-captcha 是站内搜索的验证页。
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
const linovelib = require('../services/novel/webnovel/linovelib.cjs');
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
  [`https://www.novels-a.invalid/authorarticle/${encodeURIComponent('香月美夜')}.html`]: 'linovelib-author.html',
  'https://www.novels-a.invalid/novel/73.html': 'linovelib-book-73.html',
  'https://www.novels-a.invalid/novel/73/catalog': 'linovelib-catalog-73.html',
  'https://www.novels-a.invalid/novel/73/10686.html': 'linovelib-chapter-10686.html',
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

test('linovelib: book meta, catalog with broken links and illustration pages, truncated page, author works, captcha page', () => {
  const book = linovelib.parseBook(read('linovelib-book-73.html'), '73');
  assert.equal(book.title, '小书痴的下克上 ～为了成为图书管理员不择手段～');
  assert.equal(book.author, '香月美夜');
  const catalog = linovelib.parseCatalog(read('linovelib-catalog-73.html'), '73');
  assert.deepEqual(catalog.slice(0, 2).map(({ id, title, extra }) => ({ id, title, extra })),
    [{ id: '122736', title: '插图', extra: true }, { id: '10686', title: '序章', extra: false }]);
  assert.ok(catalog[0].volume.startsWith('小书痴的下克上'));
  const broken = catalog.find(chapter => chapter.title === '木简与不可思议的热');
  assert.ok(broken && broken.id === '', 'javascript:cid(0) links have no id and are resolved later');
  const page = linovelib.parsePage(read('linovelib-chapter-10686.html'), '73', '10686');
  assert.equal(page.title, '序章');
  assert.equal(page.blocks.length, 8);
  assert.equal(page.blocks[0].text, '本须丽乃爱书。');
  assert.equal(page.truncated, true);
  assert.equal(page.blocks.at(-1).text, '从童年一直到快要大学毕业的现在，丽乃都过着这样的生活。身边');
  assert.ok(!page.blocks.some(block => /加載失敗/.test(block.text)), 'the site placeholder never reaches the reader');
  assert.equal(page.nextPage, 0);
  assert.equal(page.nextChapter, '10687');
  const works = linovelib.parseAuthor(read('linovelib-author.html'));
  assert.deepEqual(works.map(item => item.id), ['2835', '4828', '73']);
  assert.equal(judge({ status: 200, body: read('linovelib-search-captcha.html') }), 'challenge', 'search captcha is reported, not bypassed');
  assert.equal(judge({ status: 200, body: read('linovelib-chapter-10686.html') }), null);
  assert.equal(linovelib.bookIdOf('https://www.novels-a.invalid/novel/73/catalog'), '73');
});

/* ---------------- 日中匹配 ---------------- */

test('work matching: the main Chinese edition wins over its spin-offs by author page and title', () => {
  const works = linovelib.parseAuthor(read('linovelib-author.html')).map(item => ({ ...item, author: '香月美夜' }));
  const main = rankWorks({ title: '本好きの下剋上　～司書になるためには手段を選んでいられません～', author: '香月　美夜' }, works);
  assert.equal(main[0].id, '73');
  assert.equal(main[0].match.sure, true);
  assert.ok(main.slice(1).every(item => !item.match.sure));
  /* 番外篇对番外篇 */
  const spin = rankWorks({ title: 'ハンネローレの貴族院五年生', author: '香月　美夜' }, works);
  assert.equal(spin[0].id, '4828');
  /* 作者对、书名完全不像：不自动配 */
  const none = rankWorks({ title: '全く別の物語', author: '香月　美夜' }, works);
  assert.ok(none.every(item => !item.match.sure));
  /* 作者是日文写法、中文站用简体：白石定規 ↔ 白石定规 */
  const majo = rankWorks({ title: '魔女の旅々', author: '白石定規' }, [{ id: '2356', title: '魔女之旅', author: '白石定规' }]);
  assert.equal(majo[0].match.author, 1);
  assert.equal(majo[0].match.sure, true);
});

test('chapter matching: titles pair in order, unsure ones are flagged, extras are skipped', () => {
  const ja = syosetu.parseToc(read('syosetu-toc.html'), 'n4830bu').chapters;
  const zh = linovelib.parseCatalog(read('linovelib-catalog-73.html'), '73');
  const result = matchChapters(ja, zh);
  assert.equal(result.length, ja.length);
  const title = index => result[index].zh === null ? null : zh[result[index].zh].title;
  assert.equal(title(0), '序章');
  assert.equal(result[0].sure, true);
  assert.equal(title(1), '新生活');
  assert.equal(title(2), '屋内探险');
  assert.ok(result.every(entry => entry.zh === null || !zh[entry.zh].extra), 'illustration pages are never paired');
  const used = result.filter(entry => entry.zh !== null).map(entry => entry.zh);
  assert.deepEqual(used, [...used].sort((a, b) => a - b), 'order is kept');
  assert.equal(new Set(used).size, used.length);
});

test('书架网文从作者的正篇和同名续篇中选中正篇，译名同样含糊时仍待确认', () => {
  const ja = { title: '無職転生 - 異世界行ったら本気だす -', author: '理不尽な孫の手' };
  const rank = titles => rankWorks(ja, titles.map(title => ({ title, author: '理不尽な孙の手' })));
  const main = '无职转生 ～到了异世界就拿出真本事～';
  assert.equal(rank([main, '无职转生 ～蛇足篇～']).find(book => book.match.sure)?.title, main);
  assert.equal(rank([main, main]).some(book => book.match.sure), false);
});

test('work(): finds the Chinese edition offline, honours a manual pairing and "Japanese only"', async t => {
  const root = tempRoot(t);
  const log = [];
  const options = offline(log);
  const found = await webnovel.work(root, { id: 'n4830bu' }, options);
  assert.equal(found.error, undefined);
  assert.equal(found.ja.chapters.length, 42, 'all seven contents pages are read');
  assert.equal(found.zh.id, '73');
  assert.equal(found.chapters[0].zh, 1);
  assert.ok(log.some(entry => entry.url.includes('/authorarticle/')), 'matched through the author page, not the captcha search');
  assert.ok(!log.some(entry => entry.url.includes('/S6/')));
  webnovel.pair(root, { id: 'n4830bu', chapter: '1', zhChapter: '10687' });
  const forced = await webnovel.work(root, { id: 'n4830bu' }, options);
  assert.equal(forced.zh.chapters[forced.chapters[0].zh].id, '10687');
  assert.equal(forced.chapters[0].manual, true);
  webnovel.pair(root, { id: 'n4830bu', zh: null });
  const alone = await webnovel.work(root, { id: 'n4830bu' }, options);
  assert.equal(alone.zh, null);
  assert.equal(alone.manual, true);
  webnovel.pair(root, { id: 'n4830bu', zh: '' });
  assert.equal((await webnovel.work(root, { id: 'n4830bu' }, options)).zh.id, '73', 'back to automatic matching');
});

/* ---------------- 段落对齐 ---------------- */

test('alignment on the recorded chapter: real pairs found, rewritten paragraphs not forced, truncation marked, nothing lost', async t => {
  const root = tempRoot(t);
  const result = await webnovel.chapter(root, { id: 'n4830bu', chapter: '1', zh: '73', zhChapter: '10686' }, offline([]));
  assert.equal(result.zh.complete, false, 'Linovelib sent a truncated page');
  const rows = result.align.rows;
  const pairOf = start => rows.find(row => row.ja?.text.includes(start));
  assert.equal(pairOf('本須　麗乃').zh[0], '本须丽乃爱书。');
  assert.equal(pairOf('本須　麗乃').state, 'ok');
  assert.match(pairOf('それから、図書館の古い本').zh[0], /^丽乃喜欢图书馆/);
  assert.match(pairOf('もちろん、新しい紙とインク').zh[0], /^当然，她也对新纸和墨水/);
  /* 「様々な知識が一冊に…」这一句的汉化在它所在的那一组下面（译文放在一组的最后一行） */
  const group = rows.slice(rows.indexOf(pairOf('様々な知識'))).find(row => row.zh?.length);
  assert.ok(group.zh.some(line => line.startsWith('每次看完汇总了各种知识的书')), group.zh.join(' / ').slice(0, 80));
  /* 书籍版改写过的段落不硬配：「三度のご飯」没有中文对应 */
  assert.equal(pairOf('三度のご飯').state, 'missing');
  assert.deepEqual(pairOf('三度のご飯').zh, []);
  assert.ok(rows.some(row => row.reason === 'truncated'), 'paragraphs after the cut are marked as not sent by Linovelib');
  assert.deepEqual([result.align.perfect, result.align.reason], [false, 'truncated'], '汉化没取全的一话不算能完整对上');
  assert.ok(rows.every(row => row.t !== 'p' || row.ja), '没有只有汉化、没有原文的行');
  assert.ok(!rows.some(row => ['weak', 'extra', 'merged'].includes(row.state)), '没有「可能不对应」「原文无对应」这两档');
  /* 每一句汉化最多出现一次；配上的在行里，书籍版多出来的记在 extra 里，一句不丢 */
  const shown = rows.flatMap(row => row.zh || []);
  const spare = rows.flatMap(row => [...(row.extraBefore || []), ...(row.extra || [])]);
  assert.equal(new Set([...shown, ...spare]).size, shown.length + spare.length, '没有重复');
  const zhSource = result.zh.blocks.filter(block => block.t === 'p').map(block => block.text).join('');
  assert.equal([...shown, ...spare].join('').length, zhSource.length, 'nothing lost');
  for (const line of [...shown, ...spare]) assert.ok(zhSource.includes(line), line.slice(0, 20));
  const ja = rows.filter(row => row.ja).map(row => row.ja.text);
  assert.equal(ja.join(''), result.ja.blocks.filter(block => block.t === 'p').map(block => block.text).join(''), 'all Japanese text and source order kept');
  assert.equal(rows.filter(row => row.t === 'br').length, result.ja.blocks.filter(block => block.t === 'br').length);
});

// 1.4.30 实测 n9669bk / 2013 的序章。两份 12-04 录制的响应只保留第一段日文与书源的不可读提示。
const prologue = { id: 'n9669bk', chapter: '1', zh: '2013', zhChapter: '72034' };
const prologueJa = 'https://ncode.syosetu.com/n9669bk/1/';
const prologueZh = 'https://www.novels-a.invalid/novel/2013/72034.html';
function prologueFetcher(root, chinesePage) {
  return createFetcher({ root, sleep: async () => {}, transport: async url => ({
    status: 200, body: url === prologueJa ? read('syosetu-prologue-excerpt.html') : chinesePage(url),
  }) });
}

test('a source restriction is reported alongside readable Japanese and does not hide a later available translation', async t => {
  const root = tempRoot(t);
  let chinese = read('linovelib-unavailable.html');
  const fetcher = prologueFetcher(root, () => chinese);
  const chapter = () => webnovel.chapter(root, prologue, { fetcher });
  const denied = await chapter();
  assert.equal(denied.ja.title, 'プロローグ');
  assert.match(denied.ja.blocks[0].text, /34歳/);
  assert.equal(denied.zhError?.error, 'WEBNOVEL_CHAPTER_UNAVAILABLE');
  assert.equal(denied.zh, null);

  chinese = read('linovelib-chapter-10686.html');
  assert.equal((await chapter()).zh.blocks[0].text, '本须丽乃爱书。');
});

/* 2026-12-06 店主：「都配对上哔哩轻小说了 你告诉我没读到中文版？」实测根因：请求头 Accept-Language 带 zh-CN
   （抓取层默认值里就有）时，这一话只回「沒有可閱讀的章節」；不带 zh-CN 时正常给正文。假站点照这个规则回。 */
test('linovelib chapters are requested without zh-CN in Accept-Language, so the paired prologue reads in Chinese', async t => {
  const root = tempRoot(t);
  /* base 的抓取层没导出默认头，那时的默认 Accept-Language 就是这个 */
  const defaults = require('../services/novel/webnovel/fetch.cjs').DEFAULT_HEADERS || { 'Accept-Language': 'ja,zh-CN;q=0.8,en;q=0.5' };
  const sent = [];
  const fetcher = createFetcher({ root, sleep: async () => {}, transport: async (url, options) => {
    if (url === prologueJa) return { status: 200, body: read('syosetu-prologue-excerpt.html') };
    const language = { ...defaults, ...options.headers }['Accept-Language'] || '';
    sent.push(language);
    return { status: 200, body: /zh-CN/i.test(language) ? read('linovelib-unavailable.html') : read('linovelib-chapter-10686.html') };
  } });
  const result = await webnovel.chapter(root, prologue, { fetcher });
  assert.equal(result.zhError, undefined, 'no "中文版没读到"');
  assert.equal(result.zh?.blocks[0]?.text, '本须丽乃爱书。');
  assert.ok(sent.length && sent.every(language => !/zh-CN/i.test(language)), JSON.stringify(sent));
});

test('a cached 1.4.30 restriction cannot mask the currently readable Chinese page', async t => {
  const root = tempRoot(t);
  let chinese = read('linovelib-unavailable.html');
  const fetcher = prologueFetcher(root, () => chinese);
  // The old fetcher cached the raw HTTP 200 response before reading the chapter.
  await fetcher.get(prologueZh, { site: linovelib.SITE, ttl: 1 });
  chinese = read('linovelib-chapter-10686.html');
  const result = await webnovel.chapter(root, prologue, { fetcher });
  assert.equal(result.zh?.blocks[0]?.text, '本须丽乃爱书。');
  assert.equal(result.zh.complete, false);
});

test('a restricted continuation keeps the readable first page and marks the chapter incomplete', async t => {
  const root = tempRoot(t);
  const first = read('linovelib-chapter-10686.html')
    .replace('（內容加載失敗！請刷新或更換瀏覽器）', '')
    .replace('/novel/73/10687.html', '/novel/2013/72034_2.html');
  const fetcher = prologueFetcher(root, url => {
    if (url === prologueZh) return first;
    assert.equal(url, 'https://www.novels-a.invalid/novel/2013/72034_2.html');
    return read('linovelib-unavailable.html');
  });
  const result = await webnovel.chapter(root, prologue, { fetcher });
  assert.equal(result.zh?.blocks[0]?.text, '本须丽乃爱书。');
  assert.equal(result.zh.complete, false);
  assert.deepEqual(result.zh.blocks.at(-1), { t: 'gap' });
});

test('a catalog entry with no id can open through the next link of an unavailable predecessor', async t => {
  const root = tempRoot(t);
  const previous = 'https://www.novels-a.invalid/novel/73/10685.html';
  const pager = '<div class="mlfy_page"><a href="/novel/73/10686.html">下一章</a></div>';
  let navigation = '';
  const fetcher = prologueFetcher(root, url => {
    if (url === previous) return read('linovelib-unavailable.html') + navigation;
    assert.equal(url, 'https://www.novels-a.invalid/novel/73/10686.html');
    return read('linovelib-chapter-10686.html');
  });
  const book = linovelib.create(fetcher);
  const open = () => book.chapter('73', '', { chapters: [{ id: '10685' }, { id: '' }], index: 1 });
  await assert.rejects(open, /WEBNOVEL_BAD_ID/);
  navigation = pager;
  const chapter = await open();
  assert.equal(chapter.id, '10686');
  assert.equal(chapter.blocks[0].text, '本须丽乃爱书。');
});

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

test('fetch: rate limits and challenges stop at once, a working route is remembered, cache and spacing are polite', async t => {
  const site = { id: 'linovelib', routes: ['direct', 'proxy'], gap: 3000 };
  let tries = 0;
  const limited = createFetcher({ proxy: 'http://127.0.0.1:7890', sleep: async () => {}, transport: async () => { tries++; return { status: 429, body: '' }; } });
  await assert.rejects(limited.get('https://www.novels-a.invalid/novel/73.html', { site }), /WEBNOVEL_RATE_LIMIT/);
  assert.equal(tries, 1, 'no second route after the site says slow down');
  const captcha = createFetcher({ sleep: async () => {}, transport: async () => ({ status: 200, body: read('linovelib-search-captcha.html') }) });
  await assert.rejects(captcha.get('https://www.novels-a.invalid/S6/', { site }), /WEBNOVEL_CHALLENGE/);

  const order = [];
  const sleeps = [];
  let clock = 0;
  const root = tempRoot(t);
  const remember = createFetcher({ root, proxy: 'http://127.0.0.1:7890', now: () => clock, sleep: async ms => { sleeps.push(ms); clock += ms; },
    transport: async (url, options) => { order.push(options.proxy ? 'proxy' : 'direct'); if (!options.proxy) throw Error('ECONNRESET'); return { status: 200, body: url }; } });
  await remember.get('https://www.novels-a.invalid/a.html', { site });
  await remember.get('https://www.novels-a.invalid/b.html', { site, ttl: 60000 });
  assert.deepEqual(order, ['direct', 'proxy', 'proxy'], 'the second request goes straight to the route that worked');
  assert.deepEqual(sleeps, [3000], 'requests to one site are spaced');
  const cached = await remember.get('https://www.novels-a.invalid/b.html', { site, ttl: 60000 });
  assert.equal(cached.cached, true);
  assert.equal(order.length, 3, 'a cached page is not fetched again');
  assert.ok(fs.readdirSync(path.join(root, 'cache', 'novel-web')).length >= 1);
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

test('a Linovelib title search opens the source verification form with the typed keyword', async t => {
  const root = tempRoot(t);
  const log = [];
  const options = offline(log);
  webnovel.config(root, { operation: 'save', enabled: { syosetu: false } });
  const search = keyword => webnovel.search(root, { source: 'linovelib', keyword }, options);
  const keyword = /name="searchkey" value="([^"]+)"/.exec(read('linovelib-search-keyword.html'))[1];
  for (const term of [keyword, 'A&B #1']) {
    const result = await search(term);
    assert.ok(result.searchUrl, 'a browser search is available independently of the Japanese source');
    const url = new URL(result.searchUrl);
    assert.equal(url.origin + url.pathname, 'https://www.novels-a.invalid/S6/');
    assert.equal(url.searchParams.get('searchkey'), term);
    assert.equal(require('../services/novel/pages.cjs').pageUrl(url.href).href, url.href, 'the shelf reads the search page itself');
  }
  assert.deepEqual(await search('  '), { items: [] });
  webnovel.config(root, { operation: 'save', enabled: { linovelib: false } });
  assert.equal((await search(keyword)).error, 'WEBNOVEL_SOURCE_DISABLED');
  assert.deepEqual(log, [], 'the reader initiates verification in the browser');
});

test('the pairing panel searches Linovelib with the main title in Chinese character forms', async t => {
  const root = tempRoot(t);
  const work = await webnovel.work(root, { id: 'n4830bu' }, offline([]));
  const url = new URL(work.searchUrl);
  assert.equal(url.origin + url.pathname, 'https://www.novels-a.invalid/S6/');
  assert.equal(url.searchParams.get('searchkey'), '小书痴的下克上');
  webnovel.pair(root, { id: 'n4830bu', zh: null });
  const unpaired = await webnovel.work(root, { id: 'n4830bu' }, offline([]));
  assert.equal(new URL(unpaired.searchUrl).searchParams.get('searchkey'), '本好きの下克上');
});

test('service actions: config, test connection and search report routes and failures instead of throwing', async t => {
  const root = tempRoot(t);
  const config = webnovel.config(root, { operation: 'get' });
  assert.deepEqual(config.sources.map(source => [source.id, source.enabled]), [['syosetu', true], ['linovelib', true]], 'both built in and on by default');
  assert.deepEqual(config.sources[0].routes.map(route => route.name), ['proxy', 'direct', 'relay', 'mirror']);
  const saved = webnovel.config(root, { operation: 'save', enabled: { linovelib: false } });
  assert.equal(saved.sources[1].enabled, false);
  const ok = await webnovel.test(root, { source: 'syosetu' }, offline([]));
  assert.equal(ok.ok, true);
  assert.equal(ok.route, 'direct');
  const down = { fetcher: createFetcher({ sleep: async () => {}, transport: async () => { throw Error('ENOTFOUND'); } }), proxy: '' };
  const failed = await webnovel.test(root, { source: 'syosetu' }, down);
  assert.equal(failed.ok, false);
  assert.equal(failed.error, 'WEBNOVEL_UNREACHABLE');
  assert.ok(failed.attempts.length === 4);
  const search = await webnovel.search(root, { keyword: '本好きの下剋上' }, offline([]));
  assert.ok(search.items.length >= 2);
  const disabled = await webnovel.work(root, { id: 'n4830bu' }, offline([]));
  assert.equal(disabled.zhDisabled, true, 'a turned-off source is not contacted');
  assert.throws(() => webnovel.open({ url: 'https://example.com/' }), /URL_NOT_ALLOWED/);
});

test('the novel service and the desktop bridge route the new actions', async t => {
  const root = tempRoot(t);
  const { dispatch } = require('../services/novel/index.cjs');
  const result = await dispatch({ action: 'novel_web_config', operation: 'get' }, { db: null, root, runtime: null });
  assert.equal(result.sources.length, 2);
  /* bridge.cjs 的白名单是一长串 case，起整个 bridge 要数据库和运行时；这里只核对每个动作都在白名单里 */
  const bridge = fs.readFileSync(path.join(ROOT, 'services', 'bridge.cjs'), 'utf8');
  for (const action of ['novel_web_config', 'novel_web_test', 'novel_web_search', 'novel_web_work', 'novel_web_pair', 'novel_web_chapter', 'novel_web_open']) {
    assert.ok(bridge.includes(`case '${action}':`), action);
  }
});

/* Connection settings identify the source, while the reader labels the paired text. */
test('reader distinguishes paired translations from the configured Chinese source', async () => {
  const { webMessages } = await import(require('node:url').pathToFileURL(path.join(ROOT, 'web', 'novel-web.js')).href);
  const zh = webMessages('zh');
  assert.equal(zh.linovelib, '中文书源');
  assert.equal(zh.from.linovelib, '配对译文');
  assert.equal(zh.prefs.linovelib, '配对译文');
  assert.equal(webMessages('ja').linovelib, '中国語のソース');
  const credits = fs.readFileSync(path.join(ROOT, 'web', 'credits.json'), 'utf8');
  for (const [name, text] of [['zh', JSON.stringify(zh)], ['ja', JSON.stringify(webMessages('ja'))], ['en', JSON.stringify(webMessages('en'))], ['credits', credits]]) {
    assert.ok(!/(?<!哔)哩哩/.test(text), name + ': no 哩哩 without 哔');
  }
  assert.match(credits, /"成为小说家吧"/);
  assert.doesNotMatch(credits, /哔哩轻小说|Linovelib/, 'the credits roll names no third-party source site');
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
