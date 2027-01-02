// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23: a 32-bit Ren'Py game could not be started from MeguLit (GAME_PROCESS_EXITED) though a double click worked. Its root
   program ends with code 0 within 0.1 s; the game is another program of the same name under lib\. The real launch() and the real
   window wait run here over a made-up process table. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');

test('a start whose program only starts the game and ends',async t=>{
 const s=require('./helpers/learning-launch.cjs')(t);
 s.wait.mock.restore();s.start.mock.restore();
 const processes=require('../services/game-process.cjs'),readiness=require('../services/game-readiness.cjs'),library=require('../services/library.cjs');
 const engine=path.join(s.dir,'lib','windows-i686','Game.exe'),updater=path.join(s.dir,'Update.exe');
 fs.mkdirSync(path.dirname(engine),{recursive:true});fs.writeFileSync(engine,'the same engine program in every game');fs.writeFileSync(updater,'x');
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(require('../services/store.cjs').SCHEMA);
 db.prepare('INSERT INTO games(id,title,executable,original) VALUES (?,?,?,?)').run('g','Game',s.exe,JSON.stringify({library:{localeMode:'off'}}));
 s.mock('services/adapt-components','start',()=>null);
 s.mock('core/glyph-dots','earlyStart',()=>null);

 let table=[],child,log;
 const at=()=>Date.now();
 t.mock.method(processes,'gameProcesses',async(_,exe)=>table.filter(p=>p.image===exe).map(p=>({pid:p.pid,visible:p.visible===true,started:String(p.started)})));
 const list=processes.processList;t.after(()=>{processes.processList=list;});
 processes.processList=async()=>{log.push('list');return table.map(({pid,ppid,started,image})=>({pid,ppid,started,image}));};
 const running=t.mock.method(processes,'gameProcess',async(_,exe)=>table.some(p=>p.image===exe)?'focused':'absent');
 t.mock.method(readiness,'startProcess',async file=>{log.push('start '+path.basename(file));child={pid:700,exit:null};after(child);return child;});
 let after=()=>{};
 const runtime={bindGeneration:0,prepareGame(exe){this.bindGeneration++;log.push('expect '+path.relative(s.dir,exe));},
  bindLaunched(pid){log.push('bind '+pid);},library:()=>({locale:{async launch(){log.push('japanese locale');return {gamePid:900,started:1};}}}),reader:null};
 const {launch}=require('../services/bridge.cjs');
 const run=async scene=>{log=[];after=scene;return launch(db,'g',runtime,false,{});};
 const ends=(c,code)=>setTimeout(()=>{table=table.filter(p=>p.pid!==c.pid);c.exit={code,signal:null};},80);

 await t.test('the program it started is the game: its window is waited for and bound, no second start in the Japanese locale',async()=>{
  const result=await run(c=>{
   table=[{pid:700,ppid:1,started:at(),image:s.exe}];ends(c,0);
   setTimeout(()=>table.push({pid:701,ppid:700,started:at(),image:engine}),40);
   setTimeout(()=>{table.find(p=>p.pid===701).visible=true;},1500);
  });
  assert.equal(result.action,'launched');
  assert.equal(log.at(-1),'bind 701');
  assert.equal(log.filter(x=>x.startsWith('expect')).at(-1),'expect '+path.relative(s.dir,engine));
  assert.equal(log.includes('japanese locale'),false);
 });
 await t.test('that process is still the work on record: its library row, its folder, its settings',()=>{
  const H=require('../core/game-handoff.cjs'),sha=f=>require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  assert.equal(H.recordOf(s.root,engine),s.exe);
  assert.equal(library.activeGameForProgram(db,H.recordOf(s.root,engine)).id,'g');
  assert.equal(H.recordHash(s.root,engine),sha(s.exe));
  assert.equal(H.recordHash(s.root,s.exe),'','an ordinary program keeps its own hash');
  H.forget(s.root,engine);assert.equal(H.recordOf(s.root,engine),'','started as an entry of its own, it is itself');
  H.remember(s.root,engine,s.exe);
 });
 await t.test('the reader reads the engine, the fonts and the text source from the folder of the program on record',async()=>{
  const H=require('../core/game-handoff.cjs'),{exePath}=require('../core/game-fonts.cjs'),faked=processes.processList,found=process.env.PATH;
  /* 2027-01-02: on a busy PC PowerShell did not start in time and the game had no folder */
  processes.processList=list;process.env.PATH='';t.after(()=>{process.env.PATH=found;});
  assert.equal(await exePath(process.pid),fs.realpathSync(process.execPath));
  H.remember(s.root,fs.realpathSync(process.execPath),s.exe);
  assert.equal(await exePath(process.pid),s.exe);
  assert.deepEqual(H.programsOf(s.root,s.exe).length,2);
  H.forget(s.root,process.execPath);processes.processList=faked;process.env.PATH=found;
 });
 await t.test('started again while it runs: the running game comes to the front, no second copy',async()=>{
  const result=await run(()=>{});
  assert.equal(result.action,'focused');
  assert.equal(log.some(x=>x.startsWith('start')),false);
  assert.equal(log.at(-1),'bind 701');
 });
 table=[];
 await t.test('nothing was started: as before, one more try in the Japanese locale',async()=>{
  await run(c=>{table=[{pid:700,ppid:1,started:at(),image:s.exe}];ends(c,0);});
  assert.equal(log.includes('japanese locale'),true);assert.equal(log.at(-1),'bind 900');
 });
 await t.test('a program of the folder that was already open is not the game',async()=>{
  await run(c=>{table=[{pid:55,ppid:700,started:at()-60000,image:updater,visible:true},{pid:700,ppid:1,started:at(),image:s.exe}];ends(c,0);});
  assert.equal(log.includes('japanese locale'),true);assert.equal(log.at(-1),'bind 900');
 });
 await t.test('ended with code 3: nobody looks for another program',async()=>{
  await run(c=>{table=[{pid:700,ppid:1,started:at(),image:s.exe},{pid:701,ppid:700,started:at(),image:engine,visible:true}];ends(c,3);});
  assert.equal(log.includes('list'),false);assert.equal(log.at(-1),'bind 900');
 });
 await t.test('it had a window of its own: nobody looks for another program',async()=>{
  table=[];
  await run(c=>{table=[{pid:700,ppid:1,started:at(),image:s.exe,visible:true}];
   setTimeout(()=>{table=[{pid:701,ppid:700,started:at(),image:engine,visible:true}];c.exit={code:0,signal:null};},400);});
  assert.equal(log.includes('list'),false);assert.equal(log.at(-1),'bind 900');
 });
 /* 2027-01-02 (ほたるゆき: hotaruyuki.exe shows its buttons, 「ゲーム開始」 starts data\hotaru.exe and the launcher ends): the game ran without the reader */
 s.mock('services/process-gone','watchGone',pid=>()=>table.some(p=>p.pid===pid)?null:0);
 const until=async(what,ms=9000)=>{for(const end=Date.now()+ms;Date.now()<end;){if(what())return true;await new Promise(r=>setTimeout(r,50));}return false;};
 const launcher=async()=>{table=[];require('../core/game-handoff.cjs').forget(s.root,engine);const result=await run(()=>{table=[{pid:700,ppid:1,started:at(),image:s.exe,visible:true}];});
  assert.equal(result.action,'launched');assert.equal(log.at(-1),'bind 700');assert.equal(log.includes('list'),false);};
 await t.test('a launcher with a window: the game its button starts is followed when the launcher has ended',async()=>{
  await launcher();await new Promise(r=>setTimeout(r,1200));assert.equal(log.includes('list'),false,'nothing is listed while the launcher stands there');
  table=[{pid:701,ppid:700,started:at(),image:engine}];setTimeout(()=>{const p=table.find(p=>p.pid===701);if(p)p.visible=true;},1500);
  assert.ok(await until(()=>log.at(-1)==='bind 701'),log.join(', '));
  assert.equal(log.filter(x=>x.startsWith('expect')).at(-1),'expect '+path.relative(s.dir,engine));
  /* the first try in the real game: the launcher is a program of another engine, and the game was read, hidden and placed as that one */
  const H=require('../core/game-handoff.cjs');assert.equal(library.activeGameForProgram(db,engine).id,'g','still the work on record');
  assert.equal(H.recordOf(s.root,engine),'','its folder is its own');assert.equal(H.recordHash(s.root,engine),'','so are its engine and its settings');
  assert.deepEqual(H.programsOf(s.root,s.exe).includes(engine),true,'found again when it runs already');
 });
 await t.test('the game was closed: a tool it leaves behind without a window, its updater and another copy of itself are not taken for the game',async()=>{
  await launcher();const before=log.length;
  table=[{pid:701,ppid:700,started:at(),image:engine},{pid:702,ppid:700,started:at(),image:updater,visible:true},{pid:703,ppid:700,started:at(),image:s.exe,visible:true}];
  assert.ok(await until(()=>log.filter(x=>x==='list').length>=3));
  assert.deepEqual(log.slice(before).filter(x=>x!=='list'),[]);assert.equal(require('../core/game-handoff.cjs').entryOf(s.root,engine),'');
 });
 await t.test('another game was started meanwhile: the launcher is not followed any more',async()=>{
  await launcher();runtime.prepareGame(s.exe);const before=log.length;table=[{pid:701,ppid:700,started:at(),image:engine,visible:true}];
  await new Promise(r=>setTimeout(r,1500));assert.deepEqual(log.slice(before),[]);
 });
});

