// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setImmediate: tick } = require('node:timers/promises');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const library = require('../services/novel/library.cjs');
const queue = require('../services/novel/source/downloads.cjs');
const presets = require('../services/novel/source/presets.cjs');

function fixture(t, respond) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-presets-'));
  const env = { ...process.env };
  process.env.MEGULIT_ROOT = process.env.MEGULIT_WORK = root;
  const requests = [];
  const fetcher = { async get(url, options) {
    requests.push(url);
    const data = respond(new URL(url), options);
    return { body: typeof data === 'string' ? data : JSON.stringify(data) };
  } };
  const ctx = { root, db: openStore(root), web: { fetcher, titleVariants: async () => [],
    startBrowser: async () => { throw Error('no browser in this fixture'); } }, signal: new AbortController().signal };
  t.after(() => {
    queue.forget(root);
    ctx.db.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    for (const k of ['MEGULIT_ROOT', 'MEGULIT_WORK']) {
      if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k];
    }
  });
  const call = (operation, args) => dispatch({ action: 'novel_presets', operation, ...args }, ctx);
  async function download(item) {
    const { task } = queue.dispatch({ operation: 'start', task: item.task }, ctx);
    while (queue.busy(root)) await tick();
    const done = queue.list(ctx).tasks.find(row => row.id === task.id);
    assert.equal(done.phase, 'done', done.error);
    return done;
  }
  return { ctx, call, download, requests, status: id => call('status', { id }), find: id => call('find', { id }),
    browse: (site, query = '') => call('browse', { site, query }), detail: id => library.detail(ctx.db, root, id) };
}

const wiki = url => url.searchParams.has('pageids') ? { query: { pages: {
  12: { title: '雪夜', extract: '夜里的雪静静地落在了屋檐上。' } } } } :
  { query: { search: [{ title: '雪夜', pageid: 12 }, { title: '雪夜 第2卷', pageid: 13 }] } };

test('下载队列只清理过期的 EPUB 断点与渲染页，保留新断点和无关文件', async t => {
  const f = fixture(t, wiki);
  const base = path.join(f.ctx.root, 'cache', 'novel-acquisitions');
  const pages = path.join(base, 'rendered', 'cache', 'novel-web');
  fs.mkdirSync(pages, { recursive: true });
  const part = path.join(base, 'a'.repeat(64) + '.epub.part');
  const old = [part, part + '.json', path.join(pages, 'c'.repeat(40) + '.json')];
  const keep = [path.join(base, 'b'.repeat(64) + '.epub.part'), path.join(pages, 'd'.repeat(40) + '.json'),
    path.join(base, 'book.epub.part'), path.join(pages, 'other.json')];
  for (const file of [...old, ...keep]) fs.writeFileSync(file, 'cache');
  for (const file of [...old, ...keep.slice(2)]) fs.utimesSync(file, 1, 1);
  await f.call('accept');
  await f.download((await f.browse('wikisource-zh', '雪夜')).items[0]);
  assert.ok(!old.some(file => fs.existsSync(file)));
  assert.ok(keep.every(file => fs.existsSync(file)));
});

test('首次同意前不联网，目录不暴露下载地址，日文导入后确认同卷再下载并配对', async t => {
  const f = fixture(t, url => url.hostname === 'zh.wikisource.org' ? wiki(url) : [{}]);
  assert.equal((await f.status()).accepted, false);
  await assert.rejects(f.browse('wikisource-zh'), /CONSENT/);
  await assert.rejects(f.find('none'), /CONSENT/);
  assert.deepEqual(f.requests, []);
  await f.call('accept');
  assert.equal((await f.status()).accepted, true);
  await assert.rejects(f.browse('https://example.invalid'), /SOURCE_FAILED/);
  await assert.rejects(presets.download('https://example.invalid', f.ctx, () => {}), /EXPIRED/);
  const file = path.join(f.ctx.root, '雪夜.txt');
  fs.writeFileSync(file, '雪がしずかに屋根の上にふりつもっていました。');
  const { imported: [ja] } = await dispatch({ action: 'novel_import', paths: [file] }, f.ctx);
  assert.equal((await f.status(ja.id)).book.language, 'ja');
  const found = await f.find(ja.id);
  assert.deepEqual(found.items.map(row => row.title), ['雪夜']);
  assert.equal(f.requests.some(url => url.includes('pageids=')), false);
  assert.deepEqual(Object.keys(found.items[0].task), ['kind', 'id']);
  const result = await f.download(found.items[0]);
  assert.equal(result.readPair, ja.id);
  assert.deepEqual(f.detail(ja.id).editions.map(row => row.languages), ['ja', 'zh-Hans'], '中文版按正文记成简体');
  assert.match(library.chapter(f.ctx.db, f.ctx.root, result.bookId, 0).paragraphs.join(''), /屋檐/);
  assert.equal((await f.find(ja.id)).skip, true);
  library.setEditionPair(f.ctx.db, ja.id, null);
  assert.equal((await f.status(ja.id)).book, null, '尊重手动取消');
});

