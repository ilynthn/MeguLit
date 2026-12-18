// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 库的状态学 Bangumi：想玩 / 在玩 / 玩过 / 搁置 / 抛弃（存成 unplayed / playing / finished / onhold / dropped，
   前三个就是原来的三个值，已标的作品不变）。旧表的 CHECK 只允许前三个，SQLite 改不了 CHECK：在一个事务里建新表、
   照搬旧行、删旧表、换名。任何一步失败整体回滚，旧表和已标的状态原样留着（这时新的两个状态存不进去，前三个照常），
   下次打开再试。 */
const STATUSES = ['unplayed', 'playing', 'finished', 'onhold', 'dropped'];
const CHECK = `CHECK(status IN (${STATUSES.map(status => `'${status}'`).join(',')}))`;

function migrateLibraryStatuses(db) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='library_item_statuses'").get();
  if (!row || STATUSES.every(status => row.sql.includes(`'${status}'`))) return false;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`CREATE TABLE library_item_statuses_v2 (item_id TEXT PRIMARY KEY, status TEXT NOT NULL ${CHECK});
      INSERT INTO library_item_statuses_v2(item_id, status) SELECT item_id, status FROM library_item_statuses;
      DROP TABLE library_item_statuses;
      ALTER TABLE library_item_statuses_v2 RENAME TO library_item_statuses;`);
    db.exec('COMMIT');
    return true;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}

module.exports = { STATUSES, CHECK, migrateLibraryStatuses };
