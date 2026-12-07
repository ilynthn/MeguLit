// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
/* The home / library model with a big library (docs/perf-baseline.md, page.home: 2000 games took 3.5-13 s per request).
   Every game's work was judged two or three times per request, each time with a dozen file-system calls (the program, the
   exe-hashes.json read and parsed again, three failed steam_appid.txt reads) and 120 seed scores that hashed the title
   again per seed; the learned-word count scanned every example once per game. Now the work is judged once per request,
   each file is asked once per home computation (core/request-cache.cjs), and the count uses an index. The answers are the
   same, and outside a home computation every call asks the disk again. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');

function fixture(t,count){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-home-speed-'));process.env.MEGULIT_ROOT=root;
 const store=require('../services/store.cjs'),db=store.openStore(root);
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 const add=db.prepare('INSERT INTO games(id,title,executable,original) VALUES(?,?,?,?)');
 for(let i=1;i<=count;i++){const dir=path.join(root,'games','Game'+i);fs.mkdirSync(dir,{recursive:true});const exe=path.join(dir,'game'+i+'.exe');fs.writeFileSync(exe,'MZ'+i);
  add.run('game-'+i,'テスト '+i,exe,JSON.stringify({library:{engine:i%2?'KiriKiri':'Siglus'}}));}
 return {root,db,store};
}

test('a home request asks the disk a bounded number of times per game (was a dozen and more)',async t=>{
 const {root,db,store}=fixture(t,200);
 store.home(db,root);/* modules loaded, as in a running service */
 let calls=0;for(const name of ['statSync','existsSync','readFileSync','lstatSync','accessSync']){const real=fs[name];t.mock.method(fs,name,function(...a){calls++;return real.apply(this,a);});}
 const model=store.home(db,root);
 assert.equal(model.games.length,200);
 assert.ok(model.games.every(g=>g.available===true),'every program is on disk, so every game can start');
 t.diagnostic('file-system calls per game: '+(calls/200).toFixed(1));assert.ok(calls/200<=4,'file-system calls per game: '+(calls/200).toFixed(1));
});

test('a home request judges each game\'s work once for refreshInBackground and the model together',async t=>{
 const {root,db,store}=fixture(t,30);
 const profiles=require('../core/profiles/index.cjs'),{dispatch}=require('../services/bridge.cjs');
 await dispatch({action:'home'},null);/* modules loaded, as in a running service */
 const real=profiles.findGame;let searches=0;t.mock.method(profiles,'findGame',function(...a){searches++;return real.apply(this,a);});
 const model=await dispatch({action:'home'},null);
 assert.equal(model.games.length,30);
 assert.equal(searches,30,'one seed search per game for the whole home request (refreshInBackground, games(), pending())');
});

/* CI (2026-12-08): a first version kept the answers until the next turn of the event loop. An async flow that only awaits
   promises (GameEnrichment.ensure with a stubbed fetch, game-enrichment-refresh.test.cjs) stayed in that turn, so after it
   rewrote the program its next check still saw the old size and time. Answers are now kept only inside one home computation. */