function serial(url) {
  if (url.hostname === 'api.syosetu.com') return [{}, { ncode: 'N1234AB', title: '星の夜', writer: '雪', general_all_no: 1 }];
  if (url.hostname === 'ncode.syosetu.com') return '<h1 class="p-novel__title">星の夜</h1><div class="js-novel-text p-novel__text"><p>星が見える。</p></div>';
  if (url.hostname === 'n.mt-d.invalid') return url.pathname.endsWith('/chapter/1') ?
    { paragraphs: ['星が見える。'], gptParagraphs: ['能看见星星。'] } :
    { titleZh: '星夜', titleJp: '星の夜', gpt: 1, toc: [{ chapterId: '1', titleZh: '开头' }] };
  throw Error('WEBNOVEL_UNREACHABLE');
}

test('查找后读者另选的配对不被下载覆盖，禁用的连载站不发送查询', async t => {
  const f = fixture(t, url => {
    if (url.searchParams.has('pageids')) library.setEditionPair(f.ctx.db, 'ja', 'other');
    return url.hostname === 'zh.wikisource.org' ? wiki(url) : [{}];
  });
  await f.call('accept');
  fs.mkdirSync(path.join(f.ctx.root, 'data', 'config'), { recursive: true });
  fs.writeFileSync(path.join(f.ctx.root, 'data', 'config', 'novel-web.json'), JSON.stringify({ enabled: { syosetu: false } }));
  const add = f.ctx.db.prepare('INSERT INTO novels(id,title,languages,local_path,added_at) VALUES(?,?,?,?,1)');
  add.run('ja', '雪夜', 'ja', 'ja.txt');
  add.run('other', '另一个译名', 'zh', 'other.txt');
  const [item] = (await f.find('ja')).items;
  const done = await f.download(item);
  assert.equal(done.pairFailed, true);
  assert.equal(done.readPair, undefined);
  assert.equal(f.detail(done.bookId).book.title, '雪夜');
  await assert.rejects(presets.download(item.task.id, f.ctx, () => {}), /NOVEL_INVALID_PAIR/);
  assert.deepEqual(f.detail('ja').editions.map(b => b.id), ['ja', 'other']);
  assert.ok(f.requests.every(url => !/syosetu\.com|mt-d\.invalid/.test(new URL(url).hostname)));
});

const series = '00000000-0000-0000-0000-000000000001';
const chapter = '00000000-0000-0000-0000-000000000002';
function manga(url) {
  if (url.pathname === '/chapter') {
    const translatedLanguage = url.searchParams.get('translatedLanguage[]');
    return { total: 3, data: ['2', '3', '4'].map(n => ({ id: chapter.slice(0, -1) + n,
      attributes: { volume: '1', chapter: n, translatedLanguage, pages: 1, externalUrl: n === '4' ? 'https://example.invalid/' : null },
      relationships: [{ type: 'manga', id: series, attributes: { originalLanguage: 'ja', title: { ja: '月の舟' }, altTitles: [{ zh: '月之船' }] } }] })) };
  }
  if (url.pathname.startsWith('/at-home/')) return { baseUrl: 'https://img.comics-a.invalid', chapter: { hash: 'a'.repeat(32), data: ['1.png'] } };
  if (url.hostname === 'img.comics-a.invalid') return Buffer.from('89504e470d0a1a0a01', 'hex').toString('base64');
  throw Error('unexpected request');
}

