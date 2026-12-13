// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 系列合集 (owner's library): The Shell Part I stood outside its series; the 合集 holding The Shell Part II and
   虚ノ少女 (one work, VNDB v5922: the Steam release and a Chinese build) was named after one install and counted as two works;
   a verification run's game copy named the 合集 of ひぐらしのなく頃に "verify1428-higurashi-wata".
   services/series-relations.cjs (which works form a series), library-dedupe.cjs (versions of one work), test-copies.cjs. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

/* the bridge reads MEGULIT_ROOT once, when it is first required: one temp root for the whole file, never the user's own */
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-series-relations-'));
process.env.MEGULIT_ROOT = ROOT;
delete process.env.MEGULIT_SIDE_BY_SIDE;
delete process.env.MEGULIT_TEST_BUILD;
test.after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const store = require('../services/store.cjs'), meta = require('../services/game-metadata.cjs'), series = require('../services/series.cjs');

let n = 0;
function library(t) {
  const root = path.join(ROOT, 'lib' + (++n));
  fs.mkdirSync(root, { recursive: true });
  const exe = rel => { const file = path.join(root, 'GAL', rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'MZ'); return file; };
  const open = () => store.openStore(root);
  let db = open();
  t.after(() => { try { db.close(); } catch {} });
  const steam = (id, title, appid, vndbId, names = []) => {
    const file = exe('steamapps/common/' + title.replace(/[:]/g, '') + '/game.exe');
    db.prepare("INSERT INTO games(id,title,executable,source,original) VALUES(?,?,?,'steam',?)").run(id, title, file,
      JSON.stringify({ library: { source: 'steam', appid, vndbId, vndbSteamAppid: appid, dir: path.dirname(file), exe: file, names, developer: 'Innocent Grey', key: id } }));
  };
  const folder = (id, title, rel, vndbId, extra = {}, launched = null) => {
    const file = exe(rel);
    db.prepare("INSERT INTO games(id,title,executable,source,original,last_launched_at) VALUES(?,?,?,?,?,?)").run(id, title, file, extra.source || 'folder',
      JSON.stringify({ ...extra.original, library: { source: extra.source || 'folder', vndbId, dir: path.dirname(file), exe: file, key: id, ...extra.library } }), launched);
  };
  const work = (id, title, alttitle, relations, released) => meta.save(db, { id, title, alttitle, released, relations, developers: [{ id: 'p49', name: 'Innocent Grey', original: null }] });
  return { root, exe, steam, folder, work, get db() { return db; }, reopen() { db.close(); db = open(); return db; }, state: () => series.snapshot(db, root) };
}
const rel = (id, relation) => ({ id, relation, relation_official: true });

test('series planning checks a shared Steam marker once per scan, then reads it anew', t => {
  const f = library(t);
  for (let i = 0; i < 12; i++) f.folder('g' + i, '作品' + i, 'game' + i + '/game.exe', '');
  const marker = path.join(f.root, 'GAL', 'steam_appid.txt');
  const stat = t.mock.method(fs, 'statSync');
  const reads = () => stat.mock.calls.filter(call => call.arguments[0] === marker).length;
  const { plan } = require('../services/series-relations.cjs');
  plan(f.db, f.root);
  assert.equal(reads(), 1);
  plan(f.db, f.root);
  assert.equal(reads(), 2);
});

