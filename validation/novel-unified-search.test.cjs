// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 店主：「最好直接在书架上面加个搜索……本地的和联网的和自己设置的网站或者服务器的……同样的结果但是不同来源可以一起出来……
   本地的话选中就直接打开 联网的点击之后就自动开始配对或者下载……再给一个下载查看器 就像chrome那样 因为可以并行同时下多个资源」。
   这里走文库服务的真实动作（书源页面用 fixtures/novel-web/ 录下来的，不连网）：
   - 本地和成为小说家吧的同一部作品给出同一个 workKey，页面按它分到一组
   - 点联网的书进下载队列，做完出现在书架；同时跑的任务数受并发数限制，排队的能取消、重试
   - 应用重启（队列从文件恢复）后没做完的任务接着做 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../services/store.cjs');
const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const downloads = require('../services/novel/source/downloads.cjs');
const { workKey, volumeKey } = require('../services/novel/search-all.cjs');

const FIX = path.join(__dirname, 'fixtures', 'novel-web');
const read = name => fs.readFileSync(path.join(FIX, name), 'utf8');
const listed = JSON.parse(read('syosetu-api-search.json'));
listed.splice(1, 0, { ncode: 'N4830BU', title: '本好きの下剋上　～司書になるためには手段を選んでいられません～', writer: '香月　美夜',
  story: '本がなければ作ればいい。', general_all_no: 677, end: 0, noveltype: 1 });