test('旧书架 WEB 版和未标发行版仍成组，读者能手动配对不同书名', t => {
  const f = fixture(t);
  const add = f.ctx.db.prepare("INSERT INTO novels(id,title,author,languages,local_path,added_at) VALUES(?,?,'雪',?,?,1)");
  add.run('a', '雪夜（Web版）', 'zh', 'a.txt');
  add.run('b', '雪夜', 'ja', 'b.txt');
  assert.deepEqual(f.detail('a').editions.map(b => b.id), ['b', 'a']);
  add.run('c', '无职转生（Web版）', 'zh', 'c.txt');
  add.run('d', '無職転生 ～異世界行ったら本気だす～', 'ja', 'd.txt');
  library.setEditionPair(f.ctx.db, 'c', 'd');
  assert.deepEqual(f.detail('c').editions.map(b => b.id), ['d', 'c']);
});

test('明确冲突的发行版与 N 码阻止自动配对，手动选择仍然有效', async t => {
  const f = fixture(t, url => url.hostname === 'zh.wikisource.org' ? wiki(url) : serial(url));
  await f.call('accept');
  const add = f.ctx.db.prepare("INSERT INTO novels(id,title,author,languages,local_path,original,added_at) VALUES(?,?,'雪',?,?,?,1)");
  add.run('a', '雪夜 (WEB版)', 'ja', 'a.txt', '{}');
  add.run('b', '雪夜 (文庫版)', 'zh', 'b.epub', '{}');
  add.run('c', '雪夜', 'ja', 'c.txt', JSON.stringify({ preset: { source: 'syosetu', ncode: 'n9999xx' } }));
  add.run('d', '雪夜', 'zh', 'd.txt', JSON.stringify({ preset: { source: 'mt-d', ncode: 'n1234ab' } }));
  assert.ok(!f.detail('b').editions.some(book => ['a', 'c'].includes(book.id)));
  assert.ok(!f.detail('c').editions.some(book => book.id === 'd'));
  assert.deepEqual((await f.find('b')).items, []);
  assert.ok(f.requests.every(url => !url.includes('syosetu')));
  library.setEditionPair(f.ctx.db, 'a', 'b');
  assert.deepEqual(f.detail('b').editions.map(b => b.id), ['a', 'b']);
  add.run('e', '星の夜', 'zh', 'e.txt', '{}');
  assert.ok((await f.find('e')).items.some(item => item.sourceId === 'syosetu'), '未标发行版可查找同名 WEB 版');
});

function hidden(f, page, settled) {
  const launches = [];
  f.ctx.web.browserBinary = () => 'fixture';
  f.ctx.web.startBrowser = async (_, args, options) => {
    launches.push(options.visible);
    let url;
    return {
      takeDownloads: async () => {}, on() {}, onExit() {}, exited: () => false, close: async () => {},
      navigate: async value => { url = value; },
      evaluate: async script => {
        if (script.startsWith('document.readyState') || script === 'true') return true;
        if (script.includes('#challenge-form')) return false;
        if (settled && script.includes('performance.timeOrigin')) return settled(new URL(url), script);
        if (settled && new URL(url).pathname === '/user/page_direct') {
          assert.ok(script.includes('location.href === "https://www.reader-d.invalid/comic/chapter/boat/0_3.html"'));
          return page(new URL(url));
        }
        assert.ok(script.includes('location.href === ' + JSON.stringify(url)));
        return page(new URL(url));
      },
    };
  };
  return launches;
}

test('综合书库按 ISBN 和语种搜索，拒绝受限、加密或含多本的下载项', async t => {
  const title = '月の舟 1';
  const entry = { identifier: 'moon', title, creator: 'Snow' };
  let metadata = entry, files = [];
  const f = fixture(t, url => {
    if (url.pathname === '/metadata/moon') return { metadata, files };
    const query = url.searchParams.get('q');
    assert.match(query, /isbn:9784101010014/);
    assert.match(query, /language:jpn/);
    return { response: { docs: [entry, { ...entry, identifier: '../foreign' }], numFound: 2 } };
  });
  await f.call('accept');
  const { items } = await f.browse('archive-ja', '9784101010014');
  assert.equal(items.length, 1);
  const download = () => presets.download(items[0].task.id, f.ctx, () => {});
  files = [{ name: 'book_lcp.epub', format: 'EPUB' }];
  await assert.rejects(download(), /NOVEL_EMPTY/);
  files = [{ name: '1.epub', format: 'EPUB' }, { name: '2.epub', format: 'EPUB' }];
  await assert.rejects(download(), /NOVEL_EMPTY/);
  files.pop();
  metadata = { ...entry, 'access-restricted-item': true };
  await assert.rejects(download(), /NOVEL_EMPTY/);
});

