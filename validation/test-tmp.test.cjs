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

test('the helper leaves CI alone, uses MEGULIT_TEST_TMP, and without it keeps the system temp folder',()=>{
 assert.equal(tmp.chosenDir({CI:'true',MEGULIT_TEST_TMP:'X:\\t'}),'');
 assert.equal(tmp.chosenDir({GITHUB_ACTIONS:'true'}),'');
 assert.equal(tmp.chosenDir({MEGULIT_TEST_TMP:path.join(os.tmpdir(),'a','..','b')}),path.join(os.tmpdir(),'b'));
 assert.equal(tmp.chosenDir({}),'','unset: no folder is chosen');
 const env={TEMP:'C:\\keep'};assert.equal(tmp.install(env),'');assert.equal(env.TEMP,'C:\\keep','unset: TEMP is left alone');
});

const old=Date.now()-tmp.STALE_MS-60000,age=p=>fs.utimesSync(p,old/1000,old/1000);
const gonePid=()=>require('node:child_process').spawnSync(process.execPath,['-e','0']).pid;
function scratch(t){const base=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-tmp-check-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true,maxRetries:10,retryDelay:150}));return base;}
function runFolder(base,name,pid,stale){const dir=path.join(base,tmp.PREFIX+name);fs.mkdirSync(path.join(dir,'edge'),{recursive:true});
 const marker=path.join(dir,tmp.RUN_MARKER);fs.writeFileSync(marker,JSON.stringify({megulitTestRun:1,pid}));if(stale)age(marker);return dir;}

test('install gives the process its own marked folder under MEGULIT_TEST_TMP and finish removes only that folder',t=>{
 const base=scratch(t),env={MEGULIT_TEST_TMP:base,NODE_TEST_CONTEXT:'child',TEMP:'C:\\elsewhere'};
 const dir=tmp.install(env,{onExit:false});
 assert.equal(path.dirname(dir),base);assert.ok(path.basename(dir).startsWith(tmp.PREFIX));
 assert.deepEqual([env.TEMP,env.TMP,env.MEGULIT_TEST_TMP_ON,env.MEGULIT_TEST_TMP],[dir,dir,dir,base],'TEMP / TMP point at the own folder, the base is kept');
 assert.equal(tmp.runInfo(dir).pid,process.pid);
 const theirs=path.join(base,'design.md');fs.writeFileSync(theirs,'x');
 fs.mkdirSync(path.join(dir,'megulit-views-1','edge'),{recursive:true});
 assert.equal(tmp.finish(dir),true);assert.ok(!fs.existsSync(dir),'the own folder is removed when the process is done');
 assert.ok(fs.existsSync(base)&&fs.existsSync(theirs),'MEGULIT_TEST_TMP itself and what else is in it stay');
 assert.equal(tmp.finish(base),false,'finish never removes a folder that is not a marked run folder');assert.ok(fs.existsSync(base));
 // a process the run started keeps the TEMP its parent handed it (a test may give a child its own empty TEMP)
 const parent=tmp.install({MEGULIT_TEST_TMP:base,NODE_TEST_CONTEXT:'child'},{onExit:false});t.after(()=>tmp.finish(parent));
 const child={MEGULIT_TEST_TMP:base,NODE_TEST_CONTEXT:'child',MEGULIT_TEST_TMP_ON:parent,TEMP:path.join(base,'own'),TMP:path.join(base,'own')};
 assert.equal(tmp.install(child,{onExit:false}),parent);assert.deepEqual([child.TEMP,child.TMP],[path.join(base,'own'),path.join(base,'own')]);
});

test('the clean-up removes only stale marked run folders of finished processes; anything unmarked stays, however old',t=>{
 const base=scratch(t),dead=gonePid();
 // things that are not ours, all older than 12 hours: a file, a folder, a folder named like ours but without a marker,
 // one whose marker is not ours, and a file named like a run folder
 const file=path.join(base,'game-memory-design.md');fs.writeFileSync(file,'notes');age(file);
 const folder=path.join(base,'logs');fs.mkdirSync(folder);fs.writeFileSync(path.join(folder,'a.log'),'x');age(folder);
 const lookalike=path.join(base,tmp.PREFIX+'lookalike');fs.mkdirSync(lookalike);fs.writeFileSync(path.join(lookalike,'keep.txt'),'x');age(lookalike);
 const forged=path.join(base,tmp.PREFIX+'forged');fs.mkdirSync(forged);fs.writeFileSync(path.join(forged,tmp.RUN_MARKER),'not ours');age(path.join(forged,tmp.RUN_MARKER));
 const named=path.join(base,tmp.PREFIX+'file');fs.writeFileSync(named,'x');age(named);
 // ours: a crashed run over 12 hours old, a recent one, and an old one whose process still runs
 const crashed=runFolder(base,'crashed',dead,true),recent=runFolder(base,'recent',dead,false),running=runFolder(base,'running',process.ppid||process.pid,true);
 assert.equal(tmp.sweep(base),1);
 assert.ok(!fs.existsSync(crashed),'a crashed run over 12 hours old is removed');
 for(const kept of [file,folder,path.join(folder,'a.log'),lookalike,path.join(lookalike,'keep.txt'),forged,named,recent,running,base])assert.ok(fs.existsSync(kept),'kept: '+path.relative(base,kept));
 // and install runs the same clean-up, nothing more
 const crashed2=runFolder(base,'crashed2',dead,true);const dir=tmp.install({MEGULIT_TEST_TMP:base,NODE_TEST_CONTEXT:'child'},{onExit:false});t.after(()=>tmp.finish(dir));
 assert.ok(!fs.existsSync(crashed2));assert.ok(fs.existsSync(file)&&fs.existsSync(folder)&&fs.existsSync(lookalike));
});

