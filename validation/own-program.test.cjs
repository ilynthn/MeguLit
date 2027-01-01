// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The player's own program: renamed, edited, with more files beside it. What they pick is what starts, and the game stays known. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const learningLaunch=require('./helpers/learning-launch.cjs');
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'own-program-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true,maxRetries:5}));return d;};
function program(file,{text='',size=60000,stamp=0x46831c56}={}){const b=Buffer.alloc(size);b.write('MZ');b.writeUInt32LE(128,60);b.write('PE',128);b.writeUInt16LE(0x14c,132);b.writeUInt32LE(stamp,136);b.write(text,1000,'latin1');fs.writeFileSync(file,b);return file;}

test('a picked program is not exchanged for another one in the folder; the failure only names the other one',t=>{
 const dir=tmp(t),drm=require('../core/drm-wrap.cjs'),mine=program(path.join(dir,'mine.exe'),{text:'DMMGamePlayer'}),other=program(path.join(dir,'other.exe'));
 assert.equal(drm.plan(mine).executable,other,'found by a scan: the clean program is taken');
 const plan=drm.plan(mine,{chosen:true});
 assert.deepEqual([plan.executable,plan.launchVia,plan.changed,plan.alternatives[0]],[mine,'',false,'other.exe']);
 for(const l of ['zh','en','ja'])assert.match(drm.hint(plan,l),/mine\.exe[\s\S]*other\.exe/);
});
test('a picked starter still starts its engine program; a correction saved earlier stays',t=>{
 const dir=tmp(t),drm=require('../core/drm-wrap.cjs'),engine=program(path.join(dir,'engine.exe'),{text:'DMMGamePlayer',size:200000}),starter=program(path.join(dir,'打开游戏.exe'));
 assert.equal(drm.plan(starter,{chosen:true}).launchVia,starter);
 assert.equal(drm.plan(engine,{chosen:true}).launchVia,'');
 assert.equal(drm.plan(engine,{chosen:true,savedDrm:{kind:'dmm',from:engine,wrapped:engine},savedLaunchVia:starter}).launchVia,starter);
});
test('the program picked for a game is the one started, with learning on and off',async t=>{
 const real=require('../core/drm-wrap.cjs').plan;
 for(const playOnly of [true,false]){
  const g=learningLaunch(t,{library:{executableChosen:true}});
  program(g.exe,{text:'DMMGamePlayer'});program(path.join(g.dir,'other.exe'));
  require('../core/drm-wrap.cjs').plan.mock.mockImplementation(real);
  await g.run(playOnly);
  const call=g.start.mock.calls[0].arguments;assert.ok([call[0],...call[1]].includes(g.exe),JSON.stringify(call.slice(0,2)));
  assert.equal(JSON.stringify(call.slice(0,2)).includes('other.exe'),false);t.mock.restoreAll();
 }
});
test('a picked program may have any file name: learning is not refused, a scanned one is still checked',t=>{
 let db;t.after(()=>db.close());const root=tmp(t),{openStore}=require('../services/store.cjs');db=openStore(root);
 const {originalExecutable}=require('../services/game-language.cjs');
 for(const [i,name] of ['game_patch.exe','update.exe','ゲーム_パッチ済み.exe'].entries()){
  const dir=path.join(root,'game'+i);fs.mkdirSync(dir);const exe=program(path.join(dir,name));
  for(const chosen of [true,false]){
   const id=i+'-'+chosen;db.prepare('INSERT INTO games(id,title,executable,original) VALUES (?,?,?,?)').run(id,id,exe,JSON.stringify({library:{dir,exe,...(chosen?{executableChosen:true}:{})}}));
   assert.equal(originalExecutable(db,id,root).blocked,!chosen,name);
  }
 }
});
test('an edited and renamed program is still the same game and the same build: every layer of its seed applies',t=>{
 const P=require('../core/profiles/index.cjs'),{seeds}=require('../core/profiles/seed.cjs'),dir=tmp(t);
 const game=seeds().games.find(g=>g.key==='tsukihime-tsukibako'),build=Object.keys(game.ext.versionPrints)[0],original=P.profileFor({engine:'nscripter',title:game.match.titles[0],exeSha256:build});
 const exe=program(path.join(dir,'my own build.exe'),{stamp:parseInt(game.ext.versionPrints[build].pe.split('@')[1],16)});fs.appendFileSync(exe,'edited');fs.writeFileSync(path.join(dir,'extra.dll'),'');
 const input={engine:'nscripter',exe,folder:dir,title:game.match.titles[0],exeSha256:require('../core/game-print.cjs').exeHash(exe)},mine=P.profileFor(input);
 assert.equal(mine.gameKey,game.key);assert.equal(mine.versionMatch,'pe');
 const version=seeds().versions.get(build).settings;for(const domain of Object.keys(version))for(const key of Object.keys(version[domain]))assert.deepEqual(mine[domain][key],original[domain][key],domain+'.'+key);
 program(exe,{stamp:0x50000000});P.reload();assert.equal(P.profileFor({...input,exeSha256:'f'.repeat(64)}).versionMatch,'','another build keeps the game layer alone');
});
test('a picked program keeps its engine whatever it is called, in later runs and in the script reader’s own thread too',async t=>{
 const root=tmp(t),dir=path.join(root,'game'),exe=path.join(dir,'my_patch.exe');fs.mkdirSync(dir);
 const F=require('./helpers/engine-fixtures.cjs');
 fs.writeFileSync(exe,F.zip({'tyrano/tyrano.base.js':'x','data/scenario/first.ks':'おはようございます。[p]'},{prefix:Buffer.from('MZ')}));fs.writeFileSync(path.join(dir,'nw.pak'),'x');
 const run=code=>JSON.parse(require('node:child_process').execFileSync(process.execPath,['-e',code],{encoding:'utf8',windowsHide:true,cwd:path.join(__dirname,'..'),env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root,MEGULIT_RELAY_BASE:'off',MEGULIT_OFFLINE:'1',DIR:dir,EXE:exe},stdio:['ignore','pipe','ignore']}).trim().split('\n').at(-1));
 const look="const look=()=>require('./core/library.cjs').engineOf(process.env.DIR)?.name||'';";
 const first=run(look+"(async()=>{const before=look();await require('./services/bridge.cjs').dispatch({action:'save_game',title:'箱',executable:process.env.EXE});console.log(JSON.stringify([before,look()]));process.exit()})()");
 assert.deepEqual(first,['','TyranoScript'],'a patch nobody picked is still no game');
 const later=run(look+"(async()=>{await require('./services/bridge.cjs').dispatch({action:'launch_running'});const {Worker}=require('node:worker_threads');const w=new Worker(\"const s=require('./services/original-engines/tyrano.cjs');require('node:worker_threads').parentPort.postMessage([...s.scenes(process.env.DIR).keys()])\",{eval:true});const scenes=await new Promise((r,j)=>{w.once('message',r);w.once('error',j);});console.log(JSON.stringify([look(),scenes]));process.exit()})()");
 assert.equal(later[0],'TyranoScript');assert.ok(later[1].length,'the thread reads its script');
});
