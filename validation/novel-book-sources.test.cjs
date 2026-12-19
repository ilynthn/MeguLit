// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const downloads = require('../services/novel/source/downloads.cjs');
const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
const FIX = path.join(__dirname, 'fixtures/novel-web');
const title = '転生したらスライムだった件';
const cn = '关于我转生变成史莱姆这档事';
const subject = { id: 42, type: 1, name: title, name_cn: cn, platform: '小说' };
const row = { title, ncode: 'N6316BN', writer: '伏瀬', general_all_no: 304 };
function setup(t, transport = async () => ({ status: 200, body: '[{"allcount":0}]' }), subjects = [subject]) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'book-sources-'));
  const db = openStore(root);
  t.after(() => { downloads.forget(root); db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  t.mock.method(global, 'fetch', async url => String(url).includes('/search/subjects')
    ? Response.json({ data: subjects }) : new Response(null, { status: 404 }));
  const fetcher = createFetcher({ transport, sleep: async () => {}, china: false });
  const call = (action, request = {}) => dispatch({ action, ...request }, { root, db, web: { fetcher, proxy: '' } });
  const search = (source, query = title) => call('novel_search_all', { source, query });
  async function run(task) {
    const { task: job } = await call('novel_downloads', { operation: 'start', task });
    for (let i = 0; i < 200; i++) {
      const state = (await call('novel_downloads')).tasks.find(item => item.id === job.id);
      if (state.phase === 'failed') assert.fail(state.error);
      if (state.phase === 'done') return state;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('timeout');
  }
  return { root, db, call, search, run };
}

for (const [status, reason] of [[0, 'network'], [403, 'needs_proxy'], [503, 'site_blocked'], [200, 'no_content'], [429, 'site_blocked']]) {
  test('统一搜索说明来源失败原因 ' + status + ' ' + reason, async t => {
    const { search } = setup(t, async () => {
      if (!status) throw Error('network down');
      return { status, body: '[{"allcount":0}]' };
    });
    const result = await search('syosetu');
    assert.equal(result.reason, reason);
    assert.deepEqual(result.items, []);
  });
}

test('标题完全匹配、前缀、仅简介命中依次排列，隐藏 none 和标明可读', async t => {
  const { search } = setup(t, async () => ({ status: 200, body: JSON.stringify([{},
    { ...row, title: '感想', story: title, ncode: 'N0001AA', noveltype: 2, writer: 'none' },
    { ...row, title: title + ' 外伝', ncode: 'N0002AA' }, row]) }));
  const { items } = await search('syosetu');
  assert.deepEqual(items.map(item => item.id), ['n6316bn', 'n0002aa', 'n0001aa']);
  assert.equal(items[2].author, '');
  assert.ok(items.every(item => item.readable && item.relevance > 0));
});

test('中文名先由书目回填日文原名，统一搜索与发现页共用', async t => {
  const words = [];
  const { search, call } = setup(t, async url => {
    /* 搜索词先问维基百科是哪部作品（title-aliases.cjs）；这里维基百科没有，由 Bangumi 书目给原名 */
    if (!url.includes('api.syosetu')) return { status: 404, body: '' };
    const word = new URL(url).searchParams.get('word');
    words.push(word);
    return { status: 200, body: JSON.stringify(word === title ? [{}, row] : [{}]) };
  });
  assert.equal((await search('syosetu', cn)).items[0]?.title, title);
  assert.equal((await call('novel_web_search', { keyword: cn })).items[0]?.title, title);
  assert.deepEqual(words, [title, title]);
});

test('单独搜我的书库时搜索词不发给 Bangumi 查原名', async t => {
  const { search } = setup(t);
  await search('hosted:nas', cn);
  assert.deepEqual(global.fetch.mock.calls.map(call => String(call.arguments[0])), [], '私有书库的搜索完全不联网');
});

test('Bangumi 漫画和小说按平台区分，书目与本地待读均不能直接阅读', async t => {
  const { search, call } = setup(t, undefined, [{ ...subject, platform: '漫画' }, { ...subject, id: 43 }]);
  const { items } = await search('bangumi');
  assert.deepEqual(items.map(item => item.kind), ['comic', 'novel']);
  assert.ok(items.every(item => item.readable === false));
  await call('novel_wish_add', items[0].task);
  const [wish] = (await search('local')).items;
  assert.equal(wish.readable, false);
  assert.equal(wish.kind, 'comic');
});

test('封面 404 回落到书名布面卡', async t => {
  const { call } = setup(t);
  const result = await call('novel_source_cover', { source: 'bangumi', url: 'https://lain.bgm.tv/pic/cover/c/aa/bb/123.jpg', title });
  assert.equal(result.fallback, 'plainCover');
  assert.equal(result.data, '');
});

test('任意分卷不再自动导入整部 677 话网文，手动选网文后书名和来源跟随目录', async t => {
  const webTitle = '本好きの下剋上';
  const toc = fs.readFileSync(path.join(FIX, 'syosetu-toc.html'), 'utf8').replace(/<a [^>]*c-pager__item--last[^>]*>[^<]*<\/a>/, '');
  const { run, call } = setup(t, async url => ({ status: 200, body: url.includes('api.syosetu')
    ? JSON.stringify([{}, { ncode: 'N4830BU', title: webTitle, writer: '香月美夜', general_all_no: 677 }]) : toc }));
  for (const [index, suffix] of [' 第一部「兵士の娘I」', ' (3)'].entries()) {
    const entry = { kind: 'catalog', provider: 'bangumi', id: String(index + 1), title: webTitle + suffix, author: '香月美夜' };
    const done = await run(entry);
    assert.equal(done.wish, true);
    const candidate = (await call('novel_text_find', entry)).items[0];
    assert.equal(candidate.requiresConfirmation, true);
    assert.equal(candidate.sure, false);
    assert.equal(candidate.episodes, 677);
  }
  const web = await run({ kind: 'syosetu', id: 'n4830bu', display: { title: '誤題 (1)', source: 'bangumi', edition: 'catalog' } });
  const book = (await call('novel_shelf')).books.find(item => item.id === web.bookId);
  assert.equal(web.title, book.title);
  assert.match(web.title, /本好きの下剋上/);
  assert.equal(web.source, 'syosetu');
  assert.equal(web.edition, 'web');
});

function tarReport(file) {
  const { spawnSync } = require('node:child_process');
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  const runTar = (args, env) => { const out = spawnSync(fs.existsSync(tar) ? tar : 'tar', args, { windowsHide: true, encoding: 'utf8', env: { ...process.env, ...env } });
    return `exit ${out.status} ${String(out.stderr || out.stdout || out.error || '').trim().slice(-200)}`; };
  const ascii = path.join(path.dirname(file), 'ascii' + path.extname(file));
  fs.copyFileSync(file, ascii);
  return [runTar(['--version']).replace(/^exit 0 /, ''), 'C locale: ' + runTar(['-tvf', file], { LC_ALL: 'C' }),
    'default locale: ' + runTar(['-tvf', file], {}), 'ASCII name, C locale: ' + runTar(['-tvf', ascii], { LC_ALL: 'C' })].join(' | ');
}

for (const ext of ['rar', 'cbr', '7z']) test(ext + ' 扫描、导入、按自然顺序翻页，删除原包后仍可读', async t => {
  const { root, call } = setup(t);
  /* 文件名有系统代码页以外的字（韩文、♡）：系统 tar 只收 ANSI 参数，以前收到的是「?」 */
  const file = path.join(root, '本한♡.' + ext);
  fs.copyFileSync(path.join(FIX, ext === '7z' ? 'pages.7z' : 'pages.rar'), file);
  assert.equal((await call('novel_scan', { paths: [file] })).files[0].kind, 'comic');
  const result = await call('novel_import', { paths: [file] });
  /* 失败时带上系统 tar 的版本和原始报错：压缩包走系统 libarchive，各版 Windows 自带的能力不同 */
  assert.deepEqual(result.failed, [], result.failed.length ? tarReport(file) : '');
  const id = result.imported[0].id;
  fs.unlinkSync(file);
  for (const [page, n] of [[1, 2], [2, 10]]) {
    const image = await call('novel_picture_page', { id, page });
    assert.equal(Buffer.from(image.data, 'base64').at(-1), n);
  }
});

test('扫描文件夹时跳过点开头的隐藏文件和解压临时链接', async t => {
  const { root, call } = setup(t);
  const folder = path.join(root, 'books');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, '本.txt'), '本文');
  fs.copyFileSync(path.join(FIX, 'pages.rar'), path.join(folder, '.megulit-tar-0123456789abcdef.rar'));
  fs.writeFileSync(path.join(folder, '.hidden.txt'), '隠し');
  assert.deepEqual((await call('novel_scan', { paths: [folder] })).files.map(file => path.basename(file.path)), ['本.txt']);
});