test('outside a home request a file that changes is read anew at once, also within one turn of the event loop',async t=>{
 const {root,db,store}=fixture(t,3);const ap=require('../core/auto-profile.cjs'),steam=require('../core/steam-owned.cjs');
 const exe=db.prepare("SELECT executable FROM games WHERE id='game-1'").get().executable,file=path.join(root,'data','config','exe-hashes.json');
 const keyOf=()=>{const st=fs.statSync(exe);return path.resolve(exe).toLowerCase()+'|'+st.size+'|'+Math.floor(st.mtimeMs);};
 fs.mkdirSync(path.dirname(file),{recursive:true});
 assert.equal(ap.exeKeySync(root,exe),'');
 fs.writeFileSync(file,JSON.stringify({[keyOf()]:'ab'.repeat(32)}));await Promise.resolve();
 assert.equal(ap.exeKeySync(root,exe),'ab'.repeat(32),'the written hash');
 /* the program replaced (another size): its old hash no longer applies */
 fs.writeFileSync(exe,'MZ a longer program');await Promise.resolve();
 assert.equal(ap.exeKeySync(root,exe),'','the replaced program has no hash yet');
 fs.writeFileSync(file,JSON.stringify({[keyOf()]:'cd'.repeat(32)}));
 assert.equal(ap.exeKeySync(root,exe),'cd'.repeat(32),'a rewritten hash file is parsed again');
 /* steam_appid.txt appearing, and a program removed, between two calls of one task */
 assert.equal(steam.steamOf(exe),null);fs.writeFileSync(path.join(path.dirname(exe),'steam_appid.txt'),'1234567');
 assert.deepEqual(steam.steamOf(exe),{appid:'1234567',installed:false,steamapps:''});
 assert.equal(store.home(db,root).games.find(g=>g.id==='game-2').available,true);
 fs.rmSync(db.prepare("SELECT executable FROM games WHERE id='game-2'").get().executable);await Promise.resolve();
 assert.equal(store.home(db,root).games.find(g=>g.id==='game-2').available,false,'the next home model sees the program gone');
});

test('inside one home computation a file is asked once, and the answer is dropped when it ends',t=>{
 const {db}=fixture(t,1);const steam=require('../core/steam-owned.cjs'),cache=require('../core/request-cache.cjs');
 const exe=db.prepare("SELECT executable FROM games WHERE id='game-1'").get().executable;
 cache.within(()=>{assert.equal(steam.steamOf(exe),null);fs.writeFileSync(path.join(path.dirname(exe),'steam_appid.txt'),'7654321');assert.equal(steam.steamOf(exe),null,'shared within the computation');});
 assert.equal(steam.steamOf(exe).appid,'7654321','dropped when the computation ends');
});

test('learned words per game are counted as before',async t=>{
 const {root,db,store}=fixture(t,3);
 const v=db.prepare('INSERT INTO vocabulary(spelling,reading,definitions,created_at,original) VALUES(?,?,?,?,?)'),x=db.prepare('INSERT INTO examples(word_id,game_id,text,original) VALUES(?,?,?,?)');
 const w1=v.run('言葉','ことば','[]',1,'{}').lastInsertRowid,w2=v.run('約束','やくそく','[]',2,'{}').lastInsertRowid;
 x.run(w1,'game-1','a','{}');x.run(w1,'game-1','b','{}');x.run(w2,'game-1','c','{}');x.run(w2,'game-2','d','{}');x.run(999,'game-2','e','{}');/* a deleted word is not counted */
 const by=Object.fromEntries(store.home(db,root).games.map(g=>[g.id,g.learnedWords]));
 assert.deepEqual(by,{'game-1':2,'game-2':1,'game-3':0});
 assert.ok(db.prepare("EXPLAIN QUERY PLAN SELECT COUNT(DISTINCT e.word_id) FROM examples e JOIN vocabulary v ON v.id=e.word_id WHERE e.game_id=?").all('game-1').some(r=>/examples_by_game/.test(r.detail)),'the count reads the game_id index');
});

test('seed matching gives the same game with the title hashed once per search',()=>{
 const P=require('../core/profiles/index.cjs');
 const hit=P.findGame({title:'ディスコード！',engine:'advhd',exe:'C:\\x\\AdvHD.exe'});
 assert.equal(hit?.game.key,'discord-under-the-moon');
 const print=require('../core/game-print.cjs').titleHash('ディスコード！');
 const given=P.findGame({title:'ディスコード！',engine:'advhd',exe:'C:\\x\\AdvHD.exe',prints:{title:print}});
 assert.deepEqual({key:given.game.key,score:given.score,why:given.why},{key:hit.game.key,score:hit.score,why:hit.why});
 assert.ok(hit.why.includes('title'),hit.why.join());
 /* names outside the alias table still resolve, and a missing name stays empty */
 assert.equal(P.engineId('KiriKiri Z'),'kirikiri');assert.equal(P.engineId(''),'');assert.equal(P.engineId(undefined),'');
});