test('a script run on its own puts its temp files under MEGULIT_TEST_TMP and the helper deletes nothing of it',t=>{
 const base=scratch(t),env={MEGULIT_TEST_TMP:base,TEMP:'C:\\elsewhere'};
 assert.equal(tmp.install(env,{onExit:false}),base);assert.deepEqual([env.TEMP,env.TMP,env.MEGULIT_TEST_TMP_ON],[base,base,base]);
 assert.deepEqual(fs.readdirSync(base),[],'no run folder: what the script keeps (--keep renders, evidence) stays where it put it');
 const script={MEGULIT_TEST_TMP:base,MEGULIT_TEST_TMP_ON:base,TEMP:path.join(base,'own')};
 assert.equal(tmp.install(script,{onExit:false}),base);assert.equal(script.TEMP,path.join(base,'own'),'a script it starts keeps the TEMP it was given');
 // a test process under it (Build.ps1 → tools/run-isolated.cjs → node --test) still gets its own folder, so its leftovers are cleaned up
 const testChild={MEGULIT_TEST_TMP:base,NODE_TEST_CONTEXT:'child-v8',MEGULIT_TEST_TMP_ON:base,TEMP:base};
 const dir=tmp.install(testChild,{onExit:false});t.after(()=>tmp.finish(dir));
 assert.ok(path.basename(dir).startsWith(tmp.PREFIX));assert.equal(testChild.TEMP,dir);assert.ok(tmp.runInfo(dir));
});

test('a folder that cannot be removed yet keeps its marker, so a later clean-up takes it',{skip:process.platform!=='win32'&&'an open working directory blocks removal on Windows only'},async t=>{
 const base=scratch(t),dir=tmp.install({MEGULIT_TEST_TMP:base,NODE_TEST_CONTEXT:'child'},{onExit:false});
 const busy=path.join(dir,'busy');fs.mkdirSync(busy);fs.writeFileSync(path.join(dir,'a.txt'),'x');
 /* a process whose working directory is inside the folder: Windows will not remove that directory */
 const child=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},60000)'],{cwd:busy,stdio:'ignore'});
 t.after(()=>{try{child.kill();}catch{}});await new Promise(r=>setTimeout(r,500));
 assert.equal(tmp.finish(dir),false);assert.ok(tmp.runInfo(dir),'still marked as ours');
 child.kill();await new Promise(r=>child.once('exit',r));
 assert.equal(tmp.finish(dir),true);assert.ok(!fs.existsSync(dir));
});

test('finish removes the marker last, and links in or as run folders are removed as links, never followed',{skip:process.platform!=='win32'&&'junctions are Windows only'},t=>{
 const base=scratch(t),outside=scratch(t),dead=gonePid();const precious=path.join(outside,'precious.md');fs.writeFileSync(precious,'keep');
 // a run folder holding a junction to a folder outside, and a run-folder name that is itself a junction
 const crashed=runFolder(base,'with-link',dead,true);fs.symlinkSync(outside,path.join(crashed,'edge','link'),'junction');
 const linkRun=path.join(base,tmp.PREFIX+'link');fs.symlinkSync(crashed,linkRun,'junction');
 assert.equal(tmp.runInfo(linkRun),null,'a junction is never taken for a run folder');
 assert.equal(tmp.sweep(base),1);assert.ok(!fs.existsSync(crashed));
 assert.ok(fs.existsSync(precious),'the folder a link points at is untouched');
 // the own folder: everything but the marker goes first
 const dir=tmp.install({MEGULIT_TEST_TMP:base,NODE_TEST_CONTEXT:'child'},{onExit:false});fs.symlinkSync(outside,path.join(dir,'link'),'junction');
 fs.writeFileSync(path.join(dir,'a.txt'),'x');assert.equal(tmp.finish(dir),true);assert.ok(!fs.existsSync(dir));assert.ok(fs.existsSync(precious));
});
