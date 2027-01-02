// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02: after a restart the title screen of a QLIE game showed the line 「none」 with a translation. The engine hands the word its
   script has for "nothing" to the text stream; the stream was the only one, so this very text chose it and went out unchecked, while
   every later 「none」 was refused as a label. The real HookBridge and the reader's own source rules run here. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs'),{replay}=require('./helpers/hook-replay.cjs');
const Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const LINE='これは、ある神社に数百年前から伝わる話だ。';
let exe='',root='';
test.before(()=>{
 root=fs.mkdtempSync(path.join(os.tmpdir(),'placeholder-'));exe=path.join(root,'Replay.exe');
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:PlaceholderLineReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(n=>'/reference:'+n+'.dll'),
  path.join(__dirname,'helpers','PlaceholderLineReplay.cs'),
  ...['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'].map(n=>path.join(__dirname,'../native',n+'.cs'))]);
});
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
/* what the reader is given to draw */
function shown(engine,code,name,outputs){
 const host=new HookNative({},()=>{}),profile=Profiles.profileFor({engine});host.profile=profile;
 const run=spawnSync(exe,[JSON.stringify(host.bridgeProfile()),code,name,...outputs],{cwd:root,windowsHide:true,timeout:30000,encoding:'utf8',
  env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root}});
 assert.ifError(run.error);assert.equal(run.status,0,run.stderr);
 const rows=run.stdout.trim().split(/\r?\n/).filter(Boolean).map((line,i)=>({m:JSON.parse(line),t:1000+i*500}));
 return replay(rows,{profile,name:'game.exe'}).events.filter(m=>m.hookSource).map(m=>m.hookSource);
}
const STREAMS=[['qlie','HQX0@2A159C:game.exe','qlie4'],['majiro','HSX0@2A159C:game.exe','majiro4']];

for(const [engine,code,name] of STREAMS){
 test(engine+': a word without a Japanese letter that chooses its own stream is not shown as the line; the story after it is',()=>{
  assert.deepEqual(shown(engine,code,name,['none',LINE]),[LINE]);
  assert.deepEqual(shown(engine,code,name,['nonenone',LINE]),[LINE],'two of them in one output');
 });
 test(engine+': a short Japanese first line that chooses its own stream is still shown',()=>{
  assert.deepEqual(shown(engine,code,name,['《特別被災地区》──',LINE]),['《特別被災地区》──',LINE]);
 });
}
