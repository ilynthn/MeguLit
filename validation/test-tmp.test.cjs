// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/test-tmp.cjs');/* local runs keep temp files off C: (MEGULIT_TEST_TMP) */
/* 2026-11-29 (C: down to 8 GB from test temp files): off CI, test temp files go to MEGULIT_TEST_TMP (validation/helpers/test-tmp.cjs).
   Every validation file, and the screenshot tools, that take a folder from os.tmpdir() load the helper first. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const ROOT=path.join(__dirname,'..');
const tmp=require('./helpers/test-tmp.cjs');

function files(dir,out=[]){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);
 if(e.isDirectory()){if(e.name!=='node_modules'&&!e.name.startsWith('.'))files(p,out);}else if(/\.c?js$/.test(e.name))out.push(p);}return out;}

test('every validation file and screenshot tool that uses os.tmpdir() loads the test temp helper before it',()=>{
 const list=[...files(path.join(ROOT,'validation')),...['onboarding-shots.cjs','torch-bake.cjs','readme-shots/lib.cjs','run-isolated.cjs'].map(f=>path.join(ROOT,'tools',f))];
 const missing=[];
 for(const file of list){if(file===require.resolve('./helpers/test-tmp.cjs'))continue;
  const text=fs.readFileSync(file,'utf8'),use=text.search(/\btmpdir\(\)/);if(use<0)continue;
  const load=text.search(/require\((['"])[./]*(validation\/)?helpers\/test-tmp\.cjs\1\)|require\((['"])\.\/test-tmp\.cjs\3\)/);
  if(load<0||load>use)missing.push(path.relative(ROOT,file));}
 assert.deepEqual(missing,[],'add require(\'./helpers/test-tmp.cjs\') at the top of these files');
});

test('the helper leaves CI alone, prefers MEGULIT_TEST_TMP, and only uses the default drive when it exists',()=>{
 assert.equal(tmp.chosenDir({CI:'true',MEGULIT_TEST_TMP:'X:\\t'}),'');
 assert.equal(tmp.chosenDir({GITHUB_ACTIONS:'true'}),'');
 assert.equal(tmp.chosenDir({MEGULIT_TEST_TMP:path.join(os.tmpdir(),'a','..','b')}),path.join(os.tmpdir(),'b'));
 if(process.platform==='win32'){
  assert.equal(tmp.chosenDir({},()=>true),tmp.DEFAULT_DIR);
  assert.equal(tmp.chosenDir({},()=>false),'','no H: drive: the system temp folder stays');
 }
});

test('install points TEMP and TMP at the folder, and only a folder it made is swept of stale leftovers',t=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-test-tmp-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true,maxRetries:10,retryDelay:150}));
 const old=Date.now()-tmp.STALE_MS-60000,age=p=>fs.utimesSync(p,old/1000,old/1000);
 // a new folder: made, marked, and the environment switched over
 const mine=path.join(base,'mine'),env={MEGULIT_TEST_TMP:mine,TEMP:'C:\\elsewhere'};
 assert.equal(tmp.install(env),mine);assert.deepEqual([env.TEMP,env.TMP,env.MEGULIT_TEST_TMP],[mine,mine,mine]);
 assert.ok(fs.existsSync(path.join(mine,tmp.MARKER)));
 // the next run clears what a crashed run left 12 hours ago and keeps what is recent
 const stale=path.join(mine,'megulit-views-old'),fresh=path.join(mine,'megulit-views-new');
 fs.mkdirSync(path.join(stale,'edge'),{recursive:true});fs.mkdirSync(fresh);age(stale);
 tmp.install({MEGULIT_TEST_TMP:mine,TEMP:'C:\\elsewhere'});
 assert.ok(!fs.existsSync(stale),'stale leftover removed');assert.ok(fs.existsSync(fresh),'recent folder kept');assert.ok(fs.existsSync(path.join(mine,tmp.MARKER)));
 // a process the run started keeps the TEMP its parent handed it (a test may give a child its own empty TEMP)
 const child={MEGULIT_TEST_TMP:mine,MEGULIT_TEST_TMP_ON:mine,TEMP:path.join(base,'own'),TMP:path.join(base,'own')};
 assert.equal(tmp.install(child),mine);assert.equal(child.TEMP,path.join(base,'own'));assert.equal(child.TMP,path.join(base,'own'));
 // a folder that already held other things is used but never swept
 const shared=path.join(base,'shared');fs.mkdirSync(shared);const keep=path.join(shared,'precious');fs.mkdirSync(keep);age(keep);
 const env2={MEGULIT_TEST_TMP:shared};assert.equal(tmp.install(env2),shared);assert.equal(env2.TEMP,shared);
 tmp.install({MEGULIT_TEST_TMP:shared,TEMP:'C:\\elsewhere'});
 assert.ok(fs.existsSync(keep),'nothing in an unmarked folder is deleted');assert.ok(!fs.existsSync(path.join(shared,tmp.MARKER)));
});
