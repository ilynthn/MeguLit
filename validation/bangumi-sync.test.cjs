// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Bangumi 收藏同步（services/bangumi-sync）。全部对着本机的假服务器跑。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const bangumi = require('../core/bangumi.cjs');
const { BangumiSync } = require('../services/bangumi-sync/index.cjs');
const { BangumiApi } = require('../services/bangumi-sync/api.cjs');
const { GameReviews } = require('../services/game-reviews.cjs');
const library = require('../services/novel/library.cjs');
const { setStatus } = require('../services/library-item-actions.cjs');
const { openStore } = require('../services/store.cjs');
const { startBangumi } = require('./helpers/bangumi-server.cjs');

const vault = (action, value) => action === 'seal' ? 'sealed:' + Buffer.from(value).toString('hex') : Buffer.from(value.slice(7), 'hex').toString();

async function setup(t, options = {}) {
  bangumi._reset();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-bangumi-sync-'));
  const server = await startBangumi(options.server);
  const events = [];
  const reviews = new GameReviews(root, server.fetcher);
  const runtime = { reviews: () => reviews, metadata: () => ({ enqueue() {}, saveCover: () => '' }), emit: name => events.push(name) };
  const make = () => new BangumiSync(root, { runtime, vault, fetcher: server.fetcher, gap: 0, poke: 5 });
  const kit = { root, ...server, runtime, reviews, events, make, sync: make() };
  t.after(async () => { await kit.sync.stop(); await server.stop(); fs.rmSync(root, { recursive: true, force: true }); });
  kit.db = work => { const db = openStore(root); try { return work(db); } finally { db.close(); } };
  kit.game = (id, title, { entry, vndb } = {}) => {
    kit.db(db => db.prepare('INSERT INTO games(id,title,executable,source,original) VALUES (?,?,?,?,?)')
      .run(id, title, path.join(root, id, id + '.exe'), 'manual', JSON.stringify(vndb ? { vndbManual: vndb } : {})));
    if (entry) reviews.chooseBangumi(id, { id: entry, title });
  };
  kit.book = (n, title, { entry, chapters = 1, manual = false, online = title, platform = '小说' } = {}) => {
    const id = 'novel-' + String(n).padStart(16, '0');
    kit.db(db => {
      db.prepare("INSERT INTO novels (id,source,title,languages,chapter_count,status,added_at,original) VALUES (?,'local',?,'ja',?,'active',1,'{}')").run(id, title, chapters);
      if (entry) library.setOnlineInfo(db, root, id, { subjectId: entry, title: online, platform, manual, fetchedAt: 1 }, null);
    });
    return 'book:' + id;
  };
  kit.mark = (item, status) => { kit.db(db => setStatus(db, { items: [item], status })); };
  kit.status = item => kit.db(db => db.prepare('SELECT status FROM library_item_statuses WHERE item_id=?').get(item)?.status || null);
  kit.connect = async () => { await kit.sync.connect(server.state.token); await kit.sync.idle(); };
  kit.go = async (action, request = {}) => { await kit.sync.handle({ action: 'bangumi_' + action, ...request }); await kit.sync.idle(); };
  kit.later = () => new Promise(resolve => setTimeout(resolve, 5));
  return kit;
}
/* 已经确认过一次、两边一致的起点 */
async function synced(t, { local = 'playing', remote = 3, ...rest } = {}) {
  const kit = await setup(t, rest);
  kit.subject({ id: 10, name: '月の図書室', name_cn: '月之图书室' });
  if (remote) kit.collect(10, { type: remote, comment: '自己写的短评', tags: ['百合', '神作'] });
  kit.game('g1', '月の図書室');
  await kit.connect();
  if (local) kit.mark('game:g1', local);
  await kit.go('apply', { side: 'bangumi' });
  assert.equal(kit.sync.status().error, '');
  await kit.later();
  return kit;
}

test('令牌加密存在本机，只发给 api.bgm.tv；设置、状态和诊断包里都没有令牌和邮箱', async t => {
  const kit = await setup(t);
  await kit.connect();
  const { token, user } = kit.state;
  const status = kit.sync.handle({ action: 'bangumi_status' });
  assert.equal(status.connected, true);
  assert.equal(status.name, user.nickname);
  assert.ok(kit.state.requests.every(request => request.headers['user-agent'] === 'ilynthn/MeguLit (https://github.com/ilynthn/MeguLit)'));
  const folder = path.join(kit.root, 'data', 'config', 'bangumi');
  assert.ok(fs.readFileSync(path.join(folder, 'secrets.dpapi'), 'utf8').startsWith('sealed:'));
  for (const file of fs.readdirSync(folder)) assert.ok(!fs.readFileSync(path.join(folder, file), 'utf8').includes(token), file);
  assert.ok(!fs.readFileSync(path.join(folder, 'sync.json'), 'utf8').includes(user.email));
  assert.ok(!JSON.stringify(status).includes(token));
  /* 重开后还认得，断开后令牌文件不留 */
  const again = kit.make();
  assert.equal(again.token(), token);
  await kit.go('disconnect');
  assert.equal(fs.existsSync(path.join(folder, 'secrets.dpapi')), false);
  assert.deepEqual(kit.sync.status(), { connected: false });
});

