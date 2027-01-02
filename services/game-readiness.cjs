// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {spawn}=require('node:child_process');
/* 1.4.21 (user: 「不要让megulit关了游戏也被关」): a game started here used to join MeguLit's job (desktop/src/broker.rs) and end
   when MeguLit closed, crashed or restarted for an update. MeguLit.exe --spawn-outside-job starts it outside the job and prints
   its pid; the game's end is then watched by pid (exit code unknown: null). Without MeguLit.exe (tests, rigs) the direct spawn. */
const fsx=require('node:fs'),pathx=require('node:path');
function outsideJobLauncher(){const root=process.env.MEGULIT_ROOT;if(!root||process.platform!=='win32'||process.env.MEGULIT_GAME_IN_JOB==='1')return null;const exe=pathx.join(root,'MeguLit.exe');return fsx.existsSync(exe)?exe:null;}
function startOutsideJob(launcher,file,args,cwd,errorCode,spawnProcess,env){
 return new Promise((resolve,reject)=>{let out='';
  const helper=spawnProcess(launcher,['--spawn-outside-job',cwd||'',file,...args],{cwd,stdio:['ignore','pipe','ignore'],windowsHide:true,...(env?{env}:{})});
  let state=null;const alive=pid=>{try{process.kill(pid,0);return true;}catch(e){return e.code==='EPERM';}};
  /* line 1: the pid (resolve); line 2: "exit <code>" when the program ends (Steam restart detection needs the code) */
  helper.stdout.on('data',d=>{out+=d;const lines=out.split(/\r?\n/);
   if(!state&&lines.length>1){const pid=Number(lines[0].trim());if(!Number.isSafeInteger(pid)||pid<=0){reject(Object.assign(Error(errorCode),{detail:'OUTSIDE_JOB_PID'}));return;}state={pid,exit:null,outsideJob:true};resolve(state);}
   const m=/^exit (-?\d+|null)$/m.exec(out);if(state&&m&&!state.exit)state.exit={code:m[1]==='null'?null:Number(m[1]),signal:null};});
  helper.stdout.on('error',()=>{});
  helper.once('error',error=>{if(!state)reject(Object.assign(Error(errorCode),{detail:error.code}));});
  helper.once('exit',code=>{if(!state)return reject(Object.assign(Error(errorCode),{detail:'OUTSIDE_JOB_'+code}));
   /* the helper ended without an exit line (ended with MeguLit, or killed): watch the pid, code unknown */
   if(!state.exit){const watch=setInterval(()=>{if(state.exit){clearInterval(watch);return;}if(!alive(state.pid)){state.exit={code:null,signal:null};clearInterval(watch);}},500);watch.unref?.();}});
  helper.unref?.();
 });
}
async function startProcess(file,args,cwd,errorCode,spawnProcess=spawn,env=null){
 const launcher=outsideJobLauncher();if(launcher)return startOutsideJob(launcher,file,args,cwd,errorCode,spawnProcess,env);
 /* a launch script (.bat / .cmd, services/launch-script.cjs) runs in cmd.exe; detached, cmd gets no console window */
 const batch=require('./launch-script.cjs').isBatch(file),run=batch?require('./launch-script.cjs').cmdLine(file,args):{file,args};
 const child=spawnProcess(run.file,run.args,{cwd,detached:true,stdio:'ignore',windowsHide:false,...(batch?{windowsVerbatimArguments:true}:{}),...(env?{env}:{})});
 const state={pid:child.pid,exit:null};
 child.once('exit',(code,signal)=>{state.exit=Object.defineProperty({code,signal},'at',{value:Date.now()});});/* when it ended, however long the next look at the processes takes */
 await new Promise((resolve,reject)=>{
  child.once('error',error=>reject(Object.assign(Error(errorCode),{detail:error.code})));
  child.once('spawn',resolve);
 });
 child.unref();return state;
}
/* A start is over when nothing of it is left, not when a clock says so (2026-12-23, a cold PC: the locale helper needed 13 s to start
   the game, the window was up 0.6 s later and the wait gave up 1.5 s after that). `alive(processes)` says whether what was started still
   runs (its helper or the game itself): attempts and timeout then count from the last sample that found it running. Without `alive` they
   bound the whole wait. cancelled(): the player stopped waiting. japaneseOnly: the caller can start the program again when it stands at
   its own 「This Game is Japan Only」 message (GAME_JAPANESE_ONLY, core/locale-emulator.cjs). */
