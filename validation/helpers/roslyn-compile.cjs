// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');

const compilers=[process.env.MEGULIT_ROSLYN_CSC,'E:/Apps/build-tools/vs2022/MSBuild/Current/Bin/Roslyn/csc.exe'].filter(Boolean);

function findRoslynCompiler(){
 return compilers.find(file=>fs.existsSync(file));
}

/* 2026-12-15 (CI #2322): a replay fixture is compiled from the same sources on every CI run, and one csc run on the runner
   hung for its whole 120 s (it normally takes 1-8 s). With MEGULIT_ROSLYN_CACHE (set by CI, kept between runs by actions/cache)
   a fixture is compiled once for its exact inputs: the compiler, every argument, and the bytes of every file an argument
   names. The output's file name stays part of the key (csc names the assembly after it). Without the variable nothing is kept. */
const fileOf=arg=>{
 if(arg.startsWith('@'))return arg.slice(1);
 const value=/^[/-][a-z0-9]+:(.*)$/i.exec(arg)?.[1]??arg;
 return value.split(',')[0];
};
function fixtureKey(compiler,args){
 const hash=crypto.createHash('sha256'),stat=fs.statSync(compiler);
 hash.update(JSON.stringify([path.resolve(compiler),stat.size,stat.mtimeMs]));
 for(const arg of args){
  if(/^[/-]out:/i.test(arg)){hash.update('\0out\0'+path.basename(arg.slice(5)));continue;}
  hash.update('\0arg\0'+arg);
  const file=fileOf(arg);
  if(path.isAbsolute(file)&&fs.statSync(file,{throwIfNoEntry:false})?.isFile())hash.update(fs.readFileSync(file));
 }
 return hash.digest('hex').slice(0,40);
}

function compileRoslyn(args){
 const compiler=compilers[0],cache=process.env.MEGULIT_ROSLYN_CACHE,outArg=args.find(arg=>/^[/-]out:/i.test(arg));
 if(!cache||!outArg){run(compiler,args);return;}
 const out=outArg.slice(5),name=path.basename(out),entry=path.join(cache,fixtureKey(compiler,args)),cached=path.join(entry,name);
 if(!fs.existsSync(cached)){
  /* compiled beside the cache under the same file name, then moved in whole: a reader never sees half an entry */
  fs.mkdirSync(cache,{recursive:true});
  const temp=fs.mkdtempSync(path.join(cache,'tmp-'));
  try{
   run(compiler,args.map(arg=>arg===outArg?'/out:'+path.join(temp,name):arg));
   try{fs.renameSync(temp,entry);}catch(error){if(!fs.existsSync(cached))throw error;}
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
 }
 fs.mkdirSync(path.dirname(out),{recursive:true});
 fs.copyFileSync(cached,out);
}

function run(compiler,args){
 // Roslyn compilation has hit the old 15 s cap on Windows CI.
 const r=spawnSync(compiler,args,{windowsHide:true,encoding:'utf8',timeout:120000});
 assert.ifError(r.error);
 assert.equal(r.status,0,r.stdout+r.stderr);
}

module.exports={compileRoslyn,findRoslynCompiler,fixtureKey};
