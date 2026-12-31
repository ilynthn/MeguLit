// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (9-nine-ここのつここのかここのいろ, 5-7 frames a second whenever something moved, 60 while the picture stood still): MeguLitDump, inside
   the game, searched every read for text before the game's own ReadFile returned, about 20 ms a megabyte. The DLL is built here and put into
   a stand-in game that streams pictures (native/runtimedump/selftest/cases/Stream.cpp): its thread must keep its time, and the scripts
   read among the pictures must still be found. */
const {describe,it}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const run=require('node:util').promisify(require('node:child_process').execFile);
const {findRoslynCompiler}=require('./helpers/roslyn-compile.cjs');
const dump=path.join(__dirname,'..','native','runtimedump');
describe('a game that streams its pictures keeps its frame time',{skip:process.platform!=='win32',concurrency:true},()=>{
 for(const [arch,bit] of [['x86','32'],['x64','64']])it(arch,async t=>{
  const tmp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'dump-game-thread-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:200}));
  const vs=process.env.MEGULIT_VS||path.resolve(path.dirname(findRoslynCompiler()),'../../../../Common7/Tools/VsDevCmd.bat');
  const hook=['hook.c','buffer.c','trampoline.c','hde\\hde32.c','hde\\hde64.c'].map(f=>'"%DUMP%\\..\\shared\\minhook\\src\\'+f+'"').join(' ');
  for(const d of ['dll','host','out'])fs.mkdirSync(path.join(tmp,d));
  fs.writeFileSync(path.join(tmp,'build.cmd'),['@echo off','call "%MEGULIT_VS%" -arch='+arch+' -host_arch=x64 -no_logo >nul || exit /b 1',
   'cl /nologo /MP2 /O2 /MT /EHsc /LD /utf-8 /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /Fodll\\ "%DUMP%\\RuntimeDump.cpp" '+hook+' "%DUMP%\\modules\\*.cpp" /Fe:MeguLitDump'+bit+'.dll /link user32.lib gdi32.lib ole32.lib windowscodecs.lib || exit /b 1',
   'cl /nologo /MP2 /O2 /MT /EHsc /utf-8 /Fohost\\ "%DUMP%\\selftest\\host.cpp" "%DUMP%\\selftest\\cases\\*.cpp" /Fe:host.exe',''].join('\r\n'));
  const opts={cwd:tmp,windowsHide:true,encoding:'utf8',maxBuffer:1<<24,env:{...process.env,MEGULIT_VS:vs,DUMP:dump}};
  await run('cmd.exe',['/d','/c','.\\build.cmd'],opts);
  const {stdout}=await run(path.join(tmp,'host.exe'),[path.join(tmp,'MeguLitDump'+bit+'.dll'),path.join(tmp,'out'),'stream'],opts).catch(e=>({stdout:e.stdout+'\nexit '+e.code}));
  t.diagnostic(stdout.trim());
  assert.match(stdout,/of the game's thread a frame/);assert.doesNotMatch(stdout,/FAIL|\nexit /);
 });
});
