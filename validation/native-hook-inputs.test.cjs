// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),entry=JSON.parse(fs.readFileSync(path.join(root,'native/native-builds.json'),'utf8')).find(e=>e.name==='megulithook');
const relative=file=>path.relative(root,file).split(path.sep).join('/');
function inputs(){const files=new Set();
 for(const name of ['build-x86.cmd','build-x64.cmd']){
  const script=fs.readFileSync(path.join(root,'native/megulithook',name),'utf8');
  for(const line of script.split(/\r?\n/)){
   const loop=/^for %%F in \(([^)]+)\) do copy \/y "(%~dp0[^"]+)"/i.exec(line);
   const direct=/^copy \/y "(%~dp0[^"]+)"/i.exec(line);
   for(const source of loop?loop[1].split(/\s+/).map(file=>loop[2].replace('%%F',file)):direct?[direct[1]]:[]){
    files.add(relative(path.resolve(root,'native/megulithook',source.slice(5).replace(/\\/g,'/'))));
   }
  }
 }
 return [...files];
}
function covered(file,sources){return sources.some(source=>file===source||fs.statSync(path.join(root,source)).isDirectory()&&file.startsWith(source+'/'));}
test('hook freshness covers every source actually copied by both architecture builds',()=>{
 const files=inputs();assert.ok(files.length>=40,'both build scripts must yield their real source inputs');
 for(const file of files){assert.ok(!file.startsWith('../')&&fs.existsSync(path.join(root,file)),file+' exists inside the repository');assert.ok(covered(file,entry.sources),file+' must invalidate a shipped hook DLL');}
 for(const file of ['native/megulithook/DrawSitesSig.h','native/megulithook/MajiroDraw.h','native/mages/mages.cpp','native/shared/minhook/src/hde/hde32.h'])assert.ok(files.includes(file),file+' extracted from the actual build');
});
// The build compiles copies: a header a copied source includes and the list leaves out stops the whole hook build. The x86 build takes
// every engine; what the x64 build includes stands behind conditions on the bitness, so only the x86 list can be read this way.
test('the x86 hook build copies every repository header its sources include',()=>{
 const dir=path.join(root,'native/megulithook'),script=fs.readFileSync(path.join(dir,'build-x86.cmd'),'utf8'),copied=new Set(),missing=[];
 for(const line of script.split(/\r?\n/)){
  const loop=/^for %%F in \(([^)]+)\) do copy \/y "%~dp0%%F"/i.exec(line),direct=/^copy \/y "%~dp0([^"\\]+)"/i.exec(line);
  for(const file of loop?loop[1].split(/\s+/):direct?[direct[1]]:[])copied.add(file);
 }
 for(const file of copied)for(const [,name] of fs.readFileSync(path.join(dir,file),'utf8').matchAll(/^\s*#\s*include\s+"([^"]+)"/gm)){
  const header=path.posix.basename(name);
  if(!/64\.h$/.test(header)&&fs.existsSync(path.join(dir,header))&&!copied.has(header))missing.push(file+' includes '+header);
 }
 assert.deepEqual(missing,[]);
});
test('directory tracking includes a signature-only commit in the source freshness time',()=>{
 const {sourceTime}=require('../tools/native-stale.cjs');
 const signature=sourceTime(['native/megulithook/DrawSitesSig.h']);assert.ok(signature>0);
 assert.ok(sourceTime(entry.sources)>=signature,'signature changes cannot leave hook freshness behind');
});
test('freshness includes unstaged edits and individual files inside new directories',t=>{
 const {sourceTime}=require('../tools/native-stale.cjs'),{execFileSync}=require('node:child_process');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-freshness-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',args,{cwd:dir,windowsHide:true,stdio:'pipe'});
 git('init','-q');fs.mkdirSync(path.join(dir,'inputs'));
 const file=path.join(dir,'inputs','first file.h');
 fs.writeFileSync(file,'first');git('add','.');git('-c','user.name=Fixture','-c','user.email=test@example.invalid','commit','-qm','fixture');
 fs.appendFileSync(file,' edited');const later=new Date(Date.now()+60000);fs.utimesSync(file,later,later);
 assert.equal(sourceTime(['inputs'],dir),fs.statSync(file).mtimeMs);
 const sub=path.join(dir,'inputs','new');fs.mkdirSync(sub);const added=path.join(sub,'second file.h');fs.writeFileSync(added,'second');
 const last=new Date(later.getTime()+60000);fs.utimesSync(added,last,last);
 assert.equal(sourceTime(['inputs'],dir),fs.statSync(added).mtimeMs);
});

/* CI tests a PR on its merge ref fetched two commits deep. A PR that changed native sources and is older than main's head: a
   source file no side changed came out as main's head time (the shallow root), the directory holding it as the older PR head
   time. A directory's time is never older than a file in it, whatever the checkout. */
test('a shallow checkout of a merge ref never dates a directory older than a file inside it',t=>{
 const {sourceTime}=require('../tools/native-stale.cjs'),{execFileSync}=require('node:child_process'),os=require('node:os');
 const top=fs.mkdtempSync(path.join(os.tmpdir(),'native-shallow-'));t.after(()=>fs.rmSync(top,{recursive:true,force:true}));
 const repo=path.join(top,'repo'),clone=path.join(top,'clone');fs.mkdirSync(repo);
 const git=(cwd,when,...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=test@example.invalid',...args],
  {cwd,windowsHide:true,stdio:'pipe',env:{...process.env,GIT_AUTHOR_DATE:when+' +0000',GIT_COMMITTER_DATE:when+' +0000'}});
 const write=(file,text)=>{fs.mkdirSync(path.dirname(path.join(repo,file)),{recursive:true});fs.writeFileSync(path.join(repo,file),text);};
 git(repo,'2026-01-01T00:00:00','init','-q','-b','main');
 write('src/hook.cpp','a');write('src/sig.h','s');write('other.txt','o');git(repo,'2026-01-01T00:00:00','add','.');git(repo,'2026-01-01T00:00:00','commit','-qm','base');
 git(repo,'2026-01-02T00:00:00','checkout','-qb','pr');write('src/hook.cpp','b');git(repo,'2026-01-02T00:00:00','commit','-qam','pr');
 git(repo,'2026-01-03T00:00:00','checkout','-q','main');write('other.txt','p');git(repo,'2026-01-03T00:00:00','commit','-qam','main');
 git(repo,'2026-01-04T00:00:00','merge','-q','--no-ff','-m','merge','pr');
 git(top,'2026-01-04T00:00:00','clone','-q','--depth=2','file://'+repo.split(path.sep).join('/'),clone);
 assert.ok(sourceTime(['src'],clone)>=sourceTime(['src/sig.h'],clone),'the directory is as new as its newest file');
});