test('填错的令牌不保存；用着的令牌过期后停下来，换一个新的接着用原来的对照记录', async t => {
  const kit = await synced(t);
  await assert.rejects(kit.sync.connect('wrong-token-0123456789'), /BANGUMI_TOKEN_INVALID/);
  await assert.rejects(kit.sync.connect('短'), /BANGUMI_TOKEN_INVALID/);
  assert.equal(kit.sync.token(), kit.state.token);
  kit.state.token = 'renewed-token-0123456789';
  await kit.go('sync');
  assert.equal(kit.sync.status().expired, true);
  assert.equal(kit.sync.status().error, 'BANGUMI_TOKEN_EXPIRED');
  assert.throws(() => kit.sync.handle({ action: 'bangumi_sync' }), /BANGUMI_TOKEN_EXPIRED/);
  await kit.connect();
  assert.equal(kit.sync.status().expired, false);
  assert.equal(kit.sync.status().previewed, true);
});

test('没连接时什么都不联网，也不建表', async t => {
  const kit = await setup(t);
  kit.game('g1', 'x');
  kit.sync.start(); kit.sync.poke();
  await kit.later();
  assert.deepEqual(kit.sync.handle({ action: 'bangumi_entry', item: 'game:g1' }), { connected: false });
  assert.throws(() => kit.sync.handle({ action: 'bangumi_sync' }), /BANGUMI_NOT_CONNECTED/);
  assert.equal(kit.state.requests.length, 0);
  assert.equal(kit.db(db => db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name LIKE 'bangumi_%' OR name IN ('library_ratings','library_status_times')").get().n), 0);
});

test('第一次只列出不一样的，两边都不动；不选就确认也一样不动', async t => {
  const kit = await setup(t);
  kit.subject({ id: 10, name: 'あ物語' }); kit.collect(10, { type: 2, rate: 8 });
  kit.subject({ id: 11, name: 'い物語' });
  kit.subject({ id: 12, name: 'う物語' }); kit.collect(12, { type: 1 });
  kit.subject({ id: 13, name: 'え物語' }); kit.collect(13, { type: 4 });
  for (const [id, title, entry] of [['g1', 'あ物語', 10], ['g2', 'い物語', 11], ['g3', 'う物語', 12]]) kit.game(id, title, { entry });
  kit.mark('game:g1', 'playing'); kit.mark('game:g2', 'finished');
  await kit.connect();
  const { different, missing } = kit.sync.handle({ action: 'bangumi_lists' });
  assert.deepEqual(different.map(row => [row.id, row.fields]).sort((a, b) => a[0] - b[0]), [
    [10, [{ field: 'status', megulit: 'playing', bangumi: 'finished' }, { field: 'rate', megulit: null, bangumi: 8 }]],
    [11, [{ field: 'status', megulit: 'finished', bangumi: null }]],
    [12, [{ field: 'status', megulit: null, bangumi: 'unplayed' }]]]);
  assert.equal(missing, 1);
  await kit.go('apply');
  await kit.go('sync');
  assert.deepEqual(kit.state.writes, []);
  assert.deepEqual(['game:g1', 'game:g2', 'game:g3'].map(kit.status), ['playing', 'finished', null]);
  assert.equal(kit.sync.handle({ action: 'bangumi_lists' }).different.length, 3, '之后还能再选');
});

for (const [side, expected] of [
  ['bangumi', { local: ['finished', 'finished', 'unplayed'], writes: [] }],
  ['megulit', { local: ['playing', 'finished', null], writes: [[10, { type: 3 }], [11, { type: 2 }]] }]]) {
  test('第一次选「以 ' + side + ' 为准」：只改另一边，空着的不盖掉有值的', async t => {
    const kit = await setup(t);
    kit.subject({ id: 10, name: 'あ物語' }); kit.collect(10, { type: 2, rate: 8 });
    kit.subject({ id: 11, name: 'い物語' }); kit.subject({ id: 12, name: 'う物語' }); kit.collect(12, { type: 1 });
    for (const [id, title, entry] of [['g1', 'あ物語', 10], ['g2', 'い物語', 11], ['g3', 'う物語', 12]]) kit.game(id, title, { entry });
    kit.mark('game:g1', 'playing'); kit.mark('game:g2', 'finished');
    await kit.connect();
    await kit.go('apply', { side });
    assert.deepEqual(['game:g1', 'game:g2', 'game:g3'].map(kit.status), expected.local);
    assert.deepEqual(kit.state.writes.map(write => [write.id, { type: write.body.type }]).sort((a, b) => a[0] - b[0]), expected.writes);
    assert.equal(kit.state.collections.get(10).rate, 8);
  });
}

test('逐条选：选了的按选的来，没选的不动', async t => {
  const kit = await setup(t);
  for (const id of [10, 11, 12]) { kit.subject({ id, name: '物語' + id }); kit.collect(id, { type: 2 }); kit.game('g' + id, '物語' + id, { entry: id }); kit.mark('game:g' + id, 'playing'); }
  await kit.connect();
  await kit.go('apply', { picks: { 10: 'bangumi', 11: 'megulit' } });
  assert.deepEqual([10, 11, 12].map(id => kit.status('game:g' + id)), ['finished', 'playing', 'playing']);
  assert.deepEqual([10, 11, 12].map(id => kit.state.collections.get(id).type), [2, 3, 2]);
});

test('选的那一边空着：另一边照旧留着，不再反复问；之后谁改了还是跟谁走', async t => {
  const kit = await setup(t);
  kit.subject({ id: 10, name: '物語' }); kit.collect(10, { type: 2, rate: 8 }); kit.game('g1', '物語', { entry: 10 }); kit.mark('game:g1', 'playing');
  const rating = () => kit.db(db => db.prepare('SELECT rate FROM library_ratings').get()?.rate || null);
  await kit.connect();
  await kit.go('apply', { picks: { 10: 'megulit' } });
  await kit.go('sync');
  assert.deepEqual([kit.state.collections.get(10).type, kit.state.collections.get(10).rate, rating()], [3, 8, null]);
  assert.deepEqual(kit.sync.handle({ action: 'bangumi_lists' }).different, []);
  kit.collect(10, { type: 3, rate: 9 });
  await kit.go('sync');
  assert.equal(rating(), 9);
});

test('之后只有一边改就跟那一边走；短评、标签和可见性原样留着', async t => {
  const kit = await synced(t);
  kit.mark('game:g1', 'finished');
  await kit.go('sync');
  assert.deepEqual(kit.state.writes.at(-1).body, { type: 2 });
  const row = kit.state.collections.get(10);
  assert.deepEqual([row.type, row.comment, row.tags, row.private], [2, '自己写的短评', ['百合', '神作'], false]);
  kit.collect(10, { type: 4, updated_at: new Date(Date.now() + 5000).toISOString() });
  const writes = kit.state.writes.length;
  await kit.go('sync');
  assert.equal(kit.status('game:g1'), 'onhold');
  assert.equal(kit.state.writes.length, writes);
  assert.ok(kit.events.includes('library-updated'));
});

test('两边都改过：听后改的；Bangumi 的时间没跟着变时不猜，列出来', async t => {
  const kit = await synced(t);
  kit.mark('game:g1', 'dropped');
  kit.collect(10, { type: 2, updated_at: new Date(Date.now() + 60000).toISOString() });
  await kit.go('sync');
  assert.equal(kit.status('game:g1'), 'finished', 'Bangumi 后改');
  await kit.later();
  kit.collect(10, { type: 5, updated_at: new Date(Date.now()).toISOString() });
  await kit.later();
  kit.mark('game:g1', 'onhold');
  await kit.go('sync');
  assert.equal(kit.state.collections.get(10).type, 4, '本机后改');
  kit.mark('game:g1', 'unplayed');
  kit.collect(10, { type: 2, updated_at: new Date(1e12).toISOString() });
  await kit.go('sync');
  assert.deepEqual([kit.status('game:g1'), kit.state.collections.get(10).type], ['unplayed', 2]);
  assert.equal(kit.sync.handle({ action: 'bangumi_lists' }).different.length, 1);
});

test('在库里改状态几秒后自己推上去；断网时改的留着，联网后补推', async t => {
  const kit = await synced(t);
  kit.state.offline = true;
  kit.mark('game:g1', 'finished');
  await kit.go('sync');
  assert.equal(kit.sync.status().error, 'BANGUMI_OFFLINE');
  assert.equal(kit.status('game:g1'), 'finished');
  /* 重开程序也补 */
  await kit.sync.stop();
  kit.sync = kit.make();
  kit.state.offline = false;
  kit.sync.start();
  await kit.sync.idle();
  assert.equal(kit.state.collections.get(10).type, 2);
  kit.mark('game:g1', 'dropped');
  kit.sync.poke();
  await new Promise(resolve => setTimeout(resolve, 40));
  await kit.sync.idle();
  assert.equal(kit.state.collections.get(10).type, 5);
  assert.equal(kit.sync.status().error, '');
});

test('第一次选「以 MeguLit 为准」推到一半断网，剩下的下次接着推，不用重选', async t => {
  const kit = await setup(t);
  for (const id of [10, 11, 12]) { kit.subject({ id, name: '物語' + id }); kit.collect(id, { type: 1 }); kit.game('g' + id, '物語' + id, { entry: id }); kit.mark('game:g' + id, 'finished'); }
  await kit.connect();
  kit.state.fail = method => { if (method === 'POST' && kit.state.writes.length === 1) return { status: 503 }; };
  await kit.go('apply', { side: 'megulit' });
  assert.equal(kit.state.writes.length, 1);
  kit.state.fail = null;
  await kit.go('sync');
  assert.deepEqual([10, 11, 12].map(id => kit.state.collections.get(id).type), [2, 2, 2]);
});

test('任何一边删掉都不带着另一边删', async t => {
  const kit = await synced(t);
  kit.state.collections.delete(10);
  await kit.go('sync');
  assert.equal(kit.status('game:g1'), 'playing');
  assert.equal(kit.state.collections.has(10), false, '用户在 Bangumi 删的，也不自作主张加回去');
  kit.mark('game:g1', 'finished');
  await kit.go('sync');
  assert.equal(kit.state.collections.get(10).type, 2, '本机又改了状态，才重新收藏');
  kit.db(db => db.prepare("DELETE FROM library_item_statuses").run());
  await kit.go('sync');
  kit.db(db => db.prepare("UPDATE games SET removed_at=1").run());
  await kit.go('sync');
  assert.equal(kit.state.collections.get(10).type, 2);
  assert.ok(kit.state.requests.every(request => request.method !== 'DELETE'));
});

test('撤回最近一次：两边都回到改之前，之后不会又同步回来；同步时新建的收藏列出来让用户自己删', async t => {
  const kit = await setup(t);
  kit.subject({ id: 10, name: 'あ物語' }); kit.collect(10, { type: 1, rate: 6, comment: '短评', tags: ['甲'] });
  kit.subject({ id: 11, name: 'い物語' });
  kit.subject({ id: 12, name: 'う物語' }); kit.collect(12, { type: 5, rate: 3 });
  for (const [id, title, entry] of [['g1', 'あ物語', 10], ['g2', 'い物語', 11], ['g3', 'う物語', 12]]) kit.game(id, title, { entry });
  kit.mark('game:g1', 'playing'); kit.mark('game:g2', 'finished');
  await kit.connect();
  await kit.go('rate', { item: 'game:g1', rate: 9 });
  await kit.go('apply', { picks: { 10: 'megulit', 11: 'megulit', 12: 'bangumi' } });
  assert.deepEqual([kit.state.collections.get(10).type, kit.state.collections.get(10).rate, kit.status('game:g3')], [3, 9, 'dropped']);
  assert.equal(kit.sync.handle({ action: 'bangumi_lists' }).undo.count, 3);
  await kit.go('undo');
  const row = kit.state.collections.get(10);
  assert.deepEqual([row.type, row.rate, row.comment, row.tags], [1, 6, '短评', ['甲']]);
  assert.equal(kit.status('game:g3'), null);
  assert.equal(kit.db(db => db.prepare("SELECT COUNT(*) n FROM library_ratings WHERE item_id='game:g3'").get().n), 0);
  assert.deepEqual(kit.sync.handle({ action: 'bangumi_status' }).left.map(entry => entry.id), [11]);
  const writes = kit.state.writes.length;
  await kit.go('sync');
  assert.equal(kit.state.writes.length, writes);
  assert.equal(kit.status('game:g3'), null);
});

test('撤回不动同步之后用户又改过的', async t => {
  const kit = await synced(t);
  kit.collect(10, { type: 2, updated_at: new Date(Date.now() + 5000).toISOString() });
  await kit.go('sync');
  assert.equal(kit.status('game:g1'), 'finished');
  kit.mark('game:g1', 'dropped');
  await kit.go('undo');
  assert.equal(kit.status('game:g1'), 'dropped');
});

test('只认名字完全相同的条目；相近的名字和同名的两个条目都不配', async t => {
  const kit = await setup(t);
  kit.subject({ id: 10, name: '月の図書室' }); kit.collect(10, { type: 2 });
  kit.subject({ id: 11, name: '月の図書室 アペンド' }); kit.collect(11, { type: 5 });
  kit.subject({ id: 12, name: '空の庭' }); kit.subject({ id: 13, name: '空の庭' });
  kit.game('g1', '月の図書室'); kit.game('g2', '月の図書'); kit.game('g3', '空の庭');
  await kit.connect();
  const entry = item => kit.sync.handle({ action: 'bangumi_entry', item }).id;
  assert.deepEqual(['game:g1', 'game:g2', 'game:g3'].map(entry), [10, 0, 0]);
  /* 收藏里就有同名的，不用再联网搜 */
  assert.equal(kit.state.requests.filter(request => request.path.includes(encodeURIComponent('月の図書室'))).length, 0);
});

test('同一部的不同发行版只对应一个条目、一起改；两个版本对出不同条目就不同步，列出来', async t => {
  const kit = await setup(t);
  kit.subject({ id: 10, name: 'あ物語' }); kit.collect(10, { type: 2 });
  kit.subject({ id: 11, name: 'い物語' }); kit.collect(11, { type: 2 });
  kit.game('a1', 'あ物語', { entry: 10, vndb: 'v1' }); kit.game('a2', 'あ物語 体験版', { vndb: 'v1' });
  kit.game('b1', 'い物語', { entry: 11, vndb: 'v2' }); kit.game('b2', 'い物語 HD', { entry: 10, vndb: 'v2' });
  await kit.connect();
  await kit.go('apply', { side: 'bangumi' });
  assert.deepEqual(['a1', 'a2', 'b1', 'b2'].map(id => kit.status('game:' + id)), ['finished', 'finished', null, null]);
  const { unsure } = kit.sync.handle({ action: 'bangumi_lists' });
  assert.deepEqual(unsure.map(row => [row.reason, row.items]), [['several', ['game:b1', 'game:b2']]]);
  const { missing } = kit.sync.handle({ action: 'bangumi_lists' });
  assert.equal(missing, 0, '拿不准的不算库里没有');
});

test('用户在详情页指定条目后才同步；指定错类型不收；说不同步的不再动', async t => {
  const kit = await synced(t, { local: null });
  kit.subject({ id: 20, name: '全然ちがう名前' }); kit.subject({ id: 21, name: '本', type: 1 });
  kit.game('g2', '手元の題名');
  kit.mark('game:g2', 'finished');
  const found = await kit.sync.handle({ action: 'bangumi_search', item: 'game:g2', query: 'ちがう' });
  assert.deepEqual(found.items.map(row => row.id), [20]);
  await assert.rejects(kit.sync.handle({ action: 'bangumi_bind', item: 'game:g2', id: 21 }), /BANGUMI_ENTRY_TYPE/);
  const entry = await kit.sync.handle({ action: 'bangumi_bind', item: 'game:g2', id: 20 });
  assert.equal(entry.id, 20);
  await kit.go('sync');
  assert.equal(kit.state.collections.get(20).type, 2);
  assert.equal(kit.sync.handle({ action: 'bangumi_skip', item: 'game:g2', on: true }).skipped, true);
  await kit.sync.cancel();
  kit.mark('game:g2', 'dropped');
  await kit.go('sync');
  assert.equal(kit.state.collections.get(20).type, 2);
});

test('成人作品新收藏默认仅自己可见，看不出分级的也按成人算；用户能改；已有的收藏不碰可见性', async t => {
  const kit = await setup(t);
  kit.subject({ id: 10, name: 'あ', nsfw: true }); kit.subject({ id: 11, name: 'い' }); kit.subject({ id: 12, name: 'う' });
  for (const id of [10, 11, 12]) { kit.game('g' + id, '物語' + id, { entry: id }); kit.mark('game:g' + id, 'finished'); }
  kit.state.fail = (method, url) => url === '/v0/subjects/12' && method === 'GET' ? { status: 404 } : null;
  await kit.connect();
  await kit.go('apply', { side: 'megulit' });
  assert.deepEqual([10, 11, 12].map(id => kit.state.collections.get(id).private), [true, false, true]);
  kit.collect(10, { private: false });
  kit.mark('game:g10', 'dropped');
  await kit.go('sync');
  assert.equal(kit.state.collections.get(10).private, false);
  await kit.go('privacy', { privacy: 'all' });
  kit.subject({ id: 13, name: 'え' }); kit.game('g13', '物語13', { entry: 13 }); await kit.later(); kit.mark('game:g13', 'playing');
  await kit.go('sync');
  assert.equal(kit.state.collections.get(13).private, true);
});

test('小说的话数和条目对得上才同步进度，只往前走；章数不同的不动', async t => {
  const kit = await setup(t);
  kit.subject({ id: 30, type: 1, name: '海辺の図書館', eps: 12 }); kit.collect(30, { type: 3, ep_status: 5 });
  kit.subject({ id: 31, type: 1, name: '山の図書館', eps: 40 }); kit.collect(31, { type: 3, ep_status: 7 });
  const sea = kit.book(1, '海辺の図書館', { entry: 30, chapters: 12 }), hill = kit.book(2, '山の図書館', { entry: 31, chapters: 9 });
  const progress = item => kit.db(db => library.getProgress(db, item.slice(5)));
  const opened = () => kit.db(db => db.prepare('SELECT last_opened_at at FROM novels WHERE id=?').get(sea.slice(5)).at);
  kit.db(db => { library.saveProgress(db, sea.slice(5), { chapterIdx: 2, percent: .2 }); db.prepare('UPDATE novels SET last_opened_at=77').run(); });
  await kit.connect();
  await kit.go('apply', { side: 'bangumi' });
  assert.equal(progress(sea).chapterIdx, 5);
  assert.equal(opened(), 77, '「最近」的顺序不变');
  assert.equal(progress(hill).chapterIdx, 0);
  kit.db(db => library.saveProgress(db, sea.slice(5), { chapterIdx: 8, percent: .7 }));
  await kit.go('sync');
  assert.equal(kit.state.collections.get(30).ep_status, 8);
  kit.db(db => library.saveProgress(db, sea.slice(5), { chapterIdx: 1, percent: .1 }));
  await kit.go('sync');
  assert.deepEqual([kit.state.collections.get(30).ep_status, progress(sea).chapterIdx], [8, 1], '重读不退 Bangumi 的进度，也不被拉回去');
  assert.equal(kit.state.collections.get(31).ep_status, 7);
});

test('撤回时阅读位置也回到原处', async t => {
  const kit = await setup(t);
  kit.subject({ id: 30, type: 1, name: '海辺の図書館', eps: 12 }); kit.collect(30, { type: 3, ep_status: 5 });
  const sea = kit.book(1, '海辺の図書館', { entry: 30, chapters: 12 });
  kit.db(db => library.saveProgress(db, sea.slice(5), { chapterIdx: 2, charOffset: 41, page: 3, percent: .2 }));
  await kit.connect();
  await kit.go('apply', { side: 'bangumi' });
  await kit.go('undo');
  const { chapterIdx, charOffset, page } = kit.db(db => library.getProgress(db, sea.slice(5)));
  assert.deepEqual([chapterIdx, charOffset, page], [2, 41, 3]);
});

test('单卷配到整个系列的条目：读完一卷只记到第几卷，不把整个系列标成读过', async t => {
  const kit = await setup(t);
  kit.subject({ id: 40, type: 1, name: '海辺の図書館' }); kit.collect(40, { type: 3 });
  const one = kit.book(1, '海辺の図書館 第1巻', { entry: 40, manual: true, online: '海辺の図書館' });
  const two = kit.book(2, '海辺の図書館 第2巻', { entry: 40, manual: true, online: '海辺の図書館' });
  await kit.connect();
  await kit.go('apply');
  await kit.later();
  kit.mark(one, 'finished'); kit.mark(two, 'finished');
  await kit.go('sync');
  assert.deepEqual([kit.state.collections.get(40).type, kit.state.collections.get(40).vol_status], [3, 2]);
});

test('书名对不上的书目和类型不同的改编不同步，列出来；用户定过的照用', async t => {
  const kit = await setup(t);
  kit.subject({ id: 50, type: 1, name: 'まったく別の本' }); kit.collect(50, { type: 5 });
  const wrong = kit.book(1, '海辺の図書館', { entry: 50, online: 'まったく別の本' });
  const right = kit.book(2, '山の図書館', { entry: 51, online: 'べつの書き方', manual: true });
  kit.subject({ id: 51, type: 1, name: 'べつの書き方' }); kit.collect(51, { type: 2 });
  await kit.connect();
  await kit.go('apply', { side: 'bangumi' });
  assert.equal(kit.status(wrong), null);
  assert.equal(kit.status(right), 'finished');
  assert.deepEqual(kit.sync.handle({ action: 'bangumi_lists' }).unsure.map(row => [row.item, row.reason]), [[wrong, 'name']]);
});

test('库里没有的收藏不自己加；挑中的才加，带着状态和评分，不重复加', async t => {
  const kit = await setup(t);
  kit.subject({ id: 60, name: '遠い夏', name_cn: '遥远的夏天', nsfw: true }); kit.collect(60, { type: 1, rate: 7 });
  kit.subject({ id: 61, type: 1, name: '海辺の図書館', platform: '漫画' }); kit.collect(61, { type: 3 });
  await kit.connect();
  assert.equal(kit.db(db => db.prepare('SELECT (SELECT COUNT(*) FROM games)+(SELECT COUNT(*) FROM novels) n').get().n), 0);
  const rows = kit.sync.handle({ action: 'bangumi_missing' });
  assert.equal(rows.total, 2);
  assert.equal(kit.sync.handle({ action: 'bangumi_missing', query: '夏天' }).total, 1);
  await kit.go('add', { ids: [60, 61] });
  assert.equal(kit.sync.status().error, '');
  await kit.go('add', { ids: [60, 61] });
  const game = kit.db(db => db.prepare('SELECT * FROM games').all()), book = kit.db(db => db.prepare('SELECT * FROM novels').all());
  assert.deepEqual([game.length, game[0].title, game[0].executable, game[0].source, game[0].cover], [1, '遠い夏', '', 'wish', '']);
  assert.deepEqual([book.length, book[0].title, book[0].source, JSON.parse(book[0].original).bookKind], [1, '海辺の図書館', 'wish', 'comic']);
  assert.equal(kit.status('game:' + game[0].id), 'unplayed');
  assert.equal(kit.status('book:' + book[0].id), 'playing');
  assert.equal(kit.sync.handle({ action: 'bangumi_entry', item: 'game:' + game[0].id }).rate, 7);
  assert.equal(kit.sync.handle({ action: 'bangumi_missing' }).total, 0);
});

test('几千条收藏分页取，一页最多 50 条，边取边落库；中途取消不丢已有的，也不挡别的请求', async t => {
  const kit = await setup(t);
  for (let id = 1; id <= 2620; id++) { kit.subject({ id, name: '作品' + id }); kit.collect(id, { type: 2 }); }
  await kit.sync.connect(kit.state.token);
  let ticks = 0;
  const beat = setInterval(() => { ticks++; }, 5);
  await kit.sync.idle();
  clearInterval(beat);
  assert.ok(ticks > 5, '拉取时服务线程还在转');
  const pages = kit.state.requests.filter(request => /collections\?subject_type=4/.test(request.path));
  assert.equal(pages.length, 53);
  const count = () => kit.db(db => db.prepare('SELECT COUNT(*) n FROM bangumi_collections').get().n);
  assert.equal(count(), 2620);
  kit.state.fail = (method, url) => { if (kit.state.requests.length % 7 === 0) kit.sync.job?.abort.abort(); };
  await kit.go('sync');
  assert.equal(count(), 2620, '没拉完不清旧的');
  assert.equal(kit.sync.status().error, '');
});

test('被限速时按 Bangumi 说的时间停一会儿', async t => {
  const kit = await synced(t);
  kit.state.fail = () => ({ status: 429, headers: { 'retry-after': '120' } });
  await kit.go('sync');
  assert.equal(kit.sync.status().error, 'BANGUMI_BUSY');
  assert.ok(kit.sync.retryAt - Date.now() > 110000);
  const before = kit.state.requests.length;
  kit.mark('game:g1', 'finished'); kit.sync.poke(); kit.sync.tick();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(kit.state.requests.length, before);
});

test('Bangumi 拒绝的写入不反复重试，本机状态不变', async t => {
  const kit = await synced(t);
  kit.state.fail = method => method === 'POST' ? { status: 400 } : null;
  kit.mark('game:g1', 'finished');
  await kit.go('sync'); await kit.go('sync');
  assert.equal(kit.state.requests.filter(request => request.method === 'POST').length, 1);
  assert.equal(kit.status('game:g1'), 'finished');
});

test('换了账号就从头来：先给预览，不拿上一个账号的记录比', async t => {
  const kit = await synced(t);
  await kit.go('disconnect');
  kit.state.user = { id: 8, username: 'other8', nickname: '别人' };
  kit.state.collections.clear();
  await kit.connect();
  assert.equal(kit.sync.status().previewed, false);
  assert.equal(kit.db(db => db.prepare('SELECT COUNT(*) n FROM bangumi_base').get().n), 0);
  assert.equal(kit.status('game:g1'), 'playing');
  assert.equal(kit.state.writes.length, 0);
});

/* 影视分区（services/video/store.cjs）的三张表里同步用到的列 */
function watching(kit, id, entry, count, { finished = [], numbers = Array.from({ length: count }, (_, i) => i + 1) } = {}) {
  kit.db(db => {
    db.exec(`CREATE TABLE IF NOT EXISTS video_works (id TEXT PRIMARY KEY, title TEXT NOT NULL, removed_at INTEGER, listed INTEGER NOT NULL DEFAULT 1, info TEXT NOT NULL DEFAULT '');
      CREATE TABLE IF NOT EXISTS video_episodes (work_id TEXT NOT NULL, episode_id TEXT NOT NULL, position INTEGER NOT NULL, title TEXT NOT NULL, ref TEXT NOT NULL, number REAL, PRIMARY KEY (work_id, episode_id));
      CREATE TABLE IF NOT EXISTS video_progress (work_id TEXT NOT NULL, episode_id TEXT NOT NULL, seconds REAL NOT NULL, duration REAL NOT NULL, finished INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (work_id, episode_id));`);
    db.prepare('INSERT INTO video_works(id,title,info) VALUES (?,?,?)').run(id, id, entry ? JSON.stringify({ bangumi: entry }) : '');
    numbers.forEach((number, at) => db.prepare("INSERT INTO video_episodes VALUES (?,?,?,'','{}',?)").run(id, 'ep-' + (at + 1), at, number));
  });
  for (const n of finished) finish(kit, id, n);
}
const finish = (kit, id, n) => kit.db(db => db.prepare('INSERT INTO video_progress VALUES (?,?,1400,1440,1,?)').run(id, 'ep-' + n, n));
const seen = (kit, id) => kit.db(db => db.prepare('SELECT episode_id e FROM video_progress WHERE work_id=? AND finished=1 ORDER BY updated_at').all(id).map(row => row.e));
const status = (kit, id, value) => kit.db(db => db.prepare('INSERT OR REPLACE INTO library_item_statuses(item_id,status) VALUES (?,?)').run('book:video:' + id, value));
const air = (kit, id, type, count) => {
  kit.subject({ id, type, name: '作品' + id, eps: count });
  kit.state.episodes.set(id, Array.from({ length: count }, (_, i) => ({ id: id * 1000 + i + 1, sort: i + 1, ep: i + 1, type: 0 })));
};

for (const [name, type] of [['动画', 2], ['三次元（日剧、美剧、电影）', 6]]) {
  test(name + '：状态和看到第几集双向同步，集数一集一集标，用户在那边标过的不重复写', async t => {
    const kit = await setup(t);
    air(kit, 70, type, 12); kit.collect(70, { type: 3 });
    kit.state.watched.set(70, new Map([[70001, 2], [70002, 2]])); kit.collect(70, { ep_status: 2 });
    watching(kit, 'video-a', 70, 12);
    await kit.connect();
    await kit.go('apply', { side: 'bangumi' });
    assert.equal(kit.status('book:video:video-a'), 'playing');
    assert.deepEqual(seen(kit, 'video-a'), ['ep-1', 'ep-2'], '最后看的是第 2 集');
    await kit.later();
    for (const n of [3, 4]) finish(kit, 'video-a', n);
    status(kit, 'video-a', 'finished');
    await kit.go('sync');
    assert.equal(kit.sync.status().error, '');
    assert.deepEqual(kit.state.writes, [{ id: 70, method: 'POST', body: { type: 2 } }, { id: 70, method: 'PATCH', body: { episode_id: [70003, 70004], type: 2 } }]);
    assert.equal(kit.state.collections.get(70).ep_status, 4);
    await kit.go('undo');
    assert.deepEqual([kit.state.collections.get(70).type, kit.state.collections.get(70).ep_status], [3, 2]);
    assert.deepEqual([...kit.state.watched.get(70)].filter(([, state]) => state === 2).map(([id]) => id), [70001, 70002]);
    assert.deepEqual(kit.sync.handle({ action: 'bangumi_lists' }).undo.count, 1, '再往前还能撤回');
  });
}

test('影视：撤回也把本机标的集数退回去；集数按整个系列编号、超出条目的不同步进度；库里没有的不列', async t => {
  const kit = await setup(t);
  air(kit, 71, 2, 12); kit.collect(71, { type: 3, ep_status: 3 });
  air(kit, 72, 2, 12); kit.collect(72, { type: 3, ep_status: 5 });
  air(kit, 73, 6, 10); kit.collect(73, { type: 2 });
  watching(kit, 'video-a', 71, 12, { finished: [1] });
  watching(kit, 'video-b', 72, 2, { numbers: [13, 14], finished: [1] });
  await kit.connect();
  await kit.go('apply', { side: 'bangumi' });
  assert.deepEqual(seen(kit, 'video-a').sort(), ['ep-1', 'ep-2', 'ep-3']);
  assert.deepEqual(seen(kit, 'video-b'), ['ep-1']);
  assert.equal(kit.sync.handle({ action: 'bangumi_missing' }).total, 0);
  await kit.go('undo');
  assert.deepEqual(seen(kit, 'video-a'), ['ep-1']);
  assert.equal(kit.status('book:video:video-a'), null);
  assert.equal(kit.state.writes.length, 0);
});

test('影视：还没收藏过的先收藏再标集数；详情页能换成三次元条目；没有影视分区时不拉动画和三次元', async t => {
  const kit = await setup(t);
  air(kit, 74, 6, 230);
  await kit.connect();
  assert.ok(!kit.state.requests.some(request => /subject_type=[26]/.test(request.path)));
  await kit.go('apply');
  watching(kit, 'video-a', 0, 3, { finished: [1, 2] });
  await kit.later();
  status(kit, 'video-a', 'playing');
  await kit.sync.handle({ action: 'bangumi_bind', item: 'book:video:video-a', id: 74 });
  await kit.sync.cancel();
  await kit.go('sync'); await kit.go('sync');
  assert.equal(kit.sync.status().error, '');
  assert.deepEqual([kit.state.collections.get(74).type, kit.state.collections.get(74).ep_status], [3, 2]);
  const api = new BangumiApi({ root: kit.root, fetcher: kit.fetcher, gap: 0, token: () => kit.state.token });
  assert.deepEqual([(await api.watchList(74, false)).length, (await api.watchList(74, true)).length], [230, 230]);
});

test('反馈包和诊断包里没有令牌、昵称和邮箱', async t => {
  const kit = await setup(t);
  await kit.connect();
  fs.mkdirSync(path.join(kit.root, 'logs'), { recursive: true });
  const { buildAll } = require('../services/diagnostics.cjs');
  const pack = kit.db(db => buildAll(kit.root, db, { version: '0', who: { user: 'u', profile: 'p', names: [] } }));
  const { zipEntries } = require('../services/diagnostics.cjs');
  const entries = zipEntries(fs.readFileSync(pack.path));
  assert.ok(entries.length);
  const text = entries.map(entry => entry.name + String(entry.data)).join('\n');
  for (const secret of [kit.state.token, Buffer.from(kit.state.token).toString('hex'), kit.state.user.nickname, kit.state.user.email]) assert.ok(!text.includes(secret));
});

test('从收藏加进来的待玩条目，装上同名游戏后接在同一条上，状态还在', async t => {
  const kit = await setup(t);
  kit.subject({ id: 60, name: '遠い夏' }); kit.collect(60, { type: 1 });
  await kit.connect();
  await kit.go('add', { ids: [60] });
  const { id } = kit.db(db => db.prepare('SELECT id FROM games').get());
  const { matchGame, reconcile } = require('../services/library.cjs');
  const dir = path.join(kit.root, 'games', '遠い夏'), exe = path.join(dir, 'game.exe');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(exe, 'MZ');
  kit.db(db => {
    assert.equal(matchGame(db, { title: '別の夏', exe }, { manual: true }), null);
    assert.equal(matchGame(db, { title: '遠い夏', exe }, { manual: true }).id, id);
  });
  await reconcile(kit.root, [{ title: '遠い夏', exe, dir, source: 'scan', names: [] }]);
  const rows = kit.db(db => db.prepare('SELECT id,executable FROM games').all());
  assert.deepEqual([rows.length, rows[0].id, path.normalize(rows[0].executable)], [1, id, exe]);
  assert.equal(kit.status('game:' + id), 'unplayed');
});

test('搜条目失败不耽误别的作品同步，下次再找', async t => {
  const kit = await synced(t);
  kit.game('g2', '見つからない作品');
  kit.state.fail = (method, url) => url.startsWith('/search/') ? { status: 502 } : null;
  kit.mark('game:g1', 'finished');
  await kit.go('sync');
  assert.equal(kit.sync.status().error, '');
  assert.equal(kit.state.collections.get(10).type, 2);
});