test('损坏压缩包的导入失败项说明原因', async t => {
  const { call, root } = setup(t);
  const file = path.join(root, 'bad.cbz');
  fs.writeFileSync(file, 'broken');
  const result = await call('novel_import', { paths: [file] });
  assert.equal(result.failed[0].reason, 'corrupt');
});

test('下载队列保留网络失败原因', async t => {
  const { call } = setup(t, async () => { throw Error('offline'); });
  await call('novel_downloads', { operation: 'start', task: { kind: 'syosetu', id: 'n4830bu' } });
  for (let i = 0; i < 200; i++) {
    const [task] = (await call('novel_downloads')).tasks;
    if (task.phase === 'failed') return assert.equal(task.reason, 'network');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail('timeout');
});

test('日、周、月榜用官方积分顺序，保留原站名次', async t => {
  const orders = [];
  const { call } = setup(t, async url => {
    const params = new URL(url).searchParams;
    orders.push(params.get('order'));
    return { status: 200, body: JSON.stringify([{}, { ...row, title: 'Z' }, { ...row, ncode: 'N1111AA', title: 'A' }]) };
  });
  for (const ranking of ['day', 'week', 'month']) {
    const result = await call('novel_search_all', { source: 'syosetu', ranking });
    assert.deepEqual(result.items.map(item => item.title), ['Z', 'A']);
  }
  assert.deepEqual(orders, ['dailypoint', 'weeklypoint', 'monthlypoint']);
});

function replay(t) {
  return setup(t, async (url, { encoding }) => {
    const target = new URL(url);
    let file;
    if (target.hostname === 'shonenjumpplus.com') file = 'jump-plus.xml';
    if (target.hostname === 'www.aozora.gr.jp') file = target.pathname.startsWith('/index_pages/') ? 'aozora-index.zip' : 'aozora-text.zip';
    if (!file) return { status: 503 };
    return { status: 200, body: fs.readFileSync(path.join(FIX, file), encoding || 'utf8') };
  }, [{ ...subject, name: '星の本', platform: '漫画' }]);
}

test('青空文庫目录和正文回放，排除受保护作品及站外下载，导入真实章节', async t => {
  const { run, search, call } = replay(t);
  const { items } = await search('aozora', '星の本');
  assert.deepEqual(items.map(item => item.id), ['000001']);
  assert.equal(items[0].detail, '春,夏');
  const job = await run(items[0].task);
  assert.equal(job.title, '星の本');
  assert.equal(job.author, '空明');
  assert.match(JSON.stringify(await call('novel_chapter', { id: job.bookId, index: 0, idx: 0 })), /こんにちは/);
});

test('少年ジャンプ＋只返回免费期内的原站章节，合搜区分书目、原站阅读、直接导入及单站失败', async t => {
  const { search, call } = replay(t);
  const list = (await call('novel_search_sources')).sources;
  assert.ok(list.some(item => item.id === 'jump-plus' && item.kind === 'comic'));
  const result = await search('all', '星の本');
  const manga = result.items.filter(item => item.source === 'jump-plus');
  assert.deepEqual(manga.map(item => item.url), ['https://shonenjumpplus.com/episode/1']);
  assert.equal(manga[0].kind, 'comic');
  assert.equal(manga[0].access, 'external');
  assert.equal(manga[0].task, undefined);
  assert.equal(result.items[0].source, 'aozora');
  assert.equal(result.items.find(i => i.source === 'bangumi').reason, 'no_content');
  assert.equal(result.failures[0].reason, 'site_blocked');
  await assert.rejects(call('novel_web_open', { url: 'https://shonenjumpplus.com/episode/1?redirect=bad' }), /URL_NOT_ALLOWED/);
});

test('磁盘写满与未知错误分开，日志只保留原始错误标识', () => {
  const { reasonOf } = require('../services/novel/source/failure.cjs');
  const lines = [];
  const runtime = { log: line => lines.push(line) };
  assert.equal(reasonOf({ code: 'ENOSPC' }, runtime), 'disk_full');
  assert.equal(reasonOf({ code: 'EXAMPLE_ERROR', message: 'https://example.invalid/?q=private' }, runtime), 'unknown');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /EXAMPLE_ERROR/);
  assert.doesNotMatch(lines[0], /private/);
});

