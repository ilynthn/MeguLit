// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 (C: down to 8 GB): local test runs and screenshots wrote headless Edge profiles, megulit-views and the like
   into C:\…\Temp. With MEGULIT_TEST_TMP set (a user environment variable on a machine that wants it; no path is written
   here, and unset means the system temp folder as before), each process node --test runs (NODE_TEST_CONTEXT) makes its own
   folder under it and points TEMP / TMP there, so every os.tmpdir() in the process and in what it starts (services,
   headless Edge's --user-data-dir under the test's temp folder) lands in it. A script run on its own points TEMP / TMP at
   MEGULIT_TEST_TMP itself and nothing of it is deleted. CI (CI / GITHUB_ACTIONS) is left as it is.

   Deleting is narrow on purpose: MEGULIT_TEST_TMP may hold other people's files. Only a folder this helper made is ever
   removed: a direct child named megulit-run-* (a real folder, not a link) holding the RUN_MARKER file this helper wrote,
   with the process id that made it. A process removes its own folder when it exits; a later run removes one a crashed run
   left only when its marker is over 12 hours old and that process is gone. Nothing else under MEGULIT_TEST_TMP is
   touched, and MEGULIT_TEST_TMP itself is never deleted.
   Loaded at the top of every validation file that uses os.tmpdir() (validation/test-tmp.test.cjs checks that). */
const fs=require('node:fs'),path=require('node:path');
const STALE_MS=12*3600*1000,PREFIX='megulit-run-',RUN_MARKER='.megulit-test-run';
function onCI(env=process.env){return !!(env.CI||env.GITHUB_ACTIONS);}
function chosenDir(env=process.env){return !onCI(env)&&env.MEGULIT_TEST_TMP?path.resolve(env.MEGULIT_TEST_TMP):'';}
function alive(pid){try{process.kill(pid,0);return true;}catch(e){return e.code==='EPERM';}}
/* the marker of a folder this helper made, or null: anything that does not look exactly like one is not ours */
function runInfo(dir){
 try{
  if(!path.basename(dir).startsWith(PREFIX))return null;
  const st=fs.lstatSync(dir);if(!st.isDirectory()||st.isSymbolicLink())return null;
  const file=path.join(dir,RUN_MARKER),mt=fs.lstatSync(file);if(!mt.isFile()||mt.size>200)return null;
  const info=JSON.parse(fs.readFileSync(file,'utf8'));if(!info||info.megulitTestRun!==1||!Number.isInteger(info.pid))return null;
  return {pid:info.pid,at:mt.mtimeMs};
 }catch{return null;}
}
/* crashed runs' folders: direct children of base only, each checked by runInfo, never base itself */
function sweep(base,now=Date.now()){
 let names=[];try{names=fs.readdirSync(base);}catch{return 0;}let removed=0;
 for(const name of names){if(!name.startsWith(PREFIX))continue;const dir=path.join(base,name),info=runInfo(dir);
  if(!info||now-info.at<STALE_MS||alive(info.pid))continue;
  try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});removed++;}catch{}}
 return removed;
}
/* this process's own folder when it is done: removed only if it is still a marked folder of this process. The marker goes
   last, so a file still locked (headless Edge shutting down) leaves the folder marked for a later sweep, not orphaned */
function finish(dir){const info=runInfo(dir);if(!info||info.pid!==process.pid)return false;
 let ok=true,names=[];try{names=fs.readdirSync(dir);}catch{return false;}
 for(const name of names){if(name===RUN_MARKER)continue;try{fs.rmSync(path.join(dir,name),{recursive:true,force:true,maxRetries:5,retryDelay:150});}catch{ok=false;}}
 if(!ok)return false;
 /* the marker, then the now-empty folder (not recursive): if something was written in between, the marker comes back */
 const marker=path.join(dir,RUN_MARKER);let text;try{text=fs.readFileSync(marker,'utf8');}catch{return false;}
 try{fs.unlinkSync(marker);fs.rmdirSync(dir);return true;}catch{try{if(fs.existsSync(dir))fs.writeFileSync(marker,text);}catch{}return false;}}
function install(env=process.env,{onExit=true}={}){
 const base=chosenDir(env);if(!base)return '';
 /* a process a test run started keeps the TEMP its parent gave it: a test may hand a child its own empty TEMP on purpose
    (torch-render-temp.test.cjs checks the child cleans up after itself) */
 const parent=env.MEGULIT_TEST_TMP_ON,test=!!env.NODE_TEST_CONTEXT;
 if(parent&&(info=>info&&alive(info.pid))(runInfo(parent)))return parent;
 /* a script started by a script run on its own keeps its TEMP too; a test process always gets its own folder (Build.ps1 runs
    the tests through tools/run-isolated.cjs, which is such a script) */
 if(parent&&!test&&path.resolve(parent)===base)return parent;
 /* a script run on its own (a screenshot tool, a render kept with --keep, evidence written to a temp folder) is not a test:
    its temp files go under MEGULIT_TEST_TMP too, but nothing of it is deleted here, so what it keeps stays */
 if(!test){try{fs.mkdirSync(base,{recursive:true});}catch{return '';}env.TEMP=env.TMP=env.MEGULIT_TEST_TMP_ON=base;return base;}
 let dir;
 try{fs.mkdirSync(base,{recursive:true});sweep(base);
  dir=fs.mkdtempSync(path.join(base,PREFIX));fs.writeFileSync(path.join(dir,RUN_MARKER),JSON.stringify({megulitTestRun:1,pid:process.pid}));}
 catch{return '';}
 env.TEMP=env.TMP=env.MEGULIT_TEST_TMP_ON=dir;
 if(onExit)process.once('exit',()=>finish(dir));
 return dir;
}
install();
module.exports={install,chosenDir,sweep,finish,runInfo,onCI,STALE_MS,PREFIX,RUN_MARKER};
