// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';/* the service it starts never reaches the real relay (tools/no-live-relay.cjs) */
/* A program the user picked for a library game in 编辑游戏 (save_game with an id) is the one 启动游戏 starts
   (services/bridge.cjs launch reads games.executable). A later folder scan that still finds the game's old folder must not
   put the scanned program back: the old folder's versions stayed in the record and matched the scan to this game. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {Library}=require('../core/library.cjs');
const {reconcile}=require('../services/library.cjs');
const store=require('../services/store.cjs');

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-chosen-exe-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const games=path.join(root,'Games'),scanned=path.join(games,'Some Game'),own=path.join(root,'Elsewhere','Some Game');
 for(const dir of [scanned,own]){fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'game.exe'),Buffer.alloc(220000));fs.writeFileSync(path.join(dir,'data.xp3'),'fixture');}
 const library=new Library({root,config:path.join(root,'data','config')});
 library.settings({folders:games});
 t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});
 const scan=async incremental=>{
  library.state=library.read();
  await library.scan(()=>{},{incremental});
  reconcile(root,library.load().games,{restoreRemoved:!incremental,confirmedFolderMatches:library.confirmedFolderMatches});
 };
 const game=()=>{const db=store.openStore(root);try{return store.games(db,root).map(g=>({id:g.id,executable:db.prepare('SELECT executable FROM games WHERE id=?').get(g.id).executable}));}finally{db.close();}};
 const save=(id,executable)=>execFileSync(process.execPath,['-e',"require('./services/bridge.cjs').dispatch(JSON.parse(process.argv[1])).then(()=>process.exit(0),e=>{console.error(e);process.exit(1);})",
  JSON.stringify({action:'save_game',id,title:'Some Game',executable})],{cwd:path.resolve(__dirname,'..'),env:{...process.env,MEGULIT_ROOT:root},stdio:'pipe'});
 return {root,scanned:path.join(scanned,'game.exe'),own:path.join(own,'game.exe'),scan,game,save};
}

test('the program picked in 编辑游戏 is still the one 启动游戏 starts after startup and manual rescans',async t=>{
 const f=fixture(t);
 await f.scan(false);
 const [before]=f.game();
 assert.equal(before.executable,f.scanned,'the scan lists the game from its scanned folder');
 f.save(before.id,f.own);
 assert.deepEqual(f.game(),[{id:before.id,executable:f.own}]);
 for(const incremental of [true,false]){
  await f.scan(incremental);
  assert.deepEqual(f.game(),[{id:before.id,executable:f.own}],(incremental?'startup':'manual')+' rescan keeps the picked program');
 }
});

test('a game the user never re-pointed keeps following the scan, and a picked program that is gone falls back to it',async t=>{
 const f=fixture(t);
 await f.scan(false);
 const [game]=f.game();
 await f.scan(false);
 assert.deepEqual(f.game(),[{id:game.id,executable:f.scanned}]);
 f.save(game.id,f.own);
 fs.rmSync(path.dirname(f.own),{recursive:true,force:true});
 await f.scan(false);
 assert.deepEqual(f.game(),[{id:game.id,executable:f.scanned}],'a picked program that no longer exists does not keep the game pointing at nothing');
});

/* User report 2026-12-31: every restart of MeguLit put another program back, and the right one had to be picked again. */
test('a game removed and added again with the right program keeps it when the startup scan prefers another one',async t=>{
 const f=fixture(t),picked=path.join(path.dirname(f.scanned),'play.exe');
 fs.writeFileSync(picked,Buffer.alloc(90000));
 await f.scan(false);
 const [listed]=f.game();assert.equal(listed.executable,f.scanned);
 const db=store.openStore(f.root);try{db.prepare('UPDATE games SET removed_at=1').run();}finally{db.close();}
 f.save(undefined,picked);
 assert.deepEqual(f.game(),[{id:listed.id,executable:picked}]);
 for(const incremental of [true,false]){
  await f.scan(incremental);
  assert.deepEqual(f.game(),[{id:listed.id,executable:picked}]);
 }
});

test('a program picked on a disc that is not in the drive now is still the choice for its game',t=>{
 const f=fixture(t),absent=[...'QRSTUVWXYZ'].map(letter=>letter+':\\').find(drive=>!fs.existsSync(drive));
 if(!absent)return t.skip('every drive letter is in use');
 const dir=path.dirname(f.scanned),item={key:'k1',title:'Some Game',exe:f.scanned,dir,source:'folder',variants:[]},disc=path.join(absent,'game.exe');
 reconcile(f.root,[item]);
 const db=store.openStore(f.root);
 try{const row=db.prepare('SELECT id,original FROM games').get(),original=JSON.parse(row.original);original.library.executableChosen=true;original.library.exe=disc;
  db.prepare('UPDATE games SET executable=?,original=? WHERE id=?').run(disc,JSON.stringify(original),row.id);}finally{db.close();}
 reconcile(f.root,[item]);
 assert.deepEqual(f.game().map(g=>g.executable),[disc]);
});

test('picking another program forgets the launcher worked out for the previous one',()=>{
 const {choose}=require('../services/library.cjs'),game='C:\\g\\game.exe',clean='C:\\g\\game2.exe';
 const replaced={exe:clean,launchVia:'',drm:{kind:'softdenchi',wrapped:game,from:game}};
 assert.equal(choose(replaced,clean,clean).drm.from,game,'only the title was edited');
 const again=choose(replaced,clean,game);assert.equal(again.drmKept,true,'the program MeguLit replaced was picked again: start it as it is');assert.equal(again.drm,undefined);
 const other=choose({exe:game,launchVia:'C:\\g\\a.exe',drm:{wrapped:game,from:game}},game,'C:\\g\\b.exe');
 assert.equal(other.launchVia,undefined);assert.equal(other.drm,undefined);assert.equal(other.drmKept,undefined);
});