test('Bangumi 大图超过 600 KiB 时改用同一封面的小图', async () => {
  const { fetchCover } = require('../services/novel/online.cjs');
  const small = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(530, 1)]);
  const fetcher = async url => new Response(url.includes('/cover/c/') ? small : Buffer.alloc(712490), {
    headers: { 'Content-Type': 'image/png', 'Content-Length': String(url.includes('/cover/c/') ? small.length : 712490) },
  });
  assert.deepEqual(await fetchCover({ fetcher }, 'https://lain.bgm.tv/pic/cover/l/ab/cd/123.jpg'), small);
});

test('直接加书失败可获取原因，旧入口仍能捕获原异常', async t => {
  const { call } = setup(t, async () => ({ status: 403, body: '' }));
  const data = await call('novel_web_shelf', { id: 'n6316bn', withReason: true });
  assert.deepEqual(data, { error: 'WEBNOVEL_UNREACHABLE', reason: 'needs_proxy' });
  await assert.rejects(call('novel_web_shelf', { id: 'n6316bn' }), /WEBNOVEL_UNREACHABLE/);
});

test('重复点旧版误配到网文的分卷不会复用旧任务，也不移除原网文', async t => {
  const { call, root, run, db } = setup(t);
  const entry = { kind: 'catalog', provider: 'bangumi', id: '21', title: '星の本 (1)' };
  const bookId = require('../services/novel/library.cjs').addRemote(db, {
    source: 'syosetu', id: 'n0001ab', title: '星の本', language: 'ja', chapters: [{ title: '第一話' }],
  });
  const id = require('node:crypto').createHash('sha1').update(['catalog', 'bangumi', '21'].join('\0')).digest('hex').slice(0, 16);
  fs.writeFileSync(path.join(root, 'data', 'novel-download-queue.json'), JSON.stringify({ tasks: [
    { id, request: entry, phase: 'done', bookId, matched: { source: 'syosetu' } },
  ] }));
  const task = await run(entry);
  assert.equal(task.wish, true);
  assert.notEqual(task.bookId, bookId);
  assert.ok((await call('novel_shelf')).books.some(book => book.id === bookId));
});