test('自动查找排除识别版，优先保留同卷的原生 EPUB，无可用版本时解释原因', async t => {
  const title = '月の舟 第1巻';
  let clean = true;
  const f = fixture(t, url => {
    if (url.hostname !== 'archive.org') throw Error('offline');
    if (url.pathname === '/advancedsearch.php') return { response: {
      docs: (clean ? ['scan', 'clean'] : ['scan']).map(identifier => ({ identifier, title })), numFound: 2 } };
    const id = url.pathname.split('/').pop();
    return { metadata: { identifier: id, title, ocr: 'tesseract' },
      files: [{ name: 'book.epub', format: 'EPUB', source: id === 'scan' ? 'derivative' : 'original' }] };
  });
  await f.call('accept');
  f.ctx.db.prepare("INSERT INTO novels(id,title,languages,local_path,added_at) VALUES('zh',?,'zh','a.epub',1)").run(title);
  const result = await f.find('zh');
  assert.deepEqual(result.items.map(i => i.source), ['Internet Archive']);
  assert.ok(f.requests.every(url => !url.includes('/download/')));
  clean = false;
  assert.deepEqual(await f.find('zh'), { items: [], reason: 'quality' });
});

test('乱码和日文识别警告不能入库或配对，短篇、正常正文保留', async t => {
  const { checkText } = require('../services/novel/source/preset-quality.cjs');
  const check = line => checkText([{ paragraphs: [line, line] }], 'ja');
  check('ほし。');
  check('美しい星が見える。'.repeat(120));
  checkText([{ paragraphs: ['Introduction'.repeat(300), '*** START OF THE PROJECT GUTENBERG EBOOK 星 ***',
    '美しい星が見える。'.repeat(100), '*** END OF THE PROJECT GUTENBERG EBOOK 星 ***', 'License'.repeat(500)] }], 'ja', 'gutenberg');
  assert.throws(() => check('The text on this page is estimated to be only 23.50% accurate'), /NOVEL_TEXT_QUALITY/);
  assert.throws(() => check('あbcde字'.repeat(90)), /NOVEL_TEXT_QUALITY/);
  const f = fixture(t, url => {
    if (url.hostname !== 'zh.wikisource.org') throw Error('offline');
    if (!url.searchParams.has('pageids')) return wiki(url);
    return { query: { pages: { 12: { title: '雪夜', extract: '雪夜\uFFFD\uFFFD'.repeat(200) } } } };
  });
  await f.call('accept');
  f.ctx.db.prepare("INSERT INTO novels(id,title,languages,local_path,added_at) VALUES('ja','雪夜','ja','a.txt',1)").run();
  const [hit] = (await f.find('ja')).items;
  await assert.rejects(presets.download(hit.task.id, f.ctx, () => {}), /NOVEL_TEXT_QUALITY/);
  assert.equal(f.ctx.db.prepare('SELECT COUNT(*) AS n FROM novels').get().n, 1);
  assert.equal(f.ctx.db.prepare('SELECT COUNT(*) AS n FROM novel_edition_pairs').get().n, 0);
  assert.equal((await f.find('ja')).reason, 'quality');
});

test('直链 EPUB 中断后 fast-download 只请求剩余区间，拒绝超限与站外重定向', async t => {
  const { Readable } = require('node:stream');
  const { epub } = require('../services/novel/source/book-archives.cjs');
  const f = fixture(t, () => {});
  const data = Buffer.from('PK\x03\x04abcdefghijk');
  const ranges = [];
  const controller = new AbortController();
  const get = (ctx, report = () => {}) => epub({ id: 'test', redirect: 'cdn.example.org' },
    { file: 'https://example.org/book.epub' }, null, ctx, report);
  f.ctx.web.requestStream = async (url, proxy, { headers }) => {
    ranges.push(headers.Range);
    const start = Number(/^bytes=(\d+)-/.exec(headers.Range)[1]);
    const response = Readable.from(start ? [data.subarray(start)] : [data.subarray(0, 6), data.subarray(6)]);
    return Object.assign(response, { statusCode: 206, headers: { 'content-range': 'bytes ' + start + '-14/15' } });
  };
  await assert.rejects(get({ ...f.ctx, signal: controller.signal }, p => { if (p.received === 6) controller.abort(); }));
  assert.equal(library.shelf(f.ctx.db, f.ctx.root).books.length, 0);
  ranges.length = 0;
  assert.deepEqual(await get(f.ctx), data);
  assert.ok(ranges.length && ranges.every(s => s.startsWith('bytes=6-')), ranges.join(','));
  f.ctx.web.requestStream = async () => Object.assign(Readable.from([]), { statusCode: 206,
    headers: { 'content-range': 'bytes 0-9/999999999' } });
  await assert.rejects(get(f.ctx), /NOVEL_FILE_TOO_LARGE/);
  f.ctx.web.requestStream = async () => Object.assign(Readable.from([]), { statusCode: 302,
    headers: { location: 'https://cdn.example.org.invalid/file' } });
  await assert.rejects(get(f.ctx), /BOOK_SITE_DOWNLOAD_LINK/);
});

