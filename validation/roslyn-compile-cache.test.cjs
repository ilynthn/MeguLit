// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 (CI #2322): validation/higurashi-wata-skip-frames.test.cjs compiles its replay with csc on every run, and one csc
   run on the runner hung for the whole 120 s. With MEGULIT_ROSLYN_CACHE (CI keeps it between runs) a C# fixture is compiled once
   for its exact inputs and copied out after that; a changed source is compiled again, and without the variable nothing is kept. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const childProcess=require('node:child_process');

const helper=require.resolve('./helpers/roslyn-compile.cjs');
const hasCompiler=require(helper).findRoslynCompiler();

test('a C# fixture is compiled once for its exact inputs and served from the cache after that',{skip:!hasCompiler&&'Roslyn csc not found'},t=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'roslyn-cache-'));
 const before=process.env.MEGULIT_ROSLYN_CACHE;
 t.after(()=>{if(before===undefined)delete process.env.MEGULIT_ROSLYN_CACHE;else process.env.MEGULIT_ROSLYN_CACHE=before;delete require.cache[helper];fs.rmSync(temp,{recursive:true,force:true});});
 /* count the compiler runs: the helper takes spawnSync when it is loaded */
 const real=childProcess.spawnSync;let compiles=0;
 t.mock.method(childProcess,'spawnSync',(file,...rest)=>{if(file===hasCompiler)compiles++;return real(file,...rest);});
 delete require.cache[helper];
 const {compileRoslyn}=require(helper);
 const source=path.join(temp,'hello.cs'),write=word=>fs.writeFileSync(source,`class Hello { static void Main() { System.Console.Write("${word}"); } }`);
 const build=folder=>{const exe=path.join(temp,folder,'hello.exe');fs.mkdirSync(path.dirname(exe),{recursive:true});compileRoslyn(['/nologo','/out:'+exe,source]);return real(exe,[],{encoding:'utf8',windowsHide:true}).stdout;};

 process.env.MEGULIT_ROSLYN_CACHE=path.join(temp,'cache');
 write('one');
 assert.deepEqual([build('a'),compiles],['one',1],'the first build compiles');
 assert.deepEqual([build('b'),compiles],['one',1],'the same inputs again: copied from the cache, csc does not run');
 write('two');
 assert.deepEqual([build('c'),compiles],['two',2],'a changed source is compiled again, not served from the cache');

 delete process.env.MEGULIT_ROSLYN_CACHE;
 assert.deepEqual([build('d'),compiles],['two',3],'without MEGULIT_ROSLYN_CACHE every build compiles');
 assert.deepEqual(fs.readdirSync(path.join(temp,'cache')).filter(name=>name.startsWith('tmp-')),[],'no half-written entry is left');
});
