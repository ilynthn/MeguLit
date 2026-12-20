// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';/* the service it starts never reaches the real relay (tools/no-live-relay.cjs) */
/* 2026-12-19 (owner: the library scan reported one new game on every pass). A Japanese original imported into a Steam
   edition leaves two library rows on one program: the Steam game now starts the imported program, and the original's
   folder row (library.originalFor) is its source. The scan of that folder found two rows on the program, called the match
   ambiguous and added a third row, which the dedupe pass then folded away again: each scan pass "added" a game and left
   one more dead row behind. The scanned folder's own row (same scanner key and folder) is the one the scan updates.
   Every pass also counted each matched game as updated, so the network pass queued all online details again on each start. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {reconcile}=require('../services/library.cjs');
const store=require('../services/store.cjs');

test('a folder whose program another game also starts is one game, scan after scan',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-shared-program-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'Games','Original'),steamDir=path.join(root,'Steam','Edition'),exe=path.join(dir,'game.exe');
 for(const d of [dir,steamDir])fs.mkdirSync(d,{recursive:true});
 fs.writeFileSync(exe,Buffer.alloc(220000));fs.writeFileSync(path.join(steamDir,'steam.exe'),Buffer.alloc(220000));
 const db=store.openStore(root);
 try{
  const add=db.prepare('INSERT INTO games(id,title,executable,source,original) VALUES (?,?,?,?,?)');
  add.run('game-steam','Edition',exe,'steam',JSON.stringify({library:{key:'steam-key',source:'steam',appid:'1',dir:steamDir,exe,vndbId:'v1',originalExecutableVerified:true}}));
  add.run('game-source','Original',exe,'folder',JSON.stringify({library:{key:'folder-key',source:'folder',dir,exe,vndbId:'v1',originalFor:'game-steam'}}));
 }finally{db.close();}
 const item={key:'folder-key',source:'folder',title:'Original',names:['Original'],dir,exe,vndbId:'v1',engine:'Test'};
 const rows=()=>{const d=store.openStore(root);try{return d.prepare('SELECT id,removed_at FROM games ORDER BY id').all().map(r=>({...r}));}finally{d.close();}};
 for(let pass=1;pass<=3;pass++){
  const result=reconcile(root,[item],{});
  assert.equal(result.added,0,`scan pass ${pass} adds no game`);
  if(pass>1)assert.equal(result.updated,0,`scan pass ${pass} finds the games as they were and reports no change`);
  assert.deepEqual(rows(),[{id:'game-source',removed_at:null},{id:'game-steam',removed_at:null}],`scan pass ${pass} leaves the two games and no extra row`);
 }
});