const toc = read('syosetu-toc.html').replace(/<a [^>]*c-pager__item--last[^>]*>[^<]*<\/a>/, '');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-unified-search-'));
  const db = openStore(root);
  const gates = [];
  let hold = false;
  t.after(() => { downloads.forget(root); db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const transport = async url => {
    if (url.startsWith('https://api.syosetu.com/')) return { status: 200, body: JSON.stringify(listed) };
    if (hold) await new Promise(resolve => gates.push(resolve));
    return /^https:\/\/ncode\.syosetu\.com\/n[0-9a-z]+\/$/.test(url) ? { status: 200, body: toc } : { status: 404, body: 'not found' };
  };
  const fetcher = createFetcher({ transport, sleep: async () => {} });
  const ctx = { db, root, runtime: null, web: { fetcher, proxy: '' } };
  return {
    root, ctx, gates, holdTocs: value => { hold = value; },
    call: (action, request = {}) => dispatch({ action, ...request }, ctx),
  };
}
const settle = async (call, until) => {
  for (let i = 0; i < 200; i++) {
    const state = await call('novel_downloads');
    if (until(state)) return state;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw Error('download queue did not settle');
};

test('同一部作品：卷号副题不同的书名、本地书和联网书得到同一个 workKey', async t => {
  assert.equal(workKey('本好きの下剋上 第一部「兵士の娘I」'), workKey('本好きの下剋上　～司書になるためには手段を選んでいられません～'));
  assert.notEqual(workKey('本好きの下剋上'), workKey('ソードアート・オンライン'));

  const { call } = fixture(t);
  const web = await call('novel_search_all', { source: 'syosetu', query: '本好きの下剋上' });
  const online = web.items.find(item => item.id === 'n4830bu');
  assert.equal(online.group, 'online');
  assert.deepEqual(online.task, { kind: 'syosetu', id: 'n4830bu' });
  assert.equal((await call('novel_search_all', { source: 'local', query: '本好き' })).items.length, 0);

  await call('novel_downloads', { operation: 'start', task: { ...online.task, display: { title: online.title } } });
  await settle(call, state => state.tasks[0].phase === 'done');
  const local = await call('novel_search_all', { source: 'local', query: '本好き' });
  assert.equal(local.items.length, 1, '导入后本地也搜得到');
  assert.equal(local.items[0].workKey, online.workKey, '本地和联网的同一部作品分在一组');
  const again = await call('novel_search_all', { source: 'syosetu', query: '本好きの下剋上' });
  assert.equal(again.items.find(item => item.id === 'n4830bu').shelfId, local.items[0].id, '已在书架的联网结果标出书号');
  const { sources } = await call('novel_search_sources');
  assert.deepEqual(sources.slice(0, 3).map(source => [source.id, source.group]), [['local', 'local'], ['syosetu', 'online'], ['bangumi', 'online']]);
});

/* 2026-12-06 评审：「本好きの下剋上 第一部「兵士の娘I」」那一组里混进了图书目录的「第二部「神殿の巫女見習いI」」。
   同一部作品的不同部 / 卷不是同一本：只有同一卷的不同来源才放一起 */
test('同一部作品的不同部、卷分开：卷号写法不同的同一卷算一本，整部的网文单独一档', () => {
  const key = title => [workKey(title), volumeKey(title)];
  assert.deepEqual(key('本好きの下剋上 第一部「兵士の娘I」'), key('本好きの下剋上 第一部 1'), '同一卷：副题里的 I 和单独的 1');
  assert.notDeepEqual(key('本好きの下剋上 第一部「兵士の娘I」'), key('本好きの下剋上 第二部「神殿の巫女見習いI」'), '第二部不是第一部');
  assert.notDeepEqual(key('本好きの下剋上 第三部「領主の養女I」'), key('本好きの下剋上 第三部「領主の養女V」'));
  assert.equal(volumeKey('本好きの下剋上　～司書になるためには手段を選んでいられません～'), '', '～…～ 是作品副标语，不是卷');
  assert.deepEqual([volumeKey('ソードアート・オンライン 3巻'), volumeKey('ソードアート・オンライン(3)'), volumeKey('魔女の旅々 第十二巻')], ['v3', 'v3', 'v12']);
  assert.equal(volumeKey('涼宮ハルヒの憂鬱'), '');
});

test('下载队列：点了就出现在下载列表和书架占位，并发数之外的排队，排队的能取消再重试', async t => {
  const { call, gates, holdTocs } = fixture(t);
  holdTocs(true);
  await call('novel_downloads', { operation: 'settings', concurrency: 2 });
  const ids = ['n4830bu', 'n9669bk', 'n6316bn'];
  for (const id of ids) await call('novel_downloads', { operation: 'start', task: { kind: 'syosetu', id, display: { title: id } } });
  let state = await settle(call, value => value.tasks.filter(task => task.phase === 'importing').length === 2);
  assert.equal(state.active, 3);
  const waiting = state.tasks.find(task => task.phase === 'queued');
  assert.ok(waiting, '超出并发数的任务排队');
  assert.equal(waiting.pausable, true);
  assert.equal((await call('novel_shelf')).downloads.length, 3, '书架拿到进行中的任务，画占位封面');

  state = await call('novel_downloads', { operation: 'cancel', id: waiting.id });
  assert.equal(state.tasks.find(task => task.id === waiting.id).phase, 'canceled');
  state = await call('novel_downloads', { operation: 'retry', id: waiting.id });
  assert.equal(state.tasks.find(task => task.id === waiting.id).phase, 'queued');

  holdTocs(false);
  while (gates.length) gates.shift()();
  state = await settle(call, value => value.tasks.every(task => task.phase === 'done'));
  const shelf = await call('novel_shelf');
  assert.deepEqual(new Set(state.tasks.map(task => task.bookId)), new Set(shelf.books.map(book => book.id)), '做完的书都在书架上');
  assert.equal(shelf.downloads.length, 0);
});

test('应用重启：没做完的任务从文件恢复后接着做；书库链接过期的说明原因', async t => {
  const { call, root, gates, holdTocs } = fixture(t);
  holdTocs(true);
  await call('novel_downloads', { operation: 'start', task: { kind: 'syosetu', id: 'n4830bu', display: { title: '本好きの下剋上' } } });
  await settle(call, value => value.tasks[0].phase === 'importing');
  const file = path.join(root, 'data', 'novel-download-queue.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  saved.tasks.push({ ...saved.tasks[0], id: 'hostedtask', request: { kind: 'hosted', libraryId: 'x', ref: 'y' }, phase: 'downloading' });
  fs.writeFileSync(file, JSON.stringify(saved));
  downloads.forget(root);
  holdTocs(false);
  while (gates.length) gates.shift()();

  const state = await settle(call, value => value.tasks.find(task => task.request.kind === 'syosetu')?.phase === 'done');
  assert.equal(state.tasks.find(task => task.request.kind === 'syosetu').restored, true);
  const expired = state.tasks.find(task => task.id === 'hostedtask');
  assert.deepEqual([expired.phase, expired.error], ['failed', 'NOVEL_DOWNLOAD_EXPIRED']);
});

/* 自定义网站要浏览器会话：没建立会话时不为搜索拉起浏览器，告诉页面「登录后可搜索」 */
test('自定义网站：列进搜索来源；会话没建立时不打开浏览器，返回要登录', async t => {
  const { call, root } = fixture(t);
  const file = path.join(root, 'data', 'config', 'novel-websites.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify([{ id: 'a1b2c3d4e5f60718', name: '我的书站', url: 'https://books.example', mode: 'system' }]));
  const { sources } = await call('novel_search_sources');
  assert.deepEqual(sources.find(source => source.id === 'website:a1b2c3d4e5f60718'), { id: 'website:a1b2c3d4e5f60718', group: 'custom', name: '我的书站' });
  const result = await call('novel_search_all', { source: 'website:a1b2c3d4e5f60718', query: '本好き' });
  assert.deepEqual([result.items, result.error], [[], 'NOVEL_WEBSITE_LOGIN']);
});

/* ---------- #1905 评审（Codex）修复的回归 ---------- */
const { createHash } = require('node:crypto');
const hosted = require('../services/novel/hosted/index.cjs');
const websites = require('../services/novel/source/websites.cjs');
const online = require('../services/novel/online.cjs');
const discoverImport = require('../services/novel/discover-import.cjs');
const stub = (t, target, name, value) => { const original = target[name]; target[name] = value; t.after(() => { target[name] = original; }); };

test('评审①⑦ 页面：网站结果按 siteId + bookId 认任务；一次列表请求失败后轮询照样继续', async t => {
  const { sameTask, createDownloadStore } = await import('../web/novel-downloads.js');
  const task = { request: { kind: 'website', siteId: 's1', bookId: 'b1' } };
  assert.equal(sameTask(task, { kind: 'website', siteId: 's1', bookId: 'b1' }), true);
  assert.equal(sameTask(task, { kind: 'website', siteId: 's1', bookId: 'b2' }), false, '同一网站的另一本');
  assert.equal(sameTask(task, { kind: 'website', siteId: 's2', bookId: 'b1' }), false, '另一个网站');

  const active = { tasks: [{ id: 'x', phase: 'downloading', request: { kind: 'syosetu', id: 'n1' } }], concurrency: 3, active: 1 };
  let calls = 0;
  const api = async () => {
    calls++;
    if (calls === 2) throw Error('NETWORK');
    return calls >= 3 ? { tasks: [{ ...active.tasks[0], phase: 'done', bookId: 'b' }], concurrency: 3, active: 0 } : active;
  };
  const store = createDownloadStore(api);
  const finished = [];
  const stop = store.subscribe((state, done) => finished.push(...done));
  t.after(stop);
  for (let i = 0; i < 40 && !finished.length; i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.ok(calls >= 3, '失败之后又发了下一次');
  assert.deepEqual(finished.map(item => item.id), ['x'], '服务端做完后页面收到完成');
});

test('评审②⑤ 私有书库的书不送去公开书目补全；只有书目的书不拿书库里别的卷顶替，对不上就作为待读书', async t => {
  const { call } = fixture(t);
  const scheduled = [];
  const downloadsAsked = [];
  stub(t, online, 'schedule', (root, runtime, ids) => scheduled.push(...ids));
  stub(t, hosted, 'dispatch', async request => {
    downloadsAsked.push(request.ref);
    return { id: 'novel-' + createHash('sha1').update(request.ref).digest('hex').slice(0, 16) };
  });
  stub(t, discoverImport, 'findText', async () => ({ failures: [],
    items: [{ source: 'hosted', libraryId: 'lib', library: '家里的 NAS', ref: 'saga-1', title: 'Sample Saga 1', author: 'A', score: 0.95 }] }));
  const run = async task => {
    const { task: started } = await call('novel_downloads', { operation: 'start', task });
    return (await settle(call, state => ['done', 'failed'].includes(state.tasks.find(item => item.id === started.id).phase))).tasks.find(item => item.id === started.id);
  };

  const wrongVolume = await run({ kind: 'catalog', provider: 'bangumi', id: '2', title: 'Sample Saga 2', author: 'A' });
  assert.deepEqual([wrongVolume.phase, wrongVolume.wish, downloadsAsked], ['done', true, []], '要第 2 卷、书库只有第 1 卷：不下载第 1 卷，作为待读书');

  const sameVolume = await run({ kind: 'catalog', provider: 'bangumi', id: '1', title: 'Sample Saga 1', author: 'A' });
  assert.deepEqual([sameVolume.phase, sameVolume.wish, downloadsAsked], ['done', false, ['saga-1']], '同一卷：从书库下载');
  const direct = await run({ kind: 'hosted', libraryId: 'lib', ref: 'other' });
  assert.equal(direct.phase, 'done');
  assert.ok(!scheduled.includes(sameVolume.bookId) && !scheduled.includes(direct.bookId), '书库下载来的书不排公开书目查询');
  const web = await run({ kind: 'syosetu', id: 'n4830bu' });
  assert.ok(scheduled.includes(web.bookId), '公开来源的书照常补全');
});

test('评审③ 同一个自定义网站的两本：一次只下一本，各自认自己的完成', async t => {
  const { call } = fixture(t);
  let last = null;
  const started = [];
  stub(t, websites, 'dispatch', async request => {
    if (request.operation === 'status') return { downloading: false, importing: false, failed: 0, last };
    if (request.operation === 'download') { started.push(request.bookId); return { downloading: true }; }
    throw Error('unexpected ' + request.operation);
  });
  for (const bookId of ['b1', 'b2']) await call('novel_downloads', { operation: 'start', task: { kind: 'website', siteId: 's1', bookId, display: { title: bookId } } });
  let state = await settle(call, value => started.length === 1 && value.tasks.some(task => task.phase === 'downloading'));
  assert.deepEqual(state.tasks.map(task => [task.request.bookId, task.phase]).sort(), [['b1', 'downloading'], ['b2', 'queued']], '第二本排队，不和第一本一起等同一个完成');
  last = { at: 1, bookId: 'novel-0000000000000001' };
  for (let i = 0; i < 80 && started.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 50));
  last = { at: 2, bookId: 'novel-0000000000000002' };
  for (let i = 0; i < 80; i++) {
    state = await call('novel_downloads');
    if (state.tasks.every(task => task.phase === 'done')) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.deepEqual(state.tasks.map(task => [task.request.bookId, task.bookId]).sort(), [['b1', 'novel-0000000000000001'], ['b2', 'novel-0000000000000002']]);
});

test('评审④ 读成为小说家吧目录时取消：书不再进书架，并发名额马上让出', async t => {
  const { call, gates, holdTocs } = fixture(t);
  holdTocs(true);
  await call('novel_downloads', { operation: 'settings', concurrency: 1 });
  const { task } = await call('novel_downloads', { operation: 'start', task: { kind: 'syosetu', id: 'n4830bu' } });
  await call('novel_downloads', { operation: 'start', task: { kind: 'syosetu', id: 'n9669bk' } });
  await settle(call, state => state.tasks.find(item => item.id === task.id).phase === 'importing' && gates.length > 0);
  const after = await call('novel_downloads', { operation: 'cancel', id: task.id });
  assert.notEqual(after.tasks.find(item => item.id !== task.id).phase, 'queued', '取消后排队的下一本马上开始');
  holdTocs(false);
  while (gates.length) gates.shift()();
  await settle(call, state => state.tasks.find(item => item.id !== task.id).phase === 'done');
  const shelf = await call('novel_shelf');
  assert.deepEqual(shelf.books.map(book => book.remoteId || book.title).length, 1, '只有没取消的那本进了书架');
  assert.equal((await call('novel_downloads')).tasks.find(item => item.id === task.id).phase, 'canceled');
});

test('评审⑥ 下载来的文件被删了：做完的任务不再算数，可以重新下', async t => {
  const { call, root } = fixture(t);
  const file = path.join(root, 'book.txt');
  fs.writeFileSync(file, '第一章\n猫がいます。\n');
  const imported = await call('novel_import', { paths: [file] });
  const bookId = (imported.imported || imported.books || [])[0]?.id;
  assert.ok(bookId);
  const id = createHash('sha1').update('syosetu\0n1').digest('hex').slice(0, 16);
  const queueFile = path.join(root, 'data', 'novel-download-queue.json');
  fs.writeFileSync(queueFile, JSON.stringify({ concurrency: 3, tasks: [{ id, request: { kind: 'syosetu', id: 'n1' }, phase: 'done', bookId, createdAt: 1, finishedAt: 1 }] }));
  downloads.forget(root);
  assert.equal((await call('novel_downloads', { operation: 'start', task: { kind: 'syosetu', id: 'n1' } })).task.phase, 'done', '文件还在：直接用');
  const db = openStore(root);
  const localPath = db.prepare('SELECT local_path FROM novels WHERE id=?').get(bookId).local_path;
  db.close();
  fs.rmSync(localPath);
  assert.notEqual((await call('novel_downloads', { operation: 'start', task: { kind: 'syosetu', id: 'n1' } })).task.phase, 'done', '文件没了：重新排队');
});
