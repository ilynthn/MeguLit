// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tx=require('../core/launch-script-transaction.cjs');
const restore=require('../core/japanese-restore.cjs')._internal;
const jobs=require('../services/embedded-japanese-jobs.cjs');
const idle={running:()=>false};
function fixture(t,{native=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'language-transaction-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
 if(!native)t.mock.method(restore,'gameRunning',idle.running);
 const scenes=['data/Map001.json','data/CommonEvents.json'];
 const at=file=>path.join(dir,file),read=file=>fs.readFileSync(at(file),'utf8');
 fs.mkdirSync(at('data'));fs.mkdirSync(at('save'));
 for(const file of [...scenes,'save/slot1.sav','game.exe'])fs.writeFileSync(at(file),'baseline');
 const plan=language=>({edition:'rpgmaker:'+tx.sha('edition'),language,
  writes:scenes.map(file=>({file,originalSha256:tx.sha('baseline'),next:Buffer.from(language)}))});
 function expect(language){
  assert.deepEqual(scenes.map(read),[language,language]);
  assert.equal(read('game.exe'),'baseline');
  assert.equal(read('save/slot1.sav'),'baseline');
 }
 return {dir,at,read,plan,expect};
}
function interrupt(dir,language,phase='write'){
 // Kill only the fixture writer after a lock, backup or target rename.
 const script=[
  "const tx=require(process.argv[1]),dir=process.argv[2],language=process.argv[3];",
  "const restore=require(process.argv[4])._internal,phase=process.argv[5];",
  "if(phase==='lock'){require(process.argv[6])._internal.acquireLock(dir,true,'launch');process.exit(42);}",
  "if(phase==='backup'){const save=restore.writeAtomic;restore.writeAtomic=(file,bytes)=>{save(file,bytes);if(file.endsWith('.bak'))process.exit(42);};}",
  "const writes=['data/Map001.json','data/CommonEvents.json'].map(file=>({file,originalSha256:tx.sha('baseline'),next:Buffer.from(language)}));",
  "tx.begin(dir,{edition:'rpgmaker:'+tx.sha('edition'),language,writes},{running:()=>false,write(file,next){restore.writeAtomic(file,next);process.exit(42);}});"
 ].join('\n');
 const result=require('node:child_process').spawnSync(process.execPath,['-e',script,
  require.resolve('../core/launch-script-transaction.cjs'),dir,language,require.resolve('../core/japanese-restore.cjs'),phase,require.resolve('../services/embedded-japanese.cjs')
 ],{windowsHide:true,encoding:'utf8',timeout:15000});
 assert.equal(result.status,42,result.stderr);
}
test('a corrupt backup prevents the first replacement',t=>{
 const f=fixture(t),folder=f.at('.megulit-japanese/launch');
 fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,tx.sha('baseline')+'.bak'),'bad');
 let writes=0;
 assert.throws(()=>tx.switchTo(f.dir,f.plan('ko'),{...idle,write(){writes++;}}),/LAUNCH_SCRIPT_CONFLICT/);
 assert.equal(writes,0);f.expect('baseline');
});
test('uninstall restores selected scripts and keeps the journal if the game is busy',t=>{
 const f=fixture(t,{native:true}),u=require('../services/uninstall.cjs');
 tx.switchTo(f.dir,f.plan('ko'),idle);
 const run=()=>u.execute({root:{path:f.at('app')},registry:[],shortcuts:[],external:[],
  games:[u._internal.gamePlan(f.at('app'),{dir:f.dir,ids:[]})]},{leaveRoot:true,registry:{}});
 let busy=true;
 t.mock.method(restore,'gameRunning',()=>busy);
 assert.equal(run().failed[0]?.error,'GAME_RUNNING');f.expect('ko');assert.ok(tx.hasJournal(f.dir));
 busy=false;
 assert.deepEqual(run().failed,[]);f.expect('baseline');assert.equal(tx.hasJournal(f.dir),false);
});
test('every backup is readable before the first write; a second-file failure returns to the previous language',t=>{
 const f=fixture(t);tx.switchTo(f.dir,f.plan('ko'),idle);
 let count=0;
 assert.throws(()=>tx.switchTo(f.dir,f.plan('fr'),{...idle,write(file,data){
  const journal=JSON.parse(f.read('.megulit-japanese/launch/manifest.json'));
  assert.equal(journal.pending.length,2);
  for(const e of journal.pending)assert.equal(f.read('.megulit-japanese/launch/'+e.from+'.bak'),'ko');
  if(++count===2)throw Error('WRITE_FAILED');
  restore.writeAtomic(file,data);
 }}),/WRITE_FAILED/);
 f.expect('ko');assert.equal(tx.snapshot(f.dir).active.language,'ko');
 const attempt=tx.begin(f.dir,f.plan('en'),idle);
 f.expect('en');attempt.rollback();f.expect('ko');
 const lease=jobs.reserveLaunch(f.dir,undefined,true);lease.release();
 f.expect('baseline');assert.equal(tx.hasJournal(f.dir),false);
});
test('a killed writer recovers before the next launch, including when there was already a selected language',t=>{
 const f=fixture(t);
 for(const [before,next] of [['baseline','ko'],['fr','en']]){
  if(before!=='baseline')tx.switchTo(f.dir,f.plan(before),idle);
  interrupt(f.dir,next);
  assert.equal(f.read('data/Map001.json'),next);
  assert.equal(f.read('data/CommonEvents.json'),before);
  const lease=jobs.reserveLaunch(f.dir);lease.release();
  f.expect(before);assert.equal(tx.recover(f.dir,idle),false);
 }
 tx.reset(f.dir,idle);f.expect('baseline');
});
test('interrupting publication of the backup or its lock never leaves the original game blocked',t=>{
 const f=fixture(t);
 for(const phase of ['lock','backup']){
  interrupt(f.dir,'en',phase);
  f.expect('baseline');
  const lease=jobs.reserveLaunch(f.dir);lease.release();
  assert.equal(fs.existsSync(f.at('.megulit-embedded-lock')),false);
  assert.equal(fs.existsSync(f.at('.megulit-japanese')),false);
 }
});
test('a damaged before-image or an independently edited file stops recovery before any overwrite',t=>{
 const f=fixture(t);interrupt(f.dir,'en');
 const backup=f.at('.megulit-japanese/launch/'+tx.sha('baseline')+'.bak');
 fs.writeFileSync(backup,'damaged');
 assert.throws(()=>jobs.reserveLaunch(f.dir),/LAUNCH_SCRIPT_RECOVERY/);
 assert.equal(f.read('data/Map001.json'),'en');
 fs.writeFileSync(backup,'baseline');fs.writeFileSync(f.at('data/CommonEvents.json'),'independent');
 assert.throws(()=>jobs.reserveLaunch(f.dir),/LAUNCH_SCRIPT_RECOVERY/);
 assert.equal(f.read('data/Map001.json'),'en');
 assert.equal(f.read('data/CommonEvents.json'),'independent');
 fs.writeFileSync(f.at('data/CommonEvents.json'),'baseline');
 tx.recover(f.dir,idle);f.expect('baseline');
});
test('a game started during backup or immediately before an atomic rename is never written to',t=>{
 const f=fixture(t);
 let checks=0;
 assert.throws(()=>tx.begin(f.dir,f.plan('ko'),{running:()=>++checks>=2}),/GAME_RUNNING/);
 f.expect('baseline');assert.equal(tx.hasJournal(f.dir),false);
 const rename=fs.renameSync;let running=false;
 t.mock.method(fs,'renameSync',(from,to)=>{
  if(to===f.at('data/Map001.json')&&!running){running=true;throw Object.assign(Error('retry'),{code:'EBUSY'});}
  return rename(from,to);
 });
 assert.throws(()=>tx.begin(f.dir,f.plan('ko'),{running:()=>running}),/GAME_RUNNING/);
 f.expect('baseline');
 assert.deepEqual(fs.readdirSync(f.at('data')).sort(),['CommonEvents.json','Map001.json']);
});
test('a game started after one file blocks the next write and undo until the process has exited',t=>{
 const f=fixture(t);
 let checks=0;const running=()=>++checks>=3;
 assert.throws(()=>tx.begin(f.dir,f.plan('fr'),{running}),/LAUNCH_SCRIPT_RECOVERY/);
 assert.equal(f.read('data/Map001.json'),'fr');assert.equal(f.read('data/CommonEvents.json'),'baseline');
 assert.throws(()=>tx.recover(f.dir,{running}),/LAUNCH_SCRIPT_RECOVERY/);
 assert.equal(f.read('data/Map001.json'),'fr');assert.equal(f.read('data/CommonEvents.json'),'baseline');
 tx.recover(f.dir,idle);f.expect('baseline');
});
test('an inaccessible process identity cannot be treated as an absent game',t=>{
 const f=fixture(t,{native:true}),cp=require('node:child_process');
 const exists=fs.existsSync;
 t.mock.method(fs,'existsSync',file=>path.basename(file)==='GameProcess.exe'||exists(file));
 for(const deny of ['unknown','EACCES']){
  const mock=t.mock.method(cp,'execFileSync',exe=>{
   if(/powershell/i.test(exe))return '';
   if(deny==='unknown')return 'unknown';
   throw Object.assign(Error('inaccessible'),{code:deny});
  });
  assert.throws(()=>tx.begin(f.dir,f.plan('en')),/PROCESS_QUERY_FAILED/);
  mock.mock.restore();
  f.expect('baseline');assert.equal(tx.hasJournal(f.dir),false);
 }
});
test('a running game, protected targets, aliases and a stale build cannot create a partial switch',t=>{
 const f=fixture(t);
 assert.throws(()=>tx.begin(f.dir,f.plan('en'),{running:()=>true}),/GAME_RUNNING/);
 for(const file of ['save/slot1.sav','game.exe','data/../game.exe','data/Actors.json','data/Map001.json:extra','Game_Data/StreamingAssets/save/a.scenarios.asset']){
  const p=f.plan('en');p.writes[1].file=file;
  assert.throws(()=>tx.begin(f.dir,p,idle));
 }
 const stale=f.plan('en');stale.writes[1].originalSha256=tx.sha('stale');
 assert.throws(()=>tx.begin(f.dir,stale,idle),/LAUNCH_SCRIPT_CONFLICT/);
 fs.linkSync(f.at('save/slot1.sav'),f.at('data/Map002.json'));
 const alias=f.plan('en');alias.writes[1].file='data/Map002.json';
 assert.throws(()=>tx.begin(f.dir,alias,idle),/LAUNCH_SCRIPT_CONFLICT/);
 f.expect('baseline');assert.equal(tx.hasJournal(f.dir),false);
});
