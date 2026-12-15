// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');

const compilers=[process.env.MEGULIT_ROSLYN_CSC,'E:/Apps/build-tools/vs2022/MSBuild/Current/Bin/Roslyn/csc.exe'].filter(Boolean);

function findRoslynCompiler(){
 return compilers.find(file=>fs.existsSync(file));
}

// Cache only the single-executable, explicit-source builds used by the replay tests.
// Response files, custom references and side outputs require dependency tracking of their own.
function fixtureKey(compiler,args){
 const digest=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 const inputs=[process.env.ImageOS,process.env.ImageVersion];
 for(const name of [path.basename(compiler),'csc.exe.config','csc.rsp','Microsoft.CodeAnalysis.dll','Microsoft.CodeAnalysis.CSharp.dll']){
  const file=path.resolve(path.dirname(compiler),name);
  if(fs.existsSync(file))inputs.push([file,digest(file)]);
 }
 for(const arg of args){
  // The output directory varies per run. Its file name determines the assembly name.
  if(/^\/out:/i.test(arg))inputs.push(['out',path.basename(arg.slice(5))]);
  else if(/^\/(?:nologo|codepage:\d+|langversion:\d+|main:[\w.]+)$/i.test(arg))inputs.push(arg);
  else if(/^\/reference:System(?:\.Core|\.Drawing|\.Web\.Extensions|\.Windows\.Forms)?\.dll$/i.test(arg)){
   // Framework references are supplied by the runner image. Never reuse a local override.
   if(fs.existsSync(arg.slice('/reference:'.length)))return;
   inputs.push(arg);
  }else if(!/^[@-]/.test(arg)&&/\.cs$/i.test(arg)&&fs.statSync(arg,{throwIfNoEntry:false})?.isFile()){
   inputs.push([arg,path.resolve(arg),digest(arg)]);
  }else return;
 }
 return crypto.createHash('sha256').update(JSON.stringify(inputs)).digest('hex');
}

function compileRoslyn(args){
 const compiler=findRoslynCompiler(),cache=process.env.MEGULIT_ROSLYN_CACHE;
 assert.ok(compiler,'Roslyn csc not found');
 const outputs=args.filter(arg=>/^\/out:/i.test(arg));
 const key=cache&&outputs.length===1&&fixtureKey(compiler,args);
 if(!key){run(compiler,args);return;}
 const [outArg]=outputs,out=outArg.slice(5),name=path.basename(out),entry=path.join(cache,key),cached=path.join(entry,name);
 if(!fs.existsSync(cached)){
  // Publish both compiled and restored entries atomically. Only builds used by
  // this shard enter the directory that actions/cache will save.
  fs.mkdirSync(cache,{recursive:true});
  const temp=fs.mkdtempSync(path.join(cache,'tmp-'));
  try{
   const restored=process.env.MEGULIT_ROSLYN_RESTORED,previous=restored&&path.join(restored,key,name);
   const output=path.join(temp,name);
   if(previous&&fs.existsSync(previous))fs.copyFileSync(previous,output);
   else run(compiler,args.map(arg=>arg===outArg?'/out:'+output:arg));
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

module.exports={compileRoslyn,findRoslynCompiler};