test('who counts as started by this launch',()=>{
 const {candidates}=require('../core/game-handoff.cjs'),dir='C:\\Games\\A',since=1000;
 const of=(rows,lineage=[7])=>candidates(rows.map(([pid,ppid,started,image])=>({pid,ppid,started,image})),{dir,since,lineage:new Set(lineage),skip:n=>/^config/i.test(n)}).map(p=>[p.pid,p.sure]);
 assert.deepEqual(of([[8,7,1100,'C:\\Windows\\cmd.exe'],[9,8,1200,dir+'\\bin\\game.exe']]),[[9,true]],'through a program outside the folder');
 assert.deepEqual(of([[9,8,1200,dir+'\\bin\\game.exe']]),[[9,false]],'its parent is gone and was never seen: only with a window');
 assert.deepEqual(of([[2,1,10,'C:\\Windows\\explorer.exe'],[9,2,1200,dir+'\\bin\\game.exe']]),[],'opened by another living program');
 assert.deepEqual(of([[9,7,1200,'C:\\Games\\AB\\game.exe'],[10,7,1200,dir+'\\Config.exe'],[11,7,500,dir+'\\old.exe']]),[],'another folder, a settings tool, an older process');
});

/* the real helper; it is built, not checked in */
const helper=path.join(__dirname,'..','native','GameProcess.exe');
test('GameProcess --list names the parent of a program after that parent has ended',{skip:!fs.existsSync(helper)&&'native/GameProcess.exe is not built here'},async()=>{
 const since=Date.now();
 const code="const c=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{detached:true,stdio:'ignore',windowsHide:true});c.unref();console.log(c.pid);";
 const parent=spawn(process.execPath,['-e',code],{windowsHide:true,stdio:['ignore','pipe','inherit']});let out='';parent.stdout.on('data',d=>{out+=d;});
 await new Promise(r=>parent.once('close',r));const pid=Number(out);
 try{
  const row=(await require('../services/game-process.cjs').processList(path.join(__dirname,'..'))).find(p=>p.pid===pid);
  assert.equal(row.ppid,parent.pid);
  assert.equal(path.resolve(row.image).toLowerCase(),fs.realpathSync(process.execPath).toLowerCase());
  assert.ok(row.started>=since-50&&row.started<=Date.now()+50,String(row.started-since));
 }finally{process.kill(pid);}
});