test('英文、韩文公开书源：维基文库按书名搜整站，Standard Ebooks 只读公开检索页并用下载页给的令牌取 EPUB', async t => {
  const { Readable } = require('node:stream');
  const { checkText } = require('../services/novel/source/preset-quality.cjs');
  const searches = [];
  const f = fixture(t, url => {
    if (url.hostname.endsWith('.wikisource.org')) {
      searches.push(url.hostname + ' ' + url.searchParams.get('srsearch'));
      return { query: { search: [{ title: 'Rashōmon', pageid: 5 }] } };
    }
    if (url.hostname !== 'standardebooks.org') throw Error('offline');
    if (url.pathname === '/ebooks') return '<ol><li typeof="schema:Book" about="/ebooks/bram-stoker/dracula"><p><a href="/ebooks/bram-stoker/dracula">' +
      '<span property="schema:name">Dracula</span></a></p><p class="author"><a><span property="schema:name">Bram Stoker</span></a></p></li></ol>' +
      '<a href="/ebooks?page=2" rel="next">Next</a>';
    return '<meta http-equiv="refresh" content="0; url=/ebooks/bram-stoker/dracula/downloads/bram-stoker_dracula.epub?download-token=17.ab12" />';
  });
  const sites = (await f.status()).sites.map(site => site.key);
  for (const key of ['gutenberg-en', 'gutenberg-ko', 'wikisource-en', 'wikisource-ko', 'wikisource-zh', 'standardebooks-en']) assert.ok(sites.includes(key), key);
  await f.call('accept');
  await f.browse('wikisource-en', 'Rashomon');
  await f.browse('wikisource-ko', '운수 좋은 날');
  await f.browse('wikisource-zh', '羅生門');
  await f.browse('wikisource-zh');
  assert.deepEqual(searches, ['en.wikisource.org intitle:Rashomon', 'ko.wikisource.org intitle:운수 좋은 날', 'zh.wikisource.org intitle:羅生門',
    'zh.wikisource.org incategory:原文是日語的作品'], '读者输入书名时搜整站，只浏览时才按原作语言分类');
  const found = await f.browse('standardebooks-en', 'dracula');
  assert.deepEqual(found.items.map(item => [item.title, item.author, item.language, item.format]), [['Dracula', 'Bram Stoker', 'en', 'epub']]);
  assert.equal(found.more, true);
  const asked = [];
  f.ctx.web.requestStream = async url => {
    asked.push(url.href);
    return Object.assign(Readable.from([Buffer.from('PK\x03\x04abc')]), { statusCode: 200, headers: { 'content-length': '7' } });
  };
  const { epub } = require('../services/novel/source/book-archives.cjs');
  const get = async url => f.ctx.web.fetcher.get(url, {}).then(({ body }) => body);
  const site = { id: 'standardebooks', api: 'https://standardebooks.org/' };
  await epub(site, { id: 'bram-stoker/dracula' }, get, f.ctx, () => {});
  assert.deepEqual([...new Set(asked)], ['https://standardebooks.org/ebooks/bram-stoker/dracula/downloads/bram-stoker_dracula.epub?download-token=17.ab12']);
  await assert.rejects(epub(site, { id: 'bram-stoker/other' }, get, f.ctx, () => {}), /NOVEL_EMPTY/, '令牌地址必须指向同一本书');
  checkText([{ paragraphs: ['It was the best of times, it was the worst of times.'.repeat(20)] }], 'en');
  checkText([{ paragraphs: ['새침하게 흐린 품이 눈이 올 듯하더니 비가 내린다.'.repeat(20)] }], 'ko');
  assert.throws(() => checkText([{ paragraphs: ['美しい星が見える。'.repeat(80)] }], 'en'), /NOVEL_TEXT_QUALITY/);
});