/* The Shell (殻ノ少女) as VNDB links it: v810 → v5922 → v17012; FLOWERS is the same brand and no relation */
function theShell(t) {
  const f = library(t);
  f.work('v810', 'Kara no Shoujo', '殻ノ少女', [rel('v5922', 'seq'), rel('v17012', 'ser')], '2008-07-04');
  f.work('v5922', 'Kara no Shoujo - The Second Episode', '虚ノ少女', [rel('v810', 'preq'), rel('v17012', 'seq')], '2013-02-08');
  f.work('v17012', 'Kara no Shoujo - The Last Episode', '天ノ少女', [rel('v5922', 'preq'), rel('v810', 'ser')], '2020-12-25');
  f.work('v12340', 'FLOWERS -Le volume sur printemps-', 'FLOWERS -Le volume sur printemps-', [], '2014-04-25');
  f.steam('part1', 'The Shell Part I: Inferno', '2258770', 'v810', ['殻ノ少女', 'Kara no Shoujo']);
  f.steam('part2', 'The Shell Part II: Purgatorio', '2712550', 'v5922', ['虚ノ少女', 'Kara no Shoujo - The Second Episode']);
  f.folder('utsuro', '虚ノ少女', '[130208][Innocent Grey] 虚ノ少女/虚之少女/Innocentsetup.exe', 'v5922', { library: { appid: '2712550', vndbSteamAppid: '2712550' }, original: { vndbTitle: '虚ノ少女' } });
  f.folder('flowers', 'FLOWERS 春篇', '[140425][Innocent Grey] FLOWERS/FLOWERS.exe', 'v12340');
  return f;
}

test('同一品牌不同系列的作品不并进合集；The Shell Part I 和 Part II 归进同一个合集，Part II 的两个版本算一部作品', t => {
  const f = theShell(t);
  f.reopen();
  series.autoGroup(f.db, f.root);
  const state = f.state(), shown = state.series.filter(s => s.count > 0);
  assert.equal(shown.length, 1, '库里只有一个合集：' + JSON.stringify(shown.map(s => s.name)));
  const [shell] = shown, members = state.memberships.filter(m => m.seriesId === shell.id);
  assert.deepEqual(members.map(m => m.gameId).sort(), ['part1', 'part2', 'utsuro'], 'Part I 和 Part II（两个版本）都在合集里');
  assert(!state.memberships.some(m => m.gameId === 'flowers'), '同为 Innocent Grey 的 FLOWERS 不进 The Shell 合集');
  assert.equal(shell.works, 2, '虚ノ少女 和 The Shell Part II 是同一部作品的两个版本，合集算两部作品');
  assert.equal(shell.kind, 'series');
  assert.equal(new Set(members.filter(m => m.gameId !== 'part1').map(m => m.work)).size, 1, '两个版本指向同一部作品');
  assert.deepEqual(members.filter(m => m.gameId !== 'part1').map(m => m.edition).sort(), ['Steam版', '中文版 · 2013'], '版本备注保留');
  assert.equal(shell.sortMode, 'release', '按发售顺序排');
});

test('合集名取系列名，不取其中一部作品的标题；用户改过的名字不被覆盖', t => {
  const f = theShell(t);
  f.reopen();
  series.autoGroup(f.db, f.root);
  let shell = f.state().series.find(s => s.count > 0);
  assert.equal(shell.name, 'The Shell');
  assert.equal(shell.originalName, '殻ノ少女', '原名取第一部的日文原名（罗马字名 Kara no Shoujo 是它的全名）');
  series.handle(f.db, f.root, { action: 'series_update', id: shell.id, values: { name: '殻ノ少女シリーズ' } });
  f.steam('part3', 'The Shell Part III: Paradiso', '3296790', 'v17012', ['天ノ少女']);
  series.autoGroup(f.db, f.root);
  shell = f.state().series.find(s => s.id === shell.id);
  assert.equal(shell.name, '殻ノ少女シリーズ', '用户改的名字保留');
  assert(f.state().memberships.some(m => m.gameId === 'part3' && m.seriesId === shell.id), '后加的 Part III 自动进同一个合集');
});

test('用户移出的作品和解散的合集不会被自动分组拉回来', t => {
  const f = theShell(t);
  f.steam('part3', 'The Shell Part III: Paradiso', '3296790', 'v17012', ['天ノ少女']);
  f.reopen();
  series.autoGroup(f.db, f.root);
  const shell = f.state().series.find(s => s.count > 0);
  series.handle(f.db, f.root, { action: 'series_remove', id: shell.id, gameIds: ['part3'] });
  series.autoGroup(f.db, f.root);
  assert(!f.state().memberships.some(m => m.gameId === 'part3'), '移出的 Part III 留在外面');
  series.handle(f.db, f.root, { action: 'series_dissolve', id: shell.id });
  series.autoGroup(f.db, f.root);
  assert.equal(f.state().memberships.length, 0, '解散后不再自动成组');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM games WHERE removed_at IS NULL').get().n, 5, '游戏一部都没少');
});

