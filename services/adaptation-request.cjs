// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const library=require('../core/library.cjs');
function context(reader) {
  const exe=reader?.gameExe,style=reader?.gal?.styleSync;
  let row,detected,known;
  try {
    if (exe) detected=library.engineOf(path.dirname(exe));
    if (reader?.gameId) {
      const db=require('./store.cjs').openStore(reader.root);
      try { row=db.prepare('SELECT title,original FROM games WHERE id=? AND removed_at IS NULL').get(reader.gameId); }
      finally { db.close(); }
      known=JSON.parse(row?.original||'{}').library;
    }
  } catch {}
  const engine=detected?.name||known?.engine||'';
  return {tab:'game',gameId:reader?.gameId||null,title:row?.title||style?.gameName||'',
    exeHash:style?.profileKey||'',engine,engineRecognized:!!engine&&!detected?.generic,
    hookState:known?.hook==='verified'?'verified':detected?library.hookState(detected):known?.hook||'unknown'};
}
module.exports={context};