async function waitForVisibleGame(query,{alive=()=>false,cancelled=()=>false,own=0,attempts=60,interval=250,stableSamples=4,timeout=15000,exit,helper=false,helperError='LE_HELPER_FAILED',unfinished=()=>false,checkHelperHandoff=false,indirect=false,japaneseOnly=false,trace=()=>{},sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 let pid=null,started='',pending=null,stable=0,seenProcess=false,exitLogged=false,answered=false,lastError=null;
 let absentAfterHandoff=0,sawWindow=false,absenceStartedAt,cleanExitAt=null;
 let deadline=Date.now()+timeout;
 for(let i=0;i<attempts&&Date.now()<deadline;i++){
  if(cancelled())throw Error('LAUNCH_CANCELLED');
  const running=rows=>{if(alive(rows)){i=-1;deadline=Date.now()+timeout;}};
  /* A process query can fail on some PCs (security software holding the helper, first-run scan past the timeout).
     One failed sample is no answer, not a failed launch: keep waiting (v1.1.0, Steam games reported as "could not
     check whether the game was running"). */
  // MeguLitLaunch has already resumed the game when it exits successfully. Only count queries started after that exit.
  const priorExit=exit?.();
  const handoffComplete=priorExit?.code===0&&!priorExit.signal;
  let processes;try{processes=await query();answered=true;}catch(error){absentAfterHandoff=0;lastError=error;if(!lastError.logged){trace('process-query-failed',{error:error.message});lastError.logged=true;}running([]);if(i+1<attempts)await sleep(interval);continue;}
  const refused=japaneseOnly&&processes.find(p=>p.japaneseOnly);if(refused)throw Object.assign(Error('GAME_JAPANESE_ONLY'),{refused});
  const visible=processes.filter(p=>p.visible);
  pending=processes[0]||null;
  if(pending&&!seenProcess){seenProcess=true;trace('game-process-seen',{pid:pending.pid,started:pending.started});}
  const game=visible.find(p=>p.pid===pid)||visible[0];
  if(game){
   const birth=String(game.started||'');
   if(!sawWindow&&birth)trace('first-visible-window',{pid:game.pid,started:birth});
   sawWindow=true;stable=pid===game.pid&&started===birth?stable+1:1;
   pid=game.pid;started=birth;
   if(stable>=stableSamples)return started?{pid,started}:{pid};
  }
  else{pid=null;stable=0;}
  const ended=exit?.();
  if(ended&&!exitLogged){
   trace(helper?'launch-helper-exited':'game-process-exited',ended);exitLogged=true;
   if(!helper&&!indirect&&ended.code===0&&!ended.signal&&!sawWindow)cleanExitAt=ended.at??Date.now();
  }
  /* the program that has just ended can still be in the list for one look: that is no game of its own (穢翼のユースティア（秽翼的尤斯蒂娅）, a PC
     that is not Japanese: it ends itself after 2 s, and every other start failed instead of going on with 日文区域) */
  if(processes.some(p=>!own||p.pid!==own))cleanExitAt=null;
  const directHandoff=cleanExitAt!==null;
  const checkingMissingChild=(checkHelperHandoff||directHandoff)&&!sawWindow;
  if(!processes.length&&!checkingMissingChild&&((ended&&!helper)||seenProcess&&!indirect))throw Error('GAME_PROCESS_EXITED');
  /* the helper was ended before it let the game go on: the process is there and will never show a window (core/launch-helper.cjs) */
  if(helper&&!game&&ended&&processes.length&&unfinished(ended))throw Object.assign(Error(helperError),{leftover:processes});
  if(!processes.length&&helper&&!indirect&&ended&&(ended.code!==0||ended.signal))throw Error(helperError);
  if(processes.length)absentAfterHandoff=0;
  else if(handoffComplete&&checkingMissingChild){
   if(!absentAfterHandoff)absenceStartedAt=Date.now();
   absentAfterHandoff++;
   if(directHandoff&&absentAfterHandoff>=2&&(Date.now()-cleanExitAt>=1000||i+1===attempts||Date.now()+interval>=deadline))throw Object.assign(Error('GAME_PROCESS_EXITED'),{exitedAt:cleanExitAt,absenceStartedAt});
   if(!directHandoff&&absentAfterHandoff>=2)throw Object.assign(Error('GAME_PROCESS_EXITED'),{detail:'HELPER_FINISHED_WITHOUT_GAME'});
  }
  running(processes);
  if(i+1<attempts)await sleep(interval);
 }
 /* Never got a single answer: the game was started, MeguLit just cannot see processes. Let the reader attach on its own. */
 if(!answered&&lastError){trace('process-query-unavailable',{error:lastError.message});return {pid:null,unverified:true};}
 throw Object.assign(Error('GAME_WINDOW_NOT_READY'),{pendingProcess:pending});
}
/* a copy that was already open: one that began less than a minute ago is still starting; an older one without a window is a leftover
   that blocks the game (GAME_RUNNING_HIDDEN). started: .NET ticks (GalWindowBridge --process-status) */
const startingUp=(rows,now=Date.now())=>rows.some(p=>p.started&&now-(Number(p.started)/10000-62135596800000)<60000);
module.exports={startingUp,startOutsideJob,outsideJobLauncher,waitForVisibleGame,startProcess};
