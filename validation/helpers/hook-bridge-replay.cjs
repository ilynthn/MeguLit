// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {compileRoslyn}=require('./roslyn-compile.cjs');

exports.replay=function(t,scenario){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'hook-bridge-replay-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const bin=path.join(root,'native');
 fs.mkdirSync(bin);
 const exe=path.join(bin,'Replay.exe');
 const sources=['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:LineDisplayReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name=>'/reference:'+name+'.dll'),
  path.join(__dirname,'line-display-writeback.cs'),...sources.map(name=>path.join(__dirname,'../../native',name+'.cs'))]);
 const run=spawnSync(exe,[scenario],{cwd:bin,env:{...process.env,MEGULIT_WORK:root,MEGULIT_ROOT:root},windowsHide:true,encoding:'utf8',timeout:15000});
 assert.ifError(run.error);
 assert.equal(run.status,0,run.stdout+run.stderr);
};