test('用户手建的合集里混着别的作品时，新加的续作不会被塞进去；只装这个系列的手建合集照常收续作', t => {
  const f = library(t);
  f.work('v1', 'Alpha', 'アルファ', [rel('v2', 'seq')], '2010-01-01');
  f.work('v2', 'Alpha 2', 'アルファ2', [rel('v1', 'preq')], '2012-01-01');
  f.folder('a', 'アルファ', 'Alpha/a.exe', 'v1');
  f.folder('z', 'ゼータ', 'Zeta/z.exe', '');
  f.reopen();
  const manual = (id, name, games) => {
    f.db.prepare("INSERT INTO series(id,name,source,created_at,updated_at) VALUES(?,?,'manual',1,1)").run(id, name);
    games.forEach((g, i) => f.db.prepare("INSERT INTO series_memberships(game_id,series_id,custom_order,source) VALUES(?,?,?,'manual')").run(g, id, i + 1));
  };
  manual('fav', '我的最爱', ['a', 'z']);
  f.folder('a2', 'アルファ2', 'Alpha2/a2.exe', 'v2');
  series.autoGroup(f.db, f.root);
  const of = id => f.state().memberships.filter(m => m.seriesId === id).map(m => m.gameId).sort();
  assert.deepEqual(of('fav'), ['a', 'z'], '「我的最爱」还是原来两部');
  assert.equal(f.state().memberships.find(m => m.gameId === 'a2')?.seriesId !== 'fav', true, '续作不进「我的最爱」');
  assert.equal(f.db.prepare("SELECT name FROM series WHERE id='fav'").get().name, '我的最爱');

  const g = library(t);
  g.work('v1', 'Alpha', 'アルファ', [rel('v2', 'seq')], '2010-01-01');
  g.work('v2', 'Alpha 2', 'アルファ2', [rel('v1', 'preq')], '2012-01-01');
  g.folder('a', 'アルファ', 'Alpha/a.exe', 'v1');
  g.reopen();
  g.db.prepare("INSERT INTO series(id,name,source,created_at,updated_at) VALUES('mine','アルファ系列','manual',1,1)").run();
  g.db.prepare("INSERT INTO series_memberships(game_id,series_id,custom_order,source) VALUES('a','mine',1,'manual')").run();
  g.folder('a2', 'アルファ2', 'Alpha2/a2.exe', 'v2');
  series.autoGroup(g.db, g.root);
  assert.deepEqual(g.state().memberships.filter(m => m.seriesId === 'mine').map(m => m.gameId).sort(), ['a', 'a2'], '只装这个系列的手建合集收下续作');
  assert.equal(g.db.prepare("SELECT name FROM series WHERE id='mine'").get().name, 'アルファ系列', '手建合集的名字不动');
});

test('没有 VNDB 资料时，「Part I / Part II」「第一章 / 第二章」按标题归成一个系列，单独结尾的 I 不算编号', t => {
  const f = library(t);
  f.folder('p1', 'Foo Bar Part I', 'FooBar1/game.exe', '');
  f.folder('p2', 'Foo Bar Part II: Sub', 'FooBar2/game.exe', '');
  f.folder('c1', 'ゆめいろ旅路 第一章', 'Yume1/game.exe', '');
  f.folder('c2', 'ゆめいろ旅路 第二章', 'Yume2/game.exe', '');
  f.folder('ff', 'Starfall I', 'Starfall/game.exe', '');
  f.folder('fg', 'Starfall', 'Starfall0/game.exe', '');
  f.reopen();
  series.autoGroup(f.db, f.root);
  const state = f.state(), groups = state.series.filter(s => s.count > 0).map(s => state.memberships.filter(m => m.seriesId === s.id).map(m => m.gameId).sort().join(','));
  assert(groups.includes('p1,p2'), 'Part I 和 Part II 在一个合集');
  assert(groups.includes('c1,c2'), '第一章和第二章在一个合集');
  assert(!groups.some(g => g.includes('ff')), '结尾单独的 I 不当编号');
});

