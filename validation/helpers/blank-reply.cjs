// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {execFileSync}=require('node:child_process');
const {compileRoslyn}=require('./roslyn-compile.cjs');

let dir,exe;
test.after(()=>{if(dir)fs.rmSync(dir,{recursive:true,force:true});});
module.exports=function blankReply(code,text,emulatorGuestWrite=false,streamKind){
 if(!exe){
  dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'blank-reply-'));
  const out=path.join(dir,'replay.exe');
  const sources=['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
  compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:BlankReplyReplay','/out:'+out,
   ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(s=>'/reference:'+s+'.dll'),
   ...sources.map(s=>path.join(__dirname,'../../native',s+'.cs')),path.join(__dirname,'BlankReplyReplay.cs')]);
  exe=out;
 }
 const profile=JSON.stringify({type:'profile',emulatorGuestWrite});
 return JSON.parse(execFileSync(exe,[code,text,profile,...(streamKind?[streamKind]:[])],{cwd:dir,encoding:'utf8',windowsHide:true,timeout:30000,
  env:{...process.env,MEGULIT_ROOT:dir,MEGULIT_WORK:dir}}));
};
