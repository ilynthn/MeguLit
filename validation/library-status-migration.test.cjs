// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 库的状态学 Bangumi，多了「搁置」「抛弃」：旧库的状态表（CHECK 只许三个值）迁移成五个值，已标的状态一个不丢；
   迁移失败时整体回滚，旧表和旧数据原样留着 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { migrateLibraryStatuses, STATUSES } = require('../services/library-status-migration.cjs');

const oldStore = () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE library_item_statuses (item_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('unplayed','playing','finished')))");
  const add = db.prepare('INSERT INTO library_item_statuses VALUES (?, ?)');
  add.run('game:a', 'playing'); add.run('game:b', 'finished'); add.run('book:c', 'unplayed');
  return db;
};
const rows = db => db.prepare('SELECT item_id, status FROM library_item_statuses ORDER BY item_id').all().map(row => row.item_id + '=' + row.status);

test('旧库迁移：已标的三个状态原样保留，搁置和抛弃能存，迁移只做一次', () => {
  const db = oldStore();
  assert.throws(() => db.prepare('INSERT INTO library_item_statuses VALUES (?, ?)').run('game:d', 'dropped'), /CHECK/, '旧表存不进抛弃');
  assert.equal(migrateLibraryStatuses(db), true);
  assert.deepEqual(rows(db), ['book:c=unplayed', 'game:a=playing', 'game:b=finished']);
  db.prepare('INSERT INTO library_item_statuses VALUES (?, ?)').run('game:d', 'dropped');
  db.prepare('INSERT INTO library_item_statuses VALUES (?, ?)').run('game:e', 'onhold');
  assert.throws(() => db.prepare('INSERT INTO library_item_statuses VALUES (?, ?)').run('game:f', 'bogus'), /CHECK/, '别的值照样拦');
  assert.equal(migrateLibraryStatuses(db), false, '已经迁过不再做');
  assert.deepEqual(STATUSES, ['unplayed', 'playing', 'finished', 'onhold', 'dropped']);
});

test('迁移失败整体回滚：旧表和已标的状态原样留着，下次还能再迁', () => {
  const db = oldStore();
  db.exec('CREATE TABLE library_item_statuses_v2 (x)');
  assert.throws(() => migrateLibraryStatuses(db));
  assert.deepEqual(rows(db), ['book:c=unplayed', 'game:a=playing', 'game:b=finished']);
  assert.match(db.prepare("SELECT sql FROM sqlite_master WHERE name='library_item_statuses'").get().sql, /'finished'\)\)/, '还是旧表');
  db.exec('DROP TABLE library_item_statuses_v2');
  assert.equal(migrateLibraryStatuses(db), true);
  assert.deepEqual(rows(db), ['book:c=unplayed', 'game:a=playing', 'game:b=finished']);
});