test('同品牌、只共享角色或世界观的作品不算一个系列', t => {
  const f = library(t);
  f.work('v1', 'Alpha', 'アルファ', [rel('v2', 'char'), rel('v3', 'set')], '2010-01-01');
  f.work('v2', 'Beta', 'ベータ', [rel('v1', 'char')], '2011-01-01');
  f.work('v3', 'Gamma', 'ガンマ', [rel('v1', 'set')], '2012-01-01');
  f.folder('a', 'アルファ', 'Alpha/a.exe', 'v1');
  f.folder('b', 'ベータ', 'Beta/b.exe', 'v2');
  f.folder('c', 'ガンマ', 'Gamma/c.exe', 'v3');
  f.reopen();
  series.autoGroup(f.db, f.root);
  assert.equal(f.state().memberships.length, 0);
});

test('测试副本命名的版本合集改回作品名，游戏本身不删', t => {
  const f = library(t);
  f.steam('steam', 'Higurashi When They Cry Hou - Ch.1 Onikakushi', '310360', 'v67');
  f.folder('copy', 'verify1428-higurashi-wata', 'copies/higu-wata-verify1428/HigurashiEp02.exe', 'v67',
    { source: 'manual', original: { titleSource: 'user', vndbTitle: 'ひぐらしのなく頃に' } }, 1796322377);
  /* what the owner's library holds: the 合集 created before this fix, named after the copy */
  f.db.prepare("INSERT INTO series(id,name,original_name,aliases,developer,recognition_key,source,created_at,updated_at) VALUES('old','verify1428-higurashi-wata','','[]','07th Expansion','work:vndb:v67','automatic',1,1)").run();
  for (const [i, id] of ['copy', 'steam'].entries()) f.db.prepare("INSERT INTO series_memberships(game_id,series_id,custom_order,source,evidence,edition) VALUES(?,'old',?,'automatic','vndb:v67',?)").run(id, i + 1, id === 'steam' ? 'Steam版' : 'higu-wata-verify1428');
  f.reopen();
  const state = f.state(), collection = state.series.find(s => s.id === 'old');
  assert.equal(collection.name, 'ひぐらしのなく頃に', '合集改用作品名');
  assert.equal(collection.kind, 'versions', '同一部作品的两个安装是版本合集');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM games WHERE removed_at IS NULL').get().n, 2, '两部游戏都还在');
});

test('新建版本合集时不取单个副本自己起的名字', t => {
  const f = library(t);
  f.steam('steam', 'Higurashi When They Cry Hou - Ch.1 Onikakushi', '310360', 'v67');
  f.folder('copy', 'verify1428-higurashi-wata', 'copies/higu-wata-verify1428/HigurashiEp02.exe', 'v67',
    { source: 'manual', original: { titleSource: 'user', vndbTitle: 'ひぐらしのなく頃に' } }, 1796322377);
  f.reopen();
  assert.deepEqual(f.state().series.map(s => s.name), ['ひぐらしのなく頃に']);
});

test('测试写出来的数据不进用户自己的游戏库：带副本标记的游戏，正式版不收，测试版照收', async t => {
  const { dispatch } = require('../services/bridge.cjs');
  const copy = path.join(ROOT, 'copies', 'higu-wata-verify1428');
  fs.mkdirSync(path.join(copy, 'StreamingAssets'), { recursive: true });
  fs.writeFileSync(path.join(copy, require('../services/test-copies.cjs').MARK), JSON.stringify({ source: 'E:/Games/Higurashi', owner: 'verify1428' }));
  const exe = path.join(copy, 'HigurashiEp02.exe');
  fs.writeFileSync(exe, 'MZ');
  const count = () => { const db = store.openStore(ROOT); try { return db.prepare('SELECT COUNT(*) n FROM games').get().n; } finally { db.close(); } };
  const before = count();
  await assert.rejects(dispatch({ action: 'save_game', title: 'verify1428-higurashi-wata', executable: exe, titleAuto: false }), /TEST_COPY_NOT_ADDED/);
  assert.equal(count(), before, '正式版的游戏库里没有多出这部副本');
  const scan = require('../services/library.cjs');
  scan.reconcile(ROOT, [{ key: 'copy', source: 'folder', title: 'ひぐらしのなく頃に', dir: copy, exe, vndbId: 'v67', variants: [] }]);
  assert.equal(count(), before, '扫描文件夹也不收副本');
  process.env.MEGULIT_SIDE_BY_SIDE = '1';
  t.after(() => { delete process.env.MEGULIT_SIDE_BY_SIDE; });
  await dispatch({ action: 'save_game', title: 'ひぐらしのなく頃に', executable: exe });
  assert.equal(count(), before + 1, '测试版（side by side，自己的数据目录）照常能加副本');
});

