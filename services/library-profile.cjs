// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {seedFor}=require('../core/library-title.cjs');

function forGame(row,original){
 const profile=original.runtimeProfile;
 return profile&&profile.executable===row.executable?profile:null;
}

function remember(root,exe,profile,inputEngine){
 if(!exe||!profile.engine||profile.engine==='unknown'||profile.match==='none')return;
 const db=require('./store.cjs').openStore(root);
 try{
  const game=require('./library.cjs').activeGameForProgram(db,exe);
  if(!game)return;
  const original=JSON.parse(game.original||'{}');
  const engine=require('../core/profiles/index.cjs').engineId(inputEngine)===profile.engine?inputEngine:profile.engine;
  const confirmed={executable:game.executable,engine,gameKey:profile.gameKey,layers:profile.layers};
  if(JSON.stringify(original.runtimeProfile)===JSON.stringify(confirmed))return;
  db.prepare("UPDATE games SET original=json_set(original,'$.runtimeProfile',json(?)) WHERE id=?").run(JSON.stringify(confirmed),game.id);
  return game.id;
 }finally{db.close();}
}

function seedVndb(root,row,original,exeSha256){
 const profile=forGame(row,original);
 const matched=profile&&require('../core/profiles/index.cjs').games().find(g=>g.seed&&g.key===profile.gameKey);
 const seed=matched||seedFor({executable:row.executable,title:row.title,engine:profile?.engine||original.library?.engine,
  exeSha256:exeSha256??require('../core/auto-profile.cjs').exeKeySync(root,row.executable)});
 const id=[seed?.prints?.vndb,seed?.ext?.adapter?.vndb].find(v=>/^v[1-9]\d*$/i.test(v||''));
 return id?.toLowerCase()||'';
}
module.exports={forGame,remember,seedVndb};
