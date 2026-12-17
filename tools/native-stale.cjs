// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E667 (beta37/38 shipped MeguLitFont and MeguLitHook32 builds older than their merged sources: *.dll / *.exe are not tracked
   and Release.ps1 packages whatever sits in native/). For every native binary in native/native-builds.json: it must exist,
   be at least as new as the last commit that touched its sources (and as any uncommitted source file), and carry its marker
   string when one is listed. Build.ps1 rebuilds them first; Release.ps1 runs this and stops on any problem.
   Usage: node tools/native-stale.cjs [--ci]   (--ci: entries with "ci": false may be missing, they are not built there) */
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const root=path.join(__dirname,'..');
function git(args,cwd){return execFileSync('git',args,{cwd,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']});}
/* --full-history: the newest commit on any side of a merge that touched the sources. Without it git follows only a parent the
   merge is TREESAME to for those paths, and that parent differs by path: in CI's two-commit checkout of a PR's merge ref one file
   resolved to main's head (a shallow root "adds" every file) while its directory resolved to the older PR head, so a directory
   looked older than a file inside it (#2537: native-hook-inputs "signature changes cannot leave hook freshness behind"). */
function sourceTime(sources,cwd=root){
 let t=Number(git(['log','-1','--full-history','--format=%ct','--',...sources],cwd))*1000||0;
 const changes=git(['status','--porcelain=v1','-z','--no-renames','--untracked-files=all','--',...sources],cwd);
 for(const record of changes.split('\0')){
  if(!record)continue;
  const file=path.join(cwd,record.slice(3));
  const stat=fs.statSync(file,{throwIfNoEntry:false});
  if(stat)t=Math.max(t,stat.mtimeMs);
 }
 return t;}
function check({ci=false}={}){
 const entries=JSON.parse(fs.readFileSync(path.join(root,'native','native-builds.json'),'utf8'));const problems=[],ok=[];
 for(const e of entries){const src=sourceTime(e.sources);
  for(const out of e.outputs){const f=path.join(root,out);
   if(!fs.existsSync(f)){if(!(ci&&e.ci===false))problems.push(out+' missing (build: '+e.build+')');continue;}
   const m=fs.statSync(f).mtimeMs;
   if(src&&m+1000<src)problems.push(out+' is older than its sources ('+new Date(m).toISOString()+' < '+new Date(src).toISOString()+'): rebuild with '+e.build);
   else if(e.marker&&!fs.readFileSync(f).includes(Buffer.from(e.marker,'latin1')))problems.push(out+' lacks "'+e.marker+'": an old build; rebuild with '+e.build);
   else ok.push(out);}}
 return {problems,ok,entries};}
module.exports={check,sourceTime};
if(require.main===module){const r=check({ci:process.argv.includes('--ci')});
 for(const o of r.ok)console.log('fresh '+o);for(const p of r.problems)console.error('STALE '+p);process.exit(r.problems.length?1:0);}