test('旧库升级：合集表和作品资料表只加列，原有数据一条不少', t => {
  const root = path.join(ROOT, 'old');
  fs.mkdirSync(root, { recursive: true });
  let db = store.openStore(root);
  db.exec('DROP TABLE vndb_works');
  db.exec("CREATE TABLE vndb_works (vndb_id TEXT PRIMARY KEY, developers TEXT NOT NULL DEFAULT '[]', tags TEXT NOT NULL DEFAULT '[]', length INTEGER NOT NULL DEFAULT 0, released TEXT NOT NULL DEFAULT '', languages TEXT NOT NULL DEFAULT '[]', missing INTEGER NOT NULL DEFAULT 0, fetched_at INTEGER NOT NULL)");
  db.prepare("INSERT INTO vndb_works(vndb_id,released,fetched_at) VALUES('v7','2000-12-29',5)").run();
  db.exec("CREATE TABLE series_old AS SELECT id,name,original_name,aliases,developer,cover,recognition_key,sort_mode,source,created_at,updated_at FROM series;DROP TABLE series_memberships;DROP TABLE series;");
  db.exec("CREATE TABLE series(id TEXT PRIMARY KEY,name TEXT NOT NULL,original_name TEXT NOT NULL DEFAULT '',aliases TEXT NOT NULL DEFAULT '[]',developer TEXT NOT NULL DEFAULT '',cover TEXT NOT NULL DEFAULT '',recognition_key TEXT UNIQUE,sort_mode TEXT NOT NULL DEFAULT 'custom',source TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);DROP TABLE series_old;");
  db.exec("CREATE TABLE series_memberships(game_id TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE,story_order REAL,release_order REAL,released_on TEXT NOT NULL DEFAULT '',edition TEXT NOT NULL DEFAULT '',custom_order REAL NOT NULL,source TEXT NOT NULL,evidence TEXT NOT NULL DEFAULT '')");
  db.prepare("INSERT INTO series(id,name,source,created_at,updated_at) VALUES('mine','我的合集','manual',1,1)").run();
  db.prepare("DELETE FROM meta WHERE key='series-schema-v2'").run();
  db.close();
  db = store.openStore(root);
  t.after(() => db.close());
  assert.deepEqual({ ...db.prepare("SELECT vndb_id,released,fetched_at,relations FROM vndb_works").get() }, { vndb_id: 'v7', released: '2000-12-29', fetched_at: 5, relations: null }, '旧资料原样保留，关系待下次补问');
  assert.deepEqual({ ...db.prepare("SELECT id,name,name_locked FROM series").get() }, { id: 'mine', name: '我的合集', name_locked: 0 });
});

test('拒收测试副本时界面给出三语说明，不直接显示错误码', () => {
  const app = fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8');
  const entry = /TEST_COPY_NOT_ADDED:\(\{zh:'([^']+)',en:'((?:[^'\\]|\\.)+)',ja:'([^']+)'\}\[locale\]\)/.exec(app);
  assert(entry, 'errorMessage 有 TEST_COPY_NOT_ADDED');
  assert.match(entry[1], /测试副本/);assert.match(entry[2], /test copy/);assert.match(entry[3], /テストコピー/);
});
