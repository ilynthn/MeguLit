// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('作品库：标记状态中英日三语，单选和混选都区分未标记与未开始', async () => {
  const { STATUS_KEYS, libraryStatusName } = await import('../web/library-items.js');
  for (const [locale, game, book, mixed] of [['zh', '在玩', '在读', '在看'], ['en', 'Playing', 'Reading', 'In progress'], ['ja', 'プレイ中', '読書中', '進行中']]) {
    assert.deepEqual(['game', 'book', 'mixed'].map(type => libraryStatusName('playing', locale, type)), [game, book, mixed]);
    for (const type of ['game', 'book', 'mixed']) {
      const names = [null, ...STATUS_KEYS].map(status => libraryStatusName(status, locale, type));
      assert.equal(new Set(names).size, STATUS_KEYS.length + 1);
      assert.ok(names.every(Boolean));
    }
  }
});

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-item-actions-'));
  const before = process.env.MEGULIT_ROOT;
  process.env.MEGULIT_ROOT = root;
  const bridgePath = require.resolve('../services/bridge.cjs');
  delete require.cache[bridgePath];
  const { dispatch } = require(bridgePath);
  const store = require('../services/store.cjs'), library = require('../services/novel/library.cjs');
  let db = store.openStore(root);
  t.after(() => {
    db.close();
    delete require.cache[bridgePath];
    if (before === undefined) delete process.env.MEGULIT_ROOT; else process.env.MEGULIT_ROOT = before;
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const file = relative => {
    const name = path.join(root, relative);
    fs.mkdirSync(path.dirname(name), { recursive: true });
    fs.writeFileSync(name, '');
    return name;
  };
  const exe = file('game = sample, 1/play.exe'), book = file('stories/first.epub');
  db.prepare("INSERT INTO games(id,title,executable,status,last_launched_at) VALUES('a','A',?,'active',123)").run(exe);
  db.prepare("INSERT INTO novels(id,title,local_path,added_at,last_opened_at) VALUES('a','B',?,10,20)").run(book);
  db.prepare("INSERT INTO novel_progress(novel_id,percent,updated_at) VALUES('a',0.42,20)").run();
  const games = () => store.games(db, root), books = () => library.shelf(db, root).books;
  const reopen = () => { db.close(); db = store.openStore(root); };
  return { root, db, exe, book, dispatch, file, games, books, reopen };
}

test('作品库：旧库不回填，游戏和书同号也能分别标记和混选批量标记，重开后保留且不动原来的进度', async t => {
  const { root, db, dispatch, games, books, reopen } = fixture(t);
  const { bookItem } = await import('../web/library-items.js');
  const mark = (items, status) => dispatch({ action: 'library_set_status', items, status });
  const state = () => [games()[0].libraryStatus, bookItem(books()[0]).libraryStatus];
  const before = () => ['games', 'novels', 'novel_progress'].map(table => db.prepare('SELECT * FROM ' + table).all());
  const original = before();
  db.exec('DROP TABLE IF EXISTS library_item_statuses');
  const upgraded = require('../services/store.cjs').openStore(root);
  upgraded.close();
  assert.deepEqual(state(), [null, null]);
  assert.deepEqual(db.prepare('SELECT * FROM library_item_statuses').all(), []);
  await mark(['game:a'], 'unplayed');
  assert.deepEqual(state(), ['unplayed', null]);
  await mark(['book:a'], 'finished');
  assert.deepEqual(state(), ['unplayed', 'finished']);
  assert.deepEqual(await mark(['game:a', 'book:a', 'book:a'], 'playing'), { count: 2, status: 'playing' });
  assert.deepEqual(before(), original);
  reopen();
  assert.deepEqual(state(), ['playing', 'playing']);
  assert.equal(books()[0].progress.percent, 0.42);
});

test('作品库：状态或成员非法、已移除或写入中断时整批回滚，保留上次标记', async t => {
  const { db, dispatch, games, books } = fixture(t);
  const mark = (items, status = 'finished') => dispatch({ action: 'library_set_status', items, status });
  await mark(['game:a'], 'playing');
  db.exec("INSERT INTO games(id,title,removed_at) VALUES('gone','C',1); INSERT INTO novels(id,title,source,added_at) VALUES('preview','D','hosted-preview',1)");
  for (const bad of ['novel:a', {}, 'game:', 'book:missing', 'book:preview', 'game:gone', 'game:a\n']) {
    await assert.rejects(mark(['game:a', bad]), /LIBRARY_ITEM_(INVALID|MISSING)/);
  }
  for (const invalid of [[], null, Array(5001).fill('game:a')]) await assert.rejects(mark(invalid), /LIBRARY_STATUS_INVALID/);
  await assert.rejects(mark(['game:a'], 'active'), /LIBRARY_STATUS_INVALID/);
  db.exec("CREATE TRIGGER fail_save BEFORE INSERT ON library_item_statuses WHEN NEW.item_id='book:a' BEGIN SELECT RAISE(ABORT,'DISK_FULL'); END");
  await assert.rejects(mark(['game:a', 'book:a']), /DISK_FULL/);
  assert.equal(games()[0].libraryStatus, 'playing');
  assert.equal(books()[0].libraryStatus, null);
});

test('作品库：只打开数据库里的本机目录，支持文件、漫画目录和旧 PDF。文件失效或打开失败不会改记录', async t => {
  const { root, db, exe, book, dispatch, file, games, books } = fixture(t);
  const opened = [];
  let fail = false;
  t.mock.method(require('../core/explorer.cjs'), 'open', folder => {
    opened.push(folder);
    const child = new EventEmitter();
    process.nextTick(() => fail ? child.emit('error', Error(folder)) : child.emit('spawn'));
    return child;
  });
  const open = item => dispatch({ action: 'library_open_directory', item, path: path.join(root, 'ignored') });
  const add = (id, local, source, format) => db.prepare('INSERT INTO novels(id,title,local_path,source,original,added_at) VALUES(?,?,?,?,?,1)').run(id, id, local, source, JSON.stringify({ format }));
  const comic = path.dirname(file('pages/1.jpg')), legacyId = 'novel-1234567890abcdef';
  const legacy = file('data/novel-assets/' + legacyId + '/document.pdf');
  add('comic', comic, 'local', 'comic');
  add(legacyId, '', 'local', 'pdf');
  add('remote', book, 'syosetu', '');
  add('missing', book + '.epub', 'local', 'epub');
  add('relative', 'test.epub', 'local', 'epub');
  add('url', pathToFileURL(book).href, 'local', 'epub');
  add('unc', '\\\\example.invalid\\books\\test.epub', 'local', 'epub');
  assert.equal(games()[0].canOpenDirectory, true);
  assert.deepEqual(books().filter(b => b.canOpenDirectory).map(b => b.id).sort(), ['a', 'comic', legacyId]);
  for (const key of ['game:a', 'book:a', 'book:comic', 'book:' + legacyId]) assert.deepEqual(await open(key), { opened: true });
  assert.deepEqual(opened, [path.dirname(exe), path.dirname(book), comic, path.dirname(legacy)].map(name => fs.realpathSync(name)));
  fs.unlinkSync(exe);
  assert.equal(games()[0].canOpenDirectory, false);
  for (const id of ['game:a', 'book:remote', 'book:missing', 'book:relative', 'book:url', 'book:unc']) await assert.rejects(open(id), /LIBRARY_DIRECTORY_MISSING/);
  await assert.rejects(open('game:absent'), /LIBRARY_ITEM_MISSING/);
  await assert.rejects(open(book), /LIBRARY_ITEM_INVALID/);
  assert.equal(opened.length, 4);
  fail = true;
  await assert.rejects(open('book:a'), { message: 'LIBRARY_DIRECTORY_OPEN_FAILED' });
  assert.equal(db.prepare("SELECT local_path FROM novels WHERE id='a'").get().local_path, book);
});
