// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// node tools/library-logos.cjs <library root> [--refresh]
// Only the local logo cache is writable. Never open a game or modify the library.
const fs = require('node:fs');
const path = require('node:path');
const marks = require('../services/work-logo.cjs');

function libraryKeys(db,root) {
  const wanted = new Set();
  for (const row of db.prepare('SELECT * FROM games WHERE removed_at IS NULL').iterate()) {
    let original;
    try { original = JSON.parse(row.original || '{}'); } catch { continue; }
    const identity = require('../services/game-detail.cjs').workIdentity(root,row,original || {});
    wanted.add(marks.workKey(identity.vndbId));
  }
  for (const row of db.prepare("SELECT id FROM novels WHERE status='active'").iterate()) wanted.add(marks.bookKey(root,row.id));
  wanted.delete('');
  return wanted;
}

async function warm(root,keys,options={}) {
  let found = 0;
  for (const key of keys) if (await marks.resolve(root,key,options)) found++;
  return {identified:keys.size,found,unmatched:keys.size-found};
}

if (require.main === module) {
  const [root,flag] = process.argv.slice(2);
  if (!root || (flag && flag !== '--refresh')) throw Error('node tools/library-logos.cjs <root> [--refresh]');
  const db = new (require('node:sqlite').DatabaseSync)(path.join(root,'data','megulit.sqlite'),{readOnly:true});
  let keys;
  try { keys = libraryKeys(db,root); } finally { db.close(); }
  warm(root,keys,{refresh:flag === '--refresh'}).then(console.log);
}
module.exports = {libraryKeys,warm};
