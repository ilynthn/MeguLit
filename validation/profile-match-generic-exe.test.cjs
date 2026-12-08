// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A program name that every game of an engine has (cmvs32.exe / cmvs64.exe of CMVS, SiglusEngine_Steam.exe of the Steam Siglus
   builds) counted as a distinctive program name. A seed that lists it scored as much on the name alone as another work's own
   seed on its title, and the first seed in the list won: ハピメア was given アマツツミ's settings, and a game with no seed at
   all was given another work's (a Siglus Steam game: CLANNAD's). A program name unrelated games share is a weak sign only
   (core/profiles/index.cjs GENERIC_EXE). */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs');
/* as services/reader.cjs applyGameProfile asks: the library title, the program, the detected engine */
const ask=(engine,exe,title)=>Profiles.profileFor({engine,exe:'X:/games/somewhere/'+exe,title,folder:'X:/games/somewhere'});

test('CMVS: a game is matched by its own title, not by the program name every CMVS game has',()=>{
 for(const exe of ['cmvs32.exe','cmvs64.exe'])assert.equal(ask('cmvs',exe,'ハピメア').gameKey,'hapymaher',exe);
 assert.equal(ask('cmvs','cmvs32.exe','アマツツミ').gameKey,'amatsutsumi','a work whose seed lists the program is still found by its title');
 assert.equal(ask('cmvs','cmvs32.exe','アオイトリ').gameKey,'aoi-tori');
});

test('CMVS: a game without a seed gets no other work\'s seed',()=>{
 const unknown=ask('cmvs','cmvs32.exe','まだ適配していない作品');
 assert.match(unknown.gameKey,/^auto-/);assert.equal(unknown.seedStatus||'','','no seed layer');
});

test('Siglus on Steam: each work keeps its own seed, a game without one gets no other work\'s',()=>{
 assert.equal(ask('siglus','SiglusEngine_Steam.exe','Summer Pockets').gameKey,'summer-pockets');
 assert.equal(ask('siglus','SiglusEngine_Steam.exe','CLANNAD').gameKey,'clannad');
 const unknown=ask('siglus','SiglusEngine_Steam.exe','まだ適配していない作品');
 assert.match(unknown.gameKey,/^auto-/,'not CLANNAD\'s seed');assert.equal(unknown.seedStatus||'','','no seed layer');
});

test('the program\'s hash still names the exact build whatever the title says',()=>{
 for(const key of ['aoi-tori','clannad']){
  const g=Profiles.games().find(x=>x.key===key),sha=g?.match?.exeSha256?.[0];assert.ok(sha,key);
  assert.equal(Profiles.profileFor({engine:g.engine,exe:'X:/games/somewhere/'+g.match.exe[0],title:'別の題名',folder:'X:/games/somewhere',exeSha256:sha}).gameKey,key);
 }
});

test('every program name that seeds of different works list is a weak sign',()=>{
 /* the same scan the review asked for: a name listed by the seeds of two or more different works (different VNDB ids) cannot
    tell them apart. Two entries of one work (月姫 v1.4 / v1.6) are not different works. */
 const SERIES={
  /* 時計仕掛けのレイライン parts 2 and 3: one publisher's launcher name for two parts of one series, both KiriKiri; no unrelated
     game has it, so it stays a strong sign and the title decides between the two */
  'ley-line4.exe':['tokei-jikake-no-leyline-2','tokei-jikake-no-leyline-3'],
 };
 const by=new Map();
 for(const g of Profiles.games())for(const e of g.match?.exe||[]){const k=String(e).toLowerCase(),w=String(g.match?.prints?.vndb||g.key);if(!by.has(k))by.set(k,new Map());by.get(k).set(w,g.key);}
 const shared=[...by].filter(([,works])=>works.size>=2).map(([name,works])=>[name,[...works.values()].sort()]);
 assert.ok(shared.some(([name])=>name==='cmvs32.exe')&&shared.some(([name])=>name==='siglusengine_steam.exe'),'the scan sees the two names of this fix');
 for(const [name,keys] of shared){
  if(SERIES[name]){assert.deepEqual(keys,SERIES[name],name);continue;}
  assert.ok(Profiles.GENERIC_EXE.has(name),name+' is listed by '+keys.join(', ')+': add it to GENERIC_EXE');
 }
 for(const exe of ['cmvs32.exe','cmvs64.exe','cmvs.exe','siglusengine_steam.exe'])assert.ok(Profiles.GENERIC_EXE.has(exe),exe);
});
