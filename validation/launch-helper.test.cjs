// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02: Defender took MeguLitLaunch32.exe for a virus. Gone, refused by Windows or ended by something before it let the game go on: the
   game has to open all the same, once, and the player hears of it once a version. The real launch, the real Japanese start and the real
   window wait, over a made-up process table and clock. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const readiness=require('../services/game-readiness.cjs'),{waitForVisibleGame}=readiness,{LocaleEmulator}=require('../core/locale-emulator.cjs');
const KILLED=3221226505,HELPER='MeguLitLaunch32.exe';

/* harm: 'gone' | 'refused' | 'killed' (before it created the game) | 'suspended' (after: the game never goes on) | '' */
function setup(t){
 const f=require('./helpers/learning-launch.cjs')(t),seen={started:[],killed:[],table:[]},state={harm:'',japanese:false};let next=100;
 fs.mkdirSync(path.join(f.root,'le'));
 t.mock.timers.enable({apis:['Date'],now:Date.UTC(2027,0,2)});
 f.start.mock.mockImplementation(async file=>{
  const name=path.basename(file),pid=next++;seen.started.push(name);
  if(name!==HELPER){seen.table.push({pid:name==='Game.exe'?pid:next++,visible:true});return {pid,exit:name==='Game.exe'?null:{code:0,signal:null}};}
  if(state.harm==='refused')throw Object.assign(Error('GAME_LAUNCH_FAILED'),{detail:'EACCES'});
  if(state.harm==='suspended')seen.table.push({pid:next++,visible:false});else if(!state.harm)seen.table.push({pid:next++,visible:true});
  return {pid,exit:{code:state.harm?KILLED:0,signal:null}};
 });
 const rows=async()=>{t.mock.timers.tick(300);if(Date.now()>Date.UTC(2027,0,2)+state.limit)throw Object.assign(Error('LAUNCH_CANCELLED'));return seen.table.map(p=>({...p,started:String(p.pid)}));};
 f.wait.mock.mockImplementation((query,options)=>waitForVisibleGame(query,{...options,cancelled:()=>Date.now()>Date.UTC(2027,0,2)+state.limit,sleep:async ms=>t.mock.timers.tick(ms)}));
 f.mock('services/game-process','gameProcesses',rows);
 t.mock.method(process,'kill',pid=>{if(!seen.table.some(p=>p.pid===pid))throw Object.assign(Error('ESRCH'),{code:'ESRCH'});seen.killed.push(pid);seen.table=seen.table.filter(p=>p.pid!==pid);return true;});
 const locale=new LocaleEmulator(f.root);locale.processes=rows;locale.status=async()=>({installed:true,dir:path.join(f.root,'le'),path:path.join(f.root,'le','LEProc.exe'),profile:'ja'});
 f.mock('services/locale-launch','mode',()=>state.japanese?'japanese':'off');
 f.mock('services/self-check-live','launchProfile',async()=>({hide:{startHold:false}}));/* validation/start-hold.test.cjs has that one */
 const runtime={bindGeneration:0,prepareGame(){},bindLaunched(){},library:()=>({locale})},log=path.join(f.root,'logs','game-launch.log');
 const run=async(harm,japanese)=>{
  Object.assign(state,{harm,japanese,limit:Date.now()-Date.UTC(2027,0,2)+120000});Object.assign(seen,{started:[],killed:[],table:[]});fs.rmSync(log,{force:true});
  if(harm==='gone')fs.rmSync(f.launcher,{force:true});else fs.writeFileSync(f.launcher,'fixture');
  const before=Date.now(),result=await f.run(false,runtime);
  return {result,...seen,took:Date.now()-before,log:fs.readFileSync(log,'utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line))};};
 const forget=()=>fs.rmSync(path.join(f.root,'data','config','launch-helper-notice.json'),{force:true});
 return {...f,run,forget};
}

test('the launcher is gone, refused or ended: the game opens',async t=>{
 const s=setup(t),{launchReason}=await import('../web/launch-feedback.js');
 for(const japanese of [false,true]){
  const other=japanese?'LEProc.exe':'Game.exe',where=japanese?' (日文区域)':'';
  await t.test('nothing is wrong: through the launcher, and nothing is said'+where,async()=>{
   const r=await s.run('',japanese);assert.equal(r.result.action,'launched');assert.deepEqual(r.started,[HELPER]);assert.equal(r.result.notice,undefined);
  });
  for(const [harm,started,stage] of [['gone',[other],'launch-helper-missing'],['refused',[HELPER,other],'launch-helper-refused'],['killed',[HELPER,other],'launch-helper-lost'],['suspended',[HELPER,other],'launch-helper-lost']])
   await t.test(harm+where,async()=>{
    s.forget();const r=await s.run(harm,japanese);
    assert.equal(r.result.action,'launched');assert.deepEqual(r.started,started);assert.equal(r.table.length,1,'one game');assert.equal(r.table[0].visible,true);
    assert.equal(r.killed.length,harm==='suspended'?1:0,'a game that never goes on does not stay behind');
    assert.ok(r.took<20000,'no long wait: '+r.took);
    const said=r.log.find(line=>line.stage===stage);assert.ok(said,JSON.stringify(r.log.map(line=>line.stage)));assert.ok(!JSON.stringify(said).includes(path.basename(s.root)),'no folder in the log');
    assert.equal(r.result.notice,'LAUNCH_HELPER_MISSING');
    assert.equal((await s.run(harm,japanese)).result.notice,undefined,'told once');
   });
 }
 await t.test('a new version tells it once more',async()=>{
  const file=path.join(s.root,'data','update-installed.json');fs.writeFileSync(file,JSON.stringify({version:'1.4.51'}));
  assert.equal((await s.run('gone',false)).result.notice,'LAUNCH_HELPER_MISSING');assert.equal((await s.run('gone',false)).result.notice,undefined);
 });
 await t.test('what the player reads: three languages, the game plays on, nothing about switching protection off',()=>{
  const words=['zh','en','ja'].map(l=>launchReason('LAUNCH_HELPER_MISSING',l));assert.equal(new Set(words).size,3);
  assert.match(words[0],/安全软件.*照常能玩.*第一句/);assert.match(words[1],/security software.*plays as usual.*first line/);assert.match(words[2],/セキュリティソフト.*遊べます.*最初の一文/);
  for(const text of words)assert.doesNotMatch(text,/信任|排除|关闭|关掉|exclu|trust|disable|turn off|除外|無効/i);
 });
});

test('the diagnostics name the missing files without their folder',()=>{
 const os=require('node:os'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-helper-'));
 try{
  fs.mkdirSync(path.join(root,'native'));for(const n of ['MeguLitLaunch64.exe','MeguLitFont32.dll','MeguLitFont64.dll'])fs.writeFileSync(path.join(root,'native',n),'x');
  const db={prepare:()=>({all:()=>[]})},info=require('../services/diagnostics.cjs').collectAll(root,db,{version:'1'}).files.find(f=>f.name==='info.json');
  assert.deepEqual(JSON.parse(info.data).megulit.missingFiles,[HELPER]);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
