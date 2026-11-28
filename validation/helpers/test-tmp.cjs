// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 (C: down to 8 GB): local test runs and screenshots wrote headless Edge profiles, megulit-views and the like
   into C:\…\Temp. On this machine a test process now points TEMP / TMP at MEGULIT_TEST_TMP (default H:\megulit-test-tmp,
   used only when that drive exists), so every os.tmpdir() in the process and in what it starts (services, headless
   Edge's --user-data-dir under the test's temp folder) lands there. Tests still delete their own folders; what a crashed
   run leaves behind is cleared on the next run once it is 12 hours old. CI (CI / GITHUB_ACTIONS) is left as it is.
   Loaded at the top of every validation file that uses os.tmpdir() (validation/test-tmp.test.cjs checks that). */
const fs=require('node:fs'),path=require('node:path');
const DEFAULT_DIR='H:\\megulit-test-tmp',STALE_MS=12*3600*1000,MARKER='.megulit-test-tmp';
function onCI(env=process.env){return !!(env.CI||env.GITHUB_ACTIONS);}
function chosenDir(env=process.env,exists=fs.existsSync){
 if(onCI(env))return '';
 if(env.MEGULIT_TEST_TMP)return path.resolve(env.MEGULIT_TEST_TMP);
 return process.platform==='win32'&&exists(path.parse(DEFAULT_DIR).root)?DEFAULT_DIR:'';
}
function sweep(dir,now=Date.now()){
 let names=[];try{names=fs.readdirSync(dir);}catch{return 0;}let removed=0;
 for(const name of names){if(name===MARKER)continue;const full=path.join(dir,name);
  try{if(now-fs.statSync(full).mtimeMs<STALE_MS)continue;fs.rmSync(full,{recursive:true,force:true,maxRetries:3,retryDelay:100});removed++;}catch{}}
 return removed;
}
function install(env=process.env){
 const dir=chosenDir(env);if(!dir)return '';
 /* a process this run started (MEGULIT_TEST_TMP_ON) keeps the TEMP its parent gave it: a test may hand a child its own
    empty TEMP on purpose (torch-render-temp.test.cjs checks the child cleans up after itself) */
 if(env.MEGULIT_TEST_TMP_ON===dir)return dir;
 /* only a folder this helper made (empty or new, then marked) is ever swept: MEGULIT_TEST_TMP pointed at a folder that holds
    anything else is used as it is and nothing in it is deleted */
 const marker=path.join(dir,MARKER);
 try{const fresh=!fs.existsSync(dir)||!fs.readdirSync(dir).length;fs.mkdirSync(dir,{recursive:true});if(fresh)fs.writeFileSync(marker,'');}catch{return '';}
 /* once per run: the first process to switch over clears what crashed runs left behind */
 if(env.TEMP!==dir&&fs.existsSync(marker))sweep(dir);
 env.TEMP=env.TMP=env.MEGULIT_TEST_TMP=env.MEGULIT_TEST_TMP_ON=dir;return dir;
}
install();
module.exports={install,chosenDir,sweep,onCI,DEFAULT_DIR,STALE_MS,MARKER};
