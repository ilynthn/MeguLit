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
